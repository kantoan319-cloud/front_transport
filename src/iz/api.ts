export type IZRecord = Record<string, any>

export interface IZUser {
  id: string | number
  firstName?: string
  lastName?: string
  nom?: string
  prenom?: string
  email: string
  role?: string
  telephone?: string | null
  cin?: string | null
  fonction?: string | null
  matricule?: string | null
  photoIdentite?: string | null
  profilComplet?: boolean
}

export interface IZAgentProfile {
  nom?: string | null
  prenom?: string | null
  email?: string | null
  telephone?: string | null
  cin?: string | null
  fonction?: string | null
  matricule?: string | null
  photoIdentite?: string | null
}

export type IZAccountRole = 'admin' | 'controleur' | 'superadmin'

export interface IZCreateUser {
  nom: string
  prenom?: string
  email: string
  motDePasse: string
  telephone?: string
  role: IZAccountRole
  cin?: string
  fonction?: string
  matricule?: string
  photoIdentite?: string | null
}

export interface IZUserPassword {
  id: number
  email: string
  role: string
  motDePasse: string | null
  disponible: boolean
}

/** Position partagée par un contrôleur connecté. */
export interface IZControllerPosition {
  id: number | string
  nom?: string | null
  prenom?: string | null
  email?: string | null
  role?: string | null
  latitude: number
  longitude: number
  accuracy?: number | null
  updatedAt?: string | null
  photoDisponible?: boolean
}

export interface VehicleQuery {
  q?: string
  cooperative?: string
  ligne?: string
  statut?: string
  page?: number
  limit?: number
}

export class IZApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'IZApiError'
    this.status = status
  }
}

const BASE = `${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')}/api`

function queryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

// Une requete qui n'aboutit pas doit le dire : sans ce garde-fou, un signalement
// reste bloque sur un bouton desactive quand la base repond en plusieurs dizaines
// de secondes (Neon en HTTPS, avec ses reprises).
// 60 s : la base HTTPS repond parfois en plusieurs dizaines de secondes ;
// au-dela, mieux vaut un message qu'un bouton bloque indefiniment.
const TIMEOUT_MS = 60_000

// AbortSignal.timeout n'existe pas sur les anciens navigateurs (WebView Android
// avant Chrome 103, Safari avant 16). Sans ce repli, l'appel fetch echoue avant
// de partir et l'utilisateur voit « impossible de contacter le serveur » a
// chaque scan ou signalement.
function delaiSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms)
  }
  if (typeof AbortController !== 'undefined') {
    const controller = new AbortController()
    setTimeout(() => controller.abort(), ms)
    return controller.signal
  }
  return undefined
}

