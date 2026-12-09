import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { createState, serialize, loadSave } from '../src/sim/state';
import { step, StepInput } from '../src/sim/step';
import { Npc } from '../src/sim/npc';
import { TUNING } from '../src/sim/items';

const map = generateMap();
const idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
const talk: StepInput = { ...idle, interact: true };
const mk = (x: number, y: number): Npc => ({ id: 900, x, y, fx: 0, fy: 1, hp: 60, look: 2, name: 'Tobias', mode: 'idle', hx: x, hy: y, tx: x, ty: y, t: 5, talk: 0, atkCd: 0 });
const fresh = () => { const s = createState(map, 11); s.zombies = []; s.player.x = 8.5; s.player.y = 9.5; return s; };

describe('survivors', () => {
  it('talk, then recruit, then wait/follow toggles', () => {
    const s = fresh(); s.npcs = [mk(9.5, 9.5)];
    step(s, map, talk); expect(s.npcs[0].talk).toBe(1); expect(s.npcs[0].ally).toBeFalsy();
    step(s, map, talk); expect(s.npcs[0].ally).toBe(true);
    step(s, map, talk); expect(s.npcs[0].mode).toBe('wait');
  });
  it('an unrecruited survivor runs from infected', () => {
    const s = fresh(); s.npcs = [mk(20.5, 20.5)];
    s.zombies.push({ id: 1, x: 18.5, y: 20.5, hp: 5, mode: 'idle', tx: 0, ty: 0, timer: 0, atkCd: 0, stun: 0, wind: 0, repathT: 0, path: [], fx: 0, fy: 0 });
    const x0 = s.npcs[0].x;
    for (let i = 0; i < 60; i++) step(s, map, idle);
    expect(s.npcs[0].x).toBeGreaterThan(x0);
  });
  it('an ally follows the player and a dead survivor leaves a bag', () => {
    const s = fresh(); const n = mk(14.5, 9.5); n.ally = true; n.mode = 'follow'; s.npcs = [n];
    for (let i = 0; i < 4 / TUNING.dt; i++) step(s, map, idle);
    expect(Math.hypot(s.npcs[0].x - s.player.x, s.npcs[0].y - s.player.y)).toBeLessThan(5);
    s.npcs[0].hp = 0; const c = s.containers.length; step(s, map, idle);
    expect(s.npcs.length).toBe(0); expect(s.containers.length).toBe(c + 1);
  });
  it('survivors survive a save round trip', () => {
    const s = fresh(); s.npcs = [mk(9.5, 9.5)];
    const r = loadSave(serialize(s)).state!;
    expect(r.npcs?.[0].name).toBe('Tobias');
  });
});
