import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Download, Plus, Trash2 } from 'lucide-react'
import VehicleQrDialog from '../VehicleQrDialog'
import { photoUrl } from '../api'
import { izApi } from './api'
import type { IZRecord } from './api'
import { formatDate, translateError, translateValue } from './i18n'
import { mediaUrl } from './media'
import { Alert, ConfirmDialog, ExportButton, Field, IconAction, Loading, Modal, PageHead, StatusBadge, ZoomablePhoto, geolocate, useApp, useAsync } from './components'
import { attestationState } from './attestation-utils'
import { photoDataUrl } from './photo'
import { AgentIdentityButton, AgentProfileDialog } from './profiles'

const sansAccentLocal = (valeur: string) =>
  valeur.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const localToday = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
const patenteFin = (datePaiement?: unknown) => {
  const date = typeof datePaiement === 'string' ? datePaiement.slice(0, 10) : ''
  const year = Number(date.slice(0, 4))
  if (!Number.isFinite(year) || year < 1) return ''
  const limite = `${year}-03-31`
  return date <= limite ? limite : `${year + 1}-03-31`
}
const patenteValide = (datePaiement?: unknown) => {
  const fin = patenteFin(datePaiement)
  return Boolean(fin) && fin >= localToday()
}

// oxlint-disable-next-line react/only-export-components -- analyse des QR codes partagee
export function plateFromQr(raw: string): string {
  let value = raw.trim()
  if (/^(https?:\/\/|\/|#)/i.test(value)) {
    const url = new URL(value, window.location.href)
    const hash = new URLSearchParams(url.hash.split('?')[1] ?? '')
    value = hash.get('plaque') ?? url.searchParams.get('m') ?? url.searchParams.get('plaque') ?? ''
  }
  value = value.trim().toUpperCase()
  if (!value || value.length > 40 || !/^[\p{L}\p{N} /._-]+$/u.test(value)) {
    throw new Error('scan.invalidQr')
  }
  return value
}

export function QrScanner({ onScan }: { onScan: (plate: string) => void }) {
  const { t } = useApp()
  const [active, setActive] = useState(false)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const generation = useRef(0)
  const callback = useRef(onScan)
  useEffect(() => { callback.current = onScan }, [onScan])

  const stop = () => {
    generation.current += 1
    window.clearTimeout(timer.current)
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    if (video.current) video.current.srcObject = null
    setActive(false)
    setOpening(false)
  }
  useEffect(() => () => {
    generation.current += 1
    window.clearTimeout(timer.current)
    stream.current?.getTracks().forEach((track) => track.stop())
  }, [])

  const fail = (reason: unknown, fallbackKey: string) => {
    const message = reason instanceof Error && reason.message ? reason.message : fallbackKey
    setError(t(message))
  }

  const start = async () => {
    stop()
    setError('')
    const attempt = generation.current
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(t('scan.cameraHttps'))
      return
    }
    setOpening(true)
    try {
      const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      if (generation.current !== attempt || !video.current) {
        camera.getTracks().forEach((track) => track.stop())
        return
      }
      stream.current = camera
      video.current.srcObject = camera
      await video.current.play()
      const decode = (await import('jsqr')).default
      if (generation.current !== attempt) return
      setActive(true)
      setOpening(false)
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('scan.readError')
      const scan = () => {
        if (generation.current !== attempt || !video.current) return
        try {
          if (video.current.readyState >= 2 && video.current.videoWidth) {
            canvas.width = Math.min(960, video.current.videoWidth)
            canvas.height = Math.round(canvas.width * video.current.videoHeight / video.current.videoWidth)
            context.drawImage(video.current, 0, 0, canvas.width, canvas.height)
            const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
            const result = decode(pixels.data, pixels.width, pixels.height)
            if (result) {
              const plate = plateFromQr(result.data)
              stop()
              callback.current(plate)
              return
            }
          }
          timer.current = window.setTimeout(scan, 180)
        } catch (reason) {
          stop()
          fail(reason, 'scan.unreadableQr')
        }
      }
      scan()
    } catch (reason) {
      if (generation.current !== attempt) return
      stop()
      setError(reason instanceof DOMException && reason.name === 'NotAllowedError'
        ? t('scan.cameraDenied')
        : t('scan.cameraUnavailable'))
    }
  }

  const importImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    stop()
    setError('')
    const attempt = generation.current
    let image: ImageBitmap | undefined
    try {
      if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) throw new Error('scan.imageTooLarge')
      image = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const ratio = Math.min(1, 1800 / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * ratio))
      canvas.height = Math.max(1, Math.round(image.height * ratio))
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('scan.readError')
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
      const result = (await import('jsqr')).default(pixels.data, pixels.width, pixels.height)
      if (!result) throw new Error('scan.noQr')
      if (generation.current === attempt) callback.current(plateFromQr(result.data))
    } catch (reason) {
      if (generation.current === attempt) fail(reason, 'scan.imageUnreadable')
    } finally {
      image?.close()
    }
  }

  return <div style={{ marginBottom: 20 }}>
    <div className="iz-flex iz-wrap" style={{ marginBottom: 12 }}>
      <button type="button" className="iz-btn iz-btn-primary" disabled={opening || active} onClick={() => void start()}>{opening ? t('scan.opening') : t('scan.start')}</button>
      {(opening || active) && <button type="button" className="iz-btn iz-btn-outline" onClick={stop}>{t('scan.stop')}</button>}
      <label className="iz-btn iz-btn-outline">{t('scan.import')}<input type="file" accept="image/*" onChange={(event) => void importImage(event)} style={{ display: 'none' }} /></label>
    </div>
    <video ref={video} muted playsInline hidden={!active} style={{ width: '100%', maxHeight: 360, borderRadius: 12 }} />
    {error && <Alert type="error">{error}</Alert>}
  </div>
}

