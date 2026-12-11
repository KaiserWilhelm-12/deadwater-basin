// The player's attack, in phases from the weapon's data: wind (anticipation) -> active -> recover. The hit is decided once,
// as the active phase begins, from where the target is then (range, arc in front, line of sight): an infected that steps
// out of reach during the windup is missed. The animation reads the phase; it never applies damage itself.
import { ITEM_NAMES, ItemId, WEAPONS, WeaponDef, WeaponId } from './items';
import { attackMult } from './body';
import { FX, hasTrait } from './skills';
import { GameMap, moveWithCollision } from './map';
import { losClear } from './path';
import { rand } from './rng';
import { startAct, type Plan } from './action';
import { xpGain } from './homestead';
import type { GameEvent, GameState, Player, Zombie } from './state';

/** How fast (rad/s) the player turns to follow the target during a windup. */
const TRACK_RATE = 7;
/** The swing or shot under way. Phase lengths are already scaled for injuries, fatigue and load. */
export interface Attack { w: WeaponId; t: number; wind: number; active: number; recover: number; hit: boolean; target: number }
export type AtkPhase = 'wind' | 'active' | 'recover';
export const atkPhase = (a: Attack): { phase: AtkPhase; k: number } =>
  a.t < a.wind ? { phase: 'wind', k: a.t / a.wind } : a.t < a.wind + a.active ? { phase: 'active', k: (a.t - a.wind) / a.active } : { phase: 'recover', k: Math.min(1, (a.t - a.wind - a.active) / a.recover) };
/** Committed to the swing: a crawl while winding up and striking, a walk while recovering. */
export const atkMoveMult = (p: Player) => !p.atk ? 1 : p.atk.t < p.atk.wind + p.atk.active ? 0.45 : 0.75;

const have = (s: GameState, id: ItemId) => s.inv[id] ?? 0;
const msg = (text: string): GameEvent => ({ t: 'msg', text });
/** Facing to target, as an angle off the player's facing (0..pi). */
const offAngle = (p: Player, x: number, y: number) => { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) || 1; return Math.acos(Math.max(-1, Math.min(1, (dx * p.fx + dy * p.fy) / d))); };

function nearest(s: GameState, m: GameMap, range: number, ok: (z: Zombie) => boolean = () => true): Zombie | null {
  let best: Zombie | null = null, bd = range;
  for (const z of s.zombies) { const d = Math.hypot(z.x - s.player.x, z.y - s.player.y); if (d <= bd && ok(z) && losClear(m, s.player.x, s.player.y, z.x, z.y)) { best = z; bd = d; } }
  return best;
}

/** Start an attack if none is running. Turns to the nearest infected in reach (touch play has no aiming); a firearm needs a target and a loaded round. */
export function startAttack(s: GameState, m: GameMap, weightMult: number, ev: GameEvent[]) {
  const p = s.player;
  if (p.atk || p.act || p.driving || s.dead) return;
  let w = WEAPONS[s.weapon];
  if (w.ranged) {
    if ((p.mag ?? 0) <= 0) {
      if (have(s, 'ammo') > 0) { startAct(s, m, { t: 'reload' }, ev); return; }
      s.weapon = (['axe', 'crowbar', 'bat', 'knife'] as const).find((k) => have(s, k) > 0) ?? 'fists'; w = WEAPONS[s.weapon];
      ev.push(msg('Out of ammo'));
    }
  }
  const target = nearest(s, m, w.range + (w.ranged ? 0 : 0.6));
  if (w.ranged && !target) return; // never waste a bullet
  if (target) { const dx = target.x - p.x, dy = target.y - p.y, d = Math.hypot(dx, dy) || 1; p.fx = dx / d; p.fy = dy / d; }
  const tired = (p.stamina ?? 1) < 0.15, k = attackMult(p) * (tired ? 1.25 : 1) / Math.max(0.5, weightMult); // hurt arms, an empty tank and a heavy pack all slow the swing
  p.atk = { w: s.weapon, t: 0, wind: w.wind * (1 + (k - 1) * 0.4), active: w.active, recover: w.recover * k, hit: false, target: target?.id ?? 0 }; // the slowdown lands mostly on recovery, so the windup stays readable against a lunge
  p.stamina = Math.max(0, (p.stamina ?? 1) - w.stam);
  if (!w.ranged) { s.noises.push({ x: p.x, y: p.y, r: w.noise, t: 0.5 }); ev.push({ t: 'swing', w: s.weapon, dur: p.atk.wind + p.atk.active + p.atk.recover }); }
  else ev.push({ t: 'aim' });
}

