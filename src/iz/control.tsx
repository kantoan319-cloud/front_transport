import { useMemo, useState } from 'react'
import LazyMap from './LazyMap'
import type { MapPoint } from '../MapCanvas'
import {
  ArrowLeft, Bell, BookOpen, Bus, Check, CircleCheck, ClipboardList, FileText, LayoutDashboard, LogOut,
  MapPin, Megaphone, Plus, Search, Smartphone, Trash2, TriangleAlert, UserRound, Users, Warehouse,
} from 'lucide-react'
import { BusInformation, QrScanner, plateFromQr } from './bus'
import type { FormEvent, ReactNode } from 'react'
import { izApi } from './api'
import type { IZRecord } from './api'
import {
  Alert, ConfirmDialog, Empty, ExportButton, Field, IconAction, Loading, PageHead, StatCard, StatusBadge, useApp, useAsync,
} from './components'
import { DashboardShell } from './dashboard'
import { DataTable } from './DataTable'
import { translateError, translateValue } from './i18n'
import { ajouterScan } from './offline-scan'
import { AgentIdentityButton, AgentProfileDialog } from './profiles'
import { forgetLogin } from './appmode'


const when = (value?: string | null) => (value ? String(value).slice(0, 16).replace('T', ' ') : '—')

export function controlLinks(t: (key: string) => string) {
  return [
    { path: '/controle', label: t('control.dashboard'), icon: <LayoutDashboard size={17} /> },
    { path: '/notifications', label: t('nav.notifications'), icon: <Bell size={17} />, badge: true },
    { path: '/controle/scan', label: t('control.scanTitle'), icon: <Search size={17} /> },
    { path: '/controle/vehicules', label: t('control.vehicles'), icon: <Bus size={17} /> },
    { path: '/controle/proprietaires', label: t('control.owners'), icon: <Users size={17} /> },
    { path: '/controle/scans', label: t('control.scans'), icon: <ClipboardList size={17} /> },
    { path: '/controle/infractions', label: t('control.infractions'), icon: <TriangleAlert size={17} /> },
    { path: '/controle/signals', label: t('control.signals'), icon: <Megaphone size={17} /> },
    { path: '/controle/rapports', label: t('report.menu'), icon: <FileText size={17} /> },
    { path: '/controle/fourriere', label: t('control.fourriere'), icon: <Warehouse size={17} /> },
    { path: '/signaler', label: t('control.makeSignal'), icon: <Plus size={17} /> },
    { path: '/controle/profil', label: t('control.myProfile'), icon: <UserRound size={17} /> },
    { path: '/controle/manuel', label: t('control.manual'), icon: <BookOpen size={17} /> },
  ]
}

export function ControlLayout({ children }: { children: ReactNode }) {
  const { t, navigate } = useApp()
  const links = controlLinks(t)
  return (
    <DashboardShell
      title={t('nav.control')}
      links={links}
    >
      <div className="iz-flex iz-small iz-muted" style={{ marginBottom: 14 }}>
        <button className="iz-btn iz-btn-ghost iz-btn-sm" onClick={() => navigate('/')}><ArrowLeft size={15} /> {t('nav.home')}</button>
      </div>
      {children}
    </DashboardShell>
  )
}

