import { describe, expect, it } from 'vitest'
import { mediaUrl } from './media'

describe('mediaUrl', () => {
  it('renvoie une valeur vide telle quelle', () => {
    expect(mediaUrl(null, 200)).toBe('')
    expect(mediaUrl(undefined, 200)).toBe('')
    expect(mediaUrl('', 200)).toBe('')
    expect(mediaUrl(42, 200)).toBe('')
  })

  it('laisse les chemins relatifs inchangés', () => {
    expect(mediaUrl('/brand/logo-commune.png', 200)).toBe('/brand/logo-commune.png')
  })

  it('laisse les hôtes non ImageKit inchangés', () => {
    const url = 'https://server.arcgisonline.com/tile.png'
    expect(mediaUrl(url, 200)).toBe(url)
  })

  it('ne confond pas un domaine qui se termine par imagekit.io', () => {
    const url = 'https://ik.imagekit.io.evil.example/photo.jpg'
    expect(mediaUrl(url, 200)).toBe(url)
  })

  it('ajoute les transformations aux URL ImageKit', () => {
    const url = mediaUrl('https://ik.imagekit.io/izotra/photo.jpg', 400)
    const parsed = new URL(url)
    expect(parsed.searchParams.get('tr')).toBe('w-400,f-auto,q-78')
  })

  it('accepte une qualité personnalisée', () => {
    const url = mediaUrl('https://ik.imagekit.io/izotra/photo.jpg', 240, 60)
    expect(new URL(url).searchParams.get('tr')).toBe('w-240,f-auto,q-60')
  })

  it('conserve une transformation déjà présente', () => {
    const url = 'https://ik.imagekit.io/izotra/photo.jpg?tr=w-100'
    expect(mediaUrl(url, 400)).toBe(url)
  })
})
