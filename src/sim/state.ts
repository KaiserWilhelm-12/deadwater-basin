import { ItemId, LOOT_BY_KIND, LOOT_TABLE, TUNING, WeaponId } from './items';
import { buildingAtTile, GameMap, isBlocked, nearestFree, Tile, tileAt } from './map';
import { losClear } from './path';
import { rand, randInt } from './rng';
import { placeCars, resetDoors } from './base';
import type { Vec } from './iso';

export type ZMode = 'idle' | 'investigate' | 'chase' | 'search';
export interface Zombie {
  id: number; x: number; y: number; hp: number; mode: ZMode;
  tx: number; ty: number; timer: number; atkCd: number; stun: number; wind: number; repathT: number;
  path: Vec[]; fx: number; fy: number;
  /** The last path search found no route (walled off); retries wait for `repathT`. */
  noPath?: boolean;
}
export interface Container { id: number; x: number; y: number; looted: boolean; items: Partial<Record<ItemId, number>> }
export interface Barricade { id: number; x: number; y: number; hp: number }
export interface Generator { id: number; x: number; y: number; fuel: number; on: boolean; t: number }
export interface Car { id: number; x: number; y: number; fx: number; fy: number; fuel: number; speed: number; noiseT: number }
export interface Noise { x: number; y: number; r: number; t: number }
export interface Player {
  x: number; y: number; hp: number; hunger: number; thirst: number;
  fx: number; fy: number; atkCd: number; hurtT: number; look: number;
  /** Id of the car being driven, or 0. */
  driving: number;
  /** Smoothed move input (units of full speed): a short ramp up and down instead of an instant start and stop. */
  vx?: number; vy?: number;
}
export interface GameState {
  version: number; rng: number; time: number; kills: number; dead: boolean; nextId: number; spawnT: number;
  player: Player; inv: Partial<Record<ItemId, number>>; weapon: WeaponId;
  containers: Container[]; zombies: Zombie[]; noises: Noise[];
  barricades: Barricade[]; generators: Generator[]; cars: Car[];
  /** Region maps: id of the map this save belongs to, and the chunks already populated (containers, infected, cars are made when the player first nears a chunk). */
  map: string; seeded: Record<string, 1>;
  /** Chunks the player has been close to (the regional map shows only these). */
  seen?: Record<string, 1>;
  seedT?: number;
}

export type GameEvent =
  | { t: 'hit'; x: number; y: number }
  | { t: 'kill'; x: number; y: number }
  | { t: 'loot'; items: Partial<Record<ItemId, number>> }
  | { t: 'hurt' }
  | { t: 'swing' }
  | { t: 'lunge'; id: number }
  | { t: 'alert'; x: number; y: number }
  | { t: 'shot'; x0: number; y0: number; x1: number; y1: number }
  | { t: 'msg'; text: string }
  | { t: 'death' };

export const SAVE_VERSION = 2;
export const CHUNK_TILES = 16;
export const START = { x: 8.5, y: 9.5 };

function rollLoot(s: GameState, kind?: string): Partial<Record<ItemId, number>> {
  const items: Partial<Record<ItemId, number>> = {};
  const table = (kind && LOOT_BY_KIND[kind]) || LOOT_TABLE;
  const total = table.reduce((a, r) => a + r[1], 0);
  for (let n = randInt(s, 1, 3); n > 0; n--) {
    let r = rand(s) * total;
    for (const [id, w, lo, hi] of table) {
      if ((r -= w) <= 0) { items[id] = (items[id] ?? 0) + randInt(s, lo, hi); break; }
    }
  }
  return items;
}

/** A random walkable spot at least `minDist` from the player and (optionally) out of their line of sight. */
export function freeSpot(s: GameState, m: GameMap, minDist: number, hidden: boolean): Vec | null {
  for (let i = 0; i < 60; i++) {
    let x: number, y: number;
    if (m.id) { const a = rand(s) * Math.PI * 2, r = minDist + rand(s) * 12; x = Math.floor(s.player.x + Math.cos(a) * r) + 0.5; y = Math.floor(s.player.y + Math.sin(a) * r) + 0.5; } // region: near the player, not anywhere on the map
    else { x = Math.floor(rand(s) * m.size) + 0.5; y = Math.floor(rand(s) * m.size) + 0.5; }
    if (isBlocked(m, x, y) || Math.hypot(x - s.player.x, y - s.player.y) < minDist) continue;
    if (hidden && losClear(m, x, y, s.player.x, s.player.y)) continue;
    return { x, y };
  }
  return null;
}

