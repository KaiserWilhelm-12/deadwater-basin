import CAT from '../data/creator.json';
import type { Look } from '../anim/look';

export type Sex = 'm' | 'f';
/** Everything the creator edits. Colours are sRGB hex multiplied onto white-based Blender layers in game; styles are layer ids in public/chars (L_<sex>_<kind>_<style>). */
export interface Appearance {
  sex: Sex; first: string; last: string; skin: number; build: number;
  hair: string; hairCol: number; beard: string;
  top: string; topCol: number; outer: string; outerCol: number; pants: string; pantsCol: number; shoes: string; shoesCol: number;
  hat: string; hatCol: number; glasses: string; pack: boolean; packCol: number;
}
export const CATALOG = CAT;
export const DEFAULT_APPEARANCE: Appearance = {
  sex: 'm', first: 'Marlow', last: 'Hale', skin: CAT.skins[2], build: 1, hair: 'short', hairCol: CAT.hairColors[2], beard: 'none',
  top: 'tee', topCol: CAT.clothColors[10], outer: 'none', outerCol: CAT.clothColors[3], pants: 'cargo', pantsCol: CAT.clothColors[13], shoes: 'sneaker', shoesCol: CAT.clothColors[3],
  hat: 'none', hatCol: CAT.clothColors[3], glasses: 'none', pack: false, packCol: CAT.clothColors[7],
};
const pick = <T,>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];
/** A random but plausible survivor. */
export function randomAppearance(r: () => number = Math.random, sex?: Sex): Appearance {
  const s: Sex = sex ?? (r() < 0.5 ? 'm' : 'f'), hairCol = pick(r, CAT.hairColors), cc = () => pick(r, CAT.clothColors);
  return {
    sex: s, first: pick(r, CAT.firstNames[s]), last: pick(r, CAT.lastNames), skin: pick(r, CAT.skins), build: Math.floor(r() * CAT.builds.length), hair: pick(r, CAT.hair[s].filter((h) => h !== 'mohawk' || r() < 0.3)), hairCol,
    beard: s === 'm' && r() < 0.35 ? pick(r, CAT.beard.filter((b) => b !== 'none')) : 'none',
    top: pick(r, CAT.top), topCol: cc(), outer: r() < 0.15 ? pick(r, CAT.outer.filter((o) => o !== 'none')) : 'none', outerCol: cc(),
    pants: pick(r, s === 'f' ? CAT.pants : CAT.pants.filter((p) => p !== 'skirt')), pantsCol: cc(), shoes: pick(r, CAT.shoes), shoesCol: cc(),
    hat: r() < 0.25 ? pick(r, CAT.hat.filter((h) => h !== 'none')) : 'none', hatCol: cc(), glasses: r() < 0.2 ? pick(r, CAT.glasses.filter((g) => g !== 'none')) : 'none', pack: r() < 0.3, packCol: cc(),
  };
}
const has = (list: readonly string[], v: unknown, d: string) => (typeof v === 'string' && list.includes(v) ? v : d);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(0xffffff, Math.floor(v))) : d);
/** Repairs anything read from a save or a pasted preset so a bad value never reaches the renderer. */
export function sanitizeAppearance(a: Partial<Appearance> | null | undefined): Appearance {
  const D = DEFAULT_APPEARANCE, x = (a ?? {}) as Record<string, unknown>, sex: Sex = x.sex === 'f' ? 'f' : 'm';
  const name = (v: unknown, d: string) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 14) : d);
  return {
    sex, first: name(x.first, D.first), last: name(x.last, D.last), skin: num(x.skin, D.skin), build: typeof x.build === 'number' && x.build >= 0 && x.build < CAT.builds.length ? Math.floor(x.build) : 1,
    hair: has(CAT.hair[sex], x.hair, 'short'), hairCol: num(x.hairCol, D.hairCol), beard: sex === 'm' ? has(CAT.beard, x.beard, 'none') : 'none',
    top: has(CAT.top, x.top, D.top), topCol: num(x.topCol, D.topCol), outer: has(CAT.outer, x.outer, 'none'), outerCol: num(x.outerCol, D.outerCol),
    pants: has(CAT.pants, x.pants, D.pants), pantsCol: num(x.pantsCol, D.pantsCol), shoes: has(CAT.shoes, x.shoes, D.shoes), shoesCol: num(x.shoesCol, D.shoesCol),
    hat: has(CAT.hat, x.hat, 'none'), hatCol: num(x.hatCol, D.hatCol), glasses: has(CAT.glasses, x.glasses, 'none'), pack: x.pack === true, packCol: num(x.packCol, D.packCol),
  };
}
export interface LayerRef { id: string; tint: number }
/** Atlas ids and tints in draw order (back to front). The weapon layer is added by the figure. */
export function layerStack(a: Appearance): LayerRef[] {
  const L = (k: string, tint: number): LayerRef => ({ id: `L_${a.sex}_${k}`, tint }), o: LayerRef[] = [L('body', a.skin), L(`pants_${a.pants}`, a.pantsCol), L(`shoes_${a.shoes}`, a.shoesCol), L(`top_${a.top}`, a.topCol)];
  if (a.outer !== 'none') o.push(L(`suit_${a.outer}`, a.outerCol));
  if (a.beard !== 'none') o.push(L(`beard_${a.beard}`, a.hairCol));
  if (a.hair !== 'none') o.push(L(`hair_${a.hair}`, a.hairCol));
  if (a.hat !== 'none') o.push(L(`hat_${a.hat}`, a.hatCol));
  if (a.glasses !== 'none') o.push(L(a.glasses, 0x303030));
  if (a.pack) o.push(L('backpack', a.packCol));
  return o;
}
export const buildOf = (a: Appearance) => CAT.builds[a.build] ?? CAT.builds[1];
export const fullName = (a: Appearance) => `${a.first} ${a.last}`;
/** Fallback figure (procedural puppet) when the layered atlases are missing. */
export function lookOf(a: Appearance): Look {
  const b = buildOf(a);
  return { name: a.first, height: b.height, girth: b.girth, skin: a.skin, hair: a.hair === 'none' || a.hair === 'balding' ? null : a.hairCol, shirt: a.topCol, shirt2: a.topCol, pants: a.pantsCol, shoes: a.shoesCol,
    sex: a.sex, outfit: 'plain', headgear: a.hat === 'none' ? 'none' : a.hat === 'helmet' || a.hat === 'moto' ? 'hardhat' : 'cap', hatColor: a.hatCol, beard: a.beard !== 'none', mask: false, decay: 0 };
}
/** Presets are plain JSON: appearance plus occupation and traits. */
export interface Preset { v: 1; appearance: Appearance; occupation: string; traits: string[] }
export const serializePreset = (p: Omit<Preset, 'v'>): string => JSON.stringify({ v: 1, ...p });
export function parsePreset(text: string): Preset | null {
  try { const j = JSON.parse(text) as Partial<Preset>; if (!j || j.v !== 1 || typeof j.occupation !== 'string' || !Array.isArray(j.traits)) return null;
    return { v: 1, appearance: sanitizeAppearance(j.appearance), occupation: j.occupation, traits: j.traits.filter((t): t is string => typeof t === 'string') }; } catch { return null; }
}
