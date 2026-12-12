import { Container, Graphics, Sprite } from 'pixi.js';
import { Appearance, LayerRef, Sex, buildOf, layerStack } from '../sim/appearance';
import { hash2 } from '../palette';
import { Look, isCrawler } from './look';
import type { PoseParams } from './pose';
import { Puppet } from './puppet';
import { layerScale, SHADOW } from './scale';
import { lookOf } from '../sim/appearance';
import { Atlas, Figure, frameName, getAtlas, holdOctant, layeredGap, loadCharAtlases, pickClip } from './sprites';

const ANCHOR = { x: 56 / 112, y: 104 / 128 }, ANCHOR_LOW = { x: 56 / 112, y: 74 / 128 };
export const weaponLayerId = (a: Appearance) => `L_${a.sex}_weapon`;
export const layerIds = (a: Appearance) => [...layerStack(a).map((l) => l.id), weaponLayerId(a)];
export const loadLayers = (a: Appearance) => loadCharAtlases(layerIds(a));
/** True when every atlas of this look has loaded (a missing one sends the game back to the procedural puppet). */
export const layersReady = (a: Appearance) => layerIds(a).every((id) => !!getAtlas(id));

/** A survivor built from tinted Blender layers (body, clothes, hair ...) that all share frame names, so one pose picks one frame from each. */
export class LayeredFigure implements Figure {
  readonly container = new Container();
  private parts: { sprite: Sprite; atlas: Atlas }[] = [];
  private held: Sprite; private weapon: Atlas | undefined;
  private oct = -1; private mv = false; private sx: number; private sy: number;
  private fallback: Puppet | null = null;
  /** What the Blender clips lack for the current pose (drawn by the procedural rig instead), or null. */
  gap: string | null = null;
  constructor(refs: LayerRef[], b: { girth: number; height: number }, weaponId: string | null, sex: Sex, private look: Look) {
    const shadow = new Graphics().ellipse(0, 0, SHADOW.rx * b.girth, SHADOW.ry).fill({ color: 0x000000, alpha: 0.35 }); this.container.addChild(shadow);
    for (const l of refs) {
      const atlas = getAtlas(l.id)!, sprite = new Sprite(atlas.sheet.textures['idle_S_00']); sprite.anchor.set(ANCHOR.x, ANCHOR.y); sprite.tint = l.tint; this.container.addChild(sprite); this.parts.push({ sprite, atlas });
    }
    this.weapon = weaponId ? getAtlas(weaponId) : undefined; this.held = new Sprite(); this.held.visible = false; this.container.addChild(this.held);
    const k = layerScale(sex); this.sx = k * b.girth; this.sy = k * b.height; // the shared world scale: this sex's standing height times the build
  }
  update(p: PoseParams, fx: number, fy: number) {
    const lead = this.parts[0].atlas;
    this.gap = layeredGap(p, (c) => (lead.len.get(c) ?? 0) > 0);
    if (this.gap) return this.showFallback(p, fx, fy);
    if (this.fallback?.container.visible) { this.fallback.container.visible = false; for (const { sprite } of this.parts) sprite.visible = true; }
    this.mv = this.mv ? p.amp > 0.08 : p.amp > 0.22; p.amp = this.mv ? Math.max(p.amp, 0.2) : Math.min(p.amp, 0.1);
    const { clip, i } = pickClip(p, (c) => lead.len.get(c) ?? 0);
    this.oct = holdOctant(this.oct, fx, fy);
    const { name, mirror } = frameName(clip, this.oct, i), anc = clip === 'death' ? ANCHOR_LOW : ANCHOR, sx = mirror ? -this.sx : this.sx;
    for (const { sprite, atlas } of this.parts) { sprite.texture = atlas.sheet.textures[name] ?? atlas.sheet.textures['idle_S_00']; sprite.anchor.set(anc.x, anc.y); sprite.scale.set(sx, this.sy); }
    const w = p.weapon, ws = this.weapon?.sheet.textures, tex = !ws ? undefined : (clip === 'swing' && w === 'bat') || ((clip === 'aim' || clip === 'fire') && w === 'pistol') ? ws[name]
      : (w === 'bat' || w === 'pistol') && (clip === 'idle' || clip === 'walk' || clip === 'hit') ? ws[`${w}_${name}`] : undefined; // the weapon layer holds a bat and a pistol only
    this.held.visible = !!tex;
    if (tex) { this.held.texture = tex; this.held.anchor.set(anc.x, anc.y); this.held.scale.set(sx, this.sy); }
  }
  /** The procedural rig, same scale and anchor, stands in while the pose has no Blender clip. */
  private showFallback(p: PoseParams, fx: number, fy: number) {
    if (!this.fallback) { this.fallback = new Puppet(this.look, false); this.container.addChild(this.fallback.container); }
    for (const { sprite } of this.parts) sprite.visible = false;
    this.held.visible = false; this.fallback.container.visible = true;
    this.fallback.update(p, fx, fy);
  }
  destroy() { this.container.destroy({ children: true }); }
}
export const makeLayered = (a: Appearance) => new LayeredFigure(layerStack(a), buildOf(a), weaponLayerId(a), a.sex, lookOf(a));
export function makeSurvivorFigure(a: Appearance): Figure { return layersReady(a) ? makeLayered(a) : new Puppet(lookOf(a)); }

/** Infected built from the same Blender layers: a baked grey-green body (never tinted), torn clothes and matted hair, all rendered in a hunched pose. */
export const infectedSex = (id: number): Sex => (hash2(id, 13) < 0.5 ? 'm' : 'f');
/** Pulls a colour toward grey and darkens it, so tinted rags read as old and filthy. */
export function mute(c: number): number {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, m = (r + g + b) / 3, f = (v: number) => Math.round((v * 0.5 + m * 0.5) * 0.78);
  return (f(r) << 16) | (f(g) << 8) | f(b);
}
export function infectedStack(look: Look, sex: Sex): LayerRef[] {
  const L = (k: string, tint: number): LayerRef => ({ id: `L_${sex}_${k}`, tint });
  return [L('body_infected', 0xffffff), L('pants_torn', mute(look.pants)), L('top_torn', mute(look.shirt)), L('hair_matted', mute(look.hair ?? 0x3a322a))];
}
export const INFECTED_LAYER_IDS = (['m', 'f'] as const).flatMap((s) => ['body_infected', 'pants_torn', 'top_torn', 'hair_matted'].map((k) => `L_${s}_${k}`));
/** A layered infected, or null: crawlers use their own sheet; if the layer atlases failed to load, makeFigure falls back to the procedural puppet. */
export function makeInfectedFigure(look: Look, id: number): Figure | null {
  if (isCrawler(id)) return null;
  const refs = infectedStack(look, infectedSex(id));
  return refs.every((r) => !!getAtlas(r.id)) ? new LayeredFigure(refs, { girth: Math.sqrt(look.girth), height: look.height }, null, infectedSex(id), { ...look, sex: infectedSex(id) }) : null;
}
