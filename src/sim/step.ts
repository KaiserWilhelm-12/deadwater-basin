import { seedNpcs, tickNpcs } from './npc';
import { ITEM_NAMES, ITEMS, ItemId, speedFor, TUNING, WEAPONS, WeaponId } from './items';
import { attackMult, moveMult, tickBody, treat } from './body';
import { FX, gainXp, hasTrait, Skill, SKILL_NAMES } from './skills';
import { GameMap, moveWithCollision } from './map';
import { losClear } from './path';
import { inSafehouse, interactBase, tickBase, useWorldItem } from './base';
import { tickHome } from './homestead';
import { coldMult, tickWeather } from './weather';
import { tickUtilities } from './utilities';
import { rand } from './rng';
import { cullFar, freeSpot, GameEvent, GameState, rollLoot, seedAround, spawnZombie, Zombie } from './state';
import { playerNoise, updateZombie } from './zombie';

export interface StepInput {
  /** World-space move vector, length 0..1. */
  mx: number; my: number;
  attack: boolean; interact: boolean;
}

const have = (s: GameState, id: ItemId) => s.inv[id] ?? 0;
const addItem = (s: GameState, id: ItemId, n: number) => { s.inv[id] = have(s, id) + n; };

/** Use an item: eat or drink, treat a wound, or place something in the world. Returns events (so the HUD can toast). */
export function useItem(s: GameState, id: ItemId, m?: GameMap): GameEvent[] {
  if (s.dead || have(s, id) <= 0) return [];
  if (id === 'repair' || id === 'kit' || id === 'wallkit' || id === 'genset' || id === 'fuel' || id === 'campfire' || id === 'crate' || id === 'seed_tomato' || id === 'seed_corn') return m ? useWorldItem(s, m, id) : [];
  const p = s.player, def = ITEMS[id], aid = p.skills.firstaid.lvl;
  const msgs: GameEvent[] = [];
  if (id === 'bandage') {
    const note = treat(s, 'bandage', aid);
    p.hp = Math.min(TUNING.playerMaxHp, p.hp + TUNING.eat.bandage * FX.healMul(aid));
    if (note) msgs.push({ t: 'msg', text: note });
    xp(s, 'firstaid', 3, msgs);
  } else if (id === 'splint' || id === 'antibiotics' || id === 'painkillers') {
    const note = treat(s, id, aid);
    if (!note) return [{ t: 'msg', text: id === 'splint' ? 'Nothing needs a splint' : id === 'antibiotics' ? 'No infection to treat' : 'No pain to dull' }];
    msgs.push({ t: 'msg', text: note }); xp(s, 'firstaid', 5, msgs);
  } else if ('eat' in def && def.eat) {
    if (id === 'soup' || id === 'stew' || id === 'grilled') p.warmth = Math.min(100, (p.warmth ?? 100) + 25); // a hot meal warms you
    const e = def.eat as { hunger?: number; thirst?: number; hp?: number };
    if (e.hunger) p.hunger = Math.min(100, p.hunger + e.hunger);
    if (e.thirst) p.thirst = Math.min(100, p.thirst + e.thirst);
    if (e.hp) p.hp = Math.min(TUNING.playerMaxHp, p.hp + e.hp);
  } else return [];
  s.inv[id] = have(s, id) - 1;
  return [{ t: 'msg', text: `Used ${ITEM_NAMES[id]}` }, ...msgs];
}

export function equip(s: GameState, w: WeaponId): void {
  if (w === 'fists' || have(s, w) > 0) s.weapon = w;
}