export function PublicScanPage() {
  const { t, lang, navigate } = useApp()
  const [plate, setPlate] = useState('')
  const [error, setError] = useState('')
  const open = (value: string) => {
    try { navigate(`/bus?${new URLSearchParams({ plaque: plateFromQr(value) })}`) }
    catch (reason) { setError(translateError(lang, reason, 'scan.invalidPlate')) }
  }
  return <>
    <PageHead center title={t('scan.title')} subtitle={t('scan.subtitle')} />
    <div className="iz-card" style={{ maxWidth: 760, margin: '0 auto' }}>
      <QrScanner onScan={open} />
      <form className="iz-form-grid" onSubmit={(event) => { event.preventDefault(); open(plate) }}>
        <Field label={t('scan.fieldLabel')} full><input className="iz-input" required maxLength={2048} value={plate} onChange={(event) => setPlate(event.target.value)} placeholder={t('scan.platePlaceholder')} /></Field>
        <button type="submit" className="iz-btn iz-btn-outline full">{t('scan.consult')}</button>
      </form>
      {error && <Alert type="error">{error}</Alert>}
    </div>
  </>
}

export function BusInformation({ vehicle, staff = false, canEditPhoto = false, onPhotoChanged, onOwnerPhotoChanged }: {
  vehicle: IZRecord
  staff?: boolean
  canEditPhoto?: boolean
  onPhotoChanged?: (photoUrl: string | null) => void
  onOwnerPhotoChanged?: (photoUrl: string | null) => void
}) {
  const { t, lang, notify } = useApp()
  const [photoBusy, setPhotoBusy] = useState(false)
  const changeVehiclePhoto = async (file?: File) => {
    if (!file || photoBusy) return
    setPhotoBusy(true)
    try {
      const photo = await photoDataUrl(file)
      const saved = await izApi.setVehiclePhoto(Number(vehicle.id), photo)
      notify(t('bus.photoSaved'), 'success')
      onPhotoChanged?.(saved.photoUrl ?? photo)
    } catch (reason) {
      notify(translateError(lang, reason, 'bus.photoFail'), 'error')
    } finally {
      setPhotoBusy(false)
    }
  }
  const removeVehiclePhoto = async () => {
    if (photoBusy || !vehicle.photoUrl) return
    setPhotoBusy(true)
    try {
      await izApi.setVehiclePhoto(Number(vehicle.id), null)
      notify(t('bus.photoRemoved'), 'success')
      onPhotoChanged?.(null)
    } catch (reason) {
      notify(translateError(lang, reason, 'bus.photoFail'), 'error')
    } finally {
      setPhotoBusy(false)
    }
  }
  const changeOwnerPhoto = async (file?: File) => {
    if (!file || photoBusy || !vehicle.ownerId) return
    setPhotoBusy(true)
    try {
      const photo = await photoDataUrl(file)
      const saved = await izApi.setOwnerPhoto(Number(vehicle.ownerId), photo)
      notify(t('bus.ownerPhotoSaved'), 'success')
      onOwnerPhotoChanged?.(saved.photoUrl ?? photo)
    } catch (reason) {
      notify(translateError(lang, reason, 'bus.photoFail'), 'error')
    } finally {
      setPhotoBusy(false)
    }
  }
  const removeOwnerPhoto = async () => {
    if (photoBusy || !vehicle.ownerId || !vehicle.proprietairePhoto) return
    setPhotoBusy(true)
    try {
      await izApi.setOwnerPhoto(Number(vehicle.ownerId), null)
      notify(t('bus.ownerPhotoRemoved'), 'success')
      onOwnerPhotoChanged?.(null)
    } catch (reason) {
      notify(translateError(lang, reason, 'bus.photoFail'), 'error')
    } finally {
      setPhotoBusy(false)
    }
  }
  // Scan sans compte : uniquement le propriétaire (nom et téléphone) et la
  // coopérative ; les agents voient la fiche complète.
  const fields: [string, unknown][] = staff ? [
    ['bus.type', vehicle.type], ['bus.coop', vehicle.cooperativeNom ?? vehicle.cooperativeCode], ['bus.line', vehicle.ligne],
    ['bus.owner', vehicle.proprietaireNom],
    ['bus.ownerCin', vehicle.proprietaireCin],
    ['bus.ownerAddress', vehicle.proprietaireAdresse],
    ['bus.ownerPhone', vehicle.proprietaireTelephone],
    ['bus.driver', vehicle.conducteurNom],
    ['bus.driverPermit', vehicle.conducteurPermis], ['bus.driverPhone', vehicle.conducteurTelephone],
    ['bus.receveur', vehicle.receveurNom], ['bus.receveurPhone', vehicle.receveurTelephone],
    ['bus.licenceNumber', vehicle.licenceNumero], ['admin.licenceNif', vehicle.licenceNif], ['admin.licenceStat', vehicle.licenceStat],
    ['bus.licenceStart', vehicle.licenceDebut], ['bus.licenceEnd', vehicle.licenceFin],
  ] : [
    ['bus.owner', vehicle.proprietaireNom],
    ['bus.ownerPhone', vehicle.proprietaireTelephone],
    ['bus.coop', vehicle.cooperativeNom ?? vehicle.cooperativeCode],
  ]
  // L'état de la licence est public : il conditionne le droit d'exploiter le bus.
  const licenceVisible = vehicle.statutLicence != null || vehicle.licenceFin != null
  // Galerie : on glisse d'une photo à l'autre dans la visionneuse.
  const zoomPhotos = [
    vehicle.photoUrl ? { src: mediaUrl(vehicle.photoUrl, 1600), alt: t('bus.vehiclePhotoAlt', { plate: String(vehicle.immatriculation ?? '') }) } : null,
    vehicle.proprietairePhoto ? { src: mediaUrl(vehicle.proprietairePhoto, 1200), alt: t('bus.ownerPhotoAlt', { name: String(vehicle.proprietaireNom ?? '') }) } : null,
  ].filter(Boolean) as { src: string; alt: string }[]
  return <>
    {(vehicle.photoUrl || (staff && vehicle.proprietairePhoto) || canEditPhoto) && (
      <div className="iz-photo-grid" style={{ marginTop: 16 }}>
        {(vehicle.photoUrl || canEditPhoto) && (
          <figure className="iz-photo-card">
            {vehicle.photoUrl
              ? <ZoomablePhoto src={mediaUrl(vehicle.photoUrl, 1000)} zoomSrc={mediaUrl(vehicle.photoUrl, 1600)} gallery={zoomPhotos} alt={t('bus.vehiclePhotoAlt', { plate: String(vehicle.immatriculation ?? '') })} />
              : <div className="iz-photo-card-empty">{t('bus.noPhoto')}</div>}
            <figcaption>
              {t('bus.photoCaption')}
              {canEditPhoto && (
                <>
                  <label className="iz-btn iz-btn-outline iz-btn-sm" style={{ marginLeft: 8, cursor: 'pointer' }}>
                    {photoBusy ? t('bus.sending') : vehicle.photoUrl ? t('bus.changePhoto') : t('bus.addPhoto')}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={photoBusy}
                      hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        void changeVehiclePhoto(file)
                      }}
                    />
                  </label>
                  {vehicle.photoUrl && (
                    <button type="button" className="iz-btn iz-btn-ghost iz-btn-sm" style={{ marginLeft: 6 }} disabled={photoBusy} onClick={() => void removeVehiclePhoto()}>
                      {t('common.remove')}
                    </button>
                  )}
                </>
              )}
            </figcaption>
          </figure>
        )}
        {staff && (vehicle.proprietairePhoto || (canEditPhoto && vehicle.ownerId)) && (
          <figure className="iz-photo-card">
            {vehicle.proprietairePhoto
              ? <ZoomablePhoto src={mediaUrl(vehicle.proprietairePhoto, 600)} zoomSrc={mediaUrl(vehicle.proprietairePhoto, 1200)} gallery={zoomPhotos} alt={t('bus.ownerPhotoAlt', { name: String(vehicle.proprietaireNom ?? '') })} />
              : <div className="iz-photo-card-empty">{t('common.noPhoto')}</div>}
            <figcaption>
              {t('bus.ownerPhotoCaption')}
              {canEditPhoto && vehicle.ownerId && (
                <>
                  <label className="iz-btn iz-btn-outline iz-btn-sm" style={{ marginLeft: 8, cursor: 'pointer' }}>
                    {photoBusy ? t('bus.sending') : vehicle.proprietairePhoto ? t('bus.changePhoto') : t('bus.addPhoto')}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={photoBusy}
                      hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        void changeOwnerPhoto(file)
                      }}
                    />
                  </label>
                  {vehicle.proprietairePhoto && (
                    <button type="button" className="iz-btn iz-btn-ghost iz-btn-sm" style={{ marginLeft: 6 }} disabled={photoBusy} onClick={() => void removeOwnerPhoto()}>
                      {t('common.remove')}
                    </button>
                  )}
                </>
              )}
            </figcaption>
          </figure>
        )}
      </div>
    )}
    <div className="iz-detail-grid" style={{ marginTop: 16 }}>
      {fields.map(([label, value]) => <div className="iz-detail-item" key={label}><span>{t(label)}</span><strong>{value == null || value === '' ? t('common.notProvided') : translateValue(lang, value)}</strong></div>)}
      <div className="iz-detail-item"><span>{t('bus.vehicleState')}</span><StatusBadge status={vehicle.statut} /></div>
      {licenceVisible && (
        <div className="iz-detail-item"><span>{t('bus.licenceState')}</span><StatusBadge status={vehicle.statutLicence} /></div>
      )}
      {!staff && vehicle.licenceFin != null && vehicle.licenceFin !== '' && (
        <div className="iz-detail-item"><span>{t('bus.licenceEnd')}</span><strong>{formatDate(vehicle.licenceFin)}</strong></div>
      )}
      {staff && vehicle.patenteDatePaiement && (
        <>
          <div className="iz-detail-item"><span>{t('admin.patenteStat')}</span><strong>{vehicle.patenteNumeroStatistique ?? '—'}</strong></div>
          <div className="iz-detail-item"><span>{t('admin.patenteAdresse')}</span><strong>{vehicle.patenteAdresseExploitation ?? '—'}</strong></div>
          <div className="iz-detail-item"><span>{t('admin.patenteRecepisse')}</span><strong>{vehicle.patenteNumeroRecepisse ?? '—'}</strong></div>
          <div className="iz-detail-item"><span>{t('admin.patenteDate')}</span><strong>{formatDate(vehicle.patenteDatePaiement)}</strong></div>
          <div className="iz-detail-item"><span>{t('admin.patenteExpiration')}</span><strong>{patenteFin(vehicle.patenteDatePaiement)} <StatusBadge status={patenteValide(vehicle.patenteDatePaiement) ? 'Valide' : 'Expiré'} /></strong></div>
        </>
      )}
      {staff && vehicle.nbFourrieres != null && <div className="iz-detail-item"><span>{t('impound.count')}</span><strong style={{ fontVariantNumeric: 'tabular-nums' }}>{Number(vehicle.nbFourrieres)}</strong></div>}
    </div>
    {staff && <p className="iz-small iz-muted" style={{ marginTop: 12 }}>{t('bus.sixMonths')}</p>}
  </>
}

