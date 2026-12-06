import { Building, GameMap, Place, Prop, Tile, vnoise } from './map';

/** [latitude, longitude] in degrees. */
export type LL = [number, number];
export type RoadClass = 'hwy' | 'art' | 'col';
export type AreaKind = 'urban' | 'suburb' | 'industrial' | 'forest' | 'mountain' | 'mesa' | 'park' | 'farm';

/**
 * A real-world region described in geographic coordinates. Two producers fill it: `regionSeed.ts` (hand-authored, used when no OSM
 * extract is shipped) and `tools/osm-import.mjs` (OpenStreetMap, ODbL). `rasterizeRegion` turns it into the tile map the game plays on.
 */
export interface RegionData {
  id: string; name: string; attribution: string;
  /** North-west corner of the playable square, and metres per tile. */
  north: number; west: number; tileMeters: number;
  roads: { cls: RoadClass; pts: LL[]; name?: string }[];
  water: { kind: 'river' | 'lake'; pts: LL[]; width?: number }[];
  areas: { kind: AreaKind; poly: LL[] }[];
  pois: { kind: string; name: string; lat: number; lon: number }[];
  places: { kind: string; name: string; lat: number; lon: number }[];
  start: { lat: number; lon: number };
}

/** Footprint (w x h tiles) per point-of-interest kind. Generic buildings only: no brands. */
export const POI_SIZE: Record<string, [number, number]> = {
  hospital: [14, 9], police: [10, 7], fire: [9, 6], grocery: [13, 8], school: [16, 8], gas: [6, 5], mall: [22, 12], stadium: [20, 14],
  brewery: [14, 8], warehouse: [14, 8], church: [8, 6], farm: [10, 6], depot: [14, 7], hotel: [12, 7], terminal: [30, 12], diner: [8, 5], pharmacy: [8, 6], hardware: [12, 7], library: [10, 6],
};

const ZONE: Record<AreaKind, number> = { urban: 1, suburb: 2, industrial: 3, forest: 4, mountain: 5, mesa: 6, park: 7, farm: 8 };
/** Ground variety: 0 grass, 1 dry prairie, 2 forest floor, 3 rock and scree. */
export const BIOME = { grass: 0, prairie: 1, forest: 2, rock: 3 } as const;

function mulberry(seed: number) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const inPoly = (x: number, y: number, p: number[][]) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
};

export const REGION_TILES = 640;
/** A sector is 32x32 tiles (250 m); the region is 20 x 20 of them. */
export const SECTOR = 32;
const PX = 16, PY = 11, OX = 3, OY = 2; // suburban street lattice: block pitch and phase

