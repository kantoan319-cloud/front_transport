import type { ReactElement } from 'react'

export interface Vue3DArret {
  ordre?: number
  nom?: string
  position: [number, number]
  retour?: boolean
}

export interface Vue3DProps {
  titre: string
  resume?: string
  positions?: [number, number][]
  positionsRetour?: [number, number][]
  arrets?: Vue3DArret[]
  lieux?: unknown[] | null
  rayonM?: number
  couleur?: string
  onFermer: () => void
  configuration?: Record<string, unknown> | null
  chargerConfiguration?: ((signal: AbortSignal) => Promise<unknown>) | null
  urlApi?: string
  langue?: 'fr' | 'mg'
  textes?: Record<string, unknown> | null
  demarrerSimulation?: boolean
}

export function configurationPublique(positions?: [number, number][]): Record<string, unknown>

export const Vue3DScenario: (props: Vue3DProps) => ReactElement
declare const defaultExport: (props: Vue3DProps) => ReactElement
export default defaultExport
