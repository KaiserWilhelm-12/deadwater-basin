export const MAP_SIZE = 64;
/** Pave: walkable hard ground that is not road (sidewalk, plaza, parking lot, building site); its biome code says which. */
export enum Tile { Grass = 0, Road = 1, Water = 2, Wall = 3, Floor = 4, Obstacle = 5, Window = 6, Pave = 7 }
export type PropKind = 'lamp' | 'pole' | 'bin' | 'car' | 'litter' | 'puddle' | 'tree' | 'rock' | 'hedge' | 'mailbox' | 'drive' | 'furn' | 'rug' | 'corpse' | 'blood' | 'fence' | 'spr' | 'porch' | 'signal' | 'debris' | 'weeds' | 'note';
export interface Prop { kind: PropKind; x: number; y: number; r: number; v: number }

export interface Building {
  x: number; y: number; w: number; h: number;
  /** Door tile on the south or east wall (older maps: the south wall, third column). */
  door?: { x: number; y: number };
  kind?: string; name?: string; id?: number;
  /** Downtown buildings: storeys (the sim walks only the ground floor; the rest is exterior) and facade style (an index into the facade set). */
  floors?: number; style?: number;
}
/** A named place for the map and the location readout. */
export interface Place { kind: string; name: string; x: number; y: number }
/** A lazily generated world (region maps): tiles, buildings and props come from chunks made on demand instead of flat arrays. */
export interface ChunkSource {
  tile(x: number, y: number): number;
  setTile(x: number, y: number, t: number): void;
  building(x: number, y: number): Building | undefined;
  buildingsNear(x: number, y: number, r: number): Building[];
  biomeAt(x: number, y: number): number;
  dashAt(x: number, y: number): number;
  /** Props and buildings (by north-west corner) inside one 16-tile render chunk. */
  propsIn(rx: number, ry: number): Prop[];
  ownBuildingsIn(rx: number, ry: number): Building[];
  /** The region's generated downtown, if any: its towers need occlusion and a wider streaming margin. */
  readonly dt?: { near(x: number, y: number, m: number): boolean } | null;
}
export interface GameMap {
  size: number; tiles: Uint8Array; buildings: Building[]; props: Prop[];
  /** Region maps: the lazy world. When set, `tiles`, `buildings` and `props` are empty and every lookup goes through it. */
  src?: ChunkSource;
  /** Region maps only: id (saves are tied to it), per-tile ground variety, road centre-line dashes (1 runs along x, 2 along y), places, start tile. */
  id?: string; biome?: Uint8Array; dash?: Uint8Array; places?: Place[]; start?: { x: number; y: number }; attribution?: string;
}

export const insideBuilding = (b: Building, x: number, y: number) =>
  x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

