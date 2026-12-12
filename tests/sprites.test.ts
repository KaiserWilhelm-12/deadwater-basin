import { describe, it, expect } from 'vitest';
import { frameName, walkFrame, pickClip, CLIP_FRAMES, Clip } from '../src/anim/sprites';
import { NEUTRAL } from '../src/anim/pose';

describe('sprite frame selection', () => {
  it('maps octants to rendered directions, mirroring the western three', () => {
    expect(frameName('walk', 0, 3)).toEqual({ name: 'walk_E_03', mirror: false });
    expect(frameName('walk', 3, 0)).toEqual({ name: 'walk_SE_00', mirror: true });
    expect(frameName('idle', 4, 1)).toEqual({ name: 'idle_E_01', mirror: true });
    expect(frameName('idle', 5, 7)).toEqual({ name: 'idle_NE_07', mirror: true });
  });
  it('uses the real western directions, unmirrored, when the atlas has all eight', () => {
    expect(frameName('swing', 3, 2, true)).toEqual({ name: 'swing_SW_02', mirror: false });
    expect(frameName('walk', 4, 0, true)).toEqual({ name: 'walk_W_00', mirror: false });
    expect(frameName('idle', 5, 1, true)).toEqual({ name: 'idle_NW_01', mirror: false });
  });
  it('maps gait phase to a frame index in range, including negative phase', () => {
    expect(walkFrame(0)).toBe(0);
    expect(walkFrame(Math.PI)).toBe(CLIP_FRAMES / 2);
    for (const p of [-7, -0.1, 0.3, 100]) { const f = walkFrame(p); expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThan(CLIP_FRAMES); }
  });
  describe('clip choice', () => {
    const all: Partial<Record<Clip, number>> = { idle: 8, walk: 8, swing: 6, aim: 1, fire: 1, hit: 1, death: 6, lunge: 5 };
    const len = (c: Clip) => all[c] ?? 0;
    it('walks when moving, idles otherwise', () => {
      expect(pickClip({ ...NEUTRAL, amp: 1, phase: Math.PI }, len)).toEqual({ clip: 'walk', i: 4, gap: null });
      expect(pickClip({ ...NEUTRAL, t: 1 }, len).clip).toBe('idle');
    });
    it('maps action progress onto frames, never out of range', () => {
      expect(pickClip({ ...NEUTRAL, weapon: 'bat', swing: 0.5 }, len)).toEqual({ clip: 'swing', i: 3, gap: null });
      expect(pickClip({ ...NEUTRAL, weapon: 'bat', swing: 1 }, len)).toEqual({ clip: 'swing', i: 5, gap: null });
      expect(pickClip({ ...NEUTRAL, lunge: 0.99 }, len)).toEqual({ clip: 'lunge', i: 4, gap: null });
      expect(pickClip({ ...NEUTRAL, death: 1 }, len)).toEqual({ clip: 'death', i: 5, gap: null });
    });
    it('shows aim and fire for the pistol only while standing', () => {
      expect(pickClip({ ...NEUTRAL, weapon: 'pistol' }, len).clip).toBe('aim');
      expect(pickClip({ ...NEUTRAL, weapon: 'pistol', recoil: 1 }, len).clip).toBe('fire');
      expect(pickClip({ ...NEUTRAL, weapon: 'pistol', amp: 1 }, len).clip).toBe('walk');
    });
    it('falls back to walk when an atlas lacks a gait or lunge clip (crawler has no lunge, old sheets no sneak)', () => {
      expect(pickClip({ ...NEUTRAL, lunge: 0.5, amp: 1 }, (c) => (c === 'lunge' ? 0 : len(c))).clip).toBe('walk');
      expect(pickClip({ ...NEUTRAL, amp: 0.5, crouch: 0.6 }, len).clip).toBe('walk');
      expect(pickClip({ ...NEUTRAL, amp: 0.5, crouch: 0.6 }, (c) => (c === 'sneak' ? 8 : len(c))).clip).toBe('sneak');
      expect(pickClip({ ...NEUTRAL, kind: 'zombie', amp: 0.9, aim: 1 }, (c) => (c === 'chase' ? 8 : len(c))).clip).toBe('chase');
      expect(pickClip({ ...NEUTRAL, kind: 'zombie', amp: 0.9, aim: 0.25 }, (c) => (c === 'chase' ? 8 : len(c))).clip).toBe('walk');
    });
    it('reports a gap, never a stand-in clip, for an attack the atlas lacks', () => {
      expect(pickClip({ ...NEUTRAL, weapon: 'bat', swing: 0.5 }, (c) => (c === 'idle' ? 8 : 0)).gap).toBe('bat attack');
    });
  });
});

import { isCrawler, zombieLook, CRAWLER_SHARE } from '../src/anim/look';
describe('crawlers', () => {
  it('are a stable minority matching their look', () => {
    let n = 0;
    for (let id = 0; id < 2000; id++) { expect(isCrawler(id)).toBe(zombieLook(id).name === 'Crawler'); if (isCrawler(id)) n++; }
    expect(n / 2000).toBeGreaterThan(CRAWLER_SHARE * 0.6); expect(n / 2000).toBeLessThan(CRAWLER_SHARE * 1.4);
  });
});
