// Les tracés enregistrés ne contiennent qu'un point par arrêt (environ tous
// les 500 m) : les segments sont des cordes qui coupent les virages. OSRM
// renvoie la géométrie qui suit réellement les rues entre ces points.
const OSRM = 'https://router.project-osrm.org/route/v1/driving'
const DELAI_MS = 10000

const cache = new Map<string, [number, number][]>()

export async function followRoads(points: [number, number][]): Promise<[number, number][]> {
  const propres = points.filter(
    ([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng),
  )
  if (propres.length < 2) return points
  const cle = propres.map(([lat, lng]) => `${lat.toFixed(5)},${lng.toFixed(5)}`).join(';')
  const memorise = cache.get(cle)
  if (memorise) return memorise
  const chemin = propres.map(([lat, lng]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(';')
  const reponse = await fetch(
    `${OSRM}/${chemin}?overview=full&geometries=geojson&steps=false`,
    { signal: AbortSignal.timeout(DELAI_MS) },
  )
  if (!reponse.ok) throw new Error(`Itinéraire indisponible (${reponse.status})`)
  const donnees = await reponse.json()
  const coordonnees: unknown = donnees?.routes?.[0]?.geometry?.coordinates
  if (!Array.isArray(coordonnees) || coordonnees.length < 2) {
    throw new Error('Itinéraire sans géométrie')
  }
  const trace = coordonnees
    .filter((point: unknown): point is [number, number] => Array.isArray(point) && point.length >= 2)
    .map(([lng, lat]: [number, number]) => [lat, lng] as [number, number])
  cache.set(cle, trace)
  return trace
}

// ---------- Recalage des tracés enregistrés ----------
// Un tracé de ligne est saisi point par point (souvent un point par arrêt) :
// les segments sont des cordes qui coupent les virages. On demande à OSRM la
// géométrie réelle entre ces points, puis on simplifie à quelques mètres pour
// ne pas alourdir la réponse de l'API.

const RAYON_TERRE = 6_371_000
const TOLERANCE_SIMPLIFICATION_M = 4
// Un retour routé beaucoup plus long que le tracé saisi traverse des rues en
// sens unique : on garde alors le tracé d'origine plutôt que de le déformer.
const DETOUR_RETOUR_MAX = 1.2

const rad = Math.PI / 180

function longueurMetres(points: [number, number][]): number {
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const [lat1, lng1] = points[index - 1]
    const [lat2, lng2] = points[index]
    const dLat = (lat2 - lat1) * rad
    const dLng = (lng2 - lng1) * rad * Math.cos(((lat1 + lat2) / 2) * rad)
    total += RAYON_TERRE * Math.hypot(dLat, dLng)
  }
  return total
}

// Re-router un tracé déjà recalé peut produire un détour (sens uniques mal
// interprétés sur des points très rapprochés) : on garde alors le tracé saisi.
const ECART_LONGUEUR_MIN = 0.85
const ECART_LONGUEUR_MAX = 1.2

export async function followRoadsSafely(points: [number, number][]): Promise<[number, number][]> {
  if (points.length < 2) return points
  const routed = await followRoads(points)
  const ratio = longueurMetres(routed) / Math.max(1, longueurMetres(points))
  return ratio >= ECART_LONGUEUR_MIN && ratio <= ECART_LONGUEUR_MAX ? routed : points
}

function estInverse(aller: [number, number][], retour: [number, number][]): boolean {
  if (aller.length !== retour.length || aller.length < 2) return false
  const dernier = aller.length - 1
  return aller.every(([lat, lng], index) => {
    const [latRetour, lngRetour] = retour[dernier - index]
    return Math.abs(lat - latRetour) < 1e-5 && Math.abs(lng - lngRetour) < 1e-5
  })
}

/** Distance perpendiculaire d'un point au segment [a, b], en mètres. */
function ecartSegment(point: [number, number], a: [number, number], b: [number, number]): number {
  const [lat, lng] = point
  const kx = Math.cos(lat * rad)
  const ax = (a[1] - lng) * rad * kx
  const ay = (a[0] - lat) * rad
  const bx = (b[1] - lng) * rad * kx
  const by = (b[0] - lat) * rad
  const dx = bx - ax
  const dy = by - ay
  const carre = dx * dx + dy * dy
  const t = carre > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / carre)) : 0
  return RAYON_TERRE * Math.hypot(ax + t * dx, ay + t * dy)
}

/** Douglas-Peucker : garde uniquement les points qui portent la forme de la rue. */
function simplifier(points: [number, number][], tolerance: number): [number, number][] {
  if (points.length < 3) return points
  let ecartMax = 0
  let indexMax = 0
  const premier = points[0]
  const dernier = points[points.length - 1]
  for (let index = 1; index < points.length - 1; index += 1) {
    const ecart = ecartSegment(points[index], premier, dernier)
    if (ecart > ecartMax) {
      ecartMax = ecart
      indexMax = index
    }
  }
  if (ecartMax <= tolerance) return [premier, dernier]
  const gauche = simplifier(points.slice(0, indexMax + 1), tolerance)
  const droite = simplifier(points.slice(indexMax), tolerance)
  return [...gauche.slice(0, -1), ...droite]
}

export interface TraceRoutiere {
  aller: [number, number][]
  retour: [number, number][]
}

/**
 * Recalage d'un tracé de ligne sur les rues : l'aller suit OSRM, le retour
 * reprend l'aller inversé quand il s'agit du même itinéraire (cas le plus
 * fréquent) pour éviter les détours imposés par les sens uniques d'OSM.
 */
export async function snapTraceToRoads(
  aller: [number, number][],
  retour: [number, number][],
): Promise<TraceRoutiere> {
  const allerRoutier = aller.length > 1 ? await followRoadsSafely(aller) : aller
  let retourRoutier = retour
  if (retour.length > 1) {
    if (estInverse(aller, retour)) {
      retourRoutier = [...allerRoutier].reverse()
    } else {
      const candidat = await followRoads(retour)
      const ratio = longueurMetres(candidat) / Math.max(1, longueurMetres(retour))
      if (ratio >= ECART_LONGUEUR_MIN && ratio <= DETOUR_RETOUR_MAX) retourRoutier = candidat
    }
  }
  return {
    aller: simplifier(allerRoutier, TOLERANCE_SIMPLIFICATION_M),
    retour: simplifier(retourRoutier, TOLERANCE_SIMPLIFICATION_M),
  }
}
