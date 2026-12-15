import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Box, Check, LocateFixed, Pencil, Play, RefreshCw, Route, Trash2 } from 'lucide-react'
import LazyMap from './LazyMap'
import type { MapLine, MapPoint, MapVehiclePosition } from '../MapCanvas'
import { Alert, Field, IconAction, Loading, Modal, PageHead, useApp, useAsync } from './components'
import { izApi, type IZRecord } from './api'
import { translateError } from './i18n'
import { positionOnTrace, readTrace, simulationSegments, stopTrace, type TraceData, type TracePoint } from './network-map'
import { followRoadsSafely, snapTraceToRoads } from './road-route'
import { configuration3D } from './vue3d-config'

type DrawMode = 'aller' | 'retour'

interface LineForm {
  id?: number
  code: string
  nom: string
  cooperativeId: string
  couleur: string
  trace: TraceData
}

interface StopForm {
  nom: string
  latitude: string
  longitude: string
  ordre: string
}

const emptyStop = (): StopForm => ({ nom: '', latitude: '', longitude: '', ordre: '' })

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

const toTuples = (points: TracePoint[]): [number, number][] =>
  points.map((point) => [point.latitude, point.longitude])

const fromTuples = (points: [number, number][]): TracePoint[] =>
  points.map(([latitude, longitude]) => ({ latitude, longitude }))

function tracePoints(points: TracePoint[], sens: DrawMode, label: string): MapPoint[] {
  return points.map((point, index) => ({
    key: `${sens}-${index}`,
    label: `${label} ${index + 1}`,
    kind: 'trace',
    color: sens === 'aller' ? '#16a34a' : '#dc2626',
    latitude: point.latitude,
    longitude: point.longitude,
  }))
}

const Vue3DScenario = lazy(() => import('./vue3d-etude-ligne'))

