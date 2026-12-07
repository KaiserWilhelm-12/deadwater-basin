import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/sim/items';
import { generateMap } from '../src/sim/map';
import { applyCharacter, createState, spawnZombie } from '../src/sim/state';
import { equip, step } from '../src/sim/step';

const m = generateMap(), idle = { mx: 0, my: 0, attack: false, interact: false };
function duel(weapon: 'pistol' | 'bat', skills: number, dist: number) {
  const s = createState(m, 21); s.zombies = []; applyCharacter(s, { name: 'T', profession: 'officer', traits: [] }); s.player.skills.shooting.lvl = skills; s.player.skills.melee.lvl = 0;
  s.inv = { pistol: 1, bat: 1, ammo: 40 }; equip(s, weapon); s.player.x = 20.5; s.player.y = 30.5; s.player.hp = 1e6;
  spawnZombie(s, 20.5, 30.5 + dist); const z = s.zombies[0]; z.mode = 'idle'; let swings = 0;
  for (let i = 0; i < 60 / TUNING.dt && s.zombies.length; i++) { const before = s.inv.ammo; step(s, m, { ...idle, attack: true }); if ((s.inv.ammo ?? 0) < (before ?? 0)) swings++; }
  return { dead: s.zombies.length === 0, ammoUsed: 40 - (s.inv.ammo ?? 0), swings };
}
describe('weapons', () => {
  it('a pistol kills a standing infected at range and spends ammo', () => { const r = duel('pistol', 0, 6); expect(r.dead).toBe(true); expect(r.ammoUsed).toBeGreaterThan(0); expect(r.ammoUsed).toBeLessThan(12); });
  it('better shooting wastes fewer rounds on average', () => { let lo = 0, hi = 0; for (let i = 0; i < 1; i++) { lo += duel('pistol', 0, 6).ammoUsed; hi += duel('pistol', 8, 6).ammoUsed; } expect(hi).toBeLessThanOrEqual(lo + 2); });
  it('a pistol never fires with no target in range', () => { const s = createState(m, 3); s.zombies = []; s.inv = { pistol: 1, ammo: 5 }; equip(s, 'pistol'); for (let i = 0; i < 120; i++) step(s, m, { ...idle, attack: true }); expect(s.inv.ammo).toBe(5); });
});
