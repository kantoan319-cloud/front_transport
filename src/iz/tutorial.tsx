import { useEffect, useState } from 'react'
import { useApp } from './components'

interface Etape {
  path: string
  label: string
  el: HTMLAnchorElement
}

/* Description affichée pour chaque bouton du menu (clé i18n). */
export const TEXTES: Record<string, string> = {
  '/admin': 'tuto.page.dashboard',
  '/controle': 'tuto.page.dashboard',
  '/notifications': 'tuto.page.notifications',
  '/admin/analytics': 'tuto.page.analytics',
  '/admin/vehicles': 'tuto.page.vehicles',
  '/controle/scan': 'tuto.page.scan',
  '/controle/fourriere': 'tuto.page.fourriere',
  '/controle/signals': 'tuto.page.signals',
  '/admin/rapports': 'tuto.page.adminRapports',
  '/controle/rapports': 'tuto.page.ctrRapports',
  '/admin/corbeille': 'tuto.page.corbeille',
  '/admin/cooperatives': 'tuto.page.cooperatives',
  '/admin/owners': 'tuto.page.owners',
  '/admin/lines': 'tuto.page.lines',
  '/admin/attestations': 'tuto.page.attestations',
  '/admin/documents': 'tuto.page.documents',
  '/admin/patentes': 'tuto.page.patentes',
  '/admin/licenses': 'tuto.page.licenses',
  '/admin/payments': 'tuto.page.payments',
  '/admin/payments/register': 'tuto.page.paymentRegister',
  '/admin/requests': 'tuto.page.requests',
  '/admin/users': 'tuto.page.users',
  '/admin/profiles': 'tuto.page.profiles',
  '/admin/backup': 'tuto.page.backup',
  '/admin/manuel': 'tuto.page.manual',
  '/controle/manuel': 'tuto.page.manual',
  '/admin/activity': 'tuto.page.activity',
  '/controle/vehicules': 'tuto.page.ctrVehicles',
  '/controle/proprietaires': 'tuto.page.ctrOwners',
  '/controle/scans': 'tuto.page.ctrScans',
  '/controle/infractions': 'tuto.page.infractions',
  '/signaler': 'tuto.page.signaler',
  '/controle/profil': 'tuto.page.profil',
}

/* Événement émis par le bouton « Tutoriel » du menu latéral. */
export const TUTO_EVENT = 'izotra:tuto'

/** Visite guidée du menu latéral : surligne chaque bouton et l'explique. */
export function Tutorial() {
  const { t } = useApp()
  const [etapes, setEtapes] = useState<Etape[]>([])
  const [index, setIndex] = useState(0)
  const [actif, setActif] = useState(false)

  useEffect(() => {
    const demarrer = () => {
      const liens = Array.from(document.querySelectorAll<HTMLAnchorElement>('aside.iz-sidebar a[href^="#"]'))
      if (!liens.length) return
      setEtapes(liens.map((a) => {
        const copie = a.cloneNode(true) as HTMLElement
        copie.querySelectorAll('.iz-side-badge, .iz-side-icon').forEach((noeud) => noeud.remove())
        const path = (a.getAttribute('href') ?? '').slice(1)
        return { path, label: copie.textContent?.trim() || path, el: a }
      }))
      setIndex(0)
      setActif(true)
    }
    window.addEventListener(TUTO_EVENT, demarrer)
    return () => window.removeEventListener(TUTO_EVENT, demarrer)
  }, [])

  useEffect(() => {
    if (!actif) return
    const etape = etapes[index]
    if (!etape) return
    const el = etape.el
    el.classList.add('iz-tuto-target')
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    const onClick = (event: MouseEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (index >= etapes.length - 1) setActif(false)
      else setIndex(index + 1)
    }
    el.addEventListener('click', onClick, true)
    return () => {
      el.classList.remove('iz-tuto-target')
      el.removeEventListener('click', onClick, true)
    }
  }, [actif, etapes, index])

  if (!actif) return null
  const etape = etapes[index]
  if (!etape) return null

  const cle = TEXTES[etape.path]
  const texte = cle ? t(cle) : t('tuto.generic', { label: etape.label })
  const derniere = index >= etapes.length - 1
  const fermer = () => setActif(false)

  return (
    <div className="iz-tuto-card" role="dialog" aria-labelledby="iz-tuto-title">
      <div className="iz-tuto-head">
        <span className="iz-tuto-step">{t('tuto.step', { current: index + 1, total: etapes.length })}</span>
        <button type="button" className="iz-tuto-close" aria-label={t('tuto.skip')} onClick={fermer}>×</button>
      </div>
      <h3 id="iz-tuto-title">{etape.label}</h3>
      <p>{texte}</p>
      <p className="iz-tuto-hint">{t('tuto.hint')}</p>
      <div className="iz-tuto-dots" aria-hidden="true">
        {etapes.map((_, i) => (
          <span key={i} className={i === index ? 'is-active' : ''} />
        ))}
      </div>
      <div className="iz-tuto-actions">
        <button type="button" className="iz-btn iz-btn-ghost iz-btn-sm" onClick={fermer}>
          {t('tuto.skip')}
        </button>
        <span className="iz-spacer" />
        {index > 0 && (
          <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => setIndex(index - 1)}>
            {t('tuto.prev')}
          </button>
        )}
        <button
          type="button"
          className="iz-btn iz-btn-primary iz-btn-sm"
          onClick={() => (derniere ? fermer() : setIndex(index + 1))}
        >
          {derniere ? t('tuto.finish') : t('tuto.next')}
        </button>
      </div>
    </div>
  )
}
