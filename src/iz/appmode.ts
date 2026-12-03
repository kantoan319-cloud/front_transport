/** L'APK Android charge l'application avec `?app=1` pour un rendu de type natif. */
export function isAppMode(): boolean {
  if (typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).get('app') === '1'
}
