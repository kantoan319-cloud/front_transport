import { Download, Printer } from 'lucide-react'
import { izApi } from './api'
import type { IZRecord } from './api'
import { Loading, Modal, useApp, useAsync } from './components'
import { translateError } from './i18n'
import { downloadCredentialBadgesPdf } from '../documentPdf'

type BadgeRow = {
  id: string
  name: string
  role: string
  email: string
  password: string | null
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character] as string))

export function CredentialsBadgesDialog({ accounts, onClose }: { accounts: IZRecord[]; onClose: () => void }) {
  const { t, lang, notify } = useApp()
  const ids = accounts.map((account) => String(account.id)).join(',')
  const { data, loading, error, reload } = useAsync(async () => {
    const rows = await Promise.all(accounts.map(async (account): Promise<BadgeRow> => {
      const name = [account.nom, account.prenom].filter(Boolean).join(' ') || String(account.email ?? '—')
      const role = account.role === 'admin' ? t('admin.adminOption') : t('admin.controllerOption')
      const email = String(account.email ?? '')
      try {
        const result = await izApi.userPassword(Number(account.id))
        return { id: String(account.id), name, role, email, password: result.disponible ? result.motDePasse : null }
      } catch {
        return { id: String(account.id), name, role, email, password: null }
      }
    }))
    return rows.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, lang])
  const rows = data ?? []
  const unavailable = t('admin.badgeUnavailable')
  const brand = `${t('nav.brand')} CU/ABE`
  const confidential = t('admin.badgeConfidential')

  const printBadges = () => {
    if (!rows.length) return
    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      notify(t('admin.badgesPopup'), 'error')
      return
    }
    printWindow.opener = null
    const cards = rows.map((row) => `
      <article class="badge">
        <header><span>${escapeHtml(brand)}</span><span>${escapeHtml(row.role)}</span></header>
        <div class="body">
          <strong class="name">${escapeHtml(row.name)}</strong>
          <div class="row"><span class="label">${escapeHtml(t('admin.badgeIdentifier'))}</span><span class="value">${escapeHtml(row.email || '—')}</span></div>
          <div class="row pwd"><span class="label">${escapeHtml(t('admin.badgePassword'))}</span><span class="value">${escapeHtml(row.password ?? unavailable)}</span></div>
        </div>
        <footer>${escapeHtml(confidential)}</footer>
      </article>`).join('')
    printWindow.document.write(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${escapeHtml(t('admin.badgesTitle'))}</title>
      <style>
        @page { size: A4; margin: 8mm; }
        * { box-sizing: border-box; }
        body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #1f2937; }
        .sheet { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }
        .badge { border: .4mm solid #cbd5e1; border-radius: 3mm; height: 52mm; overflow: hidden; break-inside: avoid; display: flex; flex-direction: column; }
        .badge header { background: #2b3a32; color: #fff; padding: 2mm 3mm; display: flex; justify-content: space-between; gap: 2mm; font-size: 7pt; font-weight: 700; }
        .body { padding: 2.6mm 3mm; display: flex; flex-direction: column; gap: 1.4mm; min-height: 0; }
        .name { font-size: 11pt; font-weight: 800; line-height: 1.15; overflow: hidden; }
        .row { display: flex; flex-direction: column; gap: .3mm; }
        .label { font-size: 6pt; letter-spacing: .06em; text-transform: uppercase; color: #6b776f; }
        .value { font-size: 8.6pt; font-weight: 600; word-break: break-all; }
        .pwd .value { font-family: ui-monospace, Consolas, monospace; font-size: 10pt; letter-spacing: .03em; }
        .badge footer { margin-top: auto; padding: 0 3mm 1.6mm; text-align: right; font-size: 6pt; color: #6b776f; }
        @media print { .badge { border-color: #b6c2bb; } }
      </style></head><body><div class="sheet">${cards}</div>
      <script>window.addEventListener('load', () => setTimeout(() => window.print(), 350));</script></body></html>`)
    printWindow.document.close()
  }

  const downloadPdf = async () => {
    if (!rows.length) return
    try {
      await downloadCredentialBadgesPdf(
        rows.map((row) => ({ name: row.name, role: row.role, email: row.email, password: row.password })),
        {
          brand,
          identifier: t('admin.badgeIdentifier'),
          password: t('admin.badgePassword'),
          unavailable,
          confidential,
        },
        `badges-acces-${new Date().toISOString().slice(0, 10)}.pdf`,
      )
    } catch (cause) {
      notify(translateError(lang, cause, 'common.error'), 'error')
    }
  }

  return (
    <Modal
      title={t('admin.badgesTitle')}
      onClose={onClose}
      wide
      footer={<>
        <button className="iz-btn iz-btn-outline" onClick={onClose}>{t('common.close')}</button>
        <button className="iz-btn iz-btn-outline" disabled={!rows.length} onClick={printBadges}>
          <Printer size={15} aria-hidden="true" /> {t('admin.badgesPrint')}
        </button>
        <button className="iz-btn iz-btn-primary" disabled={!rows.length} onClick={() => void downloadPdf()}>
          <Download size={15} aria-hidden="true" /> {t('admin.badgesPdf')}
        </button>
      </>}
    >
      <p className="iz-small iz-muted" style={{ marginTop: 0 }}>{t('admin.badgesNote')}</p>
      {loading ? <Loading /> : error ? (
        <p role="alert" className="iz-small">{error} <button className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => void reload()}>{t('common.retry')}</button></p>
      ) : rows.length === 0 ? (
        <p className="iz-small iz-muted">{t('admin.badgesEmpty')}</p>
      ) : (
        <div className="iz-credential-sheet">
          {rows.map((row) => (
            <article className="iz-credential-card" key={row.id}>
              <header>
                <span>{brand}</span>
                <span>{row.role}</span>
              </header>
              <div className="iz-credential-body">
                <strong className="iz-credential-name">{row.name}</strong>
                <div>
                  <span className="iz-credential-label">{t('admin.badgeIdentifier')}</span>
                  <span className="iz-credential-value">{row.email || '—'}</span>
                </div>
                <div>
                  <span className="iz-credential-label">{t('admin.badgePassword')}</span>
                  <span className="iz-credential-value iz-mono">{row.password ?? unavailable}</span>
                </div>
              </div>
              <footer>{confidential}</footer>
            </article>
          ))}
        </div>
      )}
    </Modal>
  )
}
