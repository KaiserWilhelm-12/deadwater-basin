import { Container, Graphics, Sprite } from 'pixi.js';
import { CAR_ANCHOR, CAR_HEADINGS, CAR_SCALE, CAR_TINTS, carFrame, holdSector } from './anim/sprites';
import { PX_UP, TAIL_LIGHT_M } from './anim/scale';
import { worldToScreen } from './sim/iso';
import { shade } from './palette';
import { TUNING } from './sim/items';
import { insideBuilding } from './sim/map';
import { GameState } from './sim/state';
import type { Interp } from './interp';
import type { Building } from './sim/map';

type Roof = { b: Building; g: Graphics; behind?: boolean };

/** Procedural (Graphics) drawings of the things the player builds and drives: barricaded doors, generators, cars. No atlases, so no extra texture memory. */
export class BaseLayer {
  private bars = new Map<number, Graphics>();
  private gens = new Map<number, Graphics>();
  private cars = new Map<number, Graphics>();
  private fires = new Map<number, Graphics>();
  private crates = new Map<number, Graphics>();
  private plots = new Map<number, Graphics>();
  private t = 0;

  constructor(private objects: Container) {}

  reset() { for (const m of [this.bars, this.gens, this.cars, this.fires, this.crates, this.plots]) { for (const g of m.values()) g.destroy(); m.clear(); } }

  private sync<T extends { id: number }>(map: Map<number, Graphics>, list: T[], make: () => Graphics): [T, Graphics][] {
    const live = new Set(list.map((o) => o.id));
    for (const [id, g] of map) if (!live.has(id)) { g.destroy(); map.delete(id); }
    return list.map((o) => {
      let g = map.get(o.id);
      if (!g) { g = make(); this.objects.addChild(g); map.set(o.id, g); }
      return [o, g] as [T, Graphics];
    });
  }

