import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { CSSProperties, FormEvent, InputHTMLAttributes, ReactNode, TouchEvent as ReactTouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Bell, Download, Eye, EyeOff, House, LogIn, Inbox, Map, Megaphone, Moon, QrCode, RefreshCw, Route, Shield, Sun, UserRound, X } from 'lucide-react'
import { translate, translateError, translateValue } from './i18n'
import type { Lang } from './i18n'
import type { IZRecord, IZUser } from './api'
import { izApi } from './api'
import { viderScansEnAttente } from './offline-scan'
import { appProfile, forgetLogin, isAppMode, savedLogin } from './appmode'

type Toast = { message: string; type: 'success' | 'error' | 'info' } | null

interface AppContextValue {
  lang: Lang
  setLang: (lang: Lang) => void
  theme: 'light' | 'dark'
  toggleTheme: () => void
  fontScale: number
  setFontScale: (scale: number) => void
  t: (key: string, variables?: Record<string, string | number>) => string
  user: IZUser | null
  userLoading: boolean
  setUser: (user: IZUser | null) => void
  refreshUser: () => Promise<void>
  toast: Toast
  notify: (message: string, type?: 'success' | 'error' | 'info') => void
  route: string
  navigate: (route: string) => void
  unreadNotifications: number
  refreshUnread: () => Promise<void>
  unreadReports: number
  refreshUnreadReports: () => Promise<void>
}

const AppContext = createContext<AppContextValue | null>(null)

// oxlint-disable-next-line react/only-export-components -- hook du fournisseur de contexte
export function useApp(): AppContextValue {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp doit être utilisé dans AppProvider')
  return context
}

