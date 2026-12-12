import { TUNING } from './items';
import { hasTrait } from './skills';
import { rand } from './rng';
import type { GameEvent, GameState, Player } from './state';

export const PARTS = ['head', 'torso', 'arms', 'hands', 'legs', 'feet'] as const;
export type Part = (typeof PARTS)[number];
export const PART_NAMES: Record<Part, string> = { head: 'Head', torso: 'Torso', arms: 'Arms', hands: 'Hands', legs: 'Legs', feet: 'Feet' };
export type WoundKind = 'bruise' | 'scratch' | 'cut' | 'bite' | 'fracture';
export interface Wound { part: Part; kind: WoundKind; /** Health lost per second while undressed. */ bleed: number; dressed: boolean; age: number; splinted?: boolean }

const PART_W: [Part, number][] = [['torso', 0.26], ['arms', 0.22], ['legs', 0.2], ['hands', 0.1], ['head', 0.08], ['feet', 0.08], ['torso', 0.06]];
export const WOUND_DEF: Record<WoundKind, { name: string; bleed: number; clots: number; heals: number }> = {
  bruise: { name: 'Bruise', bleed: 0, clots: 0, heals: 240 },
  scratch: { name: 'Scratch', bleed: 0.05, clots: 45, heals: 240 },
  cut: { name: 'Laceration', bleed: 0.18, clots: 150, heals: 600 },
  bite: { name: 'Bite', bleed: 0.28, clots: 280, heals: 1400 },
  fracture: { name: 'Fracture', bleed: 0, clots: 0, heals: 2400 },
};

/** A zombie connects: pick where and how badly, maybe infect. Returns the wound. */
export function woundFromHit(s: GameState, ev: GameEvent[]): Wound {
  const p = s.player;
  let r = rand(s), part: Part = 'torso';
  for (const [pt, w] of PART_W) { if ((r -= w) <= 0) { part = pt; break; } }
  const k = rand(s);
  let kind: WoundKind = k < 0.42 ? 'scratch' : k < 0.72 ? 'cut' : k < 0.88 ? 'bite' : k < 0.93 && (part === 'legs' || part === 'arms' || part === 'feet') ? 'fracture' : 'bruise';
  if (kind === 'bite' && (part === 'head' || part === 'feet')) kind = 'cut';
  const d = WOUND_DEF[kind];
  const w: Wound = { part, kind, bleed: d.bleed * (hasTrait(p, 'clumsy') ? 1.5 : 1), dressed: false, age: 0 };
  p.wounds.push(w);
  if (kind === 'bite' && p.infection <= 0 && rand(s) < (hasTrait(p, 'thick') ? 0.1 : 0.35)) { p.infection = 0.001; ev.push({ t: 'msg', text: 'The bite feels wrong. Find antibiotics' }); }
  ev.push({ t: 'msg', text: `${WOUND_DEF[kind].name} to the ${PART_NAMES[part].toLowerCase()}` });
  return w;
}

/** Movement penalty from injuries (legs, feet, pain). */
export function moveMult(p: Player): number {
  let m = 1;
  for (const w of p.wounds) {
    if (w.kind === 'fracture' && (w.part === 'legs' || w.part === 'feet')) m = Math.min(m, w.splinted ? 0.75 : 0.4);
    else if ((w.part === 'legs' || w.part === 'feet') && w.kind !== 'bruise') m = Math.min(m, 0.9);
  }
  return m * (1 - Math.min(0.25, painOf(p) * 0.05));
}
/** Attack-speed penalty (broken arms or hands). */
/** How badly the legs are hurt, for the limp: 1 an unsplinted fracture, 0.6 splinted, 0.3 a cut or bite, 0 sound. */
export function legHurt(p: Player): number {
  let h = 0;
  for (const w of p.wounds) if (w.part === 'legs' || w.part === 'feet') h = Math.max(h, w.kind === 'fracture' ? (w.splinted ? 0.6 : 1) : w.kind === 'bruise' ? 0 : 0.3);
  return h;
}
/** An unsplinted broken arm hangs. */
export const armHangs = (p: Player) => p.wounds.some((w) => (w.part === 'arms' || w.part === 'hands') && w.kind === 'fracture' && !w.splinted);
export function attackMult(p: Player): number {
  let m = 1;
  for (const w of p.wounds) if ((w.part === 'arms' || w.part === 'hands') && w.kind === 'fracture') m = Math.max(m, w.splinted ? 1.25 : 1.7);
  return m * (1 + Math.min(0.3, painOf(p) * 0.05));
}
/** Pain: each wound adds, painkillers mute it. */
export function painOf(p: Player): number {
  if ((p.numb ?? 0) > 0) return 0;
  return p.wounds.reduce((a, w) => a + (w.kind === 'fracture' ? 2 : w.kind === 'bite' ? 1.5 : w.kind === 'cut' ? 1 : 0.4), 0);
}
export const isBleeding = (w: Wound) => !w.dressed && w.bleed > 0 && w.age < WOUND_DEF[w.kind].clots;

