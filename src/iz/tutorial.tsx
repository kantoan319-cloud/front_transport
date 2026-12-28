import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Bus, FileText, LayoutDashboard, QrCode, Siren, Trash2, Warehouse } from 'lucide-react'
import { useApp } from './components'

interface Etape {
  icon: ReactNode
  title: string
  text: string
}

const cleSession = (userId: string | number) => `izotra-tuto-${String(userId)}`

/** Petit tutoriel affiché une fois par session, juste après la connexion. */
export function Tutorial() {
  const { t, user } = useApp()
  const [visible, setVisible] = useState(false)
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (!user) {
      // oxlint-disable-next-line react/set-state-in-effect -- masque le tutoriel apres deconnexion
      setVisible(false)
      return
    }
    try {
      const dejaVu = window.sessionStorage.getItem(cleSession(user.id))
      // oxlint-disable-next-line react/set-state-in-effect -- verification au changement de compte
      setVisible(!dejaVu)
      setIndex(0)
    } catch {
      setVisible(true)
    }
  }, [user])

  if (!user || !visible) return null

  const admin = user.role === 'admin' || user.role === 'superadmin'
  const prefixe = admin ? 'tuto.admin' : 'tuto.ctr'
  const icones = admin
    ? [
        <LayoutDashboard size={26} key="1" />,
        <Bus size={26} key="2" />,
        <FileText size={26} key="3" />,
        <Trash2 size={26} key="4" />,
      ]
    : [
        <QrCode size={26} key="1" />,
        <Siren size={26} key="2" />,
        <Warehouse size={26} key="3" />,
        <FileText size={26} key="4" />,
      ]
  const etapes: Etape[] = icones.map((icon, i) => ({
    icon,
    title: t(`${prefixe}.${i + 1}.title`),
    text: t(`${prefixe}.${i + 1}.text`),
  }))
  const etape = etapes[index]
  const derniere = index >= etapes.length - 1

  const fermer = () => {
    try {
      window.sessionStorage.setItem(cleSession(user.id), '1')
    } catch {
      /* stockage indisponible : le tutoriel se fermera quand meme */
    }
    setVisible(false)
  }

  return (
    <div
      className="iz-tuto-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="iz-tuto-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) fermer()
      }}
    >
      <div className="iz-tuto-card">
        <div className="iz-tuto-head">
          <span className="iz-tuto-icon">{etape.icon}</span>
          <span className="iz-tuto-step">{t('tuto.step', { current: index + 1, total: etapes.length })}</span>
          <button type="button" className="iz-tuto-close" aria-label={t('tuto.skip')} onClick={fermer}>×</button>
        </div>
        <h3 id="iz-tuto-title">{etape.title}</h3>
        <p>{etape.text}</p>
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
            <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => setIndex((value) => value - 1)}>
              {t('tuto.prev')}
            </button>
          )}
          <button
            type="button"
            className="iz-btn iz-btn-primary iz-btn-sm"
            onClick={() => (derniere ? fermer() : setIndex((value) => value + 1))}
          >
            {derniere ? t('tuto.finish') : t('tuto.next')}
          </button>
        </div>
      </div>
    </div>
  )
}
