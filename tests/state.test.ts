import { describe, expect, it } from 'vitest';
import { generateMap, isBlocked, moveWithCollision, nearestFree, Tile } from '../src/sim/map';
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
  it('never leaves the player walled into a one-tile pocket or touching a wall', () => {
    const m = generateMap(), open = (x: number, y: number) => { for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (isBlocked(m, x + i, y + j)) return false; return true; };
    let cx = 0, cy = 0;
    for (let y = 4; y < m.size - 4 && !cx; y++) for (let x = 4; x < m.size - 4; x++) if (open(x, y)) { cx = x; cy = y; break; }
    expect(cx).toBeGreaterThan(0);
    // the saved spot is now a wall; the tile east of it is free but boxed in (the first place the old search looked)
    for (const [x, y] of [[cx, cy], [cx + 2, cy], [cx + 1, cy - 1], [cx + 1, cy + 1]]) m.tiles[y * m.size + x] = Tile.Wall;
    const f = nearestFree(m, cx + 0.5, cy + 0.5);
    expect([Math.floor(f.x), Math.floor(f.y)]).not.toEqual([cx + 1, cy]);
    expect([f.x % 1, f.y % 1]).toEqual([0.5, 0.5]);
    expect(Math.hypot(f.x - cx - 0.5, f.y - cy - 0.5)).toBeLessThanOrEqual(1.5); // the nearest roomy tile, not one further out
    let p = f; for (let i = 0; i < 20; i++) p = moveWithCollision(m, p.x, p.y, 0, 0.1); for (let i = 0; i < 20; i++) p = moveWithCollision(m, p.x, p.y, -0.1, 0);
    expect(Math.hypot(p.x - f.x, p.y - f.y)).toBeGreaterThan(1);
  });
});
