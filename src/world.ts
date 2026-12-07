import { Container, Graphics, Texture } from 'pixi.js';
import { hash2, PAL, shade } from './palette';
import { TILE_H, TILE_W, worldToScreen } from './sim/iso';
import { Building, buildingAtTile, GameMap, Prop, Tile, tileAt } from './sim/map';
import { buildProps } from './props';
import { drawRoof, wallColor } from './roofs';

export const WALL_H = 72;
/** Tall (two-storey looking) houses: roughly two in five. The upper floor is exterior only; the sim has one level. */
export const wallHOf = (b?: Building | null) => (b && b.kind === 'house' && (b.id ?? b.x * 31 + b.y) % 5 < 2 ? 132 : WALL_H);
export const CHUNK = 16;
export interface Window { x: number; y: number; lit: boolean }
export type GroundTex = Partial<Record<'asphalt' | 'moss' | 'gravel' | 'water', Texture>>;
export type Roof = { b: Building; g: Graphics };

const diamond = (g: Graphics, x: number, y: number) =>
  g.poly([x, y, x + TILE_W / 2, y + TILE_H / 2, x, y + TILE_H, x - TILE_W / 2, y + TILE_H / 2]);

/** A point on a wall face. face 'L' = south face, 'R' = east face. u across 0..1, v up 0..1. (x,y) = tile top-diamond vertex before lifting. */
function facePt(face: 'L' | 'R', x: number, y: number, u: number, v: number, H = WALL_H): [number, number] {
  const top = y - H;
  return face === 'L'
    ? [x - TILE_W / 2 + (TILE_W / 2) * u, top + TILE_H / 2 + (TILE_H / 2) * u + H * (1 - v)]
    : [x + TILE_W / 2 - (TILE_W / 2) * u, top + TILE_H / 2 + (TILE_H / 2) * u + H * (1 - v)];
}
const facePoly = (face: 'L' | 'R', x: number, y: number, u0: number, u1: number, v0: number, v1: number, H = WALL_H) =>
  [facePt(face, x, y, u0, v0, H), facePt(face, x, y, u1, v0, H), facePt(face, x, y, u1, v1, H), facePt(face, x, y, u0, v1, H)].flat();

const GRASS_BIOME = [PAL.grass, 0x5d5c3f, 0x2f4232, 0x585b5c]; // grass, dry prairie, forest floor, rock and scree
const GRASS_ALT = [PAL.grassAlt, 0x666448, 0x364b38, 0x62666a];

interface Chunk {
  cx: number; cy: number; ground: Graphics; walls: Graphics[]; roofs: Roof[]; props: Graphics[];
  lamps: { x: number; y: number }[]; windows: Window[]; puddles: Prop[];
}

/** Streams the map in 16x16-tile chunks: only what the camera can see is built, one chunk per frame, so a large region costs what the screen costs. */
export class ChunkWorld {
  readonly ground = new Container();
  readonly objects = new Container();
  /** Live roofs of the loaded chunks (the array is mutated in place). */
  readonly roofs: Roof[] = [];
  private chunks = new Map<number, Chunk>();
  /** South and east wall graphics per building (they can sit in a neighbouring chunk), so they can ghost out with the roof. */
  private nearMap = new Map<string, Set<Graphics>>();
  nearOf(b: Building): Set<Graphics> | undefined { return this.nearMap.get(`${b.x},${b.y}`); }
  private cpr: number;
  /** Called after a chunk is built or dropped, so lights and ripples follow it. */
  onLoad: (key: number, c: { lamps: { x: number; y: number }[]; windows: Window[]; puddles: Prop[] }) => void = () => {};
  onUnload: (key: number) => void = () => {};
  private byChunk: Prop[][];

  constructor(private map: GameMap, private tex: GroundTex = {}) {
    this.objects.sortableChildren = true;
    this.cpr = Math.ceil(map.size / CHUNK);
    this.byChunk = map.src ? [] : Array.from({ length: this.cpr * this.cpr }, () => []);
    for (const p of map.props) this.byChunk[Math.floor(p.y / CHUNK) * this.cpr + Math.floor(p.x / CHUNK)]?.push(p);
  }

  get loaded() { return this.chunks.size; }

