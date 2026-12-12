import { describe, expect, it } from 'vitest';
import { Animator, AnimInput, swingOf } from '../src/anim/driver';
import { NEUTRAL, pose, PoseParams } from '../src/anim/pose';
import { octant } from '../src/anim/driver';
import { Clip, holdOctant, layeredGap } from '../src/anim/sprites';
import { screenDirToWorld } from '../src/sim/iso';

const DT = 1 / 60, still: AnimInput = { moved: 0, fx: 1, fy: 0, weapon: 'none', dead: false };
const run = (a: Animator, secs: number, i: Partial<AnimInput> = {}) => { let p = a.update(DT, { ...still, ...i }); for (let k = 1; k < secs / DT; k++) p = a.update(DT, { ...still, ...i }); return p; };
const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const ATK = { wind: 0.25, active: 0.1, recover: 0.35 };

describe('swing follows the sim attack clock', () => {
  it('maps windup, strike and recovery onto the pose curve', () => {
    expect(swingOf({ ...ATK, t: 0 })).toBe(0);
    expect(swingOf({ ...ATK, t: ATK.wind })).toBeCloseTo(0.35, 6); // the strike starts on the frame the sim decides the hit
    expect(swingOf({ ...ATK, t: ATK.wind + ATK.active })).toBeCloseTo(0.6, 6);
    expect(swingOf({ ...ATK, t: 9 })).toBe(1);
  });
  it('stops at once when the attack is knocked out of the windup', () => {
    const a = new Animator('player');
    expect(a.update(DT, { ...still, weapon: 'bat', atk: { ...ATK, t: 0.1 } }).swing).toBeGreaterThan(0);
    expect(a.update(DT, { ...still, weapon: 'bat', atk: null }).swing).toBe(-1);
  });
  it('raises the pistol to aim during its windup, without a melee swing', () => {
    const p = new Animator('player').update(DT, { ...still, weapon: 'pistol', atk: { ...ATK, t: ATK.wind } });
    expect(p.swing).toBe(-1); expect(p.aim).toBeGreaterThan(0.9);
  });
});

describe('timed actions blend in and out', () => {
  it('eases into an action and back out when it ends or is interrupted', () => {
    const a = new Animator('player');
    expect(run(a, 0.4, { act: { kind: 'eat', k: 0.3 } }).actW).toBeGreaterThan(0.9);
    const mid = a.update(DT, still);
    expect(mid.act).toBe('mouth'); // still fading, not snapped
    const out = run(a, 0.5);
    expect(out.actW).toBe(0); expect(out.act).toBeNull();
  });
  const at = (act: PoseParams['act']) => pose({ ...NEUTRAL, act, actW: 1, actK: 0.5 });
  it('eating brings a hand to the mouth', () => { const j = at('mouth'), mouth = { x: j.head.x, y: j.head.y + 0.04, z: j.head.z - 0.035 }; expect(dist(j.haR, mouth)).toBeLessThan(0.15); });
  it('kneeling work lowers the hips with the feet still on the ground', () => {
    const j = at('kneel');
    expect(j.hips.z).toBeLessThan(0.42);
    expect(Math.min(j.ftL.z, j.ftR.z)).toBeGreaterThanOrEqual(-1e-6); expect(Math.min(j.ftL.z, j.ftR.z)).toBeLessThan(0.02);
  });
  it('reaching puts both hands out in front at chest height', () => {
    const j = at('reach');
    expect(j.haL.y).toBeGreaterThan(0.25); expect(j.haR.y).toBeGreaterThan(0.25);
    expect(j.haL.z).toBeGreaterThan(0.55);
  });
  it('reloading and bench work keep the hands in front, between waist and chest', () => {
    for (const a of ['reload', 'bench'] as const) {
      const j = at(a);
      for (const h of [j.haL, j.haR]) { expect(h.z, a).toBeGreaterThan(0.45); expect(h.z, a).toBeLessThan(0.8); expect(h.y, a).toBeGreaterThan(0.1); }
    }
  });
  it('puts the weapon away to eat or work, but keeps the pistol to reload it', () => {
    expect(pose({ ...NEUTRAL, weapon: 'bat', act: 'mouth', actW: 1, actK: 0.5 }).tip).toBeNull();
    expect(pose({ ...NEUTRAL, weapon: 'pistol', act: 'reload', actW: 1, actK: 0.5 }).tip).not.toBeNull();
  });
  it('every action pose keeps the body standing on the ground', () => {
    for (const a of ['mouth', 'kneel', 'bench', 'reach', 'reload', 'enter'] as const) {
      const j = at(a), low = Math.min(j.ftL.z, j.ftR.z);
      expect(low, a).toBeGreaterThanOrEqual(-1e-6); expect(low, a).toBeLessThan(0.02);
      expect(j.head.z, a).toBeGreaterThan(0.6);
    }
  });
});

