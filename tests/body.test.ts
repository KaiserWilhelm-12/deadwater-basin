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
