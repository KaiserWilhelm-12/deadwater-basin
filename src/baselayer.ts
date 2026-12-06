import { Container, Graphics } from 'pixi.js';
import { worldToScreen } from './sim/iso';
import { TUNING } from './sim/items';
import { insideBuilding } from './sim/map';
import { GameState } from './sim/state';
import type { Interp } from './interp';
import type { Building } from './sim/map';

const CAR_SCALE = 1.5; // cars are bigger than a tile's footprint on screen so they read as vehicles
type Roof = { b: Building; g: Graphics };

/** Procedural (Graphics) drawings of the things the player builds and drives: barricaded doors, generators, cars. No atlases, so no extra texture memory. */
export class BaseLayer {
  private bars = new Map<number, Graphics>();
  private gens = new Map<number, Graphics>();
  private cars = new Map<number, Graphics>();

  constructor(private objects: Container) {}

  reset() { for (const m of [this.bars, this.gens, this.cars]) { for (const g of m.values()) g.destroy(); m.clear(); } }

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
    const hidden = (x: number, y: number) => roofs.some((r) => r.g.alpha > 0.4 && insideBuilding(r.b, x, y));
    for (const [b, g] of this.sync(this.bars, s.barricades, drawBarricade)) {
      const sp = worldToScreen(b.x, b.y); g.position.set(sp.x, sp.y); g.zIndex = b.x + b.y + 0.4;
      g.alpha = 0.55 + 0.45 * Math.max(0, b.hp / TUNING.barricadeHp); // splintering as it takes damage
    }
    for (const [o, g] of this.sync(this.gens, s.generators, drawGenerator)) {
      const sp = worldToScreen(o.x, o.y); g.position.set(sp.x, sp.y); g.zIndex = o.x + o.y; g.visible = !hidden(o.x, o.y);
      g.getChildAt(0).visible = o.on; // running light
    }
    for (const [c, g] of this.sync(this.cars, s.cars, drawCar)) {
      const cp = ip.at(`c${c.id}`, c), sp = worldToScreen(cp.x, cp.y); g.position.set(sp.x, sp.y); g.zIndex = cp.x + cp.y;
      const sx = c.fx - c.fy; g.scale.set(sx < -0.05 ? -CAR_SCALE : CAR_SCALE, CAR_SCALE); // the body is drawn facing screen-right/down; mirror for the other way
      g.getChildAt(0).visible = s.player.driving === c.id && c.speed > 0.3; // headlight pool while moving
    }
  }
}

function drawBarricade(): Graphics {
  const g = new Graphics();
  for (const [x0, y0, x1, y1] of [[-17, -9, 17, 1], [-17, -2, 17, 8], [-17, 5, 17, 15]] as const) { // three boards across the doorway
    g.poly([x0, y0, x1, y0 + 8, x1, y1 + 8, x0, y1]).fill(0x8a6a40).stroke({ color: 0x2b1f12, width: 1 });
  }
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
  const lights = new Graphics().ellipse(34, 4, 30, 12).fill({ color: 0xffe9a8, alpha: 0.22 }); lights.visible = false;
  g.addChild(lights);
  g.poly([-26, 4, 0, 18, 26, 4, 0, -10]).fill(0x37506b);              // roof/hood plan
  g.poly([-26, 4, 0, 18, 0, 28, -26, 14]).fill(0x2a3d52);             // left side
  g.poly([26, 4, 0, 18, 0, 28, 26, 14]).fill(0x1f2e3f);               // right side
  g.poly([-14, 3, 0, 10, 14, 3, 0, -4]).fill(0x8fb2c6);               // windscreen/cabin glass
  g.circle(-18, 15, 4).fill(0x111111); g.circle(18, 15, 4).fill(0x111111);
  return g;
}
