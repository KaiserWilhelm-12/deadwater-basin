import { GameMap, Tile } from './sim/map';

const COL: Record<number, [number, number, number]> = {
  [Tile.Grass]: [74, 92, 66], [Tile.Road]: [150, 150, 140], [Tile.Water]: [58, 110, 150], [Tile.Wall]: [120, 96, 80], [Tile.Floor]: [170, 140, 100], [Tile.Obstacle]: [44, 74, 52],
};
const BIOME: [number, number, number][] = [[74, 92, 66], [128, 122, 84], [44, 74, 52], [112, 114, 116]];

/** The whole region as one image, one pixel per tile (arterials and highways read as lines). Built once. */
export function buildMapImage(m: GameMap): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = m.size;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(m.size, m.size);
  for (let i = 0; i < m.size * m.size; i++) {
    const t = m.tiles[i];
    let col = COL[t] ?? COL[Tile.Grass];
    if (t === Tile.Grass && m.biome) col = BIOME[m.biome[i]] ?? col;
    if (t === Tile.Wall && m.biome && m.biome[i] === 3) col = [120, 120, 118];
    img.data.set([col[0], col[1], col[2], 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