function initialTheme(): 'light' | 'dark' {
  const saved = localStorage.getItem('izotra-theme')
  if (saved === 'dark' || saved === 'light') return saved
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function initialFontScale(): number {
  const saved = Number(localStorage.getItem('izotra-font-scale'))
  return saved >= 0.9 && saved <= 1.4 ? saved : 1
}

function currentRoute(): string {
  const hash = window.location.hash.replace(/^#/, '')
  if (!hash) {
    const plate = new URLSearchParams(window.location.search).get('m')
    return plate ? `/bajaj?${new URLSearchParams({ plaque: plate })}` : '/'
  }
  return hash.startsWith('/') ? hash : `/${hash}`
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem('izotra-lang')
    return saved === 'mg' ? 'mg' : 'fr'
  })
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme)
  const [fontScale, setFontScaleState] = useState(initialFontScale)
  const [user, setUser] = useState<IZUser | null>(null)
  const [userLoading, setUserLoading] = useState(true)
  const [toast, setToast] = useState<Toast>(null)
  const [route, setRoute] = useState(currentRoute)
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [unreadReports, setUnreadReports] = useState(0)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('izotra-theme', theme)
  }, [theme])
  useEffect(() => {
    // Échelle typographique globale : toutes les tailles en rem suivent.
    document.documentElement.style.fontSize = `${16 * fontScale}px`
    localStorage.setItem('izotra-font-scale', String(fontScale))
  }, [fontScale])
  useEffect(() => {
    localStorage.setItem('izotra-lang', lang)
    document.documentElement.lang = lang
    document.title = translate(lang, 'app.title')
  }, [lang])
  useEffect(() => {
    const onHash = () => setRoute(currentRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    // « Se souvenir de moi » : sans session ouverte, l'app refait la connexion
    // seule avec les identifiants gardés sur cet appareil.
    izApi
      .me()
      .then(setUser)
      .catch(async () => {
        const saved = savedLogin()
        if (!saved) {
          setUser(null)
          return
        }
        try {
          setUser(await izApi.login(saved.email, saved.motDePasse))
        } catch (error) {
          const status = (error as { status?: number }).status
          if (status === 401 || status === 403) forgetLogin()
          setUser(null)
        }
      })
      .finally(() => setUserLoading(false))
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const setLang = useCallback((value: Lang) => setLangState(value), [])
  const setFontScale = useCallback((value: number) => {
    setFontScaleState(Math.min(1.4, Math.max(0.9, value)))
  }, [])
  const toggleTheme = useCallback(
    () => setTheme((value) => (value === 'dark' ? 'light' : 'dark')),
    [],
  )
  const t = useCallback(
    (key: string, variables?: Record<string, string | number>) => translate(lang, key, variables),
    [lang],
  )
  const notify = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => setToast({ message, type }),
    [],
  )
  const refreshUser = useCallback(async () => {
    try {
      setUser(await izApi.me())
    } catch {
      setUser(null)
    }
  }, [])
  const refreshUnread = useCallback(async () => {
    try {
      const result = await izApi.notifications('non-lu', 1)
      setUnreadNotifications(Number(result.nonLues ?? 0))
    } catch {
      /* compteur best-effort */
    }
  }, [])
  const refreshUnreadReports = useCallback(async () => {
    const role = user?.role
    if (role !== 'admin' && role !== 'superadmin') {
      setUnreadReports(0)
      return
    }
    try {
      const result = await izApi.adminUnreadReports()
      setUnreadReports(Number(result.count ?? 0))
    } catch {
      /* compteur best-effort */
    }
  }, [user?.role])
  useEffect(() => {
    if (!user) {
      // oxlint-disable-next-line react/set-state-in-effect -- remet le compteur a zero a la deconnexion
      setUnreadNotifications(0)
      return
    }
    void refreshUnread()
    const timer = window.setInterval(() => { void refreshUnread() }, 60_000)
    return () => window.clearInterval(timer)
  }, [user, refreshUnread])
  useEffect(() => {
    if (!user) {
      // oxlint-disable-next-line react/set-state-in-effect -- remet le compteur a zero a la deconnexion
      setUnreadReports(0)
      return
    }
    void refreshUnreadReports()
    const timer = window.setInterval(() => { void refreshUnreadReports() }, 60_000)
    return () => window.clearInterval(timer)
  }, [user, refreshUnreadReports])
  const navigate = useCallback((path: string) => {
    window.location.hash = path.startsWith('/') ? path : `/${path}`
    setRoute(path.startsWith('/') ? path : `/${path}`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  // Rejoue les scans mis en attente hors ligne des que le reseau revient.
  useEffect(() => {
    if (!user) return
    const rejouer = () => {
      void viderScansEnAttente((nombre) => {
        setToast({ message: translate(lang, 'control.scansSynced', { count: nombre }), type: 'success' })
      })
    }
    rejouer()
    window.addEventListener('online', rejouer)
    return () => window.removeEventListener('online', rejouer)
  }, [user, lang])

  // Session expirée : retour à la connexion avec un message clair.
  useEffect(() => {
    const expire = () => {
      if (!user) return
      setUser(null)
      setToast({ message: translate(lang, 'session.expired'), type: 'error' })
      navigate('/connexion')
    }
    window.addEventListener('izotra:session-expired', expire)
    return () => window.removeEventListener('izotra:session-expired', expire)
  }, [user, lang, navigate, setToast, setUser])

  const value = useMemo<AppContextValue>(
    () => ({
      lang, setLang, theme, toggleTheme, fontScale, setFontScale, t, user, userLoading,
      setUser, refreshUser, toast, notify, route, navigate, unreadNotifications, refreshUnread,
      unreadReports, refreshUnreadReports,
    }),
    [
      lang, setLang, theme, toggleTheme, fontScale, setFontScale, t, user, userLoading,
      refreshUser, toast, notify, route, navigate, unreadNotifications, refreshUnread,
      unreadReports, refreshUnreadReports,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

const publicLinks = [
  { path: '/', key: 'nav.home' },
  { path: '/scan', key: 'nav.scan' },
  { path: '/signaler', key: 'nav.signal' },
  { path: '/suivi', key: 'nav.track' },
  { path: '/carte', key: 'nav.map' },
]

export function Header() {
  const { t, theme, toggleTheme, lang, setLang, user, navigate, route } = useApp()
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [weather, setWeather] = useState<any>(null)
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    izApi.weather().then(setWeather).catch(() => undefined)
  }, [])
  const [fontOpen, setFontOpen] = useState(false)
  const isDashboard = route.startsWith('/controle') || route.startsWith('/admin')
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin'
  const profile = appProfile()
  // Application agents : l'espace d'administration reste hors de portée.
  const dashboardPath = isAdmin && profile !== 'agent' ? '/admin' : '/controle'
  // Application Android : la navigation passe par la barre d'onglets basse.
  const appMode = isAppMode()
  const baseLinks = appMode ? [] : publicLinks
  const sansSuivi = profile !== null
  // Application Android : dans les tableaux de bord, l'en-tete affiche seulement le menu de controle.
  const controlMenu = [
    { path: '/controle', key: 'control.dashboard' },
    { path: '/controle/scan', key: 'control.scanTitle' },
    { path: '/controle/signals', key: 'control.signals' },
    { path: '/controle/vehicules', key: 'control.vehicles' },
    { path: '/controle/proprietaires', key: 'control.owners' },
    { path: '/controle/scans', key: 'control.scans' },
    { path: '/controle/infractions', key: 'control.infractions' },
    { path: '/controle/rapports', key: 'report.menu' },
    { path: '/controle/fourriere', key: 'control.fourriere' },
    { path: '/signaler', key: 'control.makeSignal' },
    { path: '/controle/profil', key: 'control.myProfile' },
    { path: '/controle/manuel', key: 'control.manual' },
    { path: '/notifications', key: 'nav.notifications' },
  ]
  const links = appMode && isDashboard
    ? controlMenu
    : isDashboard
    ? [
        publicLinks[0],
        { path: dashboardPath, key: dashboardPath === '/admin' ? 'nav.admin' : 'nav.control' },
        ...publicLinks.slice(1, 4).filter((link) => !sansSuivi || link.path !== '/suivi'),
      ]
    : user ? baseLinks : baseLinks.filter((link) => link.path !== '/suivi')

  const navRef = useRef<HTMLElement>(null)
  const [navMore, setNavMore] = useState(false)
  const updateNavMore = useCallback(() => {
    const el = navRef.current
    if (!el) return
    setNavMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4)
  }, [])
  useEffect(() => {
    updateNavMore()
    window.addEventListener('resize', updateNavMore)
    return () => window.removeEventListener('resize', updateNavMore)
  }, [updateNavMore, links.length, route, lang, user, appMode])

  return (
    <>
    <header className="iz-header">
      <div className="iz-container-wide iz-header-inner">
        <button className="iz-brand iz-btn-ghost" style={{ padding: 0, border: 0 }} onClick={() => navigate('/')}>
          <img className="iz-brand-logo" src="/brand/logo-bus.png" alt="Logo Bus" />
          <span>
            {t('nav.brand')}
            <small>{t('nav.brandSub')}</small>
          </span>
        </button>
        <nav
          ref={navRef}
          className={`iz-nav${appMode && isDashboard ? ' iz-nav--control' : ''}${navMore ? ' iz-nav--more' : ''}`}
          onScroll={updateNavMore}
        >
          {links.map((link) => (
            <a
              key={link.path}
              href={`#${link.path}`}
              className={route === link.path ? 'active' : ''}
              onClick={(event) => {
                event.preventDefault()
                navigate(link.path)
              }}
            >
              {t(link.key)}
            </a>
          ))}
        </nav>
        <div className="iz-header-actions">
          <span style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4, opacity: 0.85 }}>
            {now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            {weather ? ` · ${Math.round(weather.temperature)}°C` : ''}
          </span>
          {user && <NotificationsBell />}
          <button
            className="iz-icon-btn"
            title={t('nav.language')}
            onClick={() => setLang(lang === 'fr' ? 'mg' : 'fr')}
          >
            {lang === 'fr' ? 'FR' : 'MG'}
          </button>
          <button className="iz-icon-btn" title={t('nav.theme')} onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            className="iz-icon-btn"
            title={t('nav.fontSize')}
            aria-label={t('nav.fontAria')}
            onClick={() => setFontOpen(true)}
          >
            Aa
          </button>
          {user ? (
            <>
              <button className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => navigate(dashboardPath)}>
                {dashboardPath === '/admin' ? t('nav.admin') : t('nav.control')}
              </button>
              <button className="iz-btn iz-btn-ghost iz-btn-sm" onClick={() => setPasswordOpen(true)}>
                {user.role === 'superadmin' ? t('nav.account') : t('nav.password')}
              </button>
              <button
                className="iz-btn iz-btn-ghost iz-btn-sm"
                onClick={async () => {
                  await izApi.logout().catch(() => undefined)
                  forgetLogin()
                  window.location.reload()
                }}
              >
                {t('nav.logout')}
              </button>
            </>
          ) : profile === 'citoyen' ? null : (
            <button className="iz-btn iz-btn-primary iz-btn-sm" onClick={() => navigate('/connexion')}>
              {t('nav.login')}
            </button>
          )}
        </div>
      </div>
    </header>
    {/* Hors du <header> : son backdrop-filter capturerait le fixed de l'overlay. */}
    {passwordOpen && <PasswordDialog onClose={() => setPasswordOpen(false)} />}
    {fontOpen && <FontSizeDialog onClose={() => setFontOpen(false)} />}
    </>
  )
}

/** Cloche avec compteur des notifications non lues. */
export function NotificationsBell() {
  const { t, navigate, unreadNotifications } = useApp()
  return (
    <button
      type="button"
      className="iz-icon-btn iz-bell"
      title={t('nav.notifications')}
      aria-label={t('nav.notifications')}
      onClick={() => navigate('/notifications')}
    >
      <Bell size={20} aria-hidden="true" />
      {unreadNotifications > 0 && (
        <span className="iz-bell-badge">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>
      )}
    </button>
  )
}

const FONT_SCALES = [
  { value: 0.9, key: 'font.small', sample: 'Aa' },
  { value: 1, key: 'font.normal', sample: 'Aa' },
  { value: 1.15, key: 'font.large', sample: 'Aa' },
  { value: 1.3, key: 'font.xlarge', sample: 'Aa' },
]

function FontSizeDialog({ onClose }: { onClose: () => void }) {
  const { t, fontScale, setFontScale } = useApp()
  return (
    <Modal title={t('font.title')} onClose={onClose}>
      <p className="iz-muted" style={{ marginBottom: 14 }}>
        {t('font.help')}
      </p>
      <div className="iz-font-options">
        {FONT_SCALES.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`iz-font-option${fontScale === option.value ? ' active' : ''}`}
            onClick={() => setFontScale(option.value)}
          >
            <span style={{ fontSize: `${option.value}em` }}>{option.sample}</span>
            <small>{t(option.key)}</small>
          </button>
        ))}
      </div>
      <div className="iz-flex" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
        <button className="iz-btn iz-btn-primary" onClick={onClose}>{t('font.done')}</button>
      </div>
    </Modal>
  )
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const { t, lang, notify, user, refreshUser } = useApp()
  const canChangeEmail = user?.role === 'superadmin'
  const [email, setEmail] = useState(user?.email ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const emailChanged = canChangeEmail && Boolean(user) && email.trim().toLowerCase() !== user.email.toLowerCase()
    const passwordFilled = Boolean(currentPassword || newPassword || confirmation)
    if (emailChanged && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      notify(t('password.invalidEmail'), 'error')
      return
    }
    if (passwordFilled) {
      if (!currentPassword || !newPassword || !confirmation) {
        notify(t('password.fillAll'), 'error')
        return
      }
      if (newPassword !== confirmation) {
        notify(t('password.mismatch'), 'error')
        return
      }
    }
    if (!emailChanged && !passwordFilled) {
      notify(t('password.noChange'), 'info')
      return
    }
    setBusy(true)
    try {
      if (emailChanged) {
        await izApi.changeEmail(email.trim())
        await refreshUser()
      }
      if (passwordFilled) {
        const result = await izApi.changePassword(currentPassword, newPassword)
        notify(translate(lang, result.message), 'success')
      } else {
        notify(t('password.emailUpdated'), 'success')
      }
      onClose()
    } catch (error) {
      notify(translateError(lang, error, 'password.updateFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={canChangeEmail ? t('password.titleAccount') : t('password.titleChange')}
      onClose={() => { if (!busy) onClose() }}
      footer={<>
        <button className="iz-btn iz-btn-outline" disabled={busy} onClick={onClose}>{t('common.cancel')}</button>
        <button className="iz-btn iz-btn-primary" disabled={busy} onClick={() => formRef.current?.requestSubmit()}>{busy ? t('common.saving') : t('common.save')}</button>
      </>}
    >
      <form ref={formRef} className="iz-form-grid" onSubmit={submit} aria-busy={busy}>
        {canChangeEmail && (
          <Field label={t('password.emailLabel')} full>
            <input className="iz-input" type="email" required maxLength={190} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
        )}
        <Field label={canChangeEmail ? t('password.currentOptional') : t('password.current')} full>
          <PasswordInput required={!canChangeEmail} autoComplete="current-password" value={currentPassword} onChange={setCurrentPassword} />
        </Field>
        <Field label={canChangeEmail ? t('password.newOptional') : t('password.new')} full>
          <PasswordInput required={!canChangeEmail} minLength={8} maxLength={100} autoComplete="new-password" value={newPassword} onChange={setNewPassword} />
        </Field>
        <Field label={t('password.confirm')} full>
          <PasswordInput required={!canChangeEmail} minLength={8} maxLength={100} autoComplete="new-password" value={confirmation} onChange={setConfirmation} />
        </Field>
        {canChangeEmail && (
          <p className="iz-small iz-muted full" style={{ margin: 0 }}>
            {t('password.hint')}
          </p>
        )}
      </form>
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Shared UI                                                           */
/* ------------------------------------------------------------------ */

export function PageHead({ title, subtitle, action, onBack, onRefresh, align = 'start', center = false }: { title: string; subtitle?: string; action?: ReactNode; onBack?: () => void; onRefresh?: () => void; align?: 'start' | 'end'; center?: boolean }) {
  const { t } = useApp()
  return (
    <div className={`iz-page-head${align === 'end' ? ' iz-page-head-end' : ''}${center ? ' iz-page-head--center' : ''}`}>
      <div>
        <div className="iz-flex iz-gap-2">
          {(onBack || history.length > 1) && (
            <button className="iz-btn iz-btn-ghost iz-btn-sm" onClick={onBack ?? (() => history.back())}>
              <ArrowLeft size={15} /> {t('common.back')}
            </button>
          )}
          <button className="iz-btn iz-btn-ghost iz-btn-sm" onClick={onRefresh ?? (() => window.location.reload())}>
            <RefreshCw size={15} /> {t('common.refresh')}
          </button>
        </div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function AnimatedNumber({ value }: { value: number }) {
  const [affiche, setAffiche] = useState(0)
  useEffect(() => {
    const reduire = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduire || !Number.isFinite(value)) {
      // oxlint-disable-next-line react/set-state-in-effect -- valeur finale sans animation
      setAffiche(value)
      return
    }
    let frame = 0
    const debut = performance.now()
    const duree = 650
    const etape = (maintenant: number) => {
      const part = Math.min(1, (maintenant - debut) / duree)
      const doux = 1 - Math.pow(1 - part, 3)
      setAffiche(Math.round(value * doux))
      if (part < 1) frame = requestAnimationFrame(etape)
    }
    frame = requestAnimationFrame(etape)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <>{affiche.toLocaleString('fr-FR')}</>
}

export function StatCard({ value, label, icon, hint, onClick }: { value: ReactNode; label: string; icon?: ReactNode; hint?: ReactNode; onClick?: () => void }) {
  const content = (
    <>
      {icon && <div className="iz-stat-icon">{icon}</div>}
      <div className="iz-stat-value">{typeof value === 'number' ? <AnimatedNumber value={value} /> : value}</div>
      <div className="iz-stat-label">{label}</div>
      {hint && <div className="iz-small iz-muted">{hint}</div>}
    </>
  )
  if (onClick) {
    return (
      <button type="button" className="iz-card iz-stat iz-card-hover iz-stat-link" onClick={onClick}>
        {content}
      </button>
    )
  }
  return <div className="iz-card iz-stat iz-card-hover">{content}</div>
}

/** Position actuelle du visiteur, ou null si refusée/indisponible. */
// oxlint-disable-next-line react/only-export-components -- utilitaire partage de localisation
export function geolocate(timeout = 8000): Promise<{ latitude: number; longitude: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null)
  return new Promise((resolve) => {
    let settled = false
    const finish = (value: { latitude: number; longitude: number } | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), timeout)
    navigator.geolocation.getCurrentPosition(
      (result) => finish({ latitude: result.coords.latitude, longitude: result.coords.longitude }),
      () => finish(null),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 },
    )
  })
}

export function Loading() {
  const { t } = useApp()
  return (
    <div className="iz-loading-skeleton" role="status" aria-busy="true" aria-label={t('common.loading')}>
      <span className="iz-skel iz-skel-title" />
      <div className="iz-skel-grid">
        <span className="iz-skel" /><span className="iz-skel" /><span className="iz-skel" /><span className="iz-skel" />
      </div>
      <span className="iz-skel iz-skel-line" />
      <span className="iz-skel iz-skel-line iz-skel-short" />
    </div>
  )
}

export function Empty({ message }: { message?: string }) {
  const { t } = useApp()
  return (
    <div className="iz-empty">
      <div className="iz-empty-icon"><Inbox size={32} /></div>
      {message ?? t('common.empty')}
    </div>
  )
}

export function Alert({ type = 'info', children }: { type?: 'success' | 'error' | 'info'; children: ReactNode }) {
  return <div className={`iz-alert iz-alert-${type}`}>{children}</div>
}

export function StatusBadge({ status }: { status?: string | null }) {
  const { lang } = useApp()
  const value = status ?? '—'
  let className = 'iz-badge'
  if (/expiré|non payé|suspendu|fourrière|rejetée|non conforme|non encore valide|clôturée/i.test(value)) className += ' iz-badge-red'
  else if (/attente|nouveau|en cours|brouillon|à venir|non renseign|expire bientôt/i.test(value)) className += ' iz-badge-amber'
  else if (/valide|conforme|normal|ouvert|payé|validé|acceptée|traitée/i.test(value)) className += ' iz-badge-green'
  else if (/enregistrée/i.test(value)) className += ' iz-badge-blue'
  return <span className={className}><span className="iz-dot" />{translateValue(lang, value)}</span>
}

export function ExportButton({ cible, label = 'Excel' }: { cible: string; label?: string }) {
  const { t, lang, notify } = useApp()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      className="iz-btn iz-btn-outline iz-btn-sm"
      disabled={busy}
      title={t('export.download', { cible })}
      onClick={async () => {
        setBusy(true)
        try {
          await izApi.exportXlsx(cible)
          notify(t('export.done'), 'success')
        } catch (error) {
          notify(translateError(lang, error, 'export.failed'), 'error')
        } finally {
          setBusy(false)
        }
      }}
    >
      {busy ? t('export.busy') : <><Download size={16} aria-hidden="true" /> {label}</>}
    </button>
  )
}

export function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {  return (
    <label className={`iz-field${full ? ' full' : ''}`}>
      <span className="iz-label">{label}</span>
      {children}
    </label>
  )
}

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & {
  value: string
  onChange: (value: string) => void
}

/** Champ mot de passe avec bouton « voir le mot de passe ». */
export function PasswordInput({ value, onChange, className, ...props }: PasswordInputProps) {
  const { t } = useApp()
  const [visible, setVisible] = useState(false)
  const label = visible ? t('password.hide') : t('password.show')
  return (
    <span className="iz-password">
      <input
        {...props}
        className={`iz-input${className ? ` ${className}` : ''}`}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="iz-password-toggle"
        aria-label={label}
        title={label}
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
      </button>
    </span>
  )
}

export function Modal({
  title, onClose, children, footer, wide,
}: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const { t } = useApp()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const precedent = document.activeElement as HTMLElement | null
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onClose(); return }
      if (event.key !== 'Tab') return
      const boite = dialogRef.current
      if (!boite) return
      const focusables = boite.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
      if (!focusables.length) return
      const premier = focusables[0]
      const dernier = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === premier) { event.preventDefault(); dernier.focus() }
      else if (!event.shiftKey && document.activeElement === dernier) { event.preventDefault(); premier.focus() }
    }
    const depart = dialogRef.current?.querySelector<HTMLElement>('button, input, select, textarea, a[href]')
    if (depart && dialogRef.current && !dialogRef.current.contains(document.activeElement)) depart.focus()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      precedent?.focus?.()
    }
  }, [onClose])
  return (
    <div className="iz-overlay" onMouseDown={onClose}>
      <div ref={dialogRef} className={`iz-modal${wide ? ' iz-modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}>
        <div className="iz-modal-head">
          <h3>{title}</h3>
          <button className="iz-icon-btn" onClick={onClose} title={t('common.close')}><X size={18} /></button>
        </div>
        <div className="iz-modal-body">{children}</div>
        {footer && <div className="iz-modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function ConfirmDialog({
  message, onConfirm, onCancel,
}: { message: string; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useApp()
  return (
    <Modal
      title={t('common.confirmDelete')}
      onClose={onCancel}
      footer={
        <>
          <button className="iz-btn iz-btn-outline" onClick={onCancel}>{t('common.cancel')}</button>
          <button className="iz-btn iz-btn-danger" onClick={onConfirm}>{t('common.delete')}</button>
        </>
      }
    >
      <p>{message}</p>
    </Modal>
  )
}

/** Action de liste réduite à son icône : libellé affiché au survol + libellé accessible. */
export function IconAction({ label, onClick, danger, primary, disabled, children }: {
  label: string
  onClick: () => void
  danger?: boolean
  primary?: boolean
  disabled?: boolean
  children: ReactNode
}) {
  const anchor = useRef<HTMLButtonElement | null>(null)
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null)
  const showTip = () => {
    const rect = anchor.current?.getBoundingClientRect()
    if (rect) setTip({ x: rect.left + rect.width / 2, y: rect.top })
  }
  const hideTip = () => setTip(null)
  const tone = `${primary ? ' iz-icon-btn-primary' : ''}${danger ? ' iz-icon-btn-danger' : ''}`
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className={`iz-icon-btn${tone}`}
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
        onMouseEnter={showTip}
        onMouseLeave={hideTip}
        onFocus={showTip}
        onBlur={hideTip}
      >
        {children}
      </button>
      {tip && createPortal(
        <span className="iz-tooltip" style={{ left: tip.x, top: tip.y }} aria-hidden="true">{label}</span>,
        document.body,
      )}
    </>
  )
}

/** Vignette d’un document (image ou PDF) servie par l’API protégée. */
export function DocumentThumb({ doc, large = false }: { doc: IZRecord; large?: boolean }) {
  const { t } = useApp()
  const className = `iz-doc-thumb${large ? ' iz-doc-thumb-lg' : ''}`
  if (String(doc.mime ?? '').startsWith('image/')) {
    return <img className={className} src={izApi.documentFileUrl(Number(doc.id))} alt={String(doc.nomFichier ?? '')} loading="lazy" />
  }
  return (
    <div className={`${className} iz-doc-thumb-pdf`} aria-label={t('docs.pdfLabel')}>
      <span>PDF</span>
    </div>
  )
}

/** Affiche une photo en grand ; un clic sur le fond, Échap ou Fermer la referme. */
export type ZoomPhoto = { src: string; alt: string }

/** Affiche une photo en grand : pincement pour zoomer, glissement pour changer de photo. */
export function ZoomOverlay({ src, alt, gallery, onClose }: {
  src: string
  alt: string
  gallery?: ZoomPhoto[]
  onClose: () => void
}) {
  const { t } = useApp()
  const photos = gallery?.length ? gallery : [{ src, alt }]
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex((photo) => photo.src === src)))
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const current = photos[Math.min(index, photos.length - 1)] ?? photos[0]
  const gesture = useRef({ x: 0, y: 0, tx: 0, ty: 0, dist: 0, scale: 1 })
  const movePhoto = useCallback((delta: number) => {
    if (photos.length < 2) return
    setIndex((i) => (i + delta + photos.length) % photos.length)
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }, [photos.length])
  const resetZoom = useCallback(() => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      } else if (event.key === 'ArrowRight') movePhoto(1)
      else if (event.key === 'ArrowLeft') movePhoto(-1)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, movePhoto])
  const onTouchStart = (event: ReactTouchEvent<HTMLImageElement>) => {
    const touches = event.touches
    if (touches.length === 2) {
      const dist = Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
      gesture.current = { ...gesture.current, dist, scale }
    } else if (touches.length === 1) {
      gesture.current = { ...gesture.current, x: touches[0].clientX, y: touches[0].clientY, tx: offset.x, ty: offset.y }
    }
  }
  const onTouchMove = (event: ReactTouchEvent<HTMLImageElement>) => {
    const touches = event.touches
    if (touches.length === 2 && gesture.current.dist > 0) {
      const dist = Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
      setScale(Math.min(4, Math.max(1, gesture.current.scale * (dist / gesture.current.dist))))
    } else if (touches.length === 1 && scale > 1) {
      setOffset({
        x: gesture.current.tx + touches[0].clientX - gesture.current.x,
        y: gesture.current.ty + touches[0].clientY - gesture.current.y,
      })
    }
  }
  const onTouchEnd = (event: ReactTouchEvent<HTMLImageElement>) => {
    if (event.touches.length) return
    const touch = event.changedTouches[0]
    const dx = touch ? touch.clientX - gesture.current.x : 0
    if (scale === 1 && Math.abs(dx) > 60) movePhoto(dx < 0 ? 1 : -1)
    else if (scale === 1) setOffset({ x: 0, y: 0 })
  }
  return createPortal(
    <div className="iz-photo-viewer" role="dialog" aria-modal="true" aria-label={current.alt} onClick={onClose}>
      {photos.length > 1 && (
        <button type="button" className="iz-btn iz-btn-outline iz-btn-sm iz-photo-nav" style={{ position: 'absolute', left: 18, top: '50%', transform: 'translateY(-50%)', fontSize: '1.4rem', zIndex: 131 }} aria-label={t('photo.previous')} onClick={(event) => { event.stopPropagation(); movePhoto(-1) }}>‹</button>
      )}
      <img
        src={current.src}
        alt={current.alt}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={() => (scale > 1 ? resetZoom() : setScale(2))}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, touchAction: 'none', cursor: scale > 1 ? 'zoom-out' : 'zoom-in', transition: 'transform .12s ease' }}
      />
      {photos.length > 1 && (
        <button type="button" className="iz-btn iz-btn-outline iz-btn-sm iz-photo-nav" style={{ position: 'absolute', right: 18, top: '50%', transform: 'translateY(-50%)', fontSize: '1.4rem', zIndex: 131 }} aria-label={t('photo.next')} onClick={(event) => { event.stopPropagation(); movePhoto(1) }}>›</button>
      )}
      <button type="button" className="iz-btn iz-btn-outline" onClick={onClose} autoFocus>
        {t('common.close')}
      </button>
    </div>,
    document.body,
  )
}

/** Photo cliquable : un clic ou Entrée l’ouvre en grand. */
export function ZoomablePhoto({ src, zoomSrc = src, alt, gallery, className, style, loading = 'lazy', decoding = 'async' }: {
  src: string
  zoomSrc?: string
  alt: string
  gallery?: ZoomPhoto[]
  className?: string
  style?: CSSProperties
  loading?: 'eager' | 'lazy'
  decoding?: 'async' | 'sync' | 'auto'
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <img
        className={className}
        src={src}
        alt={alt}
        loading={loading}
        decoding={decoding}
        role="button"
        tabIndex={0}
        style={{ cursor: 'zoom-in', ...style }}
        onClick={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            setOpen(true)
          }
        }}
      />
      {open && <ZoomOverlay src={zoomSrc} alt={alt} gallery={gallery} onClose={() => setOpen(false)} />}
    </>
  )
}

export function Toast() {
  const { toast } = useApp()
  if (!toast) return null
  return <div className={`iz-toast ${toast.type}`}>{toast.message}</div>
}

export function Footer() {
  const { t } = useApp()
  const [year] = useState(() => new Date().getFullYear())
  return (
    <footer className="iz-footer">
      <div className="iz-container iz-flex iz-wrap">
        <img className="iz-footer-logo" src="/brand/logo-commune.png" alt={t('footer.logoAlt')} />
        <strong>{t('nav.brand')} CU/ABE</strong>
        <span className="iz-spacer" />
        <span>© {year} — {t('footer.city')}</span>
        <a href="#/confidentialite" className="iz-small">{t('footer.privacy')}</a>
      </div>
    </footer>
  )
}

const appTabs = [
  { path: '/', key: 'app.tabHome', icon: House },
  { path: '/scan', key: 'app.tabScan', icon: QrCode },
  { path: '/signaler', key: 'app.tabSignal', icon: Megaphone },
  { path: '/carte', key: 'app.tabMap', icon: Map },
]

/* Application agents : uniquement les outils du contrôle terrain. */
const agentTabs = [
  { path: '/controle', key: 'app.tabControl', icon: Shield },
  { path: '/controle/scan', key: 'app.tabScan', icon: QrCode },
  { path: '/signaler', key: 'app.tabSignal', icon: Megaphone },
  { path: '/carte', key: 'app.tabMap', icon: Map },
  { path: '/controle/profil', key: 'app.tabProfile', icon: UserRound },
]

export function AppTabBar() {
  const { t, user, route, navigate } = useApp()
  const path = route.split('?')[0]
  const profile = appProfile()
  const staff = user?.role === 'admin' || user?.role === 'superadmin' || user?.role === 'controleur'
  const tabs = profile === 'agent' ? [...agentTabs] : [...appTabs]
  if (!profile && staff) {
    tabs.push(user?.role === 'controleur'
      ? { path: '/controle', key: 'app.tabControl', icon: Shield }
      : { path: '/admin', key: 'app.tabAdmin', icon: Shield })
  } else if (!profile && user) {
    tabs.push({ path: '/suivi', key: 'app.tabTrack', icon: Route })
  } else if (!profile && !user) {
    tabs.push({ path: '/connexion', key: 'nav.login', icon: LogIn })
  }
  return (
    <nav className="iz-tabbar" aria-label={t('app.tabsLabel')}>
      {tabs.map(({ path: target, key, icon: Icon }) => {
        const active = target === '/' || target === '/controle'
          ? path === target
          : path === target || path.startsWith(`${target}/`)
        return (
          <a
            key={target}
            href={`#${target}`}
            className={active ? 'active' : undefined}
            aria-current={active ? 'page' : undefined}
            onClick={(event) => { event.preventDefault(); navigate(target) }}
          >
            <Icon size={20} aria-hidden="true" />
            <span>{t(key)}</span>
          </a>
        )
      })}
    </nav>
  )
}

