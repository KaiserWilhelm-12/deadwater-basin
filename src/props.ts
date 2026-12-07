import { Graphics, Sprite } from 'pixi.js';
import { CAR_ANCHOR, CAR_SCALE, CAR_TINTS, carFrame } from './anim/sprites';
import { shade } from './palette';
import { worldToScreen } from './sim/iso';
import { Prop } from './sim/map';

/** Iso box centred at world (cx,cy) with footprint w (x) by d (y) tiles and height h px. Origin of the Graphics is the box centre on the ground. */
function box(g: Graphics, w: number, d: number, h: number, col: number) {
  const P = (x: number, y: number, lift: number) => { const s = worldToScreen(x, y); return [s.x, s.y - lift]; };
  const x0 = -w / 2, x1 = w / 2, y0 = -d / 2, y1 = d / 2;
  g.poly([P(x0, y1, 0), P(x1, y1, 0), P(x1, y1, h), P(x0, y1, h)].flat()).fill(shade(col, 0.9)); // south face
  g.poly([P(x1, y1, 0), P(x1, y0, 0), P(x1, y0, h), P(x1, y1, h)].flat()).fill(shade(col, 0.62)); // east face
  g.poly([P(x0, y0, h), P(x1, y0, h), P(x1, y1, h), P(x0, y1, h)].flat()).fill(shade(col, 1.15)); // top
}

const CAR_COLS = [0x7a4435, 0x3f5560, 0x585e52, 0x6a6258, 0x4a4a58];

/** Builds the decor/solid prop Graphics (puddles + litter are baked into the ground elsewhere). The caller adds and destroys them. */
export function buildProps(props: Prop[]): Graphics[] {
  const out: Graphics[] = [];
  for (const p of props) {
    const s = worldToScreen(p.x, p.y);
    const g = new Graphics();
    if (p.kind === 'lamp') {
      g.ellipse(0, 0, 5, 2.5).fill({ color: 0x000000, alpha: 0.3 });
      g.rect(-2, -62, 4, 62).fill(0x20262b);
      g.rect(-2, -66, 14, 4).fill(0x20262b);
      g.circle(11, -62, 4).fill(0xffd79a);
    } else if (p.kind === 'pole') {
      g.ellipse(0, 0, 5, 2.5).fill({ color: 0x000000, alpha: 0.3 });
      g.rect(-2, -78, 4, 78).fill(0x3a3028);
      g.rect(-12, -74, 24, 3).fill(0x3a3028);
      g.moveTo(-12, -72).lineTo(-60, -40).moveTo(12, -72).lineTo(60, -40).stroke({ color: 0x15191c, alpha: 0.5, width: 1 });
    } else if (p.kind === 'bin') {
      box(g, 0.9, 0.9, 30, 0x405448);
      g.rect(-10, -34, 20, 4).fill(0x2a3a30);
    } else if (p.kind === 'car' && (() => { const flip = p.v & 1 ? -1 : 1; return carFrame(p.v + (p.x | 0), p.r ? 0 : flip, p.r ? flip : 0); })()) {
      const flip = p.v & 1 ? -1 : 1, cf = carFrame(p.v + (p.x | 0), p.r ? 0 : flip, p.r ? flip : 0)!;
      g.ellipse(0, 4, 74, 28).fill({ color: 0x000000, alpha: 0.3 });
      const sp = new Sprite(cf.tex); sp.anchor.set(CAR_ANCHOR.x, CAR_ANCHOR.y); sp.scale.set(cf.mirror ? -CAR_SCALE : CAR_SCALE, CAR_SCALE); sp.tint = CAR_TINTS[(p.v * 3 + (p.y | 0)) % CAR_TINTS.length]; g.addChild(sp);
    } else if (p.kind === 'car') {
      const col = CAR_COLS[p.v % CAR_COLS.length];
      const w = p.r ? 1.9 : 4.6, d = p.r ? 4.6 : 1.9;
      g.ellipse(0, 4, 70, 26).fill({ color: 0x000000, alpha: 0.28 });
      box(g, w, d, 22, col);
      box(g, w * (p.r ? 0.9 : 0.5), d * (p.r ? 0.5 : 0.9), 8, shade(col, 0.8)); // cabin: darker so it reads as glass-ish
      g.y -= 0;
      g.y -= 0;
    } else if (p.kind === 'tree') {
      const h = 46 + p.v * 9, k = shade(0x2c4a34, 0.85 + p.v * 0.08);
      g.ellipse(0, 0, 9, 4.5).fill({ color: 0x000000, alpha: 0.28 });
      g.rect(-2, -10, 4, 10).fill(0x3a2c22);
      for (let i = 0; i < 3; i++) { const w = 15 - i * 3.5, y = -8 - i * (h / 4.2); g.poly([-w, y, w, y, 0, y - h / 2.2]).fill(shade(k, 0.8 + i * 0.16)); }
    } else if (p.kind === 'hedge') {
      const col = [0x2f4a2e, 0x35502f, 0x2a4429][p.v % 3];
      g.ellipse(0, 3, 17, 7).fill({ color: 0x000000, alpha: 0.25 });
      box(g, 1.05, 1.05, 14 + p.v * 2, col);
      for (let k = 0; k < 4; k++) g.circle(-8 + k * 5.5, -12 - p.v * 2 + (k % 2) * 2, 3.2).fill({ color: shade(col, 1.25), alpha: 0.5 });
    } else if (p.kind === 'mailbox') {
      g.rect(-1, -14, 2, 14).fill(0x4a3a2c); g.roundRect(-5, -21, 10, 7, 2).fill(0x5a6670); g.rect(3, -24, 2, 4).fill(0xb8483a);
    } else if (p.kind === 'rock') {
      g.ellipse(0, 0, 10, 5).fill({ color: 0x000000, alpha: 0.25 });
      g.poly([-10, 0, -6, -12, 3, -15, 10, -4, 8, 0]).fill(0x6a6e70);
      g.poly([3, -15, 10, -4, 8, 0, 1, 0]).fill(0x505456);
    } else continue;
    g.position.set(s.x, s.y);
    g.zIndex = p.x + p.y;
    out.push(g);
  }
  return out;
}
