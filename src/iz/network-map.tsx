import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Box, Compass, History, Layers, LocateFixed, Map as MapIcon, MoonStar,
  Play, Satellite, Siren, Target, Users,
} from 'lucide-react'
import LazyMap from './LazyMap'
import type { MapLine, MapPoint } from '../MapCanvas'
import { useApp, useAsync } from './components'
import { translateValue } from './i18n'
import { izApi, type IZControllerPosition, type IZRecord } from './api'
import { AgentProfileDialog } from './profiles'
import { followRoadsSafely } from './road-route'
import { configuration3D } from './vue3d-config'

const Vue3DScenario = lazy(() => import('./vue3d-etude-ligne'))

export type TracePoint = { latitude: number; longitude: number }
export type TraceData = { aller: TracePoint[]; retour: TracePoint[] }

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function readPoints(value: unknown): TracePoint[] {
  if (!Array.isArray(value)) return []
  const points: TracePoint[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const latitude = toNumber(row.latitude)
    const longitude = toNumber(row.longitude)
    if (latitude !== null && longitude !== null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
      points.push({ latitude, longitude })
    }
  }
  return points
}

// oxlint-disable-next-line react/only-export-components -- lecture du trace GPS partagee
export function readTrace(value: unknown): TraceData {
  let source = value
  if (typeof source === 'string') {
    try { source = JSON.parse(source) } catch { source = {} }
  }
  const record = source && typeof source === 'object' ? source as Record<string, unknown> : {}
  return { aller: readPoints(record.aller), retour: readPoints(record.retour) }
}

// Repli honnete quand aucune trace GPS n'est enregistree : on suit l'ordre des
// arrets geolocalises de la ligne (les liaisons entre arrets sont estimees).
// oxlint-disable-next-line react/only-export-components -- trace estimee partagee
export function stopTrace(list: IZRecord[], lineId: string, direction: keyof TraceData): TracePoint[] {
  const points = list
    .filter((stop) => String(stop.lineId) === lineId)
    .sort((a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0) || Number(a.id) - Number(b.id))
    .map((stop) => ({ latitude: toNumber(stop.latitude), longitude: toNumber(stop.longitude) }))
    .filter((point): point is TracePoint => point.latitude !== null && point.longitude !== null)
  return direction === 'retour' ? points.reverse() : points
}

function findStop(stops: IZRecord[], query: string): IZRecord | null {
  const value = query.trim().toLocaleLowerCase()
  if (!value) return null
  return stops.find((stop) => String(stop.nom ?? '').toLocaleLowerCase() === value)
    ?? stops.find((stop) => String(stop.nom ?? '').toLocaleLowerCase().includes(value))
    ?? null
}

function distanceMeters(a: TracePoint, b: TracePoint): number {
  const radians = Math.PI / 180
  const latitude = (b.latitude - a.latitude) * radians
  const longitude = (b.longitude - a.longitude) * radians
  const h = Math.sin(latitude / 2) ** 2
    + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(longitude / 2) ** 2
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)))
}

function nearestIndex(points: TracePoint[], target: TracePoint): number {
  let best = 0
  let distance = Number.POSITIVE_INFINITY
  points.forEach((point, index) => {
    const current = distanceMeters(point, target)
    if (current < distance) { distance = current; best = index }
  })
  return best
}

// Un contrôleur dont la dernière position date de plus de 5 min est hors ligne.
const ONLINE_MS = 5 * 60_000
const POSITIONS_REFRESH_MS = 15_000

type Layer = 'lignes' | 'arrets' | 'vehicules' | 'incidents' | 'controleurs'
type MapFocus = TracePoint & { zoom: number; pitch: number; bearing: number; key: number }

