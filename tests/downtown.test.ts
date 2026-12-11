// @ts-nocheck
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isBlocked, Tile } from '../src/sim/map';
import { CH, RegionWorld, WORLD } from '../src/sim/worldgen';
import { DT } from '../src/sim/downtown';

const data = JSON.parse(readFileSync(new URL('../public/region/front-range.json', import.meta.url), 'utf8'));
const world = new RegionWorld(data);
const m = world.asMap(), dt = world.dt!;
/** Every building whose footprint lies in the downtown box. */
function downtownBuildings() {
  const seen = new Map<number, any>();
  for (const b of world.buildingsNear((dt.x0 + dt.x1) / 2, (dt.y0 + dt.y1) / 2, Math.max(dt.x1 - dt.x0, dt.y1 - dt.y0) / 2)) if (b.floors !== undefined) seen.set(b.id, b);
  return [...seen.values()];
}

describe('downtown', () => {
  it('sits over central Denver and is a dense grid of buildings of many heights', () => {
    expect(dt).toBeTruthy();
    expect(dt.cx).toBeGreaterThan(1300); expect(dt.cx).toBeLessThan(1500); // the core of the 36 km extract, east of the river
    const bs = downtownBuildings(), floors = bs.map((b) => b.floors), kinds = new Set(bs.map((b) => b.kind));
    console.log(`downtown buildings ${bs.length}, floors ${Math.min(...floors)}..${Math.max(...floors)}, kinds ${[...kinds].join(' ')}`);
    expect(bs.length).toBeGreaterThan(80);
    expect(Math.max(...floors)).toBeGreaterThanOrEqual(24);
    expect(floors.filter((f) => f >= 12).length).toBeGreaterThan(8);
    for (const k of ['office', 'parking', 'shop', 'diner', 'apartments', 'construction']) expect(kinds.has(k)).toBe(true);
    // towers stand in the core, low buildings at the edges
    const core = bs.filter((b) => Math.hypot(b.x + b.w / 2 - dt.cx, b.y + b.h / 2 - dt.cy) < DT.CORE), edge = bs.filter((b) => Math.hypot(b.x + b.w / 2 - dt.cx, b.y + b.h / 2 - dt.cy) > DT.MID);
    const avg = (a) => a.reduce((s, b) => s + b.floors, 0) / a.length;
    expect(avg(core)).toBeGreaterThan(2.5 * avg(edge));
  });

  it('keeps buildings off streets and water and apart from each other, with every door opening onto open ground', () => {
    const bs = downtownBuildings(), owner = new Map<number, number>();
    for (const b of bs) {
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
        const k = y * WORLD + x;
        expect(owner.has(k)).toBe(false); owner.set(k, b.id);
        expect(m.src.building(x, y)?.id).toBe(b.id);
      }
      const out = m.src.tile(b.door.x, b.door.y + 1);
      expect([Tile.Pave, Tile.Road, Tile.Grass]).toContain(out);
    }
  });

  it('connects: from a road outside the box you can walk to nearly every downtown door and every dry intersection', () => {
    const pad = 30, X0 = dt.x0 - pad, Y0 = dt.y0 - pad, X1 = dt.x1 + pad, Y1 = dt.y1 + pad, W = X1 - X0;
    let start = -1;
    for (let x = X0; x < X1 && start < 0; x++) if (m.src.tile(x, Y0) === Tile.Road) start = x - X0;
    expect(start).toBeGreaterThanOrEqual(0);
    const seen = new Uint8Array(W * (Y1 - Y0)), q = [start];
    seen[start] = 1;
    while (q.length) {
      const c = q.pop(), x = (c % W) + X0, y = ((c / W) | 0) + Y0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = (ny - Y0) * W + (nx - X0);
        if (nx >= X0 && ny >= Y0 && nx < X1 && ny < Y1 && !seen[k] && !isBlocked(m, nx, ny)) { seen[k] = 1; q.push(k); }
      }
    }
    const reach = (x, y) => seen[(y - Y0) * W + (x - X0)] === 1;
    const bs = downtownBuildings(), doors = bs.filter((b) => reach(b.door.x, b.door.y + 1)).length;
    let cross = 0, dry = 0;
    const L = dt.lines();
    for (const [a, x] of L.xs.entries()) for (const [c, y] of L.ys.entries()) { // an intersection counts when any open tile of it is reachable
      let open = 0, ok = 0;
      for (let yy = y; yy < y + L.w(c); yy++) for (let xx = x; xx < x + L.w(a); xx++) if (!isBlocked(m, xx, yy)) { open++; if (reach(xx, yy)) ok++; }
      if (!open) continue; dry++; if (ok) cross++; else console.log(`unreached intersection ${a},${c} at ${x},${y} open ${open}`);
    }
    console.log(`doors reachable ${doors}/${bs.length}, intersections ${cross}/${dry}`);
    expect(doors / bs.length).toBeGreaterThan(0.95);
    expect(cross).toBe(dry);
  });

  it('makes the same downtown chunk whatever order chunks are made in', () => {
    const a = new RegionWorld(data), b = new RegionWorld(data);
    const ids = [];
    for (let cy = Math.floor(dt.y0 / CH); cy <= Math.floor(dt.y1 / CH); cy += 2) for (let cx = Math.floor(dt.x0 / CH); cx <= Math.floor(dt.x1 / CH); cx += 2) ids.push([cx, cy]);
    for (const [x, y] of ids) a.get(x, y);
    for (const [x, y] of [...ids].reverse()) { b.get(x + 1, y); b.get(x, y); }
    for (const [x, y] of ids) {
      const ca = a.get(x, y), cb = b.get(x, y);
      expect(Buffer.from(ca.tiles).equals(Buffer.from(cb.tiles))).toBe(true);
      expect(ca.props.map((p) => `${p.kind}${p.x},${p.y}`).sort()).toEqual(cb.props.map((p) => `${p.kind}${p.x},${p.y}`).sort());
    }
  });

  it('builds a downtown chunk quickly', () => {
    const w = new RegionWorld(data);
    for (let cy = Math.floor(dt.y0 / CH); cy <= Math.floor(dt.y1 / CH); cy++) for (let cx = Math.floor(dt.x0 / CH); cx <= Math.floor(dt.x1 / CH); cx++) w.get(cx, cy);
    console.log(`downtown chunks ${w.stats.made}, avg ${(w.stats.ms / w.stats.made).toFixed(1)} ms, max ${w.stats.maxMs.toFixed(1)} ms`);
    expect(w.stats.ms / w.stats.made).toBeLessThan(30);
  });
});
