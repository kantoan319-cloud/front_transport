import { useEffect } from 'react'
import { Alert, AppTabBar, Footer, Header, Loading, OfflineBanner, Toast, useApp } from './components'
import { BusPage, ImpoundsPage, PublicScanPage } from './bus'
import {
  CooperativesPage, HomePage, LoginPage, SearchPage,
  SignalPage, TrackPage,
} from './public'
import { NetworkMap } from './network-map'
import {
  ControlDashboard, ControlLayout, ControlOwnersPage, ControlSignalsPage,
  ControlVehiclesPage, InfractionsPage, ReportsPage, ScanPage, ScansPage,
} from './control'
import {
  AdminActivity, AdminAnalytics, AdminCooperatives, AdminDashboard, AdminLayout, AdminLicences,
  AdminOwners, AdminPatentes, AdminPayments, AdminPaymentsRegister, AdminReports, AdminTrash, AdminRequests,
  AdminUsers, AdminVehicles,
} from './admin'
import { AdminAttestations } from './attestations'
import { AdminDocuments } from './documents'
import { AdminBackup } from './backup'
import { AdminLines } from './lines'
import { ManualPage } from './manual'
import { NotificationsPage } from './notifications'
import { AdminControllerProfiles, ControllerProfilePage } from './profiles'
import { ErrorBoundary } from './ErrorBoundary'
import { ControllerPresence } from './presence'
import { Tutorial } from './tutorial'
import { ApkUpdateBanner } from './update'
import { PrivacyPage } from './legal'
import { isAppMode } from './appmode'

function AccessDenied({ message }: { message: string }) {
  return (
    <div className="iz-card" style={{ maxWidth: 560, margin: '40px auto' }}>
      <Alert type="error">{message}</Alert>
    </div>
  )
}

function NotFoundPage() {
  const { t, navigate } = useApp()
  return (
    <div className="iz-card" style={{ maxWidth: 560, margin: '40px auto', textAlign: 'center' }}>
      <span className="iz-eyebrow">404</span>
      <h1 style={{ fontSize: '1.4rem', margin: '8px 0 12px' }}>{t('notFound.title')}</h1>
      <p className="iz-muted">{t('notFound.text')}</p>
      <button type="button" className="iz-btn iz-btn-primary" style={{ marginTop: 18 }} onClick={() => navigate('/')}>
        {t('notFound.home')}
      </button>
    </div>
  )
}

function titleKeyFor(path: string): string {
  if (path === '/scan' || path === '/bus' || path === '/controle/scan') return 'nav.scan'
  if (path === '/recherche') return 'nav.search'
  if (path === '/signaler') return 'nav.signal'
  if (path === '/suivi') return 'nav.track'
  if (path === '/carte') return 'nav.map'
  if (path === '/cooperatives') return 'coops.title'
  if (path === '/connexion') return 'nav.login'
  if (path === '/confidentialite') return 'legal.title'
  if (path === '/notifications') return 'nav.notifications'
  if (path === '/controle/profil') return 'profile.title'
  if (path.startsWith('/controle')) return 'nav.control'
  if (path.startsWith('/admin')) return 'nav.admin'
  return 'notFound.title'
}