  update(s: GameState, roofs: Roof[], ip: Interp) {
    const hidden = (x: number, y: number) => roofs.some((r) => (r.g.alpha > 0.4 || r.behind) && insideBuilding(r.b, x, y));
    for (const [b, g] of this.sync(this.bars, s.barricades, drawBarricade)) {
      const sp = worldToScreen(b.x, b.y); g.position.set(sp.x, sp.y); g.zIndex = b.x + b.y + 0.4;
      g.getChildAt(0).visible = !b.door && !b.wall; g.getChildAt(1).visible = !!b.door; g.getChildAt(2).visible = !!b.wall;
      g.alpha = b.door ? 1 : 0.55 + 0.45 * Math.max(0, b.hp / TUNING.barricadeHp); // splintering as it takes damage
    }
    for (const [o, g] of this.sync(this.gens, s.generators, drawGenerator)) {
      const sp = worldToScreen(o.x, o.y); g.position.set(sp.x, sp.y); g.zIndex = o.x + o.y; g.visible = !hidden(o.x, o.y);
      g.getChildAt(0).visible = o.on; // running light
    }
    this.t += 1 / 60;
    for (const [f, g] of this.sync(this.fires, s.fires, drawFire)) {
      const sp = worldToScreen(f.x, f.y); g.position.set(sp.x, sp.y); g.zIndex = f.x + f.y; g.visible = !hidden(f.x, f.y);
      const flame = g.getChildAt(0) as Graphics; flame.visible = f.lit; flame.scale.set(1 + Math.sin(this.t * 13 + f.id) * 0.08, 1 + Math.sin(this.t * 9 + f.id * 2) * 0.14); (g.getChildAt(1) as Graphics).visible = f.lit;
    }
    for (const [c, g] of this.sync(this.crates, s.crates, drawCrate)) {
      const sp = worldToScreen(c.x, c.y); g.position.set(sp.x, sp.y); g.zIndex = c.x + c.y; g.visible = !hidden(c.x, c.y);
      const barrel = c.kind === 'barrel'; g.getChildAt(0).visible = !barrel; g.getChildAt(1).visible = barrel;
      if (barrel) g.getChildAt(2).visible = (c.items.water ?? 0) > 0; // water showing at the brim
    }
    for (const [p, g] of this.sync(this.plots, s.plots, drawPlot)) {
      const sp = worldToScreen(p.x, p.y); g.position.set(sp.x, sp.y); g.zIndex = p.x + p.y - 0.2; g.visible = !hidden(p.x, p.y);
      const ripe = p.grown >= (p.crop === 'corn' ? 1500 : 1100), stage = Math.min(1, Math.floor((p.grown / (p.crop === 'corn' ? 1500 : 1100)) * 2));
      for (let i = 0; i < 3; i++) g.getChildAt(i).visible = i === (ripe ? 2 : stage);
    }
    for (const [c, g] of this.sync(this.cars, s.cars, drawCar)) {
      const cp = ip.at(`c${c.id}`, c), sp = worldToScreen(cp.x, cp.y); g.position.set(sp.x, sp.y); g.zIndex = cp.x + cp.y;
      const l = Math.hypot(c.fx, c.fy) || 1, hx = c.fx / l, hy = c.fy / l;
      const head = Math.atan2(hy, hx), last = (g as unknown as { _h?: number })._h;
      // 16 rendered headings: hold the current one until the car has turned a few degrees past the boundary, so a wobbling wheel cannot flicker it
      const k = holdSector((g as unknown as { _o?: number })._o ?? -1, hx, hy, CAR_HEADINGS, 0.06); (g as unknown as { _o?: number })._o = k;
      const tex = carFrame(c.id, hx, hy, k);
      if (tex) { // Blender-rendered sprite
        const sp = g.getChildAt(2) as Sprite; sp.texture = tex; sp.scale.set(CAR_SCALE); sp.tint = shade(CAR_TINTS[c.id % CAR_TINTS.length], 1 - 0.4 * (1 - (c.hp ?? 100) / 100)); sp.visible = true; // a battered body goes dull and dark
        g.getChildAt(3).visible = false; g.getChildAt(1).visible = true;
      } else if (last === undefined || Math.abs(head - last) > 0.02) { paintCar(g.getChildAt(3) as Graphics, hx, hy, c.id); (g as unknown as { _h?: number })._h = head; } // fallback: redraw the oriented box only when it turns
      const smoke = g.getChildAt(5) as Graphics, ehp = c.ehp ?? 100, fuming = ehp < 40 && (c.eng === 'running' || c.eng === 'starting');
      smoke.visible = fuming;
      if (fuming) { // a failing engine smokes from under the bonnet: three puffs rising and fading, thicker the worse it is
        smoke.clear(); const f = worldToScreen(hx * 1.7, hy * 1.7), thick = 1 - ehp / 40;
        for (let i = 0; i < 3; i++) { const ph = (this.t * 0.8 + i / 3 + c.id * 0.37) % 1; smoke.circle(f.x + Math.sin(ph * 6 + i) * 5, f.y - 38 - ph * 60, 6 + ph * 12).fill({ color: ehp < 15 ? 0x6e6e6a : 0xb4b4ae, alpha: (1 - ph) * (0.4 + 0.4 * thick) }); } // light enough to read on a dark road at night
      }
      const mine = s.player.driving === c.id, lit = mine && c.eng === 'running';
      const hl = g.getChildAt(0); hl.visible = lit; if (lit) { const f = worldToScreen(hx * 4, hy * 4); hl.position.set(f.x, f.y); } // headlight pool ahead of the bumper
      const tail = g.getChildAt(4) as Graphics, brake = mine && (c.braking || c.speed < -0.2);
      tail.visible = brake;
      if (brake) { // brake lights (red) or reversing lights (white) on the rear corners
        tail.clear(); const col = c.speed < -0.2 ? 0xf4f0e0 : 0xff2a1a;
        for (const sd of [-0.8, 0.8]) { const q = worldToScreen(-hx * 2.25 - hy * sd, -hy * 2.25 + hx * sd); tail.circle(q.x, q.y - TAIL_LIGHT_M * PX_UP, 3).fill({ color: col, alpha: 0.95 }).circle(q.x, q.y - TAIL_LIGHT_M * PX_UP + 2, 9).fill({ color: col, alpha: 0.18 }); }
      }
    }
  }
}

