import { describe, expect, it } from 'vitest';
import { generateMap, isBlocked, setTile, Tile, tileAt } from '../src/sim/map';
import { createState, GameState } from '../src/sim/state';
import { step, StepInput } from '../src/sim/step';
import { crateMove } from '../src/sim/homestead';
import { Npc } from '../src/sim/npc';
import { TUNING } from '../src/sim/items';

const map = generateMap();
const idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
const fresh = (): GameState => { const s = createState(map, 21); s.zombies = []; s.inv = {}; s.player.x = 8.5; s.player.y = 9.5; return s; };
const npc = (x: number, y: number, over: Partial<Npc> = {}): Npc => ({ id: 901, x, y, fx: 0, fy: 1, hp: 60, look: 2, name: 'Tobias', mode: 'idle', hx: x, hy: y, tx: x, ty: y, t: 5, talk: 0, atkCd: 0, ...over });
const zed = (id: number, x: number, y: number, hp = 5) => ({ id, x, y, hp, mode: 'idle' as const, tx: 0, ty: 0, timer: 0, atkCd: 0, stun: 0, wind: 0, repathT: 0, path: [], fx: 0, fy: 0 });

describe('survivor allies', () => {
  it('kill an infected they have beaten to 0 hp instead of leaving it alive at negative hp', () => {
    const s = fresh(); s.npcs = [npc(14.5, 9.5, { ally: true, mode: 'follow' })];
    s.zombies.push(zed(1, 15.5, 9.5, 5));
    for (let i = 0; i < 2 / TUNING.dt; i++) step(s, map, idle);
    expect(s.zombies.filter((z) => z.hp <= 0)).toHaveLength(0);
    expect(s.zombies).toHaveLength(0); expect(s.kills).toBe(1);
  });
  it('do not pull an idle infected through a wall', () => {
    // find a wall tile with floor to its south and open ground to its north
    const b = map.buildings.find((q) => { for (let x = q.x; x < q.x + q.w; x++) if (tileAt(map, x, q.y) === Tile.Wall && tileAt(map, x, q.y + 1) === Tile.Floor && !isBlocked(map, x + 0.5, q.y - 0.5)) return true; return false; })!;
    let wx = -1; for (let x = b.x; x < b.x + b.w; x++) if (tileAt(map, x, b.y) === Tile.Wall && tileAt(map, x, b.y + 1) === Tile.Floor && !isBlocked(map, x + 0.5, b.y - 0.5)) { wx = x; break; }
    const s = fresh(); s.player.x = wx + 0.5; s.player.y = b.y + 6; // inside the same building, so the survivor is not frozen as "far away"
    s.npcs = [npc(wx + 0.5, b.y + 1.5, { ally: true, mode: 'wait' })];
    s.zombies.push(zed(2, wx + 0.5, b.y - 0.5, 400));
    for (let i = 0; i < 4 / TUNING.dt; i++) { step(s, map, idle); const z = s.zombies[0]; if (z) expect(isBlocked(map, z.x, z.y), `infected inside a wall at tick ${i}`).toBe(false); }
  });
});

describe('storage', () => {
  it('putting your only weapon in a crate unequips it', () => {
    const s = fresh(); s.inv = { bat: 1 }; s.weapon = 'bat'; s.crates.push({ id: 50, x: s.player.x, y: s.player.y, items: {} });
    crateMove(s, 50, 'bat', true);
    expect(s.inv.bat ?? 0).toBe(0); expect(s.weapon).toBe('fists');
  });
  it('keeps the weapon equipped when a spare is still in the pack', () => {
    const s = fresh(); s.inv = { bat: 2 }; s.weapon = 'bat'; s.crates.push({ id: 50, x: s.player.x, y: s.player.y, items: {} });
    crateMove(s, 50, 'bat', true);
    expect(s.inv.bat).toBe(1); expect(s.weapon).toBe('bat');
  });
});

describe('broken barricades', () => {
  it('restore the tile that was there before, not always a floor', () => {
    const s = fresh(); let gx = -1, gy = -1;
    for (let y = 2; y < 60 && gx < 0; y++) for (let x = 2; x < 60; x++) if (tileAt(map, x, y) === Tile.Grass) { gx = x; gy = y; break; }
    expect(gx).toBeGreaterThan(-1);
    setTile(map, gx, gy, Tile.Wall);
    s.barricades.push({ id: 77, x: gx, y: gy, hp: 0, wall: true, under: Tile.Grass });
    try { step(s, map, idle); expect(s.barricades).toHaveLength(0); expect(tileAt(map, gx, gy)).toBe(Tile.Grass); } finally { setTile(map, gx, gy, Tile.Grass); }
  });
  it('a broken door barricade (no `under`) still becomes a floor', () => {
    const s = fresh(); const b = map.buildings[0]; const dx = b.door?.x ?? b.x + 2, dy = b.door?.y ?? b.y + 4;
    const before = tileAt(map, dx, dy); setTile(map, dx, dy, Tile.Wall);
    s.barricades.push({ id: 78, x: dx, y: dy, hp: 0, door: true });
    try { step(s, map, idle); expect(tileAt(map, dx, dy)).toBe(Tile.Floor); } finally { setTile(map, dx, dy, before); }
  });
});
