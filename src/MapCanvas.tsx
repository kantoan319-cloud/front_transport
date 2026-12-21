import { useEffect, useRef } from 'react'
import { Map as MapLibreMap, Marker } from 'maplibre-gl'
import type {
  FilterSpecification,
  GeoJSONSource,
  MapLayerMouseEvent,
  MapMouseEvent,
  StyleSpecification,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { COMMUNE_ANTSIRABE_1 } from './iz/antsirabe-1'

export interface MapPoint {
  key: string
  label: string
  kind: 'vehicle' | 'scan' | 'arret' | 'trace' | 'signal' | 'position' | 'controller'
  color: string
  latitude: number
  longitude: number
  /** Photo de profil (URL) des contrôleurs connectés. */
  photo?: string | null
}

export interface MapLine {
  key: string
  color: string
  points: { latitude: number; longitude: number }[]
}

/** Bus simule : position, cap et phares allumes la nuit. */
export interface MapVehiclePosition {
  latitude: number
  longitude: number
  bearing: number
  headlights: boolean
}

interface Coordinates {
  latitude: number
  longitude: number
}

export interface MapCanvasProps {
  points: MapPoint[]
  lines?: MapLine[]
  vehicle?: MapVehiclePosition | null
  vehicleColor?: string | null
  follow?: boolean
  terrain?: boolean
  focus?: { latitude: number; longitude: number; zoom: number; pitch: number; bearing: number; key: number } | null
  selectedKey: string
  center: Coordinates
  zoom: number
  basemap: 'plan' | 'satellite'
  viewMode: '2d' | '3d'
  night: boolean
  onSelect: (key: string) => void
  onMove: (center: Coordinates, zoom: number) => void
  onMapClick?: (coordinates: Coordinates) => void
  /** Glisser d'un point (arret, point de trace) : apercu pendant le geste. */
  onPointDrag?: (key: string, coordinates: Coordinates) => void
  /** Fin du glisser : la page enregistre la nouvelle position. */
  onPointDragEnd?: (key: string, coordinates: Coordinates) => void
  zoomLabels?: { group: string; zoomIn: string; zoomOut: string }
  mapLabel?: string
}

// Styles vectoriels libres (aucune cle d'API), avec batiments et routes.
// Bright : fond colore (eau, parcs, routes) demande pour la vue Plan.
const STYLE_DAY = 'https://tiles.openfreemap.org/styles/bright'

// Delimitation de la commune urbaine d'Antsirabe I : contour officiel,
// fond exterieur attenue et deplacement borne a son emprise.
const COMMUNE_RING = COMMUNE_ANTSIRABE_1.geometry.coordinates[0]
const COMMUNE_LONS = COMMUNE_RING.map(([longitude]) => longitude)
const COMMUNE_LATS = COMMUNE_RING.map(([, latitude]) => latitude)
const COMMUNE_MARGE = 0.02
const COMMUNE_BOUNDS: [[number, number], [number, number]] = [
  [Math.min(...COMMUNE_LONS) - COMMUNE_MARGE, Math.min(...COMMUNE_LATS) - COMMUNE_MARGE],
  [Math.max(...COMMUNE_LONS) + COMMUNE_MARGE, Math.max(...COMMUNE_LATS) + COMMUNE_MARGE],
]
const MASQUE_EXTERIEUR = {
  type: 'Feature' as const,
  properties: {},
  geometry: {
    type: 'Polygon' as const,
    coordinates: [
      [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]],
      COMMUNE_RING,
    ],
  },
}

interface LooseLayer {
  id: string
  type: string
  'source-layer'?: string
  paint?: Record<string, unknown>
}

/**
 * Le style "dark" d'OpenFreeMap ne termine pas son chargement (aucun cache de
 * tuiles cree, carte vide) : on deroule donc le style clair et on le recolorie.
 */
function toNightStyle(style: StyleSpecification): StyleSpecification {
  const clone = JSON.parse(JSON.stringify(style)) as StyleSpecification
  const layers = clone.layers as unknown as LooseLayer[]
  for (const layer of layers) {
    const sourceLayer = layer['source-layer']
    const paint = (layer.paint ??= {})
    if (layer.type === 'background') {
      paint['background-color'] = '#070c14'
    } else if (layer.type === 'fill') {
      if (sourceLayer === 'water') paint['fill-color'] = '#0b1624'
      else if (sourceLayer === 'building') paint['fill-color'] = '#141d29'
      else if (sourceLayer) paint['fill-color'] = '#0a121b'
    } else if (layer.type === 'line') {
      if (sourceLayer === 'transportation') paint['line-color'] = '#242e3b'
      else if (sourceLayer === 'waterway') paint['line-color'] = '#0b1624'
      else paint['line-color'] = '#1c2634'
    } else if (layer.type === 'symbol') {
      paint['text-color'] = '#cdd7e3'
      paint['text-halo-color'] = 'rgba(5, 10, 18, 0.92)'
      if (paint['icon-color']) paint['icon-color'] = '#9fb0c4'
    } else if (layer.type === 'fill-extrusion') {
      paint['fill-extrusion-color'] = '#1a2532'
    }
  }
  clone.name = 'carte-nuit'
  return clone
}

let nightStylePromise: Promise<StyleSpecification> | null = null

function nightStyle(): Promise<StyleSpecification> {
  nightStylePromise ??= fetch(STYLE_DAY)
    .then((response) => response.json() as Promise<StyleSpecification>)
    .then(toNightStyle)
    .catch((error: unknown) => {
      nightStylePromise = null
      throw error
    })
  return nightStylePromise
}

/**
 * Marqueur du bus de simulation : minibus vu du dessus. La teinte suit la
 * couleur de la ligne ; les nuances claires et sombres sont calculees.
 */
let busMarkerSeq = 0

function melangeTeinte(base: string, force: number): string {
  const hex = /^#[0-9a-fA-F]{6}$/.test(base) ? base : '#2563eb'
  const cible = force >= 0 ? 255 : 0
  const t = Math.abs(force)
  const canaux = [1, 3, 5].map((index) => {
    const valeur = parseInt(hex.slice(index, index + 2), 16)
    return Math.round(valeur + (cible - valeur) * t)
  })
  return `rgb(${canaux[0]} ${canaux[1]} ${canaux[2]})`
}