function drawBarricade(): Graphics {
  const g = new Graphics(), boards = new Graphics(), door = new Graphics();
  for (const [x0, y0, x1, y1] of [[-17, -9, 17, 1], [-17, -2, 17, 8], [-17, 5, 17, 15]] as const) { // three boards across the doorway
    boards.poly([x0, y0, x1, y0 + 8, x1, y1 + 8, x0, y1]).fill(0x8a6a40).stroke({ color: 0x2b1f12, width: 1 });
  }
  door.poly([-16, -30, 16, -14, 16, 14, -16, -2]).fill(0x6b5a45).stroke({ color: 0x2b1f12, width: 1.5 }); // a shut door
  door.poly([-12, -23, 12, -11, 12, 0, -12, -12]).stroke({ color: 0x4a3c2c, width: 1 });
  door.circle(10, 2, 1.8).fill(0xb8a46a);
  const wall = new Graphics(); // a built wall section: a plank block
  wall.poly([-16, -26, 0, -34, 16, -26, 0, -18]).fill(0xa38458); wall.poly([-16, -26, 0, -18, 0, 4, -16, -4]).fill(0x7c6240); wall.poly([16, -26, 0, -18, 0, 4, 16, -4]).fill(0x5c4630);
  for (const k of [-8, 0, 8]) wall.moveTo(-16, -18 + k * 0.5 + 8).lineTo(0, -10 + k * 0.5 + 8).stroke({ color: 0x2b1f12, width: 1, alpha: 0.5 });
  wall.visible = false;
  g.addChild(boards, door, wall);
  return g;
}

function drawGenerator(): Graphics {
  const g = new Graphics();
  const light = new Graphics().circle(0, -10, 5).fill({ color: 0x9dff7a, alpha: 0.9 }); light.visible = false;
  g.addChild(light);
  g.poly([0, -16, 13, -9, 0, -2, -13, -9]).fill(0x6d7a52);
  g.poly([-13, -9, 0, -2, 0, 9, -13, 2]).fill(0x4d5a3a);
  g.poly([13, -9, 0, -2, 0, 9, 13, 2]).fill(0x38432b);
  g.rect(-3, -22, 4, 8).fill(0x222222); // exhaust stack
  return g;
}

function drawCar(): Graphics {
  const g = new Graphics();
  const lights = new Graphics().ellipse(0, 0, 60, 24).fill({ color: 0xffe9a8, alpha: 0.2 }); lights.visible = false;
  const sp = new Sprite(); sp.anchor.set(CAR_ANCHOR.x, CAR_ANCHOR.y); sp.visible = false;
  const shadow = new Graphics().ellipse(0, 4, 74, 28).fill({ color: 0x000000, alpha: 0.3 }); shadow.visible = false;
  const tail = new Graphics(); tail.visible = false;
  const smoke = new Graphics(); smoke.visible = false;
  g.addChild(lights, shadow, sp, new Graphics(), tail, smoke); // the shadow under the sprite, not over it
  return g;
}