export function ControlDashboard() {
  const { t, navigate, user } = useApp()
  const { data, loading } = useAsync(() => izApi.controlDashboard(), [])
  return (
    <>
      <PageHead title={t('control.dashboard')} subtitle={t('app.tagline')} />
      {user?.role === 'controleur' && !user.profilComplet && (
        <div style={{ marginBottom: 16 }}>
          <Alert type="error">
            {t('control.profileIncomplete')}{' '}
            <button className="iz-btn iz-btn-primary iz-btn-sm" onClick={() => navigate('/controle/profil')}>
              {t('control.completeProfile')}
            </button>
          </Alert>
        </div>
      )}
      <section className="iz-section iz-quick-grid-section">
        <div className="iz-section-head"><h2>{t('control.menu')}</h2></div>
        <div className="iz-quick-grid">
          {controlLinks(t).filter((link) => link.path !== '/controle').map((link) => (
            <button key={link.path} type="button" onClick={() => navigate(link.path)}>
              <span className="iz-feature-icon">{link.icon}</span>
              <strong>{link.label}</strong>
            </button>
          ))}
          <button
            type="button"
            onClick={async () => {
              await izApi.logout().catch(() => undefined)
              forgetLogin()
              window.location.reload()
            }}
          >
            <span className="iz-feature-icon"><LogOut size={17} /></span>
            <strong>{t('nav.logout')}</strong>
          </button>
        </div>
      </section>
      {loading ? <Loading /> : (
        <>
          <div className="iz-grid iz-grid-4">
            <StatCard icon={<Search size={20} />} value={data?.scans?.total ?? 0} label={t('control.scans')} />
            <StatCard icon={<CircleCheck size={20} />} value={data?.scans?.conformes ?? 0} label={t('control.conforme')} />
            <StatCard icon={<TriangleAlert size={20} />} value={data?.infractions?.ouvertes ?? 0} label={t('control.infractions')} />
            <StatCard icon={<Megaphone size={20} />} value={data?.signals?.nouveaux ?? 0} label={t('control.signals')} />
          </div>
          <div className="iz-grid iz-grid-2" style={{ marginTop: 22 }}>
            <button className="iz-card iz-card-hover" style={{ textAlign: 'left' }} onClick={() => navigate('/controle/scan')}>
              <div className="iz-feature-icon"><Search size={22} /></div>
              <h3>{t('control.scanTitle')}</h3>
              <p className="iz-muted iz-small">{t('control.scanSubtitle')}</p>
            </button>
            <button className="iz-card iz-card-hover" style={{ textAlign: 'left' }} onClick={() => navigate('/controle/signals')}>
              <div className="iz-feature-icon"><Megaphone size={22} /></div>
              <h3>{t('control.signals')}</h3>
              <p className="iz-muted iz-small">{data?.signals?.nouveaux ?? 0} {t('control.signals')}</p>
            </button>
          </div>
        </>
      )}
    </>
  )
}

/** Listes en lecture seule : les contrôleurs consultent sans rien modifier. */
export function ControlVehiclesPage() {
  const { t, navigate } = useApp()
  const { data, loading, error } = useAsync(() => izApi.controlVehicles(), [])
  return (
    <>
      <PageHead title={t('control.vehicles')} subtitle={t('control.vehiclesSubtitle')} />
      {loading ? <Loading /> : error ? <Alert type="error">{error}</Alert> : (
        <DataTable
          rows={data ?? []}
          rowKey={(row) => String(row.id)}
          rowLabel={(row) => String(row.immatriculation ?? row.id)}
          searchText={(row) => [row.immatriculation, row.proprietaireNom, row.proprietaireTelephone, row.cooperativeCode, row.ligne, row.statut].join(' ')}
          initialSort="immatriculation"
          empty={<Empty />}
          columns={[
            { key: 'immatriculation', label: t('search.plate'), sortValue: (row) => String(row.immatriculation ?? ''), render: (row) => <button className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => navigate(`/bus?${new URLSearchParams({ plaque: String(row.immatriculation) })}`)}>{row.immatriculation}</button> },
            { key: 'proprietaireNom', label: t('search.owner'), sortValue: (row) => String(row.proprietaireNom ?? ''), render: (row) => row.proprietaireNom ?? '—' },
            { key: 'proprietaireTelephone', label: t('admin.phone'), sortValue: (row) => String(row.proprietaireTelephone ?? ''), render: (row) => row.proprietaireTelephone ?? '—' },
            { key: 'cooperativeCode', label: t('search.cooperative'), sortValue: (row) => String(row.cooperativeCode ?? ''), render: (row) => row.cooperativeCode ?? '—' },
            { key: 'ligne', label: t('search.line'), sortValue: (row) => String(row.ligne ?? ''), render: (row) => row.ligne ?? '—' },
            { key: 'statut', label: t('bus.vehicleState'), sortValue: (row) => String(row.statut ?? ''), render: (row) => <StatusBadge status={row.statut} /> },
          ]}
        />
      )}
    </>
  )
}

export function ControlOwnersPage() {
  const { t } = useApp()
  const { data, loading, error } = useAsync(() => izApi.controlOwners(), [])
  return (
    <>
      <PageHead title={t('control.owners')} subtitle={t('control.ownersSubtitle')} />
      {loading ? <Loading /> : error ? <Alert type="error">{error}</Alert> : (
        <DataTable
          rows={data ?? []}
          rowKey={(row) => String(row.id)}
          rowLabel={(row) => String(row.nom ?? row.id)}
          searchText={(row) => [row.nom, row.telephone, row.cin, row.adresse, row.cooperativeCode].join(' ')}
          initialSort="nom"
          empty={<Empty />}
          columns={[
            { key: 'nom', label: t('search.owner'), sortValue: (row) => String(row.nom ?? ''), render: (row) => <strong>{row.nom}</strong> },
            { key: 'telephone', label: t('admin.phone'), sortValue: (row) => String(row.telephone ?? ''), render: (row) => row.telephone ?? '—' },
            { key: 'cin', label: t('admin.cin'), sortValue: (row) => String(row.cin ?? ''), render: (row) => row.cin ?? '—' },
            { key: 'adresse', label: t('admin.address'), sortValue: (row) => String(row.adresse ?? ''), render: (row) => row.adresse ?? '—' },
            { key: 'cooperativeCode', label: t('search.cooperative'), sortValue: (row) => String(row.cooperativeCode ?? ''), render: (row) => row.cooperativeCode ?? '—' },
          ]}
        />
      )}
    </>
  )
}

