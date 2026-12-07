import { ITEM_NAMES, ItemId, Recipe, RECIPES } from './items';
import { GameEvent, GameState } from './state';
import { nearFire, xpGain } from './homestead';

/** What a recipe still lacks (materials, tools, skill level, a fire), or null when it can be made. `ctx` is optional so a plain inventory check still works. */
export interface CraftCtx { skills?: Partial<Record<string, number>>; nearFire?: boolean }
export function craftBlock(inv: Partial<Record<ItemId, number>>, r: Recipe, ctx?: CraftCtx): string | null {
  if (!(Object.entries(r.needs) as [ItemId, number][]).every(([id, n]) => (inv[id] ?? 0) >= n)) return 'materials';
  if (r.tools?.some((t) => (inv[t] ?? 0) <= 0)) return `needs ${r.tools.map((t) => ITEM_NAMES[t]).join(', ')}`;
  if (ctx) {
    if (r.station === 'fire' && !ctx.nearFire) return 'needs a lit fire';
  }
  return null;
}
export const canCraft = (inv: Partial<Record<ItemId, number>>, r: Recipe, ctx?: CraftCtx): boolean => craftBlock(inv, r, ctx) === null;

/** Consume the recipe's materials and add its products. Returns a message event, or nothing if it cannot be made. */
export function craft(s: GameState, recipeId: string): GameEvent[] {
  const r = RECIPES.find((x) => x.id === recipeId);
  const lvls = Object.fromEntries(Object.entries(s.player.skills).map(([k, v]) => [k, v.lvl]));
  const why = r ? craftBlock(s.inv, r, { skills: lvls, nearFire: nearFire(s) }) : 'x';
  if (!r || s.dead || why) return why && why !== 'materials' && why !== 'x' ? [{ t: 'msg', text: `Cannot make that: ${why}` }] : [];
  for (const [id, n] of Object.entries(r.needs) as [ItemId, number][]) s.inv[id] = (s.inv[id] ?? 0) - n;
  for (const [id, n] of Object.entries(r.makes) as [ItemId, number][]) s.inv[id] = (s.inv[id] ?? 0) + n;
  const ev: GameEvent[] = [];
  if (r.skill && r.xp) xpGain(s, r.skill[0], r.xp, ev);
  return [...ev, { t: 'msg', text: `Made ${(Object.entries(r.makes) as [ItemId, number][]).map(([id, n]) => `${n} ${ITEM_NAMES[id]}`).join(', ')}` }];
}
