import { Building, hash, PropKind, Tile, vnoise } from './map';
import { OUT_NAMES, OUT_SOLID, outIdx } from './dress';

/** Facade styles: an index the renderer maps to a facade texture and a wall colour. */
export const STYLE = { glass: 0, ribbon: 1, grid: 2, brick: 3, stone: 4, parking: 5, skeleton: 6, flats: 7 } as const;

/**
 * Downtown lattice, in tiles (about a metre each): block pitch, street widths (every third line is an avenue), sidewalks, service alleys,
 * blocks across and down, and the distances from the core that set how tall buildings get. Compressed: a real 120 m block is 56 tiles.
 */
export const DT = { PX: 56, PY: 48, AVE: 12, ST: 8, WALK: 3, ALLEY: 4, NI: 8, NJ: 9, CORE: 100, MID: 175 } as const;
/** Car slot along a curb lane, and parked-car density per tier (outskirts, ring, core). */
const SLOT = 6, PARKED = [0, 0.42, 0.48, 0.38];

type Prog = 'towers' | 'midrise' | 'row' | 'garage' | 'lot' | 'site' | 'plaza' | 'green';
interface Info { tier: 1 | 2 | 3; prog: Prog; alley: number }
type Put = (kind: PropKind, x: number, y: number, r: number, v: number, solid: boolean, w?: number, h?: number) => void;
type Make = (x: number, y: number, w: number, h: number, kind: string, name: string, doorU: number) => Building;

const lw = (i: number) => (i % 3 === 1 ? DT.AVE : DT.ST);
/** Two rounds of hash: one round leaves neighbouring blocks correlated. */
const rnd = (i: number, j: number, s: number) => hash(Math.floor(hash(i, j, s) * 1e9), i * 131 + j * 977, s + 1);
const pick = <T,>(a: readonly T[], r: number) => a[Math.floor(r * a.length) % a.length];
const spr = (n: (typeof OUT_NAMES)[number]) => outIdx(n);

const OFFICE = ['Office tower', 'Bank tower', 'Exchange building', 'Financial center', 'Mining exchange', 'Plaza tower', 'Trade center', 'Insurance building', 'Energy tower'];
const SHOPS = ['Corner shop', 'Pawn shop', 'Bakery', 'Bar', 'Coffee shop', 'Bookstore', 'Outfitter', 'Ski shop', 'Liquor store', 'Salon', 'Laundromat', 'Brewpub'];
const DINERS = ['Diner', 'Taqueria', 'Steakhouse', 'Noodle bar', 'Café', 'Pizza place'];

/** A dense downtown core laid over the region around (cx, cy): its own street grid, sidewalks and blocks of towers, mid-rises, brick rows, garages, lots and plazas. Everything is a function of the block, so chunks agree. */
export class Downtown {
  readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number;
  /** Scratch outputs of tile(): ground variety, road marking, and whether a road is an avenue (avenues bridge water). */
  bio = 0; dash = 0; avenue = false;
  private info = new Map<number, Info>();
  private blds = new Map<number, Building[]>();

  constructor(readonly cx: number, readonly cy: number) {
    this.x0 = Math.round(cx - (DT.NI * DT.PX) / 2); this.y0 = Math.round(cy - (DT.NJ * DT.PY) / 2);
    this.x1 = this.x0 + DT.NI * DT.PX + lw(DT.NI); this.y1 = this.y0 + DT.NJ * DT.PY + lw(DT.NJ);
  }

  has(x: number, y: number) { return x >= this.x0 && x < this.x1 && y >= this.y0 && y < this.y1; }
  near(x: number, y: number, m: number) { return x >= this.x0 - m && x < this.x1 + m && y >= this.y0 - m && y < this.y1 + m; }
  overlaps(x: number, y: number, w: number, h: number) { return x < this.x1 && x + w > this.x0 && y < this.y1 && y + h > this.y0; }
  /** Street line positions (tiles), for the regional map. */
  lines(): { xs: number[]; ys: number[]; w: (k: number) => number } {
    return { xs: Array.from({ length: DT.NI + 1 }, (_, i) => this.x0 + i * DT.PX), ys: Array.from({ length: DT.NJ + 1 }, (_, j) => this.y0 + j * DT.PY), w: lw };
  }

