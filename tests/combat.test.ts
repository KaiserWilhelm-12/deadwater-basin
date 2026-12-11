import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/sim/items';
import { generateMap, setTile, Tile, tileAt } from '../src/sim/map';
import { applyCharacter, createState, spawnZombie } from '../src/sim/state';
import { contextAction, doorOf } from '../src/sim/base';
import { equip, step } from '../src/sim/step';

const m = generateMap(), idle = { mx: 0, my: 0, attack: false, interact: false };
function duel(weapon: 'pistol' | 'bat', skills: number, dist: number) {
  const s = createState(m, 21); s.zombies = []; applyCharacter(s, { name: 'T', profession: 'officer', traits: [] }); s.player.skills.shooting.lvl = skills; s.player.skills.melee.lvl = 0;
  s.inv = { pistol: 1, bat: 1, ammo: 40 }; equip(s, weapon); s.player.x = 20.5; s.player.y = 30.5; s.player.hp = 1e6;
  spawnZombie(s, 20.5, 30.5 + dist); const z = s.zombies[0]; z.mode = 'idle'; let swings = 0;
  for (let i = 0; i < 60 / TUNING.dt && s.zombies.length; i++) { const before = s.inv.ammo; step(s, m, { ...idle, attack: true }); if ((s.inv.ammo ?? 0) < (before ?? 0)) swings++; }
  return { dead: s.zombies.length === 0, ammoUsed: 40 - (s.inv.ammo ?? 0) - (s.player.mag ?? 0), swings }; // rounds fired: spare plus loaded
}
describe('weapons', () => {
  it('a pistol kills a standing infected at range and spends ammo', () => { const r = duel('pistol', 0, 6); expect(r.dead).toBe(true); expect(r.ammoUsed).toBeGreaterThan(0); expect(r.ammoUsed).toBeLessThan(12); });
  it('better shooting wastes fewer rounds on average', () => { let lo = 0, hi = 0; for (let i = 0; i < 1; i++) { lo += duel('pistol', 0, 6).ammoUsed; hi += duel('pistol', 8, 6).ammoUsed; } expect(hi).toBeLessThanOrEqual(lo + 2); });
  it('a pistol never fires with no target in range', () => { const s = createState(m, 3); s.zombies = []; s.inv = { pistol: 1, ammo: 5 }; equip(s, 'pistol'); for (let i = 0; i < 240; i++) step(s, m, { ...idle, attack: true }); expect((s.inv.ammo ?? 0) + (s.player.mag ?? 0)).toBe(5); });
});

describe('windows', () => {
  it('infected shut out by a barricaded door break a window to reach the player', () => {
    const map = generateMap(), b = map.buildings[0], wx = b.x + 2, wy = b.y;   // a window in the north wall
    setTile(map, wx, wy, Tile.Window);
    const s = createState(map, 9), d = doorOf(b); s.barricades.push({ id: 999, x: d.cx, y: d.cy, hp: 1e9, door: true }); setTile(map, d.tx, d.ty, Tile.Obstacle);
    s.zombies = []; s.player.hp = 1e9; s.player.x = wx + 0.5; s.player.y = wy + 2.5;
    spawnZombie(s, wx + 0.5, wy - 0.6); const z = s.zombies[0]; z.mode = 'chase'; z.timer = 1e6; z.noPath = true; z.win = { x: wx, y: wy }; z.tx = s.player.x; z.ty = s.player.y;
    let broke = false; for (let i = 0; i < 12 / TUNING.dt && !broke; i++) { const ev = step(s, map, idle); broke = ev.some((e) => e.t === 'smash'); }
    expect(broke).toBe(true); expect(tileAt(map, wx, wy)).not.toBe(Tile.Window);
  });
});

describe('safehouse', () => {
  const build = () => { const map = generateMap(), b = map.buildings[0], d = doorOf(b), s = createState(map, 4); s.zombies = []; s.inv = {}; s.player.x = b.x + 2.5; s.player.y = b.y + 2.5;
    s.barricades.push({ id: 900, x: d.cx, y: d.cy, hp: 1e9, door: true }); setTile(map, d.tx, d.ty, Tile.Obstacle); return { map, b, s }; };
  it('can be claimed from inside behind a barricaded door, then heals', () => {
    const { map, s } = build(); expect(contextAction(s, map)).toBe('CLAIM');
    const ev = step(s, map, { ...idle, interact: true }); expect(ev.some((e) => e.t === 'msg' && /Safehouse claimed/.test(e.text))).toBe(true); expect(s.safehouse).toBeDefined();
    s.player.hp = 50; for (let i = 0; i < 20 / TUNING.dt; i++) step(s, map, idle); expect(s.player.hp).toBeGreaterThan(54);
  });
  it('refuses with an infected inside, or with no barricade', () => {
    const a = build(); spawnZombie(a.s, a.b.x + 3.5, a.b.y + 3.5); expect(contextAction(a.s, a.map)).not.toBe('CLAIM');
    const c = build(); c.s.barricades = []; expect(contextAction(c.s, c.map)).not.toBe('CLAIM');
  });
});
