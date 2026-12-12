/** Procedural rig: a pose is joints in local 3D (x right, y forward, z up) in units of standing height, so 1 is the crown and 0 the soles. Pure maths, no rendering. */
export interface V3 { x: number; y: number; z: number }
export type WeaponKind = 'none' | 'bat' | 'pistol' | 'knife' | 'axe' | 'crowbar';
/** Interaction families the timed actions map onto (anim/driver.ts ACT_POSE): eating and drinking, kneeling work,
 * bench work at waist height, reaching into furniture, reloading a pistol, climbing into a car. */
export type ActPose = 'mouth' | 'kneel' | 'bench' | 'reach' | 'reload' | 'enter';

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
  limp: boolean;   // right arm hangs useless (advanced decay, or a broken arm)
  weapon: WeaponKind;
  act: ActPose | null; // the interaction under way (or fading out)
  actW: number;    // how far the body has blended into it, 0..1
  actK: number;    // its progress, 0..1
  carry: number;   // overloaded pack 0..1: lean in, shorter arm swing
  legHurt: number; // injured right leg 0..1: favours it, dips on it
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
  act: null, actW: 0, actK: 0, carry: 0, legHurt: 0,
};

interface ActTarget { aL: number; aR: number; bL: number; bR: number; lean: number; crouch: number; inL?: number; inR?: number }
/** Arm angles (0 hanging, pi/2 forward), elbow bends, lean, crouch and how far each arm turns in toward the body's midline
 * (radians about the vertical at the shoulder) for an interaction; `t` animates the hands. */
function actTarget(a: ActPose, k: number, t: number): ActTarget {
  const wob = Math.sin(t * 7);
  switch (a) {
    case 'mouth': return { aR: 0.95 + 0.1 * Math.max(0, wob), bR: 2.45, aL: 0.85, bL: 1.1, lean: 0.04, crouch: 0, inR: 0.95, inL: 0.55 }; // hand brought in to the mouth in bites; the other holds the food in front
    case 'kneel': return { aL: 0.85 + 0.12 * wob, aR: 0.95 - 0.12 * wob, bL: 0.5, bR: 0.5, lean: 0.45, crouch: 1.6, inL: 0.25, inR: 0.25 }; // a deep squat over the work, feet under the hips
    case 'bench': return { aL: 0.55 + 0.1 * wob, aR: 0.6 - 0.12 * wob, bL: 1.0, bR: 0.95, lean: 0.18, crouch: 0, inL: 0.35, inR: 0.35 }; // hands working together at waist height
    case 'reach': return { aL: 1.35 + 0.08 * wob, aR: 1.3 - 0.08 * wob, bL: 0.25, bR: 0.25, lean: 0.22, crouch: 0.15, inL: 0.15, inR: 0.15 };
    case 'reload': return { aL: 0.45, aR: 0.5, bL: 1.25 + 0.2 * Math.sin(k * Math.PI * 3), bR: 1.15, lean: 0.05, crouch: 0, inL: 0.7, inR: 0.6 }; // both hands meet on the pistol in front of the chest: magazine out, in, slide
    case 'enter': { const u = Math.sin(Math.PI * k); return { aR: 1.25, bR: 0.2, aL: 0.4, bL: 0.4, lean: 0.25 * u, crouch: 0.4 * u }; } // reach for the door, duck in
  }
}

