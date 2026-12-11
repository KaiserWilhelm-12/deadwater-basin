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

describe('daylight and saves', () => {
  it('infected sight fades smoothly with the dusk instead of snapping', async () => {
    const { sightRange } = await import('../src/sim/zombie');
    const { TUNING } = await import('../src/sim/items');
    const d = TUNING.dayLength;
    expect(sightRange(0.3 * d)).toBe(TUNING.sightDay);
    expect(sightRange(0.8 * d)).toBe(TUNING.sightNight);
    const mid = sightRange(0.65 * d);
    expect(mid).toBeLessThan(TUNING.sightDay);
    expect(mid).toBeGreaterThan(TUNING.sightNight);
  });
  it('does not save chase paths and loads zombies without them', async () => {
    const { serialize, deserialize } = await import('../src/sim/state');
    const s = createState(generateMap(), 3);
    s.zombies[0].path = [{ x: 1, y: 2 }];
    const json = serialize(s);
    expect(json).not.toContain('"path"');
    expect(deserialize(json)!.zombies[0].path).toEqual([]);
  });
});
