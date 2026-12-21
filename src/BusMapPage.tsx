import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, type BusArret, type BusCarteDetail, type BusLigneCarte } from './api'
import { izApi } from './iz/api'
import MapCanvas, { type MapLine, type MapPoint, type MapVehiclePosition } from './MapCanvas'
import './BusMapPage.css'

type Mode = 'lecture' | 'arret' | 'trace' | 'ajuster'
type Basemap = 'plan' | 'satellite'

interface Coordonnee {
  latitude: number
  longitude: number
}

interface Props {
  canEdit: boolean
}

function messageErreur(cause: unknown, defaut: string): string {
  return cause instanceof ApiError ? cause.message : defaut
}

const RAYON_TERRE = 6_371_000

function isNightAt(date: Date): boolean {
  const heure = date.getHours()
  return heure < 6 || heure >= 18
}

function distanceMetres(a: Coordonnee, b: Coordonnee): number {
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180 * Math.cos(((a.latitude + b.latitude) / 2) * Math.PI / 180)
  return RAYON_TERRE * Math.hypot(dLat, dLng)
}

function longueurTrace(points: Coordonnee[]): number {
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    total += distanceMetres(points[index - 1], points[index])
  }
  return total
}

function capDegres(a: Coordonnee, b: Coordonnee): number {
  const lat1 = (a.latitude * Math.PI) / 180
  const lat2 = (b.latitude * Math.PI) / 180
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  return (Math.atan2(y, x) * 180) / Math.PI
}

function positionSurTrace(points: Coordonnee[], distance: number): Coordonnee & { bearing: number } {
  let restant = Math.max(0, distance)
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]
    const b = points[index]
    const longueur = distanceMetres(a, b)
    if (restant <= longueur || index === points.length - 1) {
      const ratio = longueur > 0 ? Math.min(1, restant / longueur) : 0
      return {
        latitude: a.latitude + (b.latitude - a.latitude) * ratio,
        longitude: a.longitude + (b.longitude - a.longitude) * ratio,
        bearing: capDegres(a, b),
      }
    }
    restant -= longueur
  }
  const dernier = points[points.length - 1]
  return { latitude: dernier.latitude, longitude: dernier.longitude, bearing: 0 }
}

/** Coupe le trace a la distance parcourue : partie faite / partie restante. */
function decouperTrace(points: Coordonnee[], distance: number): { fait: Coordonnee[]; restant: Coordonnee[] } {
  const fait: Coordonnee[] = []
  const restant: Coordonnee[] = []
  let reste = Math.max(0, distance)
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]
    const b = points[index]
    const longueur = distanceMetres(a, b)
    if (reste >= longueur) {
      if (!fait.length) fait.push(a)
      fait.push(b)
      reste -= longueur
      continue
    }
    if (reste > 0) {
      const ratio = longueur > 0 ? reste / longueur : 0
      const point = {
        latitude: a.latitude + (b.latitude - a.latitude) * ratio,
        longitude: a.longitude + (b.longitude - a.longitude) * ratio,
      }
      fait.push(point)
      restant.push(point)
      reste = 0
    } else if (!restant.length) {
      restant.push(a)
    }
    restant.push(b)
  }
  return { fait, restant }
}

