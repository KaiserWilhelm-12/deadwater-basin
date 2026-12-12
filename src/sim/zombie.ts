import { isCrawler } from '../anim/look';
import { zombieVsBarricade } from './base';
import { woundFromHit } from './body';
import { cancelAct } from './action';
import { interruptAttack } from './combat';
import { inCar } from './vehicle';
import { FX, hasTrait } from './skills';
import { TUNING } from './items';
import { GameMap, isBlocked, moveWithCollision, setTile, Tile, tileAt } from './map';
import { findPath, losClear, walkClear } from './path';
import { GAIT_NOISE, gaitOf } from './gait';
import { rand, randRange } from './rng';
import { GameEvent, GameState, Zombie } from './state';
import type { Vec } from './iso';
import { fogAt, precip } from './weather';

const isNight = (t: number) => { const p = (t % TUNING.dayLength) / TUNING.dayLength; return p > 0.65; };
export const sightRange = (t: number) => (isNight(t) ? TUNING.sightNight : TUNING.sightDay);

/** Player's continuous noise radius this tick, from movement. */
export function playerNoise(moveMag: number, p?: { skills?: { stealth: { lvl: number } }; traits?: string[] }): number {
  const base = GAIT_NOISE[gaitOf(moveMag)];
  return p ? base * FX.noiseMul(p.skills?.stealth.lvl ?? 0) * (hasTrait(p, 'clumsy') ? 1.3 : 1) * (hasTrait(p, 'quiet') ? 0.8 : 1) : base;
}

/** Per-infected keenness, 0.85..1.15, stable for its id: some hear or see a little better than others. */
export const keen = (id: number, k: number) => 0.85 + 0.3 * ((Math.imul(id + 1, 2654435761) ^ Math.imul(k, 40503)) >>> 0) / 4294967296;

/** Steady rain masks distant sound and veils sight (0..1 of the effect). */
const RAIN_DULL = 0.3;
/**
 * Hearing: the loudest noise it can make out (radius past distance; walls muffle, rain masks) sends it to investigate. It hears
 * a direction and a rough distance, not a position: the spot it walks to is off by more the farther away the sound was. While a
 * fresh lead is being followed, only a clearly louder sound takes it elsewhere.
 */
function hear(s: GameState, m: GameMap, z: Zombie, moveMag: number, wet: number) {
  const k = keen(z.id, 2) * (1 - RAIN_DULL * wet);
  let bx = 0, by = 0, bd = 0, best = 0;
  const consider = (x: number, y: number, r: number) => {
    const d = Math.hypot(x - z.x, y - z.y); if (d > r * k) return;
    const score = (losClear(m, z.x, z.y, x, y) ? r : r * 0.7) * k - d;
    if (score > best) { best = score; bx = x; by = y; bd = d; }
  };
  consider(s.player.x, s.player.y, playerNoise(moveMag, s.player));
  for (const n of s.noises) consider(n.x, n.y, n.r);
  if (best <= 0) return;
  if ((z.mode === 'investigate' || z.mode === 'search') && z.timer > 6 && best <= (z.hs ?? 0) + 1.5) return; // still on a fresh lead
  const err = Math.min(4, bd * 0.25), a = rand(s) * Math.PI * 2;
  let tx = bx + Math.cos(a) * err, ty = by + Math.sin(a) * err;
  if (isBlocked(m, tx, ty)) { tx = bx; ty = by; }
  z.mode = 'investigate'; z.tx = tx; z.ty = ty; z.timer = 10; z.hs = best; z.path = []; z.noPath = false;
}

