import { ITEM_NAMES, ItemId, Recipe, RECIPES, WEAPONS } from './items';
import { GameEvent, GameState } from './state';
import { nearFire, xpGain } from './homestead';
import { FX, SKILL_NAMES } from './skills';
import { rand } from './rng';
import type { Plan } from './action';

/** What a recipe still lacks (materials, tools, skill level, a fire, a weapon to mend), or null when it can be made. `ctx` is optional so a plain inventory check still works. */
export interface CraftCtx { skills?: Partial<Record<string, number>>; nearFire?: boolean; weapon?: string; cond?: number }
export function craftBlock(inv: Partial<Record<ItemId, number>>, r: Recipe, ctx?: CraftCtx): string | null {
  if (!(Object.entries(r.needs) as [ItemId, number][]).every(([id, n]) => (inv[id] ?? 0) >= n)) return 'materials';
  if (r.tools?.some((t) => (inv[t] ?? 0) <= 0)) return `needs ${r.tools.map((t) => ITEM_NAMES[t]).join(', ')}`;
  if (ctx) {
    if (r.skill && ctx.skills && (ctx.skills[r.skill[0]] ?? 0) < r.skill[1]) return `needs ${SKILL_NAMES[r.skill[0]]} ${r.skill[1]}`;
    if (r.station === 'fire' && !ctx.nearFire) return 'needs a lit fire';
    if (r.mend && (!ctx.weapon || WEAPONS[ctx.weapon as keyof typeof WEAPONS]?.hits === Infinity)) return 'needs a melee weapon in hand';
    if (r.mend && (ctx.cond ?? 1) >= 0.99) return 'the weapon is in good shape';
  }
  return null;
}
export const canCraft = (inv: Partial<Record<ItemId, number>>, r: Recipe, ctx?: CraftCtx): boolean => craftBlock(inv, r, ctx) === null;
/** Everything craftBlock needs to know about the player right now. */
export const craftCtx = (s: GameState): CraftCtx => ({
  skills: Object.fromEntries(Object.entries(s.player.skills).map(([k, v]) => [k, v.lvl])), nearFire: nearFire(s), weapon: s.weapon, cond: s.cond[s.weapon] ?? 1,
});

/** A recipe as a timed job: blocked (with the reason), or its duration and the effect that consumes materials and adds products, once. */
export function planCraft(s: GameState, recipeId: string): Plan {
  const r = RECIPES.find((x) => x.id === recipeId);
  if (!r || s.dead) return { err: '' };
  const why = craftBlock(s.inv, r, craftCtx(s));
  if (why) return { err: why === 'materials' ? '' : `Cannot make that: ${why}` };
  const lvl = r.skill ? s.player.skills[r.skill[0]].lvl : 0, cook = r.station === 'fire';
  return {
    kind: cook ? 'cook' : 'craft', label: `${cook ? 'Cooking' : r.mend ? 'Mending' : 'Making'} ${r.mend ? 'your weapon' : r.name.toLowerCase()}`, secs: (r.secs ?? 3) * FX.workTime(lvl),
    apply: () => {
      for (const [id, n] of Object.entries(r.needs) as [ItemId, number][]) s.inv[id] = (s.inv[id] ?? 0) - n;
      const ev: GameEvent[] = [];
      if (r.skill && r.xp) xpGain(s, r.skill[0], r.xp, ev);
      if (r.mend) {
        const w = s.weapon as ItemId; s.cond[w] = Math.min(1, (s.cond[w] ?? 1) + r.mend * FX.repairMul(s.player.skills.mechanics.lvl));
        ev.push({ t: 'msg', text: `Mended your ${ITEM_NAMES[w].toLowerCase()} (${Math.round((s.cond[w] ?? 1) * 100)}%)` });
        return ev;
      }
      const makes = { ...r.makes };
      if (cook && rand(s) < FX.burnChance(lvl)) { for (const k of Object.keys(makes)) delete makes[k as ItemId]; makes.burnt = 1; } // an unskilled cook sometimes burns it
      else if (cook && rand(s) < FX.extraPortion(lvl)) for (const k of Object.keys(makes) as ItemId[]) makes[k] = (makes[k] ?? 0) + 1;
      for (const [id, n] of Object.entries(makes) as [ItemId, number][]) s.inv[id] = (s.inv[id] ?? 0) + n;
      ev.push({ t: 'msg', text: makes.burnt ? 'You burned it' : `Made ${(Object.entries(makes) as [ItemId, number][]).map(([id, n]) => `${n} ${ITEM_NAMES[id]}`).join(', ')}` });
      return ev;
    },
  };
}

/** Make it now (the instant API kept for scripts and tests). Returns the message events, or nothing if it cannot be made. */
export function craft(s: GameState, recipeId: string): GameEvent[] {
  const plan = planCraft(s, recipeId);
  return 'err' in plan ? (plan.err ? [{ t: 'msg', text: plan.err }] : []) : plan.apply();
}
