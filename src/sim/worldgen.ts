import { Building, ChunkSource, GameMap, hash, Place, Prop, PropKind, Tile, vnoise } from './map';
import { furnishing } from './furniture';
import { storyClutter, windowFate } from './story';
import { OUT_SOLID, OUT_NAMES, outIdx } from './dress';
import type { LL, RegionData, RoadClass } from './region';
import { CITY_CORES, POI_SIZE } from './region';
import { Downtown, DT } from './downtown';

/** The playable square at one metre per tile: 5120 tiles = 5 km, sectors of 256 tiles (20 x 20), chunks of 64 tiles (80 x 80). */
export const WORLD = 5120;
export const CH = 64;
export const CPR = WORLD / CH;
export const SECTOR = 256;
const COARSE = 8; // zone resolution in tiles
const CN = WORLD / COARSE;

export interface Chunk {
  cx: number; cy: number; use: number;
  tiles: Uint8Array; biome: Uint8Array; dash: Uint8Array; bidx: Int16Array;
  /** Buildings that touch this chunk, and the ones whose north-west corner is in it. */
  buildings: Building[]; own: Building[]; props: Prop[];
}

export { hash };

interface Seg { x0: number; y0: number; x1: number; y1: number; len: number; cum: number; w: number; cls: RoadClass | 'river'; vertical: boolean }
const ROAD_W: Record<RoadClass, number> = { hwy: 14, art: 10, col: 7 };
const PX = 80, PY = 56, OX = 5, OY = 3; // street lattice pitch and phase (tiles)
const Z = { none: 0, urban: 1, suburb: 2, industrial: 3, forest: 4, mountain: 5, mesa: 6, park: 7, farm: 8 } as const;
const ZONE_OF: Record<string, number> = Z;
/** Downtown kinds with a shop window on the street (some come smashed). */
const STOREFRONT = new Set(['shop', 'diner', 'drugstore', 'convenience']);

const inPoly = (x: number, y: number, p: number[][]) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
};
function distSeg(s: Seg, x: number, y: number): { d: number; t: number } {
  const dx = s.x1 - s.x0, dy = s.y1 - s.y0, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((x - s.x0) * dx + (y - s.y0) * dy) / l2)) : 0;
  return { d: Math.hypot(x - (s.x0 + dx * t), y - (s.y0 + dy * t)), t };
}

/** The whole region, generated lazily. Coarse layers (zone, roads, water, points of interest) are resident and small; tiles exist only for chunks near the player. */
/** Interior walls (with doorways): one partition for a house, a 16 x 12 room grid for big buildings. (lx, ly) is building-local. */
export function partition(b: Building, lx: number, ly: number): boolean {
  if (b.kind === 'parking' || b.kind === 'construction' || lx <= 0 || ly <= 0 || lx >= b.w - 1 || ly >= b.h - 1) return false;
  const big = b.w >= 28 && b.h >= 16, px = big ? 16 : Math.round(b.w * 0.55), py = big ? 12 : 0;
  return (!!px && lx % px === 0 && ly % 12 !== 5 && ly % 12 !== 6) || (!!py && ly % py === 0 && lx % 16 !== 8 && lx % 16 !== 9);
}
/** An outer wall tile that holds a window: about one in four along each wall, none at the corners or beside the door. */
export function windowSlot(b: Building, x: number, y: number): boolean {
  if (b.kind === 'parking' || b.kind === 'construction') return false;
  const lx = x - b.x, ly = y - b.y, door = b.door ?? { x: b.x + 2, y: b.y + b.h - 1 };
  const edge = lx === 0 || lx === b.w - 1 ? ly > 1 && ly < b.h - 2 : (ly === 0 || ly === b.h - 1) && lx > 1 && lx < b.w - 2;
  return edge && hash(x * 7 + 3, y * 13 + 5) < 0.28 && Math.abs(x - door.x) + Math.abs(y - door.y) > 2;
}

export class RegionWorld implements ChunkSource {
  readonly zone = new Uint8Array(CN * CN);
  readonly places: Place[];
  /** Vector layers in tile coordinates, for drawing the regional map. */
  readonly vec = { roads: [] as { cls: string; pts: [number, number][] }[], rivers: [] as [number, number][][], lakes: [] as [number, number][][], pois: [] as { kind: string; x: number; y: number }[] };
  readonly start: { x: number; y: number };
  private roads: Seg[][] = []; private rivers: Seg[][] = [];
  private lakes: { poly: number[][]; x0: number; y0: number; x1: number; y1: number }[][] = [];
  private plots: { x: number; y: number; w: number; h: number }[][] = [];
  private poiBuildings: Building[][] = [];
  private lotCache = new Map<number, Building[]>();
  private chunks: (Chunk | undefined)[] = new Array(CPR * CPR);
  private loaded = 0; private tick = 0; private last: Chunk | null = null;
  private diffs = new Map<number, Map<number, number>>();
  readonly cap: number;
  /** Chunk generation statistics (dev). */
  stats = { made: 0, ms: 0, maxMs: 0 };
  private sT = 0; private sD = 0; private sB = 0; private sTree = false;
  /** The dense downtown grid, when the region has a city core inside it. */
  readonly dt: Downtown | null = null;

