import { ItemId, LOOT_BY_KIND, LOOT_TABLE, TUNING, WeaponId } from './items';
import { newSkills, PROFESSIONS, Skills, validTraits } from './skills';
import { furnishing, FN } from './furniture';
import { fateOf } from './story';
import { Appearance, fullName, sanitizeAppearance } from './appearance';
import type { Wound } from './body';
import { buildingAtTile, GameMap, isBlocked, nearestFree, Tile, tileAt } from './map';
import { CH, CPR } from './worldgen';
import type { RegionWorld } from './worldgen';
import { losClear } from './path';
import { rand, randInt } from './rng';
import { placeCars, resetDoors } from './base';
import type { Vec } from './iso';
import type { Act, ActKind } from './action';
import type { Attack } from './combat';
import { poseClear, settleCar, type Engine } from './vehicle';

export type ZMode = 'idle' | 'investigate' | 'chase' | 'search';
export interface Zombie {
  id: number; x: number; y: number; hp: number; mode: ZMode;
  tx: number; ty: number; timer: number; atkCd: number; stun: number; wind: number; repathT: number;
  path: Vec[]; fx: number; fy: number;
  /** The last path search found no route (walled off); retries wait for `repathT`. */
  noPath?: boolean;
  /** A window it is trying to break to reach the player, and how long it has been hitting it. */
  win?: Vec | null; smash?: number; stuck?: number;
  /** Sight awareness 0..1 (1 = it has made the player out and gives chase); the loudness of the lead it is following; the last
   * known spot it searches around and how many search points are left. */
  aware?: number; hs?: number; lx?: number; ly?: number; sk?: number;
}
export interface Container { id: number; x: number; y: number; looted: boolean; items: Partial<Record<ItemId, number>>; /** Index into FN when this is a piece of furniture (fridge, dresser ...) rather than a loose crate. */ f?: number; /** The player took some of it: kept through far culling, since reseeding would refill it. */ touched?: boolean }
/** A blocked doorway. `door` ones are just a shut door (cheap to break, no planks); the rest are boarded up. */
export interface Barricade { id: number; x: number; y: number; hp: number; door?: boolean; /** A wall the player built; `under` is the tile to restore when it comes down. */ wall?: boolean; under?: number }
export interface Generator { id: number; x: number; y: number; fuel: number; on: boolean; t: number }
/** A vehicle (sim/vehicle.ts). (fx, fy) is the heading, `speed` is signed (negative in reverse); class is `id % 4`. */
export interface Car {
  id: number; x: number; y: number; fx: number; fy: number; fuel: number; speed: number; noiseT: number;
  /** Body condition 0..100 (default 100) and the boot contents. */ hp?: number; trunk?: Partial<Record<ItemId, number>>;
  /** Engine condition 0..100 (older saves: the body's), engine state and its timer (cranking, stalled). */ ehp?: number; eng?: Engine; engT?: number;
  /** Wheel position -1..1, how long the brake has been held at a stop (then it reverses), braking last tick, crash cooldown. */ steer?: number; revT?: number; braking?: boolean; hitT?: number;
}
export interface Fire { id: number; x: number; y: number; fuel: number; lit: boolean }
/** Player storage: a crate the player placed; items stay in it. */
export interface Crate { id: number; x: number; y: number; items: Partial<Record<ItemId, number>>; /** A rain barrel: fills with water when it rains (sim/weather.ts); `fill` is the bottle in progress, 0..1. */ kind?: 'barrel'; fill?: number }
/** A garden plot: planted crop and its growth in seconds of game time. */
export interface Plot { id: number; x: number; y: number; crop: ItemId | null; grown: number; watered: number }
export interface Noise { x: number; y: number; r: number; t: number }
export interface Player {
  x: number; y: number; hp: number; hunger: number; thirst: number;
  fx: number; fy: number; atkCd: number; hurtT: number; look: number;
  /** Id of the car being driven, or 0. */
  driving: number;
  /** Smoothed move input (units of full speed): a short ramp up and down instead of an instant start and stop. */
  vx?: number; vy?: number;
  /** 0..1: sprinting drains it, resting refills it. */
  stamina?: number;
  /** Body: wounds by part, infection 0..1 (1 = death), seconds of painkiller left. */
  wounds: Wound[]; infection: number; numb?: number; /** Seconds until foraging or fishing can be tried again. */ actCd?: number; /** 0..1, how soaked the clothes are (sim/weather.ts): wet clothes lose heat faster. */ wet?: number; /** 0..100, body warmth (cold weather drains it). */ warmth?: number;
  name?: string; profession?: string; traits?: string[]; skills: Skills; /** Creator look (layered sprites); older saves keep the numbered survivor look. */ app?: Appearance;
  /** The timed action under way (eating, bandaging, crafting ...). Never saved: a load starts idle, so nothing is half-used. */
  act?: Act;
  /** The swing or shot under way (sim/combat.ts); never saved. Rounds in the pistol's magazine, and its current spread from recoil. */
  atk?: Attack; mag?: number; recoil?: number;
}
/** What the character-creation screen produces. */
export interface Character { name: string; profession: string; traits: string[]; look?: number; app?: Appearance }
export interface GameState {
  version: number; rng: number; time: number; kills: number; dead: boolean; nextId: number; spawnT: number;
  player: Player; inv: Partial<Record<ItemId, number>>; weapon: WeaponId;
  containers: Container[]; zombies: Zombie[]; noises: Noise[];
  barricades: Barricade[]; generators: Generator[]; cars: Car[];
  /** Whether the mains power and water have already been announced as failed. */ util?: { power: boolean; water: boolean };
  npcs?: import('./npc').Npc[]; npcSectors?: Record<number, 1>;
  fires: Fire[]; crates: Crate[]; plots: Plot[];
  /** Perishable food held (sim/spoil.ts): per kind, how many and their average age in seconds. Optional: old saves start fresh. */
  food?: Partial<Record<ItemId, { n: number; age: number }>>;
  /** Weapon condition 0..1 by id. */
  cond: Partial<Record<string, number>>;
  /** Region maps: id of the map this save belongs to, and the chunks already populated (containers, infected, cars are made when the player first nears a chunk). */
  map: string; seeded: Record<string, 1>;
  /** Ids of crates already emptied, cars already placed per chunk, and the player's tile edits (barricades, walls) from the lazy world. */
  /** A claimed building (its north-west tile): resting behind a barricaded door there heals. */ safehouse?: { x: number; y: number };
  looted?: Record<string, 1>; carsDone: Record<string, 1>; edits?: Record<number, number[]>;
  /** Chunks the player has been close to (the regional map shows only these). */
  seen?: Record<string, 1>;
  seedT?: number; cullN: number;
}