/** Rapports du contrôleur vers l'administration, avec l'historique des envois. */
export function ReportsPage() {
  const { t, lang, notify } = useApp()
  const { data, loading, error, reload } = useAsync(() => izApi.controlReports(), [])
  const [sujet, setSujet] = useState('')
  const [contenu, setContenu] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<number | null>(null)
  const deleteReport = async (row: IZRecord) => {
    if (deleting !== null) return
    if (!window.confirm(t('report.deleteConfirm', { subject: String(row.sujet ?? '') }))) return
    setDeleting(Number(row.id))
    try {
      await izApi.deleteOwnReport(Number(row.id))
      await reload()
      notify(t('report.deleted'), 'success')
    } catch (reason) {
      notify(translateError(lang, reason, 'common.error'), 'error')
    } finally {
      setDeleting(null)
    }
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await izApi.createReport({ sujet: sujet.trim(), contenu: contenu.trim() })
      setSujet('')
      setContenu('')
      await reload()
      notify(t('report.sent'), 'success')
    } catch (reason) {
      notify(translateError(lang, reason, 'report.failed'), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <PageHead title={t('report.title')} subtitle={t('report.subtitle')} />
      <form className="iz-card iz-form-grid" onSubmit={submit} style={{ marginBottom: 16 }}>
        <Field label={t('report.subject')} full>
          <input className="iz-input" required minLength={3} maxLength={160} value={sujet} onChange={(event) => setSujet(event.target.value)} />
        </Field>
        <Field label={t('report.content')} full>
          <textarea className="iz-textarea" required minLength={10} maxLength={4000} value={contenu} onChange={(event) => setContenu(event.target.value)} />
        </Field>
        <button
          type="submit" className="iz-btn iz-btn-primary"
          disabled={busy || sujet.trim().length < 3 || contenu.trim().length < 10}
        >
          {busy ? t('common.saving') : t('report.send')}
        </button>
      </form>
      {loading ? <Loading /> : error ? <Alert type="error">{error}</Alert> : (
        <DataTable
          rows={data ?? []}
          rowKey={(row) => String(row.id)}
          rowLabel={(row) => String(row.sujet ?? row.id)}
          searchText={(row) => [row.sujet, row.contenu].join(' ')}
          initialSort="createdAt"
          empty={<Empty />}
          columns={[
            { key: 'createdAt', label: t('common.date'), sortValue: (row) => String(row.createdAt ?? ''), render: (row) => <span className="iz-small iz-nowrap">{when(row.createdAt)}</span> },
            { key: 'sujet', label: t('report.subject'), sortValue: (row) => String(row.sujet ?? ''), render: (row) => <strong>{row.sujet}</strong> },
            { key: 'contenu', label: t('report.content'), render: (row) => <span className="iz-small">{row.contenu}</span> },
            { key: 'lu', label: t('common.status'), render: (row) => <span className={row.lu ? 'iz-badge iz-badge-green' : 'iz-badge iz-badge-amber'}><span className="iz-dot" />{t(row.lu ? 'report.read' : 'report.pending')}</span> },
            { key: 'reponse', label: t('report.replyLabel'), render: (row) => row.reponse ? <span className="iz-small">{row.reponse}</span> : <span className="iz-small iz-muted">—</span> },
          ]}
          actions={(row) => (
            <button
              type="button"
              className="iz-btn iz-btn-danger iz-btn-sm"
              disabled={deleting === Number(row.id)}
              onClick={() => void deleteReport(row)}
            >
              {deleting === Number(row.id) ? t('admin.deleting') : t('common.delete')}
            </button>
          )}
        />
      )}
    </>
  )
}

export function ScanPage() {
  const { t, lang, notify, navigate, route, user } = useApp()
  const [plate, setPlate] = useState(new URLSearchParams(route.split('?')[1]).get('plaque') ?? '')
  const [observation, setObservation] = useState('')
  const [position, setPosition] = useState<{ latitude: number; longitude: number } | null>(null)
  const [result, setResult] = useState<IZRecord | null>(null)
  const [busy, setBusy] = useState(false)
  const profilBloque = user?.role === 'controleur' && !user.profilComplet

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    setBusy(true)
    try {
      const response = await izApi.scan({ immatriculation: plateFromQr(plate), observation, genererInfraction: false, ...position })
      setResult(response)
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(60)
      const statut = response.scan?.resultat
      notify(statut ? translateValue(lang, statut) : '', statut === 'Conforme' ? 'success' : 'error')
    } catch (error) {
      const status = (error as { status?: number }).status
      if (status === 0) {
        ajouterScan({ immatriculation: plateFromQr(plate), observation, genererInfraction: false, ...position })
        notify(t('control.scanQueued'), 'info')
      } else {
        notify(translateError(lang, error, 'common.error'), 'error')
      }
    } finally {
      setBusy(false)
    }
  }

  const locate = () => {
    navigator.geolocation?.getCurrentPosition(
      (coords) => setPosition({ latitude: coords.coords.latitude, longitude: coords.coords.longitude }),
      () => notify(t('control.gpsUnavailable'), 'error'),
    )
  }

  return (
    <>
      <PageHead title={t('control.scanTitle')} subtitle={t('control.scanSubtitle')} />
      {profilBloque && (
        <div style={{ marginBottom: 16 }}>
          <Alert type="error">
            {t('control.profileRequiredScan')}{' '}
            <button className="iz-btn iz-btn-primary iz-btn-sm" onClick={() => navigate('/controle/profil')}>{t('signal.myProfile')}</button>
          </Alert>
        </div>
      )}
      <div className="iz-card" style={{ maxWidth: 640 }}>
        <QrScanner onScan={(value) => navigate(`/bus?${new URLSearchParams({ plaque: value })}`)} />
        <form className="iz-form-grid" onSubmit={submit}>
          <Field label={t('control.plate')} full>
            <input className="iz-input iz-upper" required value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="0169 TBF" />
          </Field>
          <Field label={t('control.observation')} full>
            <textarea className="iz-textarea" value={observation} onChange={(e) => setObservation(e.target.value)} />
          </Field>
          <div className="full iz-flex iz-wrap">
            <button className="iz-btn iz-btn-primary" disabled={busy || profilBloque} type="submit">
              {busy ? <span className="iz-spinner" /> : null}{t('control.scan')}
            </button>
            <button className="iz-btn iz-btn-outline" type="button" onClick={locate}><MapPin size={15} /> GPS</button>
          </div>
        </form>
      </div>
      {result && (
        <div className="iz-card" style={{ maxWidth: 640, marginTop: 18 }}>
          <div className="iz-flex" style={{ justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '1.1rem' }}>{result.vehicle?.immatriculation ?? plate.toUpperCase()}</strong>
            <StatusBadge status={result.scan?.resultat} />
          </div>
          {result.infraction && <div style={{ marginTop: 12 }}><Alert type="error">{t('control.infractionCreated')}</Alert></div>}
          {result.vehicle && (
            <>
              <BusInformation
                vehicle={result.vehicle}
                staff
                canEditPhoto
                onPhotoChanged={(photoUrl) => setResult((current) => current
                  ? { ...current, vehicle: { ...current.vehicle, photoUrl } }
                  : current)}
              />
              <button className="iz-btn iz-btn-outline" style={{ marginTop: 16 }} onClick={() => navigate(`/bus?${new URLSearchParams({ plaque: result.vehicle.immatriculation })}`)}>{t('control.ficheLink')}</button>
            </>
          )}
        </div>
      )}
    </>
  )
}

