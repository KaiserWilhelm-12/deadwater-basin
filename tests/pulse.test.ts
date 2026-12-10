import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { createState, GameEvent } from '../src/sim/state';
import { step } from '../src/sim/step';
import { TUNING } from '../src/sim/items';

describe('noise pulses for audio', () => {
  it('a running generator emits a pulse every genNoiseEvery seconds', () => {
    const map = generateMap(), s = createState(map, 3); s.zombies = [];
    s.generators.push({ id: 99, x: s.player.x + 3, y: s.player.y, fuel: 100, on: true, t: 0 });
    const pulses: GameEvent[] = [];
    for (let i = 0; i < (TUNING.genNoiseEvery * 2.2) / TUNING.dt; i++) pulses.push(...step(s, map, { mx: 0, my: 0, attack: false, interact: false }).filter((e) => e.t === 'pulse'));
    expect(pulses.length).toBe(3);
    expect(pulses[0]).toMatchObject({ kind: 'gen' });
  });
});
