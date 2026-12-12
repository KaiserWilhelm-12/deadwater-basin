// Camp life: campfires and cooking stations, storage crates, garden plots (seasons), foraging and fishing. All sim-side and DOM-free.
import { ITEM_NAMES, ItemId, TUNING } from './items';
import { GameMap, isBlocked, Tile, tileAt } from './map';
import { rand } from './rng';
import { FX, gainXp, hasTrait, Skill, SKILL_NAMES } from './skills';
import type { GameEvent, GameState } from './state';
import { runPlan, type Plan } from './action';

const msg = (text: string): GameEvent => ({ t: 'msg', text });
const have = (s: GameState, id: ItemId) => s.inv[id] ?? 0;
const dist = (a: { x: number; y: number }, x: number, y: number) => Math.hypot(a.x - x, a.y - y);
const nearest = <T extends { x: number; y: number }>(l: T[], x: number, y: number, r: number): T | null => { let b: T | null = null, bd = r; for (const o of l) { const d = dist(o, x, y); if (d <= bd) { b = o; bd = d; } } return b; };

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
/** Seven days per season, a 28-day year. */
export const dayOf = (s: GameState) => Math.floor(s.time / TUNING.dayLength);
export const seasonOf = (s: GameState) => Math.floor(dayOf(s) / 7) % 4;
/** Crops grow in spring, summer and autumn; winter stalls them. */
const SEASON_GROW = [1, 1.25, 0.8, 0];
/** Seconds of game time for a crop to ripen. */
export const CROPS: Record<string, { crop: ItemId; secs: number; yield: [number, number]; seed: ItemId }> = {
  seed_tomato: { crop: 'tomato', secs: 1100, yield: [2, 4], seed: 'seed_tomato' },
  seed_corn: { crop: 'corn', secs: 1500, yield: [2, 3], seed: 'seed_corn' },
};

export function xpGain(s: GameState, skill: Skill, amount: number, ev: GameEvent[]) {
  const up = gainXp(s.player.skills, skill, amount, (skill === 'farming' || skill === 'foraging') && hasTrait(s.player, 'green') ? 1.3 : 1);
  if (up !== null) ev.push(msg(`${SKILL_NAMES[skill]} is now level ${up}`));
}

export const nearFire = (s: GameState, r = 2.4) => !!s.fires.find((f) => f.lit && dist(f, s.player.x, s.player.y) <= r);

/** Place a campfire, crate or seed bed in front of the player: checked now, set down when the work is done. */
export function planHome(s: GameState, m: GameMap, id: 'campfire' | 'crate' | 'barrel' | 'seed_tomato' | 'seed_corn'): Plan {
  const p = s.player;
  if (s.dead || have(s, id) <= 0 || p.driving) return { err: '' };
  const x = p.x + p.fx * 1.1, y = p.y + p.fy * 1.1;
  if (isBlocked(m, x, y)) return { err: 'No room there' };
  const crowd = [...s.fires, ...s.crates, ...s.plots].some((o) => dist(o, x, y) < 0.9);
  if (crowd) return { err: 'Too close to something else' };
  const take = () => { s.inv[id] = have(s, id) - 1; };
  if (id === 'campfire') {
    if (tileAt(m, x, y) === Tile.Floor) return { err: 'Not indoors: the smoke' };
    return { kind: 'place', label: 'Setting a campfire', secs: 2, apply: () => { take(); s.fires.push({ id: s.nextId++, x, y, fuel: 0, lit: false }); return [msg('Campfire set. Add firewood, then light it (action button)')]; } };
  }
  if (id === 'barrel') {
    if (tileAt(m, x, y) === Tile.Floor) return { err: 'It needs open sky to catch rain' };
    return { kind: 'place', label: 'Setting up a rain barrel', secs: 3, apply: () => { take(); s.crates.push({ id: s.nextId++, x, y, items: {}, kind: 'barrel', fill: 0 }); return [msg('Rain barrel set. It fills with water when it rains')]; } };
  }
  if (id === 'crate') return { kind: 'place', label: 'Setting down a crate', secs: 2, apply: () => { take(); s.crates.push({ id: s.nextId++, x, y, items: {} }); return [msg('Crate placed. Open the pack (I) next to it to store things')]; } };
  if (tileAt(m, x, y) !== Tile.Grass) return { err: 'Seeds need open ground' };
  return { kind: 'plant', label: 'Planting', secs: 2.5, apply: () => {
    take(); s.plots.push({ id: s.nextId++, x, y, crop: CROPS[id].crop, grown: 0, watered: 0 });
    const ev: GameEvent[] = [msg(`Planted ${ITEM_NAMES[CROPS[id].crop].toLowerCase()}. Water it with a bottle to speed it up`)];
    xpGain(s, 'farming', 2, ev);
    return ev;
  } };
}
export const placeHome = (s: GameState, m: GameMap, id: 'campfire' | 'crate' | 'barrel' | 'seed_tomato' | 'seed_corn'): GameEvent[] => runPlan(planHome(s, m, id));