function busMarkerMarkup(uid: string): string {
  return '<div class="map-bus__beam"></div><div class="map-bus__ombre"><div class="map-bus__sprite"><div class="map-bus__body">'
    + '<svg class="map-bus__svg" width="40" height="104" viewBox="0 0 40 104" aria-hidden="true">'
    + '<defs>'
    + `<linearGradient id="${uid}paint" x1="0" y1="0" x2="1" y2="0">`
    + '<stop offset="0" style="stop-color:var(--bus-fonce)"/>'
    + '<stop offset=".3" style="stop-color:var(--bus-clair)"/>'
    + '<stop offset=".72" style="stop-color:var(--bus-base)"/>'
    + '<stop offset="1" style="stop-color:var(--bus-fonce)"/>'
    + '</linearGradient>'
    + `<linearGradient id="${uid}glass" x1="0" y1="0" x2="0" y2="1">`
    + '<stop offset="0" stop-color="#dbeafe"/>'
    + '<stop offset=".45" stop-color="#3b5c9e"/>'
    + '<stop offset="1" stop-color="#0f172a"/>'
    + '</linearGradient>'
    + '</defs>'
    + '<rect x="1" y="15" width="5.5" height="15" rx="2" fill="#111827"/>'
    + '<rect x="33.5" y="15" width="5.5" height="15" rx="2" fill="#111827"/>'
    + '<rect x="1" y="70" width="5.5" height="15" rx="2" fill="#111827"/>'
    + '<rect x="33.5" y="70" width="5.5" height="15" rx="2" fill="#111827"/>'
    + '<rect x="0" y="10.5" width="2.8" height="3.2" rx="1" fill="#0f172a"/>'
    + '<rect x="37.2" y="10.5" width="2.8" height="3.2" rx="1" fill="#0f172a"/>'
    + `<rect x="4.5" y="1.5" width="31" height="101" rx="10" fill="url(#${uid}paint)" stroke="var(--bus-trait)" stroke-width="1.2"/>`
    + '<rect x="6.5" y="3" width="4" height="98" rx="2" fill="#ffffff" opacity=".07"/>'
    + '<rect x="4.8" y="2" width="30.4" height="4" rx="2" fill="var(--bus-fonce)" opacity=".85"/>'
    + '<rect x="15" y="3" width="10" height="2.6" rx="1" fill="#0f172a" opacity=".45"/>'
    + '<rect x="6" y="3.2" width="6.5" height="3.2" rx="1.5" fill="#fefce8" stroke="#94a3b8" stroke-width=".4"/>'
    + '<rect x="27.5" y="3.2" width="6.5" height="3.2" rx="1.5" fill="#fefce8" stroke="#94a3b8" stroke-width=".4"/>'
    + '<rect x="17.2" y="7.2" width="5.6" height="1.8" rx=".6" fill="#f8fafc" stroke="#64748b" stroke-width=".3"/>'
    + `<rect x="8" y="10" width="24" height="12" rx="3" fill="url(#${uid}glass)"/>`
    + '<rect x="9.5" y="11.5" width="21" height="2.2" rx="1" fill="#e0f2fe" opacity=".7"/>'
    + '<path d="M11 20.5 L17 18.5" stroke="#0f172a" stroke-width=".9" stroke-linecap="round" opacity=".6"/>'
    + '<path d="M29 20.5 L23 18.5" stroke="#0f172a" stroke-width=".9" stroke-linecap="round" opacity=".6"/>'
    + '<line x1="11" y1="26" x2="11" y2="70" stroke="#0f172a" stroke-width=".8" opacity=".2"/>'
    + '<line x1="29" y1="26" x2="29" y2="70" stroke="#0f172a" stroke-width=".8" opacity=".2"/>'
    + '<line x1="9.5" y1="31" x2="30.5" y2="31" stroke="#0f172a" stroke-width=".6" opacity=".15"/>'
    + '<line x1="9.5" y1="64" x2="30.5" y2="64" stroke="#0f172a" stroke-width=".6" opacity=".15"/>'
    + '<rect x="14.5" y="34" width="11" height="13" rx="2.5" fill="var(--bus-clair)" stroke="rgba(15,23,42,.22)" stroke-width=".6"/>'
    + '<line x1="16.5" y1="37.5" x2="23.5" y2="37.5" stroke="rgba(15,23,42,.2)" stroke-width=".5"/>'
    + '<line x1="16.5" y1="40" x2="23.5" y2="40" stroke="rgba(15,23,42,.2)" stroke-width=".5"/>'
    + '<line x1="16.5" y1="42.5" x2="23.5" y2="42.5" stroke="rgba(15,23,42,.2)" stroke-width=".5"/>'
    + `<rect x="15" y="52" width="10" height="8" rx="2" fill="url(#${uid}glass)" opacity=".85"/>`
    + '<line x1="30" y1="25" x2="30" y2="71" stroke="rgba(15,23,42,.3)" stroke-width=".8"/>'
    + '<rect x="28.4" y="44" width="1.8" height="4" rx=".9" fill="rgba(15,23,42,.5)"/>'
    + '<rect x="4.6" y="58" width="3.2" height="36" fill="#f8fafc" opacity=".95"/>'
    + '<rect x="32.2" y="58" width="3.2" height="36" fill="#f8fafc" opacity=".95"/>'
    + `<rect x="8" y="80" width="24" height="10" rx="3" fill="url(#${uid}glass)"/>`
    + '<rect x="9.5" y="81.5" width="21" height="1.6" rx=".8" fill="#e0f2fe" opacity=".45"/>'
    + '<rect x="17" y="78.2" width="6" height="1.6" rx=".8" fill="#dc2626" opacity=".9"/>'
    + '<rect x="5.2" y="96.5" width="6.5" height="3.4" rx="1.2" fill="#dc2626"/>'
    + '<rect x="28.3" y="96.5" width="6.5" height="3.4" rx="1.2" fill="#dc2626"/>'
    + '<rect x="18.6" y="73.2" width="2.8" height="2.8" rx=".8" fill="#0f172a" opacity=".5"/>'
    + '<rect x="4.8" y="99.4" width="30.4" height="2.4" rx="1.2" fill="var(--bus-fonce)"/>'
    + '</svg></div></div></div>'
}

