import { Container, Graphics, Rectangle, Texture } from 'pixi.js';
import { hash2, PAL, shade } from './palette';
import { TILE_H, TILE_W, worldToScreen } from './sim/iso';
import { Building, buildingAtTile, GameMap, Prop, Tile, tileAt } from './sim/map';
import { STYLE } from './sim/downtown';
import { buildProps } from './props';
import { drawRoof, wallColor } from './roofs';
import { facadeTex, faceMatrix, STOREY, storeysH, STYLE_WIN } from './facades';
import { windowSlot } from './sim/worldgen';
import { fateOf } from './sim/story';

export const WALL_H = 72;
/** Tall (two-storey looking) houses: roughly two in five. The upper floor is exterior only; the sim has one level. */
export const wallHOf = (b?: Building | null) => (b && b.kind === 'house' && (b.id ?? b.x * 31 + b.y) % 5 < 2 ? 132 : WALL_H);
/** Screen height of a building's top: tall houses and downtown storeys included. */
export const heightOf = (b: Building) => storeysH(b, wallHOf(b));
/**
 * Does a building of two or more storeys stand between the camera and a figure at (px, py)? A face covers the figure when the
 * ground point (px + t, py + t), t in (t0, H / 32], lies in its footprint; three rays cover the figure's width. t0 > 0 is for a point
 * raised off the ground (a window h px up sits on screen where ground point (x - h/32, y - h/32) does, and only cover nearer than t0 = h/32 counts).
 */
export function occludes(b: Building, px: number, py: number, t0 = 0): boolean {
  if (!b.floors || b.floors < 2) return false;
  const T = heightOf(b) / 32;
  for (const d of [-0.2, 0, 0.2]) {
    const x = px + d, y = py - d;
    if (Math.max(t0, b.x - x, b.y - y) < Math.min(T, b.x + b.w - x, b.y + b.h - y)) return true;
  }
  return false;
}
export const CHUNK = 16;
export interface Window { x: number; y: number; lit: boolean }
export type GroundTex = Partial<Record<'asphalt' | 'moss' | 'gravel' | 'water', Texture>>;
/** behind: the player stands behind this building, so it is see-through (entities inside stay hidden). */
export type Roof = { b: Building; g: Graphics; behind?: boolean };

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


/** Paint colour of the room a wall face looks into (nx, ny is a floor tile of the building): houses get a bedroom/bath side and a kitchen/living side. */
function roomPaint(b: Building, nx: number, ny: number): number {
  const k = Math.abs(b.id ?? b.x * 31 + b.y), east = b.kind === 'house' && nx - b.x > Math.round(b.w * 0.55);
  if (b.kind !== 'house') return [0xb8bcb0, 0x9aa8a0, 0xc0b8a0, 0xa8aeb4][k % 4];
  return east ? [0x8fb8c8, 0xc8aaa4, 0xa8b8a0, 0x9eb0c8][k % 4] : [0xa8c8b0, 0xd8c8a0, 0xb0a8c0, 0xc8b490][(k >> 2) % 4];
}
/** A frame, poster, clock or shelf on an interior wall face. v in 0..1 picks the kind. */
function wallDecor(w: Graphics, face: 'L' | 'R', x: number, y: number, k: number, H: number, v: number, sh: number) {
  const u0 = 0.28 + (v * 7 % 1) * 0.15;
  if (v < 0.3) { // framed picture
    w.poly(facePoly(face, x, y, u0, u0 + 0.4, 0.42 * k, 0.78 * k, H)).fill(shade(0x4a3828, sh));
    w.poly(facePoly(face, x, y, u0 + 0.05, u0 + 0.35, 0.47 * k, 0.73 * k, H)).fill(shade([0x6a8aa0, 0xa08a5a, 0x7a9a7a, 0xb07a6a][Math.floor(v * 13) % 4], sh));
  } else if (v < 0.55) { // poster
    w.poly(facePoly(face, x, y, u0, u0 + 0.28, 0.4 * k, 0.88 * k, H)).fill(shade([0xd8c8a0, 0xc86a5a, 0x5a7aa8, 0xe0d8c8][Math.floor(v * 29) % 4], sh));
    w.poly(facePoly(face, x, y, u0 + 0.05, u0 + 0.23, 0.55 * k, 0.65 * k, H)).fill(shade(0x2a2a2a, sh));
  } else if (v < 0.75) { // shelf with things on it
    w.poly(facePoly(face, x, y, 0.2, 0.8, 0.52 * k, 0.55 * k, H)).fill(shade(0x5a4230, sh));
    w.poly(facePoly(face, x, y, 0.26, 0.38, 0.55 * k, 0.68 * k, H)).fill(shade(0xb84a3a, sh)); w.poly(facePoly(face, x, y, 0.46, 0.56, 0.55 * k, 0.64 * k, H)).fill(shade(0x4a7a5a, sh)); w.poly(facePoly(face, x, y, 0.62, 0.74, 0.55 * k, 0.72 * k, H)).fill(shade(0xd0b050, sh));
  } else { // wall clock
    const [cx, cy] = facePt(face, x, y, 0.5, 0.7 * k, H);
    w.circle(cx, cy, 6).fill(shade(0xe8e4d8, sh)).stroke({ color: 0x2a2a2a, width: 1 }); w.moveTo(cx, cy).lineTo(cx, cy - 4).moveTo(cx, cy).lineTo(cx + 3, cy).stroke({ color: 0x222222, width: 1 });
  }
}

