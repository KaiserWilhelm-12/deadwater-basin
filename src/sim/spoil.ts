// Food spoilage: fresh food goes stale, then rotten. Canned food and anything not listed keep forever.
import type { ItemId } from './items';
import { TUNING } from './items';
import { seasonOf } from './homestead';
import type { GameState } from './state';

/** Days a food stays fresh; past twice that it is rotten. */
export const SHELF: Partial<Record<ItemId, number>> = { berries: 2, tomato: 4, corn: 6, fish: 1, grilled: 2, soup: 2, stew: 3 };
const PERISH = Object.keys(SHELF) as ItemId[];
/** Winter cold slows rot (season 3). */
const RATE = [1, 1.2, 1, 0.4];

/** How many of a food the player holds in all: pack, storage crates and car trunks (moving food between them must not reset its age). */
function held(s: GameState, id: ItemId): number {
  let n = s.inv[id] ?? 0;
  for (const c of s.crates) n += c.items[id] ?? 0;
  for (const c of s.cars) n += c.trunk?.[id] ?? 0;
  return n;
}

/**
 * Age the player's food by `dt` seconds. Any increase in a food's total since the last tick is new food (every perishable comes
 * from foraging, fishing, harvest or cooking, never from old loot), so the stack's age becomes the average by count.
 * shortcut: one age per kind of food, not per item; eating takes from the average. Upgrade to batches if players notice.
 */
export function tickSpoil(s: GameState, dt: number) {
  const food = (s.food ??= {}), rate = RATE[seasonOf(s)];
  for (const id of PERISH) {
    const n = held(s, id), f = food[id];
    if (n <= 0) { if (f) delete food[id]; continue; }
    if (!f) { food[id] = { n, age: 0 }; continue; }
    if (n > f.n) f.age = (f.age * f.n) / n;
    f.n = n; f.age += dt * rate;
  }
}

export type Freshness = 'fresh' | 'stale' | 'rotten';
export function freshness(s: GameState, id: ItemId): Freshness {
  const days = SHELF[id], age = s.food?.[id]?.age ?? 0;
  if (days === undefined) return 'fresh';
  return age > 2 * days * TUNING.dayLength ? 'rotten' : age > days * TUNING.dayLength ? 'stale' : 'fresh';
}
/** What eating it does: stale food feeds less; rotten food feeds little and makes you sick. */
export const SPOILED = { stale: { food: 0.6, hp: 0 }, rotten: { food: 0.3, hp: -8 } } as const;