const ROADS_FILTER: FilterSpecification = [
  'match',
  ['get', 'class'],
  ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'street'],
  true,
  false,
]

function satelliteStyle(): StyleSpecification {
  return {
    version: 8,
    // Necessaire pour afficher les noms d'arrets sur le fond satellite.
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      esri: {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        attribution: '© Esri, Maxar, Earthstar Geographics',
      },
      // Memes donnees OpenStreetMap que le plan : quartiers, rues, commerces,
      // numeros de batiments, dessines en clair par-dessus l'imagerie.
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        attribution: '© OpenStreetMap contributors / OpenFreeMap',
      },
    },
    layers: [
      { id: 'satellite', type: 'raster', source: 'esri' },
      {
        id: 'sat-place-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        filter: ['all', ['!=', ['get', 'name'], ''], ['in', ['get', 'class'], ['literal', [
          'city', 'town', 'village', 'hamlet', 'suburb', 'quarter', 'neighbourhood',
          'isolated_dwelling', 'province', 'state',
        ]]]],
        layout: {
          'text-field': ['coalesce', ['get', 'name:fr'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 10, 10, 14, 12, 18, 14],
          'text-letter-spacing': 0.05,
          'text-max-width': 9,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(16, 24, 32, 0.85)',
          'text-halo-width': 1.6,
        },
      },
      {
        id: 'sat-road-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        minzoom: 13,
        filter: ['!=', ['get', 'name'], ''],
        layout: {
          'text-field': ['coalesce', ['get', 'name:fr'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'symbol-placement': 'line',
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 9, 17, 12],
          'text-max-width': 10,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(16, 24, 32, 0.85)',
          'text-halo-width': 1.3,
        },
      },
      {
        id: 'sat-poi-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'poi',
        minzoom: 14.5,
        filter: ['all', ['!=', ['get', 'name'], ''], ['!=', ['get', 'class'], 'bus_stop']],
        layout: {
          'text-field': ['coalesce', ['get', 'name:fr'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14.5, 10, 18, 12.5],
          'text-max-width': 8,
          'text-anchor': 'top',
          'text-offset': [0, 0.3],
          'text-padding': 2,
          'text-optional': true,
        },
        paint: {
          'text-color': '#ffe9a8',
          'text-halo-color': 'rgba(16, 24, 32, 0.9)',
          'text-halo-width': 1.4,
        },
      },
      {
        id: 'sat-house-numbers',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'housenumber',
        minzoom: 16,
        layout: {
          'text-field': ['get', 'housenumber'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 9,
          'text-padding': 2,
          'text-optional': true,
        },
        paint: {
          'text-color': '#f1f5f9',
          'text-halo-color': 'rgba(16, 24, 32, 0.85)',
          'text-halo-width': 1,
        },
      },
    ],
  }
}

function styleFor(
  basemap: MapCanvasProps['basemap'],
  night: boolean,
): string | StyleSpecification | Promise<StyleSpecification> {
  if (basemap === 'satellite') return satelliteStyle()
  return night ? nightStyle() : STYLE_DAY
}

/**
 * Relief reel : modele d'elevation (tuiles Terrarium Mapzen/AWS) + ombrage.
 * La carte se deforme alors en 3D et suit le relief du terrain.
 */
function installTerrain(map: MapLibreMap, actif: boolean) {
  if (!actif) {
    if (map.getTerrain()) map.setTerrain(null)
    removeLayer(map, 'relief')
    if (map.getSource('terrain-ombrage')) map.removeSource('terrain-ombrage')
    return
  }
  const tuiles = ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png']
  if (!map.getSource('terrain-dem')) {
    map.addSource('terrain-dem', {
      type: 'raster-dem',
      tiles: [...tuiles],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
      attribution: 'Relief © Mapzen / AWS Terrain Tiles',
    })
  }
  // Source dediee a l'ombrage : terrain et hillshade sur la meme source
  // declenchent un avertissement MapLibre.
  if (!map.getSource('terrain-ombrage')) {
    map.addSource('terrain-ombrage', {
      type: 'raster-dem',
      tiles: [...tuiles],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
    })
  }
  map.setTerrain({ source: 'terrain-dem', exaggeration: 1.5 });
  // A plat, la deformation du terrain ne se voit pas : l'ombrage des pentes
  // rend le relief lisible sur la carte 2D. Place sous les etiquettes.
  if (!map.getLayer('relief')) {
    const premiereEtiquette = (map.getStyle()?.layers ?? []).find((couche) => couche.type === 'symbol')
    map.addLayer({
      id: 'relief',
      type: 'hillshade',
      source: 'terrain-ombrage',
      paint: {
        'hillshade-illumination-anchor': 'map',
        'hillshade-exaggeration': 0.35,
      },
    }, premiereEtiquette?.id)
  }
}

/** Retire une couche et sa source si elles existent. */
function removeLayer(map: MapLibreMap, id: string) {
  if (map.getLayer(id)) map.removeLayer(id)
}

/**
 * N'execute une modification de style que lorsque celui-ci est pret.
 *
 * Sinon MapLibre leve "Style is not done loading" (par exemple quand on bascule
 * 2D/3D pendant le chargement) : l'exception remonte d'un effet React et demont
 * toute l'application, pas seulement la carte.
 */
function whenStyleReady(map: MapLibreMap, run: () => void) {
  const execute = () => {
    try {
      run()
    } catch (error) {
      // Carte demontee entre l'ecoute et l'execution : rien a faire.
      if (!map.getStyle()) return
      console.error('[carte] mise a jour du style impossible', error)
    }
  }
  if (map.isStyleLoaded()) {
    execute()
    return
  }
  map.once('style.load', execute)
}