/** Détails d'une attestation liée (capacité = conducteur, receveur). */
function CrewAttestation({ type, row }: { type: 'capacite' | 'receveur'; row: IZRecord }) {
  const { t } = useApp()
  const name = [row.nom, row.prenoms].filter(Boolean).join(' ')
  const number = type === 'capacite'
    ? row.numeroAttestation
    : (row.numeroAttestationReceveur ?? row.numeroAttestation)
  // Le CIN n'est renvoyé que pour les agents ; absent du scan public.
  const cin = type === 'capacite' ? row.conducteurCin : (row.cin ?? row.cinTexte)
  const photo = type === 'capacite' && typeof row.conducteurPhoto === 'string' ? photoUrl(row.conducteurPhoto) : ''
  const validity = String(row.valableJusquau ?? '').slice(0, 10) || row.valableTexte || '—'
  const lines: [string, string][] = []
  const push = (label: string, value: unknown) => {
    if (value === null || value === undefined || String(value).trim() === '') return
    lines.push([label, String(value)])
  }
  if (type === 'capacite') {
    push(t('bus.driverPermit'), row.permisNumero)
    push(t('bus.permitCategory'), row.permisCategorie)
  }
  push(t('bus.examDate'), row.dateExamen)
  push(t('bus.attestationNumber'), number || t('bus.noNumber'))
  push(t('bus.cin'), cin)
  return (
    <div className="iz-detail-item">
      <span>{t(type === 'capacite' ? 'bus.capacity' : 'bus.receveur')} — {name || t('common.notProvided')}</span>
      <StatusBadge status={attestationState(row)} />
      {photo && <ZoomablePhoto src={mediaUrl(photo, 240)} zoomSrc={mediaUrl(photo, 1200)} alt={t('bus.crewPhotoAlt', { name })} style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 10, marginTop: 8 }} />}
      <div className="iz-small iz-muted" style={{ marginTop: 8, display: 'grid', gap: 2 }}>
        {lines.map(([label, value]) => <div key={label}>{label} : {value}</div>)}
        <div>{t('bus.validUntil', { date: validity })}</div>
      </div>
    </div>
  )
}

