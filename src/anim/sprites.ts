import { Assets, Container, Graphics, Sprite, Spritesheet, Texture } from 'pixi.js';
import { octant } from './driver';
import { Look } from './look';
import { PoseParams } from './pose';
import { Puppet } from './puppet';
import { ADULT_M, PX_UP, SHADOW, SPRITE_SCALE } from './scale';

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
  if (moving && len('walk')) return { clip: 'walk', i: walkFrame(p.phase) % len('walk') };
  return { clip: 'idle', i: Math.floor(p.t * 3) % Math.max(1, len('idle')) };
}

/**
 * Why a Blender-rendered figure cannot show this pose, or null when its clips cover it. The layered atlases hold idle, walk,
 * a bat swing, pistol aim and fire, hit and death: anything else (an interaction, reloading, a knife, axe, crowbar or bare-hand
 * attack, a survivor's broken arm or leg) is drawn by the procedural rig at the same scale instead of passing another clip off as it.
 */
export function layeredGap(p: PoseParams, has: (c: Clip) => boolean): string | null {
  if (p.death > 0) return null;
  if (p.act && p.actW > 0.3) return `${p.act} pose`;
  if (p.swing >= 0 && (p.weapon !== 'bat' || !has('swing'))) return `${p.weapon === 'none' ? 'unarmed' : p.weapon} attack`;
  if (p.kind === 'player' && p.limp) return 'hanging arm';
  if (p.kind === 'player' && p.legHurt >= 0.6 && p.amp > 0.15) return 'limp';
  return null;
}
/** Standing height in metres of a sheet's idle frame (its trimmed top edge, less the 2 px of soft outline), so a stand-in rig matches the sheet it replaces. */
export function sheetHeightM(atlas: { sheet: { data: { frames: Record<string, unknown> } } }): number {
  const f = atlas.sheet.data.frames['idle_S_00'] as { spriteSourceSize: { y: number } };
  return ((104 - f.spriteSourceSize.y - 2) * BASE) / PX_UP;
}
/** Holds a rendered octant until the facing is well inside a new one (about 12 degrees past the boundary), so a facing hovering at a boundary cannot flicker. */
export function holdOctant(held: number, fx: number, fy: number, margin = 0.2): number {
  const want = octant(fx, fy);
  if (held < 0 || want === held) return want;
  const sa = Math.atan2((fx + fy) / 2, fx - fy), d = Math.abs(Math.atan2(Math.sin(sa - held * Math.PI / 4), Math.cos(sa - held * Math.PI / 4)));
  return d > Math.PI / 8 + margin ? want : held;
}

export interface Atlas { sheet: Spritesheet; len: Map<Clip, number> }
const atlases = new Map<string, Atlas>();
const CLIPS: Clip[] = ['idle', 'walk', 'swing', 'aim', 'fire', 'hit', 'death', 'lunge'];
export async function loadCharAtlases(ids: string[]): Promise<void> {
  await Promise.all(ids.filter((id) => !atlases.has(id)).map(async (id) => {
    try {
      const tex = await Assets.load<Texture>(`${import.meta.env.BASE_URL}chars/${id}.png`);
      const data = await (await fetch(`${import.meta.env.BASE_URL}chars/${id}.json`)).json();
      const sheet = new Spritesheet(tex, data); await sheet.parse();
      const len = new Map<Clip, number>();
      for (const c of CLIPS) { let n = 0; while (sheet.textures[`${c}_S_${String(n).padStart(2, '0')}`]) n++; len.set(c, n); }
      atlases.set(id, { sheet, len });
    } catch { /* atlas missing: the puppet is used instead */ }
  }));
}
export const getAtlas = (id: string): Atlas | undefined => atlases.get(id);
export const atlasId = (look: Look) => look.name.split(' ')[0].toLowerCase();
/** Atlases a survivor needs: the body and its weapon-in-hand layer (bat/pistol frames for idle, walk and hit). */
export const survivorAtlases = (look: Look) => [atlasId(look), `${atlasId(look)}_w`];
/** Loaded up front: cars and the crawler. Walking infected use the layered atlases (INFECTED_LAYER_IDS); the old archetype sheets (fisherman, logger ...) are no longer loaded, which saves ~28 MiB of decoded image memory (a lot on an iPad). Survivors load on demand. */
export const INFECTED_ATLASES = ['cars', 'crawler'];