/** Per-tick body: bleeding, clotting, healing, infection, slow recovery when fed. */
export function tickBody(s: GameState, dt: number, ev: GameEvent[]) {
  const p = s.player;
  if ((p.numb ?? 0) > 0) p.numb = Math.max(0, (p.numb ?? 0) - dt);
  let loss = 0;
  for (const w of p.wounds) {
    w.age += dt * (w.dressed ? 1.8 : 1) * (w.kind === 'fracture' && !w.splinted ? 0.3 : 1); // dressings and splints speed healing
    if (isBleeding(w)) loss += w.bleed;
  }
  p.hp -= loss * dt;
  const before = p.wounds.length;
  p.wounds = p.wounds.filter((w) => w.age < WOUND_DEF[w.kind].heals);
  if (p.wounds.length < before) ev.push({ t: 'msg', text: 'A wound has healed' });
  if (p.infection > 0) {
    p.infection += dt / TUNING.infectionSecs;
    if (p.infection > 0.5) p.hp -= 0.05 * dt; // fever
    if (p.infection >= 1) { p.hp = 0; ev.push({ t: 'msg', text: 'The infection took you' }); }
  }
  const fed = p.hunger > 40 && p.thirst > 40;
  if (fed && loss === 0 && p.hp < TUNING.playerMaxHp && p.infection <= 0) p.hp = Math.min(TUNING.playerMaxHp, p.hp + dt * 0.03 * (1 + (p.wounds.length ? 0 : 1)));
}

/** Would this treatment do anything? (A bandage always helps a little: it restores some health even with no open wound.) */
export function canTreat(p: Player, item: 'bandage' | 'splint' | 'antibiotics' | 'painkillers'): boolean {
  if (item === 'splint') return p.wounds.some((x) => x.kind === 'fracture' && !x.splinted);
  if (item === 'antibiotics') return p.infection > 0;
  return true;
}
/** Treat the worst wound with a bandage, splint, antibiotics or painkillers. Returns a message, or null if it does nothing. */
export function treat(s: GameState, item: 'bandage' | 'splint' | 'antibiotics' | 'painkillers', aid = 0): string | null {
  const p = s.player;
  if (item === 'painkillers') { p.numb = 180; return 'Pain fades for a while'; }
  if (item === 'antibiotics') { if (p.infection <= 0) return null; p.infection = p.infection < 0.7 ? 0 : p.infection * 0.4; return p.infection === 0 ? 'The infection clears' : 'The infection recedes, for now'; }
  if (item === 'splint') { const w = p.wounds.find((x) => x.kind === 'fracture' && !x.splinted); if (!w) return null; w.splinted = true; return `Splinted the ${w.part}`; }
  const w = p.wounds.filter((x) => !x.dressed && x.kind !== 'fracture' && x.kind !== 'bruise').sort((a, b) => b.bleed - a.bleed)[0];
  if (!w) return null;
  w.dressed = true; w.age += aid * 8;
  return `Dressed the ${w.part}`;
}