export function IzApp() {
  const { route, t, user, userLoading } = useApp()
  const path = route.split('?')[0]

  useEffect(() => {
    document.title = path === '/'
      ? t('app.title')
      : `${t(titleKeyFor(path))} — ${t('nav.brand')} CU/ABE`
  }, [path, t])

  const render = () => {
    if (path === '/') return <HomePage />
    if (path === '/scan') return <PublicScanPage />
    if (path === '/recherche') {
      if (userLoading) return <Loading />
      // Sans compte : uniquement scanner, signaler et la carte.
      return user
        ? <SearchPage />
        : <AccessDenied message={t('access.searchDenied')} />
    }
    if (path === '/bus') {
      if (userLoading) return <Loading />
      const plate = new URLSearchParams(route.split('?')[1]).get('plaque') ?? ''
      return plate ? <BusPage key={`${plate}-${user?.id ?? 'public'}-${user?.role}`} plate={plate} /> : <PublicScanPage />
    }
    if (path === '/signaler') return <SignalPage key={route} />
    if (path === '/suivi') {
      if (userLoading) return <Loading />
      return user
        ? <TrackPage />
        : <AccessDenied message={t('access.trackDenied')} />
    }
    if (path === '/carte') return <NetworkMap />
    if (path === '/cooperatives') {
      if (userLoading) return <Loading />
      return user
        ? <CooperativesPage />
        : <AccessDenied message={t('access.coopsDenied')} />
    }
    if (path === '/connexion') return <LoginPage />
    if (path === '/confidentialite') return <PrivacyPage />

    if (path === '/notifications') {
      if (userLoading) return <Loading />
      if (!user) return <LoginPage />
      if (user.role !== 'admin' && user.role !== 'superadmin' && user.role !== 'controleur') {
        return <AccessDenied message={t('common.error')} />
      }
      return user.role === 'controleur'
        ? <ControlLayout><NotificationsPage /></ControlLayout>
        : <AdminLayout><NotificationsPage /></AdminLayout>
    }

    if (path.startsWith('/controle')) {
      if (userLoading) return <Loading />
      if (!user) return <LoginPage />
      if (user.role !== 'admin' && user.role !== 'superadmin' && user.role !== 'controleur') {
        return <AccessDenied message={t('common.error')} />
      }
      let content = <ControlDashboard />
      if (path === '/controle/scan') content = <ScanPage key={route} />
      else if (path === '/controle/vehicules') content = <ControlVehiclesPage />
      else if (path === '/controle/proprietaires') content = <ControlOwnersPage />
      else if (path === '/controle/fourriere') content = <ImpoundsPage />
      else if (path === '/controle/scans') content = <ScansPage />
      else if (path === '/controle/infractions') content = <InfractionsPage />
      else if (path === '/controle/signals') content = <ControlSignalsPage />
      else if (path === '/controle/rapports') content = <ReportsPage />
      else if (path === '/controle/profil') content = <ControllerProfilePage />
      else if (path === '/controle/manuel') content = <ManualPage scope="controle" />
      // Un administrateur garde son menu d'administration sur les pages de terrain.
      return user.role === 'admin' || user.role === 'superadmin'
        ? <AdminLayout>{content}</AdminLayout>
        : <ControlLayout>{content}</ControlLayout>
    }

    if (path.startsWith('/admin')) {
      if (userLoading) return <Loading />
      if (!user) return <LoginPage />
      if (user.role !== 'admin' && user.role !== 'superadmin') return <AccessDenied message={t('common.error')} />
      let content = <AdminDashboard />
      if (path === '/admin/vehicles') content = <AdminVehicles />
      else if (path === '/admin/analytics') content = <AdminAnalytics />
      else if (path === '/admin/cooperatives') content = <AdminCooperatives />
      else if (path === '/admin/owners') content = <AdminOwners />
      else if (path === '/admin/lines') content = <AdminLines />
      else if (path === '/admin/attestations') content = <AdminAttestations />
      else if (path === '/admin/documents') content = <AdminDocuments />
      else if (path === '/admin/patentes') content = <AdminPatentes />
      else if (path === '/admin/backup') content = <AdminBackup />
      else if (path === '/admin/rapports') content = <AdminReports />
      else if (path === '/admin/corbeille') content = <AdminTrash />
      else if (path === '/admin/licenses') content = <AdminLicences />
      else if (path === '/admin/payments') content = <AdminPayments />
      else if (path === '/admin/payments/register') content = <AdminPaymentsRegister />
      else if (path === '/admin/requests') content = <AdminRequests />
      else if (path === '/admin/users') content = <AdminUsers />
      else if (path === '/admin/profiles') content = <AdminControllerProfiles />
      else if (path === '/admin/activity') content = <AdminActivity />
      else if (path === '/admin/manuel') content = <ManualPage scope="admin" />
      return <AdminLayout>{content}</AdminLayout>
    }

    return <NotFoundPage />
  }

  return (
    <div className={`iz-app${isAppMode() ? ' iz-app--native' : ''}`}>
      <a
        className="iz-skip-link"
        href="#contenu"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('contenu')?.focus()
        }}
      >
        {t('nav.skipContent')}
      </a>
      <Header />
      <ApkUpdateBanner />
      <OfflineBanner />
      <main className="iz-main" id="contenu" tabIndex={-1}>
        <div className="iz-container-wide">
          <ErrorBoundary key={path}>{render()}</ErrorBoundary>
        </div>
      </main>
      <Footer />
      {isAppMode() && <AppTabBar />}
      <ControllerPresence />
      <Tutorial />
      <Toast />
    </div>
  )
}