  /** Block program: tier by distance from the core, then a hashed mix; the two tier-2 blocks with the lowest draw are building sites. Pure (no terrain lookups), so tile() can use it. */
  blockInfo(i: number, j: number): Info {
    if (!this.info.size) this.plan();
    return this.info.get(j * 64 + i) ?? { tier: 1, prog: 'row', alley: -1 };
  }
  private plan() {
    const sites: [number, number][] = [];
    for (let j = 0; j < DT.NJ; j++) for (let i = 0; i < DT.NI; i++) {
      const d = Math.hypot(this.x0 + (i + 0.5) * DT.PX - this.cx, this.y0 + (j + 0.5) * DT.PY - this.cy);
      const tier = d < DT.CORE ? 3 : d < DT.MID ? 2 : 1, r = rnd(i, j, 301);
      const prog: Prog = tier === 3 ? (r < 0.1 ? 'garage' : r < 0.17 ? 'plaza' : 'towers')
        : tier === 2 ? (r < 0.15 ? 'garage' : r < 0.26 ? 'lot' : r < 0.52 ? 'row' : r < 0.58 ? 'plaza' : 'midrise')
        : r < 0.1 ? 'garage' : r < 0.28 ? 'lot' : r < 0.68 ? 'row' : r < 0.76 ? 'green' : 'midrise';
      if (tier === 2) sites.push([rnd(i, j, 302), j * 64 + i]);
      this.info.set(j * 64 + i, { tier, prog, alley: -1 });
    }
    for (const [, k] of sites.sort((a, b) => a[0] - b[0]).slice(0, 2)) this.info.get(k)!.prog = 'site';
    for (const [k, f] of this.info) if (f.prog === 'row' || f.prog === 'midrise') f.alley = (DT.PY - lw(Math.floor(k / 64)) - DT.ALLEY) >> 1;
  }

  /** Ground of a downtown tile before buildings: Road (streets, alleys), Pave or Grass. Sets bio (0 sidewalk, 1 plaza, 2 parking lot, 3 building site), dash and avenue. */
  tile(x: number, y: number): Tile {
    const a = x - this.x0, b = y - this.y0, i = Math.min(DT.NI, Math.floor(a / DT.PX)), j = Math.min(DT.NJ, Math.floor(b / DT.PY));
    const pa = a - i * DT.PX, pb = b - j * DT.PY, wi = lw(i), wj = lw(j), onV = pa < wi, onH = pb < wj;
    this.bio = 0; this.dash = 0; this.avenue = false;
    if (onV || onH) {
      this.avenue = (onV && wi === DT.AVE) || (onH && wj === DT.AVE);
      if (onV && !onH) { if (pb < wj + DT.WALK || pb >= DT.PY - DT.WALK) this.dash = 4; else if (pa === wi >> 1 && (y >> 2) % 2 === 0) this.dash = 2; }
      else if (onH && !onV) { if (pa < wi + DT.WALK || pa >= DT.PX - DT.WALK) this.dash = 3; else if (pb === wj >> 1 && (x >> 2) % 2 === 0) this.dash = 1; }
      return Tile.Road;
    }
    const u = pa - wi, v = pb - wj, bw = DT.PX - wi, bh = DT.PY - wj, inf = this.blockInfo(i, j);
    if (inf.alley >= 0 && v >= inf.alley && v < inf.alley + DT.ALLEY) return Tile.Road; // service alley, street to street
    if (u < DT.WALK || v < DT.WALK || u >= bw - DT.WALK || v >= bh - DT.WALK) return Tile.Pave; // sidewalk
    if (inf.prog === 'lot') { this.bio = 2; const lv = (v - DT.WALK) % 16; if ((lv < 5 || lv >= 11) && (u - DT.WALK) % 3 === 0) this.dash = 2; return Tile.Pave; }
    if (inf.prog === 'plaza' || inf.prog === 'towers') { this.bio = 1; return Tile.Pave; }
    if (inf.prog === 'site') { this.bio = 3; return Tile.Pave; }
    return inf.prog === 'green' ? Tile.Grass : Tile.Pave;
  }

