import { Graphics, Sprite } from 'pixi.js';
import { CAR_ANCHOR, CAR_SCALE, CAR_TINTS, carFrame } from './anim/sprites';
import { shade, hash2 } from './palette';
import { propSprite } from './anim/propsheet';
import { FN } from './sim/furniture';
import { OUT_NAMES, treeName } from './sim/dress';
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

/** Police cars are sedans and ambulances vans; anything else is picked by position. */
const carModel = (p: Prop) => (p.v === 8 ? 0 : p.v === 9 ? 3 : p.v + (p.x | 0));
/** Facing of a parked or crashed car: r 0 along x, 1 along y, 2 and 3 skewed across the lane (a crash). */
const carDir = (p: Prop): [number, number] => { const f = p.v & 1 ? -1 : 1; return p.r === 0 ? [f, 0] : p.r === 1 ? [0, f] : p.r === 2 ? [f, f] : [f, -f]; };

const CAR_COLS = [0x7a4435, 0x3f5560, 0x585e52, 0x6a6258, 0x4a4a58];

/** Builds the decor/solid prop Graphics (puddles + litter are baked into the ground elsewhere). The caller adds and destroys them. */
export function buildProps(props: Prop[]): Graphics[] {
  const out: Graphics[] = [];
  for (const p of props) {
    const s = worldToScreen(p.x, p.y);
    const g = new Graphics();
    { // Blender-rendered sprites where the sheet is loaded
      let nm: string | null = null, flat = false;
      if (p.kind === 'furn') nm = `${FN[p.v]}_${p.r === 1 ? 'B' : 'A'}`;
      else if (p.kind === 'rug') { nm = 'rug_round_A'; flat = true; }
      else if (p.kind === 'spr') nm = `${OUT_NAMES[p.v]}_${p.r === 1 ? 'B' : 'A'}`;
      else if (p.kind === 'tree') nm = `${treeName(p.x, p.y)}_A`;
      else if (p.kind === 'bin') nm = 'bin_A';
      else if (p.kind === 'mailbox') nm = 'mailbox_A';
      const sp = nm ? propSprite(nm) : null;
      if (sp) {
        const soft = !flat && p.kind !== 'tree';
        if (soft) g.ellipse(0, 3, 22, 9).fill({ color: 0x000000, alpha: 0.18 });
        else if (p.kind === 'tree') g.ellipse(0, 3, 26, 11).fill({ color: 0x000000, alpha: 0.22 });
        if (p.kind === 'tree') sp.scale.set(sp.scale.x * 0.85);
        g.addChild(sp);
        g.position.set(s.x, s.y); g.zIndex = flat ? Math.floor(p.x) + Math.floor(p.y) - 0.5 : p.x + p.y;
        out.push(g); continue;
      }
    }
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
    } else if (p.kind === 'car' && carFrame(carModel(p), ...carDir(p))) {
      const cf = carFrame(carModel(p), ...carDir(p))!, siren = p.v === 8 || p.v === 9;
      g.ellipse(0, 4, 74, 28).fill({ color: 0x000000, alpha: 0.3 });
      const sp = new Sprite(cf.tex); sp.anchor.set(CAR_ANCHOR.x, CAR_ANCHOR.y); sp.scale.set(cf.mirror ? -CAR_SCALE : CAR_SCALE, CAR_SCALE);
      sp.tint = p.v === 8 ? 0x3a4352 : p.v === 9 ? 0xe2ded4 : hash2(p.x, p.y) < 0.3 ? 0x5a4a40 : CAR_TINTS[(p.v * 3 + (p.y | 0)) % CAR_TINTS.length]; g.addChild(sp); // some are rusted wrecks; police dark blue, ambulance white
      if (siren) { // a dead light bar on the roof (a child, so it draws over the sprite)
        const bar = new Graphics(), y = p.v === 8 ? -40 : -62;
        bar.rect(-9, y, 9, 5).fill(p.v === 8 ? 0x2a4a9a : 0xb83a2e); bar.rect(0, y, 9, 5).fill(0xb83a2e); bar.rect(-9, y + 5, 18, 1).fill(0x15181a);
        g.addChild(bar);
      }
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
    } else if (p.kind === 'rug') {
      const cols = [0x6a3a34, 0x3f5a60, 0x6b5a3a, 0x4a4a62];
      const a = worldToScreen(p.x - 1.4, p.y - 0.9), b2 = worldToScreen(p.x + 1.4, p.y - 0.9), c2 = worldToScreen(p.x + 1.4, p.y + 0.9), d2 = worldToScreen(p.x - 1.4, p.y + 0.9);
      const o = (q: { x: number; y: number }) => [q.x - s.x, q.y - s.y];
      g.poly([a, b2, c2, d2].flatMap(o)).fill({ color: cols[(p.x | 0) % 4], alpha: 0.9 });
      const k = 0.75; const a2 = worldToScreen(p.x - 1.4 * k, p.y - 0.9 * k), b3 = worldToScreen(p.x + 1.4 * k, p.y - 0.9 * k), c3 = worldToScreen(p.x + 1.4 * k, p.y + 0.9 * k), d3 = worldToScreen(p.x - 1.4 * k, p.y + 0.9 * k);
      g.poly([a2, b3, c3, d3].flatMap(o)).stroke({ color: 0xd8c9a0, alpha: 0.4, width: 1 });
      g.position.set(s.x, s.y); g.zIndex = Math.floor(p.x) + Math.floor(p.y) - 0.5; out.push(g); continue;
    } else if (p.kind === 'furn') {
      drawFurn(g, p.v, p.r);
    } else if (p.kind === 'corpse') {
      const sh = [0x4a5a6a, 0x6a4a3a, 0x3f5a48, 0x6a6a52][p.v % 4], pt = [0x2a3038, 0x3a342c, 0x4a4a50, 0x2e3a4a][(p.v + p.r) % 4], dir = p.r & 1 ? 1 : -1, fl = p.r & 2 ? 1 : -1;
      g.ellipse(0, 1, 17, 6).fill({ color: 0x4a1512, alpha: 0.6 });
      g.poly([-14 * dir, 0 * fl, -2 * dir, -3, 4 * dir, 1, -8 * dir, 4]).fill(pt); // legs
      g.poly([-2 * dir, -4, 12 * dir, -7 * fl, 15 * dir, -2, 2 * dir, 2]).fill(sh); // torso
      g.circle(17 * dir, -4 * fl, 3.3).fill(0xb48a6c); // head
      g.position.set(s.x, s.y); g.zIndex = Math.floor(p.x) + Math.floor(p.y) - 0.4; out.push(g); continue;
    } else if (p.kind === 'fence') {
      const white = (p.v & 1) === 1, alongX = (p.v & 2) === 2, col = white ? 0xe4e0d4 : [0x756a58, 0x66584a, 0x7a6e5a][(p.x * 3 + p.y) % 3 | 0];
      const a = alongX ? worldToScreen(p.x - 0.5, p.y) : worldToScreen(p.x, p.y - 0.5), b2 = alongX ? worldToScreen(p.x + 0.5, p.y) : worldToScreen(p.x, p.y + 0.5), ax = a.x - s.x, ay = a.y - s.y, bx = b2.x - s.x, by = b2.y - s.y;
      const sh = alongX ? 1 : 0.8;
      if (white) { // picket: separate slats with pointed tops and two rails
        for (let k = 0; k < 6; k++) { const u = (k + 0.5) / 6, px = ax + (bx - ax) * u, py = ay + (by - ay) * u; g.poly([px - 2, py - 2, px + 2, py - 2, px + 2, py - 20, px, py - 24, px - 2, py - 20]).fill(shade(col, sh)); }
        g.moveTo(ax, ay - 7).lineTo(bx, by - 7).moveTo(ax, ay - 16).lineTo(bx, by - 16).stroke({ color: shade(col, 0.7 * sh), width: 2 });
      } else {
        g.poly([ax, ay - 2, bx, by - 2, bx, by - 24, ax, ay - 24]).fill(shade(col, 0.85 * sh));
        for (let k = 1; k < 6; k++) { const u = k / 6; g.moveTo(ax + (bx - ax) * u, ay + (by - ay) * u - 2).lineTo(ax + (bx - ax) * u, ay + (by - ay) * u - 24).stroke({ color: 0x000000, alpha: 0.25, width: 1 }); }
        g.poly([ax, ay - 24, bx, by - 24, bx, by - 27, ax, ay - 27]).fill(shade(col, 1.15));
      }
      g.rect(ax - 2, ay - 27, 4, 27).fill(shade(col, 0.7)); g.rect(bx - 2, by - 27, 4, 27).fill(shade(col, 0.7));
    } else if (p.kind === 'porch') {
      const q = (dx: number, dy: number, lift: number) => { const w2 = worldToScreen(p.x + dx, p.y + dy); return [w2.x - s.x, w2.y - s.y - lift]; };
      const x0 = -1.4, x1 = 1.4, y0 = -0.5, y1 = 1.3, h = 7;
      g.poly([q(x0, y1, 0), q(x1, y1, 0), q(x1, y1, h), q(x0, y1, h)].flat()).fill(0x5a4632); // front face
      g.poly([q(x1, y1, 0), q(x1, y0, 0), q(x1, y0, h), q(x1, y1, h)].flat()).fill(0x45341f);
      g.poly([q(x0, y0, h), q(x1, y0, h), q(x1, y1, h), q(x0, y1, h)].flat()).fill(0x8a6a48);
      for (let k = 1; k < 5; k++) { const a1 = q(x0, y0 + (y1 - y0) * k / 5, h), b1 = q(x1, y0 + (y1 - y0) * k / 5, h); g.moveTo(a1[0], a1[1]).lineTo(b1[0], b1[1]).stroke({ color: 0x000000, alpha: 0.2, width: 1 }); }
      g.poly([q(-0.5, y1, 0), q(0.5, y1, 0), q(0.5, y1 + 0.35, -2), q(-0.5, y1 + 0.35, -2)].flat()).fill(0x7a6040); // step
      for (const px of [x0 + 0.15, x1 - 0.15]) { const t0 = q(px, y1 - 0.1, h), t1 = q(px, y1 - 0.1, h + 44); g.rect(t0[0] - 2, t1[1], 4, t0[1] - t1[1]).fill(0xd8d2c4); }
      g.position.set(s.x, s.y); g.zIndex = Math.floor(p.x) + Math.floor(p.y) - 0.45; out.push(g); continue;
    } else if (p.kind === 'signal') { // a dead traffic signal: pole, mast arm over the street, a hanging head
      const arm = p.r === 1 ? worldToScreen(-4, 0) : worldToScreen(4, 0), ax = arm.x, ay = arm.y - 66;
      g.ellipse(0, 0, 6, 3).fill({ color: 0x000000, alpha: 0.3 });
      g.rect(-2, -70, 4, 70).fill(0x2a3034);
      g.moveTo(0, -66).lineTo(ax, ay).stroke({ color: 0x2a3034, width: 3 });
      g.rect(ax - 4, ay, 8, 20).fill(0x1e2326);
      for (const [k, c] of [[0, 0x5a2420], [1, 0x5a4a1e], [2, 0x1e4a2c]] as const) g.circle(ax, ay + 4 + k * 6, 2.2).fill(c);
      g.rect(2, -40, 6, 8).fill(0x1e2326); g.rect(3, -39, 4, 3).fill(0x4a3a2a); // walk box
    } else if (p.kind === 'debris') { // rubble, broken glass, paper, brick: flat on the ground
      const cols = [[0x7a7a74, 0x5e5e58], [0xb8ccd4, 0x8aa4b0], [0xc8c0a8, 0x8a8470], [0x8a4f3e, 0x6a4034]][p.v % 4];
      for (let k = 0; k < 7; k++) {
        const a = hash2(p.x * 5 + k, p.y * 3) * 6.28, d = hash2(p.x + k * 7, p.y * 11) * 16, x = Math.cos(a) * d, y = Math.sin(a) * d * 0.5, r = 2 + hash2(p.x * 3, p.y + k) * 3;
        g.poly([x - r, y, x, y - r * 0.6, x + r, y + 0.5, x + 0.5, y + r * 0.5]).fill({ color: cols[k & 1], alpha: p.v === 1 ? 0.7 : 0.95 });
      }
      g.position.set(s.x, s.y); g.zIndex = Math.floor(p.x) + Math.floor(p.y) - 0.5; out.push(g); continue;
    } else if (p.kind === 'weeds') { // tufts through the cracks
      const col = [0x4a5a32, 0x5a6a3a, 0x6a6a3e, 0x46583a][p.v % 4];
      for (let k = 0; k < 5; k++) {
        const x = (hash2(p.x + k, p.y * 3) - 0.5) * 22, y = (hash2(p.x * 7, p.y + k) - 0.5) * 9, h = 5 + hash2(p.x + k * 3, p.y) * 7;
        g.poly([x - 3, y, x - 1, y - h, x, y - 1, x + 1.5, y - h * 0.8, x + 3, y]).fill(shade(col, 0.85 + k * 0.06));
      }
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

/** Furnishings, drawn as small iso boxes. r=0 stands against a north wall, r=1 against a west wall. */
function drawFurn(g: Graphics, type: number, r: number) {
  g.ellipse(0, 1, 15, 7).fill({ color: 0x000000, alpha: 0.22 });
  const wood = 0x6b4a32, pale = 0xcfd0c6;
  switch (type) {
    case 0: box(g, 0.95, 0.95, 11, 0x5a4636); box(g, 0.9, 0.9, 4, 0x7a6a8a); g.rect(-9, -22, 18, 6).fill(0xe0dccf); break; // bed
    case 1: box(g, 0.9, 0.9, 50, 0x5a4333); g.rect(-1, -36, 2, 16).fill(0x2a1f18); break; // wardrobe
    case 2: box(g, 0.95, 0.95, 16, 0x56504a); box(g, 0.95, 0.35, 30, 0x4a443f); break; // sofa
    case 3: box(g, 0.9, 0.8, 14, wood); g.roundRect(-9, -30, 18, 12, 1).fill(0x15191b); g.rect(-7, -28, 14, 8).fill(0x2c4046); break; // tv
    case 4: box(g, 0.9, 0.5, 52, 0x5a4230); for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) g.rect(-8 + j * 3.4, -46 + i * 11, 2.6, 8).fill([0x8a3a30, 0x2f5a66, 0xb8a050, 0x4a5a3a][(i + j * 3) % 4]); break; // books
    case 5: box(g, 0.9, 0.9, 46, pale); g.rect(-8, -34, 16, 1.5).fill(0x808080); g.rect(5, -42, 1.5, 6).fill(0x707070); break; // fridge
    case 6: box(g, 0.95, 0.95, 22, 0x3a3e42); for (const [x, y] of [[-6, -23], [5, -23], [-6, -27], [5, -27]]) g.circle(x, y, 2).fill(0x14181a); break; // stove
    case 7: box(g, 0.95, 0.95, 22, 0x7a6a56); box(g, 0.99, 0.99, 3, 0xa89c88); break; // counter
    case 8: box(g, 1.2, 1.2, 16, wood); for (const [x, y] of [[-14, 0], [14, 0]]) g.rect(x - 3, y - 14, 6, 9).fill(0x4a3a2c); break; // table
    case 9: box(g, 0.9, 0.5, 40, 0x585f5a); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) g.rect(-8 + j * 4.2, -34 + i * 11, 3, 6).fill([0x9a4a3a, 0x4a7a5a, 0xc0a24a, 0x4a6a8a, 0x8a8a7a][(i * 4 + j) % 5]); break; // goods
    case 10: box(g, 0.8, 0.8, 52, 0x4a5a66); g.rect(-6, -40, 12, 1.5).fill(0x1c2428); g.rect(-6, -30, 12, 1.5).fill(0x1c2428); break; // locker
    case 11: g.rect(-5, -14, 10, 10).fill(0x6a4a38); g.circle(0, -26, 9).fill(0x3d6a40); g.circle(-6, -20, 6).fill(0x2f5a36); break; // plant
    case 12: box(g, 0.85, 0.85, 22, 0x8a6c44); g.rect(-9, -12, 18, 1.5).fill(0x4a3a24); break; // crate
    case 14: box(g, 0.6, 0.7, 16, 0xdad8cf); box(g, 0.7, 0.3, 30, 0xd0cec5); break; // toilet
    case 15: box(g, 0.8, 0.6, 24, 0xcfd2cc); g.ellipse(0, -26, 8, 3.5).fill(0x8aa0a8); break; // sink
    case 16: box(g, 0.95, 0.95, 18, 0xe0e0d8); g.ellipse(0, -19, 11, 5).fill(0x9cb4bc); break; // tub
    case 13: box(g, 0.95, 0.8, 18, 0x73624a); g.rect(-8, -32, 14, 10).fill(0x20282b); break; // desk with monitor
    default: box(g, 0.8, 0.8, 20, wood);
  }
  void r;
}