export function ScansPage() {
  const { t, lang, user, notify } = useApp()
  const { data, loading, reload } = useAsync(() => izApi.scans(), [])
  const [deleting, setDeleting] = useState<IZRecord | null>(null)
  const [viewingAgent, setViewingAgent] = useState<number | null>(null)
  const isSuper = user?.role === 'superadmin'
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin'
  const remove = async () => {
    if (!deleting) return
    try {
      await izApi.deleteScan(Number(deleting.id))
      notify(t('control.scanDeleted'), 'success')
      setDeleting(null)
      await reload()
    } catch (error) {
      notify(translateError(lang, error, 'common.error'), 'error')
    }
  }
  return (
    <>
      <PageHead title={t('control.scans')} action={(user?.role === 'admin' || user?.role === 'superadmin') ? <ExportButton cible="scans" label="Excel" /> : undefined} />
      {loading ? <Loading /> : (
        <DataTable
          rows={data ?? []}
          rowKey={(scan) => String(scan.id)}
          searchText={(scan) => [scan.immatriculation, scan.resultat, scan.controleurNom, scan.agentPrenom, scan.agentCin, scan.agentFonction, scan.agentMatricule, scan.agentTelephone, scan.observation].join(' ')}
          initialSort="scanTime"
          empty={<Empty />}
          columns={[
            { key: 'scanTime', label: t('common.date'), sortValue: (scan) => String(scan.scanTime ?? ''), render: (scan) => <span className="iz-small iz-nowrap">{when(scan.scanTime)}</span> },
            { key: 'immatriculation', label: t('search.plate'), sortValue: (scan) => String(scan.immatriculation ?? ''), render: (scan) => <span className="iz-mono iz-upper">{scan.immatriculation ?? '—'}</span> },
            { key: 'resultat', label: t('common.status'), sortValue: (scan) => String(scan.resultat ?? ''), render: (scan) => <StatusBadge status={scan.resultat} /> },
            {
              key: 'controleurNom', label: t('control.controller'),
              sortValue: (scan) => `${scan.agentPrenom ?? ''} ${scan.controleurNom ?? ''}`,
              render: (scan) => (
                <AgentIdentityButton
                  id={isAdmin ? scan.agentId : null}
                  name={[scan.agentPrenom, scan.controleurNom].filter(Boolean).join(' ') || scan.controleurNom}
                  onOpen={setViewingAgent}
                />
              ),
            },
            ...(isAdmin ? [
              { key: 'agentCin', label: t('control.cin'), sortValue: (scan: IZRecord) => String(scan.agentCin ?? ''), render: (scan: IZRecord) => <span className="iz-small iz-mono">{scan.agentCin ?? '—'}</span> },
              { key: 'agentFonction', label: t('control.fonction'), sortValue: (scan: IZRecord) => String(scan.agentFonction ?? ''), render: (scan: IZRecord) => <span className="iz-small">{scan.agentFonction ?? '—'}</span> },
              { key: 'agentMatricule', label: t('control.matricule'), sortValue: (scan: IZRecord) => String(scan.agentMatricule ?? ''), render: (scan: IZRecord) => <span className="iz-small iz-mono">{scan.agentMatricule ?? '—'}</span> },
              { key: 'agentTelephone', label: t('control.phone'), sortValue: (scan: IZRecord) => String(scan.agentTelephone ?? ''), render: (scan: IZRecord) => <span className="iz-small">{scan.agentTelephone ?? '—'}</span> },
            ] : []),
            { key: 'observation', label: t('control.observation'), sortValue: (scan) => String(scan.observation ?? ''), render: (scan) => <span className="iz-small">{scan.observation ?? '—'}</span> },
          ]}
          actions={isSuper ? (scan) => (
            <IconAction danger label={t('common.delete')} onClick={() => setDeleting(scan)}><Trash2 size={15} /></IconAction>
          ) : undefined}
        />
      )}
      {viewingAgent && <AgentProfileDialog id={viewingAgent} onClose={() => setViewingAgent(null)} />}
      {deleting && (
        <ConfirmDialog
          message={t('control.deleteScan', { date: when(deleting.scanTime) })}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void remove()}
        />
      )}
    </>
  )
}

