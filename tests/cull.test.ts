import { describe, expect, it } from 'vitest';
import { FRONT_RANGE_SEED } from '../src/sim/regionSeed';
import { RegionWorld } from '../src/sim/worldgen';
import { createState, cullFar, seedAround } from '../src/sim/state';
import { takeFrom } from '../src/sim/step';
import type { ItemId } from '../src/sim/items';

describe('far culling and reseeding', () => {
  it('a partly emptied container does not refill after the player leaves and comes back', () => {
    const map = new RegionWorld(FRONT_RANGE_SEED).asMap();
    const s = createState(map, 7);
    const c = s.containers.find((k) => Object.keys(k.items).length >= 2)!;
    expect(c).toBeDefined();
    takeFrom(s, c.id, Object.keys(c.items)[0] as ItemId);
    const left = { ...c.items };
    const home = { x: s.player.x, y: s.player.y };

    s.player.x += 400; cullFar(s); seedAround(s, map); // far away: the neighbourhood is forgotten
    s.player.x = home.x; s.player.y = home.y; seedAround(s, map); // back home: it is seeded again

    const back = s.containers.filter((k) => k.id === c.id);
    expect(back).toHaveLength(1);
    expect(back[0].items).toEqual(left);
  });
});
