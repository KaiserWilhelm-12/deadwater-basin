import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { createState, GameState, loadSave, serialize } from '../src/sim/state';
import { TUNING } from '../src/sim/items';
import { freshness, SHELF, tickSpoil } from '../src/sim/spoil';
import { crateMove } from '../src/sim/homestead';
import { planUse } from '../src/sim/action';

const map = generateMap();
const DAY = TUNING.dayLength;
/** A spring state holding `n` of a food, aged `days` (ticked in big steps: tickSpoil is linear in dt). */
const holding = (id: 'tomato' | 'fish', n: number, days = 0): GameState => {
  const s = createState(map, 7); s.time = 2 * DAY; s.inv[id] = n;
  tickSpoil(s, 0); tickSpoil(s, days * DAY);
  return s;
};

describe('food spoilage', () => {
  it('goes stale after its shelf life and rotten after twice that; canned food never turns', () => {
    expect(freshness(holding('tomato', 2, SHELF.tomato! - 0.5), 'tomato')).toBe('fresh');
    expect(freshness(holding('tomato', 2, SHELF.tomato! + 0.5), 'tomato')).toBe('stale');
    expect(freshness(holding('tomato', 2, SHELF.tomato! * 2 + 0.5), 'tomato')).toBe('rotten');
    const s = createState(map, 7); s.inv.canned = 3; tickSpoil(s, 0); tickSpoil(s, 100 * DAY);
    expect(freshness(s, 'canned')).toBe('fresh');
  });

  it('counts newly gathered food as fresh: the stack age is the average by count', () => {
    const s = holding('tomato', 2, 6);
    s.inv.tomato = 4; tickSpoil(s, 0); // two fresh ones harvested
    expect(s.food!.tomato!.age).toBeCloseTo(3 * DAY);
  });

  it('keeps aging food in a storage crate, so stashing it never resets it', () => {
    const s = holding('fish', 1, 0.6);
    s.crates.push({ id: 900, x: s.player.x, y: s.player.y, items: {} } as GameState['crates'][number]);
    crateMove(s, 900, 'fish', true); tickSpoil(s, 0.6 * DAY);
    crateMove(s, 900, 'fish', false); tickSpoil(s, 0);
    expect(freshness(s, 'fish')).toBe('stale');
  });

  it('rots slower in winter cold', () => {
    const spring = holding('tomato', 1, 3), winter = createState(map, 7);
    winter.time = 21 * DAY + 10; winter.inv.tomato = 1; tickSpoil(winter, 0); tickSpoil(winter, 3 * DAY);
    expect(winter.food!.tomato!.age).toBeLessThan(spring.food!.tomato!.age);
  });

  it('feeds less when stale and makes you sick when rotten', () => {
    const eat = (days: number) => {
      const s = holding('tomato', 1, days); s.player.hunger = 20; const hp = s.player.hp;
      const plan = planUse(s, map, 'tomato'); if ('err' in plan) throw new Error(plan.err);
      const ev = plan.apply();
      return { food: s.player.hunger - 20, hurt: hp - s.player.hp, ev };
    };
    const fresh = eat(0), stale = eat(SHELF.tomato! + 1), rotten = eat(SHELF.tomato! * 2 + 1);
    expect(stale.food).toBeLessThan(fresh.food);
    expect(rotten.food).toBeLessThan(stale.food);
    expect(rotten.hurt).toBeGreaterThan(0);
    expect(rotten.ev.some((e) => e.t === 'msg' && /rotten/.test(e.text))).toBe(true);
  });

  it('keeps food age through a save, and an old save without it loads with its food fresh', () => {
    const s = holding('tomato', 3, 5);
    const back = loadSave(serialize(s)).state!;
    expect(back.food!.tomato!.age).toBeCloseTo(s.food!.tomato!.age);
    const old = holding('tomato', 3, 5); delete old.food;
    const fromOld = loadSave(serialize(old)).state!;
    tickSpoil(fromOld, 1);
    expect(freshness(fromOld, 'tomato')).toBe('fresh');
  });
});