export function InfractionsPage() {
  const { t, lang, notify, user } = useApp()
  const { data, loading, reload } = useAsync(() => izApi.infractions(), [])
  const [deleting, setDeleting] = useState<IZRecord | null>(null)
  const [viewingAgent, setViewingAgent] = useState<number | null>(null)
  const isSuper = user?.role === 'superadmin'
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin'
  const setStatut = async (id: number, statut: string) => {
    try {
      await izApi.updateInfraction(id, { statut })
      notify(`${t('control.infractions')} : ${translateValue(lang, statut)}`, 'success')
      await reload()
    } catch (error) {
      notify(translateError(lang, error, 'common.error'), 'error')
    }
  }
  const remove = async () => {
    if (!deleting) return
    try {
      await izApi.deleteInfraction(Number(deleting.id))
      notify(t('control.infractionDeleted'), 'success')
      setDeleting(null)
      await reload()
    } catch (error) {
      notify(translateError(lang, error, 'common.error'), 'error')
    }
  }
  return (
    <>
      <PageHead title={t('control.infractions')} action={(user?.role === 'admin' || user?.role === 'superadmin') ? <ExportButton cible="infractions" label="Excel" /> : undefined} />
      {loading ? <Loading /> : (
        <DataTable
          rows={data ?? []}
          rowKey={(item) => String(item.id)}
          searchText={(item) => [item.immatriculation, item.type, item.statut, item.controleurNom, item.agentPrenom, item.agentCin, item.agentFonction, item.agentMatricule, item.agentTelephone].join(' ')}
          initialSort="dateInfraction"
          empty={<Empty />}
          columns={[
            { key: 'dateInfraction', label: t('common.date'), sortValue: (item) => String(item.dateInfraction ?? ''), render: (item) => <span className="iz-small iz-nowrap">{when(item.dateInfraction)}</span> },
            { key: 'immatriculation', label: t('search.plate'), sortValue: (item) => String(item.immatriculation ?? ''), render: (item) => <span className="iz-mono">{item.immatriculation ?? '—'}</span> },
            { key: 'type', label: t('signal.category'), sortValue: (item) => String(item.type ?? ''), render: (item) => <>{translateValue(lang, item.type)}</> },
            { key: 'montant', label: t('admin.amount'), sortValue: (item) => Number(item.montant ?? 0), render: (item) => <>{item.montant} Ar</> },
            { key: 'statut', label: t('common.status'), sortValue: (item) => String(item.statut ?? ''), render: (item) => <StatusBadge status={item.statut} /> },
            {
              key: 'controleurNom', label: t('control.agent'),
              sortValue: (item) => `${item.agentPrenom ?? ''} ${item.controleurNom ?? ''}`,
              render: (item) => (
                <AgentIdentityButton
                  id={isAdmin ? item.agentId : null}
                  name={[item.agentPrenom, item.controleurNom].filter(Boolean).join(' ') || item.controleurNom}
                  onOpen={setViewingAgent}
                />
              ),
            },
            ...(isAdmin ? [
              { key: 'agentCin', label: t('control.cin'), sortValue: (item: IZRecord) => String(item.agentCin ?? ''), render: (item: IZRecord) => <span className="iz-small iz-mono">{item.agentCin ?? '—'}</span> },
              { key: 'agentFonction', label: t('control.fonction'), sortValue: (item: IZRecord) => String(item.agentFonction ?? ''), render: (item: IZRecord) => <span className="iz-small">{item.agentFonction ?? '—'}</span> },
              { key: 'agentMatricule', label: t('control.matricule'), sortValue: (item: IZRecord) => String(item.agentMatricule ?? ''), render: (item: IZRecord) => <span className="iz-small iz-mono">{item.agentMatricule ?? '—'}</span> },
              { key: 'agentTelephone', label: t('control.phone'), sortValue: (item: IZRecord) => String(item.agentTelephone ?? ''), render: (item: IZRecord) => <span className="iz-small">{item.agentTelephone ?? '—'}</span> },
            ] : []),
          ]}
          actions={(item) => (
            <>
              <IconAction label={t('admin.approve')} onClick={() => setStatut(Number(item.id), 'Clôturée')}><Check size={15} /></IconAction>
              {isSuper && (
                <> <IconAction danger label={t('common.delete')} onClick={() => setDeleting(item)}><Trash2 size={15} /></IconAction></>
              )}
            </>
          )}
        />
      )}
      {deleting && (
        <ConfirmDialog
          message={t('control.deleteInfraction', { type: String(deleting.type ?? ''), date: when(deleting.dateInfraction) })}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void remove()}
        />
      )}
      {viewingAgent && <AgentProfileDialog id={viewingAgent} onClose={() => setViewingAgent(null)} />}
    </>
  )
}

