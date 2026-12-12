import { Assets, Container, Graphics, Sprite, Spritesheet, Texture } from 'pixi.js';
import { headingAngle, sector } from './driver';
import { Look } from './look';
import { HUMAN_CLIPS, INFECTED_CLIPS, LOOP_FPS } from './clips';
import { ActPose, PoseParams, WeaponKind } from './pose';
import { Puppet } from './puppet';
import { ADULT_M, PX_UP, SHADOW, SPRITE_SCALE } from './scale';

/** Anything the entity layer can place in the world: a Blender-rendered sprite or the procedural puppet fallback. */
export interface Figure { readonly container: Container; update(p: PoseParams, fx: number, fy: number): void; destroy(): void }

export const CLIP_FRAMES = 8;
/** Octant order: 0=E,1=SE,2=S,3=SW,4=W,5=NW,6=N,7=NE. Older sheets render five directions and mirror the other three. */
const DIR8 = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const OCT_DIR = ['E', 'SE', 'S', 'SE', 'E', 'NE', 'N', 'NE'];
const OCT_MIRROR = [false, false, false, true, true, true, false, false];

export type Clip = 'idle' | 'walk' | 'sneak' | 'chase' | 'hit' | 'death' | 'swing' | 'stab' | 'chop' | 'aim' | 'fire' | 'lunge' | 'limp' | 'sling' | 'slingidle' | ActPose;
/** A frame's name; `eight` atlases hold all eight directions, so nothing is mirrored and a weapon stays in the right hand. */
export function frameName(clip: Clip, oct: number, i: number, eight = false): { name: string; mirror: boolean } {
  return { name: `${clip}_${eight ? DIR8[oct] : OCT_DIR[oct]}_${String(i).padStart(2, '0')}`, mirror: !eight && OCT_MIRROR[oct] };
}
/** Gait phase (radians) -> frame index of an n-frame gait clip. */
export const walkFrame = (phase: number, n = CLIP_FRAMES): number => Math.floor((((phase / (2 * Math.PI)) % 1) + 1) % 1 * n) % n;

const atFrac = (u: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(u * n)));
const loopFrame = (t: number, n: number) => Math.floor(t * LOOP_FPS) % Math.max(1, n);
const ATTACK: Partial<Record<WeaponKind, Clip>> = { none: 'stab', knife: 'stab', axe: 'chop', bat: 'swing', crowbar: 'swing' };
/**
 * Which clip and frame a pose shows, given the frame count a figure's atlas holds for each clip (0 = absent). `gap` names a pose
 * the atlas cannot show (an interaction, an attack, a hurt arm or leg): the figure then draws the procedural rig rather than pass
 * another clip off as it. Missing gait variants (sneak, chase) fall back to the plain walk.
 */
export function pickClip(p: PoseParams, len: (c: Clip) => number): { clip: Clip; i: number; gap: string | null } {
  const moving = p.amp > 0.15;
  const show = (clip: Clip, i: number) => ({ clip, i, gap: null });
  const need = (clip: Clip, at: (n: number) => number, why: string) => { const n = len(clip); return n ? show(clip, at(n)) : { clip: 'idle' as Clip, i: 0, gap: why }; };
  if (p.death > 0 && len('death')) return show('death', atFrac(p.death, len('death')));
  if (p.act && p.actW > 0.3) return need(p.act, (n) => (p.act === 'reload' || p.act === 'enter' ? atFrac(p.actK, n) : loopFrame(p.t, n)), `${p.act} pose`);
  if (p.swing >= 0) return need(ATTACK[p.weapon] ?? 'swing', (n) => atFrac(p.swing, n), `${p.weapon === 'none' ? 'unarmed' : p.weapon} attack`);
  if (p.lunge >= 0 && len('lunge')) return show('lunge', atFrac(p.lunge, len('lunge')));
  if (p.flinch > 0.25 && len('hit')) return show('hit', 0);
  if (p.weapon === 'pistol' && !moving) { const c = p.recoil > 0.3 ? 'fire' : 'aim'; if (len(c)) return show(c, 0); }
  if (p.kind === 'player' && p.limp) return moving ? need('sling', (n) => walkFrame(p.phase, n), 'hanging arm') : need('slingidle', () => 0, 'hanging arm');
  if (p.kind === 'player' && p.legHurt >= 0.6 && moving) return need('limp', (n) => walkFrame(p.phase, n), 'limp');
  if (moving) {
    const c: Clip = p.kind === 'zombie' && p.aim > 0.6 && len('chase') ? 'chase' : p.crouch > 0.3 && len('sneak') ? 'sneak' : 'walk';
    if (len(c)) return show(c, walkFrame(p.phase, len(c)));
  }
  return show('idle', loopFrame(p.t, len('idle')));
}

