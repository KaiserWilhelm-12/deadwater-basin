import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { Animator } from './anim/driver';
import { zombieLook, isCrawler, SURVIVORS } from './anim/look';
import { makeInfectedFigure } from './anim/layered';
import { Figure, loadCharAtlases, makeFigure, survivorAtlases } from './anim/sprites';
import { worldToScreen } from './sim/iso';
import { TUNING } from './sim/items';
import { Building, insideBuilding } from './sim/map';
import { GameState } from './sim/state';
import type { Interp } from './interp';

type Roof = { b: Building; g: Graphics };
interface Z { flashT: number; puppet: Figure; anim: Animator; bar: Graphics; hp: number; lx: number; ly: number; fx: number; fy: number }
interface Corpse { puppet: Figure; anim: Animator; age: number; x: number; y: number; fx: number; fy: number }

export const HIT_TINT = 0xff6a5a, HIT_FLASH_SECS = 0.09, BLOOD_TINT = 0x7a1010, BLOOD_SECS = 0.4, BLOOD_PER_HIT = 6, BLOOD_POOL = 24;
export const DECAL_POOL = 40, DECAL_SECS = 30, DECAL_FADE = 8;
/** A soft round blob drawn once on a canvas, shared by every stain. */
function blobTexture(): Texture {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d')!, g = x.createRadialGradient(16, 16, 1, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.55, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return Texture.from(c);
}
const MAX_CORPSES = 15, CORPSE_FADE_AT = 30, VIEW_RADIUS = 26, SHOW_RADIUS = 42;

/** Owns the Graphics/puppets for zombies, corpses, crates and shot effects. Created once; sync() only moves and poses. */
export class EntityLayer {
  private zs = new Map<number, Z>();
  private corpses: Corpse[] = [];
  private cs = new Map<number, Graphics>();
  private fx: { g: Graphics; t: number }[] = [];
  /** Blood specks: a fixed pool of tinted sprites reused round-robin, so a hit never allocates. */
  private blood: { s: Sprite; t: number; vx: number; vy: number }[] = [];
  private bloodN = 0;
  /** Stains left on the ground by hits: a pool reused round-robin that fades over 30 s. */
  private decals: { s: Sprite; t: number }[] = [];
  private decalN = 0;
  private blob: Texture | null = null;
  private npcs = new Map<number, { puppet: Figure; anim: Animator; lx: number; ly: number; fx: number; fy: number; tag: Text }>();
  private npcLoading = new Set<number>();
  /** Bumped by reset(): a survivor whose atlas finishes loading after a new game began must not be added to the new world. */
  private gen = 0;

  constructor(private objects: Container) {}