export function rasterizeRegion(d: RegionData, N = REGION_TILES): GameMap {
  const rnd = mulberry(0x9e3779b1 ^ d.id.length * 7919);
  const latSpan = (N * d.tileMeters) / 111200;
  const lonSpan = (N * d.tileMeters) / (111320 * Math.cos(((d.north - latSpan / 2) * Math.PI) / 180));
  const toT = (p: LL): [number, number] => [((p[1] - d.west) / lonSpan) * N, ((d.north - p[0]) / latSpan) * N];
  const tiles = new Uint8Array(N * N), biome = new Uint8Array(N * N), dash = new Uint8Array(N * N), zone = new Uint8Array(N * N);
  const ix = (x: number, y: number) => y * N + x;
  const ok = (x: number, y: number) => x >= 1 && y >= 1 && x < N - 1 && y < N - 1;
  const at = (x: number, y: number): Tile => (ok(x, y) ? (tiles[ix(x, y)] as Tile) : Tile.Wall);
  const set = (x: number, y: number, t: Tile) => { if (x >= 0 && y >= 0 && x < N && y < N) tiles[ix(x, y)] = t; };

  // 1. zones
  for (const a of d.areas) {
    const poly = a.poly.map(toT);
    const x0 = Math.max(0, Math.floor(Math.min(...poly.map((q) => q[0])))), x1 = Math.min(N - 1, Math.ceil(Math.max(...poly.map((q) => q[0]))));
    const y0 = Math.max(0, Math.floor(Math.min(...poly.map((q) => q[1])))), y1 = Math.min(N - 1, Math.ceil(Math.max(...poly.map((q) => q[1]))));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inPoly(x + 0.5, y + 0.5, poly)) zone[ix(x, y)] = ZONE[a.kind];
  }
  // 2. biome + trees + rock
  const props: Prop[] = [];
  const put = (kind: Prop['kind'], x: number, y: number, r = 0) => props.push({ kind, x: x + 0.5, y: y + 0.5, r, v: Math.floor(rnd() * 4) });
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const z = zone[ix(x, y)], n = vnoise(x / 9, y / 9), n2 = vnoise(x / 3.3 + 40, y / 3.3);
      if (z === 5) biome[ix(x, y)] = n > 0.55 ? BIOME.rock : BIOME.forest;
      else if (z === 4) biome[ix(x, y)] = BIOME.forest;
      else if (z === 6) biome[ix(x, y)] = BIOME.rock;
      else if (z === 0 || z === 8) biome[ix(x, y)] = BIOME.prairie;
      if (x === 0 || y === 0 || x === N - 1 || y === N - 1) { tiles[ix(x, y)] = Tile.Wall; continue; }
      if (z === 5) { // foothills: rock outcrops (walls) and dense conifers
        if (n > 0.62 && n2 > 0.35) tiles[ix(x, y)] = Tile.Wall;
        else if (n2 > 0.52 - (n - 0.5) * 0.3 && rnd() < 0.6) { tiles[ix(x, y)] = Tile.Obstacle; put('tree', x, y); }
      } else if (z === 4) { if (n2 > 0.5 && rnd() < 0.55) { tiles[ix(x, y)] = Tile.Obstacle; put('tree', x, y); } }
      else if (z === 6) { if (n2 > 0.7 && rnd() < 0.5) { tiles[ix(x, y)] = Tile.Obstacle; put('rock', x, y); } }
      else if (z === 0 && n > 0.62 && n2 > 0.6 && rnd() < 0.5) { tiles[ix(x, y)] = Tile.Obstacle; put('tree', x, y); }
      else if (z === 7 && rnd() < 0.05) { tiles[ix(x, y)] = Tile.Obstacle; put('tree', x, y); }
    }
  // mesa rims: a ring of cliff, with a few ramps
  for (let y = 2; y < N - 2; y++)
    for (let x = 2; x < N - 2; x++) {
      if (zone[ix(x, y)] !== 6) continue;
      const rim = zone[ix(x - 1, y)] !== 6 || zone[ix(x + 1, y)] !== 6 || zone[ix(x, y - 1)] !== 6 || zone[ix(x, y + 1)] !== 6;
      if (rim && (Math.floor(x / 11) + Math.floor(y / 11)) % 3 !== 0) tiles[ix(x, y)] = Tile.Wall;
    }

  // 3. water
  const disk = (cx: number, cy: number, r: number, f: (x: number, y: number) => void) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r) f(x, y);
  };
  const walk = (pts: [number, number][], step: number, f: (x: number, y: number, dx: number, dy: number, i: number) => void) => {
    let i = 0;
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / step));
      for (let j = 0; j <= n; j++, i++) f(ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n, (bx - ax) / (L || 1), (by - ay) / (L || 1), i);
    }
  };
  for (const w of d.water) {
    const pts = w.pts.map(toT);
    if (w.kind === 'lake') {
      const x0 = Math.floor(Math.min(...pts.map((q) => q[0]))), x1 = Math.ceil(Math.max(...pts.map((q) => q[0])));
      const y0 = Math.floor(Math.min(...pts.map((q) => q[1]))), y1 = Math.ceil(Math.max(...pts.map((q) => q[1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (ok(x, y) && inPoly(x + 0.5, y + 0.5, pts)) set(x, y, Tile.Water);
    } else {
      // meander the course a little so a creek is not a ruler line
      walk(pts, 0.5, (x, y, _dx, _dy, i) => disk(x + Math.sin(i * 0.11) * 0.9, y + Math.cos(i * 0.09) * 0.9, (w.width ?? 2) / 2, (px, py) => ok(px, py) && set(px, py, Tile.Water)));
    }
  }
  // 4. roads
  const roadW: Record<RoadClass, number> = { hwy: 5, art: 3, col: 2 };
  const paint = (x: number, y: number) => { if (!ok(x, y)) return; const t = tiles[ix(x, y)]; if (t === Tile.Wall && zone[ix(x, y)] === 5) { tiles[ix(x, y)] = Tile.Road; return; } tiles[ix(x, y)] = Tile.Road; dash[ix(x, y)] = 0; };
  // suburban / urban street lattice
  const field = (x: number, y: number) => vnoise(x / 26 + 11, y / 26 + 5) > 0.7;
  for (let y = 1; y < N - 1; y++)
    for (let x = 1; x < N - 1; x++) {
      const z = zone[ix(x, y)];
      if (z !== 1 && z !== 2 && z !== 3) continue;
      if (z === 2 && field(x, y)) { biome[ix(x, y)] = BIOME.prairie; continue; } // open fields break up the suburban grid
      const a = x - OX, b = y - OY, px = ((a % PX) + PX) % PX, py = ((b % PY) + PY) % PY;
      const ia = Math.floor(a / PX), ib = Math.floor(b / PY);
      const wx = ia % 4 === 0 ? 3 : 2, wy = ib % 4 === 0 ? 3 : 2;
      if ((px < wx || py < wy) && at(x, y) !== Tile.Water) { tiles[ix(x, y)] = Tile.Road; }
    }
  for (const r of d.roads) {
    const pts = r.pts.map(toT), w = roadW[r.cls];
    walk(pts, 0.5, (x, y, dx, dy, i) => {
      disk(x, y, w / 2, paint);
      if (r.cls !== 'col' && i % 4 < 2 && w >= 3) { const cx = Math.floor(x), cy = Math.floor(y); if (ok(cx, cy)) dash[ix(cx, cy)] = Math.abs(dx) > Math.abs(dy) ? 1 : 2; }
    });
  }

  // 5. buildings
  const buildings: Building[] = [];
  const free = (x0: number, y0: number, w: number, h: number, pad: number) => {
    for (let y = y0 - pad; y < y0 + h + pad; y++) for (let x = x0 - pad; x < x0 + w + pad; x++) {
      if (!ok(x, y)) return false;
      const t = tiles[ix(x, y)];
      if (t === Tile.Wall || t === Tile.Floor || t === Tile.Water || (pad > 0 && t === Tile.Road && (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h))) return false;
      if (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h && t === Tile.Road) return false;
    }
    return true;
  };
  const build = (x0: number, y0: number, w: number, h: number, kind: string, name: string, door: 'S' | 'E' | 'auto', lot = false) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
      set(x, y, edge ? Tile.Wall : Tile.Floor); biome[ix(x, y)] = BIOME.grass;
    }
    const east = door === 'E';
    const dx = east ? x0 + w - 1 : x0 + 1 + Math.floor(rnd() * Math.max(1, w - 3)), dy = east ? y0 + 1 + Math.floor(rnd() * Math.max(1, h - 3)) : y0 + h - 1;
    set(dx, dy, Tile.Floor);
    // a second doorway in the dividing wall of large buildings
    if (w >= 10 && h >= 7) { const wx = x0 + Math.floor(w / 2); for (let y = y0 + 1; y < y0 + h - 1; y++) set(wx, y, y === y0 + 2 || y === y0 + h - 3 ? Tile.Floor : Tile.Wall); }
    if (lot) { for (let y = y0 + h; y < y0 + h + 3; y++) for (let x = x0 - 1; x < x0 + w + 2; x++) if (ok(x, y) && tiles[ix(x, y)] !== Tile.Wall && tiles[ix(x, y)] !== Tile.Floor && tiles[ix(x, y)] !== Tile.Water) { tiles[ix(x, y)] = Tile.Road; dash[ix(x, y)] = 0; } }
    buildings.push({ x: x0, y: y0, w, h, door: { x: dx, y: dy }, kind, name });
  };
  const clearTrees = (x0: number, y0: number, w: number, h: number) => { for (let y = y0 - 1; y < y0 + h + 1; y++) for (let x = x0 - 1; x < x0 + w + 1; x++) if (ok(x, y) && tiles[ix(x, y)] === Tile.Obstacle) tiles[ix(x, y)] = Tile.Grass; };
  // points of interest first (big, named)
  const places: Place[] = d.places.map((p) => { const [x, y] = toT([p.lat, p.lon]); return { kind: p.kind, name: p.name, x, y }; });
  for (const p of d.pois) {
    const [w, h] = POI_SIZE[p.kind] ?? [10, 6], [cx, cy] = toT([p.lat, p.lon]);
    const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
    clearTrees(x0, y0 + h, w, 4);
    if (!ok(x0 - 2, y0 - 2) || !ok(x0 + w + 2, y0 + h + 4)) continue;
    for (let y = y0 - 1; y < y0 + h + 4; y++) for (let x = x0 - 2; x < x0 + w + 3; x++) if (tiles[ix(x, y)] === Tile.Road || tiles[ix(x, y)] === Tile.Obstacle || tiles[ix(x, y)] === Tile.Wall) tiles[ix(x, y)] = Tile.Grass; // clear the plot
    build(x0, y0, w, h, p.kind, p.name, 'S', true);
    // drive from the lot to the nearest street
    let best: [number, number] | null = null, bd = 1e9;
    for (let r = 4; r < 26; r += 1) { for (let a = 0; a < 24; a++) { const px = Math.round(cx + Math.cos((a / 24) * 6.283) * r), py = Math.round(y0 + h + 3 + Math.sin((a / 24) * 6.283) * r); if (ok(px, py) && tiles[ix(px, py)] === Tile.Road && dash[ix(px, py)] !== 255) { const dd = Math.hypot(px - cx, py - (y0 + h + 3)); if (dd < bd) { bd = dd; best = [px, py]; } } } if (best) break; }
    if (best) { let px = Math.round(cx), py = y0 + h + 2; const [tx, ty] = best; while (px !== tx || py !== ty) { if (px !== tx && (Math.abs(px - tx) >= Math.abs(py - ty) || rnd() < 0.3)) px += Math.sign(tx - px); else py += Math.sign(ty - py); for (let k = 0; k < 2; k++) if (ok(px + k, py) && tiles[ix(px + k, py)] !== Tile.Floor && tiles[ix(px + k, py)] !== Tile.Wall) tiles[ix(px + k, py)] = Tile.Road; } }
  }
  // lots along the street lattice
  const names: Record<string, string[]> = { house: ['House'], shop: ['Corner shop', 'Hardware', 'Pharmacy', 'Diner', 'Salon', 'Laundromat', 'Bakery', 'Pawn shop'], warehouse: ['Warehouse', 'Machine shop', 'Freight depot', 'Cold storage'] };
  const pick = (arr: string[]) => arr[Math.floor(rnd() * arr.length)];
  for (let by = OY; by < N - PY; by += PY)
    for (let bx = OX; bx < N - PX; bx += PX) {
      const cz = zone[ix(Math.min(N - 1, bx + PX / 2 | 0), Math.min(N - 1, by + PY / 2 | 0))];
      if (cz !== 1 && cz !== 2 && cz !== 3) continue;
      if (cz === 2 && field(bx + 8, by + 5)) continue;
      const iy = by + PY - 1 - 0; // south street starts at by + PY
      if (cz === 3) { // one large building per block, doors to the south street
        if (rnd() < 0.25) continue;
        const w = 9 + Math.floor(rnd() * 3), h = 5 + Math.floor(rnd() * 2), x0 = bx + 3, y0 = by + PY - h - 1;
        clearTrees(x0, y0, w, h);
        if (free(x0, y0, w, h, 0)) build(x0, y0, w, h, 'warehouse', pick(names.warehouse), 'S');
        continue;
      }
      for (let k = 0; k < 2; k++) {
        if (rnd() < (cz === 1 ? 0.12 : 0.22)) continue;
        const w = cz === 1 ? 6 + Math.floor(rnd() * 2) : 5 + Math.floor(rnd() * 2), h = cz === 1 ? 5 : 4 + Math.floor(rnd() * 2);
        const x0 = bx + 3 + k * 6 + (cz === 1 ? 0 : Math.floor(rnd() * 2)), y0 = iy - h;
        if (x0 + w > bx + PX - 1) continue;
        clearTrees(x0, y0, w, h);
        if (!free(x0, y0, w, h, 0)) continue;
        const shop = cz === 1 && rnd() < 0.5;
        build(x0, y0, w, h, shop ? 'shop' : 'house', pick(shop ? names.shop : names.house), 'S');
      }
    }
  // rural buildings: an occasional farmhouse or cabin on open land
  for (let n = 0, tries = 0; n < 60 && tries < 4000; tries++) {
    const x = 6 + Math.floor(rnd() * (N - 14)), y = 6 + Math.floor(rnd() * (N - 14)), z = zone[ix(x, y)];
    if (z !== 0 && z !== 8 && z !== 4) continue;
    if (!free(x, y, 6, 5, 2) || !hasRoadNear(x + 3, y + 5, 14)) continue;
    clearTrees(x, y, 6, 5); build(x, y, 6, 5, z === 8 || z === 0 ? 'farm' : 'cabin', z === 4 ? 'Cabin' : 'Farmhouse', 'S'); n++;
  }
  function hasRoadNear(x: number, y: number, r: number) { for (let a = -r; a <= r; a += 2) for (let b = -r; b <= r; b += 2) if (ok(x + a, y + b) && tiles[ix(x + a, y + b)] === Tile.Road) return true; return false; }

  // 6. street furniture
  const nearRoad = (x: number, y: number) => at(x + 1, y) === Tile.Road || at(x - 1, y) === Tile.Road || at(x, y + 1) === Tile.Road || at(x, y - 1) === Tile.Road;
  const grassy = (x: number, y: number) => at(x, y) === Tile.Grass && zone[ix(x, y)] !== 5;
  for (let y = 2; y < N - 2; y += 1)
    for (let x = 2; x < N - 2; x += 1) {
      if (!grassy(x, y)) continue;
      const z = zone[ix(x, y)];
      if (nearRoad(x, y) && (z === 1 || z === 2 || z === 3)) {
        if ((x + y * 3) % 17 === 0) put('lamp', x, y);
        else if (rnd() < 0.012) { tiles[ix(x, y)] = Tile.Obstacle; put('bin', x, y); }
        else if (rnd() < 0.008 && at(x + 1, y) !== Tile.Obstacle && at(x, y + 1) !== Tile.Obstacle) { tiles[ix(x, y)] = Tile.Obstacle; put('car', x, y, at(x + 1, y) === Tile.Road || at(x - 1, y) === Tile.Road ? 1 : 0); }
        else if (rnd() < 0.006) put('pole', x, y);
      }
      if (z !== 4 && z !== 5 && rnd() < 0.012) put('puddle', x, y);
      else if (z !== 4 && z !== 5 && rnd() < 0.008) put('litter', x, y);
    }
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) if (at(x, y) === Tile.Road && rnd() < 0.004) put('puddle', x, y);

  // 7. start: the walkable tile nearest the configured spot
  const [sx0, sy0] = toT([d.start.lat, d.start.lon]);
  let start = { x: Math.round(sx0) + 0.5, y: Math.round(sy0) + 0.5 };
  outer: for (let r = 0; r < 40; r++) for (let a = -r; a <= r; a++) for (const [px, py] of [[a, -r], [a, r], [-r, a], [r, a]]) {
    const x = Math.round(sx0) + px, y = Math.round(sy0) + py;
    if (at(x, y) === Tile.Road && at(x + 1, y) === Tile.Road && at(x, y + 1) === Tile.Road) { start = { x: x + 0.5, y: y + 0.5 }; break outer; }
  }
  // drop props that a building, road or lake later took the ground from
  const solid = new Set(['tree', 'rock', 'bin', 'car']);
  const kept = props.filter((p) => {
    const t = tiles[ix(Math.floor(p.x), Math.floor(p.y))];
    if (solid.has(p.kind)) return t === Tile.Obstacle;
    if (p.kind === 'puddle') return t === Tile.Grass || t === Tile.Road;
    return t === Tile.Grass;
  });
  return { size: N, tiles, buildings, props: kept, id: d.id, biome, dash, places, start, attribution: d.attribution };
}