/** Sight builds awareness (0..1) rather than flipping straight to a chase: fast up close, in daylight and at a moving target, slowly at the edge of sight. */
export function sightGain(d: number, range: number, moveMag: number): number {
  if (d < 1.6) return Infinity; // within arm's reach: noticed at once
  const near = Math.max(0, 1 - d / range), motion = moveMag > 0.75 ? 1.3 : moveMag > 0.45 ? 1 : moveMag > 0.05 ? 0.55 : 0.4;
  return (0.35 + 3.2 * near * near) * motion;
}
/** Search points walked around the last known spot before giving up. */
const SEARCH_POINTS = 3;
function nextSearchPoint(s: GameState, m: GameMap, z: Zombie) {
  const cx = z.lx ?? z.x, cy = z.ly ?? z.y;
  for (let i = 0; i < 6; i++) {
    const a = rand(s) * Math.PI * 2, r = 1.5 + rand(s) * 3, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (!isBlocked(m, x, y) && losClear(m, cx, cy, x, y)) { z.tx = x; z.ty = y; z.path = []; z.noPath = false; z.sk = (z.sk ?? 1) - 1; return; }
  }
  z.sk = 0;
}

const GOLDEN = 0.6180339887;
/** Where a chaser aims: a personal spot on a ring around the player (on its own side, spread by id) so a horde fans out and surrounds instead of queueing. */
export function chaseSlot(m: GameMap, z: Zombie, px: number, py: number, d: number): { x: number; y: number } {
  const r = Math.min(2, Math.max(0.75, d * 0.3));
  const ang = Math.atan2(z.y - py, z.x - px) + (((z.id * GOLDEN) % 1) - 0.5) * 2 * Math.PI * 0.6;
  const x = px + Math.cos(ang) * r, y = py + Math.sin(ang) * r;
  return isBlocked(m, x, y) || !losClear(m, px, py, x, y) ? { x: px, y: py } : { x, y }; // never a spot behind a wall
}

/** Push away from other infected (and the player's body) in proportion to overlap, so bodies never stack on one point. */
export function separation(s: GameState, z: Zombie, px: number, py: number, speed: number): { x: number; y: number } {
  let sx = 0, sy = 0;
  const push = (ox: number, oy: number, radius: number, k: number) => {
    const d = Math.hypot(ox, oy);
    if (d >= radius) return;
    const f = ((radius - d) / radius) * k * speed;
    if (d > 1e-4) { sx += (ox / d) * f; sy += (oy / d) * f; } else { const a = z.id * 2.4; sx += Math.cos(a) * f; sy += Math.sin(a) * f; } // exact overlap: any stable direction
  };
  for (const o of s.zombies) if (o !== z) push(z.x - o.x, z.y - o.y, 0.7, 1.6);
  push(z.x - px, z.y - py, 0.55, 1.6);
  return { x: sx, y: sy };
}

function nearestWindow(m: GameMap, x: number, y: number, r: number): Vec | null {
  let best: Vec | null = null, bd = r;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const tx = Math.floor(x) + dx, ty = Math.floor(y) + dy;
    if (tileAt(m, tx, ty) !== Tile.Window) continue;
    const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y); if (d < bd) { bd = d; best = { x: tx, y: ty }; }
  }
  return best;
}

