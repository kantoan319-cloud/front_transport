import { useMemo, useRef, useState } from 'react'
import { Download, Eye, ImagePlus, Pencil, Plus, Printer, RefreshCw, TriangleAlert } from 'lucide-react'
import { izApi } from './api'
import type { IZRecord } from './api'
import {
  Alert, Field, IconAction, Loading, Modal, PageHead, StatusBadge, useApp, useAsync,
} from './components'
import { translateError, translateValue } from './i18n'
import { DataTable } from './DataTable'
import { attestationState } from './attestation-utils'
import {
  downloadAttestationDocument, openAttestationPrintWindow, renderAttestationWindow,
} from './attestation-document'
import { photoDataUrl } from './photo'

type AttestationType = 'capacite' | 'receveur'

const typeKey = (type: AttestationType) => (type === 'capacite' ? 'att.cap' : 'att.rec')

const dateOnly = (value: unknown) => {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value ?? ''))
  return match ? match[1] : ''
}

const holder = (row: IZRecord, fallback = '') =>
  [row.nom, row.prenoms].filter(Boolean).join(' ') || fallback

const number = (row: IZRecord) =>
  String(row.numero_attestation || row.numero_attestation_receveur || '—')

type Translate = (key: string) => string

function detailFields(type: AttestationType, row: IZRecord, t: Translate): [string, unknown][] {
  const common: [string, unknown][] = [
    [t('att.fNumber'), number(row)],
    [t('att.fLast'), row.nom],
    [t('att.fFirst'), row.prenoms],
    [t('att.fBirth'), dateOnly(row.date_naissance) || row.naissance_texte],
    [t('att.fBirthPlace'), row.lieu_naissance],
  ]
  if (type === 'capacite') {
    return [
      ...common,
      [t('att.fPermis'), row.permis_numero],
      [t('att.fPermisCat'), row.permis_categorie],
      [t('att.fPermisDate'), dateOnly(row.permis_delivre_le) || row.permis_delivre_texte],
      [t('att.fPermisPlace'), row.permis_delivre_lieu],
      [t('att.fExam'), dateOnly(row.date_examen) || row.date_examen_texte],
      [t('att.fCert'), row.numero_certificat],
      [t('att.fUntil'), dateOnly(row.valable_jusquau) || row.valable_texte],
      [t('common.status'), attestationState(row)],
      [t('att.fSource'), row.fichier_source],
      [t('att.fRemark'), row.remarque],
    ]
  }
  return [
    ...common,
    [t('att.fCin'), row.cin],
    [t('att.fCinDate'), dateOnly(row.cin_delivree_le) || row.cin_texte],
    [t('att.fCinPlace'), row.cin_delivree_lieu],
    [t('att.fExam'), dateOnly(row.date_examen) || row.date_examen_texte],
    [t('att.fRecNumber'), row.numero_attestation_receveur],
    [t('att.fUntil'), dateOnly(row.valable_jusquau) || row.valable_texte],
    [t('common.status'), attestationState(row)],
    [t('att.fSource'), row.fichier_source],
    [t('att.fRemark'), row.remarque],
  ]
}

interface FormFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'date'
  required?: boolean
  full?: boolean
  placeholder?: string
}

function FormField({ label, value, onChange, type = 'text', required, full, placeholder }: FormFieldProps) {
  return (
    <Field label={label} full={full}>
      <input
        className="iz-input"
        type={type}
        required={required}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  )
}