// Render (offre gratuite) met le service en veille : le proxy repond 502/503/504
// le temps du reveil. Un GET est rejoue apres des pauses progressives ; les
// ecritures ne sont jamais rejouees (risque de doublon).
const SERVEUR_INDISPONIBLE = new Set([502, 503, 504])
const PAUSES_REPRISE = [2000, 5000, 10000]
// Demarrage a froid de Render (offre gratuite) : plus long que les pauses
// classiques, pour laisser le service se reveiller avant d'abandonner.
const PAUSES_ASSISTANT = [5000, 10000, 15000, 20000, 20000]

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function envoyer(url: string, init: RequestInit, essais: number): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      credentials: 'include',
      signal: init.signal ?? delaiSignal(TIMEOUT_MS),
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    })
  } catch (error) {
    const expire = error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')
    if (!expire && !init.signal && essais > 1) {
      await pause(1200)
      return envoyer(url, init, essais - 1)
    }
    throw error
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const mode = (init.method ?? 'GET').toUpperCase()
  // GET : 1 essai + les reprises, uniquement sur panne gateway ou reseau.
  const tentatives = mode === 'GET' ? PAUSES_REPRISE.length + 1 : 1
  let response: Response | undefined
  let derniereErreur: unknown
  for (let tentative = 1; tentative <= tentatives; tentative++) {
    if (tentative > 1) {
      if (init.signal?.aborted) break
      await pause(PAUSES_REPRISE[tentative - 2])
    }
    response = undefined
    derniereErreur = undefined
    try {
      const candidate = await envoyer(`${BASE}${path}`, init, 1)
      if (SERVEUR_INDISPONIBLE.has(candidate.status) && tentative < tentatives) continue
      response = candidate
      break
    } catch (error) {
      derniereErreur = error
      const expire = error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')
      if (expire || tentative === tentatives) break
    }
  }
  if (!response) {
    if (derniereErreur instanceof DOMException && (derniereErreur.name === 'TimeoutError' || derniereErreur.name === 'AbortError')) {
      throw new IZApiError('Le serveur met trop de temps à répondre. Réessayez.', 0)
    }
    throw new IZApiError('Impossible de contacter le serveur.', 0)
  }
  if (SERVEUR_INDISPONIBLE.has(response.status)) {
    throw new IZApiError('Le serveur redémarre. Réessayez dans quelques instants.', response.status)
  }
  if (!response.ok) {
    let message = `Erreur ${response.status}`
    try {
      const body = (await response.json()) as { message?: string | string[]; error?: string }
      const text = Array.isArray(body.message) ? body.message.join(', ') : body.message
      message = text || body.error || message
    } catch {
      /* réponse non JSON */
    }
    throw new IZApiError(message, response.status)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

const body = (data: unknown) => JSON.stringify(data)
const send = <T>(path: string, method: string, data: unknown) =>
  request<T>(path, { method, body: body(data) })

/**
 * Un ZIP complet se construit en plusieurs dizaines de secondes : le delai
 * des requetes JSON (60 s) serait trop court.
 */
async function telechargerBlob(path: string): Promise<{ blob: Blob; nomFichier: string }> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, {
      credentials: 'include',
      signal: delaiSignal(300_000),
    })
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new IZApiError('La sauvegarde met trop de temps. Réessayez.', 0)
    }
    throw new IZApiError('Impossible de contacter le serveur.', 0)
  }
  if (!response.ok) {
    let message = `Erreur ${response.status}`
    try {
      const data = (await response.json()) as { message?: string }
      message = data.message || message
    } catch {
      /* réponse non JSON */
    }
    throw new IZApiError(message, response.status)
  }
  const entete = response.headers.get('Content-Disposition') ?? ''
  const trouve = /filename\*=UTF-8''([^;]+)/i.exec(entete)
  const nomFichier = trouve ? decodeURIComponent(trouve[1]) : 'sauvegarde-izotra.zip'
  return { blob: await response.blob(), nomFichier }
}

async function assistantChat(messages: { role: 'user' | 'assistant'; content: string }[]): Promise<{ reply: string; provider: string }> {
  const init: RequestInit = { method: 'POST', body: JSON.stringify({ messages }) }
  let response: Response | undefined
  let lastError: unknown
  const tentatives = PAUSES_ASSISTANT.length + 1
  for (let tentative = 1; tentative <= tentatives; tentative++) {
    if (tentative > 1) await pause(PAUSES_ASSISTANT[tentative - 2])
    try {
      const candidate = await envoyer(`${BASE}/iz/assistant`, init, 1)
      if (SERVEUR_INDISPONIBLE.has(candidate.status) && tentative < tentatives) {
        // Pas de clé IA : inutile de réessayer, l'erreur est définitive.
        if (candidate.status === 503) {
          try {
            const texte = await candidate.clone().text()
            if (texte.includes('Aucune clé')) {
              response = candidate
              break
            }
          } catch {
            /* on réessaye */
          }
        }
        continue
      }
      response = candidate
      break
    } catch (error) {
      lastError = error
      const expire = error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')
      if (expire || tentative === tentatives) break
    }
  }
  if (!response) {
    if (lastError instanceof DOMException && (lastError.name === 'TimeoutError' || lastError.name === 'AbortError')) {
      throw new IZApiError('Le serveur met trop de temps à répondre. Réessayez.', 0)
    }
    throw new IZApiError('Impossible de contacter le serveur.', 0)
  }
  if (SERVEUR_INDISPONIBLE.has(response.status)) {
    throw new IZApiError('Le serveur redémarre. Réessayez dans quelques instants.', response.status)
  }
  if (!response.ok) {
    let message = `Erreur ${response.status}`
    try {
      const body = (await response.json()) as { message?: string | string[]; error?: string }
      const text = Array.isArray(body.message) ? body.message.join(', ') : body.message
      message = text || body.error || message
    } catch {
      /* réponse non JSON */
    }
    throw new IZApiError(message, response.status)
  }
  return (await response.json()) as { reply: string; provider: string }
}