export type GameEvent =
  | { t: 'hit'; x: number; y: number }
  | { t: 'note'; title: string; text: string; x: number; y: number }
  | { t: 'kill'; x: number; y: number }
  | { t: 'loot'; items: Partial<Record<ItemId, number>> }
  | { t: 'hurt' }
  | { t: 'swing'; w: WeaponId; dur: number }
  | { t: 'aim' }
  | { t: 'miss'; x: number; y: number }
  | { t: 'lunge'; id: number }
  | { t: 'whiff'; id: number }
  | { t: 'alert'; x: number; y: number }
  | { t: 'shot'; x0: number; y0: number; x1: number; y1: number }
  | { t: 'msg'; text: string }
  | { t: 'smash'; x: number; y: number }
  | { t: 'act'; phase: 'start' | 'done' | 'cancel'; kind: ActKind }
  | { t: 'car'; e: 'start' | 'stall' | 'stop' | 'crash' | 'door' | 'brake'; x: number; y: number; power: number }
  | { t: 'death' };

export const SAVE_VERSION = 5;
export const START = { x: 8.5, y: 9.5 };

function rollLoot(s: { rng: number }, kind?: string): Partial<Record<ItemId, number>> {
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
    if (m.id) { const a = rand(s) * Math.PI * 2, r = minDist + rand(s) * 20; x = Math.floor(s.player.x + Math.cos(a) * r) + 0.5; y = Math.floor(s.player.y + Math.sin(a) * r) + 0.5; } // region: near the player, not anywhere on the map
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

/** Zombies per 64x64 chunk by zone (urban 60 per sector down to 4 in open country). */
const DENSITY: Record<number, number> = { 0: 0.25, 1: 3.7, 2: 1.5, 3: 1, 4: 0.15, 5: 0.1, 6: 0.1, 7: 0.5, 8: 0.25 };
const cullAt = 320;

/** Populate one 64-tile chunk the first time the player comes near: loot in its buildings (stable ids, so a looted crate stays looted), infected, one parked car. */
const SEARCHABLE = new Set<string>(['wardrobe', 'dresser', 'nightstand', 'fridge', 'counter0', 'counter1', 'counter2', 'sink_counter', 'locker', 'metal_shelf', 'goods_shelf', 'filing', 'tool_chest', 'workbench', 'bookshelf', 'desk', 'vanity']);
export function seedChunk(s: GameState, m: GameMap, cx: number, cy: number) {
  const world = m.src as unknown as RegionWorld | undefined;
  if (!world || cx < 0 || cy < 0 || cx >= CPR || cy >= CPR) return;
  const key = cy * CPR + cx;
  if (s.seeded[key]) return;
  s.seeded[key] = 1;
  const chunk = world.get(cx, cy), local = { rng: Math.imul(key + 1, 2654435761) ^ 0x5bd1e995 }; // loot is a function of the place, not of when you arrive
  for (const b of chunk.own) {
    const n0 = b.kind === 'house' || b.kind === 'cabin' || b.kind === 'farm' ? randInt(local, 3, 5) : Math.max(4, Math.min(24, Math.round((b.w * b.h) / 60)));
    const fate = fateOf(b), gone = fate === 'ransacked' ? 0.6 : fate === 'fled' ? 0.25 : 0, kind = fate === 'holdout' ? 'holdout' : b.kind; // picked over, packed up, or stockpiled
    const used = new Set<number>();
    let fk = 0;   // furniture is searchable: fridges, dressers, lockers ... hold loot at their own tile
    for (const f of furnishing(b)) {
      if (f.rug || !SEARCHABLE.has(FN[f.type]) || fk >= 4 || rand(local) > 0.55) continue;
      const id = 2e9 + (b.id ?? 0) * 64 + fk++; if (s.containers.some((c) => c.id === id) || (gone && rand(local) < gone)) continue; // the id is spent either way, so saved looted flags stay on the same furniture
      const items = rollLoot(local, kind); s.containers.push({ id, x: f.x + 0.5, y: f.y + 0.5, looted: !!s.looted?.[id], items: s.looted?.[id] ? {} : items, f: f.type });
    }
    const n = Math.round(Math.max(1, n0 - fk) * (1 - gone));
    for (let k = 0; k < n * 3 && used.size < n; k++) {
      const x = b.x + randInt(local, 1, b.w - 2), y = b.y + randInt(local, 1, b.h - 2), slot = used.size;
      if (tileAt(m, x, y) !== Tile.Floor || used.has(y * 4096 + x)) continue;
      used.add(y * 4096 + x);
      const id = 1e9 + (b.id ?? 0) * 32 + slot, items = rollLoot(local, kind);
      if (s.containers.some((c) => c.id === id)) continue;
      s.containers.push({ id, x: x + 0.5, y: y + 0.5, looted: !!s.looted?.[id], items: s.looted?.[id] ? {} : items });
    }
    const risky = b.kind === 'hospital' || b.kind === 'police' || b.kind === 'mall' || b.kind === 'stadium' || b.kind === 'terminal';
    for (let k = risky ? randInt(s, 3, 6) : fate === 'overrun' ? randInt(s, 2, 4) : rand(s) < 0.14 ? 1 : 0; k > 0; k--) { const x = b.x + randInt(s, 1, b.w - 2) + 0.5, y = b.y + randInt(s, 1, b.h - 2) + 0.5; if (!isBlocked(m, x, y)) spawnZombie(s, x, y); }
  }
  const dens = DENSITY[world.zoneAt(cx * CH + 32, cy * CH + 32)] ?? 0.25;
  for (let k = Math.floor(dens) + (rand(s) < dens % 1 ? 1 : 0); k > 0; k--) for (let t = 0; t < 12; t++) { // outdoor wanderers
    const x = cx * CH + randInt(s, 0, CH - 1) + 0.5, y = cy * CH + randInt(s, 0, CH - 1) + 0.5;
    if (!isBlocked(m, x, y) && Math.hypot(x - s.player.x, y - s.player.y) > 30) { spawnZombie(s, x, y); break; }
  }
  if (!s.carsDone[key]) {
    s.carsDone[key] = 1;
    if (rand(s) < 0.5) for (let t = 0; t < 30; t++) { // a drivable car on a road
      const x = cx * CH + randInt(s, 0, CH - 1), y = cy * CH + randInt(s, 0, CH - 1);
      if (tileAt(m, x, y) === Tile.Road && Math.hypot(x - s.player.x, y - s.player.y) > 8) {
        const c = settleCar(s, m, { id: s.nextId, x: x + 0.5, y: y + 0.5, fx: 1, fy: 0, fuel: randInt(s, 20, TUNING.carStartFuel), speed: 0, noiseT: 0, ehp: randInt(s, 45, 100), hp: randInt(s, 50, 100) });
        if (c) { s.nextId++; s.cars.push(c); break; } // parked along the road, clear of walls and other cars
      }
    }
  }
}
/** Seed every chunk within `radius` of the player (region maps only). */
export function seedAround(s: GameState, m: GameMap, radius = TUNING.seedRadius) {
  if (!m.src) return;
  const pcx = Math.floor(s.player.x / CH), pcy = Math.floor(s.player.y / CH);
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) seedChunk(s, m, pcx + dx, pcy + dy);
}
/** Far from the player the world folds back into its description: idle infected and untouched crates are dropped and their chunk can be seeded afresh. Looted crates stay looted (s.looted) and taken cars stay taken. */
export function cullFar(s: GameState) {
  const p = s.player, far = (o: { x: number; y: number }) => Math.abs(o.x - p.x) > cullAt || Math.abs(o.y - p.y) > cullAt;
  const unseed = (o: { x: number; y: number }) => { delete s.seeded[Math.floor(o.y / CH) * CPR + Math.floor(o.x / CH)]; };
  s.zombies = s.zombies.filter((z) => { if (!far(z) || z.mode === 'chase') return true; unseed(z); return false; });
  s.containers = s.containers.filter((c) => { if (!far(c) || c.touched) return true; unseed(c); return false; });
}

