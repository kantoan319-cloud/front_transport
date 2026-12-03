import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { izApi } from './api'

const reponse = (status: number, data: unknown = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => data,
}) as unknown as Response

describe('reprises des requêtes', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('rejoue un GET après un 502 puis réussit', async () => {
    fetchMock
      .mockResolvedValueOnce(reponse(502))
      .mockResolvedValueOnce(reponse(200, { vehicules: 403 }))

    const verif = expect(izApi.publicStats()).resolves.toEqual({ vehicules: 403 })
    await vi.runAllTimersAsync()

    await verif
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('abandonne après le dernier 502 en le signalant', async () => {
    fetchMock.mockResolvedValue(reponse(502))

    const verif = expect(izApi.publicStats()).rejects.toThrow('Le serveur redémarre. Réessayez dans quelques instants.')
    await vi.runAllTimersAsync()

    await verif
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('signale une panne réseau après les reprises', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const verif = expect(izApi.publicStats()).rejects.toThrow('Impossible de contacter le serveur.')
    await vi.runAllTimersAsync()

    await verif
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('ne rejoue pas un délai dépassé', async () => {
    fetchMock.mockRejectedValue(new DOMException('timeout', 'TimeoutError'))

    await expect(izApi.publicStats()).rejects.toThrow('Le serveur met trop de temps à répondre. Réessayez.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('ne rejoue jamais une écriture', async () => {
    fetchMock.mockResolvedValue(reponse(503))

    await expect(izApi.logout()).rejects.toThrow('Le serveur redémarre. Réessayez dans quelques instants.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
