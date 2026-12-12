import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { mix, shade } from '../palette';
import { Look } from './look';
import { HEAD_H, HEAD_W, Joints, pose, PoseParams, V3, WeaponKind } from './pose';
import { ADULT_M, PX_M, PX_UP, SHADOW, STAND_M } from './scale';
let capsuleTex: Texture | null = null, circleTex: Texture | null = null;

function textures() {
  if (capsuleTex && circleTex) return { capsuleTex, circleTex };
  const mk = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d')!; draw(c); return Texture.from(cv);
  };
  capsuleTex = mk(32, 64, (c) => { // white fill, dark rim baked in: tint colours the fill, the rim stays dark for figure-ground contrast
    c.fillStyle = '#2a2a2a'; c.beginPath(); c.roundRect(0, 0, 32, 64, 16); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(3, 3, 26, 58, 13); c.fill();
  });
  circleTex = mk(32, 32, (c) => {
    c.fillStyle = '#2a2a2a'; c.beginPath(); c.arc(16, 16, 16, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(16, 16, 13, 0, 7); c.fill();
  });
  return { capsuleTex, circleTex };
}

interface Pt { x: number; y: number; d: number }
const WEAPON_TINT: Record<WeaponKind, number> = { none: 0, bat: 0x8a6a3c, crowbar: 0x3e4a58, axe: 0x7a5a34, knife: 0xb8bcc0, pistol: 0x1c1c1c };

/** A character drawn from ~25 tinted sprites, posed by `pose()` and projected to 2:1 iso at the shared world scale (anim/scale.ts),
 * so it stands as tall as the layered figure it stands in for. Feet sit at the container origin. */
export class Puppet {
  readonly container = new Container();
  private parts: Record<string, Sprite> = {};
  private look: Look;
  private skin: number;
  /** Standing height in metres. */
  readonly heightM: number;

  constructor(look: Look, shadow = true) {
    this.look = look;
    const { capsuleTex: cap, circleTex: cir } = textures();
    this.container.sortableChildren = true;
    this.heightM = (look.sex ? STAND_M[look.sex] : ADULT_M) * look.height;
    if (shadow) { const g = new Graphics().ellipse(0, 0, SHADOW.rx * look.girth, SHADOW.ry).fill({ color: 0x000000, alpha: 0.35 }); g.zIndex = -1e6; this.container.addChild(g); }
    const skin = look.decay === 0 ? look.skin : look.decay === 1 ? mix(look.skin, 0x6f8a5a, 0.4) : mix(look.skin, 0x2f3a2a, 0.65);
    this.skin = skin;
    const o = look.outfit;
    const wear = look.decay === 0 ? 1 : look.decay === 1 ? 0.85 : 0.68; // tattered, stained clothes as decay advances
    const sleeve = o === 'scrubs' ? skin : shade(look.shirt, wear);
    const add = (name: string, tex: Texture, tint: number, alpha = 1) => {
      const s = new Sprite(tex); s.anchor.set(0.5, tex === cap ? 0 : 0.5); s.tint = tint; s.alpha = alpha;
      this.parts[name] = s; this.container.addChild(s); return s;
    };
    for (const n of ['thL', 'thR', 'shL', 'shR']) add(n, cap, look.pants);
    for (const n of ['bootL', 'bootR']) add(n, cir, look.shoes);
    add('torso', cap, shade(look.shirt, wear));
    if (o === 'plaid' || o === 'vest') add('over', cap, look.shirt2, o === 'plaid' ? 0.55 : 0.95);
    if (o === 'apron') add('over', cap, look.shirt2, 0.95);
    if (o === 'slicker' || o === 'coat') add('hem', cap, shade(look.shirt, 0.75));
    for (const n of ['uaL', 'uaR']) add(n, cap, shade(look.shirt, wear));
    for (const n of ['faL', 'faR']) add(n, cap, sleeve);
    for (const n of ['haL', 'haR']) add(n, cir, skin);
    add('head', cir, skin);
    add('face', cir, shade(skin, 0.55));
    if (look.hair !== null && look.headgear !== 'hairnet') add('hair', cir, look.hair);
    if (look.beard) add('beard', cir, look.hair ?? 0x3a3a3a);
    if (look.mask) add('mask', cir, 0xdbe9ee);
    if (look.headgear !== 'none') {
      add('hat', cir, look.hatColor);
      if (['hardhat', 'souwester', 'cap'].includes(look.headgear)) add('brim', cir, shade(look.hatColor, 0.8));
    }
    if (look.decay >= 1) { add('wound1', cir, 0x6a1f1c, 0.9); add('wound2', cir, 0x3d1a18, 0.85); }
    add('weapon', cap, 0x8a6a3c);
    this.parts.weapon.visible = false;
  }

