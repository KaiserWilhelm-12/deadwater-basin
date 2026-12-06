import { ITEM_NAMES, ItemId, speedFor, TUNING, WEAPONS, WeaponId } from './items';
import { GameMap, moveWithCollision } from './map';
import { losClear } from './path';
import { interactBase, tickBase, useWorldItem } from './base';
import { cullFar, freeSpot, GameEvent, GameState, seedAround, spawnZombie, Zombie } from './state';
import { playerNoise, updateZombie } from './zombie';

export interface StepInput {
  /** World-space move vector, length 0..1. */
  mx: number; my: number;
  attack: boolean; interact: boolean;
}

const have = (s: GameState, id: ItemId) => s.inv[id] ?? 0;
const addItem = (s: GameState, id: ItemId, n: number) => { s.inv[id] = have(s, id) + n; };

/** Use a consumable. Returns events (so the HUD can toast). */
export function useItem(s: GameState, id: ItemId, m?: GameMap): GameEvent[] {
  if (s.dead || have(s, id) <= 0) return [];
  if (id === 'kit' || id === 'genset' || id === 'fuel') return m ? useWorldItem(s, m, id) : [];
  const p = s.player;
  if (id === 'canned') p.hunger = Math.min(100, p.hunger + TUNING.eat.canned);
  else if (id === 'water') p.thirst = Math.min(100, p.thirst + TUNING.eat.water);
  else if (id === 'bandage') p.hp = Math.min(TUNING.playerMaxHp, p.hp + TUNING.eat.bandage);
  else return [];
  s.inv[id] = have(s, id) - 1;
  return [{ t: 'msg', text: `Used ${ITEM_NAMES[id]}` }];
}

export function equip(s: GameState, w: WeaponId): void {
  if (w === 'fists' || have(s, w) > 0) s.weapon = w;
}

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
  p.atkCd = w.cooldown;
  s.noises.push({ x: p.x, y: p.y, r: w.noise, t: 0.5 });
  if (!w.ranged) ev.push({ t: 'swing' });
  if (!target) return;
  const dx = target.x - p.x, dy = target.y - p.y, dl = Math.hypot(dx, dy) || 1;
  p.fx = dx / dl; p.fy = dy / dl;
  if (w.ranged) { s.inv.ammo = have(s, 'ammo') - 1; ev.push({ t: 'shot', x0: p.x, y0: p.y, x1: target.x, y1: target.y }); }
  target.hp -= w.dmg; target.stun = 0.3;
  if (!w.ranged) { const k = moveWithCollision(m, target.x, target.y, p.fx * 0.4, p.fy * 0.4, 0.28); target.x = k.x; target.y = k.y; }
  // being hit makes it hunt you
  target.mode = 'chase'; target.tx = p.x; target.ty = p.y; target.timer = 6;
  ev.push({ t: 'hit', x: target.x, y: target.y });
  if (target.hp <= 0) {
    s.zombies = s.zombies.filter((z) => z !== target);
    s.kills++;
    ev.push({ t: 'kill', x: target.x, y: target.y });
  }
}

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

/** Advance the simulation by `dt` seconds. Mutates `s`; everything random comes from `s.rng`. */
export function step(s: GameState, m: GameMap, input: StepInput, dt = TUNING.dt): GameEvent[] {
  const ev: GameEvent[] = [];
  if (s.dead) return ev;
  const p = s.player;
  s.time += dt;
  p.atkCd = Math.max(0, p.atkCd - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);

  const mag = Math.min(1, Math.hypot(input.mx, input.my));
  const driving = tickBase(s, m, input.mx, input.my, dt, ev);
  const k = 1 - Math.exp(-TUNING.playerAccel * dt), tx = driving ? 0 : input.mx, ty = driving ? 0 : input.my;
  p.vx = (p.vx ?? 0) + (tx - (p.vx ?? 0)) * k; p.vy = (p.vy ?? 0) + (ty - (p.vy ?? 0)) * k;
  if (Math.hypot(p.vx, p.vy) < 0.01 && !tx && !ty) { p.vx = 0; p.vy = 0; }
  const vm = Math.hypot(p.vx, p.vy), st = p.stamina ?? 1;
  if (!driving && vm > 0) {
    const sp = speedFor(vm > 0.8 && st <= 0.01 ? 0.75 : vm) / vm; // out of stamina: no sprinting
    const n = moveWithCollision(m, p.x, p.y, p.vx * sp * dt, p.vy * sp * dt);
    p.x = n.x; p.y = n.y;
  }
  p.stamina = !driving && vm > 0.8 && st > 0 ? Math.max(0, st - dt / TUNING.staminaSprintSecs) : Math.min(1, st + dt / (vm > 0.3 ? TUNING.staminaRegenSecs * 2 : TUNING.staminaRegenSecs));
  if (!driving && mag > 0.05) { p.fx = input.mx / mag; p.fy = input.my / mag; }
  if (input.attack && !p.driving) doAttack(s, m, ev);
  if (input.interact) doInteract(s, m, ev);

  p.hunger = Math.max(0, p.hunger - (dt * 100) / TUNING.hungerSecs);
  p.thirst = Math.max(0, p.thirst - (dt * 100) / TUNING.thirstSecs);
  if (p.hunger <= 0 || p.thirst <= 0) p.hp -= TUNING.starveDps * dt;

  if (m.id) {
    s.seedT = (s.seedT ?? 0) - dt;
    if (s.seedT <= 0) {
      s.seedT = 0.5; seedAround(s, m);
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