export const izApi = {
  // ---------- Authentification ----------
  me: () => request<{ user: IZUser }>('/auth/me').then((result) => result.user),
  profile: () => request<IZUser>('/auth/profile'),
  weather: () => request<any>('/weather'),
  updateProfile: (data: IZAgentProfile) => send<IZUser>('/auth/profile', 'PATCH', data),
  login: (email: string, password: string) =>
    send<{ user: IZUser }>('/auth/login', 'POST', { email, password }).then((result) => result.user),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  requestPasswordReset: (email: string) =>
    send<{ ok: boolean; message: string }>('/auth/password-reset-requests', 'POST', { email }),
  changePassword: (currentPassword: string, newPassword: string) =>
    send<{ ok: boolean; message: string }>('/auth/change-password', 'POST', { currentPassword, newPassword }),
  changeEmail: (email: string) =>
    send<{ ok: boolean; user: IZUser }>('/auth/change-email', 'POST', { email }),

  // ---------- Espace public ----------
  publicStats: () => request<IZRecord>('/iz/public/stats'),
  vehicles: (query: VehicleQuery = {}) =>
    request<{ data: IZRecord[]; total: number; page: number; limit: number }>(
      `/iz/public/vehicles${queryString(query as Record<string, unknown>)}`,
    ),
  vehicle: (plate: string) => request<IZRecord>(`/iz/public/vehicles/${encodeURIComponent(plate)}`),
  cooperatives: () => request<IZRecord[]>('/iz/public/cooperatives'),
  lines: () => request<IZRecord[]>('/iz/public/lines'),
  stops: (lineId: string | number) => request<IZRecord[]>(`/iz/public/lines/${lineId}/stops`),
  map: () => request<IZRecord[]>('/iz/public/map'),
  incidents: () => request<IZRecord[]>('/iz/public/incidents'),
  createSignal: (data: IZRecord) => send<{ reference: string }>('/iz/public/signals', 'POST', data),
  reportPublicScan: (data: IZRecord) => send<{ ok: boolean }>('/iz/public/scans', 'POST', data),
  followSignal: (reference: string) =>
    request<IZRecord>(`/iz/public/signals/${encodeURIComponent(reference)}`),

  // ---------- Contrôleurs ----------
  controlDashboard: () => request<IZRecord>('/iz/control/dashboard'),
  controlVehicle: (plate: string) => request<IZRecord>(`/iz/control/vehicles/${encodeURIComponent(plate)}`),
  controlVehicles: (q = '') => request<IZRecord[]>(`/iz/control/vehicles${queryString({ q })}`),
  controlOwners: (q = '') => request<IZRecord[]>(`/iz/control/owners${queryString({ q })}`),
  setVehiclePhoto: (id: number, photo: string | null) =>
    send<{ photoUrl: string | null }>(`/iz/control/vehicles/${id}/photo`, 'PUT', { photo }),
  setOwnerPhoto: (id: number, photo: string | null) =>
    send<{ photoUrl: string | null }>(`/iz/control/owners/${id}/photo`, 'PUT', { photo }),
  impounds: () => request<IZRecord[]>('/iz/control/impounds'),
  deleteImpound: (id: number) => request<void>(`/iz/control/impounds/${id}`, { method: 'DELETE' }),
  resetImpoundCount: (id: number) =>
    request<{ ok: boolean; id: number; nbFourrieres: number }>(
      `/iz/control/vehicles/${id}/impounds/reset`,
      { method: 'POST' },
    ),
  impoundVehicle: (id: number, data: { motif: string }) =>
    send<IZRecord>(`/iz/control/vehicles/${id}/impound`, 'POST', data),
  releaseVehicle: (id: number) =>
    request<IZRecord>(`/iz/control/vehicles/${id}/release`, { method: 'POST' }),
  scan: (data: IZRecord) => send<IZRecord>('/iz/control/scans', 'POST', data),
  scans: (q = '') => request<IZRecord[]>(`/iz/control/scans${queryString({ q })}`),
  infractions: () => request<IZRecord[]>('/iz/control/infractions'),
  createInfraction: (data: IZRecord) => send<IZRecord>('/iz/control/infractions', 'POST', data),
  updateInfraction: (id: number, data: IZRecord) =>
    send<IZRecord>(`/iz/control/infractions/${id}/statut`, 'PATCH', data),
  controlSignals: (statut = '') => request<IZRecord[]>(`/iz/control/signals${queryString({ statut })}`),
  controlReports: () => request<IZRecord[]>('/iz/control/reports'),
  createReport: (data: IZRecord) => send<{ id: number }>('/iz/control/reports', 'POST', data),
  createControlSignal: (data: IZRecord) =>
    send<{ id: number; reference: string; statut: string }>('/iz/control/signals', 'POST', data),
  resolveSignal: (id: number, data: IZRecord) =>
    send<IZRecord>(`/iz/control/signals/${id}`, 'PATCH', data),
  deleteScan: (id: number) => request<void>(`/iz/control/scans/${id}`, { method: 'DELETE' }),
  deleteInfraction: (id: number) => request<void>(`/iz/control/infractions/${id}`, { method: 'DELETE' }),
  deleteSignal: (id: number) => request<void>(`/iz/control/signals/${id}`, { method: 'DELETE' }),
  sharePosition: (data: { latitude: number; longitude: number; accuracy?: number | null }) =>
    send<{ ok: boolean }>('/iz/control/positions', 'POST', data),
  controllerPositions: () => request<IZControllerPosition[]>('/iz/control/positions'),

  // ---------- Administrateur ----------
  adminStats: () => request<IZRecord>('/iz/admin/stats'),
  adminReports: () => request<IZRecord[]>('/iz/admin/reports'),
  markReportRead: (id: number) =>
    request<{ ok: boolean }>(`/iz/admin/reports/${id}/lu`, { method: 'PATCH' }),
  createAdminReport: (data: { sujet: string; contenu: string }) =>
    send<{ id: number }>('/iz/admin/reports', 'POST', data),
  adminAnalytics: () => request<IZRecord>('/iz/admin/analytics'),
  adminPublicScans: () => request<IZRecord[]>('/iz/admin/public-scans'),
  deletePublicScan: (id: number) => request<void>(`/iz/admin/public-scans/${id}`, { method: 'DELETE' }),
  adminVehicles: (query: VehicleQuery = {}) =>
    request<IZRecord[]>(`/iz/admin/vehicles${queryString(query as Record<string, unknown>)}`),
  createVehicle: (data: IZRecord) => send<IZRecord>('/iz/admin/vehicles', 'POST', data),
  updateVehicle: (id: number, data: IZRecord) => send<IZRecord>(`/iz/admin/vehicles/${id}`, 'PATCH', data),
  deleteVehicle: (id: number) => request<void>(`/iz/admin/vehicles/${id}`, { method: 'DELETE' }),
  expiredLicences: (q = '') =>
    request<IZRecord[]>(`/iz/admin/expired-licences${queryString({ q })}`),
  deliverLicence: (id: number, data: IZRecord) =>
    send<IZRecord>(`/iz/admin/vehicles/${id}/licence`, 'POST', data),

  adminCooperatives: () => request<IZRecord[]>('/iz/admin/cooperatives'),
  createCooperative: (data: IZRecord) => send<IZRecord>('/iz/admin/cooperatives', 'POST', data),
  updateCooperative: (id: number, data: IZRecord) =>
    send<IZRecord>(`/iz/admin/cooperatives/${id}`, 'PATCH', data),
  deleteCooperative: (id: number) => request<void>(`/iz/admin/cooperatives/${id}`, { method: 'DELETE' }),

  owners: () => request<IZRecord[]>('/iz/admin/owners'),
  createOwner: (data: IZRecord) => send<IZRecord>('/iz/admin/owners', 'POST', data),
  updateOwner: (id: number, data: IZRecord) =>
    send<IZRecord>(`/iz/admin/owners/${id}`, 'PATCH', data),
  deleteOwner: (id: number) => request<void>(`/iz/admin/owners/${id}`, { method: 'DELETE' }),

  adminAttestations: (type: 'capacite' | 'receveur', includeHistory = false) =>
    request<IZRecord[]>(
      `/iz/admin/attestations/${type}${includeHistory ? '?all=1' : ''}`,
    ),
  linkAttestation: (type: 'capacite' | 'receveur', id: number, vehicleId: number | null) =>
    send<IZRecord>(`/iz/admin/attestations/${type}/${id}/link`, 'PATCH', { vehicleId }),
  createAttestation: (type: 'capacite' | 'receveur', data: IZRecord) =>
    send<IZRecord>(`/iz/admin/attestations/${type}`, 'POST', data),
  updateAttestation: (type: 'capacite' | 'receveur', id: number, data: IZRecord) =>
    send<IZRecord>(`/iz/admin/attestations/${type}/${id}`, 'PATCH', data),
  renewAttestation: (type: 'capacite' | 'receveur', id: number, valableJusquau: string) =>
    send<IZRecord>(`/iz/admin/attestations/${type}/${id}/renew`, 'POST', { valableJusquau }),
  setAttestationPhoto: (type: 'capacite' | 'receveur', id: number, photo: string | null) =>
    send<{ photoUrl: string | null; hasPhoto: boolean }>(
      `/iz/admin/attestations/${type}/${id}/photo`,
      'PATCH',
      { photo },
    ),
  attestationPhotoUrl: (type: 'capacite' | 'receveur', id: number) =>
    `${BASE}/iz/admin/attestations/${type}/${id}/photo`,
  attestationPhotoData: async (type: 'capacite' | 'receveur', id: number) => {
    const response = await fetch(`${BASE}/iz/admin/attestations/${type}/${id}/photo`, {
      credentials: 'include',
    })
    if (!response.ok) return null
    const blob = await response.blob()
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ''))
      reader.onerror = () => reject(new Error('Photo illisible.'))
      reader.readAsDataURL(blob)
    })
  },
  vehicleAttestations: (plate: string) =>
    request<{ capacite: IZRecord | null; receveur: IZRecord | null }>(
      `/iz/admin/attestations/vehicle/${encodeURIComponent(plate)}`,
    ),
  vehicleAttestationsPublic: (plate: string) =>
    request<{ capacite: IZRecord | null; receveur: IZRecord | null }>(
      `/iz/public/vehicles/${encodeURIComponent(plate)}/attestations`,
    ),
  vehicleAttestationsStaff: (plate: string) =>
    request<{ capacite: IZRecord | null; receveur: IZRecord | null }>(
      `/iz/control/vehicles/${encodeURIComponent(plate)}/attestations`,
    ),
  vehicleDocuments: (plate: string) =>
    request<IZRecord[]>(`/iz/control/vehicles/${encodeURIComponent(plate)}/documents`),
  adminDocumentVehicles: (q = '') =>
    request<IZRecord[]>(`/iz/admin/documents/vehicles${queryString({ q })}`),
  documentFileUrl: (id: number) => `${BASE}/iz/control/documents/${id}/fichier`,
  createVehicleDocument: (plate: string, data: IZRecord) =>
    send<IZRecord>(`/iz/admin/vehicles/${encodeURIComponent(plate)}/documents`, 'POST', data),
  updateVehicleDocument: (id: number, data: IZRecord) =>
    send<IZRecord>(`/iz/admin/documents/${id}`, 'PATCH', data),
  deleteVehicleDocument: (id: number) =>
    request<void>(`/iz/admin/documents/${id}`, { method: 'DELETE' }),
  vehicleDocumentFile: async (id: number) => {
    const response = await fetch(`${BASE}/iz/control/documents/${id}/fichier`, { credentials: 'include' })
    if (!response.ok) throw new IZApiError('Téléchargement impossible.', response.status)
    return response.blob()
  },

  // ---------- Sauvegarde ----------
  adminBackups: () => request<IZRecord[]>('/iz/admin/backup/liste'),
  createAdminBackup: () => send<IZRecord>('/iz/admin/backup', 'POST', {}),
  deleteAdminBackup: (id: number) => request<void>(`/iz/admin/backup/${id}`, { method: 'DELETE' }),
  downloadAdminBackup: () => telechargerBlob('/iz/admin/backup'),
  downloadStoredBackup: (id: number) => telechargerBlob(`/iz/admin/backup/${id}/fichier`),

  adminPatentes: () => request<IZRecord[]>('/iz/admin/patentes'),
  createPatente: (data: IZRecord) => send<IZRecord>('/iz/admin/patentes', 'POST', data),
  updatePatente: (id: number, data: IZRecord) => send<IZRecord>(`/iz/admin/patentes/${id}`, 'PATCH', data),
  deletePatente: (id: number) => request<void>(`/iz/admin/patentes/${id}`, { method: 'DELETE' }),

  adminLines: () => request<IZRecord[]>('/iz/admin/lines'),
  createLine: (data: IZRecord) => send<IZRecord>('/iz/admin/lines', 'POST', data),
  updateLine: (id: number, data: IZRecord) => send<IZRecord>(`/iz/admin/lines/${id}`, 'PATCH', data),
  deleteLine: (id: number) => request<void>(`/iz/admin/lines/${id}`, { method: 'DELETE' }),
  adminStops: (lineId: number) => request<IZRecord[]>(`/iz/admin/lines/${lineId}/stops`),
  createStop: (data: IZRecord) => send<IZRecord>('/iz/admin/stops', 'POST', data),
  updateStop: (id: number, data: IZRecord) => send<IZRecord>(`/iz/admin/stops/${id}`, 'PATCH', data),
  deleteStop: (id: number) => request<void>(`/iz/admin/stops/${id}`, { method: 'DELETE' }),

  payments: () => request<IZRecord[]>('/iz/admin/payments'),
  createPayment: (data: IZRecord) => send<IZRecord>('/iz/admin/payments', 'POST', data),
  updatePayment: (id: number, data: IZRecord) => send<IZRecord>(`/iz/admin/payments/${id}`, 'PATCH', data),
  deletePayment: (id: number) => request<void>(`/iz/admin/payments/${id}`, { method: 'DELETE' }),
  paymentRegister: (period: 'day' | 'month' | 'year', date: string) =>
    request<IZRecord>(`/iz/admin/payments/register${queryString({ period, date })}`),

  licenceRequests: () => request<IZRecord[]>('/iz/admin/licence-requests'),
  createLicenceRequest: (data: IZRecord) =>
    send<IZRecord>('/iz/admin/licence-requests', 'POST', data),
  updateLicenceRequest: (id: number, data: IZRecord) =>
    send<IZRecord>(`/iz/admin/licence-requests/${id}`, 'PATCH', data),
  deleteLicenceRequest: (id: number) =>
    request<void>(`/iz/admin/licence-requests/${id}`, { method: 'DELETE' }),

  roles: () => request<IZRecord[]>('/iz/admin/roles'),
  assignRole: (data: IZRecord) => send<IZRecord>('/iz/admin/roles/assign', 'POST', data),
  adminUsers: () => request<IZRecord[]>('/iz/admin/users'),
  userPhotoUrl: (id: number | string) =>
    `${BASE}/iz/admin/users/${encodeURIComponent(String(id))}/photo`,
  agentPhotoUrl: (id: number | string) =>
    `${BASE}/iz/control/agents/${encodeURIComponent(String(id))}/photo`,
  createUser: (data: IZCreateUser) => send<IZRecord>('/users', 'POST', data),
  updateUserRole: (id: number, role: IZAccountRole) =>
    send<IZRecord>(`/users/${id}`, 'PATCH', { role }),
  deleteUser: (id: number) => request<void>(`/users/${id}`, { method: 'DELETE' }),
  updateUserDetails: (id: number, data: IZRecord) =>
    send<IZRecord>(`/users/${id}/details`, 'PATCH', data),
  agentProfile: (id: number | string) =>
    request<IZAgentProfile>(`/iz/control/agents/${encodeURIComponent(String(id))}/profile`),
  userPassword: (id: number) => request<IZUserPassword>(`/users/${id}/password`),
  passwordResetRequests: () => request<IZRecord[]>('/users/password-reset-requests'),
  resolvePasswordResetRequest: (id: number, data: IZRecord) =>
    send<IZRecord>(`/users/password-reset-requests/${id}`, 'PATCH', data),
  activity: () => request<IZRecord[]>('/iz/admin/activity'),
  history: (scope: 'admins' | 'controleurs' | 'all', limit = 300) =>
    request<{ scope: string; rows: IZRecord[] }>(`/iz/admin/history${queryString({ scope, limit })}`),

  // ---------- Notifications ----------
  notifications: (statut: 'tout' | 'non-lu' = 'tout', limit = 100) =>
    request<{ items: IZRecord[]; nonLues: number }>(
      `/iz/notifications${queryString({ statut, limit })}`,
    ),
  readNotification: (id: number) =>
    request<{ id: number; nonLues: number }>(`/iz/notifications/${id}/read`, { method: 'PATCH' }),
  readAllNotifications: () =>
    request<{ nonLues: number }>('/iz/notifications/read-all', { method: 'PATCH' }),

  exportXlsx: async (cible: string) => {
    const response = await fetch(`${BASE}/iz/admin/export/${encodeURIComponent(cible)}`, {
      credentials: 'include',
      signal: delaiSignal(TIMEOUT_MS),
    })
    if (!response.ok) {
      let message = `Erreur ${response.status}`
      try {
        const body = (await response.json()) as { message?: string | string[] }
        message = (Array.isArray(body.message) ? body.message.join(', ') : body.message) || message
      } catch {
        /* réponse non JSON */
      }
      throw new IZApiError(message, response.status)
    }
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${cible}.xlsx`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  },
  assistant: (messages: { role: 'user' | 'assistant'; content: string }[]) =>
    assistantChat(messages),
}
