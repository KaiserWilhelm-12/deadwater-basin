import { Container, Graphics } from 'pixi.js';
import { Animator } from './anim/driver';
import { zombieLook, isCrawler } from './anim/look';
import { Figure, makeFigure } from './anim/sprites';
import { worldToScreen } from './sim/iso';
import { TUNING } from './sim/items';
import { Building, insideBuilding } from './sim/map';
import { GameState } from './sim/state';
import type { Interp } from './interp';

type Roof = { b: Building; g: Graphics };
interface Z { puppet: Figure; anim: Animator; bar: Graphics; hp: number; lx: number; ly: number; fx: number; fy: number }
interface Corpse { puppet: Figure; anim: Animator; age: number; x: number; y: number; fx: number; fy: number }

const MAX_CORPSES = 15, CORPSE_FADE_AT = 30, VIEW_RADIUS = 26, SHOW_RADIUS = 42;

/** Owns the Graphics/puppets for zombies, corpses, crates and shot effects. Created once; sync() only moves and poses. */
export class EntityLayer {
  private zs = new Map<number, Z>();
  private corpses: Corpse[] = [];
  private cs = new Map<number, Graphics>();
  private fx: { g: Graphics; t: number }[] = [];

  constructor(private objects: Container) {}

  /** Drop everything (new game): no corpses are left behind. */
  reset() {
    for (const z of this.zs.values()) z.puppet.destroy();
    for (const c of this.corpses) c.puppet.destroy();
    for (const g of this.cs.values()) g.destroy();
    this.zs.clear(); this.corpses = []; this.cs.clear();
  }

