import { seedNpcs, tickNpcs } from './npc';
import { ITEMS, ItemId, speedFor, TUNING, WeaponId } from './items';
import { moveMult, tickBody, treat } from './body';
import { FX, gainXp, hasTrait, Skill, SKILL_NAMES } from './skills';
import { GameMap, moveWithCollision } from './map';
import { losClear } from './path';
import { inSafehouse, interactBase, tickBase, toggleEngine } from './base';
import { inCar, NO_DRIVE, type DriveInput } from './vehicle';
import { cancelAct, MOBILE, planUse, runPlan, startAct, tickAct } from './action';
import { tapAction } from './utilities';
import { wildAction } from './homestead';
import { tickHome } from './homestead';
import { coldMult, tickWeather } from './weather';
import { tickUtilities } from './utilities';
import { atkMoveMult, startAttack, tickAttack } from './combat';
import { cullFar, freeSpot, GameEvent, GameState, seedAround, spawnZombie } from './state';
import { playerNoise, updateZombie } from './zombie';
import { noteFor, noteNear } from './story';
import { tickSpoil } from './spoil';

export interface StepInput {
  /** World-space move vector, length 0..1. */
  mx: number; my: number;
  attack: boolean; interact: boolean;
  /** A command from the HUD (use an item, craft, cancel the running action, the engine button), applied inside the tick like any other input. */
  cmd?: Command | null;
  /** Pedals and wheel while driving (the move vector is ignored then). */
  drive?: DriveInput;
}
export type Command = { t: 'use'; id: ItemId } | { t: 'craft'; id: string; n?: number } | { t: 'cancel' } | { t: 'engine' } | { t: 'reload' };

const have = (s: GameState, id: ItemId) => s.inv[id] ?? 0;
const addItem = (s: GameState, id: ItemId, n: number) => { s.inv[id] = have(s, id) + n; };

/** Use an item now: eat or drink, treat a wound, or place something in the world. The instant form of the timed action the HUD
 * starts (startAct): same checks, same effect. Returns events (so the HUD can toast). */
export function useItem(s: GameState, id: ItemId, m?: GameMap): GameEvent[] { return runPlan(planUse(s, m, id)); }

export function equip(s: GameState, w: WeaponId): void {
  if (w === 'fists' || have(s, w) > 0) s.weapon = w;
}

/** The unlooted container within reach, if any; never one on the far side of a wall (a cupboard round a corner). */
export function containerNear(s: GameState, m?: GameMap): GameState['containers'][number] | null {
  let best = null as GameState['containers'][number] | null, bd = 1.4;
  for (const c of s.containers) { const d = Math.hypot(c.x - s.player.x, c.y - s.player.y); if (!c.looted && d <= bd && (!m || losClear(m, s.player.x, s.player.y, c.x, c.y))) { best = c; bd = d; } }
  return best;
}
/** Move some of one item from a container into the pack; an emptied container counts as looted. */
export function takeFrom(s: GameState, cid: number, id: ItemId, n = Infinity): number {
  const c = s.containers.find((k) => k.id === cid);
  if (!c || c.looted) return 0;
  const got = Math.min(n, c.items[id] ?? 0);
  if (got <= 0) return 0;
  addItem(s, id, got); c.touched = true;
  const left = (c.items[id] ?? 0) - got;
  if (left > 0) c.items[id] = left; else delete c.items[id];
  if (Object.keys(c.items).length === 0) { c.looted = true; (s.looted ??= {})[c.id] = 1; }
  return got;
}
/** Drop items from the pack back into the nearest container-less ground: modelled as discarding. */
export function dropItem(s: GameState, id: ItemId, n = 1): void {
  const k = Math.min(n, have(s, id)); if (k <= 0) return;
  s.inv[id] = have(s, id) - k;
  if (s.weapon === id && have(s, id) <= 0) s.weapon = 'fists';
}

/** Add skill experience and announce a level-up. */
export function xp(s: GameState, skill: Skill, amount: number, ev: GameEvent[]) {
  const mult = skill === 'farming' || skill === 'foraging' ? (hasTrait(s.player, 'green') ? 1.3 : 1) : 1;
  const up = gainXp(s.player.skills, skill, amount, mult);
  if (up !== null) ev.push({ t: 'msg', text: `${SKILL_NAMES[skill]} is now level ${up}` });
}