  /** The buildings of block (i, j), made once. `ok` says whether a footprint is clear of water, highway and landmark plots. */
  buildings(i: number, j: number, ok: (x: number, y: number, w: number, h: number) => boolean, make: Make): Building[] {
    const key = j * 64 + i;
    let out = this.blds.get(key);
    if (out) return out;
    out = [];
    const inf = this.blockInfo(i, j), r = (q: number) => rnd(i, j, 400 + q), t = inf.tier;
    const ix0 = this.x0 + i * DT.PX + lw(i) + DT.WALK, iy0 = this.y0 + j * DT.PY + lw(j) + DT.WALK;
    const iw = DT.PX - lw(i) - 2 * DT.WALK, ih = DT.PY - lw(j) - 2 * DT.WALK;
    const d = Math.hypot(ix0 + iw / 2 - this.cx, iy0 + ih / 2 - this.cy);
    const add = (x: number, y: number, w: number, h: number, kind: string, name: string, floors: number, style: number, q: number) => {
      if (w < 7 || h < 6 || !ok(x, y, w, h)) return;
      const b = make(x, y, w, h, kind, name, r(q));
      b.floors = Math.max(1, Math.round(floors)); b.style = style;
      out!.push(b);
    };
    const towerStyle = (q: number) => (r(q) < 0.5 ? STYLE.glass : r(q) < 0.8 ? STYLE.ribbon : STYLE.grid);
    const officeKind = (q: number) => (r(q) < 0.78 ? 'office' : r(q) < 0.9 ? 'hotel' : 'apartments');
    const nameOf = (kind: string, q: number) => kind === 'office' ? pick(OFFICE, r(q)) : kind === 'hotel' ? 'Hotel' : kind === 'apartments' ? (r(q) < 0.5 ? 'Apartments' : 'Lofts') : kind === 'diner' ? pick(DINERS, r(q))
      : kind === 'drugstore' ? 'Pharmacy' : kind === 'convenience' ? 'Corner market' : kind === 'warehouse' ? 'Old warehouse' : pick(SHOPS, r(q));
    // core towers: 12 storeys at the edge of the core, up to 32 at its heart
    const towerFloors = (q: number) => Math.min(32, 12 + (1 - Math.min(1, d / DT.CORE)) * 12 + r(q) * 8);
    // rows of buildings along both sides of the alley
    const halves = (fill: (y: number, h: number, q: number) => void) => {
      const ay = iy0 - DT.WALK + inf.alley;
      fill(iy0, ay - iy0, 0); fill(ay + DT.ALLEY, iy0 + ih - ay - DT.ALLEY, 1);
    };
    switch (inf.prog) {
      case 'towers': {
        if (iw >= 40 && r(1) < 0.55) {
          const w = ((iw - 4) >> 1) - Math.floor(r(2) * 3);
          for (const k of [0, 1]) {
            const h = ih - 2 - Math.floor(r(3 + k) * 9), x = k ? ix0 + iw - 1 - w : ix0 + 1, kind = officeKind(10 + k);
            add(x, iy0 + ih - 2 - h, w, h, kind, nameOf(kind, 12 + k), towerFloors(20 + k) - k * 3, towerStyle(30 + k), 40 + k);
          }
        } else {
          const w = Math.floor(iw * (0.55 + r(2) * 0.25)), h = Math.floor(ih * (0.6 + r(3) * 0.3)), x = r(5) < 0.5 ? ix0 + 1 : ix0 + iw - 1 - w, y = r(6) < 0.6 ? iy0 + 1 : iy0 + ih - 2 - h, kind = officeKind(10);
          add(x, y, w, h, kind, nameOf(kind, 12), towerFloors(20) + 2, towerStyle(30), 40);
        }
        break;
      }
      case 'midrise': halves((y, h, side) => {
        const n = r(50 + side) < 0.5 ? 2 : 3, gap = 2, w = Math.floor((iw - gap * (n - 1)) / n);
        for (let k = 0; k < n; k++) {
          const hh = h - Math.floor(r(60 + side * 4 + k) * 3), kind = pick(['office', 'apartments', 'hotel', 'office', 'apartments'], r(70 + side * 4 + k));
          const floors = t === 3 ? 8 + r(80 + k) * 8 : t === 2 ? 5 + r(80 + k) * 7 : 3 + r(80 + k) * 4;
          const style = pick([STYLE.ribbon, STYLE.grid, STYLE.flats, STYLE.brick, STYLE.stone, STYLE.glass], r(90 + side * 4 + k));
          add(ix0 + k * (w + gap), side ? y + h - hh : y, w, hh, kind, nameOf(kind, 100 + k), floors, style, 110 + side * 4 + k);
        }
      }); break;
      case 'row': halves((y, h, side) => { // narrow brick and stone storefronts shoulder to shoulder, the odd gap between them
        let x = ix0;
        for (let k = 0; x < ix0 + iw - 7; k++) {
          const w = Math.min(ix0 + iw - x, 9 + Math.floor(r(120 + side * 8 + k) * 7)), hh = h - Math.floor(r(140 + side * 8 + k) * 3);
          const kind = pick(['shop', 'shop', 'diner', 'apartments', 'drugstore', 'convenience', 'warehouse', 'shop', 'office', 'diner'], r(160 + side * 8 + k));
          const floors = (t === 1 ? 2 : 3) + r(180 + side * 8 + k) * (t === 1 ? 3 : 4);
          const style = pick([STYLE.brick, STYLE.brick, STYLE.stone, STYLE.flats, STYLE.brick], r(200 + side * 8 + k));
          add(x, side ? y + h - hh : y, w, hh, kind, nameOf(kind, 220 + side * 8 + k), floors, style, 240 + side * 8 + k);
          x += w + (r(260 + side * 8 + k) < 0.3 ? 2 : 0);
        }
      }); break;
      case 'garage': {
        const h = ih - 2 - Math.floor(r(2) * 6);
        add(ix0 + 1, iy0 + ih - 1 - h, iw - 2, h, 'parking', 'Parking garage', (t === 3 ? 6 : 4) + r(3) * 4, STYLE.parking, 4);
        break;
      }
      case 'site': {
        const w = Math.floor(iw * 0.6), h = Math.floor(ih * 0.62);
        add(ix0 + ((iw - w) >> 1), iy0 + ((ih - h) >> 1), w, h, 'construction', 'Construction site', 6 + r(3) * (t === 3 ? 14 : 6), STYLE.skeleton, 4);
        break;
      }
    }
    this.blds.set(key, out);
    return out;
  }