function applyDecorations(map: MapLibreMap, props: MapCanvasProps) {
  const { basemap, night, viewMode } = props
  const layers = map.getStyle()?.layers ?? []
  const hasRoads = layers.some((layer) => 'source-layer' in layer && layer['source-layer'] === 'transportation')
  const hasBuildings = layers.some((layer) => 'source-layer' in layer && layer['source-layer'] === 'building')

  // Batiments en relief (mode 3D sur le fond vectoriel).
  if (basemap === 'plan' && viewMode === '3d' && hasBuildings) {
    if (!map.getLayer('bati-3d')) {
      map.addLayer({
        id: 'bati-3d',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-extrusion-color': night ? '#22303f' : '#dfe6ef',
          // Les tuiles OpenFreeMap exposent ces proprietes a null : sans la
          // conversion `number`, MapLibre signale "Expected value to be of type
          // number, but found null instead" pour chaque valeur nulle. La
          // conversion renvoie null et `coalesce` prend alors le repli, donc le
          // rendu est identique a avant.
          'fill-extrusion-height': [
            'coalesce',
            ['number', ['get', 'render_height']],
            ['number', ['get', 'height']],
            8,
          ],
          'fill-extrusion-base': [
            'coalesce',
            ['number', ['get', 'render_min_height']],
            0,
          ],
          'fill-extrusion-opacity': night ? 0.85 : 0.7,
        },
      })
    }
  } else {
    removeLayer(map, 'bati-3d')
  }

  // La nuit : routes qui s'illuminent + lampadaires le long des voies.
  if (basemap === 'plan' && night && hasRoads) {
    if (!map.getLayer('routes-eclairees')) {
      map.addLayer({
        id: 'routes-eclairees',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ROADS_FILTER,
        paint: {
          'line-color': '#f5b25a',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 14, 3.5, 18, 8],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 10, 2, 16, 8, 18, 14],
          'line-opacity': 0.55,
        },
      })
    }
    if (!map.getLayer('lampadaires')) {
      map.addLayer({
        id: 'lampadaires',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ROADS_FILTER,
        minzoom: 13,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 13, 90, 17, 45],
          'text-field': '•',
          // Police presente dans les styles OpenFreeMap (sinon les glyphes manquent).
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 8, 18, 16],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
          'text-rotation-alignment': 'viewport',
        },
        paint: {
          'text-color': '#ffe6b8',
          'text-halo-color': '#ffb454',
          'text-halo-width': 2.4,
          'text-halo-blur': 1.2,
        },
      })
    }
  } else {
    removeLayer(map, 'lampadaires')
    removeLayer(map, 'routes-eclairees')
  }

  // Traces et points au-dessus des batiments 3D (lisibilite en navigation).
  const layerIds = ['trajets-casing', 'trajets', 'points-halo', 'points', 'points-selected', 'points-labels', 'points-arrets']
  for (const id of layerIds) {
    if (map.getLayer(id)) map.moveLayer(id)
  }

  installTerrain(map, Boolean(props.terrain))
}

function installLineLayers(map: MapLibreMap) {
  if (!map.getSource('trajets')) {
    map.addSource('trajets', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    })
  }
  if (!map.getLayer('trajets-casing')) {
    map.addLayer({
      id: 'trajets-casing',
      type: 'line',
      source: 'trajets',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': 9,
        'line-opacity': 0.8,
      },
    })
  }
  if (!map.getLayer('trajets')) {
    map.addLayer({
      id: 'trajets',
      type: 'line',
      source: 'trajets',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 5,
        'line-opacity': 0.95,
      },
    })
  }
}

/** Contour de la commune d'Antsirabe I, avec extérieur atténué. */
function installCommuneBoundary(map: MapLibreMap, night: boolean) {
  if (!map.getSource('commune-limite')) {
    map.addSource('commune-limite', { type: 'geojson', data: COMMUNE_ANTSIRABE_1 })
  }
  if (!map.getSource('commune-masque')) {
    map.addSource('commune-masque', { type: 'geojson', data: MASQUE_EXTERIEUR })
  }
  if (!map.getLayer('commune-masque')) {
    map.addLayer({
      id: 'commune-masque',
      type: 'fill',
      source: 'commune-masque',
      paint: {
        'fill-color': night ? '#04090f' : '#ffffff',
        'fill-opacity': night ? 0.72 : 0.5,
      },
    })
  }
  if (!map.getLayer('commune-casing')) {
    map.addLayer({
      id: 'commune-casing',
      type: 'line',
      source: 'commune-limite',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': night ? '#0b1624' : '#ffffff',
        'line-width': 6,
        'line-opacity': 0.85,
      },
    })
  }
  if (!map.getLayer('commune-limite')) {
    map.addLayer({
      id: 'commune-limite',
      type: 'line',
      source: 'commune-limite',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': night ? '#f5b25a' : '#e8590c',
        'line-width': 2.5,
        'line-dasharray': [4, 2],
      },
    })
  }
}

/** Pictogramme d'arret de bus, dessine une fois par carte (aucune image externe). */
function stopIconData(color = '#173a2e'): { data: ImageData; pixelRatio: number } {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)
  // Pointe du panneau (ancre en bas, sur la position exacte de l'arret).
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(size / 2 - 6, size - 26)
  ctx.lineTo(size / 2 + 6, size - 26)
  ctx.lineTo(size / 2, size - 8)
  ctx.closePath()
  ctx.fill()
  // Disque du panneau.
  ctx.beginPath()
  ctx.arc(size / 2, size / 2 - 8, 20, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = '#ffffff'
  ctx.stroke()
  // Silhouette de bus.
  const bodyX = size / 2 - 11
  const bodyY = size / 2 - 17
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(bodyX, bodyY, 22, 17, 3)
  ctx.fill()
  ctx.fillStyle = color
  ctx.fillRect(bodyX + 3, bodyY + 3, 7, 5)
  ctx.fillRect(bodyX + 12, bodyY + 3, 7, 5)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(bodyX + 6, bodyY + 19, 3, 0, Math.PI * 2)
  ctx.arc(bodyX + 16, bodyY + 19, 3, 0, Math.PI * 2)
  ctx.fill()
  return { data: ctx.getImageData(0, 0, size, size), pixelRatio: 2 }
}

