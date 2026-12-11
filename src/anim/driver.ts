import { gaitOf } from '../sim/gait';
import { TUNING } from '../sim/items';
import { PoseParams, WeaponKind } from './pose';

export interface AnimInput {
  moved: number;        // distance travelled since last update (tiles)
  fx: number; fy: number; // facing target (world)
  weapon: WeaponKind;
  dead: boolean;
  chase?: boolean;      // zombie hunting
  stun?: number;        // zombie hit stun seconds left
  wind?: number;        // zombie windup seconds left
}
type Trigger = 'swing' | 'shot' | 'hurt';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

/** Turns sim state + events into PoseParams. Pure (no Pixi). Phase advances with distance travelled, so feet do not slide. */
export class Animator {
  yaw = 0; phase = 0; amp = 0; crouch = 0; lean = 0; aim = 0;
  private speed = 0; private t = 0; private swingT = -1; private recoil = 0; private flinch = 0; private deathT = 0; private init = false;

  constructor(public kind: 'player' | 'zombie', private limp = false, private seed = 0) {}

  trigger(e: Trigger) {
    if (e === 'swing') this.swingT = 0;
    else if (e === 'shot') this.recoil = 1;
    else this.flinch = 1;
  }

  reset() { this.phase = 0; this.amp = 0; this.deathT = 0; this.swingT = -1; this.recoil = 0; this.flinch = 0; this.speed = 0; }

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
      ampT = n * 0.9; step = 0.4 * (0.85 + 0.3 * this.seed); // each infected has its own stride length aimT = i.chase ? 1 : 0.25; leanT = i.chase ? 0.1 : 0;
    }
    this.amp = approach(this.amp, ampT, 15, dt);
    this.crouch = approach(this.crouch, crouchT, 15, dt);
    this.lean = approach(this.lean, leanT, 15, dt);
    this.aim = approach(this.aim, aimT, 15, dt);
    if (i.moved > 0 && i.moved < 1) this.phase += (i.moved * Math.PI) / step; // distance-driven, not time-driven

    if (this.swingT >= 0) { this.swingT += dt / 0.45; if (this.swingT >= 1) this.swingT = -1; }
    this.recoil = Math.max(0, this.recoil - dt * 5);
    this.flinch = Math.max(0, this.flinch - dt * 4);
    const flinch = this.kind === 'zombie' ? Math.min(1, (i.stun ?? 0) / 0.3) : this.flinch;
    this.deathT = i.dead ? Math.min(1, this.deathT + dt / 0.6) : 0;
    const lunge = (i.wind ?? 0) > 0 ? 1 - (i.wind ?? 0) / TUNING.windup : -1;
    return {
      kind: this.kind, phase: this.phase, amp: this.amp, crouch: this.crouch, lean: this.lean, aim: this.aim,
      swing: this.swingT, recoil: this.recoil, flinch, lunge, death: this.deathT, limp: this.limp, weapon: i.weapon, t: this.t, seed: this.seed,
    };
  }
}

/** 0=E,1=SE,2=S,3=SW,4=W,5=NW,6=N,7=NE (screen octant of a world-space facing). */
export function octant(fx: number, fy: number): number {
  const sx = fx - fy, sy = (fx + fy) / 2; // screen direction (2:1 iso)
  const a = Math.atan2(sy, sx);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}
