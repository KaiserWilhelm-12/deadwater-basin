// Weather and temperature: deterministic from the game clock (no state to save but the player's warmth), so a save always resumes the same sky.
import { TUNING } from './items';
import type { GameMap } from './map';
import { buildingAtTile } from './map';
import { dayOf, nearFire, seasonOf } from './homestead';
import type { GameEvent, GameState } from './state';

export type Sky = 'clear' | 'cloudy' | 'rain' | 'snow';
const h32 = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };
/** Chance of [clear, cloudy, rain] per season; winter turns precipitation to snow. */
const ODDS = [[0.35, 0.3, 0.35], [0.55, 0.3, 0.15], [0.4, 0.35, 0.25], [0.35, 0.3, 0.35]];
const BASE_C = [10, 24, 8, -6];
/** Bottles a rain barrel holds. */
export const BARREL_CAP = 8;

/** The sky in a six-hour block of the day; blocks are stable for a given day number. */
export function skyAt(s: GameState): Sky {
  const block = Math.floor((s.time % TUNING.dayLength) / (TUNING.dayLength / 4));
  const r = h32(dayOf(s) * 4 + block, 77), season = seasonOf(s), o = ODDS[season];
  return r < o[0] ? 'clear' : r < o[0] + o[1] ? 'cloudy' : season === 3 ? 'snow' : 'rain';
}
/** Air temperature in degrees C: season, time of day, sky. */
export function airTemp(s: GameState): number {
  const p = (s.time % TUNING.dayLength) / TUNING.dayLength; // 0 = morning
  const daily = 4 * Math.sin((p - 0.1) * Math.PI * 2 * 0.9) - 2; // coolest in the small hours, warmest mid-afternoon
  const sky = skyAt(s);
  return BASE_C[seasonOf(s)] + daily - (sky === 'rain' ? 3 : sky === 'snow' ? 2 : sky === 'cloudy' ? 1 : 0);
}
/** Chance of a morning fog per season (spring, summer, autumn, winter). */
const FOG_ODDS = [0.3, 0.08, 0.4, 0.25];
/** Fog 0..1: some mornings start in fog (never under rain or snow) that thins out and burns off by midday. Deterministic like the sky. */
export function fogAt(s: GameState): number {
  const ph = (s.time % TUNING.dayLength) / TUNING.dayLength, sky = skyAt(s); // 0 = morning; the first quarter is the morning block
  if (ph >= 0.25 || sky === 'rain' || sky === 'snow' || h32(dayOf(s), 91) >= FOG_ODDS[seasonOf(s)]) return 0;
  return 1 - ph / 0.25 * 0.8;
}
/** Rain/snow intensity 0..1 for the renderer. */
export const precip = (s: GameState): number => { const k = skyAt(s); return k === 'rain' || k === 'snow' ? 1 : k === 'cloudy' ? 0.15 : 0; };

export const sheltered = (s: GameState, m: GameMap): boolean => !!s.player.driving || !!buildingAtTile(m, s.player.x, s.player.y) || nearFire(s, 3.2);

/** Warmth 100 = comfortable. Cold air, rain and snow drain it outdoors; shelter, fire and a heated meal restore it. */
export function tickWeather(s: GameState, m: GameMap, dt: number, ev: GameEvent[]) {
  const p = s.player, was = p.warmth ?? 100;
  const t = airTemp(s), sky = skyAt(s), out = !sheltered(s, m);
  // wet clothes: rain soaks through in about a minute and a half outdoors, snow slower; a roof dries them, a fire fastest
  const soak = out ? (sky === 'rain' ? 1 / 90 : sky === 'snow' ? 1 / 240 : 0) : 0, wet0 = p.wet ?? 0;
  const wet = (p.wet = Math.max(0, Math.min(1, wet0 + (soak ? soak : -(nearFire(s, 3.2) ? 1 / 40 : out ? 1 / 400 : 1 / 150)) * dt)));
  const chill = 12 + 6 * wet; // soaked, even a mild day is cold
  let w = was;
  if (out && t < chill) w -= ((chill - t) * 0.012 * (1 + wet) + (sky === 'rain' || sky === 'snow' ? 0.18 : 0)) * dt;
  else w += (out ? 0.15 : 0.6) * (1 - 0.5 * wet) * dt;
  p.warmth = Math.max(0, Math.min(100, w));
  const catchRate = sky === 'rain' ? 1 / 240 : sky === 'snow' ? 1 / 480 : 0; // rain barrels: a bottle's worth every four minutes of rain, slower as snow melts in
  if (catchRate) for (const c of s.crates) if (c.kind === 'barrel' && (c.items.water ?? 0) < BARREL_CAP && (c.fill = (c.fill ?? 0) + catchRate * dt) >= 1) { c.fill -= 1; c.items.water = (c.items.water ?? 0) + 1; }
  if (p.warmth < 10) p.hp -= 0.25 * dt;
  if (was >= 40 && p.warmth < 40) ev.push({ t: 'msg', text: 'You are getting cold. Find shelter or a fire' });
  if (was >= 10 && p.warmth < 10) ev.push({ t: 'msg', text: 'Freezing: you are losing health' });
}
/** Hypothermia slows you. */
export const coldMult = (s: GameState) => { const w = s.player.warmth ?? 100; return w >= 40 ? 1 : 0.7 + 0.3 * (w / 40); };
