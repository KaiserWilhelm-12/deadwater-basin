import { describe, expect, it } from 'vitest';
import { grid, pixels, PALETTE, SIZE } from '../src/ui/icons/pixel';
import { ICONS } from '../src/ui/icons';
import { ITEMS } from '../src/sim/items';
import { PROFESSIONS, TRAITS } from '../src/sim/skills';

describe('pixel icons', () => {
  it('has an icon for every occupation, trait and item', () => {
    const missing = [
      ...Object.values(PROFESSIONS).map((o) => `occ/${o.id}`),
      ...Object.values(TRAITS).map((t) => `trait/${t.id}`),
      ...Object.keys(ITEMS).map((k) => `item/${k}`),
    ].filter((id) => !ICONS[id]);
    expect(missing).toEqual([]);
  });

  it.each(Object.keys(ICONS))('%s: 16x16, palette letters only, leaves room for its outline', (id) => {
    const g = grid(ICONS[id]);
    expect(g.length).toBe(SIZE);
    const used = g.flat().filter((c) => c !== '.');
    expect(used.length).toBeGreaterThan(12); // not blank
    expect(used.filter((c) => !(c in PALETTE))).toEqual([]);
    for (let i = 0; i < SIZE; i++) for (const [x, y] of [[0, i], [SIZE - 1, i], [i, 0], [i, SIZE - 1]]) expect(g[y][x], `${id} touches the edge at ${x},${y}`).toBe('.');
    expect(pixels(g).length).toBe(SIZE * SIZE * 4);
  });
});
