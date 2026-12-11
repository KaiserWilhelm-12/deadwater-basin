import { Assets, Container, Graphics, Sprite, Spritesheet, Texture } from 'pixi.js';
import { octant } from './driver';
import { Look } from './look';
import { PoseParams } from './pose';
import { Puppet } from './puppet';

/** Anything the entity layer can place in the world: a Blender-rendered sprite or the procedural puppet fallback. */
export interface Figure { readonly container: Container; update(p: PoseParams, fx: number, fy: number): void; destroy(): void }

export const CLIP_FRAMES = 8;
/** Rendered screen directions; the other three octants mirror them. Octant order: 0=E,1=SE,2=S,3=SW,4=W,5=NW,6=N,7=NE. */
const OCT_DIR = ['E', 'SE', 'S', 'SE', 'E', 'NE', 'N', 'NE'];
const OCT_MIRROR = [false, false, false, true, true, true, false, false];

export type Clip = 'idle' | 'walk' | 'swing' | 'aim' | 'fire' | 'hit' | 'death' | 'lunge';
export function frameName(clip: Clip, oct: number, i: number): { name: string; mirror: boolean } {
  return { name: `${clip}_${OCT_DIR[oct]}_${String(i).padStart(2, '0')}`, mirror: OCT_MIRROR[oct] };
}
/** Gait phase (radians) -> walk frame index. */
export const walkFrame = (phase: number): number => Math.floor((((phase / (2 * Math.PI)) % 1) + 1) % 1 * CLIP_FRAMES) % CLIP_FRAMES;

const atFrac = (u: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(u * n)));
/** Which clip and frame a pose shows. `len(clip)` is the frame count the atlas holds for it (0 = absent, so the next best clip is used). */
export function pickClip(p: PoseParams, len: (c: Clip) => number): { clip: Clip; i: number } {
  const moving = p.amp > 0.15;
  if (p.death > 0 && len('death')) return { clip: 'death', i: atFrac(p.death, len('death')) };
  if (p.swing >= 0 && len('swing')) return { clip: 'swing', i: atFrac(p.swing, len('swing')) };
  if (p.lunge >= 0 && len('lunge')) return { clip: 'lunge', i: atFrac(p.lunge, len('lunge')) };
  if (p.flinch > 0.25 && len('hit')) return { clip: 'hit', i: 0 };
  if (p.weapon === 'pistol' && !moving) { const c = p.recoil > 0.3 ? 'fire' : 'aim'; if (len(c)) return { clip: c, i: 0 }; }
  if (moving && len('walk')) return { clip: 'walk', i: walkFrame(p.phase + (p.seed ?? 0) * Math.PI * 2) % len('walk') };
  return { clip: 'idle', i: Math.floor((p.t + (p.seed ?? 0) * 5) * 3) % Math.max(1, len('idle')) };
}

export interface Atlas { sheet: Spritesheet; len: Map<Clip, number> }
const atlases = new Map<string, Atlas>();
const CLIPS: Clip[] = ['idle', 'walk', 'swing', 'aim', 'fire', 'hit', 'death', 'lunge'];
const loading = new Map<string, Promise<void>>();
/** Load atlases by id. Concurrent calls for the same id (the creator preview asks on every click) share one load instead of parsing the same sheet twice. */
export async function loadCharAtlases(ids: string[]): Promise<void> {
  await Promise.all(ids.filter((id) => !atlases.has(id)).map((id) => {
    let job = loading.get(id);
    if (!job) { job = loadOne(id).finally(() => loading.delete(id)); loading.set(id, job); }
    return job;
  }));
}
async function loadOne(id: string): Promise<void> {
  try {
    const tex = await Assets.load<Texture>(`${import.meta.env.BASE_URL}chars/${id}.png`);
    const res = await fetch(`${import.meta.env.BASE_URL}chars/${id}.json`);
    if (!res.ok) throw new Error(`${id}.json ${res.status}`);
    const sheet = new Spritesheet(tex, await res.json()); await sheet.parse();
    const len = new Map<Clip, number>();
    for (const c of CLIPS) { let n = 0; while (sheet.textures[`${c}_S_${String(n).padStart(2, '0')}`]) n++; len.set(c, n); }
    atlases.set(id, { sheet, len });
  } catch { /* atlas missing: the puppet is used instead */ }
}
export const getAtlas = (id: string): Atlas | undefined => atlases.get(id);
export const atlasId = (look: Look) => look.name.split(' ')[0].toLowerCase();
/** Atlases a survivor needs: the body and its weapon-in-hand layer (bat/pistol frames for idle, walk and hit). */
export const survivorAtlases = (look: Look) => [atlasId(look), `${atlasId(look)}_w`];
/** The infected archetypes, loaded up front; survivors load on demand. */
export const INFECTED_ATLASES = ['cars', 'fisherman', 'logger', 'cannery', 'clinic', 'dock', 'townsperson', 'crawler', 'mechanic', 'teacher', 'jogger'];