// Adult proportions as fractions of standing height: hip joint 0.53, shoulders 0.82, head 1/7.7; elbows hang at the waist,
// fingertips (hand centre + 0.054) at mid-thigh.
const THIGH = 0.26, SHIN = 0.27, UPPER = 0.186, FORE = 0.19, HIP = 0.055, SHOULDER = 0.115;
/** Head height and width as fractions of standing height. */
export const HEAD_H = 0.13, HEAD_W = 0.089;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** How far each weapon reaches beyond the hand, in standing heights (a 0.84 m bat, a 0.2 m blade, a pistol's barrel). */
export const WEAPON_LEN: Record<Exclude<WeaponKind, 'none'>, number> = { bat: 0.47, crowbar: 0.42, axe: 0.45, knife: 0.12, pistol: 0.1 };
const ease = (u: number) => u * u * (3 - 2 * u);
const add = (a: V3, x: number, y: number, z: number): V3 => ({ x: a.x + x, y: a.y + y, z: a.z + z });
/** Limb segment in the forward/up plane; angle 0 = hanging down, +pi/2 = pointing forward. */
const seg = (o: V3, ang: number, len: number): V3 => add(o, 0, Math.sin(ang) * len, -Math.cos(ang) * len);

/** Joint angles of a pose (0 = limb hanging, +pi/2 = pointing forward), lean, crouch and hip height: the stage the
 * Blender renderer reads too (blender/pose_frames.mjs), so the rendered clips and this rig move the same way. */
export interface Angles { legL: number; legR: number; bendL: number; bendR: number; armL: number; armR: number; elbL: number; elbR: number; inL: number; inR: number; lean: number; crouch: number; hipZ: number; held: boolean }
export function angles(p: PoseParams): Angles {
  const zombie = p.kind === 'zombie';
  const s = Math.sin(p.phase), c = Math.cos(p.phase);
  const amp = p.amp * (1 - p.death);
  const act = p.act && p.actW > 0 ? actTarget(p.act, p.actK, p.t) : null, aw = act ? p.actW : 0;
  const crouch = lerp(p.crouch, act ? act.crouch : 0, aw), hurt = p.legHurt;

  // legs: swing + knee fold on the forward swing; crouch folds both
  let legL = 0.55 * amp * s + crouch * 0.5, legR = -0.55 * amp * s + crouch * 0.5;
  let bendL = 0.9 * amp * Math.max(0, c) + crouch * 1.0, bendR = 0.9 * amp * Math.max(0, -c) + crouch * 1.0;
  if (zombie) { legR *= 0.55; bendR = 0.1 + bendR * 0.3; } // dragging right leg
  else if (hurt > 0) { legR *= 1 - 0.45 * hurt; bendR *= 1 - 0.6 * hurt; } // favours the injured leg: short, stiff steps
  const hipOff = (side: number): V3 => ({ x: side * HIP, y: 0, z: 0 });
  const footRel = (side: number, ang: number, bend: number) => {
    const o = hipOff(side), k = seg(o, ang, THIGH), f = seg(k, ang - bend, SHIN);
    return { k, f };
  };
  const lL = footRel(-1, legL, bendL), lR = footRel(1, legR, bendR);
  const hipZ = Math.max(-lL.f.z, -lR.f.z) + 0.02 * amp * Math.abs(s) - 0.02 * hurt * amp * Math.max(0, -s); // dips when weight is on the bad leg

  // torso lean / flinch
  let lean = p.lean + (amp > 1 ? 0.2 : 0) + crouch * 0.15 - p.flinch * 0.2 + 0.12 * p.carry + 0.05 * hurt;
  if (zombie) lean += 0.18;
  let armAimL = 0, armAimR = 0, aim = p.aim, bendAim = 0.1;
  if (p.weapon === 'pistol') { armAimR = 1.55; armAimL = 1.35; aim = Math.max(aim, 0.6); }
  else if (zombie) { armAimL = armAimR = 1.4 + Math.sin(p.t * 3) * 0.06; bendAim = 0.25; }

  let armL = -0.5 * amp * s * (1 - 0.5 * p.carry), armR = 0.5 * amp * s * (1 - 0.5 * p.carry), armBend = 0.35 + 0.5 * amp + 0.2 * p.carry; // a heavy pack pins the arms
  if (zombie) { armL += 0.5 + Math.sin(p.t * 1.7) * 0.05; armR += 0.5 + Math.sin(p.t * 1.9 + 1) * 0.05; armBend = 0.5; }
  armL = lerp(armL, armAimL, aim); armR = lerp(armR, armAimR, aim); armBend = lerp(armBend, bendAim, aim);
  let bendL2 = armBend, bendR2 = armBend;

  if (p.swing >= 0) { // windup (0-.35) -> strike (.35-.6) -> recover; the sim decides the hit as the strike begins
    const u = p.swing, rest = armR, wk = p.weapon;
    if (wk === 'knife' || wk === 'none') { // stab or jab: draw the arm back, drive it straight out
      if (u < 0.35) { const k = ease(u / 0.35); armR = lerp(rest, -0.25, k); bendR2 = lerp(armBend, 1.7, k); lean -= 0.06 * k; }
      else if (u < 0.6) { const k = (u - 0.35) / 0.25; armR = lerp(-0.25, 1.55, k); bendR2 = lerp(1.7, 0.05, k); lean += 0.2 * k; }
      else { const k = (u - 0.6) / 0.4; armR = lerp(1.55, rest, ease(k)); bendR2 = lerp(0.05, armBend, k); lean += 0.2 * (1 - k); }
      armL = lerp(armL, 0.9, Math.sin(Math.PI * u) * 0.6); bendL2 = lerp(bendL2, 1.4, Math.sin(Math.PI * u)); // guard hand up
    } else if (wk === 'axe') { // two hands, high over the shoulder, chopped down through the target
      if (u < 0.35) { const k = ease(u / 0.35); armR = lerp(rest, 3.0, k); armL = lerp(armL, 2.8, k); lean -= 0.15 * k; bendR2 = bendL2 = 0.35; }
      else if (u < 0.6) { const k = (u - 0.35) / 0.25; armR = lerp(3.0, 0.8, k); armL = lerp(2.8, 0.75, k); lean += 0.4 * k - 0.15 * (1 - k); bendR2 = bendL2 = 0.1; }
      else { const k = (u - 0.6) / 0.4; armR = lerp(0.8, rest, ease(k)); armL = lerp(0.75, rest, ease(k)); lean += 0.4 * (1 - k); bendR2 = bendL2 = lerp(0.1, armBend, k); }
    } else { // bat, crowbar: a big swing across the body, the off hand following
      if (u < 0.35) { const k = ease(u / 0.35); armR = lerp(rest, 2.9, k); lean -= 0.1 * k; bendR2 = 0.4; }
      else if (u < 0.6) { const k = (u - 0.35) / 0.25; armR = lerp(2.9, 1.1, k); lean += 0.25 * k - 0.1 * (1 - k); bendR2 = 0.15; }
      else { const k = (u - 0.6) / 0.4; armR = lerp(1.1, rest, ease(k)); lean += 0.25 * (1 - k); bendR2 = lerp(0.15, armBend, k); }
      armL = lerp(armL, 1.2, Math.sin(Math.PI * u) * 0.7);
    }
  }
  if (p.lunge >= 0) { // zombie: rear back and reach up, then throw itself forward
    const l = p.lunge;
    const a = l < 0.7 ? lerp(1.4, 2.4, ease(l / 0.7)) : lerp(2.4, 1.4, (l - 0.7) / 0.3);
    armL = armR = a; bendL2 = bendR2 = 0.2;
    lean = l < 0.7 ? lerp(lean, -0.15, l / 0.7) : lerp(-0.15, 0.45, (l - 0.7) / 0.3);
  }
  if (p.recoil > 0) { armR += p.recoil * 0.4; armL += p.recoil * 0.4; lean -= p.recoil * 0.1; }
  if (p.flinch > 0) { armL += 0.8 * p.flinch; armR += 0.8 * p.flinch; }
  if (p.limp && (zombie || p.swing < 0)) { armR = 0.1; bendR2 = 0.2; } // a broken arm hangs, except to swing
  if (act) { armL = lerp(armL, act.aL, aw); armR = lerp(armR, act.aR, aw); bendL2 = lerp(bendL2, act.bL, aw); bendR2 = lerp(bendR2, act.bR, aw); lean = lerp(lean, act.lean, aw); }
  if (p.death > 0) { armL = lerp(armL, 0.05, p.death); armR = lerp(armR, 0.05, p.death); lean = lerp(lean, 0, p.death); }
  const held = p.weapon !== 'none' && !(act && aw > 0.5 && p.act !== 'reload'); // weapon put away for hands-on work
  return { legL, legR, bendL, bendR, armL, armR, elbL: bendL2, elbR: bendR2, inL: (act?.inL ?? 0) * aw, inR: (act?.inR ?? 0) * aw, lean, crouch, hipZ, held };
}

export function pose(p: PoseParams): Joints {
  const zombie = p.kind === 'zombie';
  const { legL, legR, bendL, bendR, armL, armR, elbL: bendL2, elbR: bendR2, inL, inR, lean, crouch, hipZ, held } = angles(p);
  const hipOff = (side: number): V3 => ({ x: side * HIP, y: 0, z: 0 });
  const footRel = (side: number, ang: number, bend: number) => {
    const o = hipOff(side), k = seg(o, ang, THIGH), f = seg(k, ang - bend, SHIN);
    return { k, f };
  };
  const lL = footRel(-1, legL, bendL), lR = footRel(1, legR, bendR);

  const hips: V3 = { x: 0, y: 0, z: hipZ };
  const chest = add(hips, 0, lean * 0.14 - p.flinch * 0.08, 0.31 - lean * 0.04 - crouch * 0.04 + 0.004 * Math.sin(p.t * 2.2));
  const neck = add(chest, 0, lean * 0.06, 0.05);
  const head = add(neck, zombie ? 0.03 : 0, 0.015 + lean * 0.04 - p.flinch * 0.06, 0.045); // centre 0.935: crown at 1, chin at 0.87
  const shL = add(chest, -SHOULDER, 0, -0.02), shR = add(chest, SHOULDER, 0, -0.02);
  // each arm swings in the forward/up plane, then turns in about the vertical at its shoulder (the right arm toward -x)
  const turn = (sh: V3, v: V3, a: number): V3 => { const dx = v.x - sh.x, dy = v.y - sh.y, c = Math.cos(a), s2 = Math.sin(a); return { x: sh.x + dx * c - dy * s2, y: sh.y + dx * s2 + dy * c, z: v.z }; };
  const e0L = seg(shL, armL, UPPER), e0R = seg(shR, armR, UPPER);
  const elL = turn(shL, e0L, -inL), elR = turn(shR, e0R, inR);
  const haL = turn(shL, seg(e0L, armL + bendL2, FORE), -inL), haR = turn(shR, seg(e0R, armR + bendR2, FORE), inR);
  const hpL = add(hips, -HIP, 0, 0), hpR = add(hips, HIP, 0, 0);
  const abs = (v: V3, h: V3): V3 => ({ x: v.x + h.x, y: v.y + h.y, z: v.z + hipZ });
  const kL = abs(lL.k, { x: 0, y: 0, z: 0 }), kR = abs(lR.k, { x: 0, y: 0, z: 0 });
  const fL = abs(lL.f, { x: 0, y: 0, z: 0 }), fR = abs(lR.f, { x: 0, y: 0, z: 0 });

  let tip: V3 | null = null;
  if (held && p.weapon !== 'none') { // the check narrows the type for WEAPON_LEN
    const d = { x: haR.x - elR.x, y: haR.y - elR.y, z: haR.z - elR.z }, l = Math.hypot(d.x, d.y, d.z) || 1;
    const len = WEAPON_LEN[p.weapon];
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