/** The thing the action button would do next to a camp fixture, if any. */
export function homeAction(s: GameState): string | null {
  const p = s.player;
  const f = nearest(s.fires, p.x, p.y, 1.6);
  if (f) return f.lit ? (have(s, 'wood') ? 'ADD WOOD' : 'FIRE') : have(s, 'wood') || f.fuel > 0 ? 'LIGHT' : 'NEED WOOD';
  const pl = nearest(s.plots, p.x, p.y, 1.6);
  if (pl) return pl.grown >= CROPS[cropSeed(pl.crop)].secs ? 'HARVEST' : have(s, 'water') && pl.watered <= 0 ? 'WATER' : 'GROWING';
  const c = nearest(s.crates, p.x, p.y, 1.6);
  return c ? (c.kind === 'barrel' ? 'BARREL' : 'CRATE') : null;
}
const cropSeed = (crop: ItemId | null) => (crop === 'corn' ? 'seed_corn' : 'seed_tomato');

export function homeInteract(s: GameState, ev: GameEvent[]): boolean {
  const p = s.player;
  const f = nearest(s.fires, p.x, p.y, 1.6);
  if (f) {
    if (have(s, 'wood') > 0 && (!f.lit || f.fuel < TUNING.fireMaxSecs * 0.7)) { s.inv.wood = have(s, 'wood') - 1; f.fuel += TUNING.fireWoodSecs; }
    else if (!f.lit && f.fuel <= 0) { ev.push(msg('No firewood')); return true; }
    if (!f.lit && f.fuel > 0) { if (have(s, 'matches') > 0 && rand(s) < 0.15) s.inv.matches = have(s, 'matches') - 1; f.lit = true; ev.push(msg('The fire catches (smoke carries)')); }
    else ev.push(msg(f.lit ? 'Fire fed' : 'Nothing to burn'));
    return true;
  }
  const pl = nearest(s.plots, p.x, p.y, 1.6);
  if (pl) {
    const def = CROPS[cropSeed(pl.crop)];
    if (pl.grown >= def.secs) {
      const n = Math.max(1, Math.round((def.yield[0] + rand(s) * (def.yield[1] - def.yield[0] + 1)) * FX.yieldMul(p.skills.farming.lvl) * (hasTrait(p, 'green') ? 1.25 : 1)));
      s.inv[def.crop] = have(s, def.crop) + n;
      if (rand(s) < 0.5 + 0.05 * p.skills.farming.lvl) s.inv[def.seed] = have(s, def.seed) + 1;
      s.plots = s.plots.filter((x) => x !== pl);
      ev.push(msg(`Harvested ${n} ${ITEM_NAMES[def.crop].toLowerCase()}`)); xpGain(s, 'farming', 10, ev);
    } else if (have(s, 'water') > 0 && pl.watered <= 0) { s.inv.water = have(s, 'water') - 1; pl.watered = 600; ev.push(msg('Watered')); xpGain(s, 'farming', 1, ev); }
    else ev.push(msg(seasonOf(s) === 3 ? 'Too cold: nothing grows in winter' : 'Still growing'));
    return true;
  }
  const c = nearest(s.crates, p.x, p.y, 1.6);
  if (c?.kind === 'barrel') { // a bottle straight from the barrel
    if ((c.items.water ?? 0) > 0) { c.items.water = (c.items.water ?? 0) - 1; if (!c.items.water) delete c.items.water; s.inv.water = have(s, 'water') + 1; ev.push(msg('Filled a bottle from the rain barrel')); }
    else ev.push(msg('Empty. It fills when it rains'));
    return true;
  }
  if (c) { ev.push(msg('Open the pack (I) to store or take items')); return true; }
  return false;
}