/** Name, profession (starting skills and kit) and traits. */
export function applyCharacter(s: GameState, ch: Character) {
  const prof = PROFESSIONS.find((p) => p.id === ch.profession) ?? PROFESSIONS[0], p = s.player;
  if (ch.app) { p.app = sanitizeAppearance(ch.app); if (!ch.name.trim()) ch = { ...ch, name: fullName(p.app) }; }
  const traits = validTraits(ch.traits) ? ch.traits : [];
  p.name = ch.name.trim().slice(0, 20) || 'Survivor'; p.profession = prof.id; p.traits = [...traits]; if (ch.look !== undefined) p.look = ch.look;
  p.skills = newSkills(prof.skills);
  if (traits.includes('fit')) p.skills.fitness.lvl += 1;
  if (traits.includes('strong')) p.skills.strength.lvl += 1;
  s.inv = { canned: 1, water: 1, bat: 1 };
  for (const [id, n] of Object.entries(prof.items) as [ItemId, number][]) s.inv[id] = (s.inv[id] ?? 0) + n;
}

export function createState(m: GameMap, seed: number, ch?: Character): GameState {
  const s: GameState = {
    version: SAVE_VERSION, rng: seed, time: 0.1 * TUNING.dayLength, kills: 0, dead: false, nextId: 1, spawnT: 0,
    player: { x: START.x, y: START.y, hp: TUNING.playerMaxHp, hunger: 100, thirst: 100, fx: 0, fy: 1, atkCd: 0, hurtT: 0, look: 0, driving: 0, wounds: [], infection: 0, skills: newSkills(), traits: [] },
    inv: { canned: 1, water: 1, bat: 1 }, weapon: 'bat', containers: [], zombies: [], noises: [], barricades: [], generators: [], cars: [], fires: [], crates: [], plots: [], cond: {},
    map: m.id ?? 'town', seeded: {}, looted: {}, carsDone: {}, cullN: 0,
  };
  if (ch) applyCharacter(s, ch);
  if (m.src && m.start) { // region: start on a road, populate the neighbourhood, leave a car nearby
    s.player.x = m.start.x; s.player.y = m.start.y;
    if (ch?.look === undefined) s.player.look = Math.floor(rand(s) * 8);
    resetDoors(m);
    const spots = [[6, 0.5], [0.5, 6], [-6, 0.5], [0.5, -6], [9, 0.5], [0.5, 9], [-9, 0.5], [0.5, -9]].map(([dx, dy]) => [m.start!.x + dx, m.start!.y + dy]);
    for (const [x, y] of [...spots.filter(([x, y]) => tileAt(m, x, y) === Tile.Road), ...spots]) { // a car nearby, parked where it fits, on the road if one is close
      const c = settleCar(s, m, { id: s.nextId, x, y, fx: 1, fy: 0, fuel: TUNING.carStartFuel, speed: 0, noiseT: 0 });
      if (c) { s.nextId++; s.cars.push(c); break; }
    }
    seedAround(s, m);
    s.zombies = s.zombies.filter((z) => Math.hypot(z.x - m.start!.x, z.y - m.start!.y) > 40); // a calm first minute
    return s;
  }
  if (ch?.look === undefined) s.player.look = Math.floor(rand(s) * 8); // which survivor model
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

export const inAnyBuilding = (m: GameMap, x: number, y: number) => !!buildingAtTile(m, x, y);

/** Per-tick car fields that are not saved: a load starts with the wheel centred and no timers running. */
const carTransient = (c: Car) => { const { steer: _s, revT: _r, hitT: _h, braking: _b, engT: _e, ...keep } = c; return keep; };
export const serialize = (s: GameState): string => JSON.stringify({ ...s, noises: [], player: { ...s.player, act: undefined, atk: undefined }, cars: s.cars.map(carTransient) });

/** Save migrations: MIGRATIONS[v] upgrades a version-v save object to v+1. Add one whenever SAVE_VERSION is bumped, so old saves keep loading. */
export const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => void> = {
  1: (r) => { r.barricades ??= []; r.generators ??= []; r.cars ??= []; },
  3: (r) => { r.npcs ??= []; r.npcSectors ??= {}; },
  2: (r) => { r.fires ??= []; r.crates ??= []; r.plots ??= []; r.cond ??= {}; },
  4: (r) => { for (const c of (r.cars ?? []) as Car[]) { c.ehp ??= c.hp ?? 100; c.eng ??= 'off'; c.speed = Math.max(0, c.speed); } }, // v5: engine condition and state, signed speed
};

export type LoadResult = { state: GameState | null; backup?: string };
/** Load a save. Anything unreadable is returned as `backup` (the raw text) so the caller can keep a copy instead of silently losing it. */
export function loadSave(json: string | null): LoadResult {
  if (!json) return { state: null };
  try {
    const raw = JSON.parse(json) as Record<string, unknown> & { version?: number };
    if (typeof raw.version !== 'number' || raw.version > SAVE_VERSION || raw.version < 1) return { state: null, backup: json };
    for (let v = raw.version; v < SAVE_VERSION; v++) MIGRATIONS[v]?.(raw);
    raw.version = SAVE_VERSION;
    const s = raw as unknown as GameState;
    if (!s.player || !Array.isArray(s.zombies) || !Array.isArray(s.containers)) return { state: null, backup: json };
    if (s.dead) return { state: null };
    delete s.player.atk; delete s.player.act; // an action is never resumed: its materials were never taken, so nothing is lost or doubled
    s.player.look ??= 0; s.player.driving ??= 0; s.player.wounds ??= []; s.player.infection ??= 0; s.player.skills ??= newSkills(); s.player.traits ??= [];
    s.fires ??= []; s.crates ??= []; s.plots ??= []; s.cond ??= {};
    s.seeded ??= {}; s.map ??= 'town'; s.looted ??= {}; s.carsDone ??= {}; s.cullN ??= 0;
    s.barricades ??= []; s.generators ??= []; s.cars ??= [];
    s.cars = s.cars.map((c) => { const k = carTransient(c); k.speed = 0; if (k.id === s.player.driving) k.eng = k.fuel > 0 && (k.ehp ?? 100) > 0 && (k.hp ?? 100) > 0 ? 'running' : 'off'; else if (k.eng) k.eng = 'off'; return k; }); // a load starts stopped; the driver's engine keeps running
    for (const z of s.zombies) z.wind ??= 0;
    return { state: s };
  } catch { return { state: null, backup: json }; }
}
export const deserialize = (json: string | null): GameState | null => loadSave(json).state;

/** A save can predate a map change (the map is regenerated on load): lift anything standing on a now-blocked tile to the nearest free one. */
export function repairPositions(s: GameState, m: GameMap): void {
  const fix = (o: { x: number; y: number }) => { const f = nearestFree(m, o.x, o.y); o.x = f.x; o.y = f.y; };
  fix(s.player); for (const z of s.zombies) fix(z); for (const c of s.containers) fix(c);
  for (const c of s.cars) if (!poseClear(s, m, c)) { const f = nearestFree(m, c.x, c.y); c.x = f.x; c.y = f.y; settleCar(s, m, c); }
  const car = s.cars.find((c) => c.id === s.player.driving); if (car) { s.player.x = car.x; s.player.y = car.y; }
}
