// @ts-nocheck
import { describe, expect, it } from 'vitest';
import { isBlocked, Tile } from '../src/sim/map';
import { FRONT_RANGE_SEED } from '../src/sim/regionSeed';
import { CH, CPR, RegionWorld, WORLD } from '../src/sim/worldgen';

const world = new RegionWorld(FRONT_RANGE_SEED);
const m = world.asMap();

describe('lazy region world', () => {
  it('is 5 km square at 1 m per tile with 20 x 20 sectors', () => { expect(WORLD).toBe(5120); expect(WORLD / 256).toBe(20); expect(CPR).toBe(80); });

  it('makes the same chunk whatever order chunks are made in', () => {
    const a = new RegionWorld(FRONT_RANGE_SEED), b = new RegionWorld(FRONT_RANGE_SEED);
    const ids: [number, number][] = [[3, 4], [12, 40], [25, 30], [26, 30], [40, 38], [70, 36], [30, 5], [26, 31]];
    for (const [x, y] of ids) a.get(x, y);
    for (const [x, y] of [...ids].reverse()) b.get(x, y);
    for (const [x, y] of ids) { const ca = a.get(x, y), cb = b.get(x, y); expect(Buffer.from(ca.tiles).equals(Buffer.from(cb.tiles))).toBe(true); expect(ca.props.length).toBe(cb.props.length); expect(ca.buildings.map((q) => q.id)).toEqual(cb.buildings.map((q) => q.id)); }
  });

  it('builds a chunk in a few milliseconds on average and keeps its memory bounded', () => {
    const w = new RegionWorld(FRONT_RANGE_SEED, 300);
    const heap0 = process.memoryUsage().heapUsed;
    for (let i = 0; i < 80; i++) for (let j = 0; j < 5; j++) w.get(i, 20 + j * 8); // a 5 km sweep: 400 chunks, far more than the cap
    const avg = w.stats.ms / w.stats.made, mb = (process.memoryUsage().heapUsed - heap0) / 1e6;
    console.log(`chunks ${w.stats.made}, avg ${avg.toFixed(2)} ms, max ${w.stats.maxMs.toFixed(1)} ms, heap +${mb.toFixed(0)} MB (cap 300 chunks)`);
    expect(avg).toBeLessThan(8);
    expect(mb).toBeLessThan(80);
  });

  it('keeps buildings whole across chunk borders', () => {
    let spanning = 0;
    for (let cy = 36; cy < 40; cy++) for (let cx = 20; cx < 40; cx++) {
      const c = world.get(cx, cy);
      for (const b of c.buildings) {
        if (b.x >= cx * CH && b.x + b.w <= (cx + 1) * CH && b.y >= cy * CH && b.y + b.h <= (cy + 1) * CH) continue;
        spanning++;
        for (const [x, y] of [[b.x, b.y], [b.x + b.w - 1, b.y], [b.x, b.y + b.h - 1], [b.x + b.w - 1, b.y + b.h - 1]]) expect(m.src!.tile(x, y)).toBe(Tile.Wall); // all four corners are wall, whichever chunk owns them
        expect(m.src!.building(b.x + 1, b.y + 1)?.id).toBe(b.id);
      }
    }
    expect(spanning).toBeGreaterThan(0);
  });

  it('has a start you can walk from to many roads and doors, and edits persist through eviction', () => {
    const s = world.start, seen = new Set<number>(), q = [Math.floor(s.y) * WORLD + Math.floor(s.x)], R = 220;
    seen.add(q[0]);
    while (q.length) {
      const c = q.pop()!, x = c % WORLD, y = (c / WORLD) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = ny * WORLD + nx; if (Math.abs(nx - s.x) < R && Math.abs(ny - s.y) < R && !seen.has(k) && !isBlocked(m, nx, ny)) { seen.add(k); q.push(k); } }
    }
    let doors = 0, bld = 0; const done = new Set<number>();
    for (const b of world.buildingsNear(s.x, s.y, R - 40)) { if (done.has(b.id!)) continue; done.add(b.id!); bld++; if (seen.has((b.door!.y + 1) * WORLD + b.door!.x)) doors++; }
    console.log(`reachable tiles ${seen.size}, doors reachable ${doors}/${bld}`);
    expect(doors / bld).toBeGreaterThan(0.8);
    const w = new RegionWorld(FRONT_RANGE_SEED, 4); // tiny cache: chunks get evicted constantly
    w.setTile(100, 100, Tile.Obstacle);
    for (let i = 0; i < 40; i++) w.get(i, 0);
    expect(w.tile(100, 100)).toBe(Tile.Obstacle);
    const d = w.exportDiffs(), w2 = new RegionWorld(FRONT_RANGE_SEED); w2.importDiffs(d); expect(w2.tile(100, 100)).toBe(Tile.Obstacle);
  });
});