describe('each weapon has its own attack', () => {
  const sw = (weapon: PoseParams['weapon'], u: number) => pose({ ...NEUTRAL, weapon, swing: u });
  it('a knife is drawn back, then driven straight out', () => {
    const back = sw('knife', 0.35), out = sw('knife', 0.6);
    expect(back.elR.y).toBeLessThan(0); // elbow drawn behind the body
    expect(out.haR.y).toBeGreaterThan(back.haR.y + 0.2);
  });
  it('an axe goes up two-handed over the head before it comes down', () => {
    const up = sw('axe', 0.35), down = sw('axe', 0.6);
    expect(up.haL.z).toBeGreaterThan(up.head.z); expect(up.haR.z).toBeGreaterThan(up.head.z);
    expect(down.haR.z).toBeLessThan(up.haR.z - 0.3);
  });
  it('a bat swings across, ending in front', () => { expect(sw('bat', 0.35).haR.z).toBeGreaterThan(sw('bat', 0.6).haR.z); });
});

describe('gait variations', () => {
  const cycle = (extra: Partial<PoseParams>) => { let fwdL = 0, fwdR = 0; for (let k = 0; k < 16; k++) { const j = pose({ ...NEUTRAL, amp: 0.85, phase: (k / 16) * Math.PI * 2, ...extra }); fwdL = Math.max(fwdL, j.ftL.y); fwdR = Math.max(fwdR, j.ftR.y); } return { fwdL, fwdR }; };
  it('an injured leg takes shorter steps than the sound one', () => { const g = cycle({ legHurt: 1 }); expect(g.fwdR).toBeLessThan(g.fwdL * 0.8); });
  it('a heavy pack bends the walker forward', () => { expect(pose({ ...NEUTRAL, carry: 1 }).head.y).toBeGreaterThan(pose(NEUTRAL).head.y + 0.01); });
});

describe('layered figures never fake a missing clip', () => {
  const all = (c: Clip) => c !== 'lunge';
  it('covers idle, walking, a bat swing, pistol aim and death', () => {
    expect(layeredGap(NEUTRAL, all)).toBeNull();
    expect(layeredGap({ ...NEUTRAL, amp: 0.85 }, all)).toBeNull();
    expect(layeredGap({ ...NEUTRAL, weapon: 'bat', swing: 0.4 }, all)).toBeNull();
    expect(layeredGap({ ...NEUTRAL, weapon: 'pistol', aim: 1 }, all)).toBeNull();
    expect(layeredGap({ ...NEUTRAL, death: 0.5, act: 'mouth', actW: 1 }, all)).toBeNull();
  });
  it('hands interactions, reloads and other weapons to the procedural rig', () => {
    expect(layeredGap({ ...NEUTRAL, act: 'mouth', actW: 1 }, all)).toBe('mouth pose');
    expect(layeredGap({ ...NEUTRAL, weapon: 'pistol', act: 'reload', actW: 1 }, all)).toBe('reload pose');
    expect(layeredGap({ ...NEUTRAL, weapon: 'knife', swing: 0.4 }, all)).toBe('knife attack');
    expect(layeredGap({ ...NEUTRAL, weapon: 'none', swing: 0.4 }, all)).toBe('unarmed attack');
    expect(layeredGap({ ...NEUTRAL, weapon: 'bat', swing: 0.4 }, (c) => c !== 'swing')).toBe('bat attack');
    expect(layeredGap({ ...NEUTRAL, limp: true }, all)).toBe('hanging arm');
    expect(layeredGap({ ...NEUTRAL, legHurt: 1, amp: 0.85 }, all)).toBe('limp');
    expect(layeredGap({ ...NEUTRAL, kind: 'zombie', limp: true, amp: 0.5 }, all)).toBeNull(); // decayed infected keep their Blender clips
  });
});

describe('eight directions without flicker', () => {
  const dir = (deg: number) => { const w = screenDirToWorld(Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)); return [w.x, w.y] as const; };
  it('maps the eight screen directions to octants', () => { for (let o = 0; o < 8; o++) expect(octant(...dir(o * 45))).toBe(o); });
  it('holds an octant while the facing wobbles across a boundary, and turns on a clear change', () => {
    let held = holdOctant(-1, ...dir(20)); expect(held).toBe(0);
    for (const d of [24, 21, 26, 23, 27]) { held = holdOctant(held, ...dir(d)); expect(held).toBe(0); }
    held = holdOctant(held, ...dir(40)); expect(held).toBe(1);
  });
});