/** Pin de carte (bulle arrondie + pointe) : photo ou silhouette du contrôleur. */
const PIN = { width: 116, height: 156, cx: 58, cy: 60, radius: 46, tipY: 146 }

function tracePin(ctx: CanvasRenderingContext2D) {
  const { cx, cy, radius, tipY } = PIN
  ctx.beginPath()
  ctx.moveTo(cx, tipY)
  ctx.bezierCurveTo(cx - 26, cy + 42, cx - radius, cy + 26, cx - radius, cy)
  ctx.arc(cx, cy, radius, Math.PI, 0, false)
  ctx.bezierCurveTo(cx + radius, cy + 26, cx + 26, cy + 42, cx, tipY)
  ctx.closePath()
}

function pinCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = PIN.width
  canvas.height = PIN.height
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, PIN.width, PIN.height)
  ctx.save()
  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)'
  ctx.shadowBlur = 10
  ctx.shadowOffsetY = 3
  tracePin(ctx)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.restore()
  tracePin(ctx)
  ctx.lineWidth = 3
  ctx.strokeStyle = '#cbd5e1'
  ctx.stroke()
  return { canvas, ctx }
}

/** Repli quand le contrôleur n'a pas de photo : pin vert, silhouette blanche. */
function controllerIconData(): { data: ImageData; pixelRatio: number } {
  const { ctx } = pinCanvas()
  const { cx, cy } = PIN
  ctx.beginPath()
  ctx.arc(cx, cy, 35, 0, Math.PI * 2)
  ctx.fillStyle = '#059669'
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = '#ffffff'
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(cx, cy - 6, 11, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cx, cy + 26, 20, Math.PI, Math.PI * 2)
  ctx.fill()
  return { data: ctx.getImageData(0, 0, PIN.width, PIN.height), pixelRatio: 2 }
}

/** Pin avec la photo du contrôleur dans le cercle central (anneau vert). */
function controllerPhotoIconData(image: HTMLImageElement): { data: ImageData; pixelRatio: number } {
  const { ctx } = pinCanvas()
  const { cx, cy } = PIN
  ctx.beginPath()
  ctx.arc(cx, cy, 37, 0, Math.PI * 2)
  ctx.fillStyle = '#059669'
  ctx.fill()
  const rayonPhoto = 33
  const cote = rayonPhoto * 2
  const largeur = image.naturalWidth || image.width || 1
  const hauteur = image.naturalHeight || image.height || 1
  const echelle = Math.max(cote / largeur, cote / hauteur)
  const dessineLargeur = largeur * echelle
  const dessineHauteur = hauteur * echelle
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, rayonPhoto, 0, Math.PI * 2)
  ctx.clip()
  ctx.drawImage(image, cx - dessineLargeur / 2, cy - dessineHauteur / 2, dessineLargeur, dessineHauteur)
  ctx.restore()
  return { data: ctx.getImageData(0, 0, PIN.width, PIN.height), pixelRatio: 2 }
}

const controllerPhotoIconId = (key: string) => `controller-photo-${key}`
const photosEnCours = new WeakMap<MapLibreMap, Set<string>>()
const photosEchouees = new WeakMap<MapLibreMap, Set<string>>()

/** Charge les photos des contrôleurs en arrière-plan puis rafraîchit les pastilles. */
function ensureControllerPhotos(map: MapLibreMap, props: MapCanvasProps) {
  let enCours = photosEnCours.get(map)
  if (!enCours) {
    enCours = new Set<string>()
    photosEnCours.set(map, enCours)
  }
  let echouees = photosEchouees.get(map)
  if (!echouees) {
    echouees = new Set<string>()
    photosEchouees.set(map, echouees)
  }
  for (const point of props.points) {
    if (point.kind !== 'controller' || !point.photo) continue
    const iconId = controllerPhotoIconId(point.key)
    if (map.hasImage(iconId) || enCours.has(iconId) || echouees.has(iconId)) continue
    enCours.add(iconId)
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      enCours?.delete(iconId)
      if (!map.getSource('points')) return
      try {
        const icon = controllerPhotoIconData(image)
        if (!map.hasImage(iconId)) map.addImage(iconId, icon.data, { pixelRatio: icon.pixelRatio })
        updatePoints(map, props)
      } catch {
        // Style en cours de rechargement : la prochaine mise a jour reessaiera.
      }
    }
    image.onerror = () => {
      enCours?.delete(iconId)
      echouees?.add(iconId)
    }
    image.src = point.photo
  }
}

function ensureStopIcons(map: MapLibreMap, props: MapCanvasProps) {
  for (const point of props.points) {
    if (point.kind !== 'arret') continue
    const color = /^#[0-9a-f]{3,8}$/i.test(point.color) ? point.color : '#2563eb'
    const id = `arret-icon-${color}`
    if (map.hasImage(id)) continue
    const icon = stopIconData(color)
    map.addImage(id, icon.data, { pixelRatio: icon.pixelRatio })
  }
}