/** Kilograms carried, and the most that can be carried without slowing down. */
export function carried(s: GameState): number { let w = 0; for (const [id, n] of Object.entries(s.inv) as [ItemId, number][]) w += ITEMS[id].w * n; return w; }
export function capacity(s: GameState): number {
  const p = s.player;
  return FX.carryKg(p.skills.strength.lvl) + (hasTrait(p, 'strong') ? 6 : 0) - (hasTrait(p, 'frail') ? 4 : 0);
}
const weightMult = (s: GameState) => { const c = carried(s), cap = capacity(s); return c <= cap ? 1 : Math.max(0.5, 1 - ((c - cap) / cap) * 0.8); };


/** Turn the player toward what they reach for. */
const faceTo = (p: GameState['player'], x: number, y: number) => { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); if (d > 0.05) { p.fx = dx / d; p.fy = dy / d; } };

function doInteract(s: GameState, m: GameMap, ev: GameEvent[]) {
  if (s.player.driving) { interactBase(s, m, ev); return; }
  if (s.player.act) return; // busy: the progress bar has its own cancel
  const best = containerNear(s, m);
  if (best) { if (startAct(s, m, { t: 'search', cid: best.id }, ev)) faceTo(s.player, best.x, best.y); return; }
  const note = noteNear(m, s.player.x, s.player.y);
  if (note) { faceTo(s.player, note.prop.x, note.prop.y); ev.push({ t: 'note', ...noteFor(note.b), x: note.prop.x, y: note.prop.y }); return; }
  if (interactBase(s, m, ev)) return;
  if (tapAction(s, m)) startAct(s, m, { t: 'tap' }, ev); // the context button names these: DRINK, FISH, FORAGE
  else if (wildAction(s, m) === 'FISH') startAct(s, m, { t: 'fish' }, ev);
  else if (wildAction(s, m) === 'FORAGE') startAct(s, m, { t: 'forage' }, ev);
}

