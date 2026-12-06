import { describe, expect, it } from 'vitest';
import { generateMap, isBlocked } from '../src/sim/map';
import { createState, repairPositions } from '../src/sim/state';

describe('save repair', () => {
  it('moves anything on a blocked tile to a free one', () => {
    const m = generateMap(), s = createState(m, 3);
    s.player.x = 0.5; s.player.y = 0.5; // border wall
    if (s.zombies[0]) { s.zombies[0].x = 2.5; s.zombies[0].y = 2.5; } // building wall
    repairPositions(s, m);
    expect(isBlocked(m, s.player.x, s.player.y)).toBe(false);
    for (const z of s.zombies) expect(isBlocked(m, z.x, z.y)).toBe(false);
  });
});
