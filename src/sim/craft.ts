import { ITEM_NAMES, ItemId, Recipe, RECIPES } from './items';
import { GameEvent, GameState } from './state';

export const canCraft = (inv: Partial<Record<ItemId, number>>, r: Recipe): boolean =>
  (Object.entries(r.needs) as [ItemId, number][]).every(([id, n]) => (inv[id] ?? 0) >= n);

/** Consume the recipe's materials and add its products. Returns a message event, or nothing if it cannot be made. */
export function craft(s: GameState, recipeId: string): GameEvent[] {
  const r = RECIPES.find((x) => x.id === recipeId);
  if (!r || s.dead || !canCraft(s.inv, r)) return [];
  for (const [id, n] of Object.entries(r.needs) as [ItemId, number][]) s.inv[id] = (s.inv[id] ?? 0) - n;
  for (const [id, n] of Object.entries(r.makes) as [ItemId, number][]) s.inv[id] = (s.inv[id] ?? 0) + n;
  return [{ t: 'msg', text: `Made ${(Object.entries(r.makes) as [ItemId, number][]).map(([id, n]) => `${n} ${ITEM_NAMES[id]}`).join(', ')}` }];
}
