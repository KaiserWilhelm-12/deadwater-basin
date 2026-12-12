import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { losClear } from '../src/sim/path';
import { createState, deserialize, GameState, serialize, spawnZombie } from '../src/sim/state';
import { equip, step, StepInput, useItem } from '../src/sim/step';
import { TUNING } from '../src/sim/items';

const map = generateMap();
const idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
const fresh = (): GameState => {
  const s = createState(map, 42);
  s.zombies = [];
  s.player.x = 8.5; s.player.y = 9.5; // road crossing, open ground
  return s;
};
const run = (s: GameState, secs: number, input = idle) => { for (let i = 0; i < secs / TUNING.dt; i++) step(s, map, input); };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('line of sight', () => {
  it('is blocked by a wall tile, clear in the open', () => {
    expect(losClear(map, 1.5, 4.5, 3.5, 4.5)).toBe(false); // building (2,2) west wall at x=2
    expect(losClear(map, 8.5, 9.5, 12.5, 9.5)).toBe(true);
  });
});

describe('zombie senses', () => {
  it('moves toward a noise it hears', () => {
    const s = fresh();
    spawnZombie(s, 8.5, 5.5); // 4 tiles north on road, in the open
    s.noises.push({ x: 8.5, y: 9.5 - 1, r: 12, t: 30 });
    const d0 = dist(s.zombies[0], { x: 8.5, y: 8.5 });
    run(s, 2);
    expect(s.zombies[0].mode).not.toBe('idle');
    expect(dist(s.zombies[0], { x: 8.5, y: 8.5 })).toBeLessThan(d0);
  });
  it('sees the player, chases, then gives up at the last-seen spot', () => {
    const s = fresh();
    spawnZombie(s, 8.5, 4.5);
    step(s, map, idle);
    expect(s.zombies[0].mode).not.toBe('chase'); // it takes a moment to make out a figure standing still five tiles off
    run(s, 3);
    expect(s.zombies[0].mode).toBe('chase');
    // player vanishes behind a wall out of sight: teleport inside building (2,2) interior
    s.player.x = 4.5; s.player.y = 3.5;
    run(s, 0.1);
    expect(['search', 'investigate', 'chase']).toContain(s.zombies[0].mode);
    run(s, 25);
    expect(s.zombies[0].mode).not.toBe('chase');
  });
});

describe('combat', () => {
  it('kills a zombie in range and ignores one out of range', () => {
    const s = fresh();
    spawnZombie(s, 9.5, 9.5);
    spawnZombie(s, 20.5, 9.5);
    s.zombies.forEach((z) => (z.hp = 1));
    step(s, map, { ...idle, attack: true });
    expect(s.zombies.length).toBe(2); // the swing is winding up
    run(s, 0.4);
    expect(s.zombies.length).toBe(1);
    expect(s.zombies[0].x).toBeGreaterThan(15);
    expect(s.kills).toBe(1);
  });
  it('zombie contact hurts with invulnerability window', () => {
    const s = fresh();
    spawnZombie(s, 8.5, 9.9);
    run(s, 0.6);
    expect(s.player.hp).toBeCloseTo(TUNING.playerMaxHp - TUNING.zombieDmg, 0); // plus a little bleeding
  });
  it('pistol uses ammo; no ammo falls back', () => {
    const s = fresh();
    s.inv.pistol = 1; s.inv.ammo = 1; s.player.mag = 0; equip(s, 'pistol');
    spawnZombie(s, 12.5, 9.5); s.zombies[0].hp = 1;
    step(s, map, { ...idle, attack: true }); // an empty magazine: reload first
    expect(s.player.act?.kind).toBe('reload');
    run(s, 2); expect(s.inv.ammo).toBe(0); expect(s.player.mag).toBe(1);
    s.rng = 1; for (let i = 0; i < 30 && s.zombies.length; i++) step(s, map, { ...idle, attack: true });
    expect(s.player.mag).toBe(0);
    step(s, map, { ...idle, attack: true }); run(s, 0.5);
    expect(s.weapon).not.toBe('pistol'); // nothing left: back to a melee weapon
  });
});

describe('loot and survival', () => {
  it('looting moves items to inventory and marks container looted', () => {
    const s = fresh();
    const c = s.containers[0];
    c.items = { bandage: 2 };
    s.player.x = c.x; s.player.y = c.y;
    step(s, map, { ...idle, interact: true });
    expect(s.player.act?.kind).toBe('search'); expect(c.looted).toBe(false); // a short search first
    run(s, TUNING.searchSecs * 1.6);
    expect(c.looted).toBe(true);
    expect(s.inv.bandage).toBe(2);
  });
  it('using items restores stats', () => {
    const s = fresh();
    s.player.hunger = 10; s.player.hp = 50;
    useItem(s, 'canned');
    expect(s.player.hunger).toBe(45);
    s.inv.bandage = 1; useItem(s, 'bandage');
    expect(s.player.hp).toBe(85);
  });
  it('zero hunger drains health and ends in death', () => {
    const s = fresh();
    s.player.hunger = 0;
    run(s, 100);
    expect(s.dead).toBe(true);
  });
  it('is reproducible and round-trips through save', () => {
    const a = createState(map, 7), b = createState(map, 7);
    expect(serialize(a)).toBe(serialize(b));
    const back = deserialize(serialize(a))!;
    expect(serialize(back)).toBe(serialize(a));
    expect(deserialize('{"version":999}')).toBeNull();
  });
});