/** A world-aligned rectangle on the ground (tile units). */
const quad = (g: Graphics, x0: number, y0: number, x1: number, y1: number) => {
  const a = worldToScreen(x0, y0), b = worldToScreen(x1, y0), c = worldToScreen(x1, y1), d = worldToScreen(x0, y1);
  return g.poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y]);
};
/** Downtown paving by biome: sidewalk concrete, plaza pavers, parking-lot asphalt, building-site dirt. */
const PAVE = [0x77756e, 0x7d7466, 0x3a3e40, 0x625a4c];
function paveCol(bio: number, tx: number, ty: number, j: number): number {
  if (bio === 1) return shade(PAVE[1], (((tx >> 1) + (ty >> 1)) & 1 ? 1.07 : 0.94) * (0.97 + (j - 0.92) * 0.4));
  if (bio === 0) return shade(PAVE[0], j * ((tx + ty) & 1 ? 1.03 : 0.97));
  return shade(PAVE[bio] ?? PAVE[0], j);
}
/** Downtown kinds with a shop window and an awning on the street. */
const SHOPFRONT = new Set(['shop', 'diner', 'drugstore', 'convenience']);
const AWNING = [0x7a3a34, 0x3e5a4a, 0x384a62, 0x8a7448, 0x5a4a5a];

