import { Container, Graphics } from 'pixi.js';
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

/** Builds the decor/solid prop sprites into `objects` (puddles + litter are baked into the ground elsewhere). */
export function buildProps(objects: Container, props: Prop[]) {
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
      box(g, 0.5, 0.5, 18, 0x405448);
      g.rect(-7, -22, 14, 3).fill(0x2a3a30);
    } else if (p.kind === 'car') {
      const col = CAR_COLS[p.v % CAR_COLS.length];
      const w = p.r ? 0.5 : 0.95, d = p.r ? 0.95 : 0.5;
      g.ellipse(0, 4, 24, 10).fill({ color: 0x000000, alpha: 0.3 });
      box(g, w, d, 11, col);
      box(g, w * 0.55, d * 0.55, 8, shade(col, 0.8)); // cabin: darker so it reads as glass-ish
      g.y -= 0;
    } else continue;
    g.position.set(s.x, s.y);
    g.zIndex = p.x + p.y;
    objects.addChild(g);
  }
}