/** Advance the attack; the hit (or shot) resolves once, at the start of the active phase. */
export function tickAttack(s: GameState, m: GameMap, dt: number, moving: boolean, ev: GameEvent[]) {
  const p = s.player;
  p.recoil = Math.max(0, (p.recoil ?? 0) - dt * 1.2);
  const a = p.atk; if (!a) return;
  a.t += dt;
  const z = a.t < a.wind && a.target ? s.zombies.find((k) => k.id === a.target) : undefined;
  if (z) { // winding up, eyes on the target: turn with it (at a human rate), so circling does not dodge the swing; backing out of reach still does
    const want = Math.atan2(z.y - p.y, z.x - p.x), cur = Math.atan2(p.fy, p.fx), diff = ((want - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const h = cur + Math.max(-TRACK_RATE * dt, Math.min(TRACK_RATE * dt, diff)); p.fx = Math.cos(h); p.fy = Math.sin(h);
  }
  if (!a.hit && a.t >= a.wind) { a.hit = true; const w = WEAPONS[a.w]; if (w.ranged) fire(s, m, w, a, moving, ev); else strike(s, m, w, ev); }
  if (a.t >= a.wind + a.active + a.recover) p.atk = undefined;
}
/** A hit landing on the player during the windup knocks the swing out of them. */
export function interruptAttack(p: Player) { if (p.atk && !p.atk.hit) p.atk = undefined; }

function strike(s: GameState, m: GameMap, w: WeaponDef, ev: GameEvent[]) {
  const p = s.player, lvl = p.skills.melee.lvl;
  const hits = s.zombies
    .map((z) => ({ z, d: Math.hypot(z.x - p.x, z.y - p.y) }))
    .filter(({ z, d }) => d <= w.range && offAngle(p, z.x, z.y) <= w.arc && losClear(m, p.x, p.y, z.x, z.y))
    .sort((a, b) => a.d - b.d).slice(0, w.cleave ?? 1);
  if (!hits.length) { ev.push({ t: 'miss', x: p.x + p.fx * w.range, y: p.y + p.fy * w.range }); return; }
  const cond = s.cond[s.weapon] ?? 1, tired = (p.stamina ?? 1) < 0.15 ? 0.85 : 1;
  for (const { z } of hits) {
    const dmg = w.dmg * FX.meleeDmg(lvl) * (0.65 + 0.35 * cond) * (hasTrait(p, 'strong') ? 1.15 : 1) * (1 + 0.03 * p.skills.strength.lvl) * tired;
    land(s, m, z, dmg, w, ev);
  }
  xpGain(s, 'melee', 2, ev);
  if (w.hits !== Infinity) { // weapons wear out
    s.cond[s.weapon] = cond - 1 / w.hits;
    if ((s.cond[s.weapon] ?? 1) <= 0) { s.inv[s.weapon as ItemId] = Math.max(0, have(s, s.weapon as ItemId) - 1); delete s.cond[s.weapon]; ev.push(msg(`Your ${ITEM_NAMES[s.weapon as ItemId].toLowerCase()} broke`)); s.weapon = 'fists'; }
  }
}

function fire(s: GameState, m: GameMap, w: WeaponDef, a: Attack, moving: boolean, ev: GameEvent[]) {
  const p = s.player;
  p.mag = Math.max(0, (p.mag ?? 0) - 1);
  s.noises.push({ x: p.x, y: p.y, r: w.noise, t: 0.5 });
  const locked = s.zombies.find((z) => z.id === a.target);
  const z = locked && Math.hypot(locked.x - p.x, locked.y - p.y) <= w.range && losClear(m, p.x, p.y, locked.x, locked.y) ? locked : nearest(s, m, w.range, (k) => offAngle(p, k.x, k.y) <= w.arc);
  const d = z ? Math.hypot(z.x - p.x, z.y - p.y) : w.range;
  const chance = FX.hitChance(p.skills.shooting.lvl) * (1 - Math.min(0.3, p.wounds.length * 0.04)) * (1 - Math.min(0.5, p.recoil ?? 0)) * (moving ? 0.8 : 1) * (1 - 0.03 * Math.max(0, d - 6));
  p.recoil = (p.recoil ?? 0) + (w.recoil ?? 0);
  const hit = !!z && rand(s) < chance;
  ev.push({ t: 'shot', x0: p.x, y0: p.y, x1: z && hit ? z.x : p.x + p.fx * d, y1: z && hit ? z.y : p.y + p.fy * d });
  xpGain(s, 'shooting', hit ? 2 : 1, ev);
  if (!hit) { ev.push(msg('Missed')); return; }
  land(s, m, z!, w.dmg, w, ev);
}

function land(s: GameState, m: GameMap, z: Zombie, dmg: number, w: WeaponDef, ev: GameEvent[]) {
  const p = s.player;
  z.hp -= dmg; z.stun = Math.max(z.stun, w.stun);
  if (w.stun >= 0.4) z.wind = 0; // a solid blow breaks its lunge
  if (w.knock) { const k = moveWithCollision(m, z.x, z.y, p.fx * w.knock, p.fy * w.knock, 0.28); z.x = k.x; z.y = k.y; }
  z.mode = 'chase'; z.tx = p.x; z.ty = p.y; z.timer = 6; // being hit makes it hunt you
  ev.push({ t: 'hit', x: z.x, y: z.y });
  if (z.hp <= 0) { s.zombies = s.zombies.filter((o) => o !== z); s.kills++; ev.push({ t: 'kill', x: z.x, y: z.y }); }
}

/** Reloading the pistol: a timed action that can be done at a walk; spare rounds go into the magazine when it finishes. */
export function planReload(s: GameState): Plan {
  const p = s.player, w = WEAPONS.pistol;
  if (s.weapon !== 'pistol' || have(s, 'pistol') <= 0) return { err: '' };
  if ((p.mag ?? 0) >= (w.mag ?? 0)) return { err: 'The magazine is full' };
  if (have(s, 'ammo') <= 0) return { err: 'No spare rounds' };
  return { kind: 'reload', label: 'Reloading', secs: (w.reload ?? 1.5) * FX.workTime(p.skills.shooting.lvl), apply: () => {
    const n = Math.min((w.mag ?? 0) - (p.mag ?? 0), have(s, 'ammo'));
    s.inv.ammo = have(s, 'ammo') - n; p.mag = (p.mag ?? 0) + n;
    return [];
  } };
}