const ANCHOR = { x: 56 / 112, y: 104 / 128 }, ANCHOR_LOW = { x: 56 / 112, y: 74 / 128 }; // lying bodies are rendered higher in the cell
const DECAY_TINT = [0xffffff, 0xefefe6, 0xc4cdbb];
const BASE = SPRITE_SCALE;

export class SpriteFigure implements Figure {
  readonly container = new Container();
  private sprite: Sprite;
  private held: Sprite;
  private oct = -1; private mv = false; private fallback: Puppet | null = null;
  /** What this sheet's clips lack for the current pose (drawn by the procedural rig instead), or null. */
  gap: string | null = null;
  constructor(private atlas: Atlas, private look: Look, private id: string) {
    const shadow = new Graphics().ellipse(0, 0, SHADOW.rx, SHADOW.ry).fill({ color: 0x000000, alpha: 0.35 });
    this.sprite = new Sprite(atlas.sheet.textures['idle_S_00']); this.sprite.anchor.set(ANCHOR.x, ANCHOR.y);
    this.sprite.scale.set(BASE); this.held = new Sprite(); this.held.visible = false; this.container.addChild(shadow, this.sprite, this.held);
    this.sprite.tint = DECAY_TINT[look.decay];
  }
  update(p: PoseParams, fx: number, fy: number) {
    this.gap = layeredGap(p, (c) => (this.atlas.len.get(c) ?? 0) > 0);
    if (this.gap) { // no clip for this pose: the procedural rig, same scale and anchor, stands in
      if (!this.fallback) { this.fallback = new Puppet({ ...this.look, height: sheetHeightM(this.atlas) / ADULT_M }, false); this.container.addChild(this.fallback.container); }
      this.sprite.visible = this.held.visible = false; this.fallback.container.visible = true; this.fallback.update(p, fx, fy); return;
    }
    if (this.fallback?.container.visible) { this.fallback.container.visible = false; this.sprite.visible = true; }
    this.mv = this.mv ? p.amp > 0.08 : p.amp > 0.22; // hysteresis: a thumb or a shove hovering at the threshold must not flicker walk/idle
    p.amp = this.mv ? Math.max(p.amp, 0.2) : Math.min(p.amp, 0.1);
    const { clip, i } = pickClip(p, (c) => this.atlas.len.get(c) ?? 0);
    this.oct = holdOctant(this.oct, fx, fy);
    const { name, mirror } = frameName(clip, this.oct, i);
    this.sprite.texture = this.atlas.sheet.textures[name] ?? this.atlas.sheet.textures['idle_S_00'];
    const low = clip === 'death' || this.id === 'crawler'; this.sprite.anchor.set(low ? ANCHOR_LOW.x : ANCHOR.x, low ? ANCHOR_LOW.y : ANCHOR.y);
    // infected vary in build; survivors keep the proportions they were modelled with
    const sy = p.kind === 'zombie' ? BASE * this.look.height : BASE, sx = p.kind === 'zombie' ? BASE * Math.sqrt(this.look.girth) : BASE;
    this.sprite.scale.set(mirror ? -sx : sx, sy);
    const layer = atlases.get(`${this.id}_w`), w = p.weapon;
    const hand = layer && (w === 'bat' || w === 'pistol') && (clip === 'idle' || clip === 'walk' || clip === 'hit') ? layer.sheet.textures[`${w}_${name}`] : undefined; // swing/aim/fire frames already include the weapon (a bat swing; other weapons fall back above)
    this.held.visible = !!hand;
    if (hand) { this.held.texture = hand; this.held.anchor.copyFrom(this.sprite.anchor); this.held.scale.copyFrom(this.sprite.scale); }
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
export function carFrame(model: number, fx: number, fy: number, oct = octant(fx, fy)): { tex: Texture; mirror: boolean } | null {
  const a = atlases.get('cars'); if (!a) return null;
  const tex = a.sheet.textures[`${CAR_MODELS[model % CAR_MODELS.length]}_${OCT_DIR[oct]}`];
  return tex ? { tex, mirror: OCT_MIRROR[oct] } : null;
}
export const CAR_ANCHOR = { x: 0.5, y: 96 / 144 }, CAR_SCALE = SPRITE_SCALE; // camera scale: the 4.6 m sedan model covers its 4.6 m footprint
