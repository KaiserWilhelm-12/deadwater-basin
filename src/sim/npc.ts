import { GameMap, isBlocked, moveWithCollision, nearestFree } from './map';
import type { GameEvent, GameState } from './state';
import { rand } from './rng';
import { ITEM_NAMES, ItemId } from './items';

/** Other survivors. They wander near where they were found, run from infected, and can be talked to and recruited. */
export type NpcMode = 'idle' | 'wander' | 'flee' | 'follow' | 'wait';
export interface Npc {
  id: number; x: number; y: number; fx: number; fy: number; hp: number;
  /** Index into SURVIVORS (the look). */
  look: number; name: string; mode: NpcMode; hx: number; hy: number; tx: number; ty: number; t: number; talk: number; atkCd: number;
  /** Recruited: follows and fights. */
  ally?: boolean; moving?: boolean;
}

export const NPC_HP = 60, SECTOR = 96, NPC_CHANCE = 0.3, MAX_ALLIES = 2;
const NAMES = ['Marlow', 'Ines', 'Tobias', 'Wren', 'Dana', 'Ruben', 'Priya', 'Gus'];
const GREET = [
  'Keep your voice down. They hear everything.',
  'Saw a whole group go down the river road. Not coming back.',
  'Power is on borrowed time. Fill what you can with water.',
  'If you find fuel, the garages still have some.',
  'I have been in this house since day one. It is quiet. For now.',
  'Boards on the windows, and the door shut. That is all that works.',
];
const hashN = (a: number, b: number, c = 0) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

/** Spawn one survivor per sector (about a third of sectors) as the player nears it. A sector spawns once; the record is in the save. */
export function seedNpcs(s: GameState, m: GameMap) {
  const npcs = (s.npcs ??= []), done = (s.npcSectors ??= {});
  const p = s.player, cs = Math.floor(p.x / SECTOR), cy = Math.floor(p.y / SECTOR);
  for (let sy = cy - 1; sy <= cy + 1; sy++) for (let sx = cx0(cs) ; sx <= cs + 1; sx++) {
    if (sx < 0 || sy < 0) continue;
    const key = sy * 4096 + sx;
    if (done[key]) continue;
    const x0 = sx * SECTOR, y0 = sy * SECTOR, x = x0 + 8 + hashN(sx, sy, 1) * (SECTOR - 16), y = y0 + 8 + hashN(sx, sy, 2) * (SECTOR - 16);
    if (Math.hypot(x - p.x, y - p.y) > 70 || Math.hypot(x - p.x, y - p.y) < 14) continue; // only appears when you get close, never on top of you
    done[key] = 1;
    if (hashN(sx, sy, 3) > NPC_CHANCE) continue;
    const f = nearestFree(m, x, y);
    if (isBlocked(m, f.x, f.y)) continue;
    let look = Math.floor(hashN(sx, sy, 4) * 8); if (look === p.look) look = (look + 1) % 8;
    npcs.push({ id: s.nextId++, x: f.x, y: f.y, fx: 0, fy: 1, hp: NPC_HP, look, name: NAMES[look], mode: 'idle', hx: f.x, hy: f.y, tx: f.x, ty: f.y, t: 2 + hashN(sx, sy, 5) * 4, talk: 0, atkCd: 0 });
  }
}
const cx0 = (cs: number) => cs - 1;

export const npcNear = (s: GameState, r = 1.9): Npc | undefined => {
  let best: Npc | undefined, bd = r;
  for (const n of s.npcs ?? []) { const d = Math.hypot(n.x - s.player.x, n.y - s.player.y); if (d < bd) { bd = d; best = n; } }
  return best;
};

export function npcContext(s: GameState): string | null {
  const n = npcNear(s);
  if (!n) return null;
  if (n.ally) return n.mode === 'wait' ? 'FOLLOW' : 'WAIT';
  return n.talk < 1 ? 'TALK' : (s.npcs ?? []).filter((x) => x.ally).length < MAX_ALLIES ? 'RECRUIT' : 'TALK';
}

export function npcInteract(s: GameState, ev: GameEvent[]): boolean {
  const n = npcNear(s);
  if (!n) return false;
  const say = (t: string) => ev.push({ t: 'msg', text: `${n.name}: ${t}` });
  if (n.ally) { n.mode = n.mode === 'wait' ? 'follow' : 'wait'; say(n.mode === 'wait' ? 'I will hold here.' : 'Right behind you.'); return true; }
  if (n.talk < 1) { n.talk = 1; say(GREET[Math.floor(hashN(n.id, 9) * GREET.length)]); return true; }
  if ((s.npcs ?? []).filter((x) => x.ally).length >= MAX_ALLIES) { say('You have your hands full already.'); return true; }
  n.ally = true; n.mode = 'follow'; n.talk = 2; say('Fine. I will stick with you. Share what you find.');
  return true;
}

