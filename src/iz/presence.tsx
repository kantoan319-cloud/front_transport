import { useEffect } from 'react'
import { izApi } from './api'
import { useApp } from './components'

const ENVOI_MIN_MS = 15_000
const BATTEMENT_MS = 60_000
const DEPLACEMENT_MIN_M = 20

function metres(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const radians = Math.PI / 180
  const latitude = (b.latitude - a.latitude) * radians
  const longitude = (b.longitude - a.longitude) * radians
  const h = Math.sin(latitude / 2) ** 2
    + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(longitude / 2) ** 2
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)))
}

/**
 * Partage la position du contrôleur connecté tant que l'application reste
 * ouverte (y compris onglet en arrière-plan, sous réserve des limites du
 * navigateur). Les administrateurs retrouvent ces positions sur la carte.
 */
export function ControllerPresence() {
  const { user } = useApp()
  const actif = user?.role === 'controleur'

  useEffect(() => {
    // Dans l'application Android, ce signal lance un service de premier plan
    // qui garde le suivi GPS actif lorsque l'application passe en arriere-plan.
    const pont = (window as unknown as {
      izNative?: { setPresence?: (actif: boolean) => void }
    }).izNative
    if (!actif || typeof navigator === 'undefined' || !navigator.geolocation) {
      pont?.setPresence?.(false)
      return
    }
    pont?.setPresence?.(true)
    let veille: number | null = null
    let derniere: { latitude: number; longitude: number; accuracy: number | null } | null = null
    let dernierEnvoi = 0
    let envoiEnCours = false

    const envoyer = () => {
      if (!derniere || envoiEnCours) return
      envoiEnCours = true
      dernierEnvoi = Date.now()
      void izApi.sharePosition(derniere).catch(() => undefined).finally(() => {
        envoiEnCours = false
      })
    }

    veille = navigator.geolocation.watchPosition(
      (position) => {
        const point = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null,
        }
        const premier = derniere === null
        const deplacement = derniere ? metres(derniere, point) : 0
        derniere = point
        // Un envoi immédiat, puis au plus un toutes les 15 s (ou après 20 m).
        if (premier || Date.now() - dernierEnvoi >= ENVOI_MIN_MS || deplacement >= DEPLACEMENT_MIN_M) envoyer()
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 30_000 },
    )
    // Onglet en arrière-plan : les minuteurs ralentissent mais continuent de
    // battre, ce qui maintient le contrôleur « en ligne » pour les autres.
    const battement = window.setInterval(envoyer, BATTEMENT_MS)
    const surVisibilite = () => {
      if (document.visibilityState === 'visible') envoyer()
    }
    document.addEventListener('visibilitychange', surVisibilite)
    return () => {
      if (veille !== null) navigator.geolocation.clearWatch(veille)
      window.clearInterval(battement)
      document.removeEventListener('visibilitychange', surVisibilite)
      pont?.setPresence?.(false)
    }
  }, [actif])

  return null
}
