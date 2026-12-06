import type { ItemId } from './items';

export const SKILLS = ['fitness', 'strength', 'melee', 'shooting', 'stealth', 'carpentry', 'cooking', 'farming', 'foraging', 'firstaid', 'mechanics', 'fishing'] as const;
export type Skill = (typeof SKILLS)[number];
export const SKILL_NAMES: Record<Skill, string> = {
  fitness: 'Fitness', strength: 'Strength', melee: 'Melee', shooting: 'Shooting', stealth: 'Stealth', carpentry: 'Carpentry', cooking: 'Cooking', farming: 'Farming',
  foraging: 'Foraging', firstaid: 'First aid', mechanics: 'Mechanics', fishing: 'Fishing',
};
export interface SkillState { lvl: number; xp: number }
export type Skills = Record<Skill, SkillState>;
export const MAX_LEVEL = 10;

export const newSkills = (start: Partial<Record<Skill, number>> = {}): Skills =>
  Object.fromEntries(SKILLS.map((k) => [k, { lvl: start[k] ?? 0, xp: 0 }])) as Skills;

/** XP needed to go from level n to n+1. */
export const xpFor = (lvl: number) => 40 + lvl * 35;

/** Add experience; returns the new level if it went up. */
export function gainXp(sk: Skills, skill: Skill, amount: number, mult = 1): number | null {
  const k = sk[skill];
  if (k.lvl >= MAX_LEVEL) return null;
  k.xp += amount * mult;
  let up: number | null = null;
  while (k.lvl < MAX_LEVEL && k.xp >= xpFor(k.lvl)) { k.xp -= xpFor(k.lvl); k.lvl++; up = k.lvl; }
  return up;
}

export interface Profession { id: string; name: string; blurb: string; skills: Partial<Record<Skill, number>>; items: Partial<Record<ItemId, number>> }
/** Professions give a head start, never a lock-out: every recipe and action stays open to everyone. */
export const PROFESSIONS: Profession[] = [
  { id: 'drifter', name: 'Drifter', blurb: 'Light on your feet. Fit and quiet.', skills: { fitness: 2, stealth: 2 }, items: { water: 1, canned: 1, knife: 1 } },
  { id: 'paramedic', name: 'Paramedic', blurb: 'Knows wounds. Starts with dressings.', skills: { firstaid: 3, fitness: 1 }, items: { bandage: 3, splint: 1, painkillers: 1 } },
  { id: 'mechanic', name: 'Mechanic', blurb: 'Keeps engines alive.', skills: { mechanics: 3, strength: 1 }, items: { repair: 1, fuel: 1, crowbar: 1 } },
  { id: 'carpenter', name: 'Carpenter', blurb: 'Builds fast and sturdy.', skills: { carpentry: 3, strength: 1 }, items: { hammer: 1, nails: 20, planks: 3 } },
  { id: 'farmhand', name: 'Farmhand', blurb: 'Grows and gathers food.', skills: { farming: 3, foraging: 2, cooking: 1 }, items: { trowel: 1, seed_tomato: 3, seed_corn: 3, pot: 1 } },
  { id: 'officer', name: 'Officer', blurb: 'Trained with a sidearm.', skills: { shooting: 3, melee: 1 }, items: { pistol: 1, ammo: 12, bandage: 1 } },
];

export interface Trait { id: string; name: string; blurb: string; cost: number }
/** Positive traits cost points, negative ones give points back; a character must not end below zero. */
export const TRAITS: Trait[] = [
  { id: 'fit', name: 'Fit', blurb: 'Sprints longer, recovers faster.', cost: 4 },
  { id: 'strong', name: 'Strong', blurb: 'Carries more and hits harder.', cost: 4 },
  { id: 'quiet', name: 'Light-footed', blurb: 'Makes less noise.', cost: 3 },
  { id: 'thick', name: 'Thick skin', blurb: 'Bites rarely get infected.', cost: 5 },
  { id: 'green', name: 'Green thumb', blurb: 'Crops grow better, foraging finds more.', cost: 3 },
  { id: 'clumsy', name: 'Clumsy', blurb: 'Louder, and wounds bleed longer.', cost: -4 },
  { id: 'lungs', name: 'Weak lungs', blurb: 'Sprints for a short time only.', cost: -4 },
  { id: 'hungry', name: 'Big appetite', blurb: 'Gets hungry and thirsty faster.', cost: -3 },
  { id: 'frail', name: 'Frail', blurb: 'Carries less, takes more damage.', cost: -4 },
];
export const traitPoints = (ids: string[]) => -ids.reduce((a, id) => a + (TRAITS.find((t) => t.id === id)?.cost ?? 0), 0) + 4; // 4 free points to start
export const hasTrait = (p: { traits?: string[] }, id: string) => !!p.traits?.includes(id);

/** What a level of each skill is worth: all effects live here so they can be read and tuned in one place. */
export const FX = {
  meleeDmg: (lvl: number) => 1 + 0.07 * lvl,
  hitChance: (lvl: number) => Math.min(1, 0.62 + 0.04 * lvl), // pistol accuracy
  noiseMul: (stealth: number) => Math.max(0.4, 1 - 0.05 * stealth),
  carryKg: (strength: number) => 14 + strength * 1.5,
  staminaMul: (fitness: number) => 1 + 0.08 * fitness,
  barricadeHp: (carp: number) => 1 + 0.12 * carp,
  healMul: (aid: number) => 1 + 0.1 * aid,
  forageMul: (lvl: number) => 1 + 0.15 * lvl,
  yieldMul: (lvl: number) => 1 + 0.12 * lvl,
  repairMul: (lvl: number) => 1 + 0.12 * lvl,
};
