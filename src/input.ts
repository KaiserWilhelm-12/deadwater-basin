import type { Vec } from './sim/iso';
import type { DriveInput } from './sim/vehicle';

export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 1.75;
const STICK_RADIUS = 60;
const SNEAK_SCALE = 0.4;

/** Touch/mouse/keyboard input. Left 45% of screen = floating joystick; two other fingers = pinch zoom. */
export class Input {
  /** Joystick vector in screen space, length 0..1. */
  stick: Vec = { x: 0, y: 0 };
  /** Joystick visual state (screen px) for the renderer. */
  stickView: { active: boolean; origin: Vec; knob: Vec } = { active: false, origin: { x: 0, y: 0 }, knob: { x: 0, y: 0 } };
  zoom = 0.8;
  private stickId: number | null = null;
  private pointers = new Map<number, Vec>();
  private pinchDist = 0;
  private keys = new Set<string>();
  /** True while attack is held (space or mouse button). Touch button sets `touchAttack`. */
  touchAttack = false;
  /** Touch sneak toggle: scales the stick to a quiet creep (Shift does the same on a keyboard). */
  sneakTouch = false;
  private mouseDown = false;
  /** Touch pedals while driving, set by the HUD buttons (each tracks its own finger). */
  pedals = { throttle: false, brake: false, handbrake: false };
  /** Called once per key press (for interact / item hotkeys). */
  onKey: (key: string) => void = () => {};

  get attackHeld(): boolean { return this.touchAttack || this.mouseDown || this.keys.has(' '); }

  constructor(private el: HTMLElement) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
    el.addEventListener('lostpointercapture', this.up);
    el.addEventListener('wheel', this.wheel, { passive: false });
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (!e.repeat) { if (k === 'x') this.sneakTouch = !this.sneakTouch; this.onKey(k); }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    // a finger or key that is down when the page loses focus never sends its 'up': release everything so the car does not run on
    window.addEventListener('blur', this.release);
    window.addEventListener('pagehide', this.release);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); });
  }

  /** Let go of every control: keys, stick, pedals, attack. */
  release = () => {
    this.keys.clear(); this.mouseDown = false; this.touchAttack = false;
    this.pedals = { throttle: false, brake: false, handbrake: false };
    this.stickId = null; this.stick = { x: 0, y: 0 }; this.stickView = { ...this.stickView, active: false }; this.pointers.clear();
  };

  /** Pedals and wheel while driving: the stick's sideways push steers (analog), the HUD pedals or W/S (arrows) accelerate and brake, Space is the handbrake. */
  drive(): DriveInput {
    const k = this.keys;
    const ks = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const sx = this.stick.x, steer = ks || Math.sign(sx) * Math.min(1, Math.abs(sx) / 0.85);
    return {
      steer, throttle: this.pedals.throttle || k.has('w') || k.has('arrowup') ? 1 : 0, brake: this.pedals.brake || k.has('s') || k.has('arrowdown') ? 1 : 0,
      handbrake: this.pedals.handbrake || k.has(' '),
    };
  }

  /** Combined stick + keyboard direction (call once per frame). */
  direction(): Vec {
    const k = this.keys;
    const kx = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const ky = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
    if (kx || ky) { const l = Math.hypot(kx, ky), m = k.has('shift') ? 1 : this.sneakTouch ? 0.3 : 0.6; return { x: (kx / l) * m, y: (ky / l) * m }; } // keys walk; Shift sprints; X (or the SNEAK button) creeps
    return this.sneakTouch ? { x: this.stick.x * SNEAK_SCALE, y: this.stick.y * SNEAK_SCALE } : this.stick;
  }

  private setZoom(z: number) { this.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)); }

  private down = (e: PointerEvent) => {
    this.el.setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse') { this.mouseDown = e.button === 0; return; } // mouse: click = attack, no joystick
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.stickId === null && e.clientX < window.innerWidth * 0.45) {
      this.stickId = e.pointerId;
      this.stickView = { active: true, origin: { x: e.clientX, y: e.clientY }, knob: { x: e.clientX, y: e.clientY } };
    } else this.pinchDist = this.otherDist();
  };

  private move = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerId === this.stickId) {
      const o = this.stickView.origin;
      let dx = e.clientX - o.x, dy = e.clientY - o.y;
      const l = Math.hypot(dx, dy);
      if (l > STICK_RADIUS) { dx = (dx / l) * STICK_RADIUS; dy = (dy / l) * STICK_RADIUS; }
      this.stickView.knob = { x: o.x + dx, y: o.y + dy };
      const m = Math.hypot(dx, dy) / STICK_RADIUS;
      // small dead zone so a resting thumb does not drift the player
      const r = m < 0.12 ? 0 : (m - 0.12) / 0.88; // remap past the dead zone so speed rises from zero, not from a jump
      this.stick = r === 0 ? { x: 0, y: 0 } : { x: (dx / STICK_RADIUS / m) * r, y: (dy / STICK_RADIUS / m) * r };
    } else {
      const d = this.otherDist();
      if (d > 0 && this.pinchDist > 0) this.setZoom(this.zoom * (d / this.pinchDist));
      this.pinchDist = d;
    }
  };

  private up = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { this.mouseDown = false; return; }
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    if (e.pointerId === this.stickId) {
      this.stickId = null; this.stick = { x: 0, y: 0 }; this.stickView = { ...this.stickView, active: false };
    }
    this.pinchDist = this.otherDist();
  };

  private wheel = (e: WheelEvent) => { e.preventDefault(); this.setZoom(this.zoom * Math.exp(-e.deltaY * 0.001)); };

  /** Distance between the first two non-stick pointers, else 0. */
  private otherDist(): number {
    const p = [...this.pointers].filter(([id]) => id !== this.stickId).map(([, v]) => v);
    return p.length >= 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
  }
}
