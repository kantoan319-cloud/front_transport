import { useEffect, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import {
  Briefcase, Eye, Hash, IdCard, LayoutGrid, LogOut, Mail, Phone, Rows3, Search, UserSearch,
} from 'lucide-react'
import { izApi } from './api'
import type { IZAgentProfile, IZRecord } from './api'
import {
  Alert, Empty, Field, Loading, Modal, PageHead, useApp, useAsync,
} from './components'
import { translateError } from './i18n'
import { mediaUrl } from './media'
import { photoDataUrl } from './photo'
import { forgetLogin } from './appmode'

const profileComplete = (profile: IZAgentProfile | IZRecord | null | undefined) =>
  ['cin', 'fonction', 'matricule', 'telephone', 'photoIdentite']
    .every((key) => Boolean(String((profile as Record<string, unknown> | null)?.[key] ?? '').trim()))

type ProfileForm = {
  telephone: string
  cin: string
  fonction: string
  matricule: string
  photoIdentite: string | null
}

const formFrom = (profile?: IZAgentProfile | null): ProfileForm => ({
  telephone: profile?.telephone ?? '',
  cin: profile?.cin ?? '',
  fonction: profile?.fonction ?? '',
  matricule: profile?.matricule ?? '',
  photoIdentite: profile?.photoIdentite ?? null,
})

export function IdentityPhotoField({
  value, onChange, disabled, existing,
}: {
  value: string | null
  onChange: (value: string | null) => void
  disabled?: boolean
  existing?: boolean
}) {
  const { t, lang } = useApp()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState(false)
  useEffect(() => {
    if (!viewing) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      setViewing(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [viewing])
  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setError('')
    try {
      onChange(await photoDataUrl(file))
    } catch (cause) {
      setError(translateError(lang, cause, 'profile.photoUnreadable'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="iz-photo-field">
      {value
        ? <img className="iz-photo-preview" src={mediaUrl(value, 240)} alt={t('profile.photoAlt')} loading="lazy" decoding="async" />
        : (
          <span className="iz-photo-empty">
            {existing ? t('profile.photoSaved') : t('profile.noPhoto')}
          </span>
        )}
      <div className="iz-flex iz-wrap">
        {value && (
          <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" disabled={disabled || busy} onClick={() => setViewing(true)}>
            {t('common.view')}
          </button>
        )}
        <label className={`iz-btn iz-btn-outline iz-btn-sm${disabled || busy ? ' iz-disabled' : ''}`}>
          {busy ? t('profile.reading') : value || existing ? t('profile.changePhoto') : t('profile.addPhoto')}
          <input type="file" accept="image/*" hidden disabled={disabled || busy} onChange={(event) => void pick(event)} />
        </label>
        {value && (
          <button type="button" className="iz-btn iz-btn-danger iz-btn-sm" disabled={disabled || busy} onClick={() => { setViewing(false); onChange(null) }}>
            {t('profile.deletePhoto')}
          </button>
        )}
      </div>
      {error && <span className="iz-small" role="alert">{error}</span>}
      {viewing && value && (
        <div className="iz-photo-viewer" role="dialog" aria-modal="true" aria-label={t('profile.photoAlt')} onClick={() => setViewing(false)}>
          <img src={mediaUrl(value, 1400)} alt={t('profile.photoAlt')} onClick={(event) => event.stopPropagation()} />
          <button type="button" className="iz-btn iz-btn-outline" onClick={() => setViewing(false)} autoFocus>
            {t('common.close')}
          </button>
        </div>
      )}
    </div>
  )
}

function ProfileAvatar({ photo, name, size }: { photo?: string | null; name?: string; size?: 'lg' }) {
  const { t } = useApp()
  const [photoEchouee, setPhotoEchouee] = useState<string | null>(null)
  return photo && photo !== photoEchouee
    ? (
      <img
        className={`iz-profile-avatar${size ? ` ${size}` : ''}`}
        src={mediaUrl(photo, 192)}
        alt={t('profile.photoOf', { name: name || t('profile.agent') })}
        loading="lazy"
        decoding="async"
        onError={() => setPhotoEchouee(photo)}
      />
    )
    : <span className={`iz-profile-avatar placeholder${size ? ` ${size}` : ''}`} aria-hidden="true">{(name || '?').slice(0, 1).toUpperCase()}</span>
}

export function ControllerProfilePage() {
  const { t, lang, user, refreshUser, notify } = useApp()
  const { data, loading, error, reload } = useAsync(() => izApi.profile(), [])
  const [form, setForm] = useState<ProfileForm>(formFrom(null))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- recopie le profil charge dans le formulaire
    if (data) setForm(formFrom(data))
  }, [data])

  const complete = profileComplete(form)
  const save = async () => {
    if (busy) return
    setBusy(true)
    try {
      await izApi.updateProfile({
        telephone: form.telephone.trim(),
        cin: form.cin.trim(),
        fonction: form.fonction.trim(),
        matricule: form.matricule.trim(),
        photoIdentite: form.photoIdentite,
      })
      notify(t('profile.saved'), 'success')
      await Promise.all([reload(), refreshUser()])
    } catch (cause) {
      notify(translateError(lang, cause, 'profile.saveFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead
        title={t('profile.title')}
        subtitle={t('profile.subtitle')}
      />
      {loading ? <Loading /> : error ? (
        <div className="iz-card" role="alert">
          {error} <button className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => void reload()}>{t('common.retry')}</button>
        </div>
      ) : (
        <>
          {!complete && (
            <div style={{ marginBottom: 16 }}>
              <Alert type="error">
                {t('profile.incompleteAlert')}
              </Alert>
            </div>
          )}
          <div className="iz-card">
            <div className="iz-profile-hero">
              <ProfileAvatar photo={form.photoIdentite} name={`${user?.prenom ?? ''} ${user?.nom ?? ''}`} size="lg" />
              <div>
                <strong className="iz-profile-name">{user?.prenom ?? data?.prenom} {user?.nom ?? data?.nom}</strong>
                <span className="iz-small iz-muted" style={{ display: 'block' }}>{data?.email ?? user?.email}</span>
                <span className={`iz-badge ${complete ? 'iz-badge-green' : 'iz-badge-amber'}`} style={{ marginTop: 6 }}>
                  {complete ? t('profile.complete') : t('profile.toComplete')}
                </span>
              </div>
            </div>
            <div className="iz-form-grid" style={{ marginTop: 18 }}>
              <Field label={t('profile.lastName')}>
                <input className="iz-input" value={data?.nom ?? user?.nom ?? ''} readOnly />
              </Field>
              <Field label={t('profile.firstName')}>
                <input className="iz-input" value={data?.prenom ?? user?.prenom ?? ''} readOnly />
              </Field>
              <Field label={t('profile.cin')}>
                <input className="iz-input" maxLength={40} value={form.cin} onChange={(event) => setForm({ ...form, cin: event.target.value })} />
              </Field>
              <Field label={t('profile.fonction')}>
                <input className="iz-input" maxLength={120} value={form.fonction} onChange={(event) => setForm({ ...form, fonction: event.target.value })} />
              </Field>
              <Field label={t('profile.matricule')}>
                <input className="iz-input" maxLength={60} value={form.matricule} onChange={(event) => setForm({ ...form, matricule: event.target.value })} />
              </Field>
              <Field label={t('profile.phone')}>
                <input className="iz-input" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} value={form.telephone} onChange={(event) => setForm({ ...form, telephone: event.target.value })} />
              </Field>
              <Field label={t('profile.photo')} full>
                <IdentityPhotoField value={form.photoIdentite} onChange={(photo) => setForm({ ...form, photoIdentite: photo })} disabled={busy} />
              </Field>
            </div>
            <div className="iz-flex iz-wrap" style={{ marginTop: 18, gap: 8 }}>
              <button className="iz-btn iz-btn-primary" disabled={busy} onClick={() => void save()}>
                {busy ? t('common.saving') : t('profile.save')}
              </button>
              <button
                className="iz-btn iz-btn-outline"
                type="button"
                onClick={async () => {
                  await izApi.logout().catch(() => undefined)
                  forgetLogin()
                  window.location.reload()
                }}
              >
                <LogOut size={15} /> {t('nav.logout')}
              </button>
            </div>
          </div>
        </>
      )}
    </>
  )
}

export function AgentProfileDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { t } = useApp()
  const { data, loading, error, reload } = useAsync(() => izApi.agentProfile(id), [id])
  return (
    <Modal title={t('profile.agentDialogTitle')} onClose={onClose} wide>
      {loading ? <Loading /> : error ? (
        <p role="alert">{error} <button className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => void reload()}>{t('common.retry')}</button></p>
      ) : data ? (
        <>
          <div className="iz-profile-hero">
            <ProfileAvatar photo={data.photoIdentite} name={`${data.prenom ?? ''} ${data.nom ?? ''}`} size="lg" />
            <div>
              <strong className="iz-profile-name">{data.prenom} {data.nom}</strong>
              <span className="iz-small iz-muted" style={{ display: 'block' }}>{data.email}</span>
              <span className={`iz-badge ${profileComplete(data) ? 'iz-badge-green' : 'iz-badge-amber'}`} style={{ marginTop: 6 }}>
                {profileComplete(data) ? t('profile.complete') : t('profile.incompleteBadge')}
              </span>
            </div>
          </div>
          <div className="iz-detail-grid" style={{ marginTop: 18 }}>
            <div className="iz-detail-item"><span>{t('profile.cinShort')}</span><strong>{data.cin || '—'}</strong></div>
            <div className="iz-detail-item"><span>{t('profile.fonctionShort')}</span><strong>{data.fonction || '—'}</strong></div>
            <div className="iz-detail-item"><span>{t('profile.matriculeShort')}</span><strong>{data.matricule || '—'}</strong></div>
            <div className="iz-detail-item"><span>{t('profile.phoneShort')}</span><strong>{data.telephone || '—'}</strong></div>
          </div>
        </>
      ) : <Empty message={t('profile.notFound')} />}
    </Modal>
  )
}

export function AgentIdentityButton({
  id, name, onOpen,
}: { id?: number | string | null; name?: string | null; onOpen: (id: number) => void }) {
  const { t } = useApp()
  const numberId = Number(id)
  if (!numberId) return <>{name || '—'}</>
  return (
    <button type="button" className="iz-link-button" onClick={() => onOpen(numberId)} title={t('profile.viewAgent')}>
      {name || t('profile.agent')} <UserSearch size={14} aria-hidden="true" />
    </button>
  )
}

export type UserViewMode = 'grid' | 'list'

const matchesUserSearch = (query: string, values: unknown[]) => {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return values.filter((value) => value !== null && value !== undefined).join(' ').toLowerCase().includes(needle)
}

export function UserStatTiles({ items, active, onSelect }: {
  items: { key: string; value: ReactNode; label: string }[]
  active: string
  onSelect: (key: string) => void
}) {
  return (
    <div className="iz-user-tiles">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className={`iz-user-tile${active === item.key ? ' is-active' : ''}`}
          aria-pressed={active === item.key}
          onClick={() => onSelect(item.key)}
        >
          <span className="iz-user-tile-value">{item.value}</span>
          <span className="iz-user-tile-label">{item.label}</span>
        </button>
      ))}
    </div>
  )
}

