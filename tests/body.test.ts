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
