import { izApi } from './api'

/** File d'attente des scans faits sans réseau (stockée dans le navigateur). */
export type ScanEnAttente = { data: Record<string, unknown>; at: number }

const CLE = 'izotra-scans-attente'

export function scansEnAttente(): ScanEnAttente[] {
  try {
    const brut = localStorage.getItem(CLE)
    const liste = brut ? JSON.parse(brut) : []
    return Array.isArray(liste) ? liste as ScanEnAttente[] : []
  } catch {
    return []
  }
}

function enregistrer(liste: ScanEnAttente[]) {
  try {
    localStorage.setItem(CLE, JSON.stringify(liste))
  } catch {
    /* stockage plein ou indisponible */
  }
}

export function ajouterScan(data: Record<string, unknown>) {
  const liste = scansEnAttente()
  liste.push({ data, at: Date.now() })
  enregistrer(liste.slice(-100))
}

/** Rejoue les scans en attente quand le réseau revient. */
export async function viderScansEnAttente(onEnvoye?: (nombre: number) => void): Promise<number> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0
  const liste = scansEnAttente()
  if (!liste.length) return 0
  const restants: ScanEnAttente[] = []
  let envoyes = 0
  for (const item of liste) {
    try {
      await izApi.scan(item.data)
      envoyes++
    } catch (error) {
      const status = (error as { status?: number }).status
      // Erreur réseau : on garde le scan pour plus tard. Erreur serveur : on abandonne.
      if (status === 0) restants.push(item)
    }
  }
  enregistrer(restants)
  if (envoyes) onEnvoye?.(envoyes)
  return envoyes
}