/** Standing height in metres of a sheet's idle frame (its trimmed top edge, less the 2 px of soft outline), so a stand-in rig matches the sheet it replaces. */
export function sheetHeightM(atlas: { sheet: { data: { frames: Record<string, unknown> } } }): number {
  const f = atlas.sheet.data.frames['idle_S_00'] as { spriteSourceSize: { y: number } };
  return ((104 - f.spriteSourceSize.y - 2) * BASE) / PX_UP;
}
/** Holds a rendered heading (of n) until the facing is `margin` radians past the boundary, so a facing hovering at a boundary cannot flicker. */
export function holdSector(held: number, fx: number, fy: number, n: number, margin: number): number {
  const want = sector(fx, fy, n);
  if (held < 0 || want === held) return want;
  const a = headingAngle(fx, fy) - (held * 2 * Math.PI) / n, d = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  return d > Math.PI / n + margin ? want : held;
}
export const holdOctant = (held: number, fx: number, fy: number, margin = 0.2): number => holdSector(held, fx, fy, 8, margin);

/** A loaded sheet, its frame count per clip, and whether it holds all eight directions (else five, mirrored). */
export interface Atlas { sheet: Spritesheet; len: Map<Clip, number>; eight: boolean }
const atlases = new Map<string, Atlas>();
const CLIPS = [...new Set([...Object.keys(HUMAN_CLIPS), ...Object.keys(INFECTED_CLIPS)])] as Clip[];
export async function loadCharAtlases(ids: string[]): Promise<void> {
  await Promise.all(ids.filter((id) => !atlases.has(id)).map(async (id) => {
    try {
      const tex = await Assets.load<Texture>(`${import.meta.env.BASE_URL}chars/${id}.png`);
      const data = await (await fetch(`${import.meta.env.BASE_URL}chars/${id}.json`)).json();
      const sheet = new Spritesheet(tex, data); await sheet.parse();
      const len = new Map<Clip, number>();
      for (const c of CLIPS) { let n = 0; while (sheet.textures[`${c}_S_${String(n).padStart(2, '0')}`]) n++; len.set(c, n); }
      atlases.set(id, { sheet, len, eight: !!sheet.textures['idle_W_00'] });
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
    this.mv = this.mv ? p.amp > 0.08 : p.amp > 0.22; // hysteresis: a thumb or a shove hovering at the threshold must not flicker walk/idle
    p.amp = this.mv ? Math.max(p.amp, 0.2) : Math.min(p.amp, 0.1);
    const { clip, i, gap } = pickClip(p, (c) => (c === 'swing' && p.weapon !== 'bat' ? 0 : this.atlas.len.get(c) ?? 0)); // the baked swing holds a bat: a crowbar must not borrow it
    this.gap = gap;
    if (gap) { // no clip for this pose: the procedural rig, same scale and anchor, stands in
      if (!this.fallback) { this.fallback = new Puppet({ ...this.look, height: sheetHeightM(this.atlas) / ADULT_M }, false); this.container.addChild(this.fallback.container); }
      this.sprite.visible = this.held.visible = false; this.fallback.container.visible = true; this.fallback.update(p, fx, fy); return;
    }
    if (this.fallback?.container.visible) { this.fallback.container.visible = false; this.sprite.visible = true; }
    this.oct = holdOctant(this.oct, fx, fy);
    const { name, mirror } = frameName(clip, this.oct, i, this.atlas.eight);
    this.sprite.texture = this.atlas.sheet.textures[name] ?? this.atlas.sheet.textures['idle_S_00'];
    const low = clip === 'death' || this.id === 'crawler'; this.sprite.anchor.set(low ? ANCHOR_LOW.x : ANCHOR.x, low ? ANCHOR_LOW.y : ANCHOR.y);
    // infected vary in build; survivors keep the proportions they were modelled with
    const sy = p.kind === 'zombie' ? BASE * this.look.height : BASE, sx = p.kind === 'zombie' ? BASE * Math.sqrt(this.look.girth) : BASE;
    this.sprite.scale.set(mirror ? -sx : sx, sy);
    const hand = atlases.get(`${this.id}_w`)?.sheet.textures[`${p.weapon}_${name}`]; // these sheets bake the weapon into swing/aim/fire, so only idle/walk/hit have one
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
export const CAR_HEADINGS = 16;
/** A car model's sprite for heading k of CAR_HEADINGS (rendered 22.5 degrees apart from screen east, none mirrored), or null when the atlas has not loaded (callers fall back to the drawn box). */
export function carFrame(model: number, fx: number, fy: number, k = sector(fx, fy, CAR_HEADINGS)): Texture | null {
  return atlases.get('cars')?.sheet.textures[`${CAR_MODELS[model % CAR_MODELS.length]}_${String(k).padStart(2, '0')}`] ?? null;
}
export const CAR_ANCHOR = { x: 0.5, y: 96 / 144 }, CAR_SCALE = SPRITE_SCALE; // camera scale: the 4.6 m sedan model covers its 4.6 m footprint