export function OfflineBanner() {
  const { t } = useApp()
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine)
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  if (!offline) return null
  return <div className="iz-offline" role="status">{t('app.offline')}</div>
}

/* ------------------------------------------------------------------ */
/* Data hook                                                           */
/* ------------------------------------------------------------------ */

// oxlint-disable-next-line react/only-export-components -- hook de chargement partage
export function useAsync<T>(loader: () => Promise<T>, dependencies: unknown[] = []) {
  const { lang } = useApp()
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const sequence = useRef(0)

  const reload = useCallback(async () => {
    const request = ++sequence.current
    setLoading(true)
    setError(null)
    try {
      const result = await loader()
      if (request === sequence.current) setData(result)
    } catch (err) {
      if (request === sequence.current) setError(translateError(lang, err, 'common.error'))
    } finally {
      if (request === sequence.current) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies)

  useEffect(() => {
    void reload()
    return () => { sequence.current += 1 }
  }, [reload])

  return { data, loading, error, reload, setData }
}

/* ------------------------------------------------------------------ */
/* Widget météo (style carte)                                          */
/* ------------------------------------------------------------------ */

function weatherInfo(code: number, isDay = true): { icon: string; label: string } {
  if (code === 0) return { icon: isDay ? '☀️' : '🌙', label: 'Ciel dégagé' }
  if (code <= 2) return { icon: isDay ? '🌤️' : '☁️', label: 'Peu nuageux' }
  if (code === 3) return { icon: '☁️', label: 'Couvert' }
  if (code === 45 || code === 48) return { icon: '🌫️', label: 'Brouillard' }
  if (code >= 51 && code <= 57) return { icon: '🌦️', label: 'Bruine' }
  if (code >= 61 && code <= 67) return { icon: '🌧️', label: 'Pluie' }
  if (code >= 71 && code <= 77) return { icon: '🌨️', label: 'Neige' }
  if (code >= 80 && code <= 82) return { icon: '🌦️', label: 'Averses' }
  if (code >= 85 && code <= 86) return { icon: '🌨️', label: 'Averses de neige' }
  if (code >= 95) return { icon: '⛈️', label: 'Orages' }
  return { icon: '🌡️', label: 'Météo' }
}

export function WeatherWidget({ weather, now }: { weather: any; now: Date }) {
  const info = weather ? weatherInfo(Number(weather.code), Boolean(weather.isDay)) : null
  const daily = (weather?.daily ?? []) as any[]
  const today = daily[0]
  const forecast = daily.slice(1, 4)
  const m = now.getMonth() + 1
  const d = now.getDate()
  const dateText = `${now.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')} ${m}.${d}`
  const timeText = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const location = weather?.location ?? 'Antsirabe'
  const temp = weather ? Math.round(Number(weather.temperature)) : null
  const range = today ? `${Math.round(Number(today.min))}~${Math.round(Number(today.max))}°` : '—'
  const condition = info?.label ?? '—'
  return (
    <div
      className="iz-weather-widget"
      style={{
        position: 'relative',
        borderRadius: 24,
        overflow: 'hidden',
        color: '#fff',
        background: 'linear-gradient(180deg, #0a3d62 0%, #1e6fa8 45%, #3a9bd5 100%)',
        padding: 14,
        minHeight: 190,
        boxShadow: '0 12px 32px -12px rgba(10,61,98,0.45)',
      }}
    >
      {/* Fond type récif : dégradé doux */}
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 30% 80%, rgba(255,255,255,0.08) 0%, transparent 60%)', pointerEvents: 'none' }} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'radial-gradient(circle, #fff59d 0%, #ffd54f 35%, #ffb300 65%, transparent 72%)', boxShadow: '0 0 36px 10px rgba(255,213,79,0.55)', flexShrink: 0 }} />
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 13, opacity: 0.9, fontWeight: 600 }}>{dateText}</div>
          <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1 }}>{timeText}</div>
          <div style={{ fontSize: 13, opacity: 0.9 }}>{location}</div>
        </div>
      </div>
      <div style={{ position: 'relative', marginTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{temp != null ? `${temp}°` : '—'}</div>
          <div style={{ fontSize: 11, opacity: 0.9, marginTop: 2 }}>{range}</div>
          <div style={{ fontSize: 11, opacity: 0.9 }}>{condition}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {forecast.length ? forecast.map((day) => {
            const di = weatherInfo(Number(day.code))
            const dt = new Date(`${day.date}T12:00:00`)
            const label = dt.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '').toUpperCase()
            return (
              <div key={day.date} style={{ textAlign: 'center', minWidth: 52 }}>
                <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.9, letterSpacing: 0.5 }}>{label}</div>
                <div style={{ fontSize: 16, margin: '2px 0' }} aria-hidden="true">{di.icon}</div>
                <div style={{ fontSize: 10, fontWeight: 600 }}>{Math.round(Number(day.min))}/{Math.round(Number(day.max))}°</div>
              </div>
            )
          }) : [0, 1, 2].map((i) => (
            <div key={i} style={{ textAlign: 'center', minWidth: 52, opacity: 0.5 }}>
              <div style={{ fontSize: 11 }}>—</div>
              <div style={{ fontSize: 20, margin: '4px 0' }}>·</div>
              <div style={{ fontSize: 11 }}>—</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