/** Add a window glow at screen (sx, sy) for a window h px up at world (wx, wy) on building `own`, unless a building in front hides it. */
type Glow = (wx: number, wy: number, h: number, own: Building | null, sx: number, sy: number) => void;
/** The upper storeys over one south- or east-edge tile of a building: a textured band from the ground-floor top to the roof, a slab line, a cornice and a few lit windows. */
function facadeBand(w: Graphics, b: Building, tx: number, ty: number, x: number, y: number, glow: Glow) {
  const H = heightOf(b), st = b.style ?? STYLE.grid, base = wallColor(b), win = STYLE_WIN[st], f = b.floors ?? 1;
  for (const face of ['L', 'R'] as const) {
    if (face === 'L' ? ty !== b.y + b.h - 1 : tx !== b.x + b.w - 1) continue;
    const sh = face === 'L' ? 1 : 0.72, band = (h0: number, h1: number) => facePoly(face, x, y, 0, 1, h0 / H, h1 / H, H);
    w.poly(band(WALL_H, H)).fill({ texture: facadeTex(st), matrix: faceMatrix(b, face, WALL_H), textureSpace: 'global', color: shade(base, sh) });
    w.poly(band(WALL_H - 2, WALL_H + 3)).fill(shade(base, sh * 0.78)); // slab over the ground floor
    if (st !== STYLE.skeleton) w.poly(band(H - 5, H)).fill(shade(base, sh * 1.15)); // cornice
    if (!win) continue;
    for (let k = 1; k < f; k++) { // a few windows lit, the odd one bright enough to glow at night
      const hv = hash2(tx * 31 + k * 7, ty * 17 + (face === 'L' ? 3 : 11));
      if (hv > 0.08) continue;
      const top = WALL_H + k * STOREY, u0 = face === 'L' ? win[0] / 32 : 1 - win[1] / 32, u1 = face === 'L' ? win[1] / 32 : 1 - win[0] / 32;
      w.poly(facePoly(face, x, y, u0, u1, (top - win[3]) / H, (top - win[2]) / H, H)).fill(PAL.windowLit);
      if (hv < 0.015) {
        const um = (u0 + u1) / 2, h = top - (win[2] + win[3]) / 2, [gx, gy] = facePt(face, x, y, um, h / H, H);
        glow(face === 'L' ? tx + um : tx + 1, face === 'L' ? ty + 1 : ty + um, h, b, gx, gy);
      }
    }
  }
}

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
  /** Box of every static chunk object (ground, walls, roofs, props) in world-container space, measured once at build so culling costs no bounds walks. */
  private boxes = new Map<Container, Rectangle>();

  constructor(private map: GameMap, private tex: GroundTex = {}) {
    this.objects.sortableChildren = true;
    this.cpr = Math.ceil(map.size / CHUNK);
    this.byChunk = map.src ? [] : Array.from({ length: this.cpr * this.cpr }, () => []);
    for (const p of map.props) this.byChunk[Math.floor(p.y / CHUNK) * this.cpr + Math.floor(p.x / CHUNK)]?.push(p);
  }

  get loaded() { return this.chunks.size; }

  /** Is ground point (x, y) behind a downtown building (other than `own`)? Its light would otherwise paint that building, since the light layer is not occluded. */
  private hidden(x: number, y: number, t0 = 0, own: Building | null = null) {
    const src = this.map.src;
    return !!src?.dt?.near(x, y, 40) && src.buildingsNear(x + 16, y + 16, 17).some((b) => b.id !== own?.id && occludes(b, x, y, t0));
  }

  /** Hide static objects outside the view rect (world-container space). Off-screen objects otherwise cost a scene walk and vertex packing every frame. */
  cull(x0: number, y0: number, x1: number, y1: number) {
    for (const [g, b] of this.boxes) g.renderable = b.x < x1 && b.x + b.width > x0 && b.y < y1 && b.y + b.height > y0;
  }

  private measure(g: Container) {
    const b = g.getLocalBounds(), sx = g.scale.x, sy = g.scale.y;
    const xa = g.x + b.minX * sx, xb = g.x + b.maxX * sx, ya = g.y + b.minY * sy, yb = g.y + b.maxY * sy;
    this.boxes.set(g, new Rectangle(Math.min(xa, xb), Math.min(ya, yb), Math.abs(xb - xa), Math.abs(yb - ya)));
  }

  /** Keep the chunks around tile (x, y) within `a` tiles loaded. `budget` chunks may be built this call (Infinity on first load). */
  update(x: number, y: number, a: number, budget = 1, ahead = 0) { // ahead: extra tiles toward +x+y, where towers below the screen rise into view
    const x0 = Math.max(0, Math.floor((x - a) / CHUNK)), x1 = Math.min(this.cpr - 1, Math.floor((x + a + ahead) / CHUNK));
    const y0 = Math.max(0, Math.floor((y - a) / CHUNK)), y1 = Math.min(this.cpr - 1, Math.floor((y + a + ahead) / CHUNK));
    for (const [k, c] of this.chunks) if (c.cx < x0 - 1 || c.cx > x1 + 1 || c.cy < y0 - 1 || c.cy > y1 + 1) this.drop(k, c);
    const want: [number, number, number][] = [];
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (!this.chunks.has(cy * this.cpr + cx)) want.push([cx, cy, Math.hypot((cx + 0.5) * CHUNK - x, (cy + 0.5) * CHUNK - y)]);
    want.sort((p, q) => p[2] - q[2]);
    for (let i = 0; i < want.length && i < budget; i++) this.build(want[i][0], want[i][1]);
  }

  /** Redraw the chunk holding tile (x, y) after a map edit (a smashed window): walls are drawn once at build, so the picture would keep the old tile. */
  rebuildAt(x: number, y: number) {
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), c = this.chunks.get(cy * this.cpr + cx);
    if (c) this.rebuild([c]);
  }

  /** Redraw every loaded chunk (a new game puts every map edit back). */
  rebuildAll() { this.rebuild([...this.chunks.values()]); }

  private rebuild(list: Chunk[]) {
    const fade = new Map<string, number>(); // keep each roof's current fade so a rebuilt roof does not flash back while the player is inside
    for (const c of list) for (const r of c.roofs) fade.set(`${r.b.x},${r.b.y}`, r.g.alpha);
    for (const c of list) { this.drop(c.cy * this.cpr + c.cx, c); this.build(c.cx, c.cy); }
    for (const r of this.roofs) { const a = fade.get(`${r.b.x},${r.b.y}`); if (a !== undefined) r.g.alpha = a; }
  }

  private drop(k: number, c: Chunk) {
    this.chunks.delete(k);
    for (const g of [c.ground, ...c.walls, ...c.props, ...c.roofs.map((r) => r.g)]) this.boxes.delete(g);
    c.ground.destroy(); for (const st of this.nearMap.values()) for (const w of c.walls) st.delete(w); for (const w of c.walls) w.destroy(); for (const p of c.props) p.destroy();
    for (const r of c.roofs) { r.g.destroy(); const i = this.roofs.indexOf(r); if (i >= 0) this.roofs.splice(i, 1); }
    this.onUnload(k);
  }

  private build(cx: number, cy: number) {
    const map = this.map, tex = this.tex, { size } = map, key = cy * this.cpr + cx;
    const at = (x: number, y: number) => tileAt(map, x, y);
    const ground = new Graphics(), walls = new Map<number, Graphics>(), windows: Window[] = [], nearWalls = new Map<string, { g: Graphics; b: Building }>();
    const nearG = (b: Building, d: number) => { // south and east walls of one building on one diagonal: they ghost out with its roof
      const nk = `${b.id ?? b.x * 31 + b.y}:${d}`; let e = nearWalls.get(nk);
      if (!e) { e = { g: new Graphics(), b }; e.g.zIndex = d + 1; nearWalls.set(nk, e); }
      return e.g;
    };
    const glow: Glow = (wx, wy, h, own, sx, sy) => { if (!this.hidden(wx - h / 32, wy - h / 32, h / 32, own)) windows.push({ x: sx, y: sy, lit: true }); };
    const tx0 = cx * CHUNK, ty0 = cy * CHUNK, tx1 = Math.min(size, tx0 + CHUNK), ty1 = Math.min(size, ty0 + CHUNK);
    for (let ty = ty0; ty < ty1; ty++)
      for (let tx = tx0; tx < tx1; tx++) {
        const t = at(tx, ty), s = worldToScreen(tx, ty), j = 0.92 + hash2(tx, ty) * 0.16;
        const isRoad = t === Tile.Road, isPave = t === Tile.Pave;
        const nearRoad = at(tx + 1, ty) === Tile.Road || at(tx - 1, ty) === Tile.Road || at(tx, ty + 1) === Tile.Road || at(tx, ty - 1) === Tile.Road;
        const bio = map.src ? map.src.biomeAt(tx, ty) : map.biome ? map.biome[ty * size + tx] : 0;
        let col: number;
        if (isRoad) col = shade(PAL.road, j);
        else if (t === Tile.Water) col = shade(PAL.water, j);
        else if (t === Tile.Floor) {
          const fb = buildingAtTile(map, tx, ty), fk = fb ? (fb.id ?? fb.x * 31 + fb.y) : 0;
          if (fb && fb.kind === 'house' && tx - fb.x > Math.round(fb.w * 0.55)) col = ((tx + ty) & 1) ? 0xd6dadb : [0x5f8fa6, 0x6a8a7a][fk % 2]; // bath and bedroom side: checker tile
          else if (fb && fb.kind === 'house' && ty - fb.y < 4) col = ((tx + ty) & 1) ? 0xcfcfc4 : 0x4c5a60; // kitchen band
          else if (fb && fb.kind === 'house') col = shade([0x6b4a34, 0x7a5a3c, 0x5c4a3c, 0x6f5a46][fk % 4], j * (((tx + ty) & 1) ? 1.06 : 0.97));
          else if (fb && (fb.kind === 'construction' || fb.kind === 'parking')) col = shade(fb.kind === 'parking' ? 0x55575a : 0x6a655a, j); // bare slab
          else if (fb) col = shade([0x8a8c84, 0x7b8085, 0x75786f][fk % 3], ((tx + ty) & 1) ? 1.1 : 0.92);
          else col = shade(PAL.floor, j);
        }
        else if (isPave) col = paveCol(bio, tx, ty, j);
        else if (nearRoad && bio !== 2) col = shade(PAL.verge, j);
        else col = shade(hash2(tx + 7, ty) > 0.5 ? GRASS_BIOME[bio] : GRASS_ALT[bio], j);
        diamond(ground, s.x, s.y).fill(col);
        const grain = isRoad ? tex.asphalt : t === Tile.Water ? tex.water : t === Tile.Floor ? undefined : isPave ? (bio === 2 ? tex.asphalt : bio === 3 ? tex.gravel : undefined) : nearRoad ? tex.gravel : tex.moss;
        if (grain && t !== Tile.Wall) diamond(ground, s.x, s.y).fill({ texture: grain, textureSpace: 'global', alpha: 0.38 });
        if (isRoad) { // centre-line dashes and zebra crossings
          let dx = 0, dy = 0, d = 0;
          if (map.src || map.dash) { d = map.src ? map.src.dashAt(tx, ty) : map.dash![ty * size + tx]; if (d === 1) dx = 1; else if (d === 2) dy = 1; }
          else if ((tx % 16 === 8) !== (ty % 16 === 8) && (tx % 16 === 8 ? ty : tx) % 2 === 0) { dx = tx % 16 === 8 ? 0 : 1; dy = tx % 16 === 8 ? 1 : 0; }
          if (dx || dy) {
            const a = worldToScreen(tx + 0.5 - dx * 0.3 - dy * 0.03, ty + 0.5 - dy * 0.3 - dx * 0.03), b = worldToScreen(tx + 0.5 + dx * 0.3 + dy * 0.03, ty + 0.5 + dy * 0.3 + dx * 0.03);
            const c2 = worldToScreen(tx + 0.5 + dx * 0.3 - dy * 0.03, ty + 0.5 + dy * 0.3 - dx * 0.03), d2 = worldToScreen(tx + 0.5 - dx * 0.3 + dy * 0.03, ty + 0.5 - dy * 0.3 + dx * 0.03);
            ground.poly([a.x, a.y, c2.x, c2.y, b.x, b.y, d2.x, d2.y]).fill({ color: PAL.roadLine, alpha: 0.55 });
          }
          else if (d === 3 && !(ty & 1)) quad(ground, tx, ty + 0.2, tx + 1, ty + 0.8).fill({ color: PAL.roadLine, alpha: 0.5 }); // bars run with the traffic
          else if (d === 4 && !(tx & 1)) quad(ground, tx + 0.2, ty, tx + 0.8, ty + 1).fill({ color: PAL.roadLine, alpha: 0.5 });
        }
        if (isPave) {
          if (bio === 2 && map.src?.dashAt(tx, ty) === 2) quad(ground, tx, ty, tx + 0.08, ty + 1).fill({ color: PAL.roadLine, alpha: 0.5 }); // parking stall line
          const curb = (x0: number, y0: number, x1: number, y1: number) => { const a = worldToScreen(x0, y0), b = worldToScreen(x1, y1); ground.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: 0x9a988e, width: 2, alpha: 0.75 }); };
          if (at(tx, ty + 1) === Tile.Road) curb(tx, ty + 1, tx + 1, ty + 1);
          if (at(tx + 1, ty) === Tile.Road) curb(tx + 1, ty, tx + 1, ty + 1);
          if (at(tx, ty - 1) === Tile.Road) curb(tx, ty, tx + 1, ty);
          if (at(tx - 1, ty) === Tile.Road) curb(tx, ty, tx, ty + 1);
          const n = at(tx, ty - 1), wv = at(tx - 1, ty); // contact shadow at the foot of a south or east wall
          if (n === Tile.Wall || n === Tile.Window) quad(ground, tx, ty, tx + 1, ty + 0.35).fill({ color: 0x000000, alpha: 0.16 });
          if (wv === Tile.Wall || wv === Tile.Window) quad(ground, tx, ty, tx + 0.35, ty + 1).fill({ color: 0x000000, alpha: 0.12 });
        }
        if (t === Tile.Floor) {
          const a = worldToScreen(tx, ty + 0.5), b = worldToScreen(tx + 1, ty + 0.5);
          ground.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: 0x000000, alpha: 0.18, width: 1 });
        }
        if (t === Tile.Wall || t === Tile.Window) {
          const isWin = t === Tile.Window;
          const b = buildingAtTile(map, tx, ty) ?? null, holdout = !isWin && !!b && fateOf(b) === 'holdout', boarded = holdout && windowSlot(b!, tx, ty), bi = b ? (b.id ?? b.x * 31 + b.y) : 0, d = tx + ty;
          const isNear = !!b && ty > b.y && tx > b.x; // every wall but the north and west edges ghosts out when you are inside (they hide the room from the camera)
          let w: Graphics | undefined;
          if (isNear) w = nearG(b!, d);
          else { w = walls.get(d); if (!w) { w = new Graphics(); w.zIndex = d + 1; walls.set(d, w); } }
          const H = wallHOf(b), x = s.x, y = s.y - H, k = WALL_H / H;
          const cedar = b ? wallColor(b) : PAL.basalt;
          const door = !!b && (b.door ? tx === b.door.x && ty === b.door.y : tx === b.x + 2 && ty === b.y + 4);
          const shop = !!b && b.floors !== undefined && SHOPFRONT.has(b.kind ?? '') && ty === b.y + b.h - 1;
          const FACES = [['L', 0, 1], ['R', 1, 0]] as const;
          const inner = (ex: number, ey: number) => { if (!b) return false; const nx = tx + ex, ny = ty + ey, nt = tileAt(map, nx, ny); return buildingAtTile(map, nx, ny) === b && nt !== Tile.Wall && nt !== Tile.Window; };
          for (const [face, ex, ey] of FACES) {
            const inn = inner(ex, ey), sh = face === 'L' ? 1.0 : 0.74;
            const col = inn ? shade(roomPaint(b!, tx + ex, ty + ey), sh * j) : shade(cedar, (face === 'L' ? 1.0 : 0.72) * j);
            w.poly(face === 'L' ? [x - TILE_W / 2, y + TILE_H / 2, x, y + TILE_H, x, y + TILE_H + H, x - TILE_W / 2, y + TILE_H / 2 + H] : [x + TILE_W / 2, y + TILE_H / 2, x, y + TILE_H, x, y + TILE_H + H, x + TILE_W / 2, y + TILE_H / 2 + H]).fill(col);
            if (!inn) for (let q = 1; q < 6; q++) {
              const [x0, y0] = facePt(face, x, s.y, 0, q / 6 * k, H), [x1, y1] = facePt(face, x, s.y, 1, q / 6 * k, H);
              w.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0x000000, alpha: 0.22, width: 1 });
            } else { // inside: baseboard, a lighter band above it and a top trim; occasional wall decor
              w.poly(facePoly(face, x, s.y, 0, 1, 0, 0.07 * k, H)).fill(shade(0x3a2c22, sh));
              w.poly(facePoly(face, x, s.y, 0, 1, 0.07 * k, 0.4 * k, H)).fill({ color: 0xffffff, alpha: 0.07 });
              w.poly(facePoly(face, x, s.y, 0, 1, 0.96 * k, 1.0 * k, H)).fill(shade(0xd8d0c0, sh));
              const hv = hash2(tx * 13 + ex, ty * 17 + ey);
              if (!isWin && !door && hv < 0.42) wallDecor(w, face, x, s.y, k, H, hv / 0.42, sh);
            }
          }
          if (b && b.kind === 'garage' && ty === b.y + b.h - 1 && !door && tx > b.x && tx < b.x + b.w - 1) { // roll-up door across the front
            w.poly(facePoly('L', x, s.y, 0.04, 0.96, 0.02 * k, 0.8 * k, H)).fill(0xc2c0b6);
            for (let q = 1; q < 8; q++) w.poly(facePoly('L', x, s.y, 0.04, 0.96, (0.02 + q * 0.0975) * k, (0.02 + q * 0.0975 + 0.012) * k, H)).fill({ color: 0x000000, alpha: 0.28 });
            w.poly(facePoly('L', x, s.y, 0.4, 0.6, 0.06 * k, 0.1 * k, H)).fill(0x6a6e70);
          }
          diamond(w, x, y).fill(b ? shade(cedar, 1.25) : PAL.basaltTop);
          if (b) {
            for (const [face, ex, ey] of FACES) {
              const inn = inner(ex, ey), nt = tileAt(map, tx + ex, ty + ey);
              if (nt === Tile.Wall || nt === Tile.Window) continue; // the face is pressed against the next wall tile: never seen, so no window (and no glow on the roof at night)
              if (door && !inn) continue;
              const planks = () => { // someone held out here (sim/story.ts): the window is boarded over from inside
                w.poly(facePoly(face, x, s.y, 0.3, 0.7, 0.35 * k, 0.72 * k, H)).fill(0x1a1c1e);
                for (const [v0, v1] of [[0.38, 0.47], [0.5, 0.59], [0.62, 0.7]]) w.poly(facePoly(face, x, s.y, 0.24, 0.76, v0 * k, v1 * k, H)).fill(shade(0x8a6a40, face === 'L' ? 1 : 0.78)).stroke({ color: 0x2b1f12, width: 0.8 });
              };
              if (boarded) { planks(); continue; } // a real window slot: planks inside and out
              if (!isWin && (inn || hash2(tx * 3 + (face === 'L' ? 1 : 2), ty * 5) < 0.62)) continue; // real windows always show a pane; the rest is sparse decoration
              if (holdout) { planks(); continue; } // the decorative panes of a holdout house are boarded too
              const lit = hash2(tx, ty * 9 + 4) > 0.55;
              const big = shop && isWin && face === 'L' && !inn; // a shop window fills the bay
              w.poly(facePoly(face, x, s.y, big ? 0.06 : 0.3, big ? 0.94 : 0.7, (big ? 0.1 : 0.35) * k, (big ? 0.74 : 0.72) * k, H)).fill(inn ? 0x2a3a4a : lit ? PAL.windowLit : PAL.window);
              if (inn) { // curtains: two drapes and a rail
                const cc = [0xb8a888, 0x8a6a6a, 0x7a8a7a, 0xc8c0b0][Math.floor(hash2(tx, ty) * 4)], sh2 = face === 'L' ? 1 : 0.74;
                w.poly(facePoly(face, x, s.y, 0.22, 0.42, 0.3 * k, 0.8 * k, H)).fill(shade(cc, sh2)); w.poly(facePoly(face, x, s.y, 0.58, 0.78, 0.3 * k, 0.8 * k, H)).fill(shade(cc, sh2 * 0.92));
                w.poly(facePoly(face, x, s.y, 0.18, 0.82, 0.78 * k, 0.82 * k, H)).fill(shade(0x4a3a2c, sh2));
              }
              if (!inn && H > WALL_H && hash2(tx * 7 + 1, ty * 11) < 0.8) { const lit2 = hash2(tx + 5, ty * 3) > 0.6; w.poly(facePoly(face, x, s.y, 0.3, 0.7, (WALL_H + 22) / H, (WALL_H + 52) / H, H)).fill(lit2 ? PAL.windowLit : PAL.window); }
              const [wx, wy] = facePt(face, x, s.y, 0.5, 0.53 * k, H);
              if (lit && !inn) glow(face === 'L' ? tx + 0.5 : tx + 1, face === 'L' ? ty + 1 : ty + 0.5, 0.53 * WALL_H, b, wx, wy);
            }
            if (shop) { // a striped canvas awning over the shop front
              const ac = AWNING[bi % AWNING.length], ox = -14, oy = 19;
              for (const [u0, u1, c] of [[0, 0.5, ac], [0.5, 1, 0xb8ad94]] as const) {
                const p0 = facePt('L', x, s.y, u0, 0.97 * k, H), p1 = facePt('L', x, s.y, u1, 0.97 * k, H);
                w.poly([p0[0], p0[1], p1[0], p1[1], p1[0] + ox, p1[1] + oy, p0[0] + ox, p0[1] + oy]).fill(shade(c, 0.9));
              }
              const p0 = facePt('L', x, s.y, 0, 0.97 * k, H), p1 = facePt('L', x, s.y, 1, 0.97 * k, H);
              w.moveTo(p0[0] + ox, p0[1] + oy).lineTo(p1[0] + ox, p1[1] + oy).stroke({ color: shade(ac, 0.6), width: 3 });
            }
          }
        }
        if (t === Tile.Wall || t === Tile.Window || t === Tile.Floor || t === Tile.Obstacle) { // upper storeys rise over the south and east edges
          const tb = buildingAtTile(map, tx, ty);
          if (tb && tb.floors && tb.floors > 1 && (tx === tb.x + tb.w - 1 || ty === tb.y + tb.h - 1)) facadeBand(nearG(tb, tx + ty), tb, tx, ty, s.x, s.y, glow);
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
      } else if (p.kind === 'note') { // a sheet of paper with a few lines of writing, so a READ spot can be seen before it is reached
        ground.poly([s.x - 7, s.y, s.x, s.y - 3.5, s.x + 7, s.y, s.x, s.y + 3.5]).fill({ color: 0xe8e0c8, alpha: 0.95 });
        for (let k = -1; k <= 1; k++) ground.moveTo(s.x - 3 + k * 1.6, s.y - 0.8 + k * 0.8).lineTo(s.x + 1 + k * 1.6, s.y - 2.8 + k * 0.8).stroke({ color: 0x4a4a5a, width: 0.6, alpha: 0.8 });
      } else if (p.kind === 'drive') {
        const a = worldToScreen(p.x - 0.5, p.y - 0.5), b2 = worldToScreen(p.x + 0.5, p.y - 0.5), c2 = worldToScreen(p.x + 0.5, p.y + 0.5), d2 = worldToScreen(p.x - 0.5, p.y + 0.5);
        ground.poly([a.x, a.y, b2.x, b2.y, c2.x, c2.y, d2.x, d2.y]).fill({ color: 0x77766c, alpha: 0.95 });
      } else if (p.kind === 'lamp' && !this.hidden(p.x, p.y)) lamps.push({ x: p.x, y: p.y });
    }
    const roofs: Roof[] = [];
    const own = map.src ? map.src.ownBuildingsIn(cx, cy) : map.buildings.filter((b) => Math.floor(b.x / CHUNK) === cx && Math.floor(b.y / CHUNK) === cy);
    own.forEach((b) => {
      const g = drawRoof(b, heightOf(b));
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
    const c = this.chunks.get(key)!;
    for (const g of [ground, ...c.walls, ...pg, ...roofs.map((r) => r.g)]) this.measure(g);
    this.onLoad(key, { lamps, windows, puddles });
  }
}
