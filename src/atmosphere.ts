import { Application, Container, Graphics, RenderTexture, Sprite, Texture } from 'pixi.js';
import { PAL } from './palette';
import { worldToScreen } from './sim/iso';
import type { Prop } from './sim/map';
import type { Window } from './world';

function radialTexture(stops: [number, string][], size = 128): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(c);
}

const RAIN_COUNT: Record<string, number> = { battery: 45, balanced: 100, high: 180 };

/** Rain, puddle ripples, fog, lamp/window light pools and the vignette. Light is additive sprites (no screen filters: iPad fill-rate). */
export class Atmosphere {
  readonly fog = new Container();
  readonly rain = new Graphics();
  readonly lights = new Container();
  readonly vignette: Sprite;
  private ripples = new Graphics();
  private chunkGlows = new Map<number, Sprite[]>();
  private chunkPuddles = new Map<number, Prop[]>();
  private genGlows = new Map<number, Sprite>();
  private glowTex: Texture;
  private streaks: { x: number; y: number; l: number; v: number }[] = [];
  private fogPuffs: { s: Sprite; vx: number }[] = [];
  private t = 0;
  /** Night darkness: a quarter-resolution texture of near-black with soft holes erased where light is (torch, fires, lamps, windows). */
  readonly darkSprite = new Sprite();
  private darkRT: RenderTexture | null = null;
  private darkC = new Container();
  private darkBg = new Graphics();
  private holes: Sprite[] = [];
  private holeTex: Texture | null = null;
  private torch = 1;
  /** Render the darkness. extra: world-space lights (fires), radius in tiles. */
  /** Night darkness, or fog (0..1) by day: the same quarter-resolution layer with a clear circle around the player, so fog costs no extra pass. */
  renderDark(dk: number, world: Container, px: number, py: number, extra: { x: number; y: number; r: number }[], fog = 0) {
    const W = this.app.screen.width, H = this.app.screen.height, Q = 0.25;
    const night = Math.min(0.9, dk * 0.92), mist = fog * 0.72, foggy = mist > night;
    if (Math.max(night, mist) <= 0.02) { this.darkSprite.visible = false; return; }
    this.darkSprite.visible = true;
    const rw = Math.max(1, Math.ceil(W * Q)), rh = Math.max(1, Math.ceil(H * Q));
    if (!this.darkRT || this.darkRT.width !== rw || this.darkRT.height !== rh) {
      this.darkRT?.destroy(true); this.darkRT = RenderTexture.create({ width: rw, height: rh });
      this.darkSprite.texture = this.darkRT; this.darkC.addChild(this.darkBg);
      this.holeTex = radialTexture([[0, 'rgba(255,255,255,1)'], [0.5, 'rgba(255,255,255,0.7)'], [1, 'rgba(255,255,255,0)']]);
    }
    this.darkSprite.width = W; this.darkSprite.height = H;
    this.darkBg.clear().rect(0, 0, W, H).fill(foggy ? { color: 0xa8b0b2, alpha: mist } : { color: 0x03050c, alpha: night });
    this.darkC.scale.set(Q);
    let n = 0;
    const hole = (sx: number, sy: number, wpx: number, hpx: number) => {
      if (sx < -wpx || sx > W + wpx || sy < -hpx || sy > H + hpx) return;
      let h = this.holes[n++];
      if (!h) { h = new Sprite(this.holeTex!); h.anchor.set(0.5); h.blendMode = 'erase'; this.holes.push(h); this.darkC.addChild(h); }
      h.visible = true; h.position.set(sx, sy); h.width = wpx; h.height = hpx;
    };
    const ws = world.scale.x, wx = world.position.x, wy = world.position.y;
    const sp = worldToScreen(px, py);
    const tr = (foggy ? 12 - 4 * fog : 7.5) * 64 * ws; // your torch: about seven tiles of sight; in fog, eight to twelve
    hole(wx + sp.x * ws, wy + (sp.y - 20) * ws, tr * 2, tr);
    for (const e of extra) { const s = worldToScreen(e.x, e.y), r = e.r * 64 * ws; hole(wx + s.x * ws, wy + s.y * ws, r * 2, r); }
    if (this.gridOn && !foggy) for (const list of this.chunkGlows.values()) for (const g of list) { // lamp and window light opens the dark, not daytime fog
      if (!g.visible) continue;
      const big = g.scale.x > 1; // street lamp pool vs window or lamp head
      hole(wx + g.x * ws, wy + g.y * ws, 128 * g.scale.x * ws * (big ? 1.5 : 2.2), 128 * g.scale.y * ws * (big ? 1.5 : 2.2));
    }
    for (; n < this.holes.length; n++) this.holes[n].visible = false;
    this.app.renderer.render({ container: this.darkC, target: this.darkRT });
  }
  private gridOn = true;
  /** Mains power: street lamps and lit windows go dark when it fails. */
  setGrid(on: boolean) { if (on === this.gridOn) return; this.gridOn = on; for (const l of this.chunkGlows.values()) for (const g of l) g.visible = on; }
  private pk = 0; private snow = false; private want = 0;
  /** Weather from the sim: 0..1 intensity and whether it is snow. Eased in `update` so changes fade rather than pop. */
  setWeather(k: number, snow: boolean) { this.want = k; this.snow = snow; }