/** The unlooted container within reach, if any. */
export function containerNear(s: GameState): GameState['containers'][number] | null {
  let best = null as GameState['containers'][number] | null, bd = 1.4;
  for (const c of s.containers) { const d = Math.hypot(c.x - s.player.x, c.y - s.player.y); if (!c.looted && d <= bd) { best = c; bd = d; } }
  return best;
}
/** Move some of one item from a container into the pack; an emptied container counts as looted. */
export function takeFrom(s: GameState, cid: number, id: ItemId, n = Infinity): number {
  const c = s.containers.find((k) => k.id === cid);
  if (!c || c.looted) return 0;
  const got = Math.min(n, c.items[id] ?? 0);
  if (got <= 0) return 0;
  addItem(s, id, got);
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

function nearestZombie(s: GameState, range: number, needLos?: GameMap): Zombie | null {
  let best: Zombie | null = null, bd = range;
  for (const z of s.zombies) {
    const d = Math.hypot(z.x - s.player.x, z.y - s.player.y);
    if (d <= bd && (!needLos || losClear(needLos, s.player.x, s.player.y, z.x, z.y))) { best = z; bd = d; }
  }
  return best;
}

function doAttack(s: GameState, m: GameMap, ev: GameEvent[]) {
  const p = s.player;
  if (p.atkCd > 0) return;
  let w = WEAPONS[s.weapon];
  if (w.ranged && have(s, 'ammo') <= 0) { s.weapon = have(s, 'bat') ? 'bat' : 'fists'; w = WEAPONS[s.weapon]; ev.push({ t: 'msg', text: 'Out of ammo' }); }
  const target = nearestZombie(s, w.range, m); // walls block melee too
  if (w.ranged && !target) return; // never waste a bullet
  p.atkCd = w.cooldown * attackMult(p);
  s.noises.push({ x: p.x, y: p.y, r: w.noise, t: 0.5 });
  if (!w.ranged) ev.push({ t: 'swing' });
  if (!target) return;
  const dx = target.x - p.x, dy = target.y - p.y, dl = Math.hypot(dx, dy) || 1;
  p.fx = dx / dl; p.fy = dy / dl;
  const lvl = p.skills[w.skill].lvl;
  if (w.ranged) {
    s.inv.ammo = have(s, 'ammo') - 1; ev.push({ t: 'shot', x0: p.x, y0: p.y, x1: target.x, y1: target.y });
    const miss = rand(s) > FX.hitChance(lvl) * (painPenalty(p));
    xp(s, 'shooting', miss ? 1 : 2, ev);
    if (miss) { ev.push({ t: 'msg', text: 'Missed' }); return; }
  }
  const cond = s.cond[s.weapon] ?? 1;
  const dmg = w.dmg * (w.ranged ? 1 : FX.meleeDmg(lvl) * (0.65 + 0.35 * cond) * (hasTrait(p, 'strong') ? 1.15 : 1) * (1 + 0.03 * p.skills.strength.lvl));
  target.hp -= dmg; target.stun = 0.3;
  if (!w.ranged) {
    const k = moveWithCollision(m, target.x, target.y, p.fx * 0.4, p.fy * 0.4, 0.28); target.x = k.x; target.y = k.y;
    xp(s, 'melee', 2, ev);
    if (w.hits !== Infinity) { // weapons wear out
      s.cond[s.weapon] = cond - 1 / w.hits;
      if ((s.cond[s.weapon] ?? 1) <= 0) { s.inv[s.weapon as ItemId] = Math.max(0, have(s, s.weapon as ItemId) - 1); delete s.cond[s.weapon]; ev.push({ t: 'msg', text: `Your ${ITEM_NAMES[s.weapon as ItemId].toLowerCase()} broke` }); s.weapon = 'fists'; }
    }
  }
  // being hit makes it hunt you
  target.mode = 'chase'; target.tx = p.x; target.ty = p.y; target.timer = 6;
  ev.push({ t: 'hit', x: target.x, y: target.y });
  if (target.hp <= 0) {
    s.zombies = s.zombies.filter((z) => z !== target);
    s.kills++;
    ev.push({ t: 'kill', x: target.x, y: target.y });
  }
}
const painPenalty = (p: GameState['player']) => 1 - Math.min(0.3, p.wounds.length * 0.04);

function doInteract(s: GameState, m: GameMap, ev: GameEvent[]) {
  if (s.player.driving) { interactBase(s, m, ev); return; }
  let best = null as GameState['containers'][number] | null, bd = 1.4;
  for (const c of s.containers) {
    const d = Math.hypot(c.x - s.player.x, c.y - s.player.y);
    if (!c.looted && d <= bd) { best = c; bd = d; }
  }
  if (!best) { interactBase(s, m, ev); return; }
  best.looted = true; (s.looted ??= {})[best.id] = 1;
  for (const [id, n] of Object.entries(best.items) as [ItemId, number][]) addItem(s, id, n);
  ev.push({ t: 'loot', items: best.items });
}

/** At each dawn, some looted containers are restocked (never one close to the player). */
export function restockAtDawn(s: GameState, ev: GameEvent[]) {
  let any = false;
  for (const c of s.containers) {
    if (!c.looted || Math.hypot(c.x - s.player.x, c.y - s.player.y) < TUNING.dawnRestockMinDist || rand(s) >= TUNING.dawnRestockFrac) continue;
    c.items = rollLoot(s); c.looted = false; if (s.looted) delete s.looted[c.id]; any = true;
  }
  const live = new Set(s.containers.map((c) => c.id)); // containers in chunks the player left are not loaded: their looted flag is what reseeding reads
  for (const id of Object.keys(s.looted ?? {})) if (!live.has(+id) && rand(s) < TUNING.dawnRestockFrac) { delete s.looted![id]; }
  if (any) ev.push({ t: 'msg', text: 'New supplies were left out overnight' });
}

/** Advance the simulation by `dt` seconds. Mutates `s`; everything random comes from `s.rng`. */
export function step(s: GameState, m: GameMap, input: StepInput, dt = TUNING.dt): GameEvent[] {
  const ev: GameEvent[] = [];
  if (s.dead) return ev;
  const p = s.player;
  const day0 = dayNumber(s);
  s.time += dt;
  if (dayNumber(s) > day0) restockAtDawn(s, ev);
  p.atkCd = Math.max(0, p.atkCd - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);

  const mag = Math.min(1, Math.hypot(input.mx, input.my));
  tickNpcs(s, m, dt, ev); tickHome(s, dt, ev); tickWeather(s, m, dt, ev); tickUtilities(s, ev);
  const driving = tickBase(s, m, input.mx, input.my, dt, ev);
  const k = 1 - Math.exp(-TUNING.playerAccel * dt), tx = driving ? 0 : input.mx, ty = driving ? 0 : input.my;
  p.vx = (p.vx ?? 0) + (tx - (p.vx ?? 0)) * k; p.vy = (p.vy ?? 0) + (ty - (p.vy ?? 0)) * k;
  if (Math.hypot(p.vx, p.vy) < 0.01 && !tx && !ty) { p.vx = 0; p.vy = 0; }
  const vm = Math.hypot(p.vx, p.vy), st = p.stamina ?? 1;
  if (!driving && vm > 0) {
    const sp = (speedFor(vm > 0.8 && st <= 0.01 ? 0.75 : vm) / vm) * moveMult(p) * weightMult(s) * coldMult(s); // out of stamina: no sprinting; injuries and a heavy pack slow you
    const n = moveWithCollision(m, p.x, p.y, p.vx * sp * dt, p.vy * sp * dt);
    p.x = n.x; p.y = n.y;
  }
  const sprintSecs = TUNING.staminaSprintSecs * FX.staminaMul(p.skills.fitness.lvl) * (hasTrait(p, 'fit') ? 1.3 : 1) * (hasTrait(p, 'lungs') ? 0.6 : 1);
  if (!driving && vm > 0.8 && st > 0) xp(s, 'fitness', dt * 0.5, ev); else if (!driving && vm > 0.05 && vm < 0.45) xp(s, 'stealth', dt * 0.25, ev);
  p.stamina = !driving && vm > 0.8 && st > 0 ? Math.max(0, st - dt / sprintSecs) : Math.min(1, st + dt / (vm > 0.3 ? TUNING.staminaRegenSecs * 2 : TUNING.staminaRegenSecs));
  if (!driving && mag > 0.05) { p.fx = input.mx / mag; p.fy = input.my / mag; }
  if (input.attack && !p.driving) doAttack(s, m, ev);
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
  const night = darkness(s) > 0.5, cap = night ? TUNING.nightZombieCap : TUNING.zombieCap;
  if (s.spawnT >= (night ? TUNING.nightRespawnSecs : TUNING.respawnSecs)) {
    s.spawnT = 0;
    let near = 0; for (const z of s.zombies) if (!m.id || Math.abs(z.x - p.x) < 96 && Math.abs(z.y - p.y) < 96) near++;
    if (near < cap) { const f = freeSpot(s, m, m.id ? 45 : 22, true); if (f) spawnZombie(s, f.x, f.y); }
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
