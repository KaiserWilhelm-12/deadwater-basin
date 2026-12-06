import { isCrawler } from '../anim/look';
import { TUNING } from './items';
import { GameMap, isBlocked, moveWithCollision } from './map';
import { findPath, losClear, walkClear } from './path';
import { GAIT_NOISE, gaitOf } from './gait';
import { rand, randRange } from './rng';
import { GameEvent, GameState, Zombie } from './state';

const isNight = (t: number) => { const p = (t % TUNING.dayLength) / TUNING.dayLength; return p > 0.65; };
export const sightRange = (t: number) => (isNight(t) ? TUNING.sightNight : TUNING.sightDay);

/** Player's continuous noise radius this tick, from movement. */
export function playerNoise(moveMag: number): number {
  return GAIT_NOISE[gaitOf(moveMag)];
}

function hear(s: GameState, m: GameMap, z: Zombie, moveMag: number) {
  const src = [{ x: s.player.x, y: s.player.y, r: playerNoise(moveMag) }, ...s.noises];
  for (const n of src) {
    const d = Math.hypot(n.x - z.x, n.y - z.y);
    const r = losClear(m, z.x, z.y, n.x, n.y) ? n.r : n.r * 0.7; // walls muffle
    if (d <= r && z.mode !== 'chase') { z.mode = 'investigate'; z.tx = n.x; z.ty = n.y; z.timer = 10; z.path = []; return; }
  }
}

export function updateZombie(s: GameState, m: GameMap, z: Zombie, dt: number, moveMag: number, ev: GameEvent[]) {
  const p = s.player;
  z.atkCd = Math.max(0, z.atkCd - dt);
  if (z.stun > 0) { z.stun -= dt; return; }
  if (z.wind > 0) { // lunge windup: root in place, damage lands only if the player is still close when it ends
    z.wind -= dt;
    if (z.wind <= 0) {
      z.atkCd = TUNING.zombieHitCd;
      if (!s.dead && Math.hypot(p.x - z.x, p.y - z.y) <= 1.0 && p.hurtT <= 0) {
        p.hp -= TUNING.zombieDmg; p.hurtT = TUNING.playerInvuln; ev.push({ t: 'hurt' });
      }
    }
    return;
  }
  const d = Math.hypot(p.x - z.x, p.y - z.y);
  const sees = !s.dead && d <= sightRange(s.time) && losClear(m, z.x, z.y, p.x, p.y);

  if (sees) { if (z.mode !== 'chase') ev.push({ t: 'alert', x: z.x, y: z.y }); z.mode = 'chase'; z.tx = p.x; z.ty = p.y; z.timer = 6; }
  else if (z.mode === 'chase') { z.mode = 'search'; z.timer = 6; } // lost sight: go to last seen spot
  if (!s.dead) hear(s, m, z, moveMag);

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
  if (dist < 0.5) { if (z.mode === 'investigate') { z.mode = 'search'; z.timer = 3; } return attack(s, z, d, ev); }

  let gx = z.tx, gy = z.ty;
  if (!walkClear(m, z.x, z.y, z.tx, z.ty)) { // steer by walkability, not sight (water/obstacles block bodies, not eyes)
    z.repathT -= dt;
    if (z.repathT <= 0 || (z.path.length === 0)) {
      z.path = findPath(m, z.x, z.y, z.tx, z.ty) ?? [];
      z.repathT = 0.5 + rand(s) * 0.4;
    }
    while (z.path.length && Math.hypot(z.path[0].x - z.x, z.path[0].y - z.y) < 0.35) z.path.shift();
    if (z.path.length) { gx = z.path[0].x; gy = z.path[0].y; }
  } else z.path = [];

  const vx = gx - z.x, vy = gy - z.y, vl = Math.hypot(vx, vy) || 1;
  let dx = (vx / vl) * speed * dt, dy = (vy / vl) * speed * dt;
  for (const o of s.zombies) { // separation so a horde does not collapse to one point
    if (o === z) continue;
    const ox = z.x - o.x, oy = z.y - o.y, od = Math.hypot(ox, oy);
    if (od > 0 && od < 0.7) { dx += (ox / od) * 0.8 * dt; dy += (oy / od) * 0.8 * dt; }
  }
  const n = moveWithCollision(m, z.x, z.y, dx, dy, 0.28);
  z.fx = vx / vl; z.fy = vy / vl; z.x = n.x; z.y = n.y;
  attack(s, z, Math.hypot(p.x - z.x, p.y - z.y), ev);
}

function attack(s: GameState, z: Zombie, d: number, ev: GameEvent[]) {
  const p = s.player;
  if (s.dead || d > 0.85 || z.atkCd > 0 || p.hurtT > 0) return;
  z.wind = TUNING.windup;
  const dl = d || 1; z.fx = (p.x - z.x) / dl; z.fy = (p.y - z.y) / dl; // face the target for the lunge
  ev.push({ t: 'lunge', id: z.id });
}
