import { Container, Graphics, Texture } from 'pixi.js';
import { hash2, PAL, shade } from './palette';
import { TILE_H, TILE_W, worldToScreen } from './sim/iso';
import { Building, GameMap, Tile } from './sim/map';

export const WALL_H = 44;
export interface Window { x: number; y: number; lit: boolean }

const diamond = (g: Graphics, x: number, y: number) =>
  g.poly([x, y, x + TILE_W / 2, y + TILE_H / 2, x, y + TILE_H, x - TILE_W / 2, y + TILE_H / 2]);

/** A point on a wall face. face 'L' = south face, 'R' = east face. u across 0..1, v up 0..1. (x,y) = tile top-diamond vertex before lifting. */
function facePt(face: 'L' | 'R', x: number, y: number, u: number, v: number): [number, number] {
  const top = y - WALL_H; // top diamond top vertex
  return face === 'L'
    ? [x - TILE_W / 2 + (TILE_W / 2) * u, top + TILE_H / 2 + (TILE_H / 2) * u + WALL_H * (1 - v)]
    : [x + TILE_W / 2 - (TILE_W / 2) * u, top + TILE_H / 2 + (TILE_H / 2) * u + WALL_H * (1 - v)];
}
const facePoly = (face: 'L' | 'R', x: number, y: number, u0: number, u1: number, v0: number, v1: number) =>
  [facePt(face, x, y, u0, v0), facePt(face, x, y, u1, v0), facePt(face, x, y, u1, v1), facePt(face, x, y, u0, v1)].flat();