/** One simulation step for every survivor. */
export function tickNpcs(s: GameState, m: GameMap, dt: number, ev: GameEvent[]) {
  const npcs = s.npcs; if (!npcs?.length) return;
  const p = s.player;
  for (const n of npcs) {
    if (!n.ally && Math.hypot(n.x - p.x, n.y - p.y) > 140) continue; // far away: frozen
    n.atkCd = Math.max(0, n.atkCd - dt); n.t -= dt;
    // nearest infected
    let zd = 99, zn = null as null | { x: number; y: number; hp: number; stun: number };
    for (const z of s.zombies) { const d = Math.hypot(z.x - n.x, z.y - n.y); if (d < zd) { zd = d; zn = z; } }
    // infected bite them (and are drawn to them when idle)
    for (const z of s.zombies) {
      const d = Math.hypot(z.x - n.x, z.y - n.y);
      if (d < 0.8 && z.stun <= 0) { n.hp -= 9 * dt; }
      else if (d < 5 && z.mode !== 'chase' && d > 0.8) { const k = moveWithCollision(m, z.x, z.y, ((n.x - z.x) / d) * 0.9 * dt, ((n.y - z.y) / d) * 0.9 * dt, 0.28); z.x = k.x; z.y = k.y; } // drawn to them, but never through a wall
    }
    if (n.hp <= 0) continue;
    let dx = 0, dy = 0, sp = 0;
    if (n.ally && zn && zd < 1.2 && n.atkCd <= 0) { zn.hp -= 8; zn.stun = 0.3; n.atkCd = 0.8; n.fx = (zn.x - n.x) / (zd || 1); n.fy = (zn.y - n.y) / (zd || 1); }
    if (n.ally && n.mode !== 'wait') {
      const d = Math.hypot(p.x - n.x, p.y - n.y);
      n.mode = 'follow';
      if (zn && zd < 7 && zd > 1.0) { dx = zn.x - n.x; dy = zn.y - n.y; sp = 2.0; } // go and help
      else if (d > 2.6) { dx = p.x - n.x; dy = p.y - n.y; sp = d > 8 ? 2.6 : 1.8; }
      if (d > 60) { const f = nearestFree(m, p.x - 2, p.y - 2); n.x = f.x; n.y = f.y; }
    } else if (!n.ally && zn && zd < 7) { n.mode = 'flee'; dx = n.x - zn.x; dy = n.y - zn.y; sp = 2.1; }
    else if (n.mode === 'flee') { n.mode = 'idle'; n.t = 2; }
    else if (!n.ally) {
      if (n.mode === 'idle' && n.t <= 0) { n.mode = 'wander'; n.tx = n.hx + (rand(s) - 0.5) * 8; n.ty = n.hy + (rand(s) - 0.5) * 8; n.t = 6; }
      if (n.mode === 'wander') { dx = n.tx - n.x; dy = n.ty - n.y; sp = 0.8; if (Math.hypot(dx, dy) < 0.4 || n.t <= 0) { n.mode = 'idle'; n.t = 3 + rand(s) * 5; } }
    }
    const l = Math.hypot(dx, dy);
    n.moving = l > 0.01 && sp > 0;
    if (n.moving) {
      dx /= l; dy /= l; n.fx = dx; n.fy = dy;
      const k = moveWithCollision(m, n.x, n.y, dx * sp * dt, dy * sp * dt, 0.3);
      if (Math.hypot(k.x - n.x, k.y - n.y) < sp * dt * 0.25 && n.mode === 'wander') n.mode = 'idle'; // bumped into something
      n.x = k.x; n.y = k.y;
    }
  }
  // an infected an ally has beaten to 0 hp dies like any other (the player's own kills are handled in step.ts)
  if (s.zombies.some((z) => z.hp <= 0)) {
    const dead = s.zombies.filter((z) => z.hp <= 0); s.zombies = s.zombies.filter((z) => z.hp > 0);
    for (const z of dead) { s.kills++; ev.push({ t: 'hit', x: z.x, y: z.y }, { t: 'kill', x: z.x, y: z.y }); }
  }
  // the fallen leave a bag of what they carried
  for (const n of npcs.filter((q) => q.hp <= 0)) {
    const items: Partial<Record<ItemId, number>> = { canned: 1 + Math.floor(rand(s) * 2) };
    if (rand(s) < 0.5) items.water = 1; if (rand(s) < 0.4) items.bandage = 1; if (rand(s) < 0.3) items.ammo = 4;
    s.containers.push({ id: s.nextId++, x: n.x, y: n.y, looted: false, items });
    ev.push({ t: 'msg', text: `${n.name} is dead.` });
    void ITEM_NAMES;
  }
  s.npcs = npcs.filter((q) => q.hp > 0);
}