function installPointLayers(map: MapLibreMap) {
  if (!map.getSource('points')) {
    map.addSource('points', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    })
  }
  if (!map.hasImage('arret-icon')) {
    const icon = stopIconData()
    map.addImage('arret-icon', icon.data, { pixelRatio: icon.pixelRatio })
  }
  if (!map.hasImage('controller-icon')) {
    const icon = controllerIconData()
    map.addImage('controller-icon', icon.data, { pixelRatio: icon.pixelRatio })
  }
  if (!map.getLayer('points-halo')) {
    map.addLayer({
      id: 'points-halo',
      type: 'circle',
      source: 'points',
      filter: ['all', ['!=', ['get', 'kind'], 'arret'], ['!=', ['get', 'kind'], 'controller']],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 8, 16, 22],
        'circle-color': ['get', 'color'],
        'circle-opacity': 0.25,
        'circle-blur': 1,
      },
    })
  }
  if (!map.getLayer('points')) {
    map.addLayer({
      id: 'points',
      type: 'circle',
      source: 'points',
      filter: ['all', ['!=', ['get', 'kind'], 'arret'], ['!=', ['get', 'kind'], 'controller']],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 16, 8],
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.5,
      },
    })
  }
  if (!map.getLayer('points-selected')) {
    map.addLayer({
      id: 'points-selected',
      type: 'circle',
      source: 'points',
      filter: ['==', ['get', 'key'], ''],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 8, 16, 14],
        'circle-color': 'transparent',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 3,
      },
    })
  }
  // Controleurs connectes : halo vert + pastille photo (repli icone agent).
  if (!map.getLayer('points-controllers-halo')) {
    map.addLayer({
      id: 'points-controllers-halo',
      type: 'circle',
      source: 'points',
      filter: ['==', ['get', 'kind'], 'controller'],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 12, 16, 26],
        'circle-color': '#059669',
        'circle-opacity': 0.18,
        'circle-blur': 1,
      },
    })
  }
  if (!map.getLayer('points-controllers')) {
    map.addLayer({
      id: 'points-controllers',
      type: 'symbol',
      source: 'points',
      filter: ['==', ['get', 'kind'], 'controller'],
      layout: {
        'icon-image': ['coalesce', ['get', 'icon'], 'controller-icon'],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 16, 1.05],
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    })
  }
  // Arrets : pictogramme de panneau + nom toujours affiche.
  if (!map.getLayer('points-arrets')) {
    map.addLayer({
      id: 'points-arrets',
      type: 'symbol',
      source: 'points',
      filter: ['==', ['get', 'kind'], 'arret'],
      layout: {
        'icon-image': ['concat', 'arret-icon-', ['coalesce', ['get', 'color'], '#2563eb']],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.55, 16, 0.85],
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    })
  }
  if (!map.getLayer('points-labels-arrets')) {
    map.addLayer({
      id: 'points-labels-arrets',
      type: 'symbol',
      source: 'points',
      filter: ['==', ['get', 'kind'], 'arret'],
      minzoom: 10,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 10, 16, 12.5],
        'text-offset': [0, 0.4],
        'text-anchor': 'top',
        'text-allow-overlap': false,
        'text-optional': true,
        'text-padding': 2,
      },
      paint: {
        'text-color': '#173a2e',
        'text-halo-color': '#ffffff',
        'text-halo-width': 1.8,
      },
    })
  }
  if (!map.getLayer('points-labels')) {
    map.addLayer({
      id: 'points-labels',
      type: 'symbol',
      source: 'points',
      filter: ['all', ['!=', ['get', 'kind'], 'arret'], ['!=', ['get', 'kind'], 'controller']],
      minzoom: 14,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 11,
        'text-offset': [0, 1.4],
        'text-anchor': 'top',
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': '#ffffff',
        'text-halo-color': 'rgba(12,20,28,0.85)',
        'text-halo-width': 1.4,
      },
    })
  }
  // Contrôleurs : le nom reste lisible quel que soit le zoom, au-dessus du pin.
  if (!map.getLayer('points-controllers-labels')) {
    map.addLayer({
      id: 'points-controllers-labels',
      type: 'symbol',
      source: 'points',
      filter: ['==', ['get', 'kind'], 'controller'],
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 16, 12.5],
        'text-offset': [0, -6.6],
        'text-anchor': 'bottom',
        'text-allow-overlap': true,
        'text-optional': false,
        'text-padding': 2,
      },
      paint: {
        'text-color': '#ffffff',
        'text-halo-color': 'rgba(6,78,59,0.92)',
        'text-halo-width': 1.7,
      },
    })
  }
}

/**
 * Libelles complementaires du fond vectoriel : commerces/services (station
 * service, banque, ecole...) et numeros de batiments, comme sur Google Maps.
 * Ignore le fond satellite (imagerie + libelles raster CARTO).
 */
function installMapLabels(map: MapLibreMap) {
  // Le fond satellite porte deja ses propres libelles clairs.
  if (!map.getSource('openmaptiles') || map.getLayer('satellite')) return
  if (!map.getLayer('poi-labels')) {
    map.addLayer({
      id: 'poi-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'poi',
      minzoom: 14.5,
      filter: ['all', ['!=', ['get', 'name'], ''], ['!=', ['get', 'class'], 'bus_stop']],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14.5, 10, 18, 12],
        'text-max-width': 8,
        'text-anchor': 'top',
        'text-offset': [0, 0.2],
        'text-padding': 2,
        'text-optional': true,
      },
      paint: {
        'text-color': '#3f4a5a',
        'text-halo-color': 'rgba(255, 255, 255, 0.92)',
        'text-halo-width': 1.2,
      },
    })
  }
  if (!map.getLayer('house-numbers')) {
    map.addLayer({
      id: 'house-numbers',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'housenumber',
      minzoom: 16,
      layout: {
        'text-field': ['get', 'housenumber'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 9.5,
        'text-padding': 2,
        'text-optional': true,
      },
      paint: {
        'text-color': '#5b6572',
        'text-halo-color': 'rgba(255, 255, 255, 0.9)',
        'text-halo-width': 1,
      },
    })
  }
}

