import { Suspense, lazy } from 'react'
import type { MapCanvasProps } from '../MapCanvas'

const MapCanvas = lazy(() => import('../MapCanvas'))

/** MapLibre est chargé à la demande : la carte n'alourdit plus le bundle initial. */
export default function LazyMap(props: MapCanvasProps) {
  return (
    <Suspense fallback={<div className="iz-map-fallback" aria-hidden="true" />}>
      <MapCanvas {...props} />
    </Suspense>
  )
}
