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
