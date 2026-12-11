import { describe, expect, it } from 'vitest';
import { TUNING, ITEMS, ItemId } from '../src/sim/items';
import { generateMap } from '../src/sim/map';
import { randomAppearance } from '../src/sim/appearance';
import { applyCharacter, createState, deserialize, GameState, serialize } from '../src/sim/state';
import { containerNear, step, takeFrom, useItem, equip } from '../src/sim/step';
import { craft } from '../src/sim/craft';
import { findPath } from '../src/sim/path';

/** A scripted survivor: loots the nearest crate, fights what is close, eats, drinks and bandages. Used to prove the whole loop holds together over a long run. */
function bot(seed: number, minutes: number) {
  const m = generateMap(), s = createState(m, seed);
  applyCharacter(s, { name: '', profession: 'officer', traits: ['fit', 'strong'], app: randomAppearance(() => ((seed = (seed * 16807) % 2147483647) / 2147483647)) });
  equip(s, 'bat'); let looted = 0, crafted = 0, healed = 0; let route: { x: number; y: number }[] = [];
  const stats = { maxZ: 0, minHp: 1e9 }; let lastSave = serialize(s);
  for (let i = 0; i < (minutes * 60) / TUNING.dt && !s.dead; i++) {
    const p = s.player; let mx = 0, my = 0, attack = false;
    if (i % 30 === 0) { // think twice a second
      const z = s.zombies.reduce<GameState['zombies'][number] | null>((b, q) => (Math.hypot(q.x - p.x, q.y - p.y) < (b ? Math.hypot(b.x - p.x, b.y - p.y) : 6) ? q : b), null);
      (bot as unknown as { z: unknown }).z = z;
    }
    const z = (bot as unknown as { z: GameState['zombies'][number] | null }).z;
    const c = containerNear(s);
    if (c && !c.looted) { for (const id of Object.keys(c.items) as ItemId[]) takeFrom(s, c.id, id); looted++; }
    if (z && z.hp > 0 && Math.hypot(z.x - p.x, z.y - p.y) < 6) { const d = Math.hypot(z.x - p.x, z.y - p.y) || 1; mx = (z.x - p.x) / d; my = (z.y - p.y) / d; attack = d < 1.6; }
    else {
      if (i % 30 === 0) { const t = s.containers.filter((q) => !q.looted).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]; route = t ? findPath(m, p.x, p.y, t.x, t.y, 4000) ?? [] : []; }
      while (route.length && Math.hypot(route[0].x - p.x, route[0].y - p.y) < 0.4) route.shift();
      if (route.length) { const d = Math.hypot(route[0].x - p.x, route[0].y - p.y) || 1; mx = (route[0].x - p.x) / d; my = (route[0].y - p.y) / d; }
    }
    if (i % 60 === 0) {
      if (p.hunger < 55 && (s.inv.canned ?? 0) > 0) useItem(s, 'canned', m); if (p.thirst < 55 && (s.inv.water ?? 0) > 0) useItem(s, 'water', m);
      if (p.wounds.some((w) => !w.dressed) && (s.inv.bandage ?? 0) > 0) { useItem(s, 'bandage', m); healed++; }
      if ((s.inv.rag ?? 0) >= 2 && craft(s, 'bandage').length) crafted++;
    }
    if (i % 600 === 0 && !s.dead) lastSave = serialize(s); // a dead run has no save to load, so the round trip uses the last one taken alive
    step(s, m, { mx, my, attack, interact: false }); stats.maxZ = Math.max(stats.maxZ, s.zombies.length); stats.minHp = Math.min(stats.minHp, p.hp);
  }
  return { s, m, looted, crafted, healed, stats, lastSave };
}

describe('scripted playthrough', () => {
  it('twenty minutes: no NaN, bounded horde, sane inventory, survives a save round trip', () => {
    const { s, looted, stats, lastSave } = bot(7, 20);
    console.log(`day ${Math.floor(s.time / TUNING.dayLength) + 1}, t=${Math.round(s.time)}s, dead=${s.dead}, kills=${s.kills}, looted=${looted}, maxZ=${stats.maxZ}, hp=${Math.round(s.player.hp)}, save=${(serialize(s).length / 1024).toFixed(0)} KB`);
    for (const v of [s.player.x, s.player.y, s.player.hp, s.player.hunger, s.player.thirst, s.time]) expect(Number.isFinite(v)).toBe(true);
    expect(s.zombies.length).toBeLessThanOrEqual(TUNING.zombieCap + 40);
    for (const [id, n] of Object.entries(s.inv)) { expect(n).toBeGreaterThanOrEqual(0); expect(ITEMS[id as ItemId]).toBeDefined(); }
    expect(looted).toBeGreaterThan(0);
    expect(serialize(s).length).toBeLessThan(2_000_000);
    const back = deserialize(lastSave), was = JSON.parse(lastSave); expect(back).not.toBeNull(); expect(back!.player.app).toEqual(was.player.app); expect(back!.inv).toEqual(was.inv); expect(back!.kills).toBe(was.kills); expect(back!.player.traits).toEqual(['fit', 'strong']);
  }, 120_000);
  it('is deterministic for a seed', () => { const a = bot(3, 3), b = bot(3, 3); expect(serialize(a.s)).toBe(serialize(b.s)); });
});
