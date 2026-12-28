import { useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Bell, CheckCircle2, ChevronRight, ClipboardList, CreditCard, Megaphone,
  TriangleAlert, Warehouse,
} from 'lucide-react'
import { izApi } from './api'
import type { IZRecord } from './api'
import { translateError, translateValue } from './i18n'
import { ConfirmDialog, Empty, Loading, PageHead, StatusBadge, useApp, useAsync } from './components'

const when = (value?: string | null) => (value ? String(value).slice(0, 16).replace('T', ' ') : '—')

const ICONES: Record<string, LucideIcon> = {
  'Nouveau signalement': Megaphone,
  'Signalement traité': Megaphone,
  'Mise en fourrière': Warehouse,
  'Licence expirée': TriangleAlert,
  'Licence délivrée': CheckCircle2,
  'Paiement en attente': CreditCard,
  'Paiement validé': CreditCard,
  'Demande de licence': ClipboardList,
}

export function NotificationsPage() {
  const { t, lang, navigate, notify, refreshUnread, user } = useApp()
  const estSuperAdmin = user?.role === 'superadmin'
  const [confirmer, setConfirmer] = useState(false)
  const [filtre, setFiltre] = useState<'tout' | 'non-lu'>('tout')
  const { data, loading, reload } = useAsync(
    () => izApi.notifications(filtre, 150),
    [filtre],
  )
  const items: IZRecord[] = data?.items ?? []
  const nonLues = Number(data?.nonLues ?? 0)

  const open = async (item: IZRecord) => {
    try {
      if (!item.lu) {
        await izApi.readNotification(Number(item.id))
        await reload()
        await refreshUnread()
      }
    } catch {
      /* l'ouverture du lien reste possible */
    }
    if (item.lien) navigate(String(item.lien))
  }

  const markAll = async () => {
    try {
      await izApi.readAllNotifications()
      await reload()
      await refreshUnread()
      notify(t('notif.markAllDone'), 'success')
    } catch (error) {
      notify(translateError(lang, error, 'common.error'), 'error')
    }
  }

  const deleteAll = async () => {
    setConfirmer(false)
    try {
      await izApi.deleteAllNotifications()
      await reload()
      await refreshUnread()
      notify(t('notif.deleteAllDone'), 'success')
    } catch (error) {
      notify(translateError(lang, error, 'common.error'), 'error')
    }
  }

  return (
    <>
      <PageHead
        title={t('notif.title')}
        subtitle={t('notif.subtitle')}
        action={
          <div className="iz-flex iz-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className={`iz-btn iz-btn-sm ${filtre === 'tout' ? 'iz-btn-primary' : 'iz-btn-outline'}`}
              onClick={() => setFiltre('tout')}
            >
              {t('notif.all')}
            </button>
            <button
              type="button"
              className={`iz-btn iz-btn-sm ${filtre === 'non-lu' ? 'iz-btn-primary' : 'iz-btn-outline'}`}
              onClick={() => setFiltre('non-lu')}
            >
              {t('notif.unreadOnly')}{nonLues ? ` (${nonLues})` : ''}
            </button>
            <button
              type="button"
              className="iz-btn iz-btn-outline iz-btn-sm"
              disabled={!nonLues}
              onClick={() => void markAll()}
            >
              {t('notif.markAll')}
            </button>
            {estSuperAdmin && (
              <button
                type="button"
                className="iz-btn iz-btn-danger iz-btn-sm"
                disabled={items.length === 0}
                onClick={() => setConfirmer(true)}
              >
                {t('notif.deleteAll')}
              </button>
            )}
          </div>
        }
      />
      {loading ? <Loading /> : items.length === 0 ? (
        <Empty message={filtre === 'non-lu' ? t('notif.emptyUnread') : t('notif.empty')} />
      ) : (
        <div className="iz-notif-list">
          {items.map((item) => {
            const motif = String(item.motif ?? '')
            const lu = Boolean(item.lu)
            const Icone = ICONES[motif] ?? Bell
            return (
              <button
                key={String(item.id)}
                type="button"
                className={`iz-notif-item${lu ? '' : ' unread'}`}
                onClick={() => void open(item)}
              >
                <span className="iz-notif-icone" aria-hidden="true"><Icone size={18} /></span>
                <span className="iz-notif-corps">
                  <span className="iz-notif-titre">
                    {translateValue(lang, item.titre)}
                    {!lu && <span className="iz-notif-dot" aria-label={t('notif.new')} />}
                  </span>
                  <span className="iz-notif-message">{String(item.message ?? '')}</span>
                  <span className="iz-notif-meta">
                    {motif && <StatusBadge status={motif} />}
                    <span>{when(item.createdAt)}</span>
                  </span>
                </span>
                {item.lien ? <span className="iz-notif-go" aria-hidden="true"><ChevronRight size={16} /></span> : null}
              </button>
            )
          })}
        </div>
      )}
      {confirmer && (
        <ConfirmDialog
          message={t('notif.deleteAllConfirm')}
          onCancel={() => setConfirmer(false)}
          onConfirm={() => void deleteAll()}
        />
      )}
    </>
  )
}
