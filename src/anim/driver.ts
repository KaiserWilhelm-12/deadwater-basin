import { gaitOf } from '../sim/gait';
import { TUNING } from '../sim/items';
import type { ActKind } from '../sim/action';
import { ActPose, PoseParams, WeaponKind } from './pose';

export interface AnimInput {
  moved: number;        // distance travelled since last update (tiles)
  fx: number; fy: number; // facing target (world)
  weapon: WeaponKind;
  dead: boolean;
  chase?: boolean;      // zombie hunting
  stun?: number;        // zombie hit stun seconds left
  wind?: number;        // zombie windup seconds left
  /** The sim's attack under way (sim/combat.ts): its phase lengths time the swing, so the strike frame is the frame the hit is decided. */
  atk?: { t: number; wind: number; active: number; recover: number } | null;
  /** The timed action under way and its progress. */
  act?: { kind: ActKind; k: number } | null;
  carry?: number; legHurt?: number; armHurt?: boolean;
}
/** Which pose family each timed action plays. */
export const ACT_POSE: Record<ActKind, ActPose> = {
  eat: 'mouth', drink: 'mouth', pills: 'mouth', bandage: 'kneel', splint: 'kneel', plant: 'kneel', forage: 'kneel', repair: 'kneel',
  craft: 'bench', cook: 'bench', build: 'bench', place: 'bench', search: 'reach', refuel: 'reach', tap: 'reach', fish: 'reach',
  reload: 'reload', enter: 'enter',
};
/** Swing progress (pose.ts: windup to 0.35, strike to 0.6, recovery to 1) for the sim's attack clock. */
export function swingOf(a: { t: number; wind: number; active: number; recover: number }): number {
  if (a.t < a.wind) return (0.35 * a.t) / a.wind;
  if (a.t < a.wind + a.active) return 0.35 + (0.25 * (a.t - a.wind)) / a.active;
  return Math.min(1, 0.6 + (0.4 * (a.t - a.wind - a.active)) / a.recover);
}
type Trigger = 'swing' | 'shot' | 'hurt';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

/** Turns sim state + events into PoseParams. Pure (no Pixi). Phase advances with distance travelled, so feet do not slide. */
export class Animator {
  yaw = 0; phase = 0; amp = 0; crouch = 0; lean = 0; aim = 0;
  private speed = 0; private t = 0; private swingT = -1; private recoil = 0; private flinch = 0; private deathT = 0; private init = false;
  private actW = 0; private actPose: ActPose | null = null; private actK = 0; private carry = 0; private hurt = 0;

  constructor(public kind: 'player' | 'zombie', private limp = false) {}

  trigger(e: Trigger) {
    if (e === 'swing') this.swingT = 0;
    else if (e === 'shot') this.recoil = 1;
    else this.flinch = 1;
  }

  reset() { this.phase = 0; this.amp = 0; this.deathT = 0; this.swingT = -1; this.recoil = 0; this.flinch = 0; this.speed = 0; this.actW = 0; this.actPose = null; }

  update(dt: number, i: AnimInput): PoseParams {
    this.t += dt;
    const target = Math.atan2(i.fy, i.fx);
    if (!this.init) { this.yaw = target; this.init = true; }
    this.yaw += wrap(target - this.yaw) * (1 - Math.exp(-14 * dt));
    this.speed = approach(this.speed, dt > 0 ? i.moved / dt : 0, 12, dt);

    let ampT = 0, crouchT = 0, leanT = 0, aimT = 0, step = 0.5;
    if (this.kind === 'player') {
      const g = gaitOf(this.speed / TUNING.playerSpeed);
      ampT = g === 'stand' ? 0 : g === 'sneak' ? 0.5 : g === 'walk' ? 0.85 : 1.3;
      crouchT = g === 'sneak' ? 0.6 : 0;
      leanT = g === 'run' ? 0.1 : 0;
      step = g === 'sneak' ? 0.35 : g === 'walk' ? 0.5 : 0.75;
      aimT = i.weapon === 'pistol' ? 0.6 : 0;
    } else {
      const n = Math.min(1, this.speed / TUNING.speedChase);
      ampT = n * 0.9; step = 0.4; aimT = i.chase ? 1 : 0.25; leanT = i.chase ? 0.1 : 0;
    }
    this.amp = approach(this.amp, ampT, 15, dt);
    this.crouch = approach(this.crouch, crouchT, 15, dt);
    this.lean = approach(this.lean, leanT, 15, dt);
    this.aim = approach(this.aim, aimT, 15, dt);
    if (i.moved > 0 && i.moved < 1) this.phase += (i.moved * Math.PI) / step; // distance-driven, not time-driven

    if (i.atk !== undefined) this.swingT = i.atk && i.weapon !== 'pistol' ? swingOf(i.atk) : -1; // sim-timed; gone (finished or knocked out of it) means no swing
    else if (this.swingT >= 0) { this.swingT += dt / 0.45; if (this.swingT >= 1) this.swingT = -1; } // event-timed (allies, the gallery)
    if (i.atk && i.weapon === 'pistol') this.aim = Math.max(this.aim, Math.min(1, i.atk.t / Math.max(0.01, i.atk.wind))); // snap up to aim before the shot
    if (i.act) { this.actPose = ACT_POSE[i.act.kind]; this.actK = i.act.k; }
    this.actW = approach(this.actW, i.act ? 1 : 0, 12, dt); // blend in; on finish or interruption blend back out
    if (this.actW < 0.02 && !i.act) this.actPose = null;
    this.carry = approach(this.carry, i.carry ?? 0, 4, dt); this.hurt = approach(this.hurt, i.legHurt ?? 0, 4, dt);
    this.recoil = Math.max(0, this.recoil - dt * 5);
    this.flinch = Math.max(0, this.flinch - dt * 4);
    const flinch = this.kind === 'zombie' ? Math.min(1, (i.stun ?? 0) / 0.3) : this.flinch;
    this.deathT = i.dead ? Math.min(1, this.deathT + dt / 0.6) : 0;
    const lunge = (i.wind ?? 0) > 0 ? 1 - (i.wind ?? 0) / TUNING.windup : -1;
    return {
      kind: this.kind, phase: this.phase, amp: this.amp, crouch: this.crouch, lean: this.lean, aim: this.aim,
      swing: this.swingT, recoil: this.recoil, flinch, lunge, death: this.deathT, limp: this.limp || !!i.armHurt, weapon: i.weapon, t: this.t,
      act: this.actPose, actW: this.actPose ? this.actW : 0, actK: this.actK, carry: this.carry, legHurt: this.hurt,
    };
  }
}

/** World angle of a facing, turned so 0 is screen east (world -45 degrees): rendered heading k of n faces k * 2pi/n from there. */
export const headingAngle = (fx: number, fy: number) => Math.atan2(fy, fx) + Math.PI / 4;
/**
 * The nearest of n rendered headings (sprites are rendered at evenly spaced world headings, which the 2:1 projection spaces
 * unevenly on screen, so the choice is made in world angle). For n = 8: 0=E,1=SE,2=S,3=SW,4=W,5=NW,6=N,7=NE.
 */
export function sector(fx: number, fy: number, n: number): number {
  return ((Math.round(headingAngle(fx, fy) / ((2 * Math.PI) / n)) % n) + n) % n;
}
export const octant = (fx: number, fy: number): number => sector(fx, fy, 8);