export function AdminAttestations() {
  const { t, lang, notify, navigate, route } = useApp()
  const [type, setType] = useState<AttestationType>(() => {
    const query = route.split('?')[1]
    return query && new URLSearchParams(query).get('type') === 'receveur' ? 'receveur' : 'capacite'
  })
  const [unlinkedOnly, setUnlinkedOnly] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [status, setStatus] = useState('')
  const [target, setTarget] = useState<IZRecord | null>(null)
  const [detail, setDetail] = useState<IZRecord | null>(null)
  const [selectedBus, setSelectedBus] = useState<number | null>(null)
  const [busQuery, setBusQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [createType, setCreateType] = useState<AttestationType>('capacite')
  const [form, setForm] = useState<Record<string, string>>({})
  const [formPhoto, setFormPhoto] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoVersion, setPhotoVersion] = useState(0)
  const [renewTarget, setRenewTarget] = useState<IZRecord | null>(null)
  const [renewDate, setRenewDate] = useState('')
  const [renewing, setRenewing] = useState(false)
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const formRef = useRef<HTMLFormElement>(null)

  const { data, loading, error, reload, setData } = useAsync(
    () => izApi.adminAttestations(type, showHistory),
    [type, showHistory],
  )
  const vehicles = useAsync(() => izApi.adminVehicles({ limit: 500 }), [])

  const switchType = (next: AttestationType) => {
    if (next === type) return
    setData(null)
    setUnlinkedOnly(false)
    setStatus('')
    setType(next)
  }

  const rows = useMemo(() => {
    const source = data ?? []
    return source.filter((row) => {
      if (unlinkedOnly && row.vehicle_id != null) return false
      if (status && attestationState(row) !== status) return false
      return true
    })
  }, [data, status, unlinkedOnly])

  const buses = useMemo(() => {
    const needle = busQuery.trim().toLocaleLowerCase()
    const list = (vehicles.data ?? []).filter((vehicle) => {
      if (!needle) return true
      return [vehicle.immatriculation, vehicle.ligne, vehicle.proprietaireNom, vehicle.cooperativeCode]
        .join(' ')
        .toLocaleLowerCase()
        .includes(needle)
    })
    return list.slice(0, 40)
  }, [busQuery, vehicles.data])

  const openLink = (row: IZRecord) => {
    setTarget(row)
    setSelectedBus(row.vehicle_id == null ? null : Number(row.vehicle_id))
    setBusQuery('')
  }

  const submitLink = async (vehicleId: number | null) => {
    if (!target || busy) return
    setBusy(true)
    try {
      await izApi.linkAttestation(type, Number(target.id), vehicleId)
      notify(vehicleId === null ? t('att.detached') : t('att.linked'), 'success')
      setTarget(null)
      await reload()
    } catch (reason) {
      notify(translateError(lang, reason, 'att.linkFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const openCreate = (kind: AttestationType) => {
    setEditingId(null)
    setCreateType(kind)
    setForm({})
    setFormPhoto(null)
    setCreateOpen(true)
  }

  const openEdit = (row: IZRecord) => {
    setEditingId(Number(row.id))
    setCreateType(type)
    setForm({
      numeroAttestation: String(row.numero_attestation || row.numero_attestation_receveur || ''),
      numeroCertificat: String(row.numero_certificat || ''),
      numeroAttestationReceveur: String(row.numero_attestation_receveur || ''),
      nom: String(row.nom || ''),
      prenoms: String(row.prenoms || ''),
      dateNaissance: dateOnly(row.date_naissance),
      lieuNaissance: String(row.lieu_naissance || ''),
      permisNumero: String(row.permis_numero || ''),
      permisCategorie: String(row.permis_categorie || ''),
      permisDelivreLe: dateOnly(row.permis_delivre_le),
      permisDelivreLieu: String(row.permis_delivre_lieu || ''),
      cin: String(row.cin || ''),
      cinDelivreeLe: dateOnly(row.cin_delivree_le),
      cinDelivreeLieu: String(row.cin_delivree_lieu || ''),
      dateExamen: dateOnly(row.date_examen),
      valableJusquau: dateOnly(row.valable_jusquau),
      remarque: String(row.remarque || ''),
    })
    setFormPhoto(null)
    setCreateOpen(true)
  }

  const submitCreate = async () => {
    if (saving || !formRef.current?.reportValidity()) return
    setSaving(true)
    try {
      const payload: IZRecord = {}
      for (const [key, raw] of Object.entries(form)) {
        const value = raw.trim()
        if (value) payload[key] = value
      }
      if (formPhoto) payload.photo = formPhoto
      if (editingId != null) {
        await izApi.updateAttestation(createType, editingId, payload)
        notify(t('att.edited'), 'success')
      } else {
        await izApi.createAttestation(createType, payload)
        notify(t('att.created'), 'success')
      }
      setCreateOpen(false)
      setEditingId(null)
      if (createType !== type && editingId == null) {
        setData(null)
        setUnlinkedOnly(false)
        setStatus('')
        setType(createType)
      } else {
        await reload()
      }
    } catch (reason) {
      notify(translateError(lang, reason, editingId != null ? 'att.editFailed' : 'att.createFailed'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const openRenew = (row: IZRecord) => {
    setDetail(null)
    setRenewTarget(row)
    setRenewDate('')
  }

  const submitRenew = async () => {
    if (!renewTarget || renewing || !renewDate) return
    setRenewing(true)
    try {
      await izApi.renewAttestation(type, Number(renewTarget.id), renewDate)
      notify(t('att.renewed'), 'success')
      setRenewTarget(null)
      await reload()
    } catch (reason) {
      notify(translateError(lang, reason, 'att.renewFailed'), 'error')
    } finally {
      setRenewing(false)
    }
  }

  const loadPhoto = async (row: IZRecord): Promise<string | null> => {
    if (!row.photoDisponible) return null
    try {
      return await izApi.attestationPhotoData(type, Number(row.id))
    } catch {
      return null
    }
  }

  const printRow = (row: IZRecord) => {
    const printWindow = openAttestationPrintWindow()
    if (!printWindow) {
      notify(t('att.printBlocked'), 'error')
      return
    }
    void loadPhoto(row).then((photo) => renderAttestationWindow(printWindow, type, row, photo))
  }

  const downloadRow = async (row: IZRecord) => {
    try {
      const photo = await loadPhoto(row)
      await downloadAttestationDocument(type, row, photo)
    } catch (reason) {
      notify(translateError(lang, reason, 'att.pdfFailed'), 'error')
    }
  }

  const uploadDetailPhoto = async (file: File) => {
    if (!detail || photoBusy) return
    setPhotoBusy(true)
    try {
      const data = await photoDataUrl(file)
      await izApi.setAttestationPhoto(type, Number(detail.id), data)
      setDetail({ ...detail, photoDisponible: true })
      // Mettre à jour la ligne de la liste : sinon l'impression et le PDF
      // croient encore qu'il n'y a pas de photo.
      setData((rows) => rows?.map((row) =>
        Number(row.id) === Number(detail.id) ? { ...row, photoDisponible: true } : row,
      ) ?? rows)
      setPhotoVersion((value) => value + 1)
      notify(t('att.photoSaved'), 'success')
    } catch (reason) {
      notify(translateError(lang, reason, 'att.photoFailed'), 'error')
    } finally {
      setPhotoBusy(false)
    }
  }

  const removeDetailPhoto = async () => {
    if (!detail || photoBusy) return
    setPhotoBusy(true)
    try {
      await izApi.setAttestationPhoto(type, Number(detail.id), null)
      setDetail({ ...detail, photoDisponible: false })
      setData((rows) => rows?.map((row) =>
        Number(row.id) === Number(detail.id) ? { ...row, photoDisponible: false } : row,
      ) ?? rows)
      setPhotoVersion((value) => value + 1)
      notify(t('att.photoSaved'), 'success')
    } catch (reason) {
      notify(translateError(lang, reason, 'att.photoFailed'), 'error')
    } finally {
      setPhotoBusy(false)
    }
  }

  const unlink = async (row: IZRecord) => {
    if (busy) return
    setBusy(true)
    try {
      await izApi.linkAttestation(type, Number(row.id), null)
      notify(t('att.detached'), 'success')
      await reload()
    } catch (reason) {
      notify(translateError(lang, reason, 'att.linkFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const replacement = target && selectedBus != null
    ? (data ?? []).find((row) => row.vehicle_id != null
      && Number(row.vehicle_id) === selectedBus
      && Number(row.id) !== Number(target.id))
    : undefined
  const selectedVehicle = (vehicles.data ?? []).find((vehicle) => Number(vehicle.id) === selectedBus)
  const setField = (key: string, value: string) =>
    setForm((current) => ({ ...current, [key]: value }))

  return (
    <>
      <PageHead
        title={t('att.title')}
        subtitle={t('att.subtitle')}
        action={
          <div className="iz-flex iz-wrap" style={{ gap: 8 }}>
            <button type="button" className="iz-btn iz-btn-outline" onClick={() => openCreate('capacite')}>
              <Plus size={15} aria-hidden="true" /> {t('att.newCap')}
            </button>
            <button type="button" className="iz-btn iz-btn-outline" onClick={() => openCreate('receveur')}>
              <Plus size={15} aria-hidden="true" /> {t('att.newRec')}
            </button>
          </div>
        }
      />

      <div className="iz-card" style={{ marginBottom: 16 }}>
        <div className="iz-flex iz-wrap" style={{ gap: 10, alignItems: 'center' }}>
          <button
            type="button"
            className={`iz-btn ${type === 'capacite' ? 'iz-btn-primary' : 'iz-btn-outline'}`}
            onClick={() => switchType('capacite')}
          >
            {t('att.capPlural')}
          </button>
          <button
            type="button"
            className={`iz-btn ${type === 'receveur' ? 'iz-btn-primary' : 'iz-btn-outline'}`}
            onClick={() => switchType('receveur')}
          >
            {t('att.recPlural')}
          </button>
          <label className="iz-flex iz-small" style={{ gap: 6, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={unlinkedOnly}
              onChange={(event) => setUnlinkedOnly(event.target.checked)}
            />
            {t('att.unlinkedOnly')}
          </label>
          <label className="iz-flex iz-small" style={{ gap: 6, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={showHistory}
              onChange={(event) => setShowHistory(event.target.checked)}
            />
            {t('att.includeHistory')}
          </label>
          <label className="iz-flex iz-small" style={{ gap: 6, alignItems: 'center' }}>
            {t('common.status')}
            <select className="iz-select" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{t('att.all')}</option>
              <option value="Valable">{t('att.valid')}</option>
              <option value="Expirée">{t('att.expired')}</option>
              <option value="Validité inconnue">{t('att.unknownValidity')}</option>
            </select>
          </label>
          {data && (
            <span className="iz-small iz-muted">
              {showHistory
                ? t('att.countHistory', { rows: rows.length, total: data.length })
                : t('att.countUnique', { rows: rows.length, total: data.length })}
            </span>
          )}
        </div>
      </div>

      {error && <Alert type="error">{error}</Alert>}
      {loading ? <Loading /> : (
        <DataTable
          key={type}
          rows={rows}
          rowKey={(row) => String(row.id)}
          rowLabel={(row) => holder(row, t('att.holderFallback'))}
          searchText={(row) => [
            row.nom, row.prenoms, row.numero_attestation, row.numero_attestation_receveur,
            row.cin, row.permis_numero, row.busImmatriculation, row.busLigne,
            row.fichier_source, row.remarque,
          ].join(' ')}
          searchPlaceholder={t('att.searchPlaceholder')}
          initialSort="validite"
          empty={<p className="iz-list-empty">{t('att.empty')}</p>}
          columns={[
            {
              key: 'titulaire', label: t('att.colHolder'),
              sortValue: (row) => holder(row),
              render: (row) => {
                const expired = attestationState(row) === 'Expirée'
                return <div>
                  <strong>{holder(row, t('att.holderFallback'))}</strong>
                  {expired && (
                    <span className="iz-badge iz-badge-red" style={{ marginLeft: 6, verticalAlign: 'middle' }}>
                      <TriangleAlert size={12} aria-hidden="true" /> {t('att.expired')}
                    </span>
                  )}
                  <div className="iz-small iz-muted">
                    {type === 'capacite'
                      ? t('att.permisLine', { cat: row.permis_categorie || '—', num: row.permis_numero || '—' })
                      : t('att.cinLine', { cin: row.cin || '—' })}
                  </div>
                </div>
              },
            },
            {
              key: 'numero', label: t('att.colNumber'),
              sortValue: (row) => number(row),
              render: (row) => <span className="iz-mono iz-small">{number(row)}</span>,
            },
            {
              key: 'validite', label: t('att.colValidity'),
              sortValue: (row) => dateOnly(row.valable_jusquau) || String(row.statut ?? ''),
              render: (row) => {
                const state = attestationState(row)
                return <div className="iz-small iz-nowrap">
                  <div>{dateOnly(row.valable_jusquau) || row.valable_texte || '—'}</div>
                  {state === 'Expirée'
                    ? <span className="iz-badge iz-badge-red"><TriangleAlert size={12} aria-hidden="true" /> {t('att.expired')}</span>
                    : <StatusBadge status={state} />}
                </div>
              },
            },
            {
              key: 'bus', label: t('att.colBus'),
              sortValue: (row) => String(row.busImmatriculation ?? ''),
              render: (row) => row.busImmatriculation
                ? <button
                    type="button"
                    className="iz-btn iz-btn-outline iz-btn-sm"
                    onClick={() => navigate(`/bus?${new URLSearchParams({ plaque: String(row.busImmatriculation) })}`)}
                  >
                    {row.busImmatriculation}
                  </button>
                : <span className="iz-small iz-muted">{t('att.notLinked')}</span>,
            },
          ]}
          actions={(row) => (
            <div className="iz-flex iz-wrap" style={{ gap: 6 }}>
              <button className="iz-btn iz-btn-primary iz-btn-sm" onClick={() => openLink(row)}>
                {row.vehicle_id == null ? t('att.linkBus') : t('att.changeBus')}
              </button>
              {row.vehicle_id != null && (
                <button
                  className="iz-btn iz-btn-outline iz-btn-sm"
                  disabled={busy}
                  onClick={() => void unlink(row)}
                >
                  {t('att.unlink')}
                </button>
              )}
              <IconAction label={t('common.edit')} onClick={() => openEdit(row)}><Pencil size={15} /></IconAction>
              <IconAction label={t('att.renew')} onClick={() => openRenew(row)}><RefreshCw size={15} /></IconAction>
              <IconAction label={t('att.print')} onClick={() => printRow(row)}><Printer size={15} /></IconAction>
              <IconAction label={t('att.downloadPdf')} onClick={() => void downloadRow(row)}><Download size={15} /></IconAction>
              <IconAction label={t('common.details')} onClick={() => setDetail(row)}><Eye size={15} /></IconAction>
            </div>
          )}
        />
      )}

      {target && (
        <Modal
          title={`${target.vehicle_id == null ? t('att.linkTitle') : t('att.changeTitle')} — ${t(typeKey(type))}`}
          onClose={() => { if (!busy) setTarget(null) }}
          footer={
            <>
              <button className="iz-btn iz-btn-outline" disabled={busy} onClick={() => setTarget(null)}>{t('common.cancel')}</button>
              <button
                className="iz-btn iz-btn-primary"
                disabled={busy || selectedBus == null}
                onClick={() => void submitLink(selectedBus)}
              >
                {busy ? t('att.saving') : t('att.saveLink')}
              </button>
            </>
          }
        >
          <p className="iz-small iz-muted" style={{ marginTop: 0 }}>
            {holder(target, t('att.holderFallback'))} — {number(target)}
          </p>
          {target.busImmatriculation && (
            <p className="iz-small">
              {t('att.currentBus')} <strong>{target.busImmatriculation}</strong>
            </p>
          )}
          <Field label={t('att.searchBus')} full>
            <input
              className="iz-input"
              value={busQuery}
              onChange={(event) => setBusQuery(event.target.value)}
              placeholder={t('att.busPlaceholder')}
              autoFocus
            />
          </Field>
          {vehicles.loading && <Loading />}
          {vehicles.error && <Alert type="error">{vehicles.error}</Alert>}
          {!vehicles.loading && (
            <div style={{ maxHeight: 300, overflow: 'auto', border: '1px solid #d8d8d8', borderRadius: 10, marginTop: 10 }}>
              {buses.length === 0 ? (
                <p className="iz-small iz-muted" style={{ padding: 12, margin: 0 }}>{t('att.noBusMatch')}</p>
              ) : buses.map((vehicle) => {
                const active = Number(vehicle.id) === selectedBus
                return (
                  <button
                    type="button"
                    key={String(vehicle.id)}
                    className="iz-btn iz-btn-ghost"
                    style={{
                      display: 'block', width: '100%', textAlign: 'left', borderRadius: 0,
                      background: active ? '#e7f3ec' : 'transparent',
                      padding: '10px 12px', borderBottom: '1px solid #eee',
                    }}
                    onClick={() => setSelectedBus(Number(vehicle.id))}
                  >
                    <strong className="iz-mono">{vehicle.immatriculation}</strong>
                    <span className="iz-small iz-muted">
                      {' '}· {t('search.line')} {vehicle.ligne || '—'} · {vehicle.cooperativeCode || '—'}
                      {vehicle.proprietaireNom ? ` · ${vehicle.proprietaireNom}` : ''}
                    </span>
                    {active && <span className="iz-chip" style={{ marginLeft: 8 }}>{t('att.selected')}</span>}
                  </button>
                )
              })}
            </div>
          )}
          {selectedVehicle && (
            <p className="iz-small" style={{ marginBottom: 0 }}>
              {t('att.selectedBus')} <strong>{selectedVehicle.immatriculation}</strong>
            </p>
          )}
          {replacement && (
            <Alert type="error">
              {t('att.conflict', {
                plate: selectedVehicle?.immatriculation ?? t('att.thisBus'),
                kind: t(type === 'capacite' ? 'att.kindCap' : 'att.kindRec'),
                holder: holder(replacement, t('att.holderFallback')),
              })}
            </Alert>
          )}
          {target.vehicle_id != null && (
            <button
              type="button"
              className="iz-btn iz-btn-danger iz-btn-sm"
              disabled={busy}
              onClick={() => void submitLink(null)}
            >
              {t('att.detach')}
            </button>
          )}
        </Modal>
      )}

      {detail && (
        <Modal
          title={t('att.detailsTitle', { type: t(typeKey(type)) })}
          onClose={() => setDetail(null)}
          footer={<>
            <button className="iz-btn iz-btn-outline" onClick={() => setDetail(null)}>{t('att.close')}</button>
            <button className="iz-btn iz-btn-outline" onClick={() => openRenew(detail)}>
              <RefreshCw size={15} aria-hidden="true" /> {t('att.renew')}
            </button>
            <button className="iz-btn iz-btn-outline" onClick={() => printRow(detail)}>
              <Printer size={15} aria-hidden="true" /> {t('att.print')}
            </button>
            <button className="iz-btn iz-btn-primary" onClick={() => void downloadRow(detail)}>
              <Download size={15} aria-hidden="true" /> {t('att.downloadPdf')}
            </button>
          </>}
        >
          {attestationState(detail) === 'Expirée' && (
            <Alert type="error">
              <span className="iz-flex" style={{ gap: 6, alignItems: 'center' }}>
                <TriangleAlert size={15} aria-hidden="true" /> {t('att.expiredNotice')}
              </span>
            </Alert>
          )}
          <div className="iz-photo-field" style={{ marginBottom: 14 }}>
            {detail.photoDisponible
              ? <img
                  className="iz-photo-preview"
                  src={`${izApi.attestationPhotoUrl(type, Number(detail.id))}?v=${photoVersion}`}
                  alt={t('att.photo')}
                  loading="lazy"
                  decoding="async"
                />
              : <div className="iz-photo-empty">{t('common.noPhoto')}</div>}
            <div className="iz-flex iz-wrap" style={{ gap: 8 }}>
              <label className="iz-btn iz-btn-outline iz-btn-sm">
                <ImagePlus size={15} aria-hidden="true" /> {t('att.importPhoto')}
                <input
                  type="file"
                  accept="image/*"
                  disabled={photoBusy}
                  style={{ display: 'none' }}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void uploadDetailPhoto(file)
                  }}
                />
              </label>
              {detail.photoDisponible && (
                <button
                  type="button"
                  className="iz-btn iz-btn-ghost iz-btn-sm"
                  disabled={photoBusy}
                  onClick={() => void removeDetailPhoto()}
                >
                  {t('common.remove')}
                </button>
              )}
            </div>
          </div>
          <div className="iz-detail-grid">
            {detailFields(type, detail, t).map(([label, value]) => {
              const text = value === true ? t('att.yes') : value === false ? t('att.no')
                : value == null || value === '' ? t('att.notProvided') : translateValue(lang, String(value))
              return (
                <div className="iz-detail-item" key={label}>
                  <span>{label}</span>
                  <strong>{text}</strong>
                </div>
              )
            })}
            <div className="iz-detail-item">
              <span>{t('att.colBus')}</span>
              <strong>{detail.busImmatriculation || t('att.notLinked')}</strong>
            </div>
          </div>
        </Modal>
      )}

      {renewTarget && (
        <Modal
          title={`${t('att.renewTitle')} — ${t(typeKey(type))}`}
          onClose={() => { if (!renewing) setRenewTarget(null) }}
          footer={<>
            <button className="iz-btn iz-btn-outline" disabled={renewing} onClick={() => setRenewTarget(null)}>
              {t('common.cancel')}
            </button>
            <button
              className="iz-btn iz-btn-primary"
              disabled={renewing || !renewDate}
              onClick={() => void submitRenew()}
            >
              {renewing ? t('att.renewing') : t('att.renewConfirm')}
            </button>
          </>}
        >
          <p className="iz-small iz-muted" style={{ marginTop: 0 }}>
            {holder(renewTarget, t('att.holderFallback'))} — {number(renewTarget)}
          </p>
          <p className="iz-small">
            {t('att.colValidity')} : <strong>{dateOnly(renewTarget.valable_jusquau) || renewTarget.valable_texte || '—'}</strong>{' '}
            {attestationState(renewTarget) === 'Expirée' && (
              <span className="iz-badge iz-badge-red"><TriangleAlert size={12} aria-hidden="true" /> {t('att.expired')}</span>
            )}
          </p>
          <Field label={t('att.renewDate')} full>
            <input
              className="iz-input"
              type="date"
              required
              min={today}
              value={renewDate}
              onChange={(event) => setRenewDate(event.target.value)}
              autoFocus
            />
          </Field>
          <p className="iz-small iz-muted">{t('att.renewHint')}</p>
        </Modal>
      )}

      {createOpen && (
        <Modal
          wide
          title={editingId != null
            ? t('att.editTitle', { type: t(typeKey(createType)) })
            : t('att.newTitle', { type: t(typeKey(createType)) })}
          onClose={() => { if (!saving) { setCreateOpen(false); setEditingId(null) } }}
          footer={
            <>
              <button className="iz-btn iz-btn-outline" disabled={saving} onClick={() => setCreateOpen(false)}>
                {t('common.cancel')}
              </button>
              <button
                className="iz-btn iz-btn-primary"
                disabled={saving}
                onClick={() => formRef.current?.requestSubmit()}
              >
                {saving ? t('common.saving') : t('common.save')}
              </button>
            </>
          }
        >
          <form
            ref={formRef}
            className="iz-form-grid"
            aria-busy={saving}
            onSubmit={(event) => {
              event.preventDefault()
              void submitCreate()
            }}
          >
            <FormField
              label={t('att.fNumber')}
              value={form.numeroAttestation ?? ''}
              onChange={(value) => setField('numeroAttestation', value)}
              placeholder="1449/2024/CU/ABE/SG/DT/STU"
            />
            {createType === 'capacite' ? (
              <FormField
                label={t('att.fCert')}
                value={form.numeroCertificat ?? ''}
                onChange={(value) => setField('numeroCertificat', value)}
              />
            ) : (
              <FormField
                label={t('att.fRecNumber')}
                value={form.numeroAttestationReceveur ?? ''}
                onChange={(value) => setField('numeroAttestationReceveur', value)}
              />
            )}
            <FormField
              label={t('att.fLast')}
              value={form.nom ?? ''}
              onChange={(value) => setField('nom', value)}
              required
            />
            <FormField
              label={t('att.fFirst')}
              value={form.prenoms ?? ''}
              onChange={(value) => setField('prenoms', value)}
              required
            />
            <FormField
              label={t('att.fBirth')}
              type="date"
              value={form.dateNaissance ?? ''}
              onChange={(value) => setField('dateNaissance', value)}
            />
            <FormField
              label={t('att.fBirthPlace')}
              value={form.lieuNaissance ?? ''}
              onChange={(value) => setField('lieuNaissance', value)}
            />
            {createType === 'capacite' ? (
              <>
                <FormField
                  label={t('att.fPermis')}
                  value={form.permisNumero ?? ''}
                  onChange={(value) => setField('permisNumero', value)}
                />
                <FormField
                  label={t('att.fPermisCat')}
                  value={form.permisCategorie ?? ''}
                  onChange={(value) => setField('permisCategorie', value)}
                />
                <FormField
                  label={t('att.fPermisDate')}
                  type="date"
                  value={form.permisDelivreLe ?? ''}
                  onChange={(value) => setField('permisDelivreLe', value)}
                />
                <FormField
                  label={t('att.fPermisPlace')}
                  value={form.permisDelivreLieu ?? ''}
                  onChange={(value) => setField('permisDelivreLieu', value)}
                />
              </>
            ) : (
              <>
                <FormField
                  label={t('att.fCin')}
                  value={form.cin ?? ''}
                  onChange={(value) => setField('cin', value)}
                />
                <FormField
                  label={t('att.fCinDate')}
                  type="date"
                  value={form.cinDelivreeLe ?? ''}
                  onChange={(value) => setField('cinDelivreeLe', value)}
                />
                <FormField
                  label={t('att.fCinPlace')}
                  value={form.cinDelivreeLieu ?? ''}
                  onChange={(value) => setField('cinDelivreeLieu', value)}
                />
              </>
            )}
            <FormField
              label={t('att.fExam')}
              type="date"
              value={form.dateExamen ?? ''}
              onChange={(value) => setField('dateExamen', value)}
            />
            <FormField
              label={t('att.fUntil')}
              type="date"
              value={form.valableJusquau ?? ''}
              onChange={(value) => setField('valableJusquau', value)}
            />
            <div className="iz-field full">
              <span className="iz-label">{t('att.fRemark')}</span>
              <textarea
                className="iz-textarea"
                value={form.remarque ?? ''}
                onChange={(event) => setField('remarque', event.target.value)}
              />
            </div>
            <div className="iz-field full">
              <span className="iz-label">{t('att.photo')}</span>
              <div className="iz-photo-field">
                {formPhoto
                  ? <img className="iz-photo-preview" src={formPhoto} alt={t('att.photo')} loading="lazy" decoding="async" />
                  : <div className="iz-photo-empty">{t('common.noPhoto')}</div>}
                <div className="iz-flex iz-wrap" style={{ gap: 8 }}>
                  <label className="iz-btn iz-btn-outline iz-btn-sm">
                    {t('common.choosePhoto')}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={saving}
                      style={{ display: 'none' }}
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        if (!file) return
                        void photoDataUrl(file)
                          .then((value) => setFormPhoto(value))
                          .catch((reason) => notify(translateError(lang, reason, 'common.imageUnreadable'), 'error'))
                      }}
                    />
                  </label>
                  {formPhoto && (
                    <button
                      type="button"
                      className="iz-btn iz-btn-ghost iz-btn-sm"
                      disabled={saving}
                      onClick={() => setFormPhoto(null)}
                    >
                      {t('common.remove')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
