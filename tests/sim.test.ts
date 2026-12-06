import { describe, expect, it } from 'vitest';
import { screenDirToWorld, screenToWorld, worldToScreen } from '../src/sim/iso';
import { generateMap, insideBuilding, isBlocked, moveWithCollision, Tile, tileAt } from '../src/sim/map';

describe('iso', () => {
  it('round-trips world<->screen', () => {
    const s = worldToScreen(5.5, 9.25);
    const w = screenToWorld(s.x, s.y);
    expect(w.x).toBeCloseTo(5.5);
    expect(w.y).toBeCloseTo(9.25);
  });
  it('screen-right maps to a unit world vector moving +x,-y', () => {
    const d = screenDirToWorld(1, 0);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
    expect(d.x).toBeGreaterThan(0);
    expect(d.y).toBeLessThan(0);
  });
  it('zero input gives zero direction', () => expect(screenDirToWorld(0, 0)).toEqual({ x: 0, y: 0 }));
});

describe('buildings', () => {
  const m = generateMap();
  it('has buildings and detects inside/outside', () => {
    const b = m.buildings[0];
    expect(insideBuilding(b, b.x + 2.5, b.y + 2.5)).toBe(true);
    expect(insideBuilding(b, b.x - 0.5, b.y + 2)).toBe(false);
  });
});

describe('map collision', () => {
  const m = generateMap();
  it('border is solid and out-of-bounds blocked', () => {
    expect(tileAt(m, 0, 0)).toBe(Tile.Wall);
    expect(isBlocked(m, -3, 5)).toBe(true);
  });
  it('cannot walk through a building wall', () => {
    // building at (2,2): west wall at x=2; start on road/grass west of it
    let r = { x: 1.5, y: 4.5 };
    for (let i = 0; i < 20; i++) r = moveWithCollision(m, r.x, r.y, 0.2, 0);
    expect(r.x).toBeLessThan(2);
  });
  it('slides along a wall', () => {
    const r = moveWithCollision(m, 1.5, 4.5, 0.2, 0.2);
    expect(r.y).toBeGreaterThan(4.5);
  });
});

describe('props', () => {
  const m = generateMap();
  const count = (k: string) => m.props.filter((p) => p.kind === k).length;
  it('places lamps, cars and bins; solid ones never sit on roads or near doors', () => {
    expect(count('lamp')).toBeGreaterThanOrEqual(6);
    expect(count('car')).toBeGreaterThan(5);
    for (const p of m.props.filter((q) => q.kind === 'car' || q.kind === 'bin')) {
      expect(tileAt(m, p.x, p.y)).toBe(Tile.Obstacle);
      expect(isBlocked(m, p.x, p.y)).toBe(true);
    }
  });
  it('is deterministic', () => expect(JSON.stringify(generateMap().props)).toBe(JSON.stringify(m.props)));
});
