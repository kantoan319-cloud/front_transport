import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { useApp } from './components'
import { isAppMode } from './appmode'

/** Dans l'APK : propose le telechargement quand une version plus recente existe. */
export function ApkUpdateBanner() {
  const { t } = useApp()
  const [nouvelle, setNouvelle] = useState(false)

  useEffect(() => {
    if (!isAppMode()) return
    const native = (window as unknown as { izNative?: { getVersionCode?: () => number } }).izNative
    const actuelle = typeof native?.getVersionCode === 'function' ? Number(native.getVersionCode()) : 0
    if (!actuelle) return
    let actif = true
    fetch('/downloads/version.json', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((info: { code?: number } | null) => {
        if (actif && info && Number(info.code) > actuelle) setNouvelle(true)
      })
      .catch(() => undefined)
    return () => { actif = false }
  }, [])

  if (!nouvelle) return null
  return (
    <div className="iz-update" role="status">
      <span>{t('update.available')}</span>
      <a href="/downloads/gestion-bus.apk" download><Download size={14} /> {t('update.download')}</a>
    </div>
  )
}