  /** Keep the chunks around tile (x, y) within `a` tiles loaded. `budget` chunks may be built this call (Infinity on first load). */
  update(x: number, y: number, a: number, budget = 1) {
    const x0 = Math.max(0, Math.floor((x - a) / CHUNK)), x1 = Math.min(this.cpr - 1, Math.floor((x + a) / CHUNK));
    const y0 = Math.max(0, Math.floor((y - a) / CHUNK)), y1 = Math.min(this.cpr - 1, Math.floor((y + a) / CHUNK));
    for (const [k, c] of this.chunks) if (c.cx < x0 - 1 || c.cx > x1 + 1 || c.cy < y0 - 1 || c.cy > y1 + 1) this.drop(k, c);
    const want: [number, number, number][] = [];
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (!this.chunks.has(cy * this.cpr + cx)) want.push([cx, cy, Math.hypot((cx + 0.5) * CHUNK - x, (cy + 0.5) * CHUNK - y)]);
    want.sort((p, q) => p[2] - q[2]);
    for (let i = 0; i < want.length && i < budget; i++) this.build(want[i][0], want[i][1]);
  }

  private drop(k: number, c: Chunk) {
    this.chunks.delete(k);
    c.ground.destroy(); for (const st of this.nearMap.values()) for (const w of c.walls) st.delete(w); for (const w of c.walls) w.destroy(); for (const p of c.props) p.destroy();
    for (const r of c.roofs) { r.g.destroy(); const i = this.roofs.indexOf(r); if (i >= 0) this.roofs.splice(i, 1); }
    this.onUnload(k);
  }