const buildingAt = (m: GameMap, x: number, y: number): number => m.buildings.findIndex((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);

/** Builds static ground (one Graphics), depth-sorted wall blocks (zIndex = x+y) and fading roofs. */
export type GroundTex = Partial<Record<'asphalt' | 'moss' | 'gravel' | 'water', Texture>>;

export function buildWorld(map: GameMap, tex: GroundTex = {}) {
  const ground = new Graphics();
  const objects = new Container();
  objects.sortableChildren = true;
  const windows: Window[] = [];
  const { size, tiles } = map;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= size || y >= size ? Tile.Wall : (tiles[y * size + x] as Tile));

  for (let ty = 0; ty < size; ty++)
    for (let tx = 0; tx < size; tx++) {
      const t = at(tx, ty), s = worldToScreen(tx, ty), j = 0.92 + hash2(tx, ty) * 0.16;
      const isRoad = t === Tile.Road;
      const nearRoad = at(tx + 1, ty) === Tile.Road || at(tx - 1, ty) === Tile.Road || at(tx, ty + 1) === Tile.Road || at(tx, ty - 1) === Tile.Road;
      let col: number;
      if (isRoad) col = shade(PAL.road, j);
      else if (t === Tile.Water) col = shade(PAL.water, j);
      else if (t === Tile.Floor) col = shade(PAL.floor, j);
      else if (nearRoad) col = shade(PAL.verge, j); // gravel/mud verge beside roads
      else col = shade(hash2(tx + 7, ty) > 0.5 ? PAL.grass : PAL.grassAlt, j);
      diamond(ground, s.x, s.y).fill(col);
      // AI-generated surface grain over the flat palette fill (subtle: the palette stays the colour source)
      const grain = isRoad ? tex.asphalt : t === Tile.Water ? tex.water : t === Tile.Floor ? undefined : nearRoad ? tex.gravel : tex.moss;
      if (grain && t !== Tile.Wall) diamond(ground, s.x, s.y).fill({ texture: grain, textureSpace: 'global', alpha: 0.38 });
      if (isRoad && ((tx % 16 === 8) !== (ty % 16 === 8))) { // centre-line dashes, skipped at intersections
        const along = tx % 16 === 8 ? ty : tx;
        if (along % 2 === 0) {
          const dx = tx % 16 === 8 ? 0 : 1, dy = tx % 16 === 8 ? 1 : 0;
          const a = worldToScreen(tx + 0.5 - dx * 0.3 - dy * 0.03, ty + 0.5 - dy * 0.3 - dx * 0.03), b = worldToScreen(tx + 0.5 + dx * 0.3 + dy * 0.03, ty + 0.5 + dy * 0.3 + dx * 0.03);
          const c2 = worldToScreen(tx + 0.5 + dx * 0.3 - dy * 0.03, ty + 0.5 + dy * 0.3 - dx * 0.03), d2 = worldToScreen(tx + 0.5 - dx * 0.3 + dy * 0.03, ty + 0.5 - dy * 0.3 + dx * 0.03);
          ground.poly([a.x, a.y, c2.x, c2.y, b.x, b.y, d2.x, d2.y]).fill({ color: PAL.roadLine, alpha: 0.55 });
        }
      }
      if (t === Tile.Floor) { // plank seams
        const a = worldToScreen(tx, ty + 0.5), b = worldToScreen(tx + 1, ty + 0.5);
        ground.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: 0x000000, alpha: 0.18, width: 1 });
      }
      if (t === Tile.Wall) {
        const bi = buildingAt(map, tx, ty), b = bi >= 0 ? map.buildings[bi] : null;
        const w = new Graphics();
        const x = s.x, y = s.y - WALL_H;
        const cedar = b ? PAL.cedar[bi % 3] : PAL.basalt;
        const lf = shade(cedar, 1.0 * j), rf = shade(cedar, 0.72 * j);
        w.poly([x - TILE_W / 2, y + TILE_H / 2, x, y + TILE_H, x, y + TILE_H + WALL_H, x - TILE_W / 2, y + TILE_H / 2 + WALL_H]).fill(lf);
        w.poly([x + TILE_W / 2, y + TILE_H / 2, x, y + TILE_H, x, y + TILE_H + WALL_H, x + TILE_W / 2, y + TILE_H / 2 + WALL_H]).fill(rf);
        // horizontal siding lines on both faces
        for (const face of ['L', 'R'] as const)
          for (let k = 1; k < 6; k++) {
            const [x0, y0] = facePt(face, x, s.y, 0, k / 6), [x1, y1] = facePt(face, x, s.y, 1, k / 6);
            w.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0x000000, alpha: 0.22, width: 1 });
          }
        diamond(w, x, y).fill(b ? shade(cedar, 1.25) : PAL.basaltTop);
        if (b) { // windows on exterior faces, never on the door column
          const door = tx === b.x + 2 && ty === b.y + 4;
          for (const [face, ex, ey] of [['L', 0, 1], ['R', 1, 0]] as const) {
            if (door || buildingAt(map, tx + ex, ty + ey) === bi) continue; // exterior faces only
            if (hash2(tx * 3 + (face === 'L' ? 1 : 2), ty * 5) < 0.45) continue;
            const lit = hash2(tx, ty * 9 + 4) > 0.55;
            w.poly(facePoly(face, x, s.y, 0.3, 0.7, 0.35, 0.72)).fill(lit ? PAL.windowLit : PAL.window);
            const [cx, cy] = facePt(face, x, s.y, 0.5, 0.53);
            if (lit) windows.push({ x: cx, y: cy, lit });
          }
        }
        w.zIndex = tx + ty + 1;
        objects.addChild(w);
      }
    }

  // puddles + litter baked into the ground (ripples are drawn live)
  for (const p of map.props) {
    const s = worldToScreen(p.x, p.y);
    if (p.kind === 'puddle') {
      const rx = 7 + p.v * 3;
      ground.ellipse(s.x, s.y, rx, rx / 2).fill({ color: PAL.puddle, alpha: 0.4 });
      ground.ellipse(s.x - rx * 0.2, s.y - 1, rx * 0.5, rx * 0.2).fill({ color: 0xcfdde4, alpha: 0.18 });
    } else if (p.kind === 'litter') {
      const cols = [0x8a8470, 0x5a6a72, 0x7a4a3a, 0x6a6a5a];
      ground.rect(s.x, s.y, 3, 2).fill({ color: cols[p.v], alpha: 0.9 });
      ground.rect(s.x + 6, s.y + 3, 2, 2).fill({ color: cols[(p.v + 1) % 4], alpha: 0.8 });
    }
  }

  const roofs = map.buildings.map((b, i) => {
    const g = new Graphics();
    const pt = (x: number, y: number) => { const s = worldToScreen(x, y); return [s.x, s.y - WALL_H]; };
    const base = PAL.roofs[i % 3];
    g.poly([pt(b.x, b.y), pt(b.x + b.w, b.y), pt(b.x + b.w, b.y + b.h), pt(b.x, b.y + b.h)].flat()).fill(base);
    for (let k = 1; k < b.w * 2; k++) { // corrugation / shingle lines running along y
      const [x0, y0] = pt(b.x + k / 2, b.y), [x1, y1] = pt(b.x + k / 2, b.y + b.h);
      g.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0x000000, alpha: 0.2, width: 1 });
    }
    for (let k = 0; k < 4; k++) { // weathering patches
      const [px, py] = pt(b.x + 0.5 + hash2(i, k) * (b.w - 1), b.y + 0.5 + hash2(k, i + 9) * (b.h - 1));
      g.ellipse(px, py, 10 + k * 3, 5 + k).fill({ color: hash2(i + k, 3) > 0.5 ? 0x8a4f33 : 0x2a3a2c, alpha: 0.35 });
    }
    g.poly([pt(b.x, b.y), pt(b.x + b.w, b.y), pt(b.x + b.w, b.y + b.h), pt(b.x, b.y + b.h)].flat()).stroke({ color: shade(base, 0.45), width: 3 });
    g.zIndex = b.x + b.w + b.y + b.h + 0.9;
    objects.addChild(g);
    return { b: b as Building, g };
  });
  return { ground, objects, roofs, windows };
}