  sync(s: GameState, roofs: Roof[], dt: number, near: number | null, ip: Interp) {
    // things under an opaque roof are hidden (free fog of war)
    const hidden = (x: number, y: number) => roofs.some((r) => r.g.alpha > 0.4 && insideBuilding(r.b, x, y));
    const px = s.player.x, py = s.player.y;
    const cLive = new Set<number>();
    for (const c of s.containers) if (Math.abs(c.x - px) < SHOW_RADIUS && Math.abs(c.y - py) < SHOW_RADIUS) cLive.add(c.id); // only crates that can be on screen get a Graphics
    for (const [id, g] of this.cs) if (!cLive.has(id)) { g.destroy(); this.cs.delete(id); }
    for (const c of s.containers) {
      if (!cLive.has(c.id)) continue;
      let g = this.cs.get(c.id);
      if (!g) {
        g = new Graphics();
        g.poly([0, -10, 14, -3, 0, 4, -14, -3]).fill(0xa5803f);
        g.poly([-14, -3, 0, 4, 0, 14, -14, 7]).fill(0x7a5c2a);
        g.poly([14, -3, 0, 4, 0, 14, 14, 7]).fill(0x5d4420);
        this.objects.addChild(g); this.cs.set(c.id, g);
      }
      const sp = worldToScreen(c.x, c.y);
      g.position.set(sp.x, sp.y); g.zIndex = c.x + c.y;
      g.alpha = c.looted ? 0.35 : 1;
      g.tint = near === c.id ? 0xffffaa : 0xffffff;
      g.visible = !hidden(c.x, c.y);
    }

    const live = new Set<number>();
    const alive = new Set<number>();
    for (const z of s.zombies) {
      alive.add(z.id);
      if (Math.abs(z.x - px) > SHOW_RADIUS || Math.abs(z.y - py) > SHOW_RADIUS) continue; // dormant and far away: no puppet at all
      live.add(z.id);
      let e = this.zs.get(z.id);
      if (!e) {
        const look = zombieLook(z.id), puppet = makeFigure(look), bar = new Graphics();
        bar.zIndex = 1e7; puppet.container.addChild(bar);
        this.objects.addChild(puppet.container);
        e = { puppet, anim: new Animator('zombie', look.decay === 2), bar, hp: -1, lx: z.x, ly: z.y, fx: z.fx || 0, fy: z.fy || 1 };
        this.zs.set(z.id, e);
      }
      if (e.hp !== z.hp) { // redraw the bar only on change
        e.hp = z.hp; e.bar.clear();
        if (z.hp < TUNING.zombieHp) {
          const top = isCrawler(z.id) ? -44 : -96 * zombieLook(z.id).height; // head height above the feet anchor in the 112x128 cells
          e.bar.rect(-10, top, 20, 3).fill(0x331111);
          e.bar.rect(-10, top, Math.max(0, 20 * (z.hp / TUNING.zombieHp)), 3).fill(0xd04a3a);
        }
      }
      const rp = ip.at(`z${z.id}`, z), sp = worldToScreen(rp.x, rp.y), rx = rp.x, ry = rp.y;
      e.puppet.container.position.set(sp.x, sp.y); e.puppet.container.zIndex = rx + ry;
      const vis = !hidden(z.x, z.y);
      e.puppet.container.visible = vis;
      // an infected standing in front of the player (draws over them) turns translucent so the player stays readable in a crowd
      e.puppet.container.alpha = z.x + z.y > s.player.x + s.player.y && Math.hypot(z.x - s.player.x, z.y - s.player.y) < 1.4 ? 0.62 : 1;
      if (vis && Math.hypot(z.x - s.player.x, z.y - s.player.y) < VIEW_RADIUS) { // pose only what can be on screen
        const moved = Math.hypot(rx - e.lx, ry - e.ly);
        if (z.fx || z.fy) { e.fx = z.fx; e.fy = z.fy; }
        const p = e.anim.update(dt, { moved: moved < 1 ? moved : 0, fx: e.fx, fy: e.fy, weapon: 'none', dead: false, chase: z.mode === 'chase', stun: z.stun, wind: z.wind });
        e.puppet.update(p, e.fx, e.fy);
        e.puppet.container.tint = z.mode === 'chase' ? 0xffd0c0 : 0xffffff;
      }
      e.lx = rx; e.ly = ry;
    }
    // zombies that left the sim died: keep the body and play the fall
    for (const [id, e] of this.zs) {
      if (live.has(id)) continue;
      if (alive.has(id)) { this.zs.delete(id); e.bar.destroy(); e.puppet.destroy(); continue; } // walked out of range, not dead
      this.zs.delete(id); e.bar.destroy();
      this.corpses.push({ puppet: e.puppet, anim: e.anim, age: 0, x: e.lx, y: e.ly, fx: e.fx, fy: e.fy });
      e.puppet.container.zIndex = e.lx + e.ly - 0.3;
      while (this.corpses.length > MAX_CORPSES) this.corpses.shift()!.puppet.destroy();
    }
    for (const c of this.corpses) {
      c.age += dt;
      c.puppet.update(c.anim.update(dt, { moved: 0, fx: c.fx, fy: c.fy, weapon: 'none', dead: true }), c.fx, c.fy);
      c.puppet.container.alpha = c.age > CORPSE_FADE_AT ? Math.max(0, 1 - (c.age - CORPSE_FADE_AT) / 3) : 1;
      c.puppet.container.visible = !hidden(c.x, c.y);
    }
    this.corpses = this.corpses.filter((c) => (c.age < CORPSE_FADE_AT + 3 ? true : (c.puppet.destroy(), false)));

    for (const f of this.fx) { f.t -= dt; f.g.alpha = Math.max(0, f.t / 0.1); }
    this.fx = this.fx.filter((f) => (f.t > 0 ? true : (f.g.destroy(), false)));
  }

  tracer(x0: number, y0: number, x1: number, y1: number) {
    const a = worldToScreen(x0, y0), b = worldToScreen(x1, y1);
    const g = new Graphics().moveTo(a.x, a.y - 18).lineTo(b.x, b.y - 18).stroke({ color: 0xffe9a0, width: 2 });
    g.zIndex = 9999; this.objects.addChild(g); this.fx.push({ g, t: 0.1 });
  }
}