  /**
   * Street dressing for the window (wx, wy, n x n): parked and abandoned cars, crash scenes and roadblocks (multi-tile, checked against `base`,
   * the terrain before buildings, so every chunk a car crosses agrees), then single-tile furniture, trees, fences and debris on tiles `at` says are open.
   */
  dress(wx: number, wy: number, n: number, at: (x: number, y: number) => number, base: (x: number, y: number) => number, put: Put) {
    if (!this.overlaps(wx - 8, wy - 8, n + 16, n + 16)) return;
    const i0 = Math.max(0, Math.floor((wx - this.x0) / DT.PX) - 1), i1 = Math.min(DT.NI, Math.floor((wx + n - this.x0) / DT.PX) + 1);
    const j0 = Math.max(0, Math.floor((wy - this.y0) / DT.PY) - 1), j1 = Math.min(DT.NJ, Math.floor((wy + n - this.y0) / DT.PY) + 1);
    const clear = (x: number, y: number, w: number, h: number, t: Tile) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (base(xx, yy) !== t) return false; return true; };
    const car = (x: number, y: number, r: number, v: number, on = Tile.Road) => { const w = r === 0 ? 5 : r === 1 ? 2 : 3, h = r === 0 ? 2 : r === 1 ? 5 : 3; if (clear(x, y, w, h, on)) put('car', x, y, r, v, true, w, h); };
    const tierAt = (i: number, j: number) => this.blockInfo(Math.min(DT.NI - 1, Math.max(0, i)), Math.min(DT.NJ - 1, Math.max(0, j))).tier;
    // streets running along y (line i, segment j) and along x (line j, segment i): curb parking both sides, the odd car left in a travel lane
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= Math.min(j1, DT.NJ - 1); j++) {
      const sx = this.x0 + i * DT.PX, wi = lw(i), yS = this.y0 + j * DT.PY + lw(j) + DT.WALK + 1, yE = this.y0 + (j + 1) * DT.PY - DT.WALK - 1, dens = PARKED[tierAt(i, j)];
      for (let side = 0; side < 2; side++) for (let k = 0; yS + k * SLOT + 5 <= yE; k++) if (hash(i * 4 + side, j * 32 + k, 330) < dens) car(sx + (side ? wi - 2 : 0), yS + k * SLOT, 1, Math.floor(hash(i, j * 32 + k, 331 + side) * 8));
      if (hash(i, j, 335) < 0.16) car(sx + 2 + Math.floor(hash(i, j, 336) * (wi - 5)), yS + Math.floor(hash(i, j, 337) * Math.max(1, yE - yS - 5)), 1, Math.floor(hash(i, j, 338) * 8));
      if (hash(i, j, 345) < 0.05) this.roadblock(sx, yS + 9, wi, true, hash(i, j, 346), at, put);
    }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= Math.min(i1, DT.NI - 1); i++) {
      const sy = this.y0 + j * DT.PY, wj = lw(j), xS = this.x0 + i * DT.PX + lw(i) + DT.WALK + 1, xE = this.x0 + (i + 1) * DT.PX - DT.WALK - 1, dens = PARKED[tierAt(i, j)];
      for (let side = 0; side < 2; side++) for (let k = 0; xS + k * SLOT + 5 <= xE; k++) if (hash(j * 4 + side, i * 32 + k, 350) < dens) car(xS + k * SLOT, sy + (side ? wj - 2 : 0), 0, Math.floor(hash(j, i * 32 + k, 351 + side) * 8));
      if (hash(i, j, 355) < 0.16) car(xS + Math.floor(hash(i, j, 357) * Math.max(1, xE - xS - 5)), sy + 2 + Math.floor(hash(i, j, 356) * (wj - 4)), 0, Math.floor(hash(i, j, 358) * 8));
      if (hash(i, j, 365) < 0.05) this.roadblock(xS + 9, sy, wj, false, hash(i, j, 366), at, put);
    }
    // intersections: a crash left where it happened, or a police or ambulance stop with cones around it
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ix = this.x0 + i * DT.PX, iy = this.y0 + j * DT.PY, wi = lw(i), wj = lw(j), q = hash(i, j, 340);
      if (q < 0.14) { car(ix + 1, iy + 1, 2, Math.floor(hash(i, j, 341) * 8)); car(ix + 4, iy + 3, 3, Math.floor(hash(i, j, 342) * 8)); }
      else if (q < 0.21) {
        car(ix + wi - 4, iy + wj - 4, 2, q < 0.18 ? 8 : 9);
        for (const [dx, dy] of [[wi - 5, wj - 1], [wi - 1, wj - 5], [wi - 6, wj - 2]]) if (this.has(ix + dx, iy + dy) && at(ix + dx, iy + dy) === Tile.Road) put('spr', ix + dx, iy + dy, 0, spr('cone'), false);
      }
    }
    // single tiles: sidewalk furniture, trees, signals, plaza and park planting, site fences and stock, alley bins, debris and weeds
    for (let y = Math.max(wy, this.y0); y < Math.min(wy + n, this.y1); y++) for (let x = Math.max(wx, this.x0); x < Math.min(wx + n, this.x1); x++) {
      const t = at(x, y);
      if (t !== Tile.Pave && t !== Tile.Road && t !== Tile.Grass) continue;
      const a = x - this.x0, b = y - this.y0, i = Math.min(DT.NI, Math.floor(a / DT.PX)), j = Math.min(DT.NJ, Math.floor(b / DT.PY));
      const pa = a - i * DT.PX, pb = b - j * DT.PY, wi = lw(i), wj = lw(j), h1 = hash(x, y, 370), grime = vnoise(x / 23, y / 23);
      const dbr = () => { if (h1 < 0.004 + grime * 0.012) put('debris', x, y, 0, Math.floor(hash(x, y, 371) * 4), false); else if (t === Tile.Pave && grime > 0.55 && h1 < 0.05) put('weeds', x, y, 0, Math.floor(hash(x, y, 372) * 4), false); };
      if (pa < wi || pb < wj || i >= DT.NI || j >= DT.NJ) { if (t === Tile.Road) dbr(); continue; }
      const u = pa - wi, v = pb - wj, bw = DT.PX - wi, bh = DT.PY - wj, inf = this.blockInfo(i, j), q = hash(x, y, 373);
      const S = (nm: (typeof OUT_NAMES)[number], r = 0) => put('spr', x, y, r, spr(nm), OUT_SOLID.has(nm));
      if (t === Tile.Road) { // alley: bins and bags against the walls, never across the lane
        if ((v === inf.alley || v === inf.alley + DT.ALLEY - 1) && u > DT.WALK && u < bw - DT.WALK - 1) { if (u % 9 === 4) S('dumpster', v === inf.alley ? 0 : 1); else if (q < 0.08) S(q < 0.05 ? 'trash_bag_pile' : 'cardboard_litter'); }
        else dbr();
        continue;
      }
      if (u < DT.WALK || v < DT.WALK || u >= bw - DT.WALK || v >= bh - DT.WALK) { // sidewalk
        const curbX = v === 0 || v === bh - 1, curbY = u === 0 || u === bw - 1;
        if (u === 0 && v === 0) put('signal', x, y, 1, 0, false);
        else if (u === bw - 1 && v === bh - 1) put('signal', x, y, 3, 0, false);
        else if (u === bw - 1 && v === 0) S('sign_street', 1);
        else if (u === 0 && v === bh - 1) S('hydrant');
        else if ((curbX || curbY) && !(curbX && curbY)) {
          const s = curbX ? x : y, near = curbX ? u : v, len = curbX ? bw : bh;
          if (near < 3 || near > len - 4) { dbr(); continue; } // keep the corners clear for the crossing
          if (s % 16 === 7) put('lamp', x, y, 0, 0, false);
          else if (s % 11 === 3 && hash(x, y, 374) < (inf.tier === 3 ? 0.75 : 0.55)) put('tree', x, y, 0, Math.floor(hash(x, y, 375) * 4), true);
          else if (q < 0.03) S('bench', curbX ? 0 : 1); else if (q < 0.045) S('bin'); else if (q < 0.054) S('hydrant');
          else if (q < 0.061) S('bus_stop', curbX ? 1 : 0); else if (q < 0.065) S('phone_box'); else if (q < 0.069) S('vending');
          else if (q < 0.085) S('trash_bag_pile'); else if (q < 0.1) S('cardboard_litter'); else if (q < 0.106) S('shopping_cart', curbX ? 0 : 1); else if (q < 0.11) S('cone');
          else dbr();
        } else if (q < 0.02 + grime * 0.02) S(q < 0.012 ? 'trash_bag_pile' : 'boxes'); else dbr();
        continue;
      }
      const iu = u - DT.WALK, iv = v - DT.WALK, iw = bw - 2 * DT.WALK, ih = bh - 2 * DT.WALK;
      switch (inf.prog) {
        case 'plaza': case 'towers': // paved plaza: trees in a grid, planters and benches
          if (iu % 7 === 3 && iv % 6 === 3) put('tree', x, y, 0, Math.floor(hash(x, y, 375) * 4), true);
          else if (iu % 7 === 0 && iv % 6 === 0) S(grime > 0.5 ? 'bush_dry' : 'bush_flowers');
          else if (iu % 7 === 4 && iv % 6 === 3 && q < 0.6) S('bench', 0);
          else dbr();
          break;
        case 'green':
          if (q < 0.04) put('tree', x, y, 0, Math.floor(hash(x, y, 375) * 4), true); else if (q < 0.06) S(grime > 0.5 ? 'bush_dry' : 'bush'); else if (q < 0.066) S('bench', hash(x, y, 376) < 0.5 ? 0 : 1); else if (q < 0.069) S('picnic_table');
          break;
        case 'site': { // fenced, one gate on the street side; stock piled inside
          const edgeX = iv === 0 || iv === ih - 1, edgeY = iu === 0 || iu === iw - 1, gate = iv === ih - 1 && Math.abs(iu - (iw >> 1)) < 3;
          if ((edgeX || edgeY) && !gate) put('fence', x, y, 0, edgeX ? 2 : 0, true);
          else if (q < 0.03) S(pick(['crate', 'boxes', 'barrels', 'sandbags', 'tires', 'log_pile', 'cone'] as const, hash(x, y, 377)));
          else dbr();
          break;
        }
        case 'lot':
          if (iu % 16 === 8 && (iv % 16) === 8) put('lamp', x, y, 0, 0, false); else dbr();
          break;
        default: if (q < 0.012) S(q < 0.006 ? 'trash_bag_pile' : 'boxes'); else dbr();
      }
    }
    // surface lots: cars nose-in between the stall lines
    for (let j = j0; j <= Math.min(j1, DT.NJ - 1); j++) for (let i = i0; i <= Math.min(i1, DT.NI - 1); i++) {
      if (this.blockInfo(i, j).prog !== 'lot') continue;
      const ix0 = this.x0 + i * DT.PX + lw(i) + DT.WALK, iy0 = this.y0 + j * DT.PY + lw(j) + DT.WALK, iw = DT.PX - lw(i) - 2 * DT.WALK, ih = DT.PY - lw(j) - 2 * DT.WALK;
      for (let m = 0; m * 16 < ih; m++) for (const band of [0, 11]) for (let s = 0; 3 * s + 3 <= iw; s++) {
        const y = iy0 + m * 16 + band;
        if (y + 5 <= iy0 + ih && hash(i * 16 + s, j * 16 + m * 2 + (band ? 1 : 0), 380) < 0.36) car(ix0 + 3 * s + 1, y, 1, Math.floor(hash(i, j * 64 + s, 381) * 8), Tile.Pave);
      }
    }
  }

  /** A line of sandbags and barrels across a street, a 3-tile gap left open, and a police car beside it. */
  private roadblock(x: number, y: number, w: number, across: boolean, r: number, at: (x: number, y: number) => number, put: Put) {
    const gap = 1 + Math.floor(r * (w - 4));
    for (let k = 0; k < w; k++) {
      if (k >= gap && k < gap + 3) continue;
      const tx = across ? x + k : x, ty = across ? y : y + k;
      if (this.has(tx, ty) && at(tx, ty) === Tile.Road) put('spr', tx, ty, across ? 0 : 1, spr(k % 3 === 1 ? 'barrels' : 'sandbags'), true);
    }
  }
}
