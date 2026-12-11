import { describe, expect, it } from 'vitest';
import { Animator, octant } from '../src/anim/driver';
import { zombieLook, SURVIVORS } from '../src/anim/look';
import { NEUTRAL, pose } from '../src/anim/pose';
import { screenDirToWorld } from '../src/sim/iso';

describe('anim', () => {
  it('maps all 8 screen directions to distinct octants', () => {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, w = screenDirToWorld(Math.cos(a), Math.sin(a));
      expect(octant(w.x, w.y)).toBe(k);
    }
  });
  it('pose is deterministic', () => {
    const p = { ...NEUTRAL, amp: 0.85, phase: 1.3, swing: 0.4, weapon: 'bat' as const };
    expect(JSON.stringify(pose(p))).toBe(JSON.stringify(pose(p)));
  });
  it('gait phase advances with distance, not time', () => {
    const walk = (dt: number) => { // settle at a steady walk speed, then measure phase gained over 0.5 tiles
      const a = new Animator('player'), v = 2.5;
      for (let i = 0; i < 2 / dt; i++) a.update(dt, { moved: v * dt, fx: 1, fy: 0, weapon: 'none', dead: false });
      const p0 = a.phase;
      for (let i = 0; i < 0.5 / (v * dt); i++) a.update(dt, { moved: v * dt, fx: 1, fy: 0, weapon: 'none', dead: false });
      return a.phase - p0;
    };
    expect(walk(1 / 120)).toBeCloseTo(walk(1 / 30), 0);
    const idle = new Animator('player');
    for (let i = 0; i < 60; i++) idle.update(1 / 60, { moved: 0, fx: 1, fy: 0, weapon: 'none', dead: false });
    expect(idle.phase).toBe(0);
  });
  it('feet stay on or above the ground while walking', () => {
    for (let ph = 0; ph < 6.3; ph += 0.3) {
      const j = pose({ ...NEUTRAL, amp: 0.85, phase: ph });
      expect(Math.min(j.ftL.z, j.ftR.z)).toBeGreaterThanOrEqual(-1e-6);
    }
  });
  it('death ends with every joint near the ground', () => {
    const j = pose({ ...NEUTRAL, death: 1 });
    for (const [k, v] of Object.entries(j)) if (v) expect(v.z, k).toBeLessThan(0.2);
  });
  it('has varied looks: 8 survivors and distinct infected archetypes', () => {
    expect(SURVIVORS.length).toBe(8);
    expect(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => zombieLook(i).name)).size).toBe(9);
    expect(zombieLook(7)).toEqual(zombieLook(7));
  });
  it('infected with different seeds do not animate in lockstep', async () => {
    const { pickClip } = await import('../src/anim/sprites');
    const frames = new Set([0, 0.2, 0.4, 0.6, 0.8].map((sd) => pickClip({ ...NEUTRAL, kind: 'zombie', seed: sd, t: 3 }, () => 8).i));
    expect(frames.size).toBeGreaterThan(2);
    const walk = new Set([0, 0.25, 0.5, 0.75].map((sd) => pickClip({ ...NEUTRAL, kind: 'zombie', seed: sd, amp: 0.9, phase: 1 }, () => 8).i));
    expect(walk.size).toBeGreaterThan(1);
  });
  it('secondary motion stays small and bounded', async () => {
    const { secondaryMotion } = await import('../src/anim/sprites');
    const { Container, Graphics } = await import('pixi.js');
    const body = new Container(), sh = new Graphics();
    for (const kind of ['player', 'zombie'] as const) for (let ph = 0; ph < 6.3; ph += 0.4) {
      secondaryMotion(body, sh, { ...NEUTRAL, kind, amp: 1.3, phase: ph, flinch: 1, lunge: 0.9, swing: 0.5, seed: 0.7, t: ph }, true, ph > 3);
      expect(body.y).toBeLessThanOrEqual(0); expect(body.y).toBeGreaterThan(-4);
      expect(Math.abs(body.rotation)).toBeLessThan(0.25); expect(Math.abs(body.skew.x)).toBeLessThan(0.4);
      expect(body.scale.y).toBeGreaterThan(0.9); expect(sh.scale.x).toBeGreaterThan(0.85);
    }
  });
});