const DOCUMENT_TYPES = ['Licence', 'Patente', 'Carte grise', 'Assurance', 'Visite technique', 'Autre']
const DOCUMENT_MIME = /^(application\/pdf|image\/(jpeg|png|webp))$/
const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024

/** Documents scannés d'un bus (licence, patente, assurance…) avec échéance. */
function BusDocuments({ plate, canManage }: { plate: string; canManage: boolean }) {
  const { t, lang, notify } = useApp()
  const { data, loading, error, reload } = useAsync(() => izApi.vehicleDocuments(plate), [plate])
  const documents: IZRecord[] = data ?? []
  const [type, setType] = useState(DOCUMENT_TYPES[0])
  const [expireLe, setExpireLe] = useState('')
  const [fichier, setFichier] = useState<{ data: string; nomFichier: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<IZRecord | null>(null)

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (!DOCUMENT_MIME.test(file.type)) { notify(t('bus.docBadFormat'), 'error'); return }
    if (file.size > DOCUMENT_MAX_BYTES) { notify(t('bus.docTooBig'), 'error'); return }
    const reader = new FileReader()
    reader.onload = () => setFichier({ data: String(reader.result ?? ''), nomFichier: file.name })
    reader.onerror = () => notify(t('bus.docBadFormat'), 'error')
    reader.readAsDataURL(file)
  }

  const add = async () => {
    if (!fichier || busy) return
    setBusy(true)
    try {
      await izApi.createVehicleDocument(plate, { type, expireLe, nomFichier: fichier.nomFichier, data: fichier.data })
      setFichier(null)
      setExpireLe('')
      await reload()
      notify(t('bus.docAdded'), 'success')
    } catch (reason) { notify(translateError(lang, reason, 'bus.docFailed'), 'error') }
    finally { setBusy(false) }
  }

  const download = async (doc: IZRecord) => {
    try {
      const blob = await izApi.vehicleDocumentFile(Number(doc.id))
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = String(doc.nomFichier ?? 'document')
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
    } catch (reason) { notify(translateError(lang, reason, 'bus.docFailed'), 'error') }
  }

  const saveExpiry = async (doc: IZRecord, date: string) => {
    try {
      await izApi.updateVehicleDocument(Number(doc.id), { expireLe: date })
      await reload()
      notify(t('bus.docSaved'), 'success')
    } catch (reason) { notify(translateError(lang, reason, 'bus.docFailed'), 'error') }
  }

  const remove = async () => {
    if (!deleting) return
    const target = deleting
    setDeleting(null)
    try {
      await izApi.deleteVehicleDocument(Number(target.id))
      await reload()
      notify(t('bus.docDeleted'), 'success')
    } catch (reason) { notify(translateError(lang, reason, 'bus.docFailed'), 'error') }
  }

  return (
    <div className="iz-card" style={{ marginTop: 16 }}>
      <div className="iz-section-head">
        <h3>{t('bus.documentsTitle')}</h3>
        <span className="iz-small iz-muted">{t('bus.documentsHint')}</span>
      </div>
      {loading ? <Loading /> : error ? <Alert type="error">{error}</Alert> : documents.length === 0
        ? <p className="iz-small iz-muted">{t('bus.documentsEmpty')}</p>
        : <div className="iz-detail-grid">
            {documents.map((doc) => <DocumentItem
              key={String(doc.id)}
              doc={doc}
              canManage={canManage}
              onDownload={() => void download(doc)}
              onSave={(date) => void saveExpiry(doc, date)}
              onDelete={() => setDeleting(doc)}
            />)}
          </div>}
      {canManage && (
        <div className="iz-flex iz-wrap" style={{ marginTop: 14, gap: 8 }}>
          <select className="iz-input" value={type} onChange={(event) => setType(event.target.value)} style={{ maxWidth: 200 }}>
            {DOCUMENT_TYPES.map((value) => <option key={value} value={value}>{translateValue(lang, value)}</option>)}
          </select>
          <input className="iz-input" type="date" value={expireLe} title={t('bus.docExpiry')} onChange={(event) => setExpireLe(event.target.value)} style={{ maxWidth: 170 }} />
          <label className="iz-btn iz-btn-outline iz-btn-sm" style={{ cursor: 'pointer' }}>
            {fichier ? fichier.nomFichier : t('bus.docChooseFile')}
            <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={pick} style={{ display: 'none' }} />
          </label>
          <button className="iz-btn iz-btn-primary iz-btn-sm" disabled={!fichier || busy} onClick={() => void add()}>
            {busy ? t('bus.docUploading') : t('bus.docAdd')}
          </button>
        </div>
      )}
      {deleting && <ConfirmDialog message={t('bus.docDeleteConfirm', { name: String(deleting.nomFichier ?? '') })} onCancel={() => setDeleting(null)} onConfirm={() => void remove()} />}
    </div>
  )
}