/** Deterministic hash of integers into [0, 1). Everything random in the world comes from here, so a chunk is the same whenever and in whatever order it is made. */
export function hash(x: number, y: number, s = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in 0..1 (integer-lattice hash, smoothstep blend): makes marsh read as ponds, not a modular checkerboard. */
export function vnoise(x: number, y: number): number {
  const lat = (i: number, j: number) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = lat(i, j) + (lat(i + 1, j) - lat(i, j)) * sx, b = lat(i, j + 1) + (lat(i + 1, j + 1) - lat(i, j + 1)) * sx;
  return a + (b - a) * sy;
}

/** Small deterministic test town: roads in a grid, a few buildings, a marsh corner, walled edge. */
export function generateMap(size = MAP_SIZE): GameMap {
  const tiles = new Uint8Array(size * size);
  const set = (x: number, y: number, t: Tile) => {
    if (x >= 0 && y >= 0 && x < size && y < size) tiles[y * size + x] = t;
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const road = x % 16 === 8 || y % 16 === 8;
      const marsh = x + y > size * 1.35 && vnoise(x / 4.5, y / 4.5) + (x + y - size * 1.35) / (size * 0.65) * 0.6 > 0.8;
      set(x, y, road ? Tile.Road : marsh ? Tile.Water : Tile.Grass);
    }
  const buildings: Building[] = [];
  // buildings: 6x5 footprints with a door gap on the south wall
  for (const [bx, by] of [[2, 2], [11, 2], [2, 11], [11, 11], [19, 3], [3, 19], [27, 27], [35, 19]]) {
    buildings.push({ x: bx, y: by, w: 6, h: 5 });
    for (let y = 0; y < 5; y++)
      for (let x = 0; x < 6; x++) {
        const edge = x === 0 || y === 0 || x === 5 || y === 4;
        set(bx + x, by + y, edge ? Tile.Wall : Tile.Floor);
      }
    set(bx + 2, by + 4, Tile.Floor);
  }
  for (let i = 0; i < size; i++) { set(i, 0, Tile.Wall); set(i, size - 1, Tile.Wall); set(0, i, Tile.Wall); set(size - 1, i, Tile.Wall); }
  return { size, tiles, buildings, props: placeProps(size, tiles, buildings) };
}

const gridCache = new WeakMap<GameMap, Int16Array>();
/** The building covering tile (x, y), if any. Flat maps use a per-map lookup grid built once; lazy worlds ask their chunk. */
export function buildingAtTile(m: GameMap, x: number, y: number): Building | undefined {
  x = Math.floor(x); y = Math.floor(y);
  if (m.src) return m.src.building(x, y);
  let g = gridCache.get(m);
  if (!g || g.length !== m.size * m.size) {
    g = new Int16Array(m.size * m.size).fill(-1);
    m.buildings.forEach((b, i) => { for (let yy = b.y; yy < b.y + b.h; yy++) for (let xx = b.x; xx < b.x + b.w; xx++) if (xx >= 0 && yy >= 0 && xx < m.size && yy < m.size) g![yy * m.size + xx] = i; });
    gridCache.set(m, g);
  }
  return x < 0 || y < 0 || x >= m.size || y >= m.size ? undefined : m.buildings[g[y * m.size + x]];
}
/** Buildings whose footprint comes within r tiles of (x, y). */
export function buildingsNear(m: GameMap, x: number, y: number, r: number): Building[] {
  if (m.src) return m.src.buildingsNear(x, y, r);
  return m.buildings.filter((b) => x >= b.x - r && x < b.x + b.w + r && y >= b.y - r && y < b.y + b.h + r);
}
/** Change a tile (door barricaded, wall built). Lazy worlds remember the edit so it survives chunk eviction and saves. */
export function setTile(m: GameMap, x: number, y: number, t: Tile): void {
  x = Math.floor(x); y = Math.floor(y);
  if (m.src) m.src.setTile(x, y, t);
  else if (x >= 0 && y >= 0 && x < m.size && y < m.size) m.tiles[y * m.size + x] = t;
}

export const tileAt = (m: GameMap, x: number, y: number): Tile =>
  x < 0 || y < 0 || x >= m.size || y >= m.size ? Tile.Wall : m.src ? (m.src.tile(Math.floor(x), Math.floor(y)) as Tile) : (m.tiles[Math.floor(y) * m.size + Math.floor(x)] as Tile);

export const isBlocked = (m: GameMap, x: number, y: number): boolean => {
  const t = tileAt(m, x, y);
  return t === Tile.Wall || t === Tile.Water || t === Tile.Obstacle || t === Tile.Window;
};

/** Move a circle (radius r, tiles) with per-axis sliding. Returns the new position. */
export function moveWithCollision(m: GameMap, x: number, y: number, dx: number, dy: number, r = 0.3) {
  const blockedAt = (px: number, py: number) =>
    isBlocked(m, px - r, py - r) || isBlocked(m, px + r, py - r) || isBlocked(m, px - r, py + r) || isBlocked(m, px + r, py + r);
  let nx = x, ny = y;
  if (!blockedAt(x + dx, y)) nx = x + dx;
  if (!blockedAt(nx, y + dy)) ny = y + dy;
  return { x: nx, y: ny };
}

/** Decor + solid props. Uses its own fixed-seed RNG so the map is identical every run (saves never store it). */
function placeProps(size: number, tiles: Uint8Array, buildings: Building[]): Prop[] {
  let seed = 0x5eed1234;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= size || y >= size ? Tile.Wall : (tiles[y * size + x] as Tile));
  const nearRoad = (x: number, y: number) => at(x + 1, y) === Tile.Road || at(x - 1, y) === Tile.Road || at(x, y + 1) === Tile.Road || at(x, y - 1) === Tile.Road;
  const nearBuilding = (x: number, y: number, pad: number) => buildings.some((b) => x >= b.x - pad && x < b.x + b.w + pad && y >= b.y - pad && y < b.y + b.h + pad);
  const free = (x: number, y: number) => at(x, y) === Tile.Grass && !nearBuilding(x, y, 2) && Math.hypot(x - 8.5, y - 9.5) > 5;
  const props: Prop[] = [];
  const put = (kind: PropKind, x: number, y: number, r = 0) => props.push({ kind, x: x + 0.5, y: y + 0.5, r, v: Math.floor(rnd() * 4) });
  for (let iy = 8; iy < size; iy += 16)
    for (let ix = 8; ix < size; ix += 16) if (free(ix + 1, iy + 1)) put('lamp', ix + 1, iy + 1);
  for (let n = 0, tries = 0; n < 30 && tries < 600; tries++) { // utility poles + bins on verges
    const x = Math.floor(rnd() * size), y = Math.floor(rnd() * size);
    if (!free(x, y) || !nearRoad(x, y)) continue;
    const kind = n % 3 === 0 ? 'pole' : 'bin';
    if (kind === 'bin') tiles[y * size + x] = Tile.Obstacle;
    put(kind, x, y); n++;
  }
  for (let n = 0, tries = 0; n < 14 && tries < 800; tries++) { // parked cars (solid, see-through)
    const x = Math.floor(rnd() * size), y = Math.floor(rnd() * size);
    if (!free(x, y) || !nearRoad(x, y) || at(x + 1, y) === Tile.Obstacle || at(x, y + 1) === Tile.Obstacle) continue;
    tiles[y * size + x] = Tile.Obstacle;
    put('car', x, y, at(x + 1, y) === Tile.Road || at(x - 1, y) === Tile.Road ? 1 : 0); n++; // 1 = long axis runs along y
  }
  for (let n = 0; n < 160; ) { // litter + puddles on any open ground
    const x = Math.floor(rnd() * size), y = Math.floor(rnd() * size);
    const t = at(x, y);
    if (t !== Tile.Road && t !== Tile.Grass) continue;
    put(n % 3 === 0 ? 'litter' : 'puddle', x, y); props[props.length - 1].x += rnd() - 0.5; props[props.length - 1].y += rnd() - 0.5; n++;
  }
  return props;
}