export default function BusMapPage({ canEdit }: Props) {
  const [lignes, setLignes] = useState<BusLigneCarte[]>([])
  const [couleursLignes, setCouleursLignes] = useState<Record<string, string>>({})
  const [ligne, setLigne] = useState('')
  const [detail, setDetail] = useState<BusCarteDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [mode, setMode] = useState<Mode>('lecture')
  const [draft, setDraft] = useState<Coordonnee[]>([])
  const [stopDraft, setStopDraft] = useState<(Coordonnee & { nom: string }) | null>(null)
  const [selected, setSelected] = useState('')
  const [nomArret, setNomArret] = useState('')
  const [center, setCenter] = useState<Coordonnee>({ latitude: -19.865, longitude: 47.033 })
  const [zoom, setZoom] = useState(13)
  const [basemap, setBasemap] = useState<Basemap>('plan')
  const [jours, setJours] = useState('30')
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d')
  const [night, setNight] = useState(() => isNightAt(new Date()))
  const [autoNight, setAutoNight] = useState(true)
  const [relief, setRelief] = useState(true)
  const [simulation, setSimulation] = useState(false)
  const [enMarche, setEnMarche] = useState(false)
  const [vitesse, setVitesse] = useState('30')
  const [vehicule, setVehicule] = useState<MapVehiclePosition | null>(null)
  const [parcouru, setParcouru] = useState(0)
  const [suivi, setSuivi] = useState(true)
  const [pleinEcran, setPleinEcran] = useState(false)
  const [focus, setFocus] = useState<{ latitude: number; longitude: number; zoom: number; pitch: number; bearing: number; key: number } | null>(null)
  const nightRef = useRef(night)
  const capRef = useRef(0)
  const parcouruRef = useRef(0)

  // Tracé enregistré ou, à défaut, liaisons estimées entre les arrêts de la
  // ligne (même repli que la page Carte).
  const traceEnregistree = useMemo<Coordonnee[]>(
    () => (detail?.trajet?.points ?? []).map((point) => ({
      latitude: Number(point.latitude),
      longitude: Number(point.longitude),
    })),
    [detail],
  )
  const traceEstimee = useMemo<Coordonnee[]>(
    () => [...(detail?.arrets ?? [])]
      .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))
      .map((arret) => ({ latitude: Number(arret.latitude), longitude: Number(arret.longitude) })),
    [detail],
  )
  const trace = traceEnregistree.length > 1 ? traceEnregistree : traceEstimee
  const traceEstimeeUtilisee = traceEnregistree.length < 2 && traceEstimee.length > 1
  const longueur = useMemo(() => longueurTrace(trace), [trace])
  const simTerminee = parcouru > 0 && parcouru >= longueur

  const chargeLignes = useCallback(async () => {
    try {
      // Les couleurs de lignes viennent de la carte publique (meme referentiel
      // que l'admin) : le bus simule reprend la teinte de sa ligne.
      const [response, publiques] = await Promise.all([
        api.busMapLines(),
        izApi.lines().catch(() => []),
      ])
      setLignes(response.lignes)
      const teintes: Record<string, string> = {}
      for (const item of publiques) {
        // Le selecteur de cette page utilise l'id de la ligne comme valeur.
        const cle = item.id == null ? '' : String(item.id)
        const couleur = typeof item.couleur === 'string' ? item.couleur : ''
        if (cle && /^#[0-9a-fA-F]{6}$/.test(couleur)) teintes[cle] = couleur
      }
      setCouleursLignes(teintes)
      setLigne((actuelle) => {
        if (actuelle) return actuelle
        const garnie = response.lignes.find((item) => item.arrets > 0 || item.points > 0)
        return garnie?.valeur ?? response.lignes[0]?.valeur ?? ''
      })
    } catch (cause) {
      setError(messageErreur(cause, 'Impossible de charger les lignes de bus.'))
    }
  }, [])

  const chargeDetail = useCallback(async (valeur: string) => {
    if (!valeur) return
    setLoading(true)
    setError('')
    try {
      const response = await api.busMapDetail(valeur)
      setDetail(response)
      const premier = response.arrets[0] ?? response.trajet?.points?.[0] ?? response.scans[0]
      if (premier) {
        setCenter({ latitude: Number(premier.latitude), longitude: Number(premier.longitude) })
      }
    } catch (cause) {
      setError(messageErreur(cause, 'Impossible de charger la ligne.'))
    } finally {
      setLoading(false)
    }
  }, [])

  // oxlint-disable-next-line react/set-state-in-effect -- chargement des lignes au montage
  useEffect(() => { void chargeLignes() }, [chargeLignes])
  useEffect(() => {
    if (!ligne) return
    // oxlint-disable-next-line react/set-state-in-effect -- reinitialise l'edition quand la ligne change
    setDraft([])
    setStopDraft(null)
    setMode('lecture')
    setSelected('')
    setMessage('')
    setSimulation(false)
    setEnMarche(false)
    setVehicule(null)
    setParcouru(0)
    parcouruRef.current = 0
    void chargeDetail(ligne)
  }, [ligne, chargeDetail])

  // Nuit automatique selon l'heure locale, sauf choix manuel de l'utilisateur.
  useEffect(() => { nightRef.current = night }, [night])
  useEffect(() => {
    if (!autoNight) return
    const minuteur = window.setInterval(() => setNight(isNightAt(new Date())), 60_000)
    return () => window.clearInterval(minuteur)
  }, [autoNight])

  // Le bus simule avance le long du tracé à la vitesse choisie (km/h réels) ;
  // il s'arrête au bout de la ligne et peut être repris, mis en pause ou rejoué.
  useEffect(() => {
    if (!simulation || !enMarche || trace.length < 2 || longueur <= 0) return
    let dernier = performance.now()
    const minuteur = window.setInterval(() => {
      const maintenant = performance.now()
      const delta = Math.min(0.5, (maintenant - dernier) / 1000)
      dernier = maintenant
      const distance = Math.min(longueur, parcouruRef.current + (Number(vitesse) / 3.6) * delta)
      parcouruRef.current = distance
      setParcouru(distance)
      const position = positionSurTrace(trace, distance)
      // Cap lisse : la camera tourne progressivement dans les virages.
      const ecart = ((position.bearing - capRef.current + 540) % 360) - 180
      capRef.current = (capRef.current + ecart * 0.3 + 360) % 360
      setVehicule({
        latitude: position.latitude,
        longitude: position.longitude,
        bearing: capRef.current,
        headlights: nightRef.current,
      })
      if (distance >= longueur) {
        setEnMarche(false)
        setMessage('Simulation terminée : la ligne est parcourue en entier.')
      }
    }, 80)
    return () => window.clearInterval(minuteur)
  }, [simulation, enMarche, trace, longueur, vitesse])

  /** Place le bus au départ du tracé, à l'arrêt (prêt à démarrer ou rejouer). */
  function placerDepart() {
    parcouruRef.current = 0
    setParcouru(0)
    const depart = positionSurTrace(trace, 0)
    capRef.current = depart.bearing
    setVehicule({ latitude: depart.latitude, longitude: depart.longitude, bearing: depart.bearing, headlights: nightRef.current })
    return depart
  }

  function demarrerSimulation() {
    if (trace.length < 2) {
      setError('Aucun tracé ni arrêt à simuler : dessinez le tracé ou ajoutez des arrêts.')
      return
    }
    setError('')
    setMode('lecture')
    setStopDraft(null)
    setViewMode('3d')
    setBasemap('plan')
    setRelief(true)
    setSimulation(true)
    setEnMarche(true)
    setSuivi(true)
    const depart = placerDepart()
    setFocus((current) => ({ latitude: depart.latitude, longitude: depart.longitude, zoom: 18, pitch: 62, bearing: depart.bearing, key: (current?.key ?? 0) + 1 }))
    basculerPleinEcran(true)
    setMessage(
      traceEstimeeUtilisee
        ? 'Vue navigation : la carte suit le bus sur un tracé estimé entre les arrêts.'
        : 'Vue navigation : la carte suit le bus, zoom maximal et bâtiments en 3D.',
    )
  }

  /** Lecture / pause / reprise / rejouer, sans quitter la simulation. */
  function basculerLecture() {
    if (!simulation) return
    if (enMarche) {
      setEnMarche(false)
      setMessage('Simulation en pause.')
      return
    }
    if (parcouruRef.current >= longueur) placerDepart()
    setEnMarche(true)
    setMessage('')
  }

  function reinitialiserSimulation() {
    if (!simulation) return
    setEnMarche(false)
    placerDepart()
    setMessage('Simulation réinitialisée.')
  }

  function recentrer() {
    if (!vehicule) return
    setSuivi(true)
    setFocus({ latitude: vehicule.latitude, longitude: vehicule.longitude, zoom: 18, pitch: 62, bearing: vehicule.bearing, key: Date.now() })
  }

  async function routerTrace() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const resultat = await api.busRouterTrajet(ligne)
      setMessage(`Tracé recalé sur les routes réelles (${resultat.points} points).`)
      await recharger()
    } catch (cause) {
      setError(messageErreur(cause, 'Recalage sur les routes impossible.'))
    } finally {
      setBusy(false)
    }
  }

  function arreterSimulation() {
    setSimulation(false)
    setEnMarche(false)
    setVehicule(null)
    setParcouru(0)
    parcouruRef.current = 0
    if (pleinEcran) basculerPleinEcran(false)
  }

  /** Bascule le plein ecran et force MapLibre a recalculer sa taille. */
  function basculerPleinEcran(valeur: boolean) {
    setPleinEcran(valeur)
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 120)
  }

  function handleMapClick(coordonnee: Coordonnee) {
    if (!canEdit || mode === 'ajuster') return
    if (mode === 'arret') {
      setStopDraft({ ...coordonnee, nom: '' })
      setMode('lecture')
      setMessage('')
    } else if (mode === 'trace') {
      setDraft((current) => [...current, coordonnee])
    }
  }

  /** Apercu pendant le glisser d'un point numerote ou d'un arret. */
  function handlePointDrag(key: string, coordonnee: Coordonnee) {
    if (!canEdit) return
    if (key.startsWith('draft:')) {
      const index = Number(key.slice('draft:'.length))
      setDraft((current) => current.map((point, rang) => (rang === index ? coordonnee : point)))
      return
    }
    if (mode === 'ajuster' && key.startsWith('arret:')) {
      const id = Number(key.slice('arret:'.length))
      setDetail((current) => (current
        ? { ...current, arrets: current.arrets.map((arret) => (arret.id === id ? { ...arret, ...coordonnee } : arret)) }
        : current))
    }
  }

  /** Fin du glisser d'un arret : la position est enregistree aussitot. */
  async function handlePointDragEnd(key: string, coordonnee: Coordonnee) {
    if (!canEdit || mode !== 'ajuster' || !key.startsWith('arret:')) return
    const id = Number(key.slice('arret:'.length))
    setBusy(true)
    setError('')
    try {
      await api.busUpdateArret(id, coordonnee)
      setMessage('Position de l’arrêt mise à jour.')
    } catch (cause) {
      setError(messageErreur(cause, 'Déplacement de l’arrêt impossible.'))
    } finally {
      setBusy(false)
      await chargeDetail(ligne)
    }
  }

  /** Ouvre le trace existant comme brouillon modifiable (points deplaces). */
  function modifierTrace() {
    if (trace.length < 2) {
      setError('Aucun tracé à modifier : dessinez-le d’abord.')
      return
    }
    setDraft(trace.map((point) => ({ ...point })))
    setStopDraft(null)
    setSelected('')
    setMode('trace')
    setError('')
    setMessage('Déplacez les points numérotés, retirez-en ou ajoutez-en, puis enregistrez le tracé.')
  }

  const indexPointSelectionne = selected.startsWith('draft:') ? Number(selected.slice('draft:'.length)) : -1

  function retirerPointSelectionne() {
    if (indexPointSelectionne < 0) return
    setDraft((current) => current.filter((_, index) => index !== indexPointSelectionne))
    setSelected('')
  }

  const arretSelectionne = detail?.arrets.find((arret) => `arret:${arret.id}` === selected) ?? null

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- recopie le nom de l'arret selectionne dans le champ
    setNomArret(arretSelectionne?.nom ?? '')
  }, [arretSelectionne?.id, arretSelectionne?.nom])

  async function renommerArret() {
    if (!arretSelectionne || !nomArret.trim() || nomArret.trim() === arretSelectionne.nom) return
    setBusy(true)
    setError('')
    try {
      await api.busUpdateArret(arretSelectionne.id, { nom: nomArret.trim() })
      setMessage('Nom de l’arrêt mis à jour.')
      await recharger()
    } catch (cause) {
      setError(messageErreur(cause, 'Renommage de l’arrêt impossible.'))
    } finally {
      setBusy(false)
    }
  }

  async function recharger() {
    await Promise.all([chargeDetail(ligne), chargeLignes()])
  }

  async function enregistrerArret() {
    if (!stopDraft) return
    if (!stopDraft.nom.trim()) {
      setError('Donnez un nom à l’arrêt avant de l’enregistrer.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await api.busAddArret(ligne, {
        nom: stopDraft.nom.trim(),
        latitude: stopDraft.latitude,
        longitude: stopDraft.longitude,
      })
      setStopDraft(null)
      setMessage('Arrêt ajouté à la ligne.')
      await recharger()
    } catch (cause) {
      setError(messageErreur(cause, 'Enregistrement de l’arrêt impossible.'))
    } finally {
      setBusy(false)
    }
  }

  async function supprimerArret(arret: BusArret) {
    if (!window.confirm(`Supprimer l’arrêt « ${arret.nom} » ?`)) return
    setBusy(true)
    setError('')
    try {
      await api.busDeleteArret(arret.id)
      setMessage('Arrêt supprimé.')
      await recharger()
    } catch (cause) {
      setError(messageErreur(cause, 'Suppression impossible.'))
    } finally {
      setBusy(false)
    }
  }

  async function enregistrerTrace() {
    if (draft.length < 2) {
      setError('Placez au moins deux points sur la carte pour former un tracé.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const resultat = await api.busSaveTrajet(ligne, draft, 'manuel')
      setMessage(
        resultat.routed
          ? `Tracé enregistré et recalé sur les rues réelles (${resultat.points} points).`
          : `Tracé enregistré (${resultat.points} points).`,
      )
      setDraft([])
      setMode('lecture')
      await recharger()
    } catch (cause) {
      setError(messageErreur(cause, 'Enregistrement du tracé impossible.'))
    } finally {
      setBusy(false)
    }
  }

  async function tracerDepuisScans() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const resultat = await api.busTraceFromScans(ligne, {
        jours: Number(jours) || undefined,
      })
      setMessage(
        `Tracé construit depuis les scans : ${resultat.scans} scans, ${resultat.points} points conservés.`,
      )
      await recharger()
    } catch (cause) {
      setError(messageErreur(cause, 'Aucun tracé n’a pu être construit depuis les scans.'))
    } finally {
      setBusy(false)
    }
  }

  async function effacerTrace() {
    if (!window.confirm(`Effacer le tracé de la ligne ${ligne} ?`)) return
    setBusy(true)
    setError('')
    try {
      await api.busDeleteTrajet(ligne)
      setMessage('Tracé effacé.')
      await recharger()
    } catch (cause) {
      setError(messageErreur(cause, 'Suppression du tracé impossible.'))
    } finally {
      setBusy(false)
    }
  }

  const points = useMemo<MapPoint[]>(() => {
    if (!detail) return []
    const arrets: MapPoint[] = detail.arrets.map((arret) => ({
      key: `arret:${arret.id}`,
      label: arret.nom,
      kind: 'arret',
      color: '#1f6feb',
      latitude: Number(arret.latitude),
      longitude: Number(arret.longitude),
    }))
    const scans: MapPoint[] = detail.scans.map((scan) => ({
      key: `scan:${scan.id}`,
      label: scan.immatriculation || 'Scan',
      kind: 'scan',
      color: '#8a97a6',
      latitude: Number(scan.latitude),
      longitude: Number(scan.longitude),
    }))
    const brouillon: MapPoint[] = draft.map((point, index) => ({
      key: `draft:${index}`,
      label: `${index + 1}`,
      kind: 'trace',
      color: '#d94f4f',
      latitude: point.latitude,
      longitude: point.longitude,
    }))
    return [...arrets, ...scans, ...brouillon]
  }, [detail, draft])

  const lines = useMemo<MapLine[]>(() => {
    const liste: MapLine[] = []
    if (simulation && trace.length > 1) {
      const { fait, restant } = decouperTrace(trace, parcouru)
      if (fait.length > 1) liste.push({ key: 'parcours-fait', color: '#94a3b8', points: fait })
      if (restant.length > 1) liste.push({ key: 'parcours-restant', color: '#1a73e8', points: restant })
    } else if (trace.length > 1) {
      liste.push({ key: 'trajet', color: '#e8a33d', points: trace })
    }
    if (draft.length > 1) {
      liste.push({ key: 'brouillon', color: '#d94f4f', points: draft })
    }
    return liste
  }, [trace, draft, simulation, parcouru])

  const ligneCourante = lignes.find((item) => item.valeur === ligne) ?? null
  const couleurLigne = couleursLignes[ligne] ?? '#2563eb'

  return (
    <div className={`busmap${pleinEcran ? ' is-fullscreen' : ''}`}>
      {pleinEcran && (
        <div className="busmap__hud" role="toolbar" aria-label="Contrôles plein écran">
          <span className="busmap__hud-title">Ligne {ligne || '—'}</span>
          <button type="button" className={simulation ? 'is-active' : ''} onClick={() => (simulation ? arreterSimulation() : demarrerSimulation())}>
            {simulation ? '■ Arrêter' : '▶ Simuler'}
          </button>
          {simulation && (
            <button type="button" className={enMarche ? 'is-active' : ''} onClick={basculerLecture}>
              {enMarche ? '⏸ Pause' : simTerminee ? '↻ Rejouer' : '▶ Reprendre'}
            </button>
          )}
          <button type="button" className={suivi && simulation ? 'is-active' : ''} onClick={() => (suivi ? setSuivi(false) : recentrer())}>⌖ Suivre</button>
          <button type="button" className={viewMode === '3d' ? 'is-active' : ''} onClick={() => setViewMode(viewMode === '3d' ? '2d' : '3d')}>3D</button>
          <button type="button" className={basemap === 'satellite' ? 'is-active' : ''} onClick={() => setBasemap(basemap === 'satellite' ? 'plan' : 'satellite')}>Satellite</button>
          <button type="button" className={relief ? 'is-active' : ''} onClick={() => setRelief((valeur) => !valeur)}>⛰ Relief</button>
          <button type="button" className={night ? 'is-active' : ''} onClick={() => { setAutoNight(false); setNight(!night) }}>{night ? '☾ Nuit' : '☀ Jour'}</button>
          <button type="button" onClick={() => basculerPleinEcran(false)}>✕ Quitter</button>
        </div>
      )}
      <header className="busmap__header">
        <div>
          <span className="busmap__eyebrow">RÉSEAU DE BUS · ANTSIRABE</span>
          <h1>Lignes &amp; arrêts</h1>
          <p>Arrêts, trajet et positions des scans pour chaque ligne de bus.</p>
        </div>
        <button
          type="button"
          className="button secondary"
          onClick={() => void recharger()}
          disabled={loading || busy || !ligne}
        >
          ↻ Actualiser
        </button>
      </header>

      <section className="busmap__toolbar" aria-label="Choix de la ligne">
        <label className="busmap__field">
          <span>Ligne</span>
          <select value={ligne} onChange={(event) => setLigne(event.target.value)}>
            {lignes.length === 0 && <option value="">Aucune ligne</option>}
            {lignes.map((item) => (
              <option key={item.valeur} value={item.valeur}>
                Ligne {item.valeur} · {item.bus} bus · {item.arrets} arrêt{item.arrets === 1 ? '' : 's'}
              </option>
            ))}
          </select>
        </label>

        <div className="busmap__stats">
          <span><b>{detail?.arrets.length ?? 0}</b> arrêts</span>
          <span><b>{detail?.trajet?.points.length ?? 0}</b> points de tracé</span>
          <span><b>{detail?.scans.length ?? 0}</b> scans géolocalisés</span>
          {detail?.trajet && (
            <span className="busmap__source">
              Tracé {detail.trajet.source === 'scan' ? 'issu des scans' : 'manuel'}
            </span>
          )}
          {ligneCourante && <span className="busmap__source">{ligneCourante.bus} bus sur la ligne</span>}
        </div>

        <div className="busmap__basemap" role="group" aria-label="Affichage de la carte">
          <button type="button" className={basemap === 'plan' ? 'is-active' : ''} onClick={() => setBasemap('plan')}>Plan</button>
          <button type="button" className={basemap === 'satellite' ? 'is-active' : ''} onClick={() => setBasemap('satellite')}>Satellite</button>
        </div>

        <div className="busmap__basemap" role="group" aria-label="Vue 2D ou 3D">
          <button type="button" className={viewMode === '2d' ? 'is-active' : ''} onClick={() => setViewMode('2d')}>2D</button>
          <button type="button" className={viewMode === '3d' ? 'is-active' : ''} onClick={() => setViewMode('3d')}>3D</button>
        </div>

        <div className="busmap__basemap" role="group" aria-label="Moment de la journée">
          <button type="button" className={!night ? 'is-active' : ''} onClick={() => { setAutoNight(false); setNight(false) }}>☀ Jour</button>
          <button type="button" className={night ? 'is-active' : ''} onClick={() => { setAutoNight(false); setNight(true) }}>☾ Nuit</button>
        </div>

        <div className="busmap__basemap" role="group" aria-label="Relief du terrain">
          <button type="button" className={relief ? 'is-active' : ''} onClick={() => setRelief((valeur) => !valeur)}>⛰ Relief</button>
        </div>
      </section>

      {error && <div className="alert error" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Fermer">×</button></div>}
      {message && <div className="busmap__message" role="status">{message}<button type="button" onClick={() => setMessage('')} aria-label="Fermer">×</button></div>}

      <section className="busmap__workspace">
        <div className={`busmap__map${mode !== 'lecture' ? ' is-editing' : ''}`}>
          <MapCanvas
            points={points}
            lines={lines}
            vehicle={vehicule}
            vehicleColor={couleurLigne}
            follow={suivi}
            terrain={relief}
            focus={focus}
            selectedKey={selected}
            center={center}
            zoom={zoom}
            basemap={basemap}
            viewMode={viewMode}
            night={night}
            onSelect={(key) => setSelected(key)}
            onMove={(nextCenter, nextZoom) => { setCenter(nextCenter); setZoom(nextZoom) }}
            onMapClick={canEdit ? handleMapClick : undefined}
            onPointDrag={canEdit && (mode === 'trace' || mode === 'ajuster') ? handlePointDrag : undefined}
            onPointDragEnd={canEdit && (mode === 'trace' || mode === 'ajuster') ? handlePointDragEnd : undefined}
          />
          {mode === 'arret' && <div className="busmap__hint">Cliquez sur la carte pour placer le nouvel arrêt.</div>}
          {mode === 'ajuster' && <div className="busmap__hint">Glissez un arrêt pour ajuster sa position ; elle est enregistrée dès que vous relâchez.</div>}
          {mode === 'trace' && <div className="busmap__hint">Glissez un point numéroté pour l’ajuster, cliquez la carte pour en ajouter un ({draft.length} point{draft.length === 1 ? '' : 's'}).</div>}
          {!pleinEcran && (
            <button type="button" className="busmap__fullscreen" onClick={() => basculerPleinEcran(true)}>
              ⤢ Plein écran
            </button>
          )}
          {loading && <div className="busmap__loading">Chargement de la ligne…</div>}
        </div>

        <aside className="busmap__side" aria-label="Arrêts et outils">
          <div className="busmap__simulation">
            <div className="busmap__simulation-heading">
              <h2>Simulation du bus</h2>
              <span className={`busmap__night-badge${night ? ' is-night' : ''}`}>{night ? '☾ Nuit' : '☀ Jour'}</span>
            </div>
            <div className="busmap__buttons">
              <button
                type="button"
                className={`button ${!simulation || (!enMarche && simTerminee) ? 'primary' : 'secondary'}`}
                onClick={() => (simulation ? basculerLecture() : demarrerSimulation())}
                disabled={!simulation && (trace.length < 2 || loading)}
              >
                {!simulation ? '▶ Simuler le bus' : enMarche ? '⏸ Pause' : simTerminee ? '↻ Rejouer' : '▶ Reprendre'}
              </button>
              <button type="button" className="button secondary" onClick={reinitialiserSimulation} disabled={!simulation}>
                ⟲ Réinitialiser
              </button>
              <label className="busmap__field small">
                <span>Vitesse</span>
                <select value={vitesse} onChange={(event) => setVitesse(event.target.value)}>
                  {['10', '20', '30', '45', '60', '90'].map((valeur) => (
                    <option key={valeur} value={valeur}>{valeur} km/h</option>
                  ))}
                </select>
              </label>
            </div>
            {simulation && (
              <div className="busmap__progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((parcouru / (longueur || 1)) * 100)}>
                <div style={{ width: `${Math.min(100, (parcouru / (longueur || 1)) * 100)}%` }} />
              </div>
            )}
            {simulation && (
              <div className="busmap__buttons">
                <label className="busmap__suivi">
                  <input type="checkbox" checked={suivi} onChange={(event) => setSuivi(event.target.checked)} />
                  <span>Suivre le bus</span>
                </label>
                <button type="button" className="button secondary danger" onClick={arreterSimulation}>
                  ■ Arrêter
                </button>
              </div>
            )}
            <p className="busmap__coords">
              {simulation
                ? `${enMarche ? 'Simulation en marche' : simTerminee ? 'Simulation terminée' : parcouru > 0 ? 'Simulation en pause' : 'Prêt à démarrer'} · ${Math.round(Math.min(1, parcouru / (longueur || 1)) * 100)} % · ${(parcouru / 1000).toFixed(2)} km / ${(longueur / 1000).toFixed(2)} km`
                : trace.length < 2
                  ? 'Aucun tracé à simuler pour cette ligne.'
                  : `Tracé de ${(longueur / 1000).toFixed(2)} km`}
            </p>
            <p className="busmap__simulation-note">
              {traceEstimeeUtilisee ? 'Tracé estimé entre les arrêts : aucun tracé GPS enregistré. ' : ''}
              La nuit, les feux de route du bus s’allument. La simulation passe en 3D automatiquement.
            </p>
          </div>

          {canEdit && (
            <div className="busmap__tools">
              <h2>Outils</h2>
              <div className="busmap__buttons">
                <button type="button" className={`button ${mode === 'arret' ? 'primary' : 'secondary'}`} onClick={() => { setMode(mode === 'arret' ? 'lecture' : 'arret'); setStopDraft(null) }}>
                  + Arrêt
                </button>
                <button type="button" className={`button ${mode === 'trace' ? 'primary' : 'secondary'}`} onClick={() => { setMode(mode === 'trace' ? 'lecture' : 'trace'); setStopDraft(null) }}>
                  ✎ Tracer
                </button>
                <button type="button" className="button secondary" onClick={() => void tracerDepuisScans()} disabled={busy || !ligne}>
                  ⚡ Depuis les scans
                </button>
                <button type="button" className="button secondary" onClick={modifierTrace} disabled={busy || trace.length < 2}>
                  ✎ Modifier le tracé
                </button>
                <button
                  type="button"
                  className={`button ${mode === 'ajuster' ? 'primary' : 'secondary'}`}
                  onClick={() => {
                    const suivant = mode === 'ajuster' ? 'lecture' : 'ajuster'
                    setMode(suivant)
                    setStopDraft(null)
                    if (suivant === 'ajuster') { setDraft([]); setSelected('') }
                  }}
                  disabled={!detail?.arrets.length}
                >
                  ✥ Ajuster les arrêts
                </button>
              </div>
              <label className="busmap__field small">
                <span>Scans des</span>
                <select value={jours} onChange={(event) => setJours(event.target.value)}>
                  <option value="7">7 derniers jours</option>
                  <option value="30">30 derniers jours</option>
                  <option value="90">90 derniers jours</option>
                  <option value="365">12 derniers mois</option>
                </select>
              </label>
              {detail?.trajet && (
                <button type="button" className="button secondary danger" onClick={() => void effacerTrace()} disabled={busy}>
                  Effacer le tracé
                </button>
              )}
              {detail?.trajet && detail.trajet.source !== 'route' && (
                <button type="button" className="button secondary" onClick={() => void routerTrace()} disabled={busy}>
                  ↻ Recaler sur les routes
                </button>
              )}
            </div>
          )}

          {stopDraft && (
            <div className="busmap__form">
              <h2>Nouvel arrêt</h2>
              <p className="busmap__coords">{stopDraft.latitude.toFixed(6)}, {stopDraft.longitude.toFixed(6)}</p>
              <label className="busmap__field">
                <span>Nom de l’arrêt</span>
                <input
                  value={stopDraft.nom}
                  autoFocus
                  onChange={(event) => setStopDraft((current) => current ? { ...current, nom: event.target.value } : current)}
                  onKeyDown={(event) => { if (event.key === 'Enter') void enregistrerArret() }}
                  placeholder="Ex : Gare routière, Hôpital…"
                />
              </label>
              <div className="busmap__buttons">
                <button type="button" className="button secondary" onClick={() => setStopDraft(null)}>Annuler</button>
                <button type="button" className="button primary" onClick={() => void enregistrerArret()} disabled={busy || !stopDraft.nom.trim()}>
                  Enregistrer
                </button>
              </div>
            </div>
          )}

          {mode === 'trace' && (
            <div className="busmap__form">
              <h2>Tracé manuel</h2>
              <p className="busmap__coords">{draft.length} point{draft.length === 1 ? '' : 's'} placé{draft.length === 1 ? '' : 's'} · glissez un point pour le déplacer</p>
              <div className="busmap__buttons">
                <button type="button" className="button secondary" onClick={() => setDraft((current) => current.slice(0, -1))} disabled={!draft.length}>Retirer le dernier</button>
                {indexPointSelectionne >= 0 && indexPointSelectionne < draft.length && (
                  <button type="button" className="button secondary danger" onClick={retirerPointSelectionne} disabled={busy}>
                    Retirer le point {indexPointSelectionne + 1}
                  </button>
                )}
                <button type="button" className="button secondary" onClick={() => { setDraft([]); setSelected(''); setMode('lecture') }}>Annuler</button>
                <button type="button" className="button primary" onClick={() => void enregistrerTrace()} disabled={busy || draft.length < 2}>Enregistrer le tracé</button>
              </div>
            </div>
          )}

          <div className="busmap__stops">
            <div className="busmap__stops-heading">
              <h2>Arrêts de la ligne {ligne || '—'}</h2>
              <span>{detail?.arrets.length ?? 0}</span>
            </div>
            {detail?.arrets.length ? (
              <ol className="busmap__stop-list">
                {detail.arrets.map((arret, index) => (
                  <li key={arret.id} className={`busmap__stop${selected === `arret:${arret.id}` ? ' is-selected' : ''}`}>
                    <button type="button" className="busmap__stop-main" onClick={() => { setSelected(`arret:${arret.id}`); setCenter({ latitude: Number(arret.latitude), longitude: Number(arret.longitude) }) }}>
                      <span className="busmap__stop-index">{index + 1}</span>
                      <span className="busmap__stop-name">{arret.nom}</span>
                    </button>
                    {canEdit && (
                      <button type="button" className="busmap__stop-delete" onClick={() => void supprimerArret(arret)} disabled={busy} aria-label={`Supprimer ${arret.nom}`}>×</button>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="busmap__empty">Aucun arrêt enregistré pour cette ligne.</p>
            )}
          </div>

          {arretSelectionne && (
            <div className="busmap__detail">
              <h2>{arretSelectionne.nom}</h2>
              <dl>
                <div><dt>Position</dt><dd>{Number(arretSelectionne.latitude).toFixed(6)}, {Number(arretSelectionne.longitude).toFixed(6)}</dd></div>
                <div><dt>Ordre</dt><dd>{arretSelectionne.ordre}</dd></div>
              </dl>
              {canEdit && (
                <>
                  <label className="busmap__field">
                    <span>Renommer l’arrêt</span>
                    <input
                      value={nomArret}
                      onChange={(event) => setNomArret(event.target.value)}
                      onKeyDown={(event) => { if (event.key === 'Enter') void renommerArret() }}
                    />
                  </label>
                  <div className="busmap__buttons">
                    <button
                      type="button"
                      className="button primary"
                      onClick={() => void renommerArret()}
                      disabled={busy || !nomArret.trim() || nomArret.trim() === arretSelectionne.nom}
                    >
                      Enregistrer le nom
                    </button>
                  </div>
                  <p className="busmap__simulation-note">Pour déplacer cet arrêt, activez « ✥ Ajuster les arrêts » puis glissez son point sur la carte.</p>
                </>
              )}
            </div>
          )}
        </aside>
      </section>

      <footer className="busmap__legend">
        <span><i style={{ background: '#e8a33d' }} /> Tracé de la ligne</span>
        <span><i style={{ background: '#1f6feb' }} /> Arrêt</span>
        <span><i style={{ background: '#8a97a6' }} /> Scan géolocalisé</span>
        <span><i style={{ background: '#d94f4f' }} /> Tracé en cours</span>
        <span>Relief © Mapzen / AWS Terrain Tiles · © OpenStreetMap</span>
      </footer>
    </div>
  )
}