function DocumentItem({ doc, canManage, onDownload, onSave, onDelete }: {
  doc: IZRecord
  canManage: boolean
  onDownload: () => void
  onSave: (date: string) => void
  onDelete: () => void
}) {
  const { t, lang } = useApp()
  const current = typeof doc.expireLe === 'string' ? doc.expireLe : ''
  const [date, setDate] = useState(current)
  return (
    <div className="iz-detail-item">
      <span>{translateValue(lang, String(doc.type ?? ''))}</span>
      <strong style={{ wordBreak: 'break-word' }}>{String(doc.nomFichier ?? '')}</strong>
      <div><StatusBadge status={String(doc.statut ?? '')} /></div>
      <div className="iz-small iz-muted" style={{ marginTop: 6 }}>
        {t('bus.docExpiry')} : {current ? formatDocumentDate(current) : t('bus.docNoExpiry')}
        {doc.taille ? ` — ${formatFileSize(Number(doc.taille))}` : ''}
      </div>
      <div className="iz-flex iz-wrap" style={{ marginTop: 10, gap: 6 }}>
        <IconAction label={t('bus.docDownload')} onClick={onDownload}><Download size={15} /></IconAction>
        {canManage && <IconAction danger label={t('common.delete')} onClick={onDelete}><Trash2 size={15} /></IconAction>}
      </div>
      {canManage && (
        <div className="iz-flex iz-wrap" style={{ marginTop: 8, gap: 6 }}>
          <input className="iz-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} style={{ maxWidth: 170 }} />
          <button className="iz-btn iz-btn-primary iz-btn-sm" disabled={date === current} onClick={() => onSave(date)}>{t('common.save')}</button>
        </div>
      )}
    </div>
  )
}

