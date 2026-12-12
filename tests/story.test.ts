// @ts-nocheck
import { describe, expect, it } from 'vitest';
import { buildingAtTile, isBlocked, Tile } from '../src/sim/map';
import { FRONT_RANGE_SEED } from '../src/sim/regionSeed';
import { RegionWorld, WORLD } from '../src/sim/worldgen';
import { fateOf, noteFor, noteNear, storyClutter } from '../src/sim/story';
import { contextAction } from '../src/sim/base';
import { createState } from '../src/sim/state';

const world = new RegionWorld(FRONT_RANGE_SEED);
const m = world.asMap();
const start = m.start!;
const STORY = new Set(['litter', 'blood', 'corpse', 'debris', 'note']);
/** The props the world placed inside a building (every chunk it spans). */
const propsOf = (b) => { const out = []; for (let ry = Math.floor(b.y / 16); ry <= Math.floor((b.y + b.h) / 16); ry++) for (let rx = Math.floor(b.x / 16); rx <= Math.floor((b.x + b.w) / 16); rx++) for (const p of world.propsIn(rx, ry)) if (p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h) out.push(p); return out; };
const houses = () => world.buildingsNear(start.x, start.y, 200).filter((b, i, a) => a.findIndex((c) => c.id === b.id) === i);

describe('what happened in each building', () => {
  it('decides each fate, its clutter and its note from the building alone', () => {
    const bs = houses(), other = new RegionWorld(FRONT_RANGE_SEED);
    expect(bs.length).toBeGreaterThan(20);
    for (const b of bs) {
      const twin = other.buildingsNear(b.x + 1, b.y + 1, 2).find((c) => c.id === b.id)!;
      expect(fateOf(twin)).toBe(fateOf(b));
      expect(noteFor(twin)).toEqual(noteFor(b));
      expect(storyClutter(twin, () => false)).toEqual(storyClutter(b, () => false));
    }
    expect(new Set(bs.map(fateOf)).size).toBeGreaterThanOrEqual(4); // a street of different stories, not one repeated
  });

  it('fills every note in with no placeholder left over', () => {
    for (const b of houses()) expect(noteFor(b).text).not.toMatch(/\{[a-z]\}/);
  });

  it('only leaves loose decals: interiors stay walkable and every reachable door still leads inside', () => {
    let checked = 0;
    for (const b of houses()) {
      if (!b.door || b.kind === 'parking' || b.kind === 'construction') continue;
      for (const d of propsOf(b)) if (STORY.has(d.kind)) expect(isBlocked(m, d.x, d.y)).toBe(false); // what the world really placed
      // flood from the door's inside neighbour: the clutter added nothing solid, so the rooms behind it are still open
      const inside = [[0, -1], [-1, 0], [0, 1], [1, 0]].map(([dx, dy]) => [b.door.x + dx, b.door.y + dy]).find(([x, y]) => buildingAtTile(m, x + 0.5, y + 0.5)?.id === b.id && !isBlocked(m, x + 0.5, y + 0.5));
      if (!inside) continue;
      const seen = new Set([inside[1] * WORLD + inside[0]]), q = [inside];
      while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = ny * WORLD + nx; if (seen.has(k) || nx < b.x || ny < b.y || nx >= b.x + b.w || ny >= b.y + b.h || isBlocked(m, nx + 0.5, ny + 0.5)) continue; seen.add(k); q.push([nx, ny]); } }
      let floor = 0; for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (!isBlocked(m, x + 0.5, y + 0.5)) floor++;
      expect(seen.size / floor).toBeGreaterThan(0.6);
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('lets the player read a note in reach, never one through a wall', () => {
    let found = 0;
    for (const b of houses()) {
      const n = propsOf(b).find((p) => p.kind === 'note');
      if (!n) continue;
      expect(noteNear(m, n.x + 0.6, n.y)?.b.id ?? noteNear(m, n.x, n.y + 0.6)?.b.id).toBe(b.id);
      const s = createState(m, 1); s.player.x = n.x; s.player.y = n.y;
      expect(contextAction(s, m)).toBe('READ');
      // just outside the building's wall, as close as the wall allows: out of reach or out of sight
      const out = { x: b.x - 0.4, y: n.y };
      if (Math.hypot(out.x - n.x, out.y - n.y) <= 1.3) expect(noteNear(m, out.x, out.y)).toBeNull();
      if (++found >= 5) break;
    }
    expect(found).toBeGreaterThan(0);
  });

  it('puts story clutter on real interior floors', () => {
    let n = 0;
    for (const b of houses()) n += propsOf(b).filter((p) => STORY.has(p.kind)).length;
    expect(n).toBeGreaterThan(40);
  });
});
