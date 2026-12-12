import type { PoseParams, WeaponKind } from './pose';

/**
 * Every clip the Blender layers render, with its frames per direction and the pose of each frame. blender/pose_frames.mjs
 * turns this into joint angles for the renderer, and pickClip (sprites.ts) maps a live pose back onto these frames, so the
 * two cannot drift apart (tests/clips.test.ts checks the round trip). No runtime imports: Node runs this file as-is.
 */
export interface ClipSpec { n: number; at: (i: number, n: number) => Partial<PoseParams>; weapons?: WeaponKind[] }

/** Looping clips step on the game clock at 3 frames a second; frame i is rendered at the middle of its slot. */
export const LOOP_FPS = 3;
const loopT = (i: number) => (i + 0.5) / LOOP_FPS;
const mid = (i: number, n: number) => (i + 0.5) / n;
const gait = (i: number, n: number) => (i / n) * 2 * Math.PI;
const ease = (u: number) => u * u * (3 - 2 * u);
const HELD: WeaponKind[] = ['bat', 'crowbar', 'knife', 'axe', 'pistol'];
const MELEE = HELD.filter((w) => w !== 'pistol'); // standing with a pistol shows the aim clip instead

export const HUMAN_CLIPS: Record<string, ClipSpec> = {
  idle: { n: 4, at: (i) => ({ t: loopT(i) }), weapons: MELEE },
  walk: { n: 8, at: (i, n) => ({ phase: gait(i, n), amp: 1 }), weapons: HELD },
  sneak: { n: 8, at: (i, n) => ({ phase: gait(i, n), amp: 0.5, crouch: 0.6 }), weapons: HELD },
  hit: { n: 1, at: () => ({ flinch: 1 }), weapons: HELD },
  death: { n: 4, at: (i, n) => ({ death: ease(i / (n - 1)) }) },
  swing: { n: 6, at: (i, n) => ({ swing: i / (n - 0.4), weapon: 'bat' }), weapons: ['bat', 'crowbar'] }, // the crowbar swings like the bat
  stab: { n: 4, at: (i, n) => ({ swing: mid(i, n), weapon: 'knife' }), weapons: ['knife'] }, // bare fists jab the same way
  chop: { n: 5, at: (i, n) => ({ swing: mid(i, n), weapon: 'axe' }), weapons: ['axe'] },
  aim: { n: 1, at: () => ({ weapon: 'pistol' }), weapons: ['pistol'] },
  fire: { n: 1, at: () => ({ weapon: 'pistol', recoil: 1 }), weapons: ['pistol'] },
  reload: { n: 3, at: (i, n) => ({ weapon: 'pistol', act: 'reload', actW: 1, actK: mid(i, n) }), weapons: ['pistol'] },
  mouth: { n: 2, at: (i) => ({ act: 'mouth', actW: 1, actK: 0.5, t: loopT(i) }) },
  kneel: { n: 2, at: (i) => ({ act: 'kneel', actW: 1, actK: 0.5, t: loopT(i) }) },
  bench: { n: 2, at: (i) => ({ act: 'bench', actW: 1, actK: 0.5, t: loopT(i) }) },
  reach: { n: 2, at: (i) => ({ act: 'reach', actW: 1, actK: 0.5, t: loopT(i) }) },
  enter: { n: 3, at: (i, n) => ({ act: 'enter', actW: 1, actK: mid(i, n) }) },
  limp: { n: 8, at: (i, n) => ({ phase: gait(i, n), amp: 1, legHurt: 1 }), weapons: HELD },
  sling: { n: 8, at: (i, n) => ({ phase: gait(i, n), amp: 1, limp: true }), weapons: HELD }, // walking with a broken arm hanging
  slingidle: { n: 1, at: () => ({ limp: true }), weapons: MELEE },
};

/** The infected layers (body_infected, torn clothes, matted hair) are rendered only in these, with the infected rig. */
export const INFECTED_CLIPS: Record<string, ClipSpec> = {
  idle: { n: 4, at: (i) => ({ kind: 'zombie', aim: 0.25, t: loopT(i) }) },
  walk: { n: 8, at: (i, n) => ({ kind: 'zombie', phase: gait(i, n), amp: 0.9, aim: 0.25, t: i }) },
  chase: { n: 8, at: (i, n) => ({ kind: 'zombie', phase: gait(i, n), amp: 0.9, aim: 1, lean: 0.1, t: i }) },
  lunge: { n: 5, at: (i, n) => ({ kind: 'zombie', aim: 1, lunge: mid(i, n) }) },
  hit: { n: 1, at: () => ({ kind: 'zombie', aim: 0.25, flinch: 1 }) },
  death: { n: 4, at: (i, n) => ({ kind: 'zombie', death: ease(i / (n - 1)) }) },
};
