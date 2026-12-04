// Fond de carte et relief de la vue 3D, communs à la page Lignes (admin) et à
// la carte publique.
const RELIEF_3D = {
  type: 'raster-dem',
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  encoding: 'terrarium',
  tileSize: 256,
  maxzoom: 15,
  attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener noreferrer">Relief : Mapzen Terrain Tiles</a>',
}

export function configuration3D(positions: [number, number][]) {
  const relief = { ...RELIEF_3D, tiles: [...RELIEF_3D.tiles] }
  if (!positions.length) {
    return { styleUrl: 'https://tiles.openfreemap.org/styles/bright', terrain: relief, center: [0, 0], bounds: [[-0.01, -0.01], [0.01, 0.01]] }
  }
  const [ouest, sud, est, nord] = positions.reduce(
    ([o, s, e, n], [lat, lng]) => [Math.min(o, lng), Math.min(s, lat), Math.max(e, lng), Math.max(n, lat)],
    [Infinity, Infinity, -Infinity, -Infinity],
  )
  return {
    // Même fond coloré que la page Carte (parcs, eau, bâti) : la vue 3D
    // ajoute elle-même les bâtiments extrudés, absents du style bright.
    styleUrl: 'https://tiles.openfreemap.org/styles/bright',
    terrain: relief,
    center: [(ouest + est) / 2, (sud + nord) / 2],
    bounds: [[ouest, sud], [est, nord]],
  }
}