  constructor(readonly data: RegionData, cap = 900) {
    this.cap = cap;
    const latSpan = (WORLD * data.tileMeters) / 111200;
    const lonSpan = (WORLD * data.tileMeters) / (111320 * Math.cos(((data.north - latSpan / 2) * Math.PI) / 180));
    const toT = (p: LL): [number, number] => [((p[1] - data.west) / lonSpan) * WORLD, ((data.north - p[0]) / latSpan) * WORLD];
    for (let i = 0; i < CPR * CPR; i++) { this.roads.push([]); this.rivers.push([]); this.lakes.push([]); this.plots.push([]); this.poiBuildings.push([]); }
    // zones, at coarse resolution
    for (const a of data.areas) {
      const poly = a.poly.map(toT).map(([x, y]) => [x / COARSE, y / COARSE]);
      const x0 = Math.max(0, Math.floor(Math.min(...poly.map((q) => q[0])))), x1 = Math.min(CN - 1, Math.ceil(Math.max(...poly.map((q) => q[0]))));
      const y0 = Math.max(0, Math.floor(Math.min(...poly.map((q) => q[1])))), y1 = Math.min(CN - 1, Math.ceil(Math.max(...poly.map((q) => q[1]))));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inPoly(x + 0.5, y + 0.5, poly)) this.zone[y * CN + x] = ZONE_OF[a.kind];
    }
    const bucket = (s: Seg, into: Seg[][], pad: number) => {
      const bx0 = Math.max(0, Math.floor((Math.min(s.x0, s.x1) - pad) / CH)), bx1 = Math.min(CPR - 1, Math.floor((Math.max(s.x0, s.x1) + pad) / CH));
      const by0 = Math.max(0, Math.floor((Math.min(s.y0, s.y1) - pad) / CH)), by1 = Math.min(CPR - 1, Math.floor((Math.max(s.y0, s.y1) + pad) / CH));
      for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) if (distSeg(s, (bx + 0.5) * CH, (by + 0.5) * CH).d <= CH * 0.71 + pad) into[by * CPR + bx].push(s);
    };
    const polyline = (pts: [number, number][], w: number, cls: Seg['cls'], into: Seg[][], pad: number) => {
      let cum = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], len = Math.hypot(x1 - x0, y1 - y0);
        bucket({ x0, y0, x1, y1, len, cum, w, cls, vertical: Math.abs(y1 - y0) > Math.abs(x1 - x0) }, into, pad + w / 2 + 3); cum += len;
      }
    };
    for (const r of data.roads) { this.vec.roads.push({ cls: r.cls, pts: r.pts.map(toT) }); polyline(r.pts.map(toT), ROAD_W[r.cls], r.cls, this.roads, 2); }
    for (const w of data.water) {
      const pts = w.pts.map(toT);
      (w.kind === 'river' ? this.vec.rivers : this.vec.lakes).push(pts);
      if (w.kind === 'river') polyline(pts, Math.max(6, w.width ?? 20), 'river', this.rivers, 4);
      else {
        const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), L = { poly: pts, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
        for (let by = Math.max(0, Math.floor(L.y0 / CH)); by <= Math.min(CPR - 1, Math.floor(L.y1 / CH)); by++) for (let bx = Math.max(0, Math.floor(L.x0 / CH)); bx <= Math.min(CPR - 1, Math.floor(L.x1 / CH)); bx++) this.lakes[by * CPR + bx].push(L);
      }
    }
    this.places = data.places.map((p) => { const [x, y] = toT([p.lat, p.lon]); return { kind: p.kind, name: p.name, x, y }; });
    const core = data.core ?? CITY_CORES[data.id];
    if (core) { // downtown grid at the core, then open ground around it becomes city (dense blocks first, houses further out)
      const [kx, ky] = toT([core.lat, core.lon]), R = core.ring / data.tileMeters;
      if (kx > 400 && ky > 400 && kx < WORLD - 400 && ky < WORLD - 400) {
        const dt = new Downtown(Math.round(kx), Math.round(ky));
        (this as { dt: Downtown | null }).dt = dt;
        for (let y = Math.max(0, Math.floor((ky - R) / COARSE)); y <= Math.min(CN - 1, Math.ceil((ky + R) / COARSE)); y++) for (let x = Math.max(0, Math.floor((kx - R) / COARSE)); x <= Math.min(CN - 1, Math.ceil((kx + R) / COARSE)); x++) {
          const k = y * CN + x, tx = x * COARSE + 4, ty = y * COARSE + 4;
          if (dt.has(tx, ty)) this.zone[k] = Z.urban;
          else if (this.zone[k] === Z.none && Math.hypot(tx - kx, ty - ky) < R * (0.8 + 0.4 * vnoise(tx / 300, ty / 300))) this.zone[k] = Z.suburb;
        }
        this.places.push({ kind: 'district', name: core.name, x: kx, y: ky });
      }
    }
    // points of interest: nudge each plot off roads and water, then register its plot and building
    for (const p of data.pois) {
      const [w, h] = POI_SIZE[p.kind] ?? [24, 14], [cx, cy] = toT([p.lat, p.lon]);
      this.vec.pois.push({ kind: p.kind, x: cx, y: cy });
      for (let r = 0; r < 120; r += 6) {
        let placed = false;
        for (let a = 0; a < (r ? 12 : 1) && !placed; a++) {
          const x0 = Math.round(cx - w / 2 + Math.cos((a / 12) * 6.283) * r), y0 = Math.round(cy - h / 2 + Math.sin((a / 12) * 6.283) * r);
          if (!this.areaFree(x0 - 3, y0 - 3, w + 14, h + 16, 8)) continue;
          const b = this.makeBuilding(x0, y0, w, h, p.kind, p.name, 0.5);
          const plot = { x: x0 - 3, y: y0 - 3, w: w + 14, h: h + 14 };
          this.addTo(this.plots, plot.x, plot.y, plot.w, plot.h, plot); this.addTo(this.poiBuildings, b.x, b.y, b.w, b.h, b); placed = true;
        }
        if (placed) break;
      }
    }
    const [sx, sy] = toT([data.start.lat, data.start.lon]);
    this.start = this.findRoad(sx, sy);
  }

  private addTo<T>(into: T[][], x: number, y: number, w: number, h: number, v: T) {
    for (let by = Math.max(0, y >> 6); by <= Math.min(CPR - 1, (y + h) >> 6); by++) for (let bx = Math.max(0, x >> 6); bx <= Math.min(CPR - 1, (x + w) >> 6); bx++) into[by * CPR + bx].push(v);
  }

  /** A road tile near (x, y) that has open ground around it, for the starting point. */
  private findRoad(x: number, y: number) {
    for (let r = 0; r < 200; r += 2) for (let a = 0; a < 16; a++) {
      const px = Math.round(x + Math.cos(a / 16 * 6.283) * r), py = Math.round(y + Math.sin(a / 16 * 6.283) * r);
      if (this.kind(px, py) === Tile.Road && this.kind(px + 2, py) === Tile.Road && this.kind(px, py + 2) === Tile.Road && !this.plotAt(px, py)) return { x: px + 0.5, y: py + 0.5 };
    }
    return { x: x + 0.5, y: y + 0.5 };
  }

  zoneAt(x: number, y: number): number {
    const jx = (vnoise(x / 19, y / 19) * 12 - 6) | 0, jy = (vnoise(x / 23 + 9, y / 23) * 12 - 6) | 0;
    const cx = Math.min(CN - 1, Math.max(0, (x + jx) >> 3)), cy = Math.min(CN - 1, Math.max(0, (y + jy) >> 3));
    return this.zone[cy * CN + cx];
  }
  private plotAt(x: number, y: number): boolean {
    const l = this.plots[(y >> 6) * CPR + (x >> 6)];
    for (let i = 0; i < l.length; i++) { const p = l[i]; if (x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h) return true; }
    return false;
  }
  /** Is the footprint open ground (no road, water or rock)? Samples corners, edges and centre. */
  private areaFree(x0: number, y0: number, w: number, h: number, step: number): boolean {
    for (let y = y0; y <= y0 + h; y += step) for (let x = x0; x <= x0 + w; x += step) { const k = this.kind(Math.min(x, x0 + w), Math.min(y, y0 + h)); if (k === Tile.Road || k === Tile.Water || k === Tile.Wall) return false; }
    return !this.plotAt(x0, y0) && !this.plotAt(x0 + w, y0 + h);
  }

  /** Base terrain of one tile: Road, Water, Wall (rock), Obstacle (tree) or Grass. Also fills the dash, biome and tree scratch fields. */
  private kind(x: number, y: number): Tile {
    this.sD = 0; this.sTree = false; this.sB = 0;
    if (x <= 0 || y <= 0 || x >= WORLD - 1 || y >= WORLD - 1) return Tile.Wall;
    const bk = (y >> 6) * CPR + (x >> 6), dt = this.dt, inDt = dt !== null && dt.has(x, y);
    // data roads win over everything (a road over water is a bridge); inside downtown only highways, the grid has its own streets
    for (const s of this.roads[bk]) {
      if (inDt && s.cls !== 'hwy') continue;
      const { d, t } = distSeg(s, x + 0.5, y + 0.5);
      if (d <= s.w / 2) { if (s.cls !== 'col' && d < 0.8 && ((s.cum + t * s.len) % 12) < 6) this.sD = s.vertical ? 2 : 1; return Tile.Road; }
    }
    const dk = inDt && !this.plotAt(x, y) ? dt!.tile(x, y) : -1;
    if (dk === Tile.Road && dt!.avenue) { this.sD = dt!.dash; return Tile.Road; }
    const zone = this.zoneAt(x, y);
    const wx = x + 2.2 * Math.sin(y * 0.045 + 1.3), wy = y + 2.2 * Math.cos(x * 0.038);
    for (const s of this.rivers[bk]) if (distSeg(s, wx, wy).d <= s.w / 2) return Tile.Water;
    for (const l of this.lakes[bk]) if (x >= l.x0 && x <= l.x1 && y >= l.y0 && y <= l.y1 && inPoly(x + 0.5, y + 0.5, l.poly)) return Tile.Water;
    if (dk >= 0) { this.sB = dt!.bio; this.sD = dt!.dash; return dk as Tile; }
    const urbanish = zone === Z.urban || zone === Z.suburb || zone === Z.industrial;
    if (urbanish && !this.plotAt(x, y) && !(zone === Z.suburb && this.field(x, y))) {
      const a = x - OX, b = y - OY, px = ((a % PX) + PX) % PX, py = ((b % PY) + PY) % PY, ia = Math.floor(a / PX), ib = Math.floor(b / PY);
      const wx2 = ia % 4 === 0 ? 9 : 6, wy2 = ib % 4 === 0 ? 9 : 6;
      if (px < wx2 || py < wy2) {
        if (px === (wx2 >> 1) && py >= wy2 && ia % 4 === 0 && (y >> 3) % 2 === 0) this.sD = 2;
        else if (py === (wy2 >> 1) && px >= wx2 && ib % 4 === 0 && (x >> 3) % 2 === 0) this.sD = 1;
        return Tile.Road;
      }
    }
    if (zone === Z.suburb && this.field(x, y)) this.sB = 1;
    if (zone === Z.mountain) {
      const n = vnoise(x / 38, y / 38), n2 = vnoise(x / 11 + 40, y / 11);
      this.sB = n > 0.55 ? 3 : 2;
      if (n > 0.62 && n2 > 0.35) return Tile.Wall;
      if (n2 > 0.5 - (n - 0.5) * 0.3 && hash(x, y, 1) < 0.3) { this.sTree = true; return Tile.Obstacle; }
    } else if (zone === Z.forest) {
      this.sB = 2;
      if (vnoise(x / 12 + 40, y / 12) > 0.36 && hash(x, y, 2) < 0.36) { this.sTree = true; return Tile.Obstacle; }
    } else if (zone === Z.mesa) {
      this.sB = 3;
      if (this.zoneAt(x - 4, y) !== Z.mesa || this.zoneAt(x + 4, y) !== Z.mesa || this.zoneAt(x, y - 4) !== Z.mesa || this.zoneAt(x, y + 4) !== Z.mesa) { if (((x >> 5) + (y >> 5)) % 3 !== 0) return Tile.Wall; }
      else if (vnoise(x / 9, y / 9) > 0.7 && hash(x, y, 3) < 0.04) return Tile.Obstacle;
    } else if (zone === Z.none || zone === Z.farm) {
      this.sB = 1;
      if (vnoise(x / 70, y / 70) > 0.5 && vnoise(x / 26 + 9, y / 26) > 0.5 && hash(x, y, 4) < 0.16) { this.sTree = true; return Tile.Obstacle; }
    } else if (zone === Z.park) { if (hash(x, y, 5) < 0.015) { this.sTree = true; return Tile.Obstacle; } }
    else if (urbanish && hash(x, y, 6) < 0.011 && vnoise(x / 30, y / 30) > 0.25) { this.sTree = true; return Tile.Obstacle; }
    return Tile.Grass;
  }
  private field = (x: number, y: number) => vnoise(x / 200 + 11, y / 200 + 5) > 0.7;

  /** One building from a lot: edge walls, one door in the south wall, a floor. */
  private makeBuilding(x: number, y: number, w: number, h: number, kind: string, name: string, doorU: number): Building {
    const dx = x + 2 + Math.floor(doorU * Math.max(1, w - 5));
    return { x, y, w, h, door: { x: dx, y: y + h - 1 }, kind, name, id: y * WORLD + x };
  }

  /** Front yard of a house (decided from the building alone, so every chunk it touches agrees): driveway to the street, hedges, mailbox, a couple of trees. */
  private yard(c: Chunk, b: Building, x0: number, y0: number) {
    const dx = b.door!.x, y1 = b.y + b.h, id = b.id ?? 0;
    let k = 0; while (k < 18 && this.kind(dx, y1 + k) !== Tile.Road) k++;
    const put = (x: number, y: number, kind: PropKind, v = 0, solid = false) => {
      if (x < x0 || x >= x0 + CH || y < y0 || y >= y0 + CH) return;
      const i = (y - y0) * CH + (x - x0); if (c.tiles[i] !== Tile.Grass) return;
      if (solid) c.tiles[i] = Tile.Obstacle;
      c.props.push({ kind, x: x + 0.5, y: y + 0.5, r: 0, v });
    };
    if (hash(id, 4, 200) < 0.75) { // side fences, with a gap or two so nobody is walled in
      const g1 = b.y + 2 + Math.floor(hash(id, 5, 200) * 6);
      const pk = hash(id, 6, 200) < 0.5 ? 1 : 0; // v bit 0: white picket; bit 1: runs along x
      for (const fx of [b.x - 2, b.x + b.w + 1]) for (let fy = b.y - 1; fy <= y1 + 3; fy++) if (fy !== g1 && fy !== g1 + 1) put(fx, fy, 'fence', pk, true);
      if (hash(id, 7, 200) < 0.6) for (let fx = b.x - 1; fx <= b.x + b.w; fx++) if (fx !== b.x + 3) put(fx, b.y - 2, 'fence', pk | 2, true); // back fence, one gap
      if (pk && hash(id, 8, 200) < 0.6) for (let fx = b.x - 1; fx <= b.x + b.w; fx++) if (Math.abs(fx - dx) > 2 && fx !== b.x - 1 && fx !== b.x + b.w) put(fx, y1 + 2, 'fence', 3, true); // picket front, with a wide gap at the path
    }
    { // yard dressing: bushes, gardens and the odds and ends of a lived-in lot
      const dsp = (n: (typeof OUT_NAMES)[number], x: number, y: number) => put(x, y, 'spr', outIdx(n), OUT_SOLID.has(n)), rr = (q: number) => hash(id, q, 210);
      const bx0 = b.x - 1, bx1 = b.x + b.w, by0 = b.y - 1;
      for (let xx = b.x + 1; xx < b.x + b.w - 1; xx += 2) if (Math.abs(xx - dx) > 2 && rr(xx) < 0.5) dsp(rr(xx + 100) < 0.5 ? 'bush' : 'bush_flowers', xx, y1); // foundation planting along the front
      if (rr(40) < 0.4) dsp('shed', b.x + 1 + Math.floor(rr(41) * (b.w - 3)), by0 - 3 - Math.floor(rr(42) * 2));
      const back = [['grill', 1], ['doghouse', 2], ['trampoline', 3], ['garden_bed', 4], ['wheelbarrow', 5], ['picnic_table', 6], ['propane', 7], ['firewood', 8], ['swing', 9], ['ac_unit', 10], ['tires', 11], ['bin', 12]] as const;
      for (const [n, q] of back) if (rr(q) < 0.32) dsp(n, b.x + 1 + Math.floor(rr(q + 50) * (b.w - 2)), by0 - 1 - Math.floor(rr(q + 70) * 3));
      if (rr(20) < 0.5) dsp('garden_bed', bx0 + 1, by0 - 1);
      if (rr(21) < 0.4) dsp('bin', b.x + 1, y1 + 1);
      if (rr(22) < 0.35) dsp('trash_bag_pile', bx1, y1 + 1);
      if (rr(23) < 0.3) dsp('bush_dry', bx0, y1 + 1);
    }
    put(dx, y1, 'porch', 0);
    const drive = k >= 3 && k <= 16 && hash(id, 1, 200) < 0.85;
    if (drive) for (let yy = y1; yy < y1 + k; yy++) for (let xx = dx - 1; xx <= dx + 1; xx++) put(xx, yy, 'drive');
    if (drive) { put(dx + 3, y1 + k - 1, 'mailbox'); if (hash(id, 2, 200) < 0.5) put(dx - 3, y1 + k - 1, 'mailbox'); }
    const hedgeY = y1 + 1 + Math.floor(hash(id, 3, 200) * 2);
    if (hash(id, 4, 200) < 0.65) for (let xx = b.x; xx <= dx - 3; xx++) put(xx, hedgeY, 'hedge', Math.floor(hash(xx, id, 201) * 3), true);
    if (hash(id, 5, 200) < 0.45) for (let xx = dx + 3; xx < b.x + b.w; xx++) put(xx, hedgeY, 'hedge', Math.floor(hash(xx, id, 202) * 3), true);
    for (let t = 0; t < 3; t++) if (hash(id, 6 + t, 200) < 0.7) { const tx = b.x - 2 + Math.floor(hash(id, 10 + t, 200) * (b.w + 4)), ty = b.y + b.h + 3 + Math.floor(hash(id, 20 + t, 200) * 5); if (!drive || Math.abs(tx - dx) > 3) put(tx, ty, 'tree', Math.floor(hash(tx, ty, 203) * 3), true); }
    if (hash(id, 30, 200) < 0.6) put(b.x - 2, b.y + 1 + Math.floor(hash(id, 31, 200) * (b.h - 2)), 'tree', 1, true);
  }

  /** The lattice lots of one block: houses, shops or warehouses, decided by the zone and by the hash of the block. */
  private lots(ia: number, ib: number): Building[] {
    const key = (ia + 2) * 4096 + ib + 2;
    let out = this.lotCache.get(key);
    if (out) return out;
    out = [];
    const bx0 = OX + ia * PX, by0 = OY + ib * PY;
    if (bx0 > 0 && by0 > 0 && bx0 + PX < WORLD && by0 + PY < WORLD) {
      const zone = this.zoneAt(bx0 + 40, by0 + 28), wx = ia % 4 === 0 ? 9 : 6, wy = ib % 4 === 0 ? 9 : 6;
      const tryAdd = (x0: number, y0: number, w: number, h: number, kind: string, name: string, u: number) => {
        if (this.areaFree(x0 - 2, y0 - 2, w + 4, h + 4, 4) && !this.insideAnyPlot(x0, y0, w, h) && !this.dt?.overlaps(x0 - 4, y0 - 4, w + 8, h + 8)) out!.push(this.makeBuilding(x0, y0, w, h, kind, name, u));
      };
      const r = (k: number) => hash(ia, ib, k);
      if (zone === Z.suburb && !this.field(bx0 + 40, by0 + 28)) {
        for (let row = 0; row < 2; row++) for (let k = 0; k < 4; k++) {
          if (r(10 + row * 4 + k) < 0.14) continue;
          const w = 10 + Math.floor(r(20 + row * 4 + k) * 3), h = 9 + Math.floor(r(30 + row * 4 + k) * 3);
          const x0 = bx0 + wx + 3 + k * 17 + Math.floor(r(40 + k) * 2), y0 = row === 0 ? by0 + wy + 4 : by0 + PY - 4 - h;
          if (x0 + w > bx0 + PX - 2) continue;
          tryAdd(x0, y0, w, h, 'house', 'House', r(50 + row * 4 + k));
          { // an attached garage on the east side when the neighbour leaves room: makes an L-shaped footprint
            const nxt = k < 3 && r(10 + row * 4 + k + 1) >= 0.14 ? bx0 + wx + 3 + (k + 1) * 17 + Math.floor(r(40 + k + 1) * 2) : bx0 + PX - 2;
            if (r(90 + row * 4 + k) < 0.5 && x0 + w + 5 + 1 < nxt) tryAdd(x0 + w, y0 + h - 7, 5, 7, 'garage', 'Garage', 0.4);
          }
        }
      } else if (zone === Z.urban) {
        const SHOPS = ['Corner shop', 'Hardware', 'Pharmacy', 'Diner', 'Salon', 'Laundromat', 'Bakery', 'Pawn shop', 'Offices', 'Apartments'];
        for (let k = 0; k < 2; k++) {
          if (r(60 + k) < 0.1) continue;
          const w = 28 + Math.floor(r(62 + k) * 8), h = 14 + Math.floor(r(64 + k) * 7);
          tryAdd(bx0 + wx + 4 + k * 36, by0 + PY - 4 - h, w, h, r(66 + k) < 0.3 ? 'house' : 'shop', SHOPS[Math.floor(r(68 + k) * SHOPS.length)], r(70 + k));
        }
      } else if (zone === Z.industrial && r(80) > 0.2) {
        const w = 58 + Math.floor(r(81) * 8), h = 26 + Math.floor(r(82) * 7);
        tryAdd(bx0 + wx + 4, by0 + PY - 4 - h, w, h, 'warehouse', ['Warehouse', 'Machine shop', 'Freight depot', 'Cold storage'][Math.floor(r(83) * 4)], r(84));
      }
    }
    this.lotCache.set(key, out);
    return out;
  }
  /** Downtown footprint check: every second tile and the edges, so a narrow creek or a highway ramp cannot slip between samples. */
  private dtFree(x0: number, y0: number, w: number, h: number): boolean {
    for (let y = y0; y < y0 + h; y += y + 2 < y0 + h ? 2 : 1) for (let x = x0; x < x0 + w; x += x + 2 < x0 + w ? 2 : 1) { const k = this.kind(x, y); if (k === Tile.Road || k === Tile.Water || k === Tile.Wall) return false; }
    return !this.insideAnyPlot(x0 - 1, y0 - 1, w + 2, h + 2);
  }
  private insideAnyPlot(x: number, y: number, w: number, h: number): boolean {
    return this.plotAt(x, y) || this.plotAt(x + w, y) || this.plotAt(x, y + h) || this.plotAt(x + w, y + h) || this.plotAt(x + (w >> 1), y + (h >> 1));
  }
  /** Rural buildings: a farmhouse or cabin in some 192-tile cells. */
  private rural(cx: number, cy: number): Building | null {
    if (hash(cx, cy, 90) > 0.16) return null;
    const x0 = cx * 192 + 20 + Math.floor(hash(cx, cy, 91) * 140), y0 = cy * 192 + 20 + Math.floor(hash(cx, cy, 92) * 140);
    const zone = this.zoneAt(x0, y0);
    if ((zone !== Z.none && zone !== Z.farm && zone !== Z.forest && zone !== Z.mountain) || this.dt?.overlaps(x0 - 4, y0 - 4, 24, 22)) return null;
    if (!this.areaFree(x0 - 3, y0 - 3, 20, 18, 4)) return null;
    const cabin = zone === Z.forest || zone === Z.mountain;
    return this.makeBuilding(x0, y0, 14, 11, cabin ? 'cabin' : 'farm', cabin ? 'Cabin' : 'Farmhouse', hash(cx, cy, 93));
  }

  // --- chunks -----------------------------------------------------------------------------------

  get(cx: number, cy: number): Chunk {
    const k = cy * CPR + cx;
    let c = this.chunks[k];
    if (!c) { c = this.generate(cx, cy); this.chunks[k] = c; if (++this.loaded > this.cap) this.evict(); }
    c.use = ++this.tick;
    return c;
  }
  private evict() {
    const keep: Chunk[] = [];
    for (const c of this.chunks) if (c) keep.push(c);
    keep.sort((a, b) => a.use - b.use);
    for (let i = 0; i < keep.length - Math.floor(this.cap * 0.8); i++) { const c = keep[i]; this.chunks[c.cy * CPR + c.cx] = undefined; this.loaded--; if (this.last === c) this.last = null; }
  }

  private generate(cx: number, cy: number): Chunk {
    const t0 = performance.now(), x0 = cx * CH, y0 = cy * CH;
    const c: Chunk = { cx, cy, use: 0, tiles: new Uint8Array(CH * CH), biome: new Uint8Array(CH * CH), dash: new Uint8Array(CH * CH), bidx: new Int16Array(CH * CH).fill(-1), buildings: [], own: [], props: [] };
    const pv = (x: number, y: number) => Math.floor(hash(x, y, 7) * 4);
    for (let ly = 0; ly < CH; ly++) for (let lx = 0; lx < CH; lx++) {
      const x = x0 + lx, y = y0 + ly, i = ly * CH + lx, t = this.kind(x, y);
      c.tiles[i] = t; c.biome[i] = this.sB; c.dash[i] = this.sD;
      if (this.sTree) c.props.push({ kind: 'tree', x: x + 0.5, y: y + 0.5, r: 0, v: pv(x, y) });
    }
    // buildings: lattice lots, rural cells and points of interest that touch this chunk
    const seen = new Set<number>(), add = (b: Building | null | undefined) => { if (b && !seen.has(b.id!) && b.x < x0 + CH && b.x + b.w > x0 && b.y < y0 + CH && b.y + b.h > y0) { seen.add(b.id!); c.buildings.push(b); } };
    for (let ib = Math.floor((y0 - OY - PY) / PY); ib <= Math.floor((y0 + CH - OY) / PY); ib++)
      for (let ia = Math.floor((x0 - OX - PX) / PX); ia <= Math.floor((x0 + CH - OX) / PX); ia++) for (const b of this.lots(ia, ib)) add(b);
    for (let ry = Math.floor((y0 - 20) / 192); ry <= Math.floor((y0 + CH) / 192); ry++) for (let rx = Math.floor((x0 - 20) / 192); rx <= Math.floor((x0 + CH) / 192); rx++) add(this.rural(rx, ry));
    for (const b of this.poiBuildings[cy * CPR + cx]) add(b);
    const dt = this.dt;
    if (dt?.overlaps(x0 - 40, y0 - 40, CH + 80, CH + 80)) { // downtown blocks (buildings never span more than one block)
      const ok = (x: number, y: number, w: number, h: number) => this.dtFree(x, y, w, h), mk = (x: number, y: number, w: number, h: number, kind: string, name: string, u: number) => this.makeBuilding(x, y, w, h, kind, name, u);
      for (let j = Math.max(0, Math.floor((y0 - dt.y0) / DT.PY) - 1); j <= Math.min(DT.NJ - 1, Math.floor((y0 + CH - dt.y0) / DT.PY)); j++)
        for (let i = Math.max(0, Math.floor((x0 - dt.x0) / DT.PX) - 1); i <= Math.min(DT.NI - 1, Math.floor((x0 + CH - dt.x0) / DT.PX)); i++) for (const b of dt.buildings(i, j, ok, mk)) add(b);
    }
    c.buildings.forEach((b, bi) => {
      if (b.x >= x0 && b.x < x0 + CH && b.y >= y0 && b.y < y0 + CH) c.own.push(b);
      const big = b.w >= 28 && b.h >= 16, park = b.kind === 'parking', site = b.kind === 'construction', front = STOREFRONT.has(b.kind ?? '') && b.floors !== undefined;
      for (let y = Math.max(y0, b.y - 0); y < Math.min(y0 + CH, b.y + b.h); y++)
        for (let x = Math.max(x0, b.x); x < Math.min(x0 + CH, b.x + b.w); x++) {
          const i = (y - y0) * CH + (x - x0), lx = x - b.x, ly = y - b.y;
          let t: Tile = lx === 0 || ly === 0 || lx === b.w - 1 || ly === b.h - 1 ? Tile.Wall : Tile.Floor;
          if (site) { if (t === Tile.Wall && ((ly === 0 || ly === b.h - 1) ? lx % 4 !== 0 && lx !== b.w - 1 : ly % 4 !== 0 && ly !== b.h - 1)) t = Tile.Floor; } // a bare frame: columns, open between
          else if (park && t === Tile.Floor) { if (lx % 8 === 4 && ly === b.h >> 1) t = Tile.Obstacle; } // a garage is open inside: a row of columns
          else if (t === Tile.Floor && !site) { // interior partitions with doorways: one wall for a house, a room grid for big buildings
            if (partition(b, lx, ly)) t = Tile.Wall;
          }
          if (t === Tile.Wall && lx > 0 && ly > 0 && lx < b.w - 1 && ly < b.h - 1) { /* interior partition: stays a wall */ }
          else if (t === Tile.Wall && windowSlot(b, x, y)) { // what became of the window: broken in, boarded from inside, or whole
            const wf = windowFate(b, x, y);
            if (wf === 'smashed') { t = Tile.Floor; c.props.push({ kind: 'debris', x: x + 0.5, y: y + 0.5, r: 0, v: 1 }); } else if (wf === 'intact') t = Tile.Window;
          }
          if (x === b.door!.x && y === b.door!.y) t = Tile.Floor;
          if (park && ly === b.h - 1 && Math.abs(x - b.door!.x) <= 2) t = Tile.Floor; // the ramp in
          if (front && t === Tile.Window && ly === b.h - 1 && hash(x, y, 391) < 0.3) { t = Tile.Floor; if (y + 1 < y0 + CH) c.props.push({ kind: 'debris', x: x + 0.5, y: y + 1.5, r: 0, v: 1 }); } // smashed shop window, glass on the sidewalk
          c.tiles[i] = t; c.bidx[i] = bi; c.biome[i] = 0; c.dash[i] = 0;
        }
      // a doorstep: clear the ground in front of the door
      const sx = b.door!.x - x0, sy = b.door!.y + 1 - y0;
      if (sx >= 0 && sx < CH && sy >= 0 && sy < CH && c.tiles[sy * CH + sx] === Tile.Obstacle) c.tiles[sy * CH + sx] = Tile.Grass;
    });
    for (const b of c.buildings) if (b.kind === 'house') this.yard(c, b, x0, y0);
    for (const b of c.buildings) {
      const furn = furnishing(b), solid = new Set<number>();
      for (const f of furn) {
        if (!f.rug) solid.add(f.y * 8192 + f.x);
        if (f.x < x0 || f.x >= x0 + CH || f.y < y0 || f.y >= y0 + CH) continue;
        const i = (f.y - y0) * CH + (f.x - x0); if (c.tiles[i] !== Tile.Floor) continue;
        if (!f.rug) c.tiles[i] = Tile.Obstacle;
        c.props.push({ kind: f.rug ? 'rug' : 'furn', x: f.x + 0.5, y: f.y + 0.5, r: f.r, v: f.type });
      }
      // the fate's floor clutter, chosen from the building alone (furniture and partitions), so every chunk it spans agrees
      for (const d of storyClutter(b, (x, y) => solid.has(y * 8192 + x) || partition(b, x - b.x, y - b.y))) if (d.x >= x0 && d.x < x0 + CH && d.y >= y0 && d.y < y0 + CH) c.props.push(d);
    }
    if (dt?.overlaps(x0 - 8, y0 - 8, CH + 16, CH + 16)) {
      // footprint objects: their tiles inside this chunk turn solid; the prop belongs to the chunk holding its centre
      const put = (kind: PropKind, x: number, y: number, r: number, v: number, solid: boolean, w = 1, h = 1) => {
        if (solid) for (let yy = Math.max(y, y0); yy < Math.min(y + h, y0 + CH); yy++) for (let xx = Math.max(x, x0); xx < Math.min(x + w, x0 + CH); xx++) { const i = (yy - y0) * CH + (xx - x0); c.tiles[i] = Tile.Obstacle; c.dash[i] = 0; }
        const px = x + w / 2, py = y + h / 2;
        if (px >= x0 && px < x0 + CH && py >= y0 && py < y0 + CH) c.props.push({ kind, x: px, y: py, r, v });
      };
      for (const b of c.buildings) if (b.kind === 'parking') for (let k = 0; 3 * k + 4 < b.w - 1; k++) for (const ry of b.h >= 16 ? [1, b.h - 7] : [1]) { // cars left in the garage, nose to the walls
        const x = b.x + 2 + 3 * k, south = ry > 1;
        if ((south && Math.abs(x + 1 - b.door!.x) < 5) || hash(b.id!, k * 2 + (south ? 1 : 0), 390) > 0.55) continue;
        put('car', x, b.y + ry, 1, Math.floor(hash(b.id!, k, 392) * 8), true, 2, 5);
      }
      const at = (x: number, y: number) => (x >= x0 && x < x0 + CH && y >= y0 && y < y0 + CH ? c.tiles[(y - y0) * CH + (x - x0)] : -1);
      dt.dress(x0, y0, CH, at, (x, y) => this.kind(x, y), put);
      for (const b of c.buildings) if (b.floors !== undefined) { // keep every downtown door clear of what the dressing put in front of it
        const sx = b.door!.x - x0, sy = b.door!.y + 1 - y0;
        if (sx >= 0 && sx < CH && sy >= 0 && sy < CH && c.tiles[sy * CH + sx] === Tile.Obstacle) c.tiles[sy * CH + sx] = Tile.Pave;
      }
    }
    // parked cars: 5 x 2 tiles on a street edge, from a 24 x 20 slot lattice
    for (let sy = Math.floor((y0 - 4) / 20); sy <= Math.floor((y0 + CH) / 20); sy++) for (let sx = Math.floor((x0 - 6) / 24); sx <= Math.floor((x0 + CH) / 24); sx++) {
      if (hash(sx, sy, 100) > 0.07) continue;
      const horiz = hash(sx, sy, 101) < 0.5, w = horiz ? 5 : 2, h = horiz ? 2 : 5, px = sx * 24 + Math.floor(hash(sx, sy, 102) * 18), py = sy * 20 + Math.floor(hash(sx, sy, 103) * 14);
      let ok = this.zoneAt(px, py) >= 1 && this.zoneAt(px, py) <= 3, edge = false;
      for (let y = py - 1; ok && y <= py + h; y++) for (let x = px - 1; x <= px + w; x++) { const k = this.kind(x, y), inside = x >= px && x < px + w && y >= py && y < py + h; if (inside ? k !== Tile.Road : (k === Tile.Grass)) { if (inside) ok = false; else edge = true; } }
      if (!ok || !edge) continue;
      for (let y = Math.max(py, y0); y < Math.min(py + h, y0 + CH); y++) for (let x = Math.max(px, x0); x < Math.min(px + w, x0 + CH); x++) { c.tiles[(y - y0) * CH + (x - x0)] = Tile.Obstacle; c.dash[(y - y0) * CH + (x - x0)] = 0; }
      if (px >= x0 && px < x0 + CH && py >= y0 && py < y0 + CH) c.props.push({ kind: 'car', x: px + w / 2, y: py + h / 2, r: horiz ? 0 : 1, v: Math.floor(hash(sx, sy, 104) * 4) });
    }
    // street furniture and ground clutter
    for (let ly = 1; ly < CH - 1; ly++) for (let lx = 1; lx < CH - 1; lx++) {
      const i = ly * CH + lx, x = x0 + lx, y = y0 + ly;
      if (c.tiles[i] === Tile.Grass) {
        const z = this.zoneAt(x, y), nearRoad = c.tiles[i - 1] === Tile.Road || c.tiles[i + 1] === Tile.Road || c.tiles[i - CH] === Tile.Road || c.tiles[i + CH] === Tile.Road;
        const r = hash(x, y, 8);
        if (nearRoad && z >= 1 && z <= 3) {
          if (r < 0.012) c.props.push({ kind: 'lamp', x: x + 0.5, y: y + 0.5, r: 0, v: pv(x, y) });
          else if (r < 0.016) { c.tiles[i] = Tile.Obstacle; c.props.push({ kind: 'bin', x: x + 0.5, y: y + 0.5, r: 0, v: pv(x, y) }); }
          else if (r < 0.019) c.props.push({ kind: 'pole', x: x + 0.5, y: y + 0.5, r: 0, v: pv(x, y) });
        }
        { // sprite dressing: street furniture near roads, bushes and clutter everywhere people lived
          const dr = (n: (typeof OUT_NAMES)[number], r = 0) => { if (OUT_SOLID.has(n)) c.tiles[i] = Tile.Obstacle; c.props.push({ kind: 'spr', x: x + 0.5, y: y + 0.5, r, v: outIdx(n) }); };
          const q = hash(x, y, 40), urban = z >= 1 && z <= 3;
          if (urban && nearRoad) { if (q < 0.0022) dr('hydrant'); else if (q < 0.0042) dr(hash(x, y, 41) < 0.5 ? 'sign_stop' : 'sign_street', hash(x, y, 42) < 0.5 ? 0 : 1); else if (q < 0.0054) dr('cone'); else if (q < 0.0066) dr('bench', hash(x, y, 43) < 0.5 ? 0 : 1); else if (q < 0.0074) dr('bus_stop', 1); else if (q < 0.0082) dr('phone_box'); else if (q < 0.009) dr('vending'); else if (q < 0.0105) dr('trash_bag_pile'); else if (q < 0.0118) dr('shopping_cart', hash(x, y, 44) < 0.5 ? 0 : 1); else if (q < 0.0132) dr('dumpster', hash(x, y, 45) < 0.5 ? 0 : 1); else if (q < 0.0146) dr('cardboard_litter'); else if (q < 0.016) dr('sandbags'); }
          else if (urban) { if (q < 0.012) dr('bush'); else if (q < 0.0175) dr('bush_flowers'); else if (q < 0.022) dr('bush_dry'); else if (q < 0.0235) dr('cardboard_litter'); else if (q < 0.0248) dr('trash_bag_pile'); else if (q < 0.0262) dr('boxes'); else if (q < 0.0272) dr('tires'); }
          else if (z === 5 || z === 6 || z === 0) { if (q < 0.006) dr('bush_dry'); else if (q < 0.0075) dr('rock_big'); else if (q < 0.0085) dr('log_pile', hash(x, y, 46) < 0.5 ? 0 : 1); else if (q < 0.0095) dr('stump'); else if (q < 0.0105) dr('barrels'); }
          else if (q < 0.009) dr('bush');
        }
        if (z !== 4 && z !== 5 && hash(x, y, 9) < 0.004) c.props.push({ kind: 'puddle', x: x + 0.5, y: y + 0.5, r: 0, v: pv(x, y) });
        else if (z !== 4 && z !== 5 && hash(x, y, 10) < 0.003) c.props.push({ kind: 'litter', x: x + 0.5, y: y + 0.5, r: 0, v: pv(x, y) });
      } else if (c.tiles[i] === Tile.Road && hash(x, y, 11) < 0.0015) c.props.push({ kind: 'puddle', x: x + 0.5, y: y + 0.5, r: 0, v: pv(x, y) });
      if ((c.tiles[i] === Tile.Road || c.tiles[i] === Tile.Grass || c.tiles[i] === Tile.Pave) && hash(x, y, 12) < 0.0016) c.props.push({ kind: 'corpse', x: x + 0.5, y: y + 0.5, r: Math.floor(hash(x, y, 13) * 4), v: pv(x, y) });
      else if ((c.tiles[i] === Tile.Road || c.tiles[i] === Tile.Grass || c.tiles[i] === Tile.Pave) && hash(x, y, 14) < 0.004) c.props.push({ kind: 'blood', x: x + 0.5, y: y + 0.5, r: Math.floor(hash(x, y, 15) * 4), v: pv(x, y) });
    }
    // drop props whose tile a building, road or lake took
    c.props = c.props.filter((p) => {
      const t = c.tiles[(Math.floor(p.y) - y0) * CH + (Math.floor(p.x) - x0)], open = t === Tile.Grass || t === Tile.Road || t === Tile.Pave;
      if (p.kind === 'corpse' || p.kind === 'blood' || p.kind === 'debris' || p.kind === 'litter' || p.kind === 'note') return open || t === Tile.Floor; // floor decals: outside, or a fate's clutter indoors
      return p.kind === 'porch' ? t === Tile.Grass || t === Tile.Road : p.kind === 'spr' ? (OUT_SOLID.has(OUT_NAMES[p.v]) ? t === Tile.Obstacle : open) : p.kind === 'puddle' || p.kind === 'weeds' || p.kind === 'signal' ? open
        : p.kind === 'rug' ? t === Tile.Floor : p.kind === 'tree' || p.kind === 'fence' || p.kind === 'furn' || p.kind === 'rock' || p.kind === 'bin' || p.kind === 'car' || p.kind === 'hedge' ? t === Tile.Obstacle : t === Tile.Grass || t === Tile.Pave;
    });
    const d = this.diffs.get(cy * CPR + cx);
    if (d) for (const [i, t] of d) c.tiles[i] = t;
    const ms = performance.now() - t0; this.stats.made++; this.stats.ms += ms; this.stats.maxMs = Math.max(this.stats.maxMs, ms);
    return c;
  }

  // --- ChunkSource ------------------------------------------------------------------------------

  tile(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= WORLD || y >= WORLD) return Tile.Wall;
    const cx = x >> 6, cy = y >> 6;
    let c = this.last;
    if (!c || c.cx !== cx || c.cy !== cy) c = this.last = this.get(cx, cy);
    return c.tiles[((y & 63) << 6) | (x & 63)];
  }
  setTile(x: number, y: number, t: number) {
    if (x < 0 || y < 0 || x >= WORLD || y >= WORLD) return;
    const k = (y >> 6) * CPR + (x >> 6), i = ((y & 63) << 6) | (x & 63);
    let d = this.diffs.get(k); if (!d) this.diffs.set(k, (d = new Map()));
    d.set(i, t);
    const c = this.chunks[k]; if (c) c.tiles[i] = t;
  }
  building(x: number, y: number): Building | undefined {
    if (x < 0 || y < 0 || x >= WORLD || y >= WORLD) return undefined;
    const c = this.get(x >> 6, y >> 6), b = c.bidx[((y & 63) << 6) | (x & 63)];
    return b >= 0 ? c.buildings[b] : undefined;
  }
  buildingsNear(x: number, y: number, r: number): Building[] {
    const out: Building[] = [], seen = new Set<number>();
    // a chunk lists every building that overlaps it, so only the chunks under the query square are needed (a wider scan only generates chunks early)
    for (let cy = Math.max(0, Math.floor(y - r - 1) >> 6); cy <= Math.min(CPR - 1, Math.floor(y + r) >> 6); cy++)
      for (let cx = Math.max(0, Math.floor(x - r - 1) >> 6); cx <= Math.min(CPR - 1, Math.floor(x + r) >> 6); cx++)
        for (const b of this.get(cx, cy).buildings) if (!seen.has(b.id!) && x >= b.x - r && x < b.x + b.w + r && y >= b.y - r && y < b.y + b.h + r) { seen.add(b.id!); out.push(b); }
    return out;
  }
  biomeAt(x: number, y: number): number { return this.get(x >> 6, y >> 6).biome[((y & 63) << 6) | (x & 63)]; }
  dashAt(x: number, y: number): number { return this.get(x >> 6, y >> 6).dash[((y & 63) << 6) | (x & 63)]; }

  /** Player edits (barricades, built walls) as { chunk: [index, tile, ...] } for the save, and back. */
  exportDiffs(): Record<number, number[]> {
    const out: Record<number, number[]> = {};
    for (const [k, d] of this.diffs) { const a: number[] = []; for (const [i, t] of d) a.push(i, t); out[k] = a; }
    return out;
  }
  importDiffs(src: Record<number, number[]> | undefined) {
    this.diffs.clear();
    for (const [k, a] of Object.entries(src ?? {})) { const d = new Map<number, number>(); for (let i = 0; i + 1 < a.length; i += 2) d.set(a[i], a[i + 1]); this.diffs.set(+k, d); }
    for (let k = 0; k < this.chunks.length; k++) { const c = this.chunks[k]; if (c) { this.chunks[k] = undefined; this.loaded--; } }
    this.last = null;
  }

  /** Make a GameMap facade over this world. */
  asMap(): GameMap {
    return { size: WORLD, tiles: new Uint8Array(0), buildings: [], props: [], src: this, id: this.data.id, places: this.places, start: this.start, attribution: this.data.attribution };
  }
  ownBuildingsIn(rx: number, ry: number): Building[] {
    return this.get((rx * 16) >> 6, (ry * 16) >> 6).own.filter((b) => Math.floor(b.x / 16) === rx && Math.floor(b.y / 16) === ry);
  }
  propsIn(rx: number, ry: number): Prop[] {
    const c = this.get((rx * 16) >> 6, (ry * 16) >> 6);
    return c.props.filter((p) => Math.floor(p.x / 16) === rx && Math.floor(p.y / 16) === ry);
  }
}
