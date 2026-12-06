import { ItemId, LOOT_TABLE, TUNING, WeaponId } from './items';
import { GameMap, insideBuilding, isBlocked, nearestFree } from './map';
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

export const SAVE_VERSION = 1;
export const START = { x: 8.5, y: 9.5 };

function rollLoot(s: GameState): Partial<Record<ItemId, number>> {
  const items: Partial<Record<ItemId, number>> = {};
  const total = LOOT_TABLE.reduce((a, r) => a + r[1], 0);
  for (let n = randInt(s, 1, 3); n > 0; n--) {
    let r = rand(s) * total;
    for (const [id, w, lo, hi] of LOOT_TABLE) {
      if ((r -= w) <= 0) { items[id] = (items[id] ?? 0) + randInt(s, lo, hi); break; }
    }
  }
  return items;
}

/** A random walkable spot at least `minDist` from the player and (optionally) out of their line of sight. */
export function freeSpot(s: GameState, m: GameMap, minDist: number, hidden: boolean): Vec | null {
  for (let i = 0; i < 60; i++) {
    const x = Math.floor(rand(s) * m.size) + 0.5, y = Math.floor(rand(s) * m.size) + 0.5;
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

export function createState(m: GameMap, seed: number): GameState {
  const s: GameState = {
    version: SAVE_VERSION, rng: seed, time: 0.1 * TUNING.dayLength, kills: 0, dead: false, nextId: 1, spawnT: 0,
    player: { x: START.x, y: START.y, hp: TUNING.playerMaxHp, hunger: 100, thirst: 100, fx: 0, fy: 1, atkCd: 0, hurtT: 0, look: 0, driving: 0 },
    inv: { canned: 1, water: 1, bat: 1 }, weapon: 'bat', containers: [], zombies: [], noises: [], barricades: [], generators: [], cars: [],
  };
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

export const inAnyBuilding = (m: GameMap, x: number, y: number) => m.buildings.some((b) => insideBuilding(b, x, y));

export const serialize = (s: GameState): string => JSON.stringify({ ...s, noises: [] });

export function deserialize(json: string | null): GameState | null {
  if (!json) return null;
  try {
    const s = JSON.parse(json) as GameState;
    if (s.version !== SAVE_VERSION || !s.player || !Array.isArray(s.zombies) || !Array.isArray(s.containers) || s.dead) return null;
    s.player.look ??= 0; s.player.driving ??= 0;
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