describe('walls and noise', () => {
  it('melee cannot hit through a wall', () => {
    const s = fresh();
    s.player.x = 1.5; s.player.y = 4.5;
    spawnZombie(s, 3.5, 4.5); // inside building (2,2), behind its west wall
    s.zombies[0].hp = 1;
    step(s, map, { ...idle, attack: true });
    expect(s.zombies.length).toBe(1);
  });
  it('a zombie behind a wall hears running but not sneaking', () => {
    const hearing = (mag: number) => {
      const s = fresh();
      s.player.x = 6.5; s.player.y = 9.5;
      spawnZombie(s, 6.5, 4.5); // inside building (2,2), wall between (6,6)
      s.zombies[0].timer = 100;
      step(s, map, { mx: 0, my: mag, attack: false, interact: false });
      return s.zombies[0].mode;
    };
    expect(hearing(1)).toBe('investigate');
    expect(hearing(0.4)).toBe('idle');
  });
});

describe('zombie lunge windup', () => {
  it('lands if the player stays, misses if they step out of range', () => {
    const stay = fresh();
    spawnZombie(stay, 8.5, 9.9);
    run(stay, 0.2);
    expect(stay.zombies[0].wind).toBeGreaterThan(0);
    expect(stay.player.hp).toBe(TUNING.playerMaxHp); // telegraphed: no damage during windup
    run(stay, 0.3);
    expect(stay.player.hp).toBeCloseTo(TUNING.playerMaxHp - TUNING.zombieDmg, 0);
    const dodge = fresh();
    spawnZombie(dodge, 8.5, 9.9);
    run(dodge, 0.1);
    dodge.player.x = 8.5; dodge.player.y = 6.5; // step well out of reach mid-windup
    run(dodge, 0.4);
    expect(dodge.player.hp).toBe(TUNING.playerMaxHp);
  });
});

describe('horde steering', () => {
  it('fans out around the player instead of queueing and stacking', () => {
    const s = fresh(); s.player.hp = 1e6; // observe positions, not the fight
    for (let i = 0; i < 10; i++) spawnZombie(s, 8.5, 1.5 + i * 0.35); // a single-file line to the north
    run(s, 8);
    const near = s.zombies.filter((z) => dist(z, s.player) < 2.2);
    expect(near.length).toBeGreaterThanOrEqual(8);
    let minD = 9; for (const a of s.zombies) for (const b of s.zombies) if (a !== b) minD = Math.min(minD, dist(a, b));
    expect(minD).toBeGreaterThan(0.25); // crowded on the ring, never on one point
    const sectors = new Set(near.map((z) => Math.floor(((Math.atan2(z.y - s.player.y, z.x - s.player.x) + Math.PI) / (2 * Math.PI)) * 6)));
    expect(sectors.size).toBeGreaterThanOrEqual(3);
  });
});

describe('horde still fights', () => {
  it('lands hits on an exposed player', () => {
    const s = fresh();
    for (let i = 0; i < 6; i++) spawnZombie(s, 8.5, 3 + i * 0.4);
    run(s, 6);
    expect(s.player.hp).toBeLessThan(TUNING.playerMaxHp);
  });
  it('reaches a player standing in a doorway from outside (slots never sit behind walls)', () => {
    const s = fresh(); const b = map.buildings[0]; // building at (2,2): door on the south wall at (b.x+2, b.y+4)
    s.player.x = b.x + 2.5; s.player.y = b.y + 3.5; // just inside the door
    for (let i = 0; i < 4; i++) spawnZombie(s, b.x + 2.5, b.y + 7 + i * 0.5);
    run(s, 8);
    expect(s.zombies.filter((z) => dist(z, s.player) < 1.5).length).toBeGreaterThanOrEqual(1);
  });
});

describe('reaching for things', () => {
  it('turns to face the container it starts searching, and never searches one behind a wall', () => {
    const s = fresh(); s.player.fx = -1; s.player.fy = 0;
    s.containers = [{ id: 77, x: 9.5, y: 10.3, items: { canned: 1 }, looted: false } as GameState['containers'][number]];
    step(s, map, { ...idle, interact: true });
    expect(s.player.act?.label).toMatch(/Search/i);
    expect(s.player.fx).toBeGreaterThan(0.6); expect(s.player.fy).toBeGreaterThan(0.4);
    // the same container, now on the far side of a wall from where the player stands
    let wall: [number, number] | null = null;
    for (let y = 2; y < map.size - 2 && !wall; y++) for (let x = 2; x < map.size - 2; x++) if (!losClear(map, x + 0.5, y + 0.5, x + 1.5, y + 0.5) && map.tiles[y * map.size + x] !== 3 && map.tiles[y * map.size + x + 2] !== 3) { wall = [x, y]; break; }
    const t = fresh(); t.player.x = wall![0] + 0.85; t.player.y = wall![1] + 0.5; // against the wall tile wall[0]+1
    t.containers = [{ id: 78, x: wall![0] + 2.15, y: wall![1] + 0.5, items: { canned: 1 }, looted: false } as GameState['containers'][number]]; // 1.3 away: in reach, but through the wall
    expect(Math.hypot(t.containers[0].x - t.player.x, t.containers[0].y - t.player.y)).toBeLessThan(1.4);
    step(t, map, { ...idle, interact: true });
    expect(t.player.act).toBeUndefined();
  });
});