export function NetworkMap() {
  const { t, lang, notify, navigate, user } = useApp()
  const staff = user?.role === 'admin' || user?.role === 'superadmin' || user?.role === 'controleur'
  const [center, setCenter] = useState({ latitude: -19.865, longitude: 47.033 })
  const [zoom, setZoom] = useState(13)
  const [basemap, setBasemap] = useState<'plan' | 'satellite'>('plan')
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('3d')
  const [night, setNight] = useState(false)
  const [focus, setFocus] = useState<MapFocus | null>(null)
  const [simulationLineId, setSimulationLineId] = useState('')
  const [query, setQuery] = useState('')
  const [departure, setDeparture] = useState('')
  const [arrival, setArrival] = useState('')
  const [route, setRoute] = useState<TracePoint[]>([])
  const [routeStatus, setRouteStatus] = useState('')
  const [layers, setLayers] = useState<Record<Layer, boolean>>({
    lignes: true, arrets: true, vehicules: false, incidents: false, controleurs: true,
  })
  const [agents, setAgents] = useState<IZControllerPosition[]>([])
  const [agentsAt, setAgentsAt] = useState(() => Date.now())
  const [agentOpen, setAgentOpen] = useState<number | null>(null)
  const [geoStatus, setGeoStatus] = useState('')
  const [maPosition, setMaPosition] = useState<TracePoint | null>(null)
  const geoWatchRef = useRef<number | null>(null)
  const geoCentredRef = useRef(false)
  const [vue3dOpen, setVue3dOpen] = useState(false)
  const [vue3dSim, setVue3dSim] = useState(false)
  const [vue3dLineId, setVue3dLineId] = useState('')
  const [routes3D, setRoutes3D] = useState<{ cle: string; aller: [number, number][]; retour: [number, number][] } | null>(null)
  const [preparation3D, setPreparation3D] = useState(false)

  const { data: lines, loading: linesLoading, error: linesError } = useAsync(() => izApi.lines(), [])
  // Tri naturel : « Ligne 2 » avant « Ligne 10 ».
  const sortedLines = useMemo(
    () => [...(lines ?? [])].sort((a, b) => String(a.nom ?? a.code ?? '')
      .localeCompare(String(b.nom ?? b.code ?? ''), 'fr', { numeric: true, sensitivity: 'base' })),
    [lines],
  )
  const { data: vehicles } = useAsync(() => izApi.map(), [])
  const { data: incidents, loading: incidentsLoading, error: incidentsError } = useAsync(() => izApi.incidents(), [])
  const { data: rawStops } = useAsync(async () => {
    const list = await Promise.all((lines ?? []).map(async (line) => {
      const stops = await izApi.stops(line.id)
      const couleur = /^#[0-9a-f]{3,8}$/i.test(String(line.couleur ?? '')) ? line.couleur : '#2563eb'
      return stops.map((stop) => ({ ...stop, lineId: line.id, cooperativeCode: line.cooperativeCode, couleur }))
    }))
    return list.flat()
  }, [lines])

  const stops = useMemo<IZRecord[]>(() => rawStops ?? [], [rawStops])
  const stopOptions = useMemo(
    () => [...new Set(stops.map((stop) => String(stop.nom ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [stops],
  )
  const simulationLine = (lines ?? []).find((line) => String(line.id) === simulationLineId)
  const vue3dLine = (lines ?? []).find((line) => String(line.id) === vue3dLineId) ?? null
  const arrets3D = useMemo(() => stops
    .filter((stop) => String(stop.lineId ?? stop.line_id) === vue3dLineId)
    .map((stop, index) => ({
      ordre: Number(stop.ordre) || index + 1,
      nom: String(stop.nom ?? ''),
      position: [toNumber(stop.latitude), toNumber(stop.longitude)] as const,
      retour: false,
    }))
    .filter((arret) => arret.position[0] !== null && arret.position[1] !== null)
    .sort((a, b) => a.ordre - b.ordre)
    .map((arret) => ({ ordre: arret.ordre, nom: arret.nom, position: [arret.position[0] as number, arret.position[1] as number] as [number, number], retour: false })),
  [stops, vue3dLineId])
  const canOpen3D = useMemo(() => {
    if (!simulationLine) return false
    const trace = readTrace(simulationLine.trace)
    return trace.aller.length > 1 || stopTrace(stops, String(simulationLine.id), 'aller').length > 1
  }, [simulationLine, stops])

  useEffect(() => () => {
    if (geoWatchRef.current !== null) navigator.geolocation.clearWatch(geoWatchRef.current)
  }, [])

  useEffect(() => {
    if (!staff) {
      // oxlint-disable-next-line react/set-state-in-effect -- vide la liste quand l'agent quitte le staff
      setAgents([])
      return
    }
    let annule = false
    const charger = async () => {
      try {
        const liste = await izApi.controllerPositions()
        if (!annule) {
          setAgents(liste)
          setAgentsAt(Date.now())
        }
      } catch {
        // La carte reste utilisable si les positions sont indisponibles.
      }
    }
    void charger()
    const timer = window.setInterval(() => { void charger() }, POSITIONS_REFRESH_MS)
    return () => {
      annule = true
      window.clearInterval(timer)
    }
  }, [staff])

  const agentName = useCallback(
    (agent: IZControllerPosition) =>
      [agent.prenom, agent.nom].filter(Boolean).join(' ') || agent.email || t('profile.roleController'),
    [t],
  )

  const onlineAgents = useMemo(() => {
    if (!staff) return []
    const maintenant = agentsAt
    return agents.filter((agent) => {
      // Un contrôleur se voit déjà via « Ma position ».
      if (String(agent.id) === String(user?.id)) return false
      if (agent.updatedAt) {
        const vu = Date.parse(agent.updatedAt)
        if (Number.isFinite(vu) && maintenant - vu > ONLINE_MS) return false
      }
      return toNumber(agent.latitude) !== null && toNumber(agent.longitude) !== null
    })
  }, [agents, agentsAt, staff, user?.id])

  // Recherche par nom : l'administration (et les contrôleurs) retrouvent un
  // agent connecté depuis le champ de recherche de la carte.
  const valeurRecherche = query.trim().toLocaleLowerCase()
  const rechercheAgents = staff && valeurRecherche
    ? onlineAgents.filter((agent) =>
      [agent.prenom, agent.nom, agent.email]
        .filter(Boolean).join(' ').toLocaleLowerCase().includes(valeurRecherche))
    : []

  function focusMap(point: TracePoint, nextZoom: number, bearing = 0) {
    setCenter({ latitude: point.latitude, longitude: point.longitude })
    setZoom(nextZoom)
    setFocus((current) => ({
      latitude: point.latitude, longitude: point.longitude, zoom: nextZoom,
      pitch: viewMode === '3d' ? 55 : 0, bearing, key: (current?.key ?? 0) + 1,
    }))
  }

  const mapLines = useMemo<MapLine[]>(() => {
    const result: MapLine[] = []
    if (layers.lignes) {
      for (const line of lines ?? []) {
        const trace = readTrace(line.trace)
        const color = String(line.couleur ?? '#2563eb')
        for (const [sens, points] of [['aller', trace.aller], ['retour', trace.retour]] as const) {
          if (points.length > 1) {
            result.push({ key: `ligne-${line.id}-${sens}`, color, points })
          }
        }
      }
    }
    if (route.length > 1) {
      result.push({ key: 'itineraire', color: '#dc2626', points: route })
    }
    return result
  }, [layers.lignes, lines, route])

  const points = useMemo<MapPoint[]>(() => {
    const result: MapPoint[] = []
    if (layers.arrets) {
      for (const stop of stops) {
        const latitude = toNumber(stop.latitude)
        const longitude = toNumber(stop.longitude)
        if (latitude === null || longitude === null) continue
        result.push({
          key: `arret-${stop.id}`, label: String(stop.nom ?? t('nmap.stopFallback')), kind: 'arret',
          color: String(stop.couleur ?? '#2563eb'), latitude, longitude,
        })
      }
    }
    if (layers.vehicules) {
      for (const vehicle of vehicles ?? []) {
        const latitude = toNumber(vehicle.latitude)
        const longitude = toNumber(vehicle.longitude)
        if (latitude === null || longitude === null) continue
        result.push({
          key: `vehicle-${vehicle.id}`,
          label: `${String(vehicle.immatriculation ?? t('nmap.vehicleFallback'))}${vehicle.statut ? ` · ${translateValue(lang, vehicle.statut)}` : ''}`,
          kind: 'vehicle', color: '#64748b', latitude, longitude,
        })
      }
    }
    if (layers.incidents) {
      for (const incident of incidents ?? []) {
        const latitude = toNumber(incident.latitude)
        const longitude = toNumber(incident.longitude)
        if (latitude === null || longitude === null) continue
        result.push({
          key: `incident-${incident.id}`, label: String(incident.type ?? t('map.incidentLabel')), kind: 'signal',
          color: '#f59e0b', latitude, longitude,
        })
      }
    }
    if (maPosition) {
      result.push({
        key: 'ma-position', label: t('map.myPosition'), kind: 'position',
        color: '#0ea5e9', latitude: maPosition.latitude, longitude: maPosition.longitude,
      })
    }
    if (staff && layers.controleurs) {
      for (const agent of onlineAgents) {
        const latitude = toNumber(agent.latitude)
        const longitude = toNumber(agent.longitude)
        if (latitude === null || longitude === null) continue
        result.push({
          key: `ctrl-${agent.id}`, label: agentName(agent), kind: 'controller',
          color: '#059669', latitude, longitude,
          photo: agent.photoDisponible ? izApi.agentPhotoUrl(agent.id) : null,
        })
      }
    }
    if (query.trim()) {
      const match = findStop(stops, query)
      if (match) {
        const latitude = toNumber(match.latitude)
        const longitude = toNumber(match.longitude)
        if (latitude !== null && longitude !== null) {
          result.push({ key: 'recherche', label: String(match.nom), kind: 'arret', color: '#dc2626', latitude, longitude })
        }
      }
    }
    return result
  }, [layers.arrets, layers.vehicules, layers.incidents, layers.controleurs, staff, onlineAgents, agentName, stops, vehicles, incidents, maPosition, query, lang, t])

  const filteredStops = useMemo(() => {
    const value = query.trim().toLocaleLowerCase()
    if (!value) return stops.slice(0, 30)
    return stops.filter((stop) => String(stop.nom ?? '').toLocaleLowerCase().includes(value)).slice(0, 30)
  }, [stops, query])

  function calculerItineraire() {
    setRoute([])
    const unavailable = (message: string) => {
      setRouteStatus(message)
      notify(message, 'error')
    }
    const depart = findStop(stops, departure)
    const arrivee = findStop(stops, arrival)
    if (!depart || !arrivee) {
      unavailable(t('nmap.chooseStops'))
      return
    }
    const a = readPoints([depart])[0]
    const b = readPoints([arrivee])[0]
    if (!a || !b) {
      unavailable(t('nmap.coordsMissing'))
      return
    }
    for (const line of lines ?? []) {
      const lineStops = stops.filter((stop) => String(stop.lineId ?? stop.line_id) === String(line.id))
      const contient = (point: TracePoint) => lineStops.some((stop) => {
        const latitude = toNumber(stop.latitude)
        const longitude = toNumber(stop.longitude)
        return latitude !== null && longitude !== null
          && Math.abs(latitude - point.latitude) < 0.0001 && Math.abs(longitude - point.longitude) < 0.0001
      })
      if (!contient(a) || !contient(b)) continue
      const trace = readTrace(line.trace)
      for (const [sens, path] of [['aller', trace.aller], ['retour', trace.retour]] as const) {
        if (path.length < 2) continue
        const debut = nearestIndex(path, a)
        const fin = nearestIndex(path, b)
        // Respecter le sens enregistre, sans inverser ni inventer de segments.
        if (debut >= fin) continue
        setRoute(path.slice(debut, fin + 1))
        focusMap(path[debut], 15)
        setRouteStatus(t('nmap.routeFound', {
          line: String(line.nom ?? line.code ?? t('nmap.lineFallback')),
          direction: sens === 'aller' ? t('nmap.outbound') : t('nmap.return'),
        }))
        notify(t('nmap.routeNotify', { from: String(depart.nom), to: String(arrivee.nom) }), 'success')
        return
      }
    }
    unavailable(t('nmap.noRoute'))
  }

  function geolocaliser() {
    if (!navigator.geolocation) {
      setGeoStatus('map.geoUnavailable')
      return
    }
    if (maPosition) {
      focusMap(maPosition, 16)
      return
    }
    setGeoStatus('map.geoSearching')
    // Suivi continu : le marqueur « Ma position » se met à jour en marchant,
    // la carte n'est recentrée qu'à la première mesure.
    geoWatchRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const point = { latitude: position.coords.latitude, longitude: position.coords.longitude }
        setMaPosition(point)
        setGeoStatus('map.geoFound')
        if (!geoCentredRef.current) {
          geoCentredRef.current = true
          focusMap(point, 16)
        }
      },
      () => {
        setGeoStatus('map.geoDenied')
        if (geoWatchRef.current !== null) {
          navigator.geolocation.clearWatch(geoWatchRef.current)
          geoWatchRef.current = null
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000 },
    )
  }

  async function ouvrirVue3D(sim: boolean) {
    if (!simulationLine) return
    const trace = readTrace(simulationLine.trace)
    const allerBrut = trace.aller.length > 1 ? trace.aller : stopTrace(stops, String(simulationLine.id), 'aller')
    if (allerBrut.length < 2) return
    const retourBrut = trace.retour.length > 1 ? trace.retour : [...allerBrut].reverse()
    const aller: [number, number][] = allerBrut.map((point) => [point.latitude, point.longitude])
    const retour: [number, number][] = retourBrut.map((point) => [point.latitude, point.longitude])
    const cle = `${simulationLine.id}|${aller.length}|${aller[0].join(',')}|${aller[aller.length - 1].join(',')}`
    setVue3dLineId(String(simulationLine.id))
    setVue3dSim(sim)
    if (!routes3D || routes3D.cle !== cle) {
      setPreparation3D(true)
      const [allerRoutier, retourRoutier] = await Promise.all([
        followRoadsSafely(aller).catch(() => aller),
        followRoadsSafely(retour).catch(() => retour),
      ])
      setRoutes3D({ cle, aller: allerRoutier, retour: retourRoutier })
      setPreparation3D(false)
    }
    setVue3dOpen(true)
  }

  return (
    <>
      <div className="iz-page-head">
        <div>
          <h1>{t('nmap.title')}</h1>
          <p>{t('nmap.subtitle')}</p>
        </div>
        <div className="iz-flex iz-wrap">
          <button className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => setBasemap(basemap === 'plan' ? 'satellite' : 'plan')}>
            {basemap === 'plan' ? <><Satellite size={15} /> {t('map.satellite')}</> : <><MapIcon size={15} /> {t('map.plan')}</>}
          </button>
          <button className="iz-btn iz-btn-outline iz-btn-sm" aria-label={t('map.view3d')} aria-pressed={viewMode === '3d'} onClick={() => {
            const nextMode = viewMode === '2d' ? '3d' : '2d'
            setViewMode(nextMode)
            setFocus((current) => ({ ...center, zoom, pitch: nextMode === '3d' ? 55 : 0,
              bearing: 0, key: (current?.key ?? 0) + 1 }))
          }}>
            <Box size={15} /> {viewMode.toUpperCase()}
          </button>
          <button className="iz-btn iz-btn-outline iz-btn-sm" aria-label={t('map.nightAria')} aria-pressed={night} onClick={() => setNight(!night)}>
            <MoonStar size={15} /> {night ? t('map.nightOn') : t('map.nightOff')}
          </button>
        </div>
      </div>

      <div className="iz-map-layout">
        <div className="iz-map-box">
          <LazyMap
            points={points}
            lines={mapLines}
            vehicle={null}
            follow={false}
            terrain
            focus={focus}
            selectedKey=""
            center={center}
            zoom={zoom}
            basemap={basemap}
            viewMode={viewMode}
            night={night}
            onSelect={(key) => {
              if (key.startsWith('ctrl-')) {
                const id = Number(key.slice(5))
                if (Number.isFinite(id)) setAgentOpen(id)
                return
              }
              const vehicle = (vehicles ?? []).find((item) => `vehicle-${item.id}` === key)
              if (vehicle?.immatriculation) navigate(`/bus?plaque=${encodeURIComponent(String(vehicle.immatriculation))}`)
            }}
            onMove={(nextCenter, nextZoom) => { setCenter(nextCenter); setZoom(nextZoom) }}
            zoomLabels={{ group: t('map.zoomGroup'), zoomIn: t('map.zoomIn'), zoomOut: t('map.zoomOut') }}
            mapLabel={t('map.canvasAria')}
          />
        </div>

        <aside className="iz-card iz-citizen-map-panel">
          <h3 className="iz-map-section-title" style={{ marginTop: 0 }}>{t('nmap.simTitle')}</h3>
          <div className="iz-form-grid">
            <label className="iz-field full">
              <span className="iz-label">{t('nmap.simLineLabel')}</span>
              <select className="iz-input" value={simulationLineId} disabled={linesLoading || !lines?.length} onChange={(event) => setSimulationLineId(event.target.value)}>
                <option value="">{t('nmap.chooseLine')}</option>
                {sortedLines.map((line) => (
                  <option key={line.id} value={String(line.id)}>{String(line.nom ?? line.code ?? t('nmap.lineFallback'))}</option>
                ))}
              </select>
            </label>
          </div>
          {!simulationLine && (
            <p className="iz-small iz-muted" role="status">
              {linesLoading ? t('nmap.loadingLines') : linesError ? t('nmap.linesUnavailable', { error: linesError })
                : !lines?.length ? t('nmap.noLines') : t('nmap.chooseLineDirection')}
            </p>
          )}
          <div className="iz-flex iz-wrap" style={{ marginTop: 12 }}>
            <button className="iz-btn iz-btn-outline iz-btn-sm" disabled={!canOpen3D || preparation3D} onClick={() => void ouvrirVue3D(false)}>
              <Box size={15} aria-hidden="true" /> {t('map.view3d')}
            </button>
            <button className="iz-btn iz-btn-primary iz-btn-sm" disabled={!canOpen3D || preparation3D} onClick={() => void ouvrirVue3D(true)}>
              <Play size={15} aria-hidden="true" /> {t('nmap.simulate3d')}
            </button>
          </div>
          {basemap === 'satellite' && <p className="iz-small iz-muted">{t('nmap.satelliteNote')}</p>}

          <datalist id="iz-arrets">
            {stopOptions.map((name) => <option key={name} value={name} />)}
          </datalist>

          <div className="iz-map-search">
            <input
              className="iz-input"
              list="iz-arrets"
              placeholder={t('nmap.searchStop')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          {query.trim() && (
            <>
              {rechercheAgents.length > 0 && (
                <div className="iz-map-list iz-map-search-list">
                  {rechercheAgents.map((agent) => (
                    <button key={`search-ctrl-${agent.id}`} onClick={() => {
                      const latitude = toNumber(agent.latitude)
                      const longitude = toNumber(agent.longitude)
                      if (latitude !== null && longitude !== null) {
                        focusMap({ latitude, longitude }, 16)
                      }
                      setAgentOpen(Number(agent.id))
                    }}>
                      <strong>{agentName(agent)}</strong>
                      <span className="iz-small iz-muted" style={{ display: 'block' }}>
                        {t('nmap.onlineBadge')}{agent.email ? ` · ${agent.email}` : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div className="iz-map-list iz-map-search-list">
                {filteredStops.length ? filteredStops.map((stop) => (
                  <button key={stop.id} onClick={() => {
                    setQuery(String(stop.nom ?? ''))
                    const latitude = toNumber(stop.latitude)
                    const longitude = toNumber(stop.longitude)
                    if (latitude !== null && longitude !== null) {
                      focusMap({ latitude, longitude }, 16)
                    }
                  }}>
                    <strong>{String(stop.nom ?? '')}</strong>
                    <span className="iz-small iz-muted" style={{ display: 'block' }}>{String(stop.cooperativeCode ?? '')}</span>
                  </button>
                )) : <p className="iz-muted iz-small">{t('nmap.noStopFound')}</p>}
              </div>
            </>
          )}

          <h3 className="iz-map-section-title"><Compass size={14} className="iz-inline-icon" />{t('nmap.itineraryTitle')}</h3>
          <div className="iz-form-grid">
            <label className="iz-field">
              <span className="iz-label">{t('nmap.departure')}</span>
              <input className="iz-input" list="iz-arrets" value={departure} onChange={(event) => { setDeparture(event.target.value); setRoute([]); setRouteStatus('') }} placeholder={t('nmap.departurePlaceholder')} />
            </label>
            <label className="iz-field">
              <span className="iz-label">{t('nmap.arrival')}</span>
              <input className="iz-input" list="iz-arrets" value={arrival} onChange={(event) => { setArrival(event.target.value); setRoute([]); setRouteStatus('') }} placeholder={t('nmap.arrivalPlaceholder')} />
            </label>
          </div>
          <p className="iz-small iz-muted">{t('nmap.itineraryNote')}</p>
          <button className="iz-btn iz-btn-primary iz-btn-sm" style={{ width: '100%' }} onClick={calculerItineraire}>
            {t('nmap.computeRoute')}
          </button>
          {routeStatus && <p className="iz-small iz-muted" role="status" style={{ marginTop: 8 }}>{routeStatus}</p>}

          <h3 className="iz-map-section-title"><Siren size={14} className="iz-inline-icon" />{t('nmap.incidentsTitle')}</h3>
          <div className="iz-traffic-status">
            <span className="iz-dot" style={{ background: '#64748b' }} />
            <span>{incidentsLoading ? t('nmap.loadingIncidents') : incidentsError ? t('nmap.incidentsUnavailable')
              : incidents?.length ? t('nmap.incidentCount', { count: incidents.length }) : t('nmap.noIncidentReport')}</span>
          </div>
          <p className="iz-small iz-muted">{t('nmap.incidentNote')}</p>

          <h3 className="iz-map-section-title"><Layers size={14} className="iz-inline-icon" />{t('map.layers')}</h3>
          <div className="iz-layer-grid">
            {([['lignes', 'coops.lines'], ['arrets', 'map.stops'], ['vehicules', 'map.vehicles'], ['incidents', 'map.incidents']] as const).map(([key, label]) => (
              <label className="iz-check-row" key={key}>
                <input
                  type="checkbox"
                  checked={layers[key]}
                  onChange={(event) => setLayers({ ...layers, [key]: event.target.checked })}
                />
                <span>{t(label)}</span>
              </label>
            ))}
            {staff && (
              <label className="iz-check-row">
                <input
                  type="checkbox"
                  checked={layers.controleurs}
                  onChange={(event) => setLayers({ ...layers, controleurs: event.target.checked })}
                />
                <span>{t('nmap.controllersLayer')}</span>
              </label>
            )}
          </div>

          {staff && (
            <>
              <h3 className="iz-map-section-title"><Users size={14} className="iz-inline-icon" />{t('nmap.controllersTitle')}</h3>
              <p className="iz-small iz-muted">{t('nmap.controllersNote')}</p>
              <div className="iz-map-list">
                {onlineAgents.length ? onlineAgents.map((agent) => (
                  <button key={agent.id} onClick={() => setAgentOpen(Number(agent.id))}>
                    <strong>{agentName(agent)}</strong>
                    <span className="iz-small iz-muted" style={{ display: 'block' }}>
                      {t('nmap.onlineBadge')}{agent.email ? ` · ${agent.email}` : ''}
                    </span>
                  </button>
                )) : <p className="iz-muted iz-small">{t('nmap.noControllersOnline')}</p>}
              </div>
            </>
          )}

          <h3 className="iz-map-section-title"><History size={14} className="iz-inline-icon" />{t('map.history')}</h3>
          <div className="iz-map-list iz-map-incidents">
            {incidents?.length ? incidents.slice(0, 8).map((incident) => (
              <div key={incident.id} className="iz-incident-row">
                <strong>{translateValue(lang, incident.type ?? t('map.incidentLabel'))}</strong>
                <span className="iz-small iz-muted">{String(incident.adresse ?? incident.createdAt ?? '')}</span>
                <span className="iz-badge iz-badge-orange">{translateValue(lang, incident.statut ?? '')}</span>
              </div>
            )) : <p className="iz-muted iz-small">{incidentsLoading ? t('common.loading') : incidentsError ? t('map.historyUnavailable') : t('map.noIncident')}</p>}
          </div>

          <h3 className="iz-map-section-title"><Target size={14} className="iz-inline-icon" />{t('map.legend')}</h3>
          <div className="iz-legend">
            <span><i style={{ background: '#2563eb' }} /> {t('nmap.stopFallback')}</span>
            <span><i style={{ background: '#dc2626' }} /> {t('nmap.itineraryLegend')}</span>
            <span><i style={{ background: '#64748b' }} /> {t('map.legendRegistered')}</span>
            <span><i style={{ background: '#f59e0b' }} /> {t('map.legendIncident')}</span>
            <span><i style={{ background: '#0ea5e9' }} /> {t('map.myPosition')}</span>
            {staff && <span><i style={{ background: '#059669' }} /> {t('nmap.controllersTitle')}</span>}
          </div>

          <button className="iz-btn iz-btn-outline iz-btn-sm" style={{ width: '100%', marginTop: 14 }} onClick={geolocaliser}>
            <LocateFixed size={15} /> {t('map.geolocate')}
          </button>
          {geoStatus && <p className="iz-small iz-muted" style={{ marginTop: 6 }}>{t(geoStatus)}</p>}
        </aside>
      </div>
      {agentOpen !== null && <AgentProfileDialog id={agentOpen} onClose={() => setAgentOpen(null)} />}
      {vue3dOpen && vue3dLine && routes3D && (
        <Suspense fallback={null}>
          <Vue3DScenario
            titre={`${String(vue3dLine.nom ?? vue3dLine.code ?? '')}`}
            resume={t('lines.lineStops', { count: arrets3D.length })}
            positions={routes3D.aller}
            positionsRetour={routes3D.retour}
            arrets={arrets3D}
            lieux={null}
            couleur={String(vue3dLine.couleur ?? '#098e00')}
            configuration={configuration3D(routes3D.aller)}
            langue={lang === 'mg' ? 'mg' : 'fr'}
            demarrerSimulation={vue3dSim}
            onFermer={() => { setVue3dOpen(false); setVue3dSim(false) }}
          />
        </Suspense>
      )}
    </>
  )
}
