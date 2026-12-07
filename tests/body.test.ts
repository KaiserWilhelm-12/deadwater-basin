import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { createState } from '../src/sim/state';
import { step, StepInput, useItem } from '../src/sim/step';
import { woundFromHit } from '../src/sim/body';
import { TUNING } from '../src/sim/items';

const map = generateMap();
const idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
const fresh = () => { const s = createState(map, 7); s.zombies = []; s.player.x = 8.5; s.player.y = 9.5; return s; };

describe('body and items', () => {
  it('hits cause wounds and a bandage treats one', () => {
    const s = fresh();
    for (let i = 0; i < 20; i++) woundFromHit(s, []);
    expect(s.player.wounds.length).toBeGreaterThan(0);
    s.inv.bandage = 2;
    useItem(s, 'bandage', map);
    expect(s.inv.bandage).toBe(1);
  });
  it('sim stays finite with wounds over 10 seconds', () => {
    const s = fresh();
    for (let i = 0; i < 20; i++) woundFromHit(s, []);
    for (let i = 0; i < 10 / TUNING.dt; i++) step(s, map, idle);
    expect(Number.isFinite(s.player.hp)).toBe(true);
  });
});

import { loadSave, serialize, SAVE_VERSION } from '../src/sim/state';
describe('saves', () => {
  it('round trips, migrates an old version, and returns corrupt text as a backup', () => {
    const s = fresh();
    expect(loadSave(serialize(s)).state?.player.x).toBe(s.player.x);
    const old = JSON.parse(serialize(s)); old.version = 1; delete old.fires; delete old.cond;
    const m = loadSave(JSON.stringify(old)).state!;
    expect(m.version).toBe(SAVE_VERSION); expect(m.fires).toEqual([]);
    expect(loadSave('{not json').backup).toBe('{not json');
    expect(loadSave(JSON.stringify({ ...JSON.parse(serialize(s)), version: SAVE_VERSION + 5 })).state).toBeNull();
  });
});

import { Tile } from '../src/sim/map';
import { doorOf } from '../src/sim/base';
describe('doors', () => {
  it('can be shut and reopened with the action button', () => {
    const s = fresh(); const b = map.buildings[0], d = doorOf(b);
    s.player.x = d.cx; s.player.y = d.cy + 1.2; s.player.fx = 0; s.player.fy = -1;
    step(s, map, { ...idle, interact: true });
    expect(s.barricades.some((x) => x.door)).toBe(true);
    expect(map.tiles[d.ty * map.size + d.tx]).toBe(Tile.Obstacle);
    step(s, map, { ...idle, interact: true });
    expect(s.barricades.length).toBe(0);
    expect(map.tiles[d.ty * map.size + d.tx]).toBe(Tile.Floor);
  });
});

describe('windows', () => {
  it('is solid until smashed, then passable', async () => {
    const { isBlocked, setTile } = await import('../src/sim/map');
    const { Tile } = await import('../src/sim/map');
    const m = generateMap(); setTile(m, 20, 20, Tile.Window);
    expect(isBlocked(m, 20.5, 20.5)).toBe(true);
    setTile(m, 20, 20, Tile.Floor);
    expect(isBlocked(m, 20.5, 20.5)).toBe(false);
  });
});

import { craft } from '../src/sim/craft';
import { tickHome, seasonOf } from '../src/sim/homestead';
describe('homestead', () => {
  it('places a campfire, lights it, cooks, and a plot ripens and harvests', () => {
    const s = fresh(); s.player.x = 8.5; s.player.y = 9.5; s.player.fx = 0; s.player.fy = 1;
    s.inv.campfire = 1; s.inv.wood = 3; s.inv.fish = 1; s.inv.pot = 1;
    useItem(s, 'campfire', map);
    expect(s.fires.length).toBe(1);
    const f = s.fires[0]; s.player.x = f.x; s.player.y = f.y - 1;
    step(s, map, { ...idle, interact: true });
    expect(f.lit).toBe(true);
    expect(craft(s, 'grilled').length).toBeGreaterThan(0);
    expect(s.inv.grilled).toBe(1);
    // plot
    s.plots.push({ id: 99, x: s.player.x + 6, y: s.player.y, crop: 'tomato', grown: 0, watered: 0 });
    s.time = 0; // spring
    for (let i = 0; i < 2200 / TUNING.dt / 10; i++) tickHome(s, TUNING.dt * 10, []);
    expect(s.plots[0].grown).toBeGreaterThan(1100);
    s.player.x = s.plots[0].x; s.player.y = s.plots[0].y - 1;
    step(s, map, { ...idle, interact: true });
    expect(s.inv.tomato ?? 0).toBeGreaterThan(0);
    expect(seasonOf(s)).toBe(0);
  });
  it('a campfire needs to be lit to cook', () => {
    const s = fresh(); s.inv.fish = 1;
    expect(craft(s, 'grilled')).toEqual([{ t: 'msg', text: 'Cannot make that: needs a lit fire' }]);
  });
});