export function updateZombie(s: GameState, m: GameMap, z: Zombie, dt: number, moveMag: number, ev: GameEvent[]) {
  const p = s.player;
  z.atkCd = Math.max(0, z.atkCd - dt);
  if (z.stun > 0) { z.stun -= dt; return; }
  if (z.wind > 0) { // lunge windup: root in place, damage lands only if the player is still close when it ends
    z.wind -= dt;
    if (z.wind <= 0) {
      z.atkCd = TUNING.zombieHitCd;
      if (!s.dead && inReach(s, m, z, 1.0) && p.hurtT <= 0) {
        p.hp -= TUNING.zombieDmg * (hasTrait(p, 'frail') ? 1.3 : 1); p.hurtT = TUNING.playerInvuln; ev.push({ t: 'hurt' }); woundFromHit(s, ev); cancelAct(s, ev, 'Interrupted'); interruptAttack(p);
      } else if (!s.dead) ev.push({ t: 'whiff', id: z.id }); // dodged: the lunge closes on air
    }
    return;
  }
  const d = Math.hypot(p.x - z.x, p.y - z.y), wet = precip(s);
  const range = sightRange(s.time) * keen(z.id, 1) * (1 - RAIN_DULL * wet) * (1 - 0.55 * fogAt(s)) * (isCrawler(z.id) ? 0.7 : 1); // a crawler's eyes are near the ground
  const sees = !s.dead && d <= range && losClear(m, z.x, z.y, p.x, p.y);
  z.aware = sees ? Math.min(1, (z.aware ?? 0) + sightGain(d, range, moveMag) * dt) : Math.max(0, (z.aware ?? 0) - 0.2 * dt);

  if (sees && (z.aware >= 1 || z.mode === 'chase')) {
    if (z.mode !== 'chase') ev.push({ t: 'alert', x: z.x, y: z.y });
    z.mode = 'chase'; z.timer = 6; z.lx = p.x; z.ly = p.y;
    const slot = chaseSlot(m, z, p.x, p.y, d); z.tx = slot.x; z.ty = slot.y;
  } else if (sees && z.aware >= 0.3) { z.mode = 'investigate'; z.tx = p.x; z.ty = p.y; z.timer = Math.max(z.timer, 4); z.hs = 99; } // a glimpse: turn and shuffle closer to make it out
  else if (z.mode === 'chase') { z.mode = 'search'; z.timer = 14; z.sk = SEARCH_POINTS; z.tx = z.lx ?? z.tx; z.ty = z.ly ?? z.ty; z.path = []; } // lost sight: the last place it saw them, then around it
  if (!s.dead && z.mode !== 'chase') hear(s, m, z, moveMag, wet);

  z.timer -= dt;
  if (z.mode !== 'idle' && z.timer <= 0) { z.mode = 'idle'; z.timer = randRange(s, 2, 5); z.path = []; }

  const base = z.mode === 'chase' ? TUNING.speedChase : z.mode === 'investigate' || z.mode === 'search' ? TUNING.speedInvestigate : TUNING.speedWander;
  const speed = isCrawler(z.id) ? base * TUNING.crawlerSpeedMul : base;
  if (z.mode === 'idle') {
    if (z.timer <= 0) { // pick a nearby wander point
      z.timer = randRange(s, 3, 7);
      const wx = z.x + randRange(s, -5, 5), wy = z.y + randRange(s, -5, 5);
      if (!isBlocked(m, wx, wy)) { z.tx = wx; z.ty = wy; z.path = []; }
    }
  }
  const dist = Math.hypot(z.tx - z.x, z.ty - z.y);
  if (dist < 0.5) {
    if (z.mode === 'investigate') { z.mode = 'search'; z.timer = 8; z.sk = SEARCH_POINTS - 1; z.lx = z.tx; z.ly = z.ty; } // nothing here: look around
    if (z.mode === 'search' && (z.sk ?? 0) > 0) nextSearchPoint(s, m, z);
    return attack(s, m, z, d, ev);
  }

  let gx = z.tx, gy = z.ty;
  if (!walkClear(m, z.x, z.y, z.tx, z.ty)) { // steer by walkability, not sight (water/obstacles block bodies, not eyes)
    z.repathT -= dt;
    if (z.repathT <= 0 || (z.path.length === 0 && !z.noPath)) {
      const found = findPath(m, z.x, z.y, z.tx, z.ty);
      z.path = found ?? []; z.noPath = !found;
      if (!found && z.mode !== 'idle' && !z.win) z.win = nearestWindow(m, z.x, z.y, 10);
      if (!found && z.mode !== 'chase') z.timer = Math.min(z.timer, 2); // a sound it cannot reach: lose interest soon
      z.repathT = found ? 0.5 + rand(s) * 0.4 : 1.2 + rand(s) * 0.6; // walled off (barricade): do not re-run a failing search every tick
    }
    while (z.path.length && Math.hypot(z.path[0].x - z.x, z.path[0].y - z.y) < 0.35) z.path.shift();
    if (z.path.length) { gx = z.path[0].x; gy = z.path[0].y; }
    else if (z.mode !== 'idle' && z.win && tileAt(m, z.win.x, z.win.y) === Tile.Window) { // walled in: go for a window and break it
      gx = z.win.x + 0.5; gy = z.win.y + 0.5;
    }
    else if (z.mode === 'chase' && s.barricades.length) { // walled off: go and break the nearest barricade
      let bd = 25; for (const b of s.barricades) { const d2 = Math.hypot(b.x - z.x, b.y - z.y); if (d2 < bd) { bd = d2; gx = b.x; gy = b.y; } }
    }
  } else { z.path = []; z.noPath = false; }

  const vx = gx - z.x, vy = gy - z.y, vl = Math.hypot(vx, vy) || 1;
  let dx = (vx / vl) * speed * dt, dy = (vy / vl) * speed * dt;
  const sep = separation(s, z, p.x, p.y, speed);
  dx += sep.x * dt; dy += sep.y * dt;
  const mv = Math.hypot(dx, dy), cap = speed * dt * 1.25; if (mv > cap) { dx *= cap / mv; dy *= cap / mv; }
  const n = moveWithCollision(m, z.x, z.y, dx, dy, 0.28);
  const moved = Math.hypot(n.x - z.x, n.y - z.y);
  z.stuck = moved < speed * dt * 0.2 ? (z.stuck ?? 0) + dt : 0;   // pressed against something it cannot walk through: a window?
  if (z.stuck > 1 && z.mode !== 'idle' && !z.win) z.win = nearestWindow(m, z.x, z.y, 2);
  z.fx = vx / vl; z.fy = vy / vl; z.x = n.x; z.y = n.y;
  if (z.win && z.mode !== 'idle') {
    if (tileAt(m, z.win.x, z.win.y) !== Tile.Window) z.win = null;
    else if (Math.hypot(z.win.x + 0.5 - z.x, z.win.y + 0.5 - z.y) < 1.4) {
      z.smash = (z.smash ?? 0) + dt;
      if (z.smash >= TUNING.zombieWindowSecs) { const wx = z.win.x + 0.5, wy = z.win.y + 0.5; setTile(m, z.win.x, z.win.y, Tile.Floor); s.noises.push({ x: wx, y: wy, r: TUNING.windowNoise, t: 1 }); ev.push({ t: 'smash', x: wx, y: wy }); z.win = null; z.smash = 0; z.noPath = false; z.repathT = 0; z.stuck = 0; }
    }
  }
  zombieVsBarricade(s, z, dt);
  attack(s, m, z, Math.hypot(p.x - z.x, p.y - z.y), ev);
}

/** Can z reach the player? On foot, arm's length. A driver only through the window of a car that has (nearly) stopped. */
function inReach(s: GameState, m: GameMap, z: Zombie, r: number): boolean {
  const p = s.player;
  if (!p.driving) return Math.hypot(p.x - z.x, p.y - z.y) <= r && losClear(m, z.x, z.y, p.x, p.y); // not through a wall corner: the player could not hit back there either
  const c = s.cars.find((k) => k.id === p.driving);
  return !!c && Math.abs(c.speed) < 1 && inCar(c, z.x, z.y, r);
}
function attack(s: GameState, m: GameMap, z: Zombie, d: number, ev: GameEvent[]) {
  const p = s.player;
  if (s.dead || z.atkCd > 0 || p.hurtT > 0 || !inReach(s, m, z, 0.85)) return; // a moving driver is out of reach
  z.wind = TUNING.windup;
  const dl = d || 1; z.fx = (p.x - z.x) / dl; z.fy = (p.y - z.y) / dl; // face the target for the lunge
  ev.push({ t: 'lunge', id: z.id });
}