export function spawnZombie(s: GameState, x: number, y: number) {
  s.zombies.push({
    id: s.nextId++, x, y, hp: TUNING.zombieHp, mode: 'idle', tx: x, ty: y, timer: rand(s) * 4, atkCd: 0,
    stun: 0, wind: 0, repathT: rand(s) * 0.5, path: [], fx: 0, fy: 1,
  });
}

const chunkBuildings = new WeakMap<GameMap, Map<number, number[]>>();
function buildingsOfChunk(m: GameMap, cx: number, cy: number): number[] {
  let idx = chunkBuildings.get(m);
  if (!idx) {
    idx = new Map(); const cpr = Math.ceil(m.size / CHUNK_TILES);
    m.buildings.forEach((b, i) => { const k = Math.floor(b.y / CHUNK_TILES) * cpr + Math.floor(b.x / CHUNK_TILES); (idx!.get(k) ?? idx!.set(k, []).get(k)!).push(i); });
    chunkBuildings.set(m, idx);
  }
  return idx.get(cy * Math.ceil(m.size / CHUNK_TILES) + cx) ?? [];
}

/** Populate one chunk the first time the player comes near: loot in its buildings, a few infected (more in hospitals and police stations), a parked car. */
export function seedChunk(s: GameState, m: GameMap, cx: number, cy: number) {
  const cpr = Math.ceil(m.size / CHUNK_TILES), key = cy * cpr + cx;
  if (s.seeded[key] || cx < 0 || cy < 0 || cx >= cpr || cy >= cpr) return;
  s.seeded[key] = 1;
  for (const bi of buildingsOfChunk(m, cx, cy)) {
    const b = m.buildings[bi], n = b.kind === 'house' || b.kind === 'shop' || b.kind === 'cabin' ? randInt(s, 2, 3) : Math.max(3, Math.min(12, Math.round((b.w * b.h) / 14)));
    const used = new Set<string>();
    for (let k = 0; k < n * 2 && used.size < n; k++) {
      const x = b.x + randInt(s, 1, b.w - 2), y = b.y + randInt(s, 1, b.h - 2);
      if (used.has(`${x},${y}`) || tileAt(m, x, y) !== Tile.Floor) continue;
      used.add(`${x},${y}`);
      s.containers.push({ id: s.nextId++, x: x + 0.5, y: y + 0.5, looted: false, items: rollLoot(s, b.kind) });
    }
    const risky = b.kind === 'hospital' || b.kind === 'police' || b.kind === 'mall' || b.kind === 'stadium';
    for (let k = risky ? randInt(s, 2, 4) : rand(s) < 0.14 ? 1 : 0; k > 0; k--) { const x = b.x + randInt(s, 1, b.w - 2) + 0.5, y = b.y + randInt(s, 1, b.h - 2) + 0.5; if (!isBlocked(m, x, y)) spawnZombie(s, x, y); }
  }
  for (let k = randInt(s, 0, 2); k > 0; k--) for (let t = 0; t < 12; t++) { // outdoor wanderers, never in view of the start
    const x = cx * CHUNK_TILES + randInt(s, 0, CHUNK_TILES - 1) + 0.5, y = cy * CHUNK_TILES + randInt(s, 0, CHUNK_TILES - 1) + 0.5;
    if (!isBlocked(m, x, y) && Math.hypot(x - s.player.x, y - s.player.y) > 14) { spawnZombie(s, x, y); break; }
  }
  if (rand(s) < 0.4) for (let t = 0; t < 20; t++) { // a drivable car on a road
    const x = cx * CHUNK_TILES + randInt(s, 0, CHUNK_TILES - 1), y = cy * CHUNK_TILES + randInt(s, 0, CHUNK_TILES - 1);
    if (tileAt(m, x, y) === Tile.Road && tileAt(m, x + 1, y) === Tile.Road && tileAt(m, x, y + 1) === Tile.Road && Math.hypot(x - s.player.x, y - s.player.y) > 4) {
      s.cars.push({ id: s.nextId++, x: x + 0.5, y: y + 0.5, fx: rand(s) < 0.5 ? 1 : 0, fy: 0, fuel: randInt(s, 8, TUNING.carStartFuel), speed: 0, noiseT: 0 }); break;
    }
  }
}
/** Seed every chunk within `radius` of the player (region maps only; small maps are seeded whole at creation). */
export function seedAround(s: GameState, m: GameMap, radius = TUNING.seedRadius) {
  if (!m.id) return;
  const pcx = Math.floor(s.player.x / CHUNK_TILES), pcy = Math.floor(s.player.y / CHUNK_TILES);
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) seedChunk(s, m, pcx + dx, pcy + dy);
}

