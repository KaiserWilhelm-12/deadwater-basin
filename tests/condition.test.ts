import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { createState, deserialize, GameState, serialize } from '../src/sim/state';
import { capacity, step, StepInput } from '../src/sim/step';
import { TUNING } from '../src/sim/items';
import { skyAt, tickWeather } from '../src/sim/weather';

const map = generateMap();
const idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
/** The player out on the open road crossing under the given sky (whole days are skipped until it comes up). */
const out = (sky: 'clear' | 'rain' = 'clear'): GameState => {
  const s = createState(map, 42);
  s.zombies = []; s.player.x = 8.5; s.player.y = 9.5;
  for (let d = 0; d < 300 && skyAt(s) !== sky; d++) s.time += TUNING.dayLength;
  expect(skyAt(s)).toBe(sky);
  return s;
};
const weather = (s: GameState, secs: number) => { for (let i = 0; i < secs; i++) tickWeather(s, map, 1, []); };

describe('wet clothes', () => {
  it('soak through in rain outdoors and dry out again under a roof', () => {
    const s = out('rain');
    weather(s, 60);
    const soaked = s.player.wet ?? 0;
    expect(soaked).toBeGreaterThan(0.4);
    s.player.driving = 1; // any shelter: a car roof counts
    weather(s, 60);
    expect(s.player.wet!).toBeLessThan(soaked);
  });

  it('chill a wet body faster than a dry one in the same weather', () => {
    const dry = out('rain'), wet = out('rain');
    wet.player.wet = 1; dry.player.warmth = wet.player.warmth = 100;
    dry.player.driving = wet.player.driving = 0;
    tickWeather(dry, map, 1, []); tickWeather(wet, map, 1, []); // one second: the dry one has barely started to soak
    expect(100 - wet.player.warmth!).toBeGreaterThan(100 - dry.player.warmth!);
  });

  it('come through a save', () => {
    const s = out(); s.player.wet = 0.6;
    expect(deserialize(serialize(s))!.player.wet).toBe(0.6);
  });

  it('start dry in an old save that has no wetness yet', () => {
    const s = out(); delete s.player.wet;
    const back = deserialize(serialize(s))!;
    weather(back, 1);
    expect(back.player.wet ?? 0).toBe(0);
  });
});

describe('a heavy pack', () => {
  const sprint = (s: GameState, secs: number) => { for (let i = 0; i < secs / TUNING.dt; i++) step(s, map, { ...idle, mx: 1, my: 0 }); }; // full stick is a sprint
  it('winds you faster when you carry more than you can', () => {
    const light = out(), heavy = out();
    heavy.inv.planks = Math.ceil(capacity(heavy)); // planks weigh 1.5 kg: half again over capacity
    sprint(light, 2); sprint(heavy, 2);
    expect(heavy.player.stamina!).toBeLessThan(light.player.stamina!);
  });
});