export function AdminLines() {
  const { t, lang, notify } = useApp()
  const linesState = useAsync(() => izApi.adminLines(), [])
  const coops = useAsync(() => izApi.adminCooperatives(), [])
  const [search, setSearch] = useState('')
  const [coopFilter, setCoopFilter] = useState('')
  const [lineFilter, setLineFilter] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [showAllLines, setShowAllLines] = useState(true)
  const [showStops, setShowStops] = useState(true)
  const [form, setForm] = useState<LineForm | null>(null)
  const [drawMode, setDrawMode] = useState<DrawMode | null>(null)
  const [editorCenter, setEditorCenter] = useState({ latitude: -19.865, longitude: 47.033 })
  const [editorZoom, setEditorZoom] = useState(13)
  const [editorBasemap, setEditorBasemap] = useState<'plan' | 'satellite'>('plan')
  const [mapCenter, setMapCenter] = useState({ latitude: -19.865, longitude: 47.033 })
  const [mapZoom, setMapZoom] = useState(13)
  const [mapBasemap, setMapBasemap] = useState<'plan' | 'satellite'>('plan')
  const [stopForm, setStopForm] = useState<StopForm>(emptyStop())
  const [editingStopId, setEditingStopId] = useState<number | null>(null)
  const [stopPickMode, setStopPickMode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [vue3dOpen, setVue3dOpen] = useState(false)
  const [vue3dSim, setVue3dSim] = useState(false)
  const [routes3D, setRoutes3D] = useState<{ cle: string; aller: [number, number][]; retour: [number, number][] } | null>(null)
  const [preparation3D, setPreparation3D] = useState(false)
  const [snappingId, setSnappingId] = useState<number | null>(null)
  const [snapProgress, setSnapProgress] = useState<{ done: number; total: number } | null>(null)
  const [simDirection, setSimDirection] = useState<DrawMode>('aller')
  const [simSpeed, setSimSpeed] = useState(30)
  const [simPlaying, setSimPlaying] = useState(false)
  const [simDistance, setSimDistance] = useState(0)
  const [simFollow, setSimFollow] = useState(false)
  const [simFocus, setSimFocus] = useState<{ latitude: number; longitude: number; zoom: number; pitch: number; bearing: number; key: number } | null>(null)
  const simDistanceRef = useRef(0)

  const stopsState = useAsync(
    () => (selectedId ? izApi.adminStops(selectedId) : Promise.resolve<IZRecord[]>([])),
    [selectedId],
  )
  const allStopsState = useAsync<IZRecord[]>(async () => {
    const groups = await Promise.all((linesState.data ?? []).map(async (line): Promise<IZRecord[]> => {
      const stops = await izApi.adminStops(Number(line.id))
      return stops.map((stop): IZRecord => ({ ...stop, lineId: line.id, cooperativeCode: line.cooperativeCode }))
    }))
    return groups.flat()
  }, [linesState.data])

  const lines = useMemo(() => linesState.data ?? [], [linesState.data])
  const coopsList = coops.data ?? []
  const selectedLine = lines.find((line) => Number(line.id) === selectedId) ?? null
  const trace3D = selectedLine ? readTrace(selectedLine.trace) : null
  const positions3D: [number, number][] = (trace3D?.aller ?? []).map((point) => [point.latitude, point.longitude])
  const positionsRetour3D: [number, number][] = (trace3D?.retour ?? []).map((point) => [point.latitude, point.longitude])
  const arrets3D = (stopsState.data ?? [])
    .map((stop, index) => ({
      ordre: Number(stop.ordre) || index + 1,
      nom: String(stop.nom ?? ''),
      position: [Number(stop.latitude), Number(stop.longitude)] as [number, number],
      retour: false,
    }))
    .filter((arret) => Number.isFinite(arret.position[0]) && Number.isFinite(arret.position[1]))
    .sort((a, b) => a.ordre - b.ordre)
  const canView3D = Boolean(selectedLine) && positions3D.length > 1

  // Simulation 2D identique à la page Carte : tracé enregistré ou, à défaut,
  // liaisons estimées entre les arrêts de la ligne.
  const simRecorded = useMemo(
    () => (selectedLine ? readTrace(selectedLine.trace)[simDirection] : []),
    [selectedLine, simDirection],
  )
  const simFallback = useMemo(
    () => (selectedLine ? stopTrace(allStopsState.data ?? [], String(selectedLine.id), simDirection) : []),
    [selectedLine, simDirection, allStopsState.data],
  )
  const simEstimated = simRecorded.length < 2
  const simTrace = simEstimated ? simFallback : simRecorded
  const simSegments = useMemo(() => simulationSegments(simTrace), [simTrace])
  const simTotal = simSegments.length ? simSegments[simSegments.length - 1].end : 0
  const simVehicle = useMemo<MapVehiclePosition | null>(
    () => (simSegments.length ? positionOnTrace(simSegments, simDistance, false) : null),
    [simSegments, simDistance],
  )
  const simColor = /^#[0-9a-fA-F]{6}$/.test(String(selectedLine?.couleur ?? ''))
    ? String(selectedLine?.couleur)
    : '#2563eb'
  const simStatusKey = !simVehicle ? 'nmap.simUnavailable'
    : simPlaying ? 'nmap.simRunning'
      : simTotal > 0 && simDistance >= simTotal ? 'nmap.simFinished'
        : simDistance > 0 ? 'nmap.simPaused'
          : 'nmap.simReady'

  useEffect(() => {
    if (!simPlaying || !simTotal) return
    let frame = 0
    let previous = 0
    const advance = (time: number) => {
      if (!previous || document.hidden) {
        previous = time
        frame = requestAnimationFrame(advance)
        return
      }
      const elapsed = time - previous
      if (elapsed >= 1000 / 30) {
        previous = time
        const distance = Math.min(simTotal, simDistanceRef.current
          + Math.min(elapsed, 250) / 1000 * (simSpeed / 3.6))
        simDistanceRef.current = distance
        setSimDistance(distance)
        if (distance >= simTotal) {
          setSimPlaying(false)
          return
        }
      }
      frame = requestAnimationFrame(advance)
    }
    frame = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(frame)
  }, [simPlaying, simSegments, simTotal, simSpeed])

  function focusSim(position: { latitude: number; longitude: number }) {
    setMapCenter({ latitude: position.latitude, longitude: position.longitude })
    setMapZoom(17)
    setSimFocus((current) => ({
      latitude: position.latitude, longitude: position.longitude, zoom: 17, pitch: 0,
      bearing: 0, key: (current?.key ?? 0) + 1,
    }))
  }

  function toggleSim() {
    if (simPlaying) { setSimPlaying(false); return }
    if (!simVehicle) return
    const finished = simDistanceRef.current >= simTotal
    if (finished) {
      simDistanceRef.current = 0
      setSimDistance(0)
    }
    const position = finished ? positionOnTrace(simSegments, 0, false) : simVehicle
    if (position) focusSim(position)
    setSimPlaying(true)
  }

  function resetSim() {
    setSimPlaying(false)
    simDistanceRef.current = 0
    setSimDistance(0)
  }

  // Changer de ligne remet la simulation à zéro.
  function selectLine(id: number | null) {
    resetSim()
    setSelectedId(id)
  }

  const cleTrace3D = selectedLine
    ? `${selectedLine.id}|${positions3D.length}|${positions3D[0]?.join(',') ?? ''}|${positions3D[positions3D.length - 1]?.join(',') ?? ''}`
    : ''
  const routesPretes = routes3D !== null && routes3D.cle === cleTrace3D
  const aller3D = routesPretes ? routes3D.aller : positions3D
  const retour3D = routesPretes ? routes3D.retour : positionsRetour3D

  // La vue 3D attend le tracé routier : les points enregistrés sont espacés
  // d'un arrêt à l'autre, ce qui couperait les virages.
  async function ouvrirVue3D(line: IZRecord, sim: boolean) {
    const trace = readTrace(line.trace)
    const aller: [number, number][] = trace.aller.map((point) => [point.latitude, point.longitude])
    const retour: [number, number][] = trace.retour.map((point) => [point.latitude, point.longitude])
    if (aller.length < 2) return
    const cle = `${line.id}|${aller.length}|${aller[0]?.join(',') ?? ''}|${aller[aller.length - 1]?.join(',') ?? ''}`
    selectLine(Number(line.id))
    setShowAllLines(false)
    setVue3dSim(sim)
    if (!routes3D || routes3D.cle !== cle) {
      setPreparation3D(true)
      const [allerRoutier, retourRoutier] = await Promise.all([
        followRoadsSafely(aller).catch(() => aller),
        retour.length > 1 ? followRoadsSafely(retour).catch(() => retour) : Promise.resolve(retour),
      ])
      setRoutes3D({ cle, aller: allerRoutier, retour: retourRoutier })
      setPreparation3D(false)
    }
    setVue3dOpen(true)
  }

  const filteredLines = useMemo(() => {
    const value = search.trim().toLocaleLowerCase()
    return lines.filter((line) => {
      if (coopFilter && String(line.cooperativeCode ?? '') !== coopFilter) return false
      if (lineFilter && String(line.id) !== lineFilter) return false
      if (!value) return true
      return [line.nom, line.code, line.cooperativeCode]
        .some((field) => String(field ?? '').toLocaleLowerCase().includes(value))
    })
  }, [lines, search, coopFilter, lineFilter])

  const mapLines = useMemo<MapLine[]>(() => {
    const source = showAllLines || !selectedLine ? lines : [selectedLine]
    const result: MapLine[] = []
    for (const line of source) {
      const trace = readTrace(line.trace)
      const color = String(line.couleur ?? '#2563eb')
      for (const [sens, points] of [['aller', trace.aller], ['retour', trace.retour]] as const) {
        if (points.length > 1) result.push({ key: `ligne-${line.id}-${sens}`, color, points })
      }
    }
    if (simTotal > 0) result.push({ key: 'simulation', color: '#7c3aed', points: simTrace })
    return result
  }, [lines, selectedLine, showAllLines, simTotal, simTrace])

  const mapPoints = useMemo<MapPoint[]>(() => {
    if (!showStops) return []
    const source = showAllLines || !selectedLine
      ? allStopsState.data ?? []
      : (allStopsState.data ?? []).filter((stop) => String(stop.lineId) === String(selectedId))
    return source.flatMap((stop) => {
      const latitude = asNumber(stop.latitude)
      const longitude = asNumber(stop.longitude)
      if (latitude === null || longitude === null) return []
      const line = lines.find((item) => String(item.id) === String(stop.lineId))
      return [{
        key: `arret-${stop.id}`,
        label: String(stop.nom ?? t('nmap.stopFallback')),
        kind: 'arret' as const,
        color: String(line?.couleur ?? '#2563eb'),
        latitude,
        longitude,
      }]
    })
  }, [allStopsState.data, lines, selectedId, selectedLine, showAllLines, showStops, t])

  const editorPoints = useMemo<MapPoint[]>(() => {
    if (!form) return []
    const existingStops = allStopsState.data ?? []
    const lineStops = form.id
      ? existingStops
        .filter((stop) => String(stop.lineId) === String(form.id))
        .flatMap((stop): MapPoint[] => {
          const latitude = asNumber(stop.latitude)
          const longitude = asNumber(stop.longitude)
          if (latitude === null || longitude === null) return []
          return [{
            key: `arret-${stop.id}`,
            label: String(stop.nom ?? t('nmap.stopFallback')),
            kind: 'arret' as const,
            color: form.couleur,
            latitude,
            longitude,
          }]
        })
      : []
    return [
      ...lineStops,
      ...tracePoints(form.trace.aller, 'aller', t('nmap.outbound')),
      ...tracePoints(form.trace.retour, 'retour', t('nmap.return')),
    ]
  }, [form, allStopsState.data, t])

  const editorLines = useMemo<MapLine[]>(() => {
    if (!form) return []
    const result: MapLine[] = []
    if (form.trace.aller.length > 1) result.push({ key: 'aller', color: '#16a34a', points: form.trace.aller })
    if (form.trace.retour.length > 1) result.push({ key: 'retour', color: '#dc2626', points: form.trace.retour })
    return result
  }, [form])

  function openEditor(line?: IZRecord) {
    const cooperative = coopsList.find((coop) => coop.code === line?.cooperativeCode)
    setForm({
      id: line ? Number(line.id) : undefined,
      code: line ? String(line.code) : `L${Date.now().toString().slice(-5)}`,
      nom: line ? String(line.nom ?? '') : '',
      cooperativeId: cooperative ? String(cooperative.id) : '',
      couleur: line ? String(line.couleur ?? '#2563eb') : '#2563eb',
      trace: readTrace(line?.trace),
    })
    setDrawMode(null)
    setEditorCenter({ latitude: -19.865, longitude: 47.033 })
  }

  function handleEditorClick(point: TracePoint) {
    if (!form) return
    // Sans étape choisie, le premier clic démarre directement le tracé de l'aller.
    const mode = drawMode ?? 'aller'
    if (!drawMode) setDrawMode('aller')
    setForm({
      ...form,
      trace: { ...form.trace, [mode]: [...form.trace[mode], point] },
    })
  }

  async function saveLine(event?: FormEvent) {
    event?.preventDefault()
    if (!form) return
    if (!form.nom.trim()) {
      notify(t('lines.nameRequired'), 'error')
      return
    }
    setBusy(true)
    try {
      const payload = {
        code: form.code,
        nom: form.nom.trim(),
        cooperativeId: form.cooperativeId ? Number(form.cooperativeId) : undefined,
        couleur: form.couleur,
        trace: form.trace,
        active: true,
      }
      if (form.id) await izApi.updateLine(form.id, payload)
      else await izApi.createLine(payload)
      notify(form.id ? t('lines.updated') : t('lines.created'), 'success')
      setForm(null)
      setDrawMode(null)
      await linesState.reload()
      await allStopsState.reload()
    } catch (error) {
      notify(translateError(lang, error, 'lines.saveFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function deleteLine(line: IZRecord) {
    if (!window.confirm(t('lines.deleteConfirm', { name: String(line.nom) }))) return
    setBusy(true)
    try {
      await izApi.deleteLine(Number(line.id))
      if (selectedId === Number(line.id)) selectLine(null)
      notify(t('lines.deleted'), 'success')
      await linesState.reload()
      await allStopsState.reload()
    } catch (error) {
      notify(translateError(lang, error, 'lines.deleteFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  /** Recalage d'un tracé enregistré : les cordes entre arrêts sont remplacées
   * par la géométrie réelle des rues fournie par OSRM. */
  async function snapLine(line: IZRecord) {
    const trace = readTrace(line.trace)
    if (trace.aller.length < 2 && trace.retour.length < 2) {
      notify(t('lines.snapNone'), 'error')
      return
    }
    if (!window.confirm(t('lines.snapConfirm', { name: String(line.nom ?? '') }))) return
    setSnappingId(Number(line.id))
    try {
      const routier = await snapTraceToRoads(toTuples(trace.aller), toTuples(trace.retour))
      const cooperative = coopsList.find((coop) => coop.code === line.cooperativeCode)
      await izApi.updateLine(Number(line.id), {
        code: String(line.code ?? ''),
        nom: String(line.nom ?? ''),
        cooperativeId: cooperative ? Number(cooperative.id) : undefined,
        couleur: String(line.couleur ?? '#2563eb'),
        trace: { aller: fromTuples(routier.aller), retour: fromTuples(routier.retour) },
      })
      notify(t('lines.snapped', { count: routier.aller.length + routier.retour.length }), 'success')
      await linesState.reload()
    } catch (error) {
      notify(translateError(lang, error, 'lines.snapFailed'), 'error')
    } finally {
      setSnappingId(null)
    }
  }

  async function snapAllLines() {
    const cibles = filteredLines.filter((line) => {
      const trace = readTrace(line.trace)
      return trace.aller.length > 1 || trace.retour.length > 1
    })
    if (!cibles.length) {
      notify(t('lines.snapNone'), 'error')
      return
    }
    if (!window.confirm(t('lines.snapAllConfirm', { count: cibles.length }))) return
    setSnappingId(-1)
    let faites = 0
    try {
      for (const [index, line] of cibles.entries()) {
        setSnapProgress({ done: index, total: cibles.length })
        try {
          const trace = readTrace(line.trace)
          const routier = await snapTraceToRoads(toTuples(trace.aller), toTuples(trace.retour))
          const cooperative = coopsList.find((coop) => coop.code === line.cooperativeCode)
          await izApi.updateLine(Number(line.id), {
            code: String(line.code ?? ''),
            nom: String(line.nom ?? ''),
            cooperativeId: cooperative ? Number(cooperative.id) : undefined,
            couleur: String(line.couleur ?? '#2563eb'),
            trace: { aller: fromTuples(routier.aller), retour: fromTuples(routier.retour) },
          })
          faites += 1
        } catch {
          // Ligne suivante : un service d'itinéraire indisponible ne doit pas
          // interrompre le recalage des autres lignes.
        }
      }
    } finally {
      setSnapProgress(null)
      setSnappingId(null)
    }
    await linesState.reload()
    notify(t('lines.snapDone', { count: faites }), faites ? 'success' : 'error')
  }

  /** Aperçu du recalage dans l'éditeur, avant enregistrement. */
  async function snapDraft() {
    if (!form) return
    if (form.trace.aller.length < 2 && form.trace.retour.length < 2) return
    setBusy(true)
    try {
      const routier = await snapTraceToRoads(toTuples(form.trace.aller), toTuples(form.trace.retour))
      setForm({ ...form, trace: { aller: fromTuples(routier.aller), retour: fromTuples(routier.retour) } })
      notify(t('lines.snapped', { count: routier.aller.length + routier.retour.length }), 'success')
    } catch (error) {
      notify(translateError(lang, error, 'lines.snapFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  function openStop(stop?: IZRecord) {
    setEditingStopId(stop ? Number(stop.id) : null)
    setStopForm({
      nom: stop ? String(stop.nom ?? '') : '',
      latitude: stop ? String(stop.latitude ?? '') : '',
      longitude: stop ? String(stop.longitude ?? '') : '',
      ordre: stop ? String(stop.ordre ?? '') : '',
    })
    setStopPickMode(false)
    if (stop) {
      const latitude = asNumber(stop.latitude)
      const longitude = asNumber(stop.longitude)
      if (latitude !== null && longitude !== null) {
        setMapCenter({ latitude, longitude })
        setMapZoom(16)
      }
      requestAnimationFrame(() => {
        document.getElementById('stop-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
    }
  }

  function toggleStopPickMode() {
    const next = !stopPickMode
    setStopPickMode(next)
    if (next) {
      // La carte de sélection est au-dessus du panneau : on l'amène à l'écran.
      requestAnimationFrame(() => {
        document.getElementById('lines-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
    }
  }

  async function saveStop(event?: FormEvent) {
    event?.preventDefault()
    if (!selectedId) {
      notify(t('lines.selectLineFirst'), 'error')
      return
    }
    const latitude = asNumber(stopForm.latitude)
    const longitude = asNumber(stopForm.longitude)
    if (!stopForm.nom.trim() || latitude === null || longitude === null) {
      notify(t('lines.invalidStop'), 'error')
      return
    }
    setBusy(true)
    try {
      const payload = {
        lineId: selectedId,
        nom: stopForm.nom.trim(),
        latitude,
        longitude,
        ordre: stopForm.ordre ? Number(stopForm.ordre) : 0,
      }
      if (editingStopId) await izApi.updateStop(editingStopId, payload)
      else await izApi.createStop(payload)
      notify(editingStopId ? t('lines.stopUpdated') : t('lines.stopAdded'), 'success')
      setStopForm(emptyStop())
      setEditingStopId(null)
      setStopPickMode(false)
      await Promise.all([stopsState.reload(), allStopsState.reload(), linesState.reload()])
    } catch (error) {
      notify(translateError(lang, error, 'lines.saveFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function deleteStop(stop: IZRecord) {
    if (!window.confirm(t('lines.stopDeleteConfirm', { name: String(stop.nom) }))) return
    setBusy(true)
    try {
      await izApi.deleteStop(Number(stop.id))
      notify(t('lines.stopDeleted'), 'success')
      await Promise.all([stopsState.reload(), allStopsState.reload(), linesState.reload()])
    } catch (error) {
      notify(translateError(lang, error, 'lines.deleteFailed'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead
        title={t('lines.title')}
        subtitle={t('lines.subtitle')}
        action={
          <button className="iz-btn iz-btn-primary iz-btn-sm" onClick={() => openEditor()}>
            {t('lines.new')}
          </button>
        }
      />

      <div className="iz-map-stats">
        <div className="iz-map-stat"><span>{t('lines.total')}</span><strong>{lines.length}</strong></div>
        <div className="iz-map-stat"><span>{t('nav.coops')}</span><strong>{coopsList.length}</strong></div>
        <div className="iz-map-stat"><span>{t('lines.totalStops')}</span><strong>{allStopsState.data?.length ?? 0}</strong></div>
      </div>

      <div className="iz-line-toolbar">
        <label className="iz-field">
          <span className="iz-label">{t('lines.search')}</span>
          <input className="iz-input" placeholder={t('lines.searchPlaceholder')} value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className="iz-field">
          <span className="iz-label">{t('search.allCoops')}</span>
          <select className="iz-select" value={coopFilter} onChange={(event) => setCoopFilter(event.target.value)}>
            <option value="">{t('search.allCoops')}</option>
            {coopsList.map((coop) => <option key={coop.id} value={String(coop.code)}>{String(coop.nom)}</option>)}
          </select>
        </label>
        <label className="iz-field">
          <span className="iz-label">{t('search.allLines')}</span>
          <select className="iz-select" value={lineFilter} onChange={(event) => setLineFilter(event.target.value)}>
            <option value="">{t('search.allLines')}</option>
            {lines.map((line) => <option key={line.id} value={String(line.id)}>{String(line.nom)}</option>)}
          </select>
        </label>
        <button className="iz-btn iz-btn-outline" onClick={() => { setSearch(''); setCoopFilter(''); setLineFilter('') }}>{t('lines.reset')}</button>
        <button className="iz-btn iz-btn-ghost" onClick={() => linesState.reload()}><RefreshCw size={15} /> {t('lines.refresh')}</button>
        <button
          className="iz-btn iz-btn-outline"
          disabled={snappingId !== null}
          onClick={() => void snapAllLines()}
        >
          <Route size={15} /> {snapProgress ? t('lines.snapProgress', snapProgress) : t('lines.snapAll')}
        </button>
      </div>

      {linesState.error && <Alert type="error">{linesState.error}</Alert>}
      {linesState.loading ? <Loading /> : (
        <div className="iz-line-grid">
          {filteredLines.map((line) => (
            <div className="iz-card iz-line-card" key={line.id}>
              <div className="iz-line-card-head">
                <div>
                  <strong style={{ fontSize: '1rem' }}>{String(line.nom)}</strong>
                  <div className="iz-line-card-stats">
                    <span className="iz-line-swatch" style={{ background: String(line.couleur ?? '#2563eb') }} />
                    <span>{String(line.code)}</span>
                  </div>
                </div>
                <span className="iz-chip">{String(line.cooperativeCode ?? '—')}</span>
              </div>
              <div className="iz-line-card-stats">
                <span><b>{Number(line.arrets ?? 0)}</b> {t('map.stops')}</span>
                <span><b>{Number(line.vehicules ?? 0)}</b> {t('coops.vehicles')}</span>
              </div>
              <div className="iz-line-card-actions">
                <button className="iz-btn iz-btn-primary iz-btn-sm" onClick={() => { selectLine(Number(line.id)); setShowAllLines(false) }}>{t('lines.viewMap')}</button>
                <button className="iz-btn iz-btn-outline iz-btn-sm" disabled={preparation3D || readTrace(line.trace).aller.length < 2} onClick={() => void ouvrirVue3D(line, true)}><Play size={14} aria-hidden="true" /> {t('lines.simulate')}</button>
                <button
                  className="iz-btn iz-btn-outline iz-btn-sm"
                  disabled={snappingId !== null || (readTrace(line.trace).aller.length < 2 && readTrace(line.trace).retour.length < 2)}
                  onClick={() => void snapLine(line)}
                >
                  <Route size={14} aria-hidden="true" /> {snappingId === Number(line.id) ? t('lines.snapRunning') : t('lines.snapRoads')}
                </button>
                <IconAction label={t('lines.edit')} onClick={() => openEditor(line)}><Pencil size={15} /></IconAction>
                <button className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => {
                  selectLine(Number(line.id))
                  requestAnimationFrame(() => document.getElementById('stops-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
                }}>{t('map.stops')}</button>
                <IconAction danger label={t('lines.delete')} disabled={busy} onClick={() => void deleteLine(line)}><Trash2 size={15} /></IconAction>
              </div>
            </div>
          ))}
          {!filteredLines.length && <p className="iz-muted">{t('lines.empty')}</p>}
        </div>
      )}

      <div className="iz-card" style={{ marginTop: 24 }}>
        <div className="iz-section-head">
          <div>
            <h2 style={{ fontSize: '1.1rem' }}>{t('lines.mapTitle')}</h2>
            <p className="iz-small iz-muted">{t('lines.mapSubtitle')}</p>
          </div>
          <div className="iz-flex iz-wrap">
            <label className="iz-check-row"><input type="checkbox" checked={showAllLines} onChange={(event) => setShowAllLines(event.target.checked)} /><span>{t('coops.lines')}</span></label>
            <label className="iz-check-row"><input type="checkbox" checked={showStops} onChange={(event) => setShowStops(event.target.checked)} /><span>{t('lines.showStops')}</span></label>
            <div className="iz-basemap-toggle">
              <button type="button" className={`iz-btn iz-btn-sm ${mapBasemap === 'plan' ? 'iz-btn-primary' : 'iz-btn-outline'}`} onClick={() => setMapBasemap('plan')}>{t('lines.plan')}</button>
              <button type="button" className={`iz-btn iz-btn-sm ${mapBasemap === 'satellite' ? 'iz-btn-primary' : 'iz-btn-outline'}`} onClick={() => setMapBasemap('satellite')}>{t('lines.satellite')}</button>
            </div>
            <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" disabled={!canView3D || preparation3D} onClick={() => { if (selectedLine) void ouvrirVue3D(selectedLine, false) }}>
              <Box size={15} aria-hidden="true" /> {t('lines.view3d')}
            </button>
            <button type="button" className="iz-btn iz-btn-primary iz-btn-sm" disabled={!canView3D || preparation3D} onClick={() => { if (selectedLine) void ouvrirVue3D(selectedLine, true) }}>
              <Play size={15} aria-hidden="true" /> {t('lines.simulate')}
            </button>
            <button className="iz-btn iz-btn-ghost iz-btn-sm" onClick={() => { selectLine(null); setShowAllLines(true); setShowStops(true); setMapBasemap('plan') }}>{t('lines.reset')}</button>
          </div>
        </div>
        <div className="iz-flex iz-wrap" style={{ gap: 12, alignItems: 'flex-end', marginTop: 12 }}>
          <label className="iz-field">
            <span className="iz-label">{t('nmap.directionLabel')}</span>
            <select className="iz-select" value={simDirection} disabled={!selectedLine} onChange={(event) => { resetSim(); setSimDirection(event.target.value as DrawMode) }}>
              <option value="aller">{t('nmap.outbound')}</option>
              <option value="retour">{t('nmap.return')}</option>
            </select>
          </label>
          <label className="iz-field">
            <span className="iz-label">{t('nmap.speedLabel')}</span>
            <select className="iz-select" value={simSpeed} onChange={(event) => setSimSpeed(Number(event.target.value))}>
              {[10, 20, 30, 45, 60, 90].map((speed) => <option key={speed} value={speed}>{speed} km/h</option>)}
            </select>
          </label>
          <button type="button" className="iz-btn iz-btn-primary iz-btn-sm" disabled={!simVehicle} onClick={toggleSim}>
            {simPlaying ? t('nmap.pause') : simTotal > 0 && simDistance >= simTotal ? t('nmap.replay') : simDistance > 0 ? t('nmap.resume') : t('nmap.play')}
          </button>
          <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" disabled={!simVehicle} onClick={resetSim}>{t('nmap.reset')}</button>
          <label className="iz-check-row">
            <input type="checkbox" checked={simFollow} disabled={!simVehicle} onChange={(event) => setSimFollow(event.target.checked)} />
            <span>{t('nmap.followSim')}</span>
          </label>
        </div>
        {simVehicle ? (
          <div style={{ marginTop: 8 }}>
            <progress aria-label={t('nmap.progressAria')} value={Math.min(simDistance, simTotal)} max={simTotal} style={{ width: '100%', accentColor: '#7c3aed' }} />
            <p className="iz-small iz-muted" style={{ margin: '4px 0 0' }}>
              {t(simStatusKey)} · {Math.round(Math.min(1, simDistance / simTotal) * 100)} % · {(simTotal / 1000).toFixed(1)} km · {t('nmap.speed', { speed: simSpeed })}
            </p>
          </div>
        ) : (
          <p className="iz-small iz-muted" style={{ margin: '8px 0 0' }} role="status">
            {selectedLine ? t('nmap.traceMissing', { direction: simDirection === 'aller' ? t('nmap.outbound') : t('nmap.return') }) : t('nmap.chooseLineDirection')}
          </p>
        )}
        <div className="iz-map-layout" style={{ marginTop: 12 }}>
          <div className="iz-map-box" id="lines-map">
            <LazyMap
              points={mapPoints}
              lines={mapLines}
              vehicle={simVehicle}
              vehicleColor={simColor}
              follow={simFollow && Boolean(simVehicle)}
              terrain
              focus={simFocus}
              selectedKey=""
              center={mapCenter}
              zoom={mapZoom}
              basemap={mapBasemap}
              viewMode="2d"
              night={false}
              onSelect={() => undefined}
              onMove={(nextCenter, nextZoom) => { setMapCenter(nextCenter); setMapZoom(nextZoom) }}
              onMapClick={stopPickMode ? (point) => setStopForm((current) => ({ ...current, latitude: String(point.latitude.toFixed(6)), longitude: String(point.longitude.toFixed(6)) })) : undefined}
              zoomLabels={{ group: t('map.zoomGroup'), zoomIn: t('map.zoomIn'), zoomOut: t('map.zoomOut') }}
              mapLabel={t('map.canvasAria')}
            />
            {simVehicle && (
              <div className="iz-card iz-small" style={{ position: 'absolute', top: 12, left: 12, zIndex: 2, padding: '8px 12px', maxWidth: 'calc(100% - 70px)', pointerEvents: 'none' }}>
                <strong>{t('nmap.simOverlay', { status: t(simStatusKey) })}</strong>
                <span style={{ display: 'block' }}>{String(selectedLine?.nom ?? selectedLine?.code ?? t('nmap.lineFallback'))} · {simDirection === 'aller' ? t('nmap.outbound') : t('nmap.return')}</span>
                <span className="iz-muted">{simEstimated ? t('nmap.simEstimated') : t('nmap.simNoGps')}</span>
              </div>
            )}
          </div>
          <aside>
            <h3 className="iz-map-section-title">{selectedLine ? String(selectedLine.nom) : t('search.allLines')}</h3>
            <div className="iz-map-list">
              {(showAllLines || !selectedLine ? lines : [selectedLine]).map((line) => (
                <button key={line.id} className={selectedId === Number(line.id) ? 'active' : ''} onClick={() => selectLine(Number(line.id))}>
                  <strong>{String(line.nom)}</strong>
                  <span className="iz-small iz-muted" style={{ display: 'block' }}>
                    {String(line.code)} · {t('lines.lineStops', { count: Number(line.arrets ?? 0) })}
                  </span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      </div>

      {selectedId && (
        <div className="iz-card" id="stops-panel" style={{ marginTop: 24 }}>
          <div className="iz-section-head">
            <div>
              <h2 style={{ fontSize: '1.1rem' }}>{t('lines.stopsTitle', { line: selectedLine ? String(selectedLine.nom) : String(selectedId) })}</h2>
              <p className="iz-small iz-muted">{t('lines.stopsHelp')}</p>
            </div>
            <button className="iz-btn iz-btn-ghost iz-btn-sm" onClick={() => selectLine(null)}>{t('common.close')}</button>
          </div>

          {editingStopId && (
            <div className="iz-route-step active" style={{ marginTop: 12 }}>
              {t('lines.editingStop', { name: stopForm.nom || '—' })}
              <button type="button" className="iz-btn iz-btn-ghost iz-btn-sm" style={{ marginLeft: 8 }} onClick={() => { setEditingStopId(null); setStopForm(emptyStop()) }}>
                {t('lines.cancelEdit')}
              </button>
            </div>
          )}

          <form id="stop-form" className="iz-form-grid" style={{ marginTop: 12 }} onSubmit={(event) => void saveStop(event)}>
            <Field label={t('lines.stopName')} full>
              <input className="iz-input" required value={stopForm.nom} onChange={(event) => setStopForm({ ...stopForm, nom: event.target.value })} placeholder={t('nmap.departurePlaceholder')} />
            </Field>
            <Field label={t('lines.latitude')}>
              <input className="iz-input" required type="number" step="any" value={stopForm.latitude} onChange={(event) => setStopForm({ ...stopForm, latitude: event.target.value })} />
            </Field>
            <Field label={t('lines.longitude')}>
              <input className="iz-input" required type="number" step="any" value={stopForm.longitude} onChange={(event) => setStopForm({ ...stopForm, longitude: event.target.value })} />
            </Field>
            <Field label={t('lines.order')}>
              <input className="iz-input" type="number" min="0" value={stopForm.ordre} onChange={(event) => setStopForm({ ...stopForm, ordre: event.target.value })} />
            </Field>
            <div className="iz-flex iz-wrap" style={{ alignItems: 'end' }}>
              <button type="button" className={`iz-btn ${stopPickMode ? 'iz-btn-primary' : 'iz-btn-outline'} iz-btn-sm`} onClick={toggleStopPickMode}>
                <LocateFixed size={15} /> {stopPickMode ? t('lines.clickMapNow') : t('lines.pickOnMap')}
              </button>
              <button type="submit" className="iz-btn iz-btn-primary iz-btn-sm" disabled={busy}>{editingStopId ? t('common.save') : t('lines.addStop')}</button>
              {editingStopId && <button type="button" className="iz-btn iz-btn-ghost iz-btn-sm" onClick={() => { setEditingStopId(null); setStopForm(emptyStop()) }}>{t('common.cancel')}</button>}
            </div>
          </form>

          {stopsState.loading ? <Loading /> : (
            <div style={{ marginTop: 16 }}>
              {stopsState.data?.map((stop) => (
                <div className="iz-stop-row" key={stop.id}>
                  <div>
                    <strong>{String(stop.nom)}</strong>
                    <small> · {Number(stop.latitude).toFixed(5)}, {Number(stop.longitude).toFixed(5)} · #{Number(stop.ordre ?? 0)}</small>
                  </div>
                  <div className="iz-flex">
                    <IconAction label={t('common.edit')} onClick={() => openStop(stop)}><Pencil size={15} /></IconAction>
                    <IconAction danger label={t('common.delete')} disabled={busy} onClick={() => void deleteStop(stop)}><Trash2 size={15} /></IconAction>
                  </div>
                </div>
              ))}
              {!stopsState.data?.length && <p className="iz-muted iz-small">{t('lines.noStops')}</p>}
            </div>
          )}
        </div>
      )}

      {form && (
        <Modal
          wide
          title={`${form.id ? t('common.edit') : t('common.add')} — ${t('admin.lines')}`}
          onClose={() => { setForm(null); setDrawMode(null) }}
          footer={
            <>
              <button className="iz-btn iz-btn-outline" onClick={() => { setForm(null); setDrawMode(null) }}>{t('common.cancel')}</button>
              <button className="iz-btn iz-btn-primary" disabled={busy} onClick={(event) => void saveLine(event)}>{t('common.save')}</button>
            </>
          }
        >
          <form className="iz-form-grid" onSubmit={(event) => void saveLine(event)}>
            <Field label={t('search.line')} full>
              <input className="iz-input" required value={form.nom} onChange={(event) => setForm({ ...form, nom: event.target.value })} placeholder={t('lines.lineNamePlaceholder')} />
            </Field>
            <Field label={t('search.cooperative')} full>
              <select className="iz-select" value={form.cooperativeId} onChange={(event) => setForm({ ...form, cooperativeId: event.target.value })}>
                <option value="">{t('lines.chooseCoop')}</option>
                {coopsList.map((coop) => <option key={coop.id} value={String(coop.id)}>{String(coop.nom)}</option>)}
              </select>
            </Field>
            <Field label={t('lines.color')} full>
              <div className="iz-flex">
                <input type="color" value={form.couleur} onChange={(event) => setForm({ ...form, couleur: event.target.value })} />
                <input className="iz-input" value={form.couleur} onChange={(event) => setForm({ ...form, couleur: event.target.value })} />
              </div>
            </Field>

            <div className="full">
              <div className="iz-route-step active">{t('lines.routeDrawn', { count: form.trace.aller.length + form.trace.retour.length })}</div>
              <div className="iz-flex" style={{ marginBottom: 8 }}>
                <span className="iz-small iz-muted" style={{ marginRight: 8, alignSelf: 'center' }}>{t('lines.basemap')}</span>
                <div className="iz-basemap-toggle">
                  <button type="button" className={`iz-btn iz-btn-sm ${editorBasemap === 'plan' ? 'iz-btn-primary' : 'iz-btn-outline'}`} onClick={() => setEditorBasemap('plan')}>{t('lines.plan')}</button>
                  <button type="button" className={`iz-btn iz-btn-sm ${editorBasemap === 'satellite' ? 'iz-btn-primary' : 'iz-btn-outline'}`} onClick={() => setEditorBasemap('satellite')}>{t('lines.satellite')}</button>
                </div>
              </div>
              <div className="iz-route-editor">
                <div className="iz-route-map">
                  <LazyMap
                    points={editorPoints}
                    lines={editorLines}
                    vehicle={null}
                    follow={false}
                    terrain={false}
                    focus={null}
                    selectedKey=""
                    center={editorCenter}
                    zoom={editorZoom}
                    basemap={editorBasemap}
                    viewMode="2d"
                    night={false}
                    onSelect={() => undefined}
                    onMove={(nextCenter, nextZoom) => { setEditorCenter(nextCenter); setEditorZoom(nextZoom) }}
                    onMapClick={handleEditorClick}
                    zoomLabels={{ group: t('map.zoomGroup'), zoomIn: t('map.zoomIn'), zoomOut: t('map.zoomOut') }}
                    mapLabel={t('map.canvasAria')}
                  />
                </div>
                <div>
                  <div className={`iz-route-step${drawMode === 'aller' ? ' active' : ''}`}>
                    {t('lines.step1', { count: form.trace.aller.length })}
                  </div>
                  <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => setDrawMode(drawMode === 'aller' ? null : 'aller')}>
                    {drawMode === 'aller' ? <Check size={15} /> : <Pencil size={15} />} {drawMode === 'aller' ? t('lines.finishOutbound') : t('lines.drawOutbound')}
                  </button>
                  <div className={`iz-route-step${drawMode === 'retour' ? ' active' : ''}`} style={{ marginTop: 10 }}>
                    {t('lines.step2', { count: form.trace.retour.length })}
                  </div>
                  <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" onClick={() => setDrawMode(drawMode === 'retour' ? null : 'retour')}>
                    {drawMode === 'retour' ? <Check size={15} /> : <Pencil size={15} />} {drawMode === 'retour' ? t('lines.finishReturn') : t('lines.drawReturn')}
                  </button>
                  <div className="iz-route-actions">
                    <button
                      type="button"
                      className="iz-btn iz-btn-outline iz-btn-sm"
                      disabled={busy || (form.trace.aller.length < 2 && form.trace.retour.length < 2)}
                      onClick={() => void snapDraft()}
                    >
                      <Route size={15} aria-hidden="true" /> {t('lines.snapRoads')}
                    </button>
                    <button type="button" className="iz-btn iz-btn-ghost iz-btn-sm" disabled={!drawMode || !form.trace[drawMode].length} onClick={() => {
                      if (!drawMode) return
                      setForm({ ...form, trace: { ...form.trace, [drawMode]: form.trace[drawMode].slice(0, -1) } })
                    }}>{t('lines.removeLast')}</button>
                    <button type="button" className="iz-btn iz-btn-ghost iz-btn-sm" disabled={!drawMode} onClick={() => {
                      if (!drawMode) return
                      setForm({ ...form, trace: { ...form.trace, [drawMode]: [] } })
                    }}>{t('lines.reset')}</button>
                  </div>
                  <p className="iz-small iz-muted" style={{ marginTop: 12 }}>
                    {drawMode
                      ? t('lines.clickAddPoints', { direction: drawMode === 'aller' ? t('nmap.outbound') : t('nmap.return') })
                      : t('lines.clickDrawStart')}
                  </p>
                </div>
              </div>
            </div>
          </form>
        </Modal>
      )}
      {vue3dOpen && selectedLine && canView3D && (
        <Suspense fallback={null}>
          <Vue3DScenario
            titre={`${String(selectedLine.nom ?? selectedLine.code ?? '')}`}
            resume={t('lines.lineStops', { count: Number(selectedLine.arrets ?? arrets3D.length) })}
            positions={aller3D}
            positionsRetour={retour3D}
            arrets={arrets3D}
            lieux={null}
            couleur={String(selectedLine.couleur ?? '#098e00')}
            configuration={configuration3D(aller3D)}
            langue={lang === 'mg' ? 'mg' : 'fr'}
            demarrerSimulation={vue3dSim}
            onFermer={() => { setVue3dOpen(false); setVue3dSim(false) }}
          />
        </Suspense>
      )}
    </>
  )
}
