/** Procedural rig: a pose is joints in local 3D (x right, y forward, z up) in units of standing height, so 1 is the crown and 0 the soles. Pure maths, no rendering. */
export interface V3 { x: number; y: number; z: number }
export type WeaponKind = 'none' | 'bat' | 'pistol';

export interface PoseParams {
  kind: 'player' | 'zombie';
  phase: number;   // gait cycle, radians
  amp: number;     // gait amplitude: 0 standing, 0.5 sneak, 0.85 walk, 1.3 run
  crouch: number;  // 0..1
  lean: number;    // forward lean, can be negative
  aim: number;     // arms raised forward 0..1 (pistol ready / zombie reaching)
  swing: number;   // melee progress 0..1, -1 when not swinging
  recoil: number;  // 0..1 after a shot
  flinch: number;  // 0..1 hit reaction
  lunge: number;   // zombie windup progress 0..1, -1 when none
  death: number;   // 0..1 fall progress
  limp: boolean;   // right arm hangs useless (advanced decay)
  weapon: WeaponKind;
  t: number;       // seconds, for idle sway
}

export interface Joints {
  hips: V3; chest: V3; neck: V3; head: V3;
  shL: V3; shR: V3; elL: V3; elR: V3; haL: V3; haR: V3;
  hpL: V3; hpR: V3; knL: V3; knR: V3; ftL: V3; ftR: V3;
  tip: V3 | null; // weapon tip
}

export const NEUTRAL: PoseParams = {
  kind: 'player', phase: 0, amp: 0, crouch: 0, lean: 0, aim: 0, swing: -1, recoil: 0, flinch: 0, lunge: -1, death: 0, limp: false, weapon: 'none', t: 0,
};

// Adult proportions as fractions of standing height: hip joint 0.53, shoulders 0.82, head 1/7.7; elbows hang at the waist,
// fingertips (hand centre + 0.054) at mid-thigh.
const THIGH = 0.26, SHIN = 0.27, UPPER = 0.186, FORE = 0.19, HIP = 0.055, SHOULDER = 0.115;
/** Head height and width as fractions of standing height. */
export const HEAD_H = 0.13, HEAD_W = 0.089;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (u: number) => u * u * (3 - 2 * u);
const add = (a: V3, x: number, y: number, z: number): V3 => ({ x: a.x + x, y: a.y + y, z: a.z + z });
/** Limb segment in the forward/up plane; angle 0 = hanging down, +pi/2 = pointing forward. */
const seg = (o: V3, ang: number, len: number): V3 => add(o, 0, Math.sin(ang) * len, -Math.cos(ang) * len);