export function UserToolbar({ query, onQueryChange, placeholder, view, onViewChange }: {
  query: string
  onQueryChange: (value: string) => void
  placeholder: string
  view: UserViewMode
  onViewChange: (value: UserViewMode) => void
}) {
  const { t } = useApp()
  return (
    <div className="iz-user-toolbar">
      <label className="iz-user-search">
        <Search size={16} aria-hidden="true" />
        <input
          className="iz-input"
          type="search"
          value={query}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </label>
      <div className="iz-view-toggle" role="group" aria-label={t('common.viewMode')}>
        <button
          type="button"
          className={`iz-btn iz-btn-sm ${view === 'grid' ? 'iz-btn-primary' : 'iz-btn-outline'}`}
          aria-label={t('common.grid')}
          aria-pressed={view === 'grid'}
          title={t('common.grid')}
          onClick={() => onViewChange('grid')}
        >
          <LayoutGrid size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`iz-btn iz-btn-sm ${view === 'list' ? 'iz-btn-primary' : 'iz-btn-outline'}`}
          aria-label={t('common.list')}
          aria-pressed={view === 'list'}
          title={t('common.list')}
          onClick={() => onViewChange('list')}
        >
          <Rows3 size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export function UserCard({ photo, avatarName, name, badges, meta, actions, footer }: {
  photo?: string | null
  avatarName?: string
  name: ReactNode
  badges?: ReactNode
  meta: { icon: ReactNode; label: string; value: ReactNode; mono?: boolean }[]
  actions?: ReactNode
  footer?: ReactNode
}) {
  return (
    <article className="iz-user-card">
      <div className="iz-user-card-top">
        <ProfileAvatar photo={photo} name={avatarName} />
        <div className="iz-user-card-id">
          <strong className="iz-user-card-name">{name}</strong>
          {badges && <div className="iz-user-card-badges">{badges}</div>}
        </div>
        {actions && <div className="iz-user-card-actions">{actions}</div>}
      </div>
      <ul className="iz-user-card-meta">
        {meta.map((row) => (
          <li key={row.label} className={row.mono ? 'iz-mono' : undefined}>
            {row.icon}
            <span>{row.label}</span>
            <strong>{row.value}</strong>
          </li>
        ))}
      </ul>
      {footer && <div className="iz-user-card-footer">{footer}</div>}
    </article>
  )
}

export function UserCardButton({ label, danger, disabled, onClick, children }: {
  label: string
  danger?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={`iz-icon-btn${danger ? ' iz-icon-btn-danger' : ''}`}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

const accountName = (account: IZRecord) =>
  [account.nom, account.prenom].filter(Boolean).join(' ') || String(account.email ?? '—')

const byName = (a: IZRecord, b: IZRecord) =>
  accountName(a).localeCompare(accountName(b), 'fr')

export function AdminControllerProfiles() {
  const { t } = useApp()
  const { data, loading, error, reload } = useAsync(() => izApi.adminUsers(), [])
  const [viewing, setViewing] = useState<number | null>(null)
  const [filter, setFilter] = useState<'all' | 'complete' | 'todo'>('all')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<UserViewMode>('grid')
  const controllers = (data ?? []).filter((account) => account.role === 'controleur')
  const complete = controllers.filter((account) => account.profilComplet).length
  const rows = controllers
    .filter((account) => filter === 'all' || (filter === 'complete' ? account.profilComplet : !account.profilComplet))
    .filter((account) => matchesUserSearch(query, [account.nom, account.prenom, account.email, account.telephone, account.cin, account.fonction, account.matricule]))
    .sort(byName)
  return (
    <>
      <PageHead title={t('profile.adminTitle')} subtitle={t('profile.adminSubtitle')} />
      {error && <div className="iz-card" role="alert">{error} <button className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => void reload()}>{t('common.retry')}</button></div>}
      {loading ? <Loading /> : (
        <>
          <UserStatTiles
            active={filter}
            onSelect={(key) => setFilter(key as typeof filter)}
            items={[
              { key: 'all', value: controllers.length, label: t('common.all') },
              { key: 'complete', value: complete, label: t('profile.statComplete') },
              { key: 'todo', value: controllers.length - complete, label: t('profile.statTodo') },
            ]}
          />
          <UserToolbar
            query={query}
            onQueryChange={setQuery}
            placeholder={t('profile.searchPlaceholder')}
            view={view}
            onViewChange={setView}
          />
          {rows.length === 0 ? (
            <Empty message={controllers.length === 0 ? t('profile.emptyControllers') : t('common.noResult')} />
          ) : (
            <>
              <p className="iz-small iz-muted" style={{ margin: '0 0 12px' }}>{t('profile.resultCount', { count: rows.length })}</p>
              <div className={view === 'list' ? 'iz-user-grid iz-user-grid--list' : 'iz-user-grid'}>
                {rows.map((account) => (
                  <UserCard
                    key={account.id}
                    photo={account.photoDisponible ? izApi.userPhotoUrl(account.id) : null}
                    avatarName={accountName(account)}
                    name={accountName(account)}
                    badges={<>
                      <span className="iz-badge iz-badge-blue">{t('profile.roleController')}</span>
                      <span className={`iz-badge ${account.profilComplet ? 'iz-badge-green' : 'iz-badge-amber'}`}>
                        {account.profilComplet ? t('profile.completeShort') : t('profile.todoShort')}
                      </span>
                    </>}
                    actions={(
                      <UserCardButton label={t('profile.viewProfile')} onClick={() => setViewing(Number(account.id))}>
                        <Eye size={16} aria-hidden="true" />
                      </UserCardButton>
                    )}
                    meta={[
                      { icon: <Mail size={14} aria-hidden="true" />, label: t('admin.email'), value: account.email || '—' },
                      { icon: <Phone size={14} aria-hidden="true" />, label: t('profile.phoneShort'), value: account.telephone || '—' },
                      { icon: <IdCard size={14} aria-hidden="true" />, label: t('profile.cinShort'), value: account.cin || '—', mono: true },
                      { icon: <Briefcase size={14} aria-hidden="true" />, label: t('profile.fonctionShort'), value: account.fonction || '—' },
                      { icon: <Hash size={14} aria-hidden="true" />, label: t('profile.matriculeShort'), value: account.matricule || '—', mono: true },
                    ]}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}
      {viewing && <AgentProfileDialog id={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}