import { airTemp, skyAt, tickWeather } from '../src/sim/weather';
describe('weather', () => {
  it('is deterministic, winter is colder than summer, and cold outdoors drains warmth but a fire restores it', () => {
    const a = fresh(), b = fresh();
    for (const t of [0, 5000, 90000]) { a.time = t; b.time = t; expect(skyAt(a)).toBe(skyAt(b)); }
    a.time = 8 * 2880 * 7 / 7 * 3 + 100; // winter, day 21+
    const winter = airTemp(a); a.time = 2880 * 7 + 100; const summer = airTemp(a);
    expect(winter).toBeLessThan(summer);
    a.time = 2880 * 21 + 100; a.player.warmth = 100;
    for (let i = 0; i < 300; i++) tickWeather(a, map, 1, []);
    expect(a.player.warmth!).toBeLessThan(100);
    a.fires.push({ id: 5, x: a.player.x + 1, y: a.player.y, fuel: 500, lit: true });
    const cold = a.player.warmth!; for (let i = 0; i < 60; i++) tickWeather(a, map, 1, []);
    expect(a.player.warmth!).toBeGreaterThan(cold);
  });
});

describe('construction', () => {
  it('builds a wall that blocks, and takes it down again for planks', () => {
    const s = fresh(); s.player.x = 8.5; s.player.y = 9.5; s.player.fx = 1; s.player.fy = 0; s.inv.wallkit = 1; s.inv.planks = 0;
    useItem(s, 'wallkit', map);
    expect(s.barricades.some((b) => b.wall)).toBe(true);
    const w = s.barricades[0]; expect(map.tiles[Math.floor(w.y) * map.size + Math.floor(w.x)]).toBe(Tile.Obstacle);
    s.player.x = w.x - 1.2; s.player.y = w.y;
    step(s, map, { ...idle, interact: true });
    expect(s.barricades.length).toBe(0); expect(s.inv.planks).toBe(2);
    expect(map.tiles[Math.floor(w.y) * map.size + Math.floor(w.x)]).not.toBe(Tile.Obstacle);
  });
});

import { powerOn, waterOn, tickUtilities } from '../src/sim/utilities';
import { crateNear, crateMove } from '../src/sim/homestead';
describe('vehicles and utilities', () => {
  it('a repair kit restores a damaged car, and the trunk stores items', () => {
    const s = fresh(); const car: import('../src/sim/state').Car = { id: 77, x: 9.5, y: 9.5, fx: 1, fy: 0, fuel: 100, speed: 0, noiseT: 0, hp: 20 };
    s.cars.push(car); s.player.x = 9.5; s.player.y = 11; s.inv.repair = 1;
    useItem(s, 'repair', map);
    expect(car.hp).toBeGreaterThan(50); expect(s.inv.repair).toBe(0);
    s.inv.canned = 2; const c = crateNear(s)!; expect(c.kind).toBe('trunk');
    crateMove(s, c.id, 'canned', true);
    expect(car.trunk?.canned).toBe(1); expect(s.inv.canned).toBe(1);
  });
  it('the grid fails on schedule and is announced once', () => {
    const s = fresh(); expect(powerOn(s)).toBe(true);
    s.time = 5 * 2880; const ev: { t: string }[] = []; tickUtilities(s, ev as never); tickUtilities(s, ev as never);
    expect(powerOn(s)).toBe(false); expect(waterOn(s)).toBe(true); expect(ev.length).toBe(1);
  });
});