  private build(cx: number, cy: number) {
    const map = this.map, tex = this.tex, { size } = map, key = cy * this.cpr + cx;
    const at = (x: number, y: number) => tileAt(map, x, y);
    const ground = new Graphics(), walls = new Map<number, Graphics>(), windows: Window[] = [], nearWalls = new Map<string, { g: Graphics; b: Building }>();
    const tx0 = cx * CHUNK, ty0 = cy * CHUNK, tx1 = Math.min(size, tx0 + CHUNK), ty1 = Math.min(size, ty0 + CHUNK);
    for (let ty = ty0; ty < ty1; ty++)
      for (let tx = tx0; tx < tx1; tx++) {
        const t = at(tx, ty), s = worldToScreen(tx, ty), j = 0.92 + hash2(tx, ty) * 0.16;
        const isRoad = t === Tile.Road;
        const nearRoad = at(tx + 1, ty) === Tile.Road || at(tx - 1, ty) === Tile.Road || at(tx, ty + 1) === Tile.Road || at(tx, ty - 1) === Tile.Road;
        const bio = map.src ? map.src.biomeAt(tx, ty) : map.biome ? map.biome[ty * size + tx] : 0;
        let col: number;
        if (isRoad) col = shade(PAL.road, j);
        else if (t === Tile.Water) col = shade(PAL.water, j);
        else if (t === Tile.Floor) {
          const fb = buildingAtTile(map, tx, ty), fk = fb ? (fb.id ?? fb.x * 31 + fb.y) : 0;
          if (fb && fb.kind === 'house') col = tx - fb.x > Math.round(fb.w * 0.55) ? shade([0x8a9094, 0x7f8c8a][fk % 2], ((tx + ty) & 1) ? 1.1 : 0.9) : shade([0x6b4a34, 0x7a5a3c, 0x5c4a3c, 0x6f5a46][fk % 4], j * (((tx + ty) & 1) ? 1.06 : 0.97));
          else if (fb) col = shade([0x8a8c84, 0x7b8085, 0x75786f][fk % 3], ((tx + ty) & 1) ? 1.1 : 0.92);
          else col = shade(PAL.floor, j);
        }
        else if (nearRoad && bio !== 2) col = shade(PAL.verge, j);
        else col = shade(hash2(tx + 7, ty) > 0.5 ? GRASS_BIOME[bio] : GRASS_ALT[bio], j);
        diamond(ground, s.x, s.y).fill(col);
        const grain = isRoad ? tex.asphalt : t === Tile.Water ? tex.water : t === Tile.Floor ? undefined : nearRoad ? tex.gravel : tex.moss;
        if (grain && t !== Tile.Wall) diamond(ground, s.x, s.y).fill({ texture: grain, textureSpace: 'global', alpha: 0.38 });
        if (isRoad) { // centre-line dashes
          let dx = 0, dy = 0;
          if (map.src || map.dash) { const d = map.src ? map.src.dashAt(tx, ty) : map.dash![ty * size + tx]; if (d === 1) dx = 1; else if (d === 2) dy = 1; }
          else if ((tx % 16 === 8) !== (ty % 16 === 8) && (tx % 16 === 8 ? ty : tx) % 2 === 0) { dx = tx % 16 === 8 ? 0 : 1; dy = tx % 16 === 8 ? 1 : 0; }
          if (dx || dy) {
            const a = worldToScreen(tx + 0.5 - dx * 0.3 - dy * 0.03, ty + 0.5 - dy * 0.3 - dx * 0.03), b = worldToScreen(tx + 0.5 + dx * 0.3 + dy * 0.03, ty + 0.5 + dy * 0.3 + dx * 0.03);
            const c2 = worldToScreen(tx + 0.5 + dx * 0.3 - dy * 0.03, ty + 0.5 + dy * 0.3 - dx * 0.03), d2 = worldToScreen(tx + 0.5 - dx * 0.3 + dy * 0.03, ty + 0.5 - dy * 0.3 + dx * 0.03);
            ground.poly([a.x, a.y, c2.x, c2.y, b.x, b.y, d2.x, d2.y]).fill({ color: PAL.roadLine, alpha: 0.55 });
          }
        }
        if (t === Tile.Floor) {
          const a = worldToScreen(tx, ty + 0.5), b = worldToScreen(tx + 1, ty + 0.5);
          ground.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: 0x000000, alpha: 0.18, width: 1 });
        }
        if (t === Tile.Wall || t === Tile.Window) {
          const isWin = t === Tile.Window;
          const b = buildingAtTile(map, tx, ty) ?? null, bi = b ? (b.id ?? b.x * 31 + b.y) : 0, d = tx + ty;
          const isNear = !!b && ty > b.y && tx > b.x; // every wall but the north and west edges ghosts out when you are inside (they hide the room from the camera)
          let w: Graphics | undefined;
          if (isNear) { const nk = `${bi}:${d}`; let e = nearWalls.get(nk); if (!e) { e = { g: new Graphics(), b: b! }; e.g.zIndex = d + 1; nearWalls.set(nk, e); } w = e.g; }
          else { w = walls.get(d); if (!w) { w = new Graphics(); w.zIndex = d + 1; walls.set(d, w); } }
          const H = wallHOf(b), x = s.x, y = s.y - H;
          const cedar = b ? wallColor(b) : PAL.basalt;
          const lf = shade(cedar, 1.0 * j), rf = shade(cedar, 0.72 * j);
          w.poly([x - TILE_W / 2, y + TILE_H / 2, x, y + TILE_H, x, y + TILE_H + H, x - TILE_W / 2, y + TILE_H / 2 + H]).fill(lf);
          w.poly([x + TILE_W / 2, y + TILE_H / 2, x, y + TILE_H, x, y + TILE_H + H, x + TILE_W / 2, y + TILE_H / 2 + H]).fill(rf);
          for (const face of ['L', 'R'] as const)
            for (let k = 1; k < 6; k++) {
              const [x0, y0] = facePt(face, x, s.y, 0, k / 6 * (WALL_H / H), H), [x1, y1] = facePt(face, x, s.y, 1, k / 6 * (WALL_H / H), H);
              w.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0x000000, alpha: 0.22, width: 1 });
            }
          diamond(w, x, y).fill(b ? shade(cedar, 1.25) : PAL.basaltTop);
          if (b) {
            const door = b.door ? tx === b.door.x && ty === b.door.y : tx === b.x + 2 && ty === b.y + 4;
            for (const [face, ex, ey] of [['L', 0, 1], ['R', 1, 0]] as const) {
              if (door || buildingAtTile(map, tx + ex, ty + ey) === b) continue;
              if (!isWin && hash2(tx * 3 + (face === 'L' ? 1 : 2), ty * 5) < 0.62) continue; // real windows always show a pane; the rest is sparse decoration
              const lit = hash2(tx, ty * 9 + 4) > 0.55;
              const k = WALL_H / H;
              w.poly(facePoly(face, x, s.y, 0.3, 0.7, 0.35 * k, 0.72 * k, H)).fill(lit ? PAL.windowLit : PAL.window);
              if (H > WALL_H && hash2(tx * 7 + 1, ty * 11) < 0.8) { const lit2 = hash2(tx + 5, ty * 3) > 0.6; w.poly(facePoly(face, x, s.y, 0.3, 0.7, (WALL_H + 22) / H, (WALL_H + 52) / H, H)).fill(lit2 ? PAL.windowLit : PAL.window); }
              const [wx, wy] = facePt(face, x, s.y, 0.5, 0.53 * k, H);
              if (lit) windows.push({ x: wx, y: wy, lit });
            }
          }
        }
      }
    const props = map.src ? map.src.propsIn(cx, cy) : this.byChunk[key] ?? [], lamps: { x: number; y: number }[] = [], puddles: Prop[] = [];
    for (const p of props) {
      const s = worldToScreen(p.x, p.y);
      if (p.kind === 'puddle') {
        const rx = 7 + p.v * 3;
        ground.ellipse(s.x, s.y, rx, rx / 2).fill({ color: PAL.puddle, alpha: 0.4 });
        ground.ellipse(s.x - rx * 0.2, s.y - 1, rx * 0.5, rx * 0.2).fill({ color: 0xcfdde4, alpha: 0.18 });
        puddles.push(p);
      } else if (p.kind === 'litter') {
        const cols = [0x8a8470, 0x5a6a72, 0x7a4a3a, 0x6a6a5a];
        ground.rect(s.x, s.y, 3, 2).fill({ color: cols[p.v], alpha: 0.9 });
        ground.rect(s.x + 6, s.y + 3, 2, 2).fill({ color: cols[(p.v + 1) % 4], alpha: 0.8 });
      } else if (p.kind === 'blood' || p.kind === 'corpse') {
        const n = p.kind === 'corpse' ? 5 : 3;
        for (let k = 0; k < n; k++) { const a = hash2(p.x * 3 + k, p.y * 7) * 6.28, d = hash2(p.x + k * 5, p.y) * 14, rr = 3 + hash2(p.x, p.y + k) * 7; ground.ellipse(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d * 0.5, rr, rr / 2).fill({ color: k % 2 ? 0x4a1512 : 0x5c1b16, alpha: 0.55 }); }
      } else if (p.kind === 'drive') {
        const a = worldToScreen(p.x - 0.5, p.y - 0.5), b2 = worldToScreen(p.x + 0.5, p.y - 0.5), c2 = worldToScreen(p.x + 0.5, p.y + 0.5), d2 = worldToScreen(p.x - 0.5, p.y + 0.5);
        ground.poly([a.x, a.y, b2.x, b2.y, c2.x, c2.y, d2.x, d2.y]).fill({ color: 0x77766c, alpha: 0.95 });
      } else if (p.kind === 'lamp') lamps.push({ x: p.x, y: p.y });
    }
    const roofs: Roof[] = [];
    const own = map.src ? map.src.ownBuildingsIn(cx, cy) : map.buildings.filter((b) => Math.floor(b.x / CHUNK) === cx && Math.floor(b.y / CHUNK) === cy);
    own.forEach((b) => {
      const g = drawRoof(b, wallHOf(b));
      g.zIndex = b.x + b.w + b.y + b.h + 0.9;
      this.objects.addChild(g);
      roofs.push({ b, g });
    });
    this.ground.addChild(ground);
    for (const w of walls.values()) this.objects.addChild(w);
    for (const e of nearWalls.values()) { this.objects.addChild(e.g); const nk = `${e.b.x},${e.b.y}`; let st = this.nearMap.get(nk); if (!st) this.nearMap.set(nk, st = new Set()); st.add(e.g); }
    const pg = buildProps(props);
    for (const g of pg) this.objects.addChild(g);
    this.roofs.push(...roofs);
    this.chunks.set(key, { cx, cy, ground, walls: [...walls.values(), ...[...nearWalls.values()].map((e) => e.g)], roofs, props: pg, lamps, windows, puddles });
    this.onLoad(key, { lamps, windows, puddles });
  }
}
