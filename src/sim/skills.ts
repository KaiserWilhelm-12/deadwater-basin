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

import OCC from '../data/occupations.json';
import TRAIT_DATA from '../data/traits.json';
export interface Profession { id: string; name: string; blurb: string; skills: Partial<Record<Skill, number>>; items: Partial<Record<ItemId, number>> }
/** Occupations give a head start, never a lock-out: every recipe and action stays open to everyone. Data lives in src/data/occupations.json. */
export const PROFESSIONS = OCC as Profession[];

export interface Trait { id: string; name: string; blurb: string; cost: number; conflicts: string[] }
/** Positive traits cost points, negative ones give points back. Data lives in src/data/traits.json. */
export const TRAITS = TRAIT_DATA.traits as Trait[];
export const BASE_POINTS: number = TRAIT_DATA.basePoints;
const traitOf = (id: string) => TRAITS.find((t) => t.id === id);
/** remaining = base - sum(positive costs) + sum(negative refunds). */
export const remainingPoints = (ids: string[]) => BASE_POINTS - ids.reduce((a, id) => a + (traitOf(id)?.cost ?? 0), 0);
export const traitConflict = (ids: string[], id: string) => ids.some((o) => o !== id && (traitOf(o)?.conflicts.includes(id) || traitOf(id)?.conflicts.includes(o)));
/** Unknown ids, conflicting pairs and an overspent pool are all rejected (the creator also blocks them). */
export function validTraits(ids: string[]): boolean {
  if (new Set(ids).size !== ids.length || ids.some((i) => !traitOf(i))) return false;
  return !ids.some((i) => traitConflict(ids, i)) && remainingPoints(ids) >= 0;
}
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
  /** Time multiplier for skilled work (treatment, crafting, repairs): a level-10 hand takes half as long. */
  workTime: (lvl: number) => Math.max(0.5, 1 - 0.05 * lvl),
  /** Cooking: chance to burn a dish (none from level 3) and to get a second portion. */
  burnChance: (lvl: number) => Math.max(0, 0.15 - 0.05 * lvl),
  extraPortion: (lvl: number) => Math.min(0.3, 0.03 * lvl),
};
