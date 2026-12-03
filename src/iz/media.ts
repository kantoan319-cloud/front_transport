/**
 * ImageKit sert les photos envoyées par les agents et accepte des
 * transformations dans l'URL (`?tr=w-400,f-auto,q-78`). On les applique
 * uniquement aux URL ImageKit et jamais à une transformation déjà posée.
 */
const IMAGEKIT_HOST = /(^|\.)imagekit\.io$/i

export function mediaUrl(source: unknown, width: number, quality = 78): string {
  const src = typeof source === 'string' ? source : ''
  if (!src || !/^https?:\/\//i.test(src)) return src
  let url: URL
  try {
    url = new URL(src)
  } catch {
    return src
  }
  if (!IMAGEKIT_HOST.test(url.hostname) || url.searchParams.has('tr')) return src
  url.searchParams.set('tr', `w-${width},f-auto,q-${quality}`)
  return url.toString()
}