export function createState(m: GameMap, seed: number): GameState {
  const s: GameState = {
    version: SAVE_VERSION, rng: seed, time: 0.1 * TUNING.dayLength, kills: 0, dead: false, nextId: 1, spawnT: 0,
    player: { x: START.x, y: START.y, hp: TUNING.playerMaxHp, hunger: 100, thirst: 100, fx: 0, fy: 1, atkCd: 0, hurtT: 0, look: 0, driving: 0 },
    inv: { canned: 1, water: 1, bat: 1 }, weapon: 'bat', containers: [], zombies: [], noises: [], barricades: [], generators: [], cars: [],
    map: m.id ?? 'town', seeded: {},
  };
  if (m.id && m.start) { // region: start on a road, populate the neighbourhood, leave a car nearby
    s.player.x = m.start.x; s.player.y = m.start.y;
    s.player.look = Math.floor(rand(s) * 4);
    resetDoors(m);
    s.cars.push({ id: s.nextId++, x: m.start.x + 3, y: m.start.y + 0.5, fx: 1, fy: 0, fuel: TUNING.carStartFuel, speed: 0, noiseT: 0 });
    seedAround(s, m);
    s.zombies = s.zombies.filter((z) => Math.hypot(z.x - m.start!.x, z.y - m.start!.y) > 14); // a calm first minute
    return s;
  }
  s.player.look = Math.floor(rand(s) * 4); // which survivor model
  resetDoors(m); // barricades live on the shared map: a new game starts with every door open
  for (const b of m.buildings) {
    const used = new Set<string>();
    for (let n = randInt(s, 2, 3); n > 0; n--) {
      const x = b.x + randInt(s, 1, 4), y = b.y + randInt(s, 1, 3);
      if (used.has(`${x},${y}`) || (x === b.x + 2 && y === b.y + 3)) continue;
      used.add(`${x},${y}`);
      s.containers.push({ id: s.nextId++, x: x + 0.5, y: y + 0.5, looted: false, items: rollLoot(s) });
    }
  }
  placeCars(s, m);
  for (let i = 0; i < TUNING.zombieStart; i++) {
    const p = freeSpot(s, m, 14, false);
    if (p) spawnZombie(s, p.x, p.y);
  }
  // a few shamblers guaranteed indoors so buildings are risky
  for (const b of m.buildings.slice(0, 5)) spawnZombie(s, b.x + 2.5, b.y + 1.5);
  return s;
}

export const inAnyBuilding = (m: GameMap, x: number, y: number) => buildingAtTile(m, x, y) >= 0;

export const serialize = (s: GameState): string => JSON.stringify({ ...s, noises: [] });

export function deserialize(json: string | null): GameState | null {
  if (!json) return null;
  try {
    const s = JSON.parse(json) as GameState;
    if (s.version !== SAVE_VERSION || !s.player || !Array.isArray(s.zombies) || !Array.isArray(s.containers) || s.dead) return null;
    s.player.look ??= 0; s.player.driving ??= 0;
    s.seeded ??= {}; s.map ??= 'town';
    s.barricades ??= []; s.generators ??= []; s.cars ??= []; // saves from before base building
    for (const z of s.zombies) z.wind ??= 0; // saves from before the lunge windup existed
    return s;
  } catch { return null; }
}

/** A save can predate a map change (the map is regenerated on load): lift anything standing on a now-blocked tile to the nearest free one. */
export function repairPositions(s: GameState, m: GameMap): void {
  const fix = (o: { x: number; y: number }) => { const f = nearestFree(m, o.x, o.y); o.x = f.x; o.y = f.y; };
  fix(s.player); for (const z of s.zombies) fix(z); for (const c of s.containers) fix(c);
}