export function pose(p: PoseParams): Joints {
  const zombie = p.kind === 'zombie';
  const s = Math.sin(p.phase), c = Math.cos(p.phase);
  const amp = p.amp * (1 - p.death);

  // legs: swing + knee fold on the forward swing; crouch folds both
  let legL = 0.55 * amp * s + p.crouch * 0.5, legR = -0.55 * amp * s + p.crouch * 0.5;
  let bendL = 0.9 * amp * Math.max(0, c) + p.crouch * 1.0, bendR = 0.9 * amp * Math.max(0, -c) + p.crouch * 1.0;
  if (zombie) { legR *= 0.55; bendR = 0.1 + bendR * 0.3; } // dragging right leg
  const hipOff = (side: number): V3 => ({ x: side * HIP, y: 0, z: 0 });
  const footRel = (side: number, ang: number, bend: number) => {
    const o = hipOff(side), k = seg(o, ang, THIGH), f = seg(k, ang - bend, SHIN);
    return { k, f };
  };
  const lL = footRel(-1, legL, bendL), lR = footRel(1, legR, bendR);
  const hipZ = Math.max(-lL.f.z, -lR.f.z) + 0.02 * amp * Math.abs(s);

  // torso lean / flinch
  let lean = p.lean + (amp > 1 ? 0.2 : 0) + p.crouch * 0.15 - p.flinch * 0.2;
  if (zombie) lean += 0.18;
  let armAimL = 0, armAimR = 0, aim = p.aim, bendAim = 0.1;
  if (p.weapon === 'pistol') { armAimR = 1.55; armAimL = 1.35; aim = Math.max(aim, 0.6); }
  else if (zombie) { armAimL = armAimR = 1.4 + Math.sin(p.t * 3) * 0.06; bendAim = 0.25; }

  let armL = -0.5 * amp * s, armR = 0.5 * amp * s, armBend = 0.35 + 0.5 * amp;
  if (zombie) { armL += 0.5 + Math.sin(p.t * 1.7) * 0.05; armR += 0.5 + Math.sin(p.t * 1.9 + 1) * 0.05; armBend = 0.5; }
  armL = lerp(armL, armAimL, aim); armR = lerp(armR, armAimR, aim); armBend = lerp(armBend, bendAim, aim);
  let bendL2 = armBend, bendR2 = armBend;

  if (p.swing >= 0) { // windup (0-.35) -> strike (.35-.6) -> recover
    const u = p.swing;
    const rest = armR;
    if (u < 0.35) { const k = ease(u / 0.35); armR = lerp(rest, 2.9, k); lean -= 0.1 * k; bendR2 = 0.4; }
    else if (u < 0.6) { const k = (u - 0.35) / 0.25; armR = lerp(2.9, 1.1, k); lean += 0.25 * k - 0.1 * (1 - k); bendR2 = 0.15; }
    else { const k = (u - 0.6) / 0.4; armR = lerp(1.1, rest, ease(k)); lean += 0.25 * (1 - k); bendR2 = lerp(0.15, armBend, k); }
    armL = lerp(armL, 1.2, Math.sin(Math.PI * u) * 0.7);
  }
  if (p.lunge >= 0) { // zombie: rear back and reach up, then throw itself forward
    const l = p.lunge;
    const a = l < 0.7 ? lerp(1.4, 2.4, ease(l / 0.7)) : lerp(2.4, 1.4, (l - 0.7) / 0.3);
    armL = armR = a; bendL2 = bendR2 = 0.2;
    lean = l < 0.7 ? lerp(lean, -0.15, l / 0.7) : lerp(-0.15, 0.45, (l - 0.7) / 0.3);
  }
  if (p.recoil > 0) { armR += p.recoil * 0.4; armL += p.recoil * 0.4; lean -= p.recoil * 0.1; }
  if (p.flinch > 0) { armL += 0.8 * p.flinch; armR += 0.8 * p.flinch; }
  if (zombie && p.limp) { armR = 0.1; bendR2 = 0.2; }
  if (p.death > 0) { armL = lerp(armL, 0.05, p.death); armR = lerp(armR, 0.05, p.death); lean = lerp(lean, 0, p.death); }

  const hips: V3 = { x: 0, y: 0, z: hipZ };
  const chest = add(hips, 0, lean * 0.14 - p.flinch * 0.08, 0.31 - lean * 0.04 - p.crouch * 0.04 + 0.004 * Math.sin(p.t * 2.2));
  const neck = add(chest, 0, lean * 0.06, 0.05);
  const head = add(neck, zombie ? 0.03 : 0, 0.015 + lean * 0.04 - p.flinch * 0.06, 0.045); // centre 0.935: crown at 1, chin at 0.87
  const shL = add(chest, -SHOULDER, 0, -0.02), shR = add(chest, SHOULDER, 0, -0.02);
  const elL = seg(shL, armL, UPPER), elR = seg(shR, armR, UPPER);
  const haL = seg(elL, armL + bendL2, FORE), haR = seg(elR, armR + bendR2, FORE);
  const hpL = add(hips, -HIP, 0, 0), hpR = add(hips, HIP, 0, 0);
  const abs = (v: V3, h: V3): V3 => ({ x: v.x + h.x, y: v.y + h.y, z: v.z + hipZ });
  const kL = abs(lL.k, { x: 0, y: 0, z: 0 }), kR = abs(lR.k, { x: 0, y: 0, z: 0 });
  const fL = abs(lL.f, { x: 0, y: 0, z: 0 }), fR = abs(lR.f, { x: 0, y: 0, z: 0 });

  let tip: V3 | null = null;
  if (p.weapon === 'bat' || p.weapon === 'pistol') {
    const d = { x: haR.x - elR.x, y: haR.y - elR.y, z: haR.z - elR.z }, l = Math.hypot(d.x, d.y, d.z) || 1;
    const len = p.weapon === 'bat' ? 0.47 : 0.1; // an 0.84 m bat beyond the hand; a pistol's barrel
    tip = { x: haR.x + (d.x / l) * len, y: haR.y + (d.y / l) * len, z: haR.z + (d.z / l) * len };
  }
  const out: Joints = { hips, chest, neck, head, shL, shR, elL, elR, haL, haR, hpL, hpR, knL: kL, knR: kR, ftL: fL, ftR: fR, tip };
  return p.death > 0 ? fall(out, p.death) : out;
}

/** Topple backwards about the feet: all joints end near the ground at death=1. */
function fall(j: Joints, d: number): Joints {
  const th = d * (Math.PI / 2) * 0.99, cs = Math.cos(th), sn = Math.sin(th);
  const rot = (v: V3): V3 => ({ x: v.x, y: v.y * cs - v.z * sn, z: Math.max(0.03, v.y * sn + v.z * cs + 0.06 * d) });
  const r = {} as Joints;
  for (const k of Object.keys(j) as (keyof Joints)[]) { const v = j[k]; (r as unknown as Record<string, V3 | null>)[k] = v ? rot(v) : null; }
  return r;
}