  /** Drop everything (new game): no corpses are left behind. */
  reset() {
    for (const z of this.zs.values()) z.puppet.destroy();
    for (const c of this.corpses) c.puppet.destroy();
    for (const g of this.cs.values()) g.destroy();
    for (const n of this.npcs.values()) n.puppet.destroy();
    this.npcs.clear(); this.npcLoading.clear(); this.gen++;
    this.zs.clear(); this.corpses = []; this.cs.clear();
    for (const b of this.blood) b.s.destroy(); this.blood = []; this.bloodN = 0;
    for (const d of this.decals) d.s.destroy(); this.decals = []; this.decalN = 0;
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
        if (c.f !== undefined) g.poly([0, -34, 5, -28, 0, -22, -5, -28]).fill(0xf2e6b8).stroke({ width: 1, color: 0x2a2418 });   // furniture: a small marker over the piece, the sprite itself is the world prop
        else {
          g.poly([0, -10, 14, -3, 0, 4, -14, -3]).fill(0xa5803f);
          g.poly([-14, -3, 0, 4, 0, 14, -14, 7]).fill(0x7a5c2a);
          g.poly([14, -3, 0, 4, 0, 14, 14, 7]).fill(0x5d4420);
        }
        this.objects.addChild(g); this.cs.set(c.id, g);
      }
      const sp = worldToScreen(c.x, c.y);
      g.position.set(sp.x, sp.y); g.zIndex = c.x + c.y;
      g.alpha = c.looted ? (c.f !== undefined ? 0 : 0.35) : 1;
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
        const look = zombieLook(z.id), puppet = makeInfectedFigure(look, z.id) ?? makeFigure(look), bar = new Graphics();
        bar.zIndex = 1e7; puppet.container.addChild(bar);
        this.objects.addChild(puppet.container);
        e = { flashT: 0, puppet, anim: new Animator('zombie', look.decay === 2, ((z.id * 0.6180339887) % 1)), bar, hp: -1, lx: z.x, ly: z.y, fx: z.fx || 0, fy: z.fy || 1 };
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
        e.puppet.container.tint = e.flashT > 0 ? HIT_TINT : z.mode === 'chase' ? 0xffd0c0 : 0xffffff;
      }
      if (e.flashT > 0) e.flashT -= dt;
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

    // other survivors
    const nl = new Set<number>();
    for (const n of s.npcs ?? []) {
      if (Math.abs(n.x - px) > SHOW_RADIUS || Math.abs(n.y - py) > SHOW_RADIUS) continue;
      nl.add(n.id);
      let e = this.npcs.get(n.id);
      if (!e) {
        if (this.npcLoading.has(n.id)) continue;
        this.npcLoading.add(n.id);
        const look = SURVIVORS[n.look] ?? SURVIVORS[0], gen = this.gen;
        void loadCharAtlases(survivorAtlases(look)).then(() => {
          if (gen !== this.gen) return; // reset() already cleared the loading set
          this.npcLoading.delete(n.id);
          const puppet = makeFigure(look), tag = new Text({ text: n.name, style: { fontFamily: 'monospace', fontSize: 11, fill: 0xf2e6b8, stroke: { color: 0x000000, width: 3 } } });
          tag.anchor.set(0.5, 1); tag.position.set(0, -100 * look.height); puppet.container.addChild(tag);
          this.objects.addChild(puppet.container);
          this.npcs.set(n.id, { puppet, anim: new Animator('player'), lx: n.x, ly: n.y, fx: n.fx, fy: n.fy, tag });
        });
        continue;
      }
      const rp = ip.at(`n${n.id}`, n), sp = worldToScreen(rp.x, rp.y);
      e.puppet.container.position.set(sp.x, sp.y); e.puppet.container.zIndex = rp.x + rp.y;
      e.puppet.container.visible = !hidden(n.x, n.y);
      e.tag.text = n.ally ? `${n.name} (ally)` : n.name;
      const moved = Math.hypot(rp.x - e.lx, rp.y - e.ly);
      if (n.fx || n.fy) { e.fx = n.fx; e.fy = n.fy; }
      e.puppet.update(e.anim.update(dt, { moved: moved < 1 ? moved : 0, fx: e.fx, fy: e.fy, weapon: n.ally ? 'bat' : 'none', dead: false }), e.fx, e.fy);
      e.lx = rp.x; e.ly = rp.y;
    }
    for (const [id, e] of this.npcs) if (!nl.has(id)) { this.npcs.delete(id); e.puppet.destroy(); }
    for (const b of this.blood) {
      if (b.t <= 0) continue;
      b.t -= dt; b.s.x += b.vx * dt; b.s.y += b.vy * dt; b.vy += 220 * dt;
      b.s.alpha = Math.max(0, b.t / BLOOD_SECS); if (b.t <= 0) b.s.visible = false;
    }
    for (const d of this.decals) {
      if (d.t <= 0) continue;
      d.t -= dt; d.s.alpha = d.t <= 0 ? 0 : Math.min(0.55, (d.t / DECAL_FADE) * 0.55); if (d.t <= 0) d.s.visible = false;
    }
    for (const f of this.fx) { f.t -= dt; f.g.alpha = Math.max(0, f.t / 0.1); }
    this.fx = this.fx.filter((f) => (f.t > 0 ? true : (f.g.destroy(), false)));
  }

  /** A melee or shot hit at world (x, y): flash the nearest infected and spray pooled blood. */
  hit(x: number, y: number) {
    let best: Z | null = null, bd = 1.5;
    for (const e of this.zs.values()) { const d = Math.hypot(e.lx - x, e.ly - y); if (d < bd) { bd = d; best = e; } }
    if (best) best.flashT = HIT_FLASH_SECS;
    const sp = worldToScreen(x, y);
    this.stain(sp.x + (Math.random() - 0.5) * 16, sp.y + 2 + Math.random() * 6, 0.8 + Math.random() * 0.7);
    for (let i = 0; i < BLOOD_PER_HIT; i++) {
      let b = this.blood[this.bloodN % BLOOD_POOL]; this.bloodN++;
      if (!b) { const s = new Sprite(Texture.WHITE); s.tint = BLOOD_TINT; s.width = 4; s.height = 3; s.anchor.set(0.5); s.zIndex = 1e7; this.objects.addChild(s); b = { s, t: 0, vx: 0, vy: 0 }; this.blood.push(b); }
      const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 70;
      b.t = BLOOD_SECS; b.vx = Math.cos(a) * v; b.vy = Math.sin(a) * v - 60;
      b.s.position.set(sp.x, sp.y - 40); b.s.alpha = 1; b.s.visible = true;
    }
  }

  /** A dark flat stain on the ground at screen (x, y). */
  private stain(x: number, y: number, size: number) {
    let d = this.decals[this.decalN % DECAL_POOL]; this.decalN++;
    if (!d) { this.blob ??= blobTexture(); const s = new Sprite(this.blob); s.anchor.set(0.5); s.tint = 0x3a0c0a; s.zIndex = -1e5; this.objects.addChild(s); d = { s, t: 0 }; this.decals.push(d); }
    d.t = DECAL_SECS; d.s.position.set(x, y); d.s.scale.set(size, size * 0.5); d.s.rotation = (Math.random() - 0.5) * 0.4; d.s.alpha = 0.55; d.s.visible = true;
  }

  tracer(x0: number, y0: number, x1: number, y1: number) {
    const a = worldToScreen(x0, y0), b = worldToScreen(x1, y1);
    const g = new Graphics().moveTo(a.x, a.y - 18).lineTo(b.x, b.y - 18).stroke({ color: 0xffe9a0, width: 2 });
    g.circle(a.x, a.y - 18, 9).fill({ color: 0xffb040, alpha: 0.45 }); g.circle(a.x, a.y - 18, 4.5).fill(0xfff4c8); // muzzle flash
    g.zIndex = 9999; this.objects.addChild(g); this.fx.push({ g, t: 0.1 });
  }
}