export function tickHome(s: GameState, dt: number, ev: GameEvent[]) {
  const p = s.player;
  if (p.actCd) p.actCd = Math.max(0, p.actCd - dt);
  for (const f of s.fires) if (f.lit) {
    f.fuel -= dt;
    if (f.fuel <= 0) { f.fuel = 0; f.lit = false; if (dist(f, p.x, p.y) < 12) ev.push(msg('A campfire burned out')); }
  }
  const g = SEASON_GROW[seasonOf(s)];
  for (const pl of s.plots) {
    pl.grown += dt * g * (pl.watered > 0 ? 1.6 : 0.7) * (1 + 0.04 * p.skills.farming.lvl);
    if (pl.watered > 0) pl.watered = Math.max(0, pl.watered - dt);
  }
}

/** Storage within reach: a crate, or the boot of a parked car. Both share one id space. */
export function crateNear(s: GameState): { id: number; items: Partial<Record<ItemId, number>>; kind: 'crate' | 'barrel' | 'trunk' } | null {
  const p = s.player;
  const c = nearest(s.crates, p.x, p.y, 1.8);
  if (c) return { id: c.id, items: c.items, kind: c.kind ?? 'crate' };
  if (!p.driving) { const car = nearest(s.cars, p.x, p.y, 2.4); if (car) return { id: car.id, items: (car.trunk ??= {}), kind: 'trunk' }; }
  return null;
}
export function crateMove(s: GameState, id0: number, id: ItemId, toCrate: boolean): void {
  const store = (s.crates.find((k) => k.id === id0)?.items) ?? s.cars.find((k) => k.id === id0)?.trunk; if (!store) return;
  const from = toCrate ? s.inv : store, to = toCrate ? store : s.inv;
  if ((from[id] ?? 0) <= 0) return;
  from[id] = (from[id] ?? 0) - 1; if (from[id] === 0) delete from[id];
  to[id] = (to[id] ?? 0) + 1;
}

const FORAGE: Record<number, [ItemId, number][]> = { 2: [['wood', 0.4], ['berries', 0.25], ['rag', 0.08]], 0: [['berries', 0.22], ['wood', 0.12], ['rag', 0.08]], 1: [['berries', 0.12], ['rag', 0.1], ['scrap', 0.06]] };
export function canForage(s: GameState, m: GameMap): boolean {
  const p = s.player, t = tileAt(m, p.x, p.y);
  return t === Tile.Grass && !!m.src; // region maps only: open ground
}
/** Search the ground for something useful: a few seconds crouched in the undergrowth. */
export function planForage(s: GameState, m: GameMap): Plan {
  const p = s.player;
  if (!canForage(s, m)) return { err: '' };
  if ((p.actCd ?? 0) > 0) return { err: 'You have just picked this spot over' };
  return { kind: 'forage', label: 'Foraging', secs: 3.5, apply: () => {
    p.actCd = 8; s.noises.push({ x: p.x, y: p.y, r: 3, t: 0.4 });
    const lvl = p.skills.foraging.lvl, table = FORAGE[m.src!.biomeAt(Math.floor(p.x), Math.floor(p.y))] ?? FORAGE[0];
    const found: string[] = [], ev: GameEvent[] = [];
    for (const [id, ch] of table) if (rand(s) < ch * FX.forageMul(lvl) * (hasTrait(p, 'green') ? 1.3 : 1)) { s.inv[id] = have(s, id) + 1; found.push(ITEM_NAMES[id]); }
    ev.push(msg(found.length ? `Foraged: ${found.join(', ')}` : 'You find nothing useful')); xpGain(s, 'foraging', found.length ? 4 : 1, ev);
    return ev;
  } };
}
export function waterNear(m: GameMap, x: number, y: number): boolean {
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (tileAt(m, x + dx, y + dy) === Tile.Water) return true;
  return false;
}
/** Cast and wait: the wait is the action, so moving away gives up the catch. */
export function planFish(s: GameState, m: GameMap): Plan {
  const p = s.player;
  if (have(s, 'rod') <= 0 || !waterNear(m, p.x, p.y)) return { err: '' };
  const lvl = p.skills.fishing.lvl;
  return { kind: 'fish', label: 'Fishing', secs: 10 * FX.workTime(lvl), apply: () => {
    const hit = rand(s) < 0.3 + 0.06 * lvl, ev: GameEvent[] = [];
    if (hit) { s.inv.fish = have(s, 'fish') + 1; ev.push(msg('Caught a fish')); } else ev.push(msg('Nothing bites'));
    xpGain(s, 'fishing', hit ? 6 : 1, ev);
    return ev;
  } };
}
export function wildAction(s: GameState, m: GameMap): string | null {
  if (have(s, 'rod') > 0 && waterNear(m, s.player.x, s.player.y)) return 'FISH';
  return canForage(s, m) ? 'FORAGE' : null;
}