const ANCHOR = { x: 56 / 112, y: 104 / 128 }, ANCHOR_LOW = { x: 56 / 112, y: 74 / 128 }; // lying bodies are rendered higher in the cell
const DECAY_TINT = [0xffffff, 0xefefe6, 0xc4cdbb];
const BASE = 1.15;

const ease = (u: number) => u * u * (3 - 2 * u);
/** Procedural motion layered over the baked frames, all on the body container (feet are the origin): a step bob, a weight-shift sway, breathing at rest, a stagger for the infected, the wind-up lean of a lunge, a recoil flinch and a stretch on a swing. Costs a handful of multiplies. */
export function secondaryMotion(body: Container, shadow: Graphics, p: PoseParams, moving: boolean, mirror: boolean) {
  const sd = p.seed ?? 0, z = p.kind === 'zombie', dir = mirror ? -1 : 1;
  const step = Math.sin(p.phase + sd * 6.28);
  const bob = moving ? Math.abs(step) * (z ? 1.4 : 2.2) * Math.min(1.3, p.amp) : 0;
  let rot = moving ? step * 0.02 * Math.min(1.3, p.amp) : 0, lean = 0, sy = 1 + (moving ? 0 : Math.sin(p.t * 2.2 + sd * 6.28) * 0.012), sx = 1;
  if (z) { // a ragged, off-balance shamble; more urgent when hunting
    rot += Math.sin(p.t * 1.3 + sd * 9) * (moving ? 0.035 : 0.02) + (moving ? Math.sin(p.phase * 0.5 + sd * 5) * 0.025 : 0);
    lean += p.aim > 0.5 ? 0.06 : 0;
  }
  if (p.lunge >= 0) { const l = p.lunge; lean += l < 0.7 ? -0.14 * ease(l / 0.7) : -0.14 + 0.36 * ease((l - 0.7) / 0.3); sy *= 1 + 0.03 * Math.sin(Math.PI * l); }
  if (p.swing >= 0) { const k = Math.sin(Math.PI * p.swing); sx *= 1 + 0.05 * k; lean += 0.1 * k; }
  if (p.recoil > 0) { lean -= 0.05 * p.recoil; sy *= 1 - 0.02 * p.recoil; }
  if (p.flinch > 0) { lean -= 0.16 * p.flinch; rot -= 0.05 * p.flinch; sy *= 1 - 0.05 * p.flinch; }
  body.y = -bob; body.rotation = rot * dir; body.skew.x = lean * dir; body.scale.set(sx, sy);
  shadow.scale.set(1 - bob * 0.025, 1 - bob * 0.025);
}