/** Nearest walkable spot to (x, y), searched in growing rings; the point itself if it is already free. */
export function nearestFree(m: GameMap, x: number, y: number): { x: number; y: number } {
  if (!isBlocked(m, x, y)) return { x, y };
  let first: { x: number; y: number; r: number } | null = null;
  for (let r = 1; r < Math.min(m.size, 200); r++) {
    if (first && r > first.r + 4) break;
    for (let a = 0; a < 16; a++) {
      // a tile centre: an off-centre point can leave a 0.3-tile body overlapping the next wall, and then no step is allowed
      const nx = Math.floor(Math.floor(x) + 0.5 + Math.cos((a / 16) * Math.PI * 2) * r) + 0.5, ny = Math.floor(Math.floor(y) + 0.5 + Math.sin((a / 16) * Math.PI * 2) * r) + 0.5;
      if (isBlocked(m, nx, ny)) continue;
      if (roomy(m, nx, ny)) return { x: nx, y: ny };
      first ??= { x: nx, y: ny, r };
    }
  }
  return first ? { x: first.x, y: first.y } : { x, y };
}
/** Can a walker at (x, y) reach at least `need` free tiles? A free tile boxed in by furniture is a trap. */
function roomy(m: GameMap, x: number, y: number, need = 16): boolean {
  const q = [[Math.floor(x), Math.floor(y)]], seen = new Set([q[0][0] * 1e5 + q[0][1]]);
  for (let i = 0; i < q.length && q.length < need; i++)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const tx = q[i][0] + dx, ty = q[i][1] + dy, k = tx * 1e5 + ty;
      if (!seen.has(k) && !isBlocked(m, tx, ty)) { seen.add(k); q.push([tx, ty]); }
    }
  return q.length >= need;
}