  update(p: PoseParams, fx: number, fy: number) {
    const j: Joints = pose(p);
    const l = this.look, girth = l.girth, H = this.heightM;
    const fl = Math.hypot(fx, fy) || 1, F = { x: fx / fl, y: fy / fl }, R = { x: -F.y, y: F.x };
    const pr = (v: V3): Pt => { // pose units (fractions of height) -> metres on the ground -> iso px
      const dx = (F.x * v.y + R.x * v.x * girth) * H, dy = (F.y * v.y + R.y * v.x * girth) * H;
      return { x: (dx - dy) * 32, y: (dx + dy) * 16 - v.z * H * PX_UP, d: dx + dy };
    };
    const P = {} as Record<keyof Joints, Pt>;
    for (const k of Object.keys(j) as (keyof Joints)[]) { const v = j[k]; if (v) P[k] = pr(v); }
    /** A limb capsule `wm` metres thick from a to b. */
    const seg = (name: string, a: Pt, b: Pt, wm: number, bias = 0) => {
      const s = this.parts[name]; if (!s) return;
      const dx = b.x - a.x, dy = b.y - a.y;
      s.position.set(a.x, a.y); s.rotation = Math.atan2(-dx, dy);
      s.scale.set((wm * PX_M * girth) / 32, Math.max(1, Math.hypot(dx, dy)) / 64);
      s.zIndex = ((a.d + b.d) / 2) * 1000 + bias;
    };
    const dot = (name: string, at: Pt, diam: number, bias = 0, sy = 1) => {
      const s = this.parts[name]; if (!s) return;
      s.position.set(at.x, at.y); s.scale.set(diam / 32, (diam * sy) / 32); s.zIndex = at.d * 1000 + bias;
    };
    const m = (metres: number) => metres * PX_M; // a width in px
    seg('thL', P.hpL, P.knL, 0.17); seg('shL', P.knL, P.ftL, 0.13); seg('thR', P.hpR, P.knR, 0.17); seg('shR', P.knR, P.ftR, 0.13);
    dot('bootL', P.ftL, m(0.13), 2, 0.7); dot('bootR', P.ftR, m(0.13), 2, 0.7);
    const shoulders = { x: (P.shL.x + P.shR.x) / 2, y: (P.shL.y + P.shR.y) / 2, d: (P.shL.d + P.shR.d) / 2 };
    const w = l.outfit === 'slicker' ? 0.46 : 0.42; // widths in metres, as the layered body is modelled
    seg('torso', P.hips, shoulders, w, 0);
    if (this.parts.over) {
      if (l.outfit === 'apron') seg('over', P.hips, { x: (P.hips.x + shoulders.x) / 2 + (shoulders.x - P.hips.x) * 0.15, y: (P.hips.y + shoulders.y) / 2, d: shoulders.d }, 0.26, 1);
      else seg('over', P.hips, shoulders, l.outfit === 'vest' ? 0.1 : 0.26, 1);
    }
    if (this.parts.hem) seg('hem', { x: P.hips.x, y: P.hips.y + 0.06 * H * PX_UP, d: P.hips.d }, P.hips, w + 0.03, -1);
    seg('uaL', P.shL, P.elL, 0.11, 1); seg('faL', P.elL, P.haL, 0.095, 1); seg('uaR', P.shR, P.elR, 0.11, 1); seg('faR', P.elR, P.haR, 0.095, 1);
    dot('haL', P.haL, m(0.1), 2); dot('haR', P.haR, m(0.1), 2);
    const hd = m(HEAD_W * H), tall = (HEAD_H * H * PX_UP) / hd; // head width px, and its height over its width
    dot('head', P.head, hd, 3, tall);
    /** A point on the head: `fwd` head-widths forward, `up` head-heights up from its centre. */
    const onHead = (fwd: number, up: number) => pr({ x: j.head.x, y: j.head.y + fwd * HEAD_W, z: j.head.z + up * HEAD_H });
    const face = onHead(0.28, -0.04);
    dot('face', face, hd * 0.4, face.d > P.head.d ? 9 : -4);
    const up = (k: number): Pt => ({ ...P.head, y: P.head.y - k * HEAD_H * H * PX_UP });
    if (this.parts.hair) dot('hair', onHead(-0.16, 0.06), hd * 1.04, face.d > P.head.d ? -3 : 5, tall * 0.9);
    if (this.parts.beard) dot('beard', onHead(0.2, -0.26), hd * 0.6, face.d > P.head.d ? 5 : -4);
    if (this.parts.mask) dot('mask', onHead(0.28, -0.18), hd * 0.5, face.d > P.head.d ? 6 : -4, 0.7);
    if (this.parts.hat) {
      const g = l.headgear, top = up(0.3);
      if (g === 'hood') dot('hat', { ...P.head, y: P.head.y + 1, d: P.head.d - 0.01 }, hd * 1.35, -5, tall);
      else if (g === 'hairnet') dot('hat', top, hd * 1.05, 6, 0.8);
      else dot('hat', top, hd * (g === 'souwester' ? 1.15 : 1.05), 7, g === 'beanie' ? 0.6 : 0.5);
      if (this.parts.brim) dot('brim', { ...up(0.2), d: P.head.d }, hd * (g === 'souwester' ? 1.9 : 1.45), 6, 0.4);
    }
    if (this.parts.wound1) {
      const mid = { x: (P.hips.x + shoulders.x) / 2, y: (P.hips.y + shoulders.y) / 2, d: (P.hips.d + shoulders.d) / 2 };
      dot('wound1', { ...mid, x: mid.x + m(0.05) }, m(0.07), 2); dot('wound2', { ...mid, x: mid.x - m(0.04), y: mid.y + m(0.06) }, m(0.05), 2);
    }
    const wp = this.parts.weapon;
    if (j.tip) {
      wp.visible = true; wp.tint = WEAPON_TINT[p.weapon];
      seg('weapon', P.haR, P.tip, p.weapon === 'pistol' || p.weapon === 'knife' ? 0.045 : p.weapon === 'axe' ? 0.08 : 0.06, 3);
    } else wp.visible = false;
  }

  destroy() { this.container.destroy({ children: true }); }
}