export class SpriteFigure implements Figure {
  readonly container = new Container();
  private sprite: Sprite;
  private held: Sprite;
  /** Sprite and held weapon live in one body container so bob, sway and lean move them together; the shadow stays on the ground. */
  private body = new Container();
  private shadow: Graphics;
  private oct = -1; private mv = false;
  constructor(private atlas: Atlas, private look: Look, private id: string) {
    this.shadow = new Graphics().ellipse(0, 0, 13, 6).fill({ color: 0x000000, alpha: 0.35 });
    this.sprite = new Sprite(atlas.sheet.textures['idle_S_00']); this.sprite.anchor.set(ANCHOR.x, ANCHOR.y);
    this.sprite.scale.set(BASE); this.held = new Sprite(); this.held.visible = false; this.body.addChild(this.sprite, this.held); this.container.addChild(this.shadow, this.body);
    this.sprite.tint = DECAY_TINT[look.decay];
  }
  update(p: PoseParams, fx: number, fy: number) {
    this.mv = this.mv ? p.amp > 0.08 : p.amp > 0.22; // hysteresis: a thumb or a shove hovering at the threshold must not flicker walk/idle
    p.amp = this.mv ? Math.max(p.amp, 0.2) : Math.min(p.amp, 0.1);
    const { clip, i } = pickClip(p, (c) => this.atlas.len.get(c) ?? 0);
    const want = octant(fx, fy);
    if (this.oct < 0) this.oct = want;
    else if (want !== this.oct) { // turn only once the facing is clearly inside the new octant (about 12 degrees past the boundary), so the sprite does not pop back and forth
      const sa = Math.atan2((fx + fy) / 2, fx - fy), d = Math.abs(Math.atan2(Math.sin(sa - this.oct * Math.PI / 4), Math.cos(sa - this.oct * Math.PI / 4)));
      if (d > Math.PI / 8 + 0.2) this.oct = want;
    }
    const { name, mirror } = frameName(clip, this.oct, i);
    this.sprite.texture = this.atlas.sheet.textures[name] ?? this.atlas.sheet.textures['idle_S_00'];
    const low = clip === 'death' || this.id === 'crawler'; this.sprite.anchor.set(low ? ANCHOR_LOW.x : ANCHOR.x, low ? ANCHOR_LOW.y : ANCHOR.y);
    // infected vary in build; survivors keep the proportions they were modelled with
    const sy = p.kind === 'zombie' ? BASE * this.look.height : BASE, sx = p.kind === 'zombie' ? BASE * Math.sqrt(this.look.girth) : BASE;
    this.sprite.scale.set(mirror ? -sx : sx, sy);
    const layer = atlases.get(`${this.id}_w`), w = p.weapon;
    const hand = layer && (w === 'bat' || w === 'pistol') && (clip === 'idle' || clip === 'walk' || clip === 'hit') ? layer.sheet.textures[`${w}_${name}`] : undefined; // swing/aim/fire frames already include the weapon
    this.held.visible = !!hand;
    if (hand) { this.held.texture = hand; this.held.anchor.copyFrom(this.sprite.anchor); this.held.scale.copyFrom(this.sprite.scale); }
    secondaryMotion(this.body, this.shadow, p, this.mv, mirror);
  }
  destroy() { this.container.destroy({ children: true }); }
}

export function makeFigure(look: Look): Figure {
  const id = atlasId(look), a = atlases.get(id);
  return a ? new SpriteFigure(a, look, id) : new Puppet(look);
}

/** Car sprites (Blender-rendered, light grey so they can be tinted): models and their paint colours. */
export const CAR_MODELS = ['sedan', 'pickup', 'hatch', 'van'] as const;
export const CAR_TINTS = [0x5b7fa8, 0xa8503f, 0x6f8a62, 0x8a867a, 0xc2bca8, 0x4a5058, 0x9a7a4c];
/** The frame for a car of `model` pointing along world direction (fx, fy), or null when the atlas has not loaded (callers fall back to the drawn box). */
export function carFrame(model: number, fx: number, fy: number): { tex: Texture; mirror: boolean } | null {
  const a = atlases.get('cars'); if (!a) return null;
  const oct = octant(fx, fy), tex = a.sheet.textures[`${CAR_MODELS[model % CAR_MODELS.length]}_${OCT_DIR[oct]}`];
  return tex ? { tex, mirror: OCT_MIRROR[oct] } : null;
}
export const CAR_ANCHOR = { x: 0.5, y: 96 / 144 }, CAR_SCALE = 1.15;