export default function MapCanvas(props: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markerRef = useRef<Marker | null>(null)
  const markerElementRef = useRef<HTMLDivElement | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props

  useEffect(() => {
    const container = containerRef.current
    if (!container || mapRef.current) return
    let disposed = false
    let map: MapLibreMap | null = null

    const start = async () => {
      // Le style de nuit est construit a partir du style clair : il faut
      // attendre sa resolution avant de creer la carte.
      const style = await styleFor(props.basemap, props.night)
      if (disposed) return
      const instance = new MapLibreMap({
        container,
        style,
        center: [props.center.longitude, props.center.latitude],
        zoom: props.zoom,
        maxBounds: COMMUNE_BOUNDS,
        attributionControl: false,
        pitchWithRotate: false,
        dragRotate: false,
      })
      map = instance
      mapRef.current = instance
      instance.getCanvas().setAttribute('aria-label', propsRef.current.mapLabel ?? 'Carte')
      if (propsRef.current.viewMode === '3d') instance.jumpTo({ pitch: 55 })

      let dernierClicPoint = 0
      instance.on('load', () => {
        installCommuneBoundary(instance, propsRef.current.night)
        installLineLayers(instance)
        installMapLabels(instance)
        installPointLayers(instance)
        applyDecorations(instance, propsRef.current)
        updateLines(instance, propsRef.current)
        updatePoints(instance, propsRef.current)
        updateSelected(instance, propsRef.current.selectedKey)
      })
      instance.on('click', 'points', (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0]
        if (feature && typeof feature.properties?.key === 'string') {
          dernierClicPoint = Date.now()
          propsRef.current.onSelect(feature.properties.key)
        }
      })
      // La pastille et son nom ouvrent le profil de l'agent.
      const ouvrirAgent = (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0]
        if (feature && typeof feature.properties?.key === 'string') {
          dernierClicPoint = Date.now()
          propsRef.current.onSelect(feature.properties.key)
        }
      }
      instance.on('click', 'points-controllers', ouvrirAgent)
      instance.on('click', 'points-controllers-labels', ouvrirAgent)
      instance.on('click', (event) => {
        if (!propsRef.current.onMapClick) return
        if (Date.now() - dernierClicPoint < 300) return
        propsRef.current.onMapClick({
          latitude: event.lngLat.lat,
          longitude: event.lngLat.lng,
        })
      })
      // Glisser un point : la carte ne se deplace pas pendant le geste.
      let pointGlisse: string | null = null
      const pendantGlisser = (event: MapMouseEvent) => {
        if (!pointGlisse) return
        propsRef.current.onPointDrag?.(pointGlisse, { latitude: event.lngLat.lat, longitude: event.lngLat.lng })
      }
      const terminerGlisser = (lat: number, lng: number) => {
        if (!pointGlisse) return
        const key = pointGlisse
        pointGlisse = null
        instance.dragPan.enable()
        instance.getCanvas().style.cursor = ''
        instance.off('mousemove', pendantGlisser)
        instance.off('mouseup', finGlisser)
        window.removeEventListener('mouseup', finGlisserEcran)
        dernierClicPoint = Date.now()
        propsRef.current.onPointDragEnd?.(key, { latitude: lat, longitude: lng })
      }
      const finGlisser = (event: MapMouseEvent) => {
        terminerGlisser(event.lngLat.lat, event.lngLat.lng)
      }
      // Relachement hors de la carte : on termine quand meme le geste.
      const finGlisserEcran = (event: MouseEvent) => {
        if (!pointGlisse) return
        const lngLat = instance.unproject([event.clientX, event.clientY])
        terminerGlisser(lngLat.lat, lngLat.lng)
      }
      const debutGlisser = (event: MapLayerMouseEvent) => {
        const key = event.features?.[0]?.properties?.key
        if (typeof key !== 'string' || !propsRef.current.onPointDrag) return
        event.preventDefault()
        pointGlisse = key
        dernierClicPoint = Date.now()
        instance.dragPan.disable()
        instance.getCanvas().style.cursor = 'grabbing'
        instance.on('mousemove', pendantGlisser)
        instance.on('mouseup', finGlisser)
        window.addEventListener('mouseup', finGlisserEcran)
      }
      instance.on('mousedown', 'points', debutGlisser)
      instance.on('mousedown', 'points-arrets', debutGlisser)
      instance.on('error', (event) => {
        console.error('[carte] erreur MapLibre', event.error)
      })
      instance.on('mouseenter', 'points', () => { instance.getCanvas().style.cursor = 'pointer' })
      instance.on('mouseleave', 'points', () => { instance.getCanvas().style.cursor = '' })
      instance.on('mouseenter', 'points-controllers', () => { instance.getCanvas().style.cursor = 'pointer' })
      instance.on('mouseleave', 'points-controllers', () => { instance.getCanvas().style.cursor = '' })
      instance.on('mouseenter', 'points-controllers-labels', () => { instance.getCanvas().style.cursor = 'pointer' })
      instance.on('mouseleave', 'points-controllers-labels', () => { instance.getCanvas().style.cursor = '' })
      instance.on('moveend', () => {
        const center = instance.getCenter()
        propsRef.current.onMove({ latitude: center.lat, longitude: center.lng }, instance.getZoom())
      })
    }

    void start()

    return () => {
      disposed = true
      map?.remove()
      mapRef.current = null
    }
    // La carte est creee une seule fois ; les changements passent par les effets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Fond de carte et heure : nouveau style, puis remise en place des couches
  // une fois le style completement charge (style.load, pas styledata).
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    let cancelled = false
    const apply = async () => {
      const style = await styleFor(props.basemap, props.night)
      if (cancelled) return
      let reinstalled = false
      const reinstall = () => {
        if (reinstalled) return
        reinstalled = true
        installCommuneBoundary(map, props.night)
        installLineLayers(map)
        installMapLabels(map)
        installPointLayers(map)
        applyDecorations(map, propsRef.current)
        updateLines(map, propsRef.current)
        updatePoints(map, propsRef.current)
        updateSelected(map, propsRef.current.selectedKey)
      }
      // L'ecouteur doit exister avant setStyle : un style objet peut se charger
      // de facon synchrone et emettre style.load immediatement.
      map.once('style.load', reinstall)
      map.setStyle(style)
      map.once('idle', reinstall)
    }
    void apply()
    return () => { cancelled = true }
  }, [props.basemap, props.night])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    whenStyleReady(map, () => {
      applyDecorations(map, propsRef.current)
      map.easeTo({ pitch: props.viewMode === '3d' ? 55 : 0, duration: 600 })
    })
  }, [props.viewMode])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    whenStyleReady(map, () => installTerrain(map, Boolean(props.terrain)))
  }, [props.terrain])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    updatePoints(map, propsRef.current)
  }, [props.points])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    updateLines(map, propsRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.lines])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    updateSelected(map, props.selectedKey)
  }, [props.selectedKey])

  // Camera de navigation : zoom maximal, vue inclinee, orientation du bus.
  useEffect(() => {
    const map = mapRef.current
    const focus = props.focus
    if (!map || !focus) return
    map.jumpTo({
      center: [focus.longitude, focus.latitude],
      zoom: focus.zoom,
      pitch: focus.pitch,
      bearing: focus.bearing,
    })
  }, [props.focus])

  // Bus simule : marqueur HTML (le faisceau des phares est dessine en CSS).
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const vehicule = props.vehicle
    if (!vehicule) {
      markerRef.current?.remove()
      markerRef.current = null
      markerElementRef.current = null
      return
    }
    if (!markerRef.current) {
      const element = document.createElement('div')
      element.className = 'map-bus'
      element.innerHTML = busMarkerMarkup(`mapBus${++busMarkerSeq}`)
      markerRef.current = new Marker({ element, anchor: 'center' })
        .setLngLat([vehicule.longitude, vehicule.latitude])
        .addTo(map)
      markerElementRef.current = element
    } else {
      markerRef.current.setLngLat([vehicule.longitude, vehicule.latitude])
    }
    if (props.follow) {
      map.jumpTo({
        center: [vehicule.longitude, vehicule.latitude],
        bearing: vehicule.bearing,
      })
    }
    const element = markerElementRef.current
    if (!element) return
    element.classList.toggle('is-night', vehicule.headlights)
    const base = props.vehicleColor && /^#[0-9a-fA-F]{6}$/.test(props.vehicleColor)
      ? props.vehicleColor
      : '#2563eb'
    element.style.setProperty('--bus-base', base)
    element.style.setProperty('--bus-clair', melangeTeinte(base, 0.5))
    element.style.setProperty('--bus-fonce', melangeTeinte(base, -0.45))
    element.style.setProperty('--bus-trait', melangeTeinte(base, -0.7))
    const sprite = element.querySelector('.map-bus__sprite') as HTMLElement | null
    const body = element.querySelector('.map-bus__body') as HTMLElement | null
    const beam = element.querySelector('.map-bus__beam') as HTMLElement | null
    // Le vehicule suit l'echelle de la carte (taille de route) et s'aplatit
    // avec l'inclinaison pour paraitre pose sur la chaussee.
    const habiller = () => {
      const zoom = map.getZoom()
      const aplat = Math.max(0.4, Math.cos((map.getPitch() * Math.PI) / 180))
      const echelle = Math.min(1.25, Math.max(0.16, 0.42 * Math.pow(2, zoom - 18)))
      if (sprite) sprite.style.transform = `scale(${echelle.toFixed(3)})`
      if (body) body.style.transform = `scaleY(${aplat.toFixed(3)}) rotate(${vehicule.bearing}deg)`
      if (beam) {
        const proportion = echelle / 0.42
        beam.style.width = `${(130 * proportion).toFixed(1)}px`
        beam.style.height = `${(130 * proportion).toFixed(1)}px`
        beam.style.transform = `translate(-50%, calc(-100% - ${(46 * proportion).toFixed(1)}px)) rotate(${vehicule.bearing}deg)`
      }
    }
    habiller()
    map.on('zoom', habiller)
    map.on('pitch', habiller)
    return () => {
      map.off('zoom', habiller)
      map.off('pitch', habiller)
    }
  }, [props.vehicle, props.follow, props.vehicleColor])

  // Libelle accessible de la carte, mis a jour avec la langue de l'interface.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !props.mapLabel) return
    map.getCanvas().setAttribute('aria-label', props.mapLabel)
  }, [props.mapLabel])

  // Recentrage demande par la page (selection dans la liste, actualisation).
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const current = map.getCenter()
    const moved = Math.abs(current.lat - props.center.latitude) > 1e-6
      || Math.abs(current.lng - props.center.longitude) > 1e-6
    if (moved) {
      map.easeTo({ center: [props.center.longitude, props.center.latitude], duration: 500 })
    }
  }, [props.center])

  return (
    <>
      <div ref={containerRef} className="map-page__canvas" />
      <div className="map-page__zoom" role="group" aria-label={props.zoomLabels?.group ?? 'Zoom de la carte'}>
        <button type="button" aria-label={props.zoomLabels?.zoomIn ?? 'Zoom avant'} onClick={() => mapRef.current?.zoomIn()}>+</button>
        <button type="button" aria-label={props.zoomLabels?.zoomOut ?? 'Zoom arrière'} onClick={() => mapRef.current?.zoomOut()}>−</button>
      </div>
      <div className="map-page__attribution">
        ©&nbsp;
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
        &nbsp;·&nbsp;
        <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>
        &nbsp;·&nbsp;Imagerie © Esri
      </div>
    </>
  )
}