function formatDocumentDate(value: string): string {
  const [y, m, d] = value.split('-')
  return d && m && y ? `${d}/${m}/${y}` : value
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`
}

export function BusPage({ plate }: { plate: string }) {
  const { t, lang, user, route, navigate, notify } = useApp()
  const staff = (user?.role === 'admin' || user?.role === 'superadmin') || user?.role === 'controleur'
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin'
  const profilBloque = user?.role === 'controleur' && !user.profilComplet
  const { data, loading, error, reload, setData } = useAsync(() => staff ? izApi.controlVehicle(plate) : izApi.vehicle(plate), [plate, staff])
  // Équipage et attestations : réservés aux agents ; le scan sans compte
  // n'affiche que le propriétaire, la coopérative et l'état du bus.
  const attestations = useAsync(
    () => staff && data?.immatriculation
      ? izApi.vehicleAttestationsStaff(String(data.immatriculation))
      : Promise.resolve(null),
    [staff, data?.immatriculation],
  )
  const [qr, setQr] = useState(new URLSearchParams(route.split('?')[1]).get('qr') === '1')
  // Consultation sans compte (scan du QR) : la position du visiteur est
  // transmise aux administrateurs, une seule fois par ouverture.
  const reportedScan = useRef(false)
  useEffect(() => {
    if (staff || !data?.immatriculation || reportedScan.current) return
    reportedScan.current = true
    void geolocate(8000).then((coords) => {
      if (!coords) return
      void izApi.reportPublicScan({ immatriculation: String(data.immatriculation), ...coords }).catch(() => {})
    })
  }, [staff, data?.immatriculation])
  const [action, setAction] = useState<'impound' | 'release' | null>(null)
  const [motif, setMotif] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!data || !action || busy) return
    setBusy(true)
    try {
      if (action === 'impound') await izApi.impoundVehicle(data.id, { motif: motif.trim() })
      else await izApi.releaseVehicle(data.id)
      setAction(null)
      setMotif('')
      await reload()
      notify(t(action === 'impound' ? 'bus.impoundSaved' : 'bus.releaseSaved'), 'success')
    } catch (reason) { notify(translateError(lang, reason, 'bus.actionFailed'), 'error') }
    finally { setBusy(false) }
  }
  return <>
    <PageHead title={t('bus.title', { plate })} subtitle={staff ? t('bus.staffSubtitle') : t('bus.publicSubtitle')} />
    {loading ? <Loading /> : error ? <Alert type="error">{error}</Alert> : data && <>
      <div className="iz-card">
        <BusInformation
          vehicle={data}
          staff={staff}
          canEditPhoto={staff}
          onPhotoChanged={(photoUrl) => setData({ ...data, photoUrl })}
          onOwnerPhotoChanged={(photoUrl) => setData({ ...data, proprietairePhoto: photoUrl })}
        />
        {profilBloque && (
          <div style={{ marginTop: 14 }}>
            <Alert type="error">
              {t('bus.profileRequired')}{' '}
              <button className="iz-btn iz-btn-primary iz-btn-sm" onClick={() => navigate('/controle/profil')}>{t('signal.myProfile')}</button>
            </Alert>
          </div>
        )}
        <div className="iz-flex iz-wrap" style={{ marginTop: 20 }}>
          <button className="iz-btn iz-btn-primary" onClick={() => navigate(`/signaler?${new URLSearchParams({ plaque: data.immatriculation })}`)}>{t('bus.report')}</button>
          {(user?.role === 'admin' || user?.role === 'superadmin') && <button className="iz-btn iz-btn-outline" onClick={() => setQr(true)}>{t('bus.showQr')}</button>}
          {staff && <button className="iz-btn iz-btn-outline" onClick={() => navigate(`/controle/scan?${new URLSearchParams({ plaque: data.immatriculation })}`)}>{t('bus.saveControl')}</button>}
          {staff && !data.activeImpound && data.statut !== 'En fourrière' && <button className="iz-btn iz-btn-danger" disabled={profilBloque} onClick={() => setAction('impound')}>{t('bus.impound')}</button>}
          {(user?.role === 'admin' || user?.role === 'superadmin') && data.activeImpound && <button className="iz-btn iz-btn-outline" onClick={() => setAction('release')}>{t('bus.release')}</button>}
          {!staff && <button className="iz-btn iz-btn-outline" onClick={() => navigate(`/connexion?${new URLSearchParams({ retour: `/bus?${new URLSearchParams({ plaque: plate })}` })}`)}>{t('bus.loginAgent')}</button>}
        </div>
      </div>
      {attestations.data && (attestations.data.capacite || attestations.data.receveur) && (
        <div className="iz-card" style={{ marginTop: 16 }}>
          <div className="iz-section-head">
            <h3>{t('bus.attestationsTitle')}</h3>
            {isAdmin && <button className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => navigate('/admin/attestations')}>{t('bus.manage')}</button>}
          </div>
          <div className="iz-detail-grid">
            {attestations.data.capacite && <CrewAttestation type="capacite" row={attestations.data.capacite} />}
            {attestations.data.receveur && <CrewAttestation type="receveur" row={attestations.data.receveur} />}
          </div>
        </div>
      )}
      {staff && data.immatriculation && <BusDocuments plate={String(data.immatriculation)} canManage={isAdmin} />}
      {staff && data.activeImpound && <div style={{ marginTop: 16 }}><Alert type="error">{t('bus.impoundAlert', { motif: String(data.activeImpound.motif ?? '') })}</Alert></div>}
      {staff && data.scans?.length > 0 && <div className="iz-card" style={{ marginTop: 16 }}><h3>{t('bus.lastScans')}</h3><ul>{data.scans.map((scan: IZRecord) => <li key={scan.id}>{String(scan.scanTime ?? '').slice(0, 16).replace('T', ' ')} — {translateValue(lang, scan.resultat)}</li>)}</ul></div>}
      {qr && (user?.role === 'admin' || user?.role === 'superadmin') && <VehicleQrDialog immatriculation={data.immatriculation} onClose={() => setQr(false)} />}
    </>}
    {action && <Modal title={action === 'impound' ? t('bus.confirmImpoundTitle') : t('bus.confirmReleaseTitle')} onClose={() => { if (!busy) setAction(null) }}>
      <form className="iz-form-grid" onSubmit={submit}>
        <p className="full">{t('bus.confirmVehicle', { plate })}</p>
        {action === 'impound' && <Field label={t('bus.motifRequired')} full><textarea className="iz-textarea" required minLength={3} maxLength={1000} value={motif} onChange={(event) => setMotif(event.target.value)} /></Field>}
        <button className="iz-btn iz-btn-danger full" disabled={busy || (action === 'impound' && motif.trim().length < 3)} type="submit">{busy ? t('common.saving') : t('bus.confirm')}</button>
      </form>
    </Modal>}
  </>
}

export function ImpoundsPage() {
  const { t, lang, navigate, user, notify } = useApp()
  const { data, loading, error, reload } = useAsync(() => izApi.impounds(), [])
  const [deleting, setDeleting] = useState<IZRecord | null>(null)
  const [resetting, setResetting] = useState<IZRecord | null>(null)
  const [busyReset, setBusyReset] = useState(false)
  const [viewingAgent, setViewingAgent] = useState<number | null>(null)
  const isSuper = user?.role === 'superadmin'
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin'
  const staff = isAdmin || user?.role === 'controleur'
  const [filtre, setFiltre] = useState('')
  const filtreTexte = sansAccentLocal(filtre.trim())
  const lignes = (data ?? []).filter((row) => !filtreTexte || sansAccentLocal(
    [row.immatriculation, row.motif, row.createdByName, row.agentNom, row.agentPrenom,
     row.agentCin, row.agentFonction, row.agentMatricule, row.agentTelephone, row.releasedByName]
      .filter(Boolean).join(' ')).includes(filtreTexte))
  /* Mise en fourrière directe depuis cette page : on choisit le bus dans la
     liste du personnel, puis on saisit le motif. */
  const [adding, setAdding] = useState(false)
  const [choix, setChoix] = useState<IZRecord | null>(null)
  const [recherche, setRecherche] = useState('')
  const [motifAjout, setMotifAjout] = useState('')
  const [busyAjout, setBusyAjout] = useState(false)
  const { data: vehicules, loading: chargementVehicules } = useAsync(
    () => (adding ? izApi.controlVehicles() : Promise.resolve([] as IZRecord[])),
    [adding],
  )
  const terme = sansAccentLocal(recherche.trim())
  const disponibles = (vehicules ?? [])
    .filter((vehicule) => vehicule.statut !== 'En fourrière')
    .filter((vehicule) => !terme || sansAccentLocal(`${vehicule.immatriculation ?? ''} ${vehicule.proprietaireNom ?? ''}`).includes(terme))
  const fermerAjout = () => {
    setAdding(false)
    setChoix(null)
    setRecherche('')
    setMotifAjout('')
  }
  const ajouter = async () => {
    if (!choix || busyAjout || motifAjout.trim().length < 3) return
    setBusyAjout(true)
    try {
      await izApi.impoundVehicle(Number(choix.id), { motif: motifAjout.trim() })
      notify(t('bus.impoundSaved'), 'success')
      fermerAjout()
      await reload()
    } catch (reason) {
      notify(translateError(lang, reason, 'bus.actionFailed'), 'error')
    } finally {
      setBusyAjout(false)
    }
  }
  const remove = async () => {
    if (!deleting) return
    try {
      await izApi.deleteImpound(Number(deleting.id))
      notify(t('impound.deleted'), 'success')
      setDeleting(null)
      await reload()
    } catch (cause) {
      notify(translateError(lang, cause, 'impound.deleteFailed'), 'error')
    }
  }
  const resetCount = async () => {
    if (!resetting || busyReset) return
    setBusyReset(true)
    try {
      await izApi.resetImpoundCount(Number(resetting.vehicleId))
      notify(t('impound.resetDone'), 'success')
      setResetting(null)
      await reload()
    } catch (cause) {
      notify(translateError(lang, cause, 'impound.resetFailed'), 'error')
    } finally {
      setBusyReset(false)
    }
  }
  return <>
    <PageHead title={t('impound.title')} subtitle={t('impound.subtitle')} action={
      <div className="iz-flex iz-wrap">
        {staff && <button className="iz-btn iz-btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> {t('impound.new')}</button>}
        {isAdmin && <ExportButton cible="fourriere" label="Excel" />}
      </div>
    } />
    {loading ? <Loading /> : error ? <Alert type="error">{error}</Alert> : (
      <div className="iz-fourriere">
        <div className="iz-fourriere-tools">
          <input
            className="iz-input"
            type="search"
            value={filtre}
            onChange={(event) => setFiltre(event.target.value)}
            placeholder={t('impound.searchList')}
          />
          <span className="iz-fourriere-total">{t('impound.total', { n: lignes.length })}</span>
        </div>
        {lignes.length === 0 ? <p className="iz-list-empty">{t('impound.empty')}</p> : (
          <div className="iz-fourriere-grid">
            {lignes.map((row) => {
              const sorti = !!row.releasedAt
              const dateHeure = (valeur: unknown) => valeur ? String(valeur).slice(0, 16).replace('T', ' ') : ''
              return (
                <article key={String(row.id)} className="iz-fourriere-card">
                  <div className="iz-fourriere-head">
                    <button
                      type="button"
                      className="iz-fourriere-plate"
                      title={t('impound.openSheet')}
                      onClick={() => navigate(`/bus?${new URLSearchParams({ plaque: row.immatriculation })}`)}
                    >
                      {String(row.immatriculation ?? '—')}
                    </button>
                    <div className="iz-fourriere-tags">
                      <span className={`iz-badge ${sorti ? 'iz-badge-green' : 'iz-badge-red'}`}>
                        <span className="iz-dot" />
                        {sorti ? t('impound.out') : translateValue(lang, 'En fourrière')}
                      </span>
                      <span className="iz-badge iz-badge-blue" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {t('impound.times', { n: Number(row.nbFourrieres ?? 0) })}
                      </span>
                    </div>
                  </div>
                  <p className="iz-fourriere-motif"><span>{t('impound.motif')}</span>{row.motif}</p>
                  <dl className="iz-fourriere-meta">
                    <div>
                      <dt>{t('impound.agent')}</dt>
                      <dd>
                        <AgentIdentityButton
                          id={isAdmin ? row.agentId : null}
                          name={[row.agentPrenom, row.agentNom].filter(Boolean).join(' ') || row.createdByName}
                          onOpen={setViewingAgent}
                        />
                      </dd>
                    </div>
                    <div><dt>{t('impound.entry')}</dt><dd>{dateHeure(row.createdAt) || '—'}</dd></div>
                    <div><dt>{t('impound.exit')}</dt><dd>{sorti ? dateHeure(row.releasedAt) : translateValue(lang, 'En fourrière')}</dd></div>
                    {isAdmin && <>
                      <div><dt>{t('control.cin')}</dt><dd className="iz-mono">{row.agentCin ?? '—'}</dd></div>
                      <div><dt>{t('control.fonction')}</dt><dd>{row.agentFonction ?? '—'}</dd></div>
                      <div><dt>{t('control.matricule')}</dt><dd className="iz-mono">{row.agentMatricule ?? '—'}</dd></div>
                      <div><dt>{t('control.phone')}</dt><dd>{row.agentTelephone ?? '—'}</dd></div>
                    </>}
                  </dl>
                  {isSuper && (
                    <div className="iz-fourriere-actions">
                      <button className="iz-btn iz-btn-outline iz-btn-sm" disabled={busyReset} onClick={() => setResetting(row)}>{t('impound.reset')}</button>
                      <IconAction danger label={t('common.delete')} onClick={() => setDeleting(row)}><Trash2 size={15} /></IconAction>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>
    )}
    {deleting && (
      <ConfirmDialog
        message={t('impound.deleteConfirm', { plate: String(deleting.immatriculation ?? '') })}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void remove()}
      />
    )}
    {resetting && (
      <Modal
        title={t('impound.resetTitle')}
        onClose={() => { if (!busyReset) setResetting(null) }}
        footer={<>
          <button className="iz-btn iz-btn-outline" disabled={busyReset} onClick={() => setResetting(null)}>{t('common.cancel')}</button>
          <button className="iz-btn iz-btn-primary" disabled={busyReset} onClick={() => void resetCount()}>{busyReset ? t('common.saving') : t('impound.reset')}</button>
        </>}
      >
        <p>{t('impound.resetConfirm', { plate: String(resetting.immatriculation ?? '') })}</p>
      </Modal>
    )}
    {adding && (
      <Modal
        title={t('impound.newTitle')}
        onClose={() => { if (!busyAjout) fermerAjout() }}
        wide
        footer={<>
          <button className="iz-btn iz-btn-outline" disabled={busyAjout} onClick={fermerAjout}>{t('common.cancel')}</button>
          <button className="iz-btn iz-btn-danger" disabled={busyAjout || !choix || motifAjout.trim().length < 3} onClick={() => void ajouter()}>
            {busyAjout ? t('common.saving') : t('impound.submit')}
          </button>
        </>}
      >
        <Field label={t('common.search')} full>
          <input
            className="iz-input"
            type="search"
            value={recherche}
            onChange={(event) => setRecherche(event.target.value)}
            placeholder={t('impound.search')}
          />
        </Field>
        {chargementVehicules ? <Loading /> : (
          <div style={{ maxHeight: 260, overflowY: 'auto', marginTop: 12 }}>
            {disponibles.length === 0 ? (
              <p className="iz-small iz-muted">{t('impound.none')}</p>
            ) : disponibles.map((vehicule) => (
              <button
                key={String(vehicule.id)}
                type="button"
                className={String(choix?.id) === String(vehicule.id) ? 'iz-veh-option active' : 'iz-veh-option'}
                onClick={() => setChoix(vehicule)}
              >
                <span className="iz-veh-plate">{String(vehicule.immatriculation ?? '')}</span>
                <StatusBadge status={vehicule.statut} />
                <span className="iz-veh-owner">{vehicule.proprietaireNom ?? '—'}</span>
              </button>
            ))}
          </div>
        )}
        <div style={{ marginTop: 14 }}>
          <Field label={t('bus.motifRequired')} full>
            <textarea
              className="iz-textarea"
              minLength={3}
              maxLength={1000}
              value={motifAjout}
              onChange={(event) => setMotifAjout(event.target.value)}
            />
          </Field>
        </div>
      </Modal>
    )}
    {viewingAgent && <AgentProfileDialog id={viewingAgent} onClose={() => setViewingAgent(null)} />}
  </>
}
