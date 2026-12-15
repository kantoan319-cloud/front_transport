/** Profil de l'application Android : agents (contrôleurs) ou citoyens. */
export type AppProfile = 'agent' | 'citoyen'

/** L'APK agent charge le site avec `?app=agent`, l'APK citoyen avec `?app=citoyen`. */
export function appProfile(): AppProfile | null {
  if (typeof window === 'undefined') return null
  const value = new URLSearchParams(window.location.search).get('app')
  return value === 'agent' || value === 'citoyen' ? value : null
}

const LOGIN_KEY = 'izotra-saved-login'
// Ancienne clé, gardée pour les téléphones qui ont déjà une session enregistrée.
const OLD_LOGIN_KEY = 'izotra-agent-login'

function lireLogin(key: string): { email: string; motDePasse: string } | null {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const data = JSON.parse(raw) as { email?: unknown; motDePasse?: unknown }
    return typeof data.email === 'string' && typeof data.motDePasse === 'string' && data.email && data.motDePasse
      ? { email: data.email, motDePasse: data.motDePasse }
      : null
  } catch {
    return null
  }
}

/**
 * Identifiants gardés quand l'utilisateur coche « Se souvenir de moi »
 * après une connexion réussie. Effacés si le serveur les refuse ou à la
 * déconnexion.
 */
export function savedLogin(): { email: string; motDePasse: string } | null {
  if (typeof window === 'undefined') return null
  return lireLogin(LOGIN_KEY) ?? lireLogin(OLD_LOGIN_KEY)
}

export function rememberLogin(email: string, motDePasse: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LOGIN_KEY, JSON.stringify({ email, motDePasse }))
    window.localStorage.removeItem(OLD_LOGIN_KEY)
  } catch {
    /* stockage plein ou refusé : la connexion reste possible à la main */
  }
}

export function forgetLogin(): void {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(LOGIN_KEY)
  window.localStorage.removeItem(OLD_LOGIN_KEY)
}

/** Mode natif : ancienne APK (`?app=1`) ou nouvelles applications. */
export function isAppMode(): boolean {
  if (typeof window === 'undefined') return false
  const value = new URLSearchParams(window.location.search).get('app')
  return value === '1' || appProfile() !== null
}
