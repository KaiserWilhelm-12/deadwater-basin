// What happened in each building before the player arrived, decided by the building alone (every chunk and every visit agrees):
// its fate shapes the windows, the clutter on its floors, what was left to find, and the note someone may have left behind.
import type { Building, GameMap, Prop } from './map';
import { buildingAtTile, Tile, tileAt } from './map';
import { losClear } from './path';

/** kept: shut up tidy and left. fled: left in a hurry. ransacked: picked over by others. holdout: someone boarded up and stayed. overrun: it got in. */
export type Fate = 'kept' | 'fled' | 'ransacked' | 'holdout' | 'overrun';
const FATES: Fate[] = ['kept', 'fled', 'ransacked', 'holdout', 'overrun'];
/** Odds of each fate (same order as FATES) by kind of place. */
const ODDS: Record<string, number[]> = {
  home: [0.3, 0.32, 0.18, 0.12, 0.08],
  shop: [0.15, 0.2, 0.5, 0.05, 0.1],
  civic: [0.1, 0.3, 0.2, 0.15, 0.25],
  work: [0.4, 0.3, 0.25, 0.03, 0.02],
};
const HOME = new Set(['house', 'cabin', 'farm', 'apartments', 'hotel']);
const SHOP = new Set(['shop', 'grocery', 'convenience', 'drugstore', 'pharmacy', 'diner', 'hardware', 'gas', 'mall']);
const CIVIC = new Set(['hospital', 'police', 'school', 'fire', 'stadium', 'terminal']);

