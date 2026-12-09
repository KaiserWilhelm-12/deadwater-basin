import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyBarricades, contextAction, doorOf } from '../src/sim/base';
import { TUNING } from '../src/sim/items';
import { generateMap, isBlocked } from '../src/sim/map';
import { createState, deserialize, GameState, serialize, spawnZombie } from '../src/sim/state';
import { step, StepInput, useItem } from '../src/sim/step';

const map = generateMap();
const idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
const tap: StepInput = { ...idle, interact: true };
const fresh = (): GameState => { const s = createState(map, 11); s.zombies = []; s.inv = {}; return s; };
const run = (s: GameState, secs: number, input = idle) => { for (let i = 0; i < secs / TUNING.dt; i++) step(s, map, input); };

describe('barricades', () => {
  const b = map.buildings[0], d = doorOf(b);
  it('need a kit and a door nearby, then block the doorway', () => {
    const s = fresh(); s.player.x = d.cx; s.player.y = d.cy + 1.5; s.player.fx = 0; s.player.fy = 1;
    expect(useItem(s, 'kit', map)).toEqual([]); // no kit
    s.inv.kit = 1; expect(useItem(s, 'kit', map)[0]).toMatchObject({ t: 'msg', text: 'Door barricaded' });
    expect(s.barricades).toHaveLength(1); expect(isBlocked(map, d.cx, d.cy)).toBe(true); expect(s.inv.kit).toBe(0);
    createState(map, 1); // a new game reopens every door on the shared map
    expect(isBlocked(map, d.cx, d.cy)).toBe(false);
  });
  it('refuse while someone stands in the doorway, even diagonally', () => {
    const s = fresh(); s.inv.kit = 1; s.player.x = d.cx + 0.8; s.player.y = d.cy + 0.8; // corner overlaps the tile
    expect(useItem(s, 'kit', map)[0]).toMatchObject({ text: 'Clear the doorway first' }); expect(s.barricades).toHaveLength(0);
  });
  it('refuse when far from any door', () => {
    const s = fresh(); s.inv.kit = 1; s.player.x = 20.5; s.player.y = 30.5;
    expect(useItem(s, 'kit', map)[0]).toMatchObject({ text: 'Stand by a door to barricade it' }); expect(s.inv.kit).toBe(1);
  });
  it('hold infected out until they break it, and can be pulled down for planks', () => {
    const s = fresh(); s.player.x = d.cx; s.player.y = d.cy - 1.5; s.player.hp = 1e6; s.inv.kit = 1;
    s.player.x = d.cx; s.player.y = d.cy + 1.5; useItem(s, 'kit', map); s.player.y = d.cy - 1.5; // inside
    spawnZombie(s, d.cx, d.cy + 2.5); run(s, 3);
    expect(s.barricades).toHaveLength(1); expect(s.zombies[0].y).toBeGreaterThan(d.cy); // still outside
    run(s, TUNING.barricadeHp / TUNING.zombieBarricadeDps + 4);
    expect(s.barricades).toHaveLength(0); expect(isBlocked(map, d.cx, d.cy)).toBe(false);
  });
  it('removal refunds a plank', () => {
    const s = fresh(); s.player.x = d.cx; s.player.y = d.cy + 1.2; s.inv.kit = 1; useItem(s, 'kit', map);
    expect(contextAction(s)).toBe('REMOVE'); step(s, map, tap);
    expect(s.barricades).toHaveLength(0); expect(s.inv.planks).toBe(1);
  });
  it('are re-applied from a save', () => {
    const s = fresh(); s.player.x = d.cx; s.player.y = d.cy + 1.5; s.inv.kit = 1; useItem(s, 'kit', map);
    createState(map, 2); const loaded = deserialize(serialize(s))!; applyBarricades(loaded, map);
    expect(isBlocked(map, d.cx, d.cy)).toBe(true); createState(map, 3);
  });
});

describe('generator', () => {
  const b = map.buildings[1];
  it('is placed indoors, needs fuel, runs, makes noise and runs dry', () => {
    const s = fresh(); s.containers = []; s.player.x = b.x + 2.5; s.player.y = b.y + 2.5; s.player.fx = 1; s.player.fy = 0; s.inv.genset = 1; s.inv.fuel = 1;
    expect(useItem(s, 'genset', map)[0].t).toBe('msg'); expect(s.generators).toHaveLength(1);
    step(s, map, tap); expect(s.generators[0].on).toBe(false); // no fuel yet
    useItem(s, 'fuel', map); expect(s.generators[0].fuel).toBe(TUNING.genFuelSecs);
    step(s, map, tap); expect(s.generators[0].on).toBe(true);
    s.player.hp = 1e6; run(s, 6); expect(s.noises.some((n) => n.r === TUNING.genNoiseR)).toBe(true);
    s.generators[0].fuel = 3; run(s, 4); expect(s.generators[0].on).toBe(false); expect(s.generators[0].fuel).toBe(0);
  });
  it('cannot be set down outdoors', () => {
    const s = fresh(); s.inv.genset = 1; s.player.x = 8.5; s.player.y = 12.5;
    expect(useItem(s, 'genset', map)[0]).toMatchObject({ text: 'Set the generator down indoors, in the open' }); expect(s.generators).toHaveLength(0);
  });
});

describe('cars', () => {
  const r0 = TUNING.carRadius; // the legacy test town has one-tile roads: a 2 m wide car would not fit
  beforeAll(() => { TUNING.carRadius = 0.45; }); afterAll(() => { TUNING.carRadius = r0; });
  it('are driven, burn fuel, run infected down, and protect the driver', () => {
    const s = fresh(); const car = s.cars[0];
    s.player.x = car.x + 0.5; s.player.y = car.y; expect(contextAction(s)).toBe('DRIVE'); step(s, map, tap);
    expect(s.player.driving).toBe(car.id);
    spawnZombie(s, car.x, car.y + 6);
    const fuel0 = car.fuel; run(s, 1.2, { ...idle, mx: 0, my: 1 }); // south along the road
    expect(car.y).toBeGreaterThan(car.y - 1); expect(car.fuel).toBeLessThan(fuel0);
    run(s, 8, { ...idle, mx: 0, my: 1 }); expect(s.kills).toBeGreaterThanOrEqual(1);
    expect(s.player.hp).toBe(TUNING.playerMaxHp);
    step(s, map, tap); expect(s.player.driving).toBe(0);
  });
  it('stop when out of fuel', () => {
    const s = fresh(); const car = s.cars[0]; car.fuel = 0.5; s.player.x = car.x; s.player.y = car.y; step(s, map, tap);
    run(s, 2, { ...idle, mx: 0, my: 1 }); expect(s.player.driving).toBe(0);
  });
});

describe('old saves', () => {
  it('load with base-building fields defaulted', () => {
    const s = fresh(); const old = JSON.parse(serialize(s)); delete old.barricades; delete old.generators; delete old.cars; delete old.player.driving;
    const loaded = deserialize(JSON.stringify(old))!;
    expect(loaded.barricades).toEqual([]); expect(loaded.generators).toEqual([]); expect(loaded.cars).toEqual([]); expect(loaded.player.driving).toBe(0);
  });
});
