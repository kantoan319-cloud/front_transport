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

import { dictionary, translate } from './i18n'

describe('dictionnaire fr / mg', () => {
  it('chaque clé a un texte français et un texte malgache', () => {
    const manquants = Object.entries(dictionary)
      .filter(([, entry]) => !entry.fr?.trim() || !entry.mg?.trim())
      .map(([key]) => key)
    expect(manquants).toEqual([])
  })

  it('les variables {{...}} sont les mêmes dans les deux langues', () => {
    const vars = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',')
    const differents = Object.entries(dictionary)
      .filter(([, entry]) => vars(entry.fr) !== vars(entry.mg))
      .map(([key]) => key)
    expect(differents).toEqual([])
  })

  it('remplace les variables et laisse une clé inconnue telle quelle', () => {
    expect(translate('fr', 'tuto.step', { current: 2, total: 5 })).toContain('2')
    expect(translate('fr', 'cle.inconnue')).toBe('cle.inconnue')
  })
})