/** Advance the simulation by `dt` seconds. Mutates `s`; everything random comes from `s.rng`. */
export function step(s: GameState, m: GameMap, input: StepInput, dt = TUNING.dt): GameEvent[] {
  const ev: GameEvent[] = [];
  if (s.dead) return ev;
  const p = s.player;
  s.time += dt;
  p.atkCd = Math.max(0, p.atkCd - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);

  if (input.cmd) {
    const c = input.cmd;
    if (c.t === 'cancel') cancelAct(s, ev);
    else if (c.t === 'engine') toggleEngine(s, ev);
    else if (c.t === 'reload') startAct(s, m, { t: 'reload' }, ev);
    else startAct(s, m, c.t === 'use' ? { t: 'use', id: c.id } : { t: 'craft', id: c.id, n: Math.max(1, Math.min(20, c.n ?? 1)) }, ev);
  }
  const mag0 = Math.min(1, Math.hypot(input.mx, input.my));
  tickAct(s, m, dt, mag0, input.attack, ev);
  const slow = p.act && MOBILE.has(p.act.kind) ? 0.7 : 1; // eating on the move: a walk, no sprint
  if (slow < 1 && mag0 > slow) { input = { ...input, mx: (input.mx / mag0) * slow, my: (input.my / mag0) * slow }; }
  const mag = Math.min(1, Math.hypot(input.mx, input.my));
  tickNpcs(s, m, dt, ev); tickHome(s, dt, ev); tickWeather(s, m, dt, ev); tickUtilities(s, ev); tickSpoil(s, dt);
  const driving = tickBase(s, m, input.drive ?? NO_DRIVE, dt, ev);
  const k = 1 - Math.exp(-TUNING.playerAccel * dt), tx = driving ? 0 : input.mx, ty = driving ? 0 : input.my;
  p.vx = (p.vx ?? 0) + (tx - (p.vx ?? 0)) * k; p.vy = (p.vy ?? 0) + (ty - (p.vy ?? 0)) * k;
  if (Math.hypot(p.vx, p.vy) < 0.01 && !tx && !ty) { p.vx = 0; p.vy = 0; }
  const vm = Math.hypot(p.vx, p.vy), st = p.stamina ?? 1;
  if (!driving && vm > 0) {
    const sp = (speedFor(vm > 0.8 && st <= 0.01 ? 0.75 : vm) / vm) * moveMult(p) * weightMult(s) * coldMult(s) * atkMoveMult(p); // out of stamina: no sprinting; injuries and a heavy pack slow you
    const n = moveWithCollision(m, p.x, p.y, p.vx * sp * dt, p.vy * sp * dt);
    const car = (x: number, y: number) => s.cars.some((c) => Math.abs(c.x - x) < 4 && Math.abs(c.y - y) < 4 && inCar(c, x, y, 0.3)); // parked cars are solid; already inside one (an old save) walks free
    if (!car(n.x, n.y) || car(p.x, p.y)) { p.x = n.x; p.y = n.y; } else if (!car(n.x, p.y)) p.x = n.x; else if (!car(p.x, n.y)) p.y = n.y;
  }
  const over = 1 + 2 * Math.max(0, carried(s) / capacity(s) - 1); // an overloaded pack winds you faster and you get your breath back slower
  const sprintSecs = TUNING.staminaSprintSecs * FX.staminaMul(p.skills.fitness.lvl) * (hasTrait(p, 'fit') ? 1.3 : 1) * (hasTrait(p, 'lungs') ? 0.6 : 1) / over;
  if (!driving && vm > 0.8 && st > 0) xp(s, 'fitness', dt * 0.5, ev); else if (!driving && vm > 0.05 && vm < 0.45) xp(s, 'stealth', dt * 0.25, ev);
  p.stamina = !driving && vm > 0.8 && st > 0 ? Math.max(0, st - dt / sprintSecs) : Math.min(1, st + dt / ((vm > 0.3 ? TUNING.staminaRegenSecs * 2 : TUNING.staminaRegenSecs) * over));
  if (!driving && mag > 0.05 && !p.atk) { p.fx = input.mx / mag; p.fy = input.my / mag; } // a swing keeps the facing it started with
  if (input.attack && !p.driving) startAttack(s, m, weightMult(s), ev);
  tickAttack(s, m, dt, vm > 0.1, ev);
  if (input.interact) doInteract(s, m, ev);

  const appetite = hasTrait(p, 'hungry') ? 1.35 : 1;
  p.hunger = Math.max(0, p.hunger - (dt * 100 * appetite) / TUNING.hungerSecs);
  p.thirst = Math.max(0, p.thirst - (dt * 100 * appetite) / TUNING.thirstSecs);
  tickBody(s, dt, ev);
  if (inSafehouse(s, m) && p.hunger > 10 && p.thirst > 10 && !s.dead) p.hp = Math.min(TUNING.playerMaxHp, p.hp + TUNING.safehouseRegen * dt);
  if (p.hunger <= 0 || p.thirst <= 0) p.hp -= TUNING.starveDps * dt;

  if (m.id) {
    s.seedT = (s.seedT ?? 0) - dt;
    if (s.seedT <= 0) {
      s.seedT = 0.5; seedAround(s, m); seedNpcs(s, m);
      if (++s.cullN >= 10) { s.cullN = 0; cullFar(s); }
      const cpr = m.size >> 5, pcx = Math.floor(p.x / 32), pcy = Math.floor(p.y / 32), seen = (s.seen ??= {}); // map fog: 32-tile cells within ~100 m
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (pcx + dx >= 0 && pcy + dy >= 0 && pcx + dx < cpr && pcy + dy < cpr) seen[(pcy + dy) * cpr + pcx + dx] = 1;
    }
  }
  const act2 = TUNING.activeRadius * TUNING.activeRadius;
  for (const z of s.zombies) { // far infected are dormant: no AI, no cost, no teleporting either
    const dx = z.x - p.x, dy = z.y - p.y;
    if (!m.id || dx * dx + dy * dy < act2) updateZombie(s, m, z, dt, mag, ev);
  }
  s.noises = s.noises.map((n) => ({ ...n, t: n.t - dt })).filter((n) => n.t > 0);

  s.spawnT += dt;
  if (s.spawnT >= TUNING.respawnSecs) {
    s.spawnT = 0;
    let near = 0; for (const z of s.zombies) if (!m.id || Math.abs(z.x - p.x) < 96 && Math.abs(z.y - p.y) < 96) near++;
    if (near < TUNING.zombieCap) { const f = freeSpot(s, m, m.id ? 45 : 22, true); if (f) spawnZombie(s, f.x, f.y); }
  }

  if (p.hp <= 0) { p.hp = 0; s.dead = true; ev.push({ t: 'death' }); }
  return ev;
}

export { playerNoise };
export const dayNumber = (s: GameState) => Math.floor(s.time / TUNING.dayLength) + 1;
/** 0 = full daylight, 1 = deepest night. */
export const darkness = (s: GameState) => {
  const p = (s.time % TUNING.dayLength) / TUNING.dayLength;
  if (p < 0.6) return 0;
  if (p < 0.7) return (p - 0.6) / 0.1;
  if (p < 0.95) return 1;
  return (1 - p) / 0.05;
};