  constructor(private app: Application, world: Container, quality: string, rainOn: boolean) {
    world.addChildAt(this.ripples, 1); // above ground, below objects
    const glow = radialTexture([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]);
    this.glowTex = glow;
    const vig = radialTexture([[0, 'rgba(5,8,12,0)'], [0.62, 'rgba(5,8,12,0)'], [1, 'rgba(5,8,12,0.62)']], 256);
    this.vignette = new Sprite(vig);
    this.lights.alpha = 0;
    const n = rainOn ? RAIN_COUNT[quality] ?? 100 : 0;
    for (let i = 0; i < n; i++) this.streaks.push({ x: Math.random() * 2000, y: Math.random() * 1200, l: 10 + Math.random() * 12, v: 700 + Math.random() * 400 });
    for (let i = 0; i < 7; i++) {
      const s = new Sprite(glow); s.anchor.set(0.5); s.tint = PAL.fog; s.alpha = 0.1; s.scale.set(5 + Math.random() * 4);
      s.position.set(Math.random() * 1600, Math.random() * 900);
      this.fog.addChild(s); this.fogPuffs.push({ s, vx: 8 + Math.random() * 14 });
    }
  }

  /** Street lamps and lit windows of a chunk that just streamed in. */
  addChunk(key: number, c: { lamps: { x: number; y: number }[]; windows: Window[]; puddles: Prop[] }) {
    const out: Sprite[] = [];
    for (const p of c.lamps) {
      const s = worldToScreen(p.x, p.y);
      const pool = new Sprite(this.glowTex); pool.anchor.set(0.5); pool.tint = PAL.sodium; pool.blendMode = 'add'; pool.position.set(s.x, s.y); pool.scale.set(3.4, 1.7);
      const head = new Sprite(this.glowTex); head.anchor.set(0.5); head.tint = 0xffd79a; head.blendMode = 'add'; head.position.set(s.x + 11, s.y - 62); head.scale.set(0.7);
      this.lights.addChild(pool, head); out.push(pool, head);
    }
    for (const w of c.windows) {
      const g = new Sprite(this.glowTex); g.anchor.set(0.5); g.tint = PAL.windowLit; g.blendMode = 'add'; g.position.set(w.x, w.y); g.scale.set(0.55);
      this.lights.addChild(g); out.push(g);
    }
    if (!this.gridOn) for (const g of out) g.visible = false;
    this.chunkGlows.set(key, out); this.chunkPuddles.set(key, c.puddles);
  }
  removeChunk(key: number) {
    for (const g of this.chunkGlows.get(key) ?? []) g.destroy();
    this.chunkGlows.delete(key); this.chunkPuddles.delete(key);
  }

  /** dark: 0 day..1 night. world: for mirroring camera. (px,py) player world pos for ripple culling. */
  update(dt: number, dark: number, world: Container, px: number, py: number, gens: { id: number; x: number; y: number; on: boolean }[] = []) {
    this.t += dt;
    const W = this.app.screen.width, H = this.app.screen.height;
    this.lights.position.set(world.position.x, world.position.y); this.lights.scale.set(world.scale.x, world.scale.y);
    this.lights.alpha = Math.min(1, dark * 1.1);
    const flick = 0.92 + Math.sin(this.t * 7) * 0.03;
    for (const list of this.chunkGlows.values()) for (const s of list) s.alpha = s.scale.x > 1 ? flick : 0.92 + Math.sin(this.t * 3 + s.x) * 0.04;
    const liveGens = new Set(gens.map((g) => g.id));
    for (const [id, sp] of this.genGlows) if (!liveGens.has(id)) { sp.destroy(); this.genGlows.delete(id); } // ids restart with a new game
    for (const g of gens) { // a running generator lights its room (warm additive pool, like the lamps)
      let sp = this.genGlows.get(g.id);
      if (!sp) { sp = new Sprite(this.glowTex); sp.anchor.set(0.5); sp.tint = 0xffd79a; sp.blendMode = 'add'; sp.scale.set(3.2, 2.2); this.lights.addChild(sp); this.genGlows.set(g.id, sp); }
      const w = worldToScreen(g.x, g.y); sp.position.set(w.x, w.y - 8);
      sp.visible = g.on; sp.alpha = flick;
    }
    this.vignette.width = W; this.vignette.height = H;
    for (const f of this.fogPuffs) { f.s.x += f.vx * dt; if (f.s.x > W + 400) f.s.x = -400; f.s.y = Math.min(f.s.y, H + 200); }
    this.rain.clear();
    this.pk += (this.want - this.pk) * Math.min(1, dt * 0.4);
    const shown = Math.floor(this.streaks.length * this.pk), fall = this.snow ? 0.22 : 1;
    for (let i = 0; i < this.streaks.length; i++) {
      const r = this.streaks[i];
      r.y += r.v * dt * fall; r.x -= r.v * 0.18 * dt * fall;
      if (i >= shown) { if (r.y > H) { r.y = -20; r.x = Math.random() * (W + 300); } continue; }
      if (r.y > H) { r.y = -20; r.x = Math.random() * (W + 300); } else if (r.x < -20) r.x = W + 20;
      if (this.snow) this.rain.circle(r.x, r.y, 1.6); else this.rain.moveTo(r.x, r.y).lineTo(r.x - r.l * 0.18, r.y + r.l);
    }
    if (shown > 0) { if (this.snow) this.rain.fill({ color: 0xf2f6f8, alpha: 0.75 }); else this.rain.stroke({ color: 0xaebdc4, alpha: 0.28, width: 1 }); }
    this.ripples.clear();
    for (const list of this.chunkPuddles.values()) for (const p of list) {
      if (Math.abs(p.x - px) > 14 || Math.abs(p.y - py) > 14) continue;
      const ph = (this.t * 0.8 + p.v * 0.29 + p.x) % 1, s = worldToScreen(p.x, p.y), r = 2 + ph * 9;
      this.ripples.ellipse(s.x, s.y, r, r / 2).stroke({ color: 0xdbe6ec, alpha: (1 - ph) * 0.5, width: 1 });
    }
  }
}