/** Stable 0..1 from a building id and a salt. */
export function bh(id: number, k: number): number {
  let h = Math.imul(id + 0x632be5ab, 0x9e3779b1) ^ Math.imul(k + 0x7f4a7c15, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}
const idOf = (b: Building) => b.id ?? b.x * 31 + b.y;

export function fateOf(b: Building): Fate {
  const k = b.kind ?? 'house';
  if (k === 'parking' || k === 'construction') return 'kept';
  const odds = ODDS[HOME.has(k) ? 'home' : SHOP.has(k) ? 'shop' : CIVIC.has(k) ? 'civic' : 'work'];
  let r = bh(idOf(b), 1);
  for (let i = 0; i < FATES.length; i++) if ((r -= odds[i]) < 0) return FATES[i];
  return 'kept';
}

/** Windows that were broken (ransacked, overrun) or boarded over from inside (a holdout): the share of window slots affected. */
export function windowFate(b: Building, x: number, y: number): 'intact' | 'smashed' | 'boarded' {
  const f = fateOf(b), r = bh(idOf(b) * 4099 + x, y);
  if (f === 'holdout') return 'boarded';
  if ((f === 'ransacked' && r < 0.35) || (f === 'overrun' && r < 0.5)) return 'smashed';
  return 'intact';
}

/** A loose decal a fate leaves on the floor: walkable, so it never changes a path. */
export interface Clutter { kind: 'litter' | 'blood' | 'corpse' | 'debris' | 'note'; x: number; y: number; v: number; r: number }
const MIX: Record<Fate, [Clutter['kind'], number, number][]> = { // kind, min, max
  kept: [['litter', 0, 1]],
  fled: [['litter', 3, 6], ['debris', 1, 2]],
  ransacked: [['debris', 4, 8], ['litter', 3, 5]],
  holdout: [['litter', 2, 3], ['debris', 0, 1]],
  overrun: [['blood', 2, 4], ['debris', 1, 3], ['corpse', 0, 1]],
};
/** Chance a building of this fate holds a note. */
const NOTE_ODDS: Record<Fate, number> = { kept: 0.2, fled: 0.6, ransacked: 0.15, holdout: 0.85, overrun: 0.5 };

/**
 * The floor clutter a building's fate leaves: on interior tiles not taken by furniture (`solid`) and away from the door. Debris is
 * paper in a home that was left (v 2), rubble or glass where it was forced (v 0, 1). At most one note.
 */
export function storyClutter(b: Building, solid: (x: number, y: number) => boolean): Clutter[] {
  const out: Clutter[] = [];
  if (b.w < 6 || b.h < 5) return out;
  const id = idOf(b), f = fateOf(b), door = b.door ?? { x: b.x + 2, y: b.y + b.h - 1 };
  const taken = new Set<number>();
  const spot = (k: number): { x: number; y: number } | null => {
    for (let t = 0; t < 8; t++) {
      const x = b.x + 1 + Math.floor(bh(id, k * 16 + t) * (b.w - 2)), y = b.y + 1 + Math.floor(bh(id, k * 16 + t + 8) * (b.h - 2));
      if (solid(x, y) || taken.has(y * 8192 + x) || Math.abs(x - door.x) + Math.abs(y - door.y) < 3) continue;
      taken.add(y * 8192 + x); return { x, y };
    }
    return null;
  };
  let k = 10;
  for (const [kind, lo, hi] of MIX[f]) for (let n = lo + Math.floor(bh(id, k++) * (hi - lo + 1)); n > 0; n--) {
    const p = spot(k++); if (!p) continue;
    const v = kind === 'debris' ? (f === 'fled' || f === 'holdout' ? 2 : bh(id, k) < 0.5 ? 1 : 0) : Math.floor(bh(id, k + 500) * 4);
    out.push({ kind, x: p.x + 0.5, y: p.y + 0.5, v, r: Math.floor(bh(id, k + 900) * 4) });
  }
  if (bh(id, 3) < NOTE_ODDS[f]) { const p = spot(99); if (p) out.push({ kind: 'note', x: p.x + 0.5, y: p.y + 0.5, v: 0, r: 0 }); }
  return out;
}

// ---- notes ----------------------------------------------------------------------------------------------------------------

const FIRST = ['Dana', 'Marcus', 'Elena', 'Joe', 'Priya', 'Sam', 'Ruth', 'Tomas', 'Grace', 'Leo', 'Nadia', 'Walt', 'Iris', 'Cole', 'June', 'Omar'];
const KIN = ['Mom', 'Dad', 'Gran', 'Ben', 'Lucy', 'Uncle Ray', 'Aunt Mae', 'Danny'];
const PLACE = ['the fairgrounds', 'the high school gym', 'the stadium', 'the church on Fifth', 'the reservoir dam', 'the armory', 'the hospital lot', 'the rail yard'];
const HILLS = ['the cabin past the reservoir', "Gran's place up the canyon", 'the lake house', 'the ranch out east'];
/** Original short notes by fate: {a}/{b} names, {k} a relative, {p} a gathering point, {h} somewhere remote, {d} a day number. */
const NOTES: Record<Fate, { title: string; text: string }[]> = {
  kept: [
    { title: 'Note on the fridge', text: '{k}: water is off at the street, power on a timer. Took the dog. We are at {h} until this blows over. Spare key is where it always is. {a}' },
    { title: 'Neat handwriting', text: 'Gone to stay with {b}. Paid the bills through next month. If anyone from the county comes by, we are fine, we just want to be away from the city for a while.' },
  ],
  fled: [
    { title: 'Torn envelope', text: '{k}, the radio says buses at {p} at noon. We could not wait any longer. Take the blue bag, it has your pills. PLEASE come. {a}' },
    { title: 'Grocery list, back side', text: 'Batteries. Bleach. Water (lots). Dog food. ... forget it. The Hendersons next door went quiet last night and their door is open. We are leaving now.' },
    { title: 'Child\'s drawing', text: 'A crayon house with four stick people walking away from it toward a big building with a red cross. Someone has written underneath: "we will see the house again, promise."' },
    { title: 'Scrawled on a pizza box', text: 'Car is packed. {b} is not answering. If you are reading this {k} we went north on the highway, then to {h}. Do not stop for anyone on the road.' },
  ],
  ransacked: [
    { title: 'Spray paint on cardboard', text: 'NOTHING LEFT. CHECKED {d} DAYS AGO. TRY THE SCHOOL.' },
    { title: 'Page from a notebook', text: 'Day {d}. Third house on this street with the cupboards already cleaned out. Someone is working this block ahead of us. Found half a bag of rice under the sink they missed.' },
  ],
  holdout: [
    { title: 'Diary', text: 'Day 2: boarded the windows with the closet doors. {b} thinks we should go to {p}. I think the crowds are where it spreads. Day 5: they scratch at night and stop at dawn. Day 9: water is almost gone.' },
    { title: 'Rationing chart', text: 'A chart taped to the wall: two cans a day, then one, then half. Tally marks for {d} days. The last row says: "going for water tonight. back by morning. {a}"' },
    { title: 'Letter, never sent', text: '{k}, we are safe for now. Nailed everything shut and sleep in shifts. If you get this, do not come into town. The noise draws them. We will find you when it is quiet. Love, {a}' },
  ],
  overrun: [
    { title: 'Stained note', text: '{b} was bitten on the hand two days ago. We told ourselves it was fine. This morning it was not fine. I locked myself in the back. If you find this, do not open the bedroom door.' },
    { title: 'Last page', text: 'They came through the window after the generator. I should not have run it at night. Too loud. Whoever reads this: keep it quiet, keep it dark. {a}' },
  ],
};

/** The note a building holds, filled in from its id: the same building always reads the same. */
export function noteFor(b: Building): { title: string; text: string } {
  const id = idOf(b), pick = <T,>(a: T[], k: number) => a[Math.floor(bh(id, k) * a.length) % a.length], n = pick(NOTES[fateOf(b)], 40);
  const fill = (t: string) => t.replace(/\{a\}/g, pick(FIRST, 41)).replace(/\{b\}/g, pick(FIRST, 42)).replace(/\{k\}/g, pick(KIN, 43)).replace(/\{p\}/g, pick(PLACE, 44)).replace(/\{h\}/g, pick(HILLS, 45)).replace(/\{d\}/g, String(3 + Math.floor(bh(id, 46) * 9)));
  return { title: n.title, text: fill(n.text) };
}

/** A readable note within reach (and not through a wall), with the building it lies in. */
export function noteNear(m: GameMap, x: number, y: number): { prop: Prop; b: Building } | null {
  if (!m.src) return null;
  const rx = Math.floor(x / 16), ry = Math.floor(y / 16);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const p of m.src.propsIn(rx + dx, ry + dy)) {
    if (p.kind !== 'note' || Math.hypot(p.x - x, p.y - y) > 1.3 || !losClear(m, x, y, p.x, p.y) || tileAt(m, p.x, p.y) !== Tile.Floor) continue;
    const b = buildingAtTile(m, p.x, p.y); if (b) return { prop: p, b };
  }
  return null;
}
