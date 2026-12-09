// The grid: mains power and tap water run for a few days after the outbreak, then fail. Deterministic from the clock.
import { TUNING } from './items';
import { buildingAtTile, GameMap } from './map';
import { dayOf, xpGain } from './homestead';
import type { GameEvent, GameState } from './state';

export const POWER_FAILS_DAY = 4;
export const WATER_FAILS_DAY = 9;
export const powerOn = (s: GameState) => dayOf(s) < POWER_FAILS_DAY;
export const waterOn = (s: GameState) => dayOf(s) < WATER_FAILS_DAY;

/** Announce the failures once. */
export function tickUtilities(s: GameState, ev: GameEvent[]) {
  const u = (s.util ??= { power: true, water: true });
  if (u.power && !powerOn(s)) { u.power = false; ev.push({ t: 'msg', text: 'The power grid has failed. Street lights and windows go dark' }); }
  if (u.water && !waterOn(s)) { u.water = false; ev.push({ t: 'msg', text: 'The water mains have run dry' }); }
}
export const indoors = (s: GameState, m: GameMap) => !!buildingAtTile(m, s.player.x, s.player.y);

/** Tap water inside any building while the mains last. */
export function tapAction(s: GameState, m: GameMap): string | null {
  return indoors(s, m) && waterOn(s) && s.player.thirst < 90 ? 'DRINK' : null;
}
export function tap(s: GameState, m: GameMap, ev: GameEvent[]): boolean {
  if (!tapAction(s, m)) return false;
  const p = s.player;
  if ((p.actCd ?? 0) > 0) { ev.push({ t: 'msg', text: 'Wait a moment' }); return true; }
  p.actCd = 4; p.thirst = Math.min(100, p.thirst + 30); ev.push({ t: 'msg', text: 'You drink from the tap' }); xpGain(s, 'foraging', 0, ev);
  return true;
}
void TUNING;