function updatePoints(map: MapLibreMap, props: MapCanvasProps) {
  const source = map.getSource('points') as GeoJSONSource | undefined
  if (!source) return
  ensureStopIcons(map, props)
  ensureControllerPhotos(map, props)
  source.setData({
    type: 'FeatureCollection',
    features: props.points.map((point) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [point.longitude, point.latitude] },
      properties: {
        key: point.key,
        label: point.label,
        kind: point.kind,
        color: point.color,
        ...(point.kind === 'controller' && map.hasImage(controllerPhotoIconId(point.key))
          ? { icon: controllerPhotoIconId(point.key) }
          : {}),
      },
    })),
  })
}

function updateLines(map: MapLibreMap, props: MapCanvasProps) {
  const source = map.getSource('trajets') as GeoJSONSource | undefined
  if (!source) return
  source.setData({
    type: 'FeatureCollection',
    features: (props.lines ?? [])
      .filter((line) => line.points.length > 1)
      .map((line) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'LineString' as const,
          coordinates: line.points.map((point) => [point.longitude, point.latitude]),
        },
        properties: { key: line.key, color: line.color },
      })),
  })
}

function updateSelected(map: MapLibreMap, selectedKey: string) {
  if (!map.getLayer('points-selected')) return
  map.setFilter('points-selected', ['==', ['get', 'key'], selectedKey])
}