export function ControlSignalsPage() {
  const { t, lang, notify, user, navigate, theme } = useApp()
  const { data, loading, reload } = useAsync(() => izApi.controlSignals(), [])
  const [deleting, setDeleting] = useState<IZRecord | null>(null)
  const [viewingAgent, setViewingAgent] = useState<number | null>(null)
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin'
  // Scans QR du public : positions transmises uniquement aux administrateurs.
  const { data: scans, reload: reloadScans } = useAsync(
    () => (isAdmin ? izApi.adminPublicScans() : Promise.resolve([])),
    [isAdmin],
  )
  const [deletingScan, setDeletingScan] = useState<IZRecord | null>(null)
  const mapPoints = useMemo<MapPoint[]>(() => {
    const list: MapPoint[] = []
    for (const signal of data ?? []) {
      if (signal.latitude == null || signal.longitude == null) continue
      list.push({
        key: `signal-${signal.id}`,
        label: `${String(signal.reference ?? t('track.signalLabel'))} · ${translateValue(lang, signal.categorie)}`,
        kind: 'signal', color: '#dc2626',
        latitude: Number(signal.latitude), longitude: Number(signal.longitude),
      })
    }
    for (const scan of scans ?? []) {
      list.push({
        key: `scan-${scan.id}`,
        label: `Scan QR · ${String(scan.immatriculation ?? t('control.publicSignal'))}`,
        kind: 'scan', color: '#0ea5e9',
        latitude: Number(scan.latitude), longitude: Number(scan.longitude),
      })
    }
    return list
  }, [data, scans, lang, t])
  const resolve = async (id: number, statut: string) => {
    try {
      await izApi.resolveSignal(id, { statut })
      notify(`${t('control.signals')} : ${translateValue(lang, statut)}`, 'success')
      await reload()
    } catch (error) {
      notify(translateError(lang, error, 'common.error'), 'error')
    }
  }
  const remove = async () => {
    if (!deleting) return
    try {
      await izApi.deleteSignal(Number(deleting.id))
      notify(t('control.signalDeleted'), 'success')
      setDeleting(null)
      await reload()
    } catch (error) {
      notify(translateError(lang, error, 'common.error'), 'error')
    }
  }
  const removeScan = async () => {
    if (!deletingScan) return
    try {
      await izApi.deletePublicScan(Number(deletingScan.id))
      notify(t('control.scanPosDeleted'), 'success')
      setDeletingScan(null)
      await reloadScans()
    } catch (error) {
      notify(translateError(lang, error, 'common.error'), 'error')
    }
  }
  return (
    <>
      <PageHead
        title={t('control.signals')}
        subtitle={isAdmin ? t('control.signalsAdminSubtitle') : undefined}
        action={(user?.role === 'admin' || user?.role === 'superadmin') ? <ExportButton cible="signalements" label="Excel" /> : undefined}
      />
      {isAdmin && (
        <div className="iz-card" style={{ marginBottom: 16 }}>
          <div className="iz-flex iz-wrap" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h3 style={{ fontSize: '.95rem', margin: 0 }}><MapPin size={15} className="iz-inline-icon" />{t('control.positionsSent')}</h3>
            <span className="iz-small iz-muted">
              <span className="iz-badge iz-badge-orange">{t('track.signalLabel')}</span>{' '}
              <span className="iz-badge">Scan QR</span> · {t('control.points', { count: mapPoints.length })}
            </span>
          </div>
          <div className="iz-map-box" style={{ height: 380 }}>
            <LazyMap
              points={mapPoints}
              lines={[]}
              vehicle={null}
              follow={false}
              terrain={false}
              focus={null}
              selectedKey=""
              center={{ latitude: -19.865, longitude: 47.033 }}
              zoom={12.5}
              basemap="plan"
              viewMode="2d"
              night={theme === 'dark'}
              zoomLabels={{ group: t('map.zoomGroup'), zoomIn: t('map.zoomIn'), zoomOut: t('map.zoomOut') }}
              mapLabel={t('map.canvasAria')}
              onSelect={(key) => {
                const signal = (data ?? []).find((item) => `signal-${item.id}` === key)
                if (signal?.reference) navigate(`/suivi?ref=${encodeURIComponent(String(signal.reference))}`)
              }}
              onMove={() => {}}
            />
          </div>
          <p className="iz-small iz-muted" style={{ marginTop: 8 }}>
            {t('control.mapHint')}
          </p>
        </div>
      )}
      {loading ? <Loading /> : (
        <DataTable
          rows={data ?? []}
          rowKey={(signal) => String(signal.id)}
          searchText={(signal) => [signal.reference, signal.immatriculation, signal.categorie, signal.description, signal.statut, signal.controleurNom, signal.agentPrenom, signal.agentCin, signal.agentFonction, signal.agentMatricule, signal.agentTelephone].join(' ')}
          initialSort="createdAt"
          empty={<Empty />}
          columns={[
            { key: 'reference', label: t('admin.reference'), sortValue: (signal) => String(signal.reference ?? ''), render: (signal) => <span className="iz-mono iz-small">{signal.reference}</span> },
            { key: 'immatriculation', label: t('search.plate'), sortValue: (signal) => String(signal.immatriculation ?? ''), render: (signal) => <span className="iz-mono">{signal.immatriculation}</span> },
            { key: 'categorie', label: t('signal.category'), sortValue: (signal) => String(signal.categorie ?? ''), render: (signal) => <>{translateValue(lang, signal.categorie)}</> },
            { key: 'description', label: t('signal.description'), sortValue: (signal) => String(signal.description ?? ''), render: (signal) => <span className="iz-small" style={{ maxWidth: 260 }}>{signal.description}</span> },
            { key: 'createdAt', label: t('common.date'), sortValue: (signal) => String(signal.createdAt ?? ''), render: (signal) => <span className="iz-small iz-nowrap">{when(signal.createdAt)}</span> },
            {
              key: 'agent', label: t('control.agent'),
              sortValue: (signal) => `${signal.agentPrenom ?? ''} ${signal.controleurNom ?? ''}`,
              render: (signal) => signal.agentId ? (
                <AgentIdentityButton
                  id={isAdmin ? signal.agentId : null}
                  name={[signal.agentPrenom, signal.controleurNom].filter(Boolean).join(' ')}
                  onOpen={setViewingAgent}
                />
              ) : <span className="iz-small iz-muted">{t('control.publicSignal')}</span>,
            },
            ...(isAdmin ? [
              { key: 'agentCin', label: t('control.cin'), sortValue: (signal: IZRecord) => String(signal.agentCin ?? ''), render: (signal: IZRecord) => <span className="iz-small iz-mono">{signal.agentCin ?? '—'}</span> },
              { key: 'agentFonction', label: t('control.fonction'), sortValue: (signal: IZRecord) => String(signal.agentFonction ?? ''), render: (signal: IZRecord) => <span className="iz-small">{signal.agentFonction ?? '—'}</span> },
              { key: 'agentMatricule', label: t('control.matricule'), sortValue: (signal: IZRecord) => String(signal.agentMatricule ?? ''), render: (signal: IZRecord) => <span className="iz-small iz-mono">{signal.agentMatricule ?? '—'}</span> },
              { key: 'agentTelephone', label: t('control.phone'), sortValue: (signal: IZRecord) => String(signal.agentTelephone ?? ''), render: (signal: IZRecord) => <span className="iz-small">{signal.agentTelephone ?? '—'}</span> },
            ] : []),
            { key: 'position', label: t('control.position'), sortValue: (signal) => (signal.latitude == null ? '' : 'GPS'), render: (signal) => signal.latitude != null && signal.longitude != null ? (
              <button className="iz-btn iz-btn-ghost iz-btn-sm" onClick={() => navigate(`/suivi?ref=${encodeURIComponent(String(signal.reference))}`)}>{t('control.viewMap')}</button>
            ) : <span className="iz-small iz-muted">—</span> },
            { key: 'statut', label: t('common.status'), sortValue: (signal) => String(signal.statut ?? ''), render: (signal) => <StatusBadge status={signal.statut} /> },
          ]}
          actions={(signal) => (
            <>
              <button className="iz-btn iz-btn-primary iz-btn-sm" onClick={() => resolve(Number(signal.id), 'En cours')}>{t('control.process')}</button>{' '}
              <IconAction label={t('common.status')} onClick={() => resolve(Number(signal.id), 'Résolu')}><Check size={15} /></IconAction>
              {isAdmin && (
                <> <IconAction danger label={t('common.delete')} onClick={() => setDeleting(signal)}><Trash2 size={15} /></IconAction></>
              )}
            </>
          )}
        />
      )}
      {isAdmin && (
        <div className="iz-card" style={{ marginTop: 18 }}>
          <h3 style={{ fontSize: '.95rem', marginBottom: 10 }}><Smartphone size={15} className="iz-inline-icon" />{t('control.publicScans')}</h3>
          {scans?.length ? (
            <div className="iz-table-wrap">
              <table className="iz-report-table">
                <thead><tr><th>{t('control.dateTime')}</th><th>{t('control.busColumn')}</th><th>{t('control.position')}</th><th /></tr></thead>
                <tbody>
                  {scans.slice(0, 30).map((scan) => (
                    <tr key={scan.id}>
                      <td>{when(scan.createdAt)}</td>
                      <td className="iz-mono">{scan.immatriculation ?? '—'}</td>
                      <td className="iz-small">{Number(scan.latitude).toFixed(5)}, {Number(scan.longitude).toFixed(5)}</td>
                      <td>{isAdmin && <IconAction danger label={t('common.delete')} onClick={() => setDeletingScan(scan)}><Trash2 size={15} /></IconAction>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="iz-small iz-muted">{t('control.noPublicScans')}</p>}
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          message={t('control.deleteSignal', { ref: String(deleting.reference ?? '') })}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void remove()}
        />
      )}
      {deletingScan && (
        <ConfirmDialog
          message={t('control.deleteScanPos')}
          onCancel={() => setDeletingScan(null)}
          onConfirm={() => void removeScan()}
        />
      )}
      {viewingAgent && <AgentProfileDialog id={viewingAgent} onClose={() => setViewingAgent(null)} />}
    </>
  )
}