const CAR_COLS = [0x37506b, 0x6b3a30, 0x4c5a48, 0x5d5a52];
/** A 4.6 x 1.9 m car as an oriented box in world space, projected to iso: visible side faces sorted back to front, then the roof and the glass. */
function paintCar(g: Graphics, fx: number, fy: number, id: number) {
  g.clear();
  const L = 2.3, W = 0.95, H = 24, vx = -fy, vy = fx, col = CAR_COLS[id % CAR_COLS.length];
  const P = (a: number, b: number, lift: number) => { const q = worldToScreen(fx * a + vx * b, fy * a + vy * b); return [q.x, q.y - lift]; };
  g.ellipse(0, 3, 70, 26).fill({ color: 0x000000, alpha: 0.28 });
  const c = [[L, W], [L, -W], [-L, -W], [-L, W]] as const;
  const faces = c.map((p, i) => { const q = c[(i + 1) % 4], mid = P((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0)[1]; return { i, q, mid }; }).sort((a, b) => a.mid - b.mid);
  for (const f of faces) {
    const p = c[f.i], nx = (p[0] + f.q[0]) / 2 / L, ny = (p[1] + f.q[1]) / 2 / W, sc = worldToScreen(fx * nx + vx * ny, fy * nx + vy * ny);
    if (sc.y < 0) continue; // faces turned away from the camera are hidden by the near ones
    g.poly([P(p[0], p[1], 0), P(f.q[0], f.q[1], 0), P(f.q[0], f.q[1], H), P(p[0], p[1], H)].flat()).fill(shade(col, sc.x > 0 ? 0.62 : 0.85));
  }
  g.poly(c.map(([a, b]) => P(a, b, H)).flat()).fill(shade(col, 1.15));
  g.poly([P(0.9, 0.8, H), P(0.9, -0.8, H), P(0.9, -0.8, H + 6), P(0.9, 0.8, H + 6)].flat()).fill(0x8fb2c6); // windscreen
  g.poly([P(0.9, 0.8, H + 6), P(0.9, -0.8, H + 6), P(-1.2, -0.8, H + 6), P(-1.2, 0.8, H + 6)].flat()).fill(shade(col, 0.9)); // cabin roof
  g.poly([P(-1.2, 0.8, H), P(-1.2, -0.8, H), P(-1.2, -0.8, H + 6), P(-1.2, 0.8, H + 6)].flat()).fill(0x6f8fa0);
}

function drawFire(): Graphics {
  const g = new Graphics(), flame = new Graphics(), glow = new Graphics();
  flame.poly([-5, 0, 0, -20, 5, 0]).fill(0xffa23a); flame.poly([-3, 0, 0, -12, 3, 0]).fill(0xffe08a); flame.visible = false;
  glow.ellipse(0, 2, 34, 17).fill({ color: 0xff9a3a, alpha: 0.16 }); glow.ellipse(0, 2, 18, 9).fill({ color: 0xffb35a, alpha: 0.22 }); glow.visible = false;
  g.addChild(flame, glow);
  g.poly([-11, 1, 0, -4, 11, 1, 0, 6]).fill(0x2a2622); // ash bed
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; g.circle(Math.cos(a) * 11, Math.sin(a) * 5.5, 2.4).fill(0x6a6a62); } // ring of stones
  g.poly([-6, 0, 6, -3, 7, -1, -5, 2]).fill(0x4a3626);
  return g;
}
/** A storage crate (child 0) or a rain barrel (child 1, with its water surface as child 2); update() shows the one the object is. */
function drawCrate(): Graphics {
  const g = new Graphics(), crate = new Graphics(), barrel = new Graphics(), water = new Graphics();
  crate.poly([-11, -6, 0, -12, 11, -6, 0, 0]).fill(0x9a7a4c); // lid
  crate.poly([-11, -6, 0, 0, 0, 11, -11, 5]).fill(0x7a5c38); crate.poly([11, -6, 0, 0, 0, 11, 11, 5]).fill(0x5e4529);
  crate.poly([-11, -6, 0, -12, 11, -6, 0, 0]).stroke({ color: 0x2b1f12, width: 1 }); crate.moveTo(-5, -3).lineTo(5, -9).stroke({ color: 0x2b1f12, width: 1, alpha: 0.6 });
  barrel.ellipse(0, 4, 12, 6).fill({ color: 0x000000, alpha: 0.25 });
  barrel.rect(-9, -20, 18, 22).fill(0x4a5a60); barrel.rect(0, -20, 9, 22).fill(0x3a474c); // a steel drum, lit from the left
  for (const y of [-14, -4]) barrel.rect(-9, y, 18, 2).fill(0x2c3538);
  barrel.ellipse(0, -20, 9, 4.5).fill(0x2c3538); barrel.ellipse(0, -20, 7, 3.4).fill(0x1a2022); // open top under a cloth funnel
  barrel.moveTo(-9, -20).lineTo(-12, -24).moveTo(9, -20).lineTo(12, -24).stroke({ color: 0xb8ad94, width: 2 });
  water.ellipse(0, -19.5, 6.5, 3).fill({ color: 0x6a8ea0, alpha: 0.9 }); water.visible = false;
  g.addChild(crate, barrel, water);
  return g;
}
function drawPlot(): Graphics {
  const g = new Graphics();
  g.poly([-16, 0, 0, -8, 16, 0, 0, 8]).fill(0x4a3626).stroke({ color: 0x2b1f12, width: 1 });
  for (const [h, i] of [[5, 1], [11, 2], [17, 3]] as const) { // seedling, leafy, tall
    const p = new Graphics(); for (const dx of [-7, 0, 7]) { p.poly([dx - 2, 1, dx, 1 - h, dx + 2, 1]).fill(i === 3 ? 0x5f8a3a : 0x6fa04a); if (i === 3) p.circle(dx, 1 - h + 2, 2.2).fill(0xc4443a); }
    p.visible = i === 1; g.addChild(p);
  }
  return g;
}
