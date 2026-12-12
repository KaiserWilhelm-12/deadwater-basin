import { describe, expect, it } from 'vitest';
import { Animator, AnimInput, swingOf } from '../src/anim/driver';
import { NEUTRAL, pose, PoseParams } from '../src/anim/pose';
import { octant, sector } from '../src/anim/driver';
import { Clip, holdOctant, holdSector, pickClip } from '../src/anim/sprites';
import { HUMAN_CLIPS } from '../src/anim/clips';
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
  it('eating brings a hand to the mouth', () => { const j = at('mouth'), mouth = { x: j.head.x, y: j.head.y + 0.04, z: j.head.z - 0.035 }; expect(dist(j.haR, mouth)).toBeLessThan(0.06); }); // turned in to the midline, not held beside the head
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

describe('figures never fake a missing clip', () => {
  const OLD: Clip[] = ['idle', 'walk', 'swing', 'aim', 'fire', 'hit', 'death']; // the clips the first layered atlases held
  const old = (c: Clip) => (OLD.includes(c) ? 4 : 0), full = (c: Clip) => (c in HUMAN_CLIPS ? HUMAN_CLIPS[c].n : 0);
  const gap = (p: Partial<PoseParams>, len: (c: Clip) => number) => pickClip({ ...NEUTRAL, ...p }, len).gap;
  it('covers idle, walking, a bat swing, pistol aim and death with either atlas', () => {
    for (const len of [old, full]) {
      for (const p of [{}, { amp: 0.85 }, { weapon: 'bat' as const, swing: 0.4 }, { weapon: 'pistol' as const, aim: 1 }, { death: 0.5, act: 'mouth' as const, actW: 1 }]) expect(gap(p, len)).toBeNull();
    }
  });
  const POSES: [Partial<PoseParams>, string, Clip][] = [
    [{ act: 'mouth', actW: 1 }, 'mouth pose', 'mouth'], [{ weapon: 'pistol', act: 'reload', actW: 1 }, 'reload pose', 'reload'],
    [{ weapon: 'knife', swing: 0.4 }, 'knife attack', 'stab'], [{ weapon: 'none', swing: 0.4 }, 'unarmed attack', 'stab'],
    [{ weapon: 'axe', swing: 0.4 }, 'axe attack', 'chop'], [{ weapon: 'crowbar', swing: 0.4 }, 'crowbar attack', 'swing'],
    [{ limp: true }, 'hanging arm', 'slingidle'], [{ limp: true, amp: 0.85 }, 'hanging arm', 'sling'], [{ legHurt: 1, amp: 0.85 }, 'limp', 'limp'],
  ];
  it('names the gap when the atlas lacks the clip, and shows the clip when it has it', () => {
    for (const [p, why, clip] of POSES) {
      expect(gap(p, (c) => (c === clip ? 0 : full(c))), why).toBe(why);
      expect(pickClip({ ...NEUTRAL, ...p }, full), why).toMatchObject({ clip, gap: null });
    }
    expect(gap({ weapon: 'crowbar', swing: 0.4 }, old)).toBeNull(); // the crowbar swings like the bat, whose clip the old atlases had
  });
  it('keeps decayed infected on their Blender clips', () => { expect(gap({ kind: 'zombie', limp: true, amp: 0.5 }, old)).toBeNull(); });
});

describe('eight directions without flicker', () => {
  const dir = (deg: number) => { const w = screenDirToWorld(Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)); return [w.x, w.y] as const; };
  it('maps the eight screen directions to octants', () => { for (let o = 0; o < 8; o++) expect(octant(...dir(o * 45))).toBe(o); });
  const world = (deg: number) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)] as const;
  it('holds an octant while the facing wobbles across a boundary, and turns on a clear change', () => {
    let held = holdOctant(-1, ...world(-26)); expect(held).toBe(0); // E is rendered at world -45 degrees, SE at 0: the boundary is -22.5
    for (const d of [-21, -24, -19, -23, -18]) { held = holdOctant(held, ...world(d)); expect(held).toBe(0); }
    held = holdOctant(held, ...world(-5)); expect(held).toBe(1);
  });
  it('picks the rendered heading nearest in world angle: driving along a world axis is mid-sector, not at an edge', () => {
    for (const d of [-15, -8, 0, 8, 15]) expect(octant(...world(d))).toBe(1); // the old screen-angle buckets flipped to E at -6 degrees
    for (const d of [-15, 0, 15]) expect(octant(...world(90 + d))).toBe(3);
  });
  it('gives each of the sixteen car headings its own frame, and holds one through a wobble', () => {
    for (let k = 0; k < 16; k++) expect(sector(...world(-45 + 22.5 * k), 16)).toBe(k);
    let held = holdSector(-1, ...world(-45 + 10), 16, 0.06); expect(held).toBe(0);
    held = holdSector(held, ...world(-45 + 13), 16, 0.06); expect(held).toBe(0); // past the 11.25 degree boundary, inside the margin
    held = holdSector(held, ...world(-45 + 16), 16, 0.06); expect(held).toBe(1);
  });
});
