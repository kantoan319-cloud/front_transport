import { describe, expect, it } from 'vitest'
import { formatDate } from './i18n'

describe('formatDate', () => {
  it('renvoie un tiret pour une valeur absente', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDate(undefined)).toBe('—')
    expect(formatDate('')).toBe('—')
  })

  it('formate une date ISO sans décalage de fuseau', () => {
    expect(formatDate('2026-03-15')).toBe('15/03/2026')
  })

  it("ignore l'heure d'un horodatage complet", () => {
    expect(formatDate('2026-03-15T23:30:00Z')).toBe('15/03/2026')
  })

  it('renvoie la valeur brute quand la date est invalide', () => {
    expect(formatDate('pas une date')).toBe('pas une date')
  })
})
