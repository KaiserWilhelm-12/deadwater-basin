import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { losClear } from '../src/sim/path';
import { createState, deserialize, GameState, serialize, spawnZombie } from '../src/sim/state';
import { step, StepInput } from '../src/sim/step';
import { TUNING } from '../src/sim/items';
import { fogAt, skyAt } from '../src/sim/weather';
import { sightGain } from '../src/sim/zombie';

const map = generateMap();
const idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
/** A daytime state on the open road crossing with the given sky (whole days are skipped until it comes up). */
const fresh = (sky: 'clear' | 'rain' = 'clear'): GameState => {
  const s = createState(map, 42);
  s.zombies = []; s.player.x = 8.5; s.player.y = 9.5;
  for (let d = 0; d < 200 && skyAt(s) !== sky; d++) s.time += TUNING.dayLength;
  expect(skyAt(s)).toBe(sky);
  return s;
};
const run = (s: GameState, secs: number, input = idle) => { for (let i = 0; i < secs / TUNING.dt; i++) step(s, map, input); };
/** Seconds until the first infected gives chase (or `cap` if it never does). */
const timeToChase = (s: GameState, input: StepInput, cap = 15) => { for (let t = 0; t < cap; t += TUNING.dt) { step(s, map, input); if (s.zombies[0].mode === 'chase') return t; } return cap; };

describe('infected sight builds awareness', () => {
  it('is quick up close and slow at the edge of sight, quicker for a moving figure than a still one', () => {
    expect(sightGain(1, 14, 0)).toBe(Infinity);
    expect(sightGain(4, 14, 0.6)).toBeGreaterThan(sightGain(11, 14, 0.6) * 3);
    expect(sightGain(8, 14, 0.6)).toBeGreaterThan(sightGain(8, 14, 0.3));
    expect(sightGain(8, 14, 0.3)).toBeGreaterThan(sightGain(8, 14, 0));
  });
  it('a far infected glimpses, comes closer to look, and only then gives chase', () => {
    const s = fresh();
    spawnZombie(s, 8.5 + 9, 9.5); expect(losClear(map, 17.5, 9.5, 8.5, 9.5)).toBe(true);
    s.zombies[0].timer = 100;
    run(s, 0.5);
    expect(s.zombies[0].mode).toBe('idle'); // not yet made out
    const modes = new Set<string>();
    for (let t = 0; t < 10; t += TUNING.dt) { step(s, map, idle); modes.add(s.zombies[0].mode); if (s.zombies[0].mode === 'chase') break; }
    expect(modes.has('investigate')).toBe(true);
    expect(modes.has('chase')).toBe(true);
  });
  it('rain hides a still figure for longer', () => {
    const at = (sky: 'clear' | 'rain') => { const s = fresh(sky); spawnZombie(s, 8.5 + 8, 9.5); s.zombies[0].timer = 100; return timeToChase(s, idle); };
    expect(at('rain')).toBeGreaterThan(at('clear'));
  });
});

describe('infected hearing', () => {
  it('walks toward where a distant sound came from, not onto its exact spot', () => {
    const s = fresh();
    s.player.x = 40.5; s.player.y = 40.5; // far away and silent
    spawnZombie(s, 8.5, 9.5);
    s.noises.push({ x: 8.5 + 14, y: 9.5, r: 20, t: 0.2 });
    step(s, map, idle);
    const z = s.zombies[0];
    expect(z.mode).toBe('investigate');
    const off = Math.hypot(z.tx - 22.5, z.ty - 9.5);
    expect(off).toBeGreaterThan(0.5); // a direction and rough distance
    expect(off).toBeLessThanOrEqual(14 * 0.25 + 1e-9);
  });
  it('keeps to a fresh lead instead of switching to every quieter sound', () => {
    const s = fresh();
    s.player.x = 40.5; s.player.y = 40.5;
    spawnZombie(s, 8.5, 9.5);
    s.noises.push({ x: 14.5, y: 9.5, r: 20, t: 0.1 });
    step(s, map, idle);
    const z = s.zombies[0], tx = z.tx, ty = z.ty;
    s.noises.push({ x: 8.5, y: 13.5, r: 9, t: 0.1 }); // quieter, from elsewhere
    step(s, map, idle);
    expect([z.tx, z.ty]).toEqual([tx, ty]);
  });
  it('rain masks a sound it would hear in the dry', () => {
    const heard = (sky: 'clear' | 'rain') => { const s = fresh(sky); s.player.x = 40.5; s.player.y = 40.5; spawnZombie(s, 8.5, 9.5); s.zombies[0].timer = 100; s.noises.push({ x: 8.5 + 9, y: 9.5, r: 11, t: 0.1 }); step(s, map, idle); return s.zombies[0].mode; };
    expect(heard('clear')).toBe('investigate');
    expect(heard('rain')).toBe('idle');
  });
});

describe('infected searching', () => {
  it('after losing the player it checks the last spot and around it, then goes back to wandering', () => {
    const s = fresh();
    spawnZombie(s, 8.5, 4.5);
    run(s, 3);
    expect(s.zombies[0].mode).toBe('chase');
    s.player.x = 40.5; s.player.y = 40.5; // gone: out of sight and out of earshot
    const spots = new Set<string>();
    let t = 0;
    for (; t < 40 && s.zombies[0].mode !== 'idle'; t += TUNING.dt) { step(s, map, idle); if (s.zombies[0].mode === 'search') spots.add(`${s.zombies[0].tx.toFixed(2)},${s.zombies[0].ty.toFixed(2)}`); }
    expect(spots.size).toBeGreaterThanOrEqual(2); // more than just the last-seen spot
    expect(s.zombies[0].mode).toBe('idle');
    expect(t).toBeLessThan(30); // gives up within a bounded time
  });
  it('does not track a silent player it cannot see', () => {
    const s = fresh();
    s.player.x = 4.5; s.player.y = 3.5; // inside building (2,2)
    spawnZombie(s, 8.5, 9.5); s.zombies[0].timer = 100;
    run(s, 10);
    expect(s.zombies[0].mode).toBe('idle');
  });
});

describe('infected memory in saves', () => {
  it('keeps awareness and an unfinished search through save and load', () => {
    const s = fresh();
    spawnZombie(s, 8.5, 4.5);
    Object.assign(s.zombies[0], { mode: 'search', aware: 0.7, sk: 2, lx: 9.5, ly: 6.5, hs: 4 });
    const z = deserialize(serialize(s))!.zombies[0];
    expect([z.mode, z.aware, z.sk, z.lx, z.ly, z.hs]).toEqual(['search', 0.7, 2, 9.5, 6.5, 4]);
  });
});

describe('morning fog', () => {
  it('comes on some mornings only, burns off by midday, and is the same every run', () => {
    const s = createState(map, 42); let foggy = 0;
    for (let d = 0; d < 120; d++) {
      s.time = d * TUNING.dayLength + 10; const f = fogAt(s); if (f > 0) foggy++;
      expect(fogAt(s)).toBe(f);
      s.time = d * TUNING.dayLength + TUNING.dayLength * 0.3; expect(fogAt(s)).toBe(0); // past the morning block
    }
    expect(foggy).toBeGreaterThan(5); expect(foggy).toBeLessThan(80);
  });

  it('lets a figure get much closer before the infected see it', () => {
    const s = createState(map, 42), clearAt = createState(map, 42);
    let day = 0; while (day < 400) { s.time = day * TUNING.dayLength + 10; if (fogAt(s) > 0.9 && skyAt(s) !== 'rain') break; day++; }
    expect(fogAt(s)).toBeGreaterThan(0.9);
    let cd = 0; while (cd < 400) { clearAt.time = cd * TUNING.dayLength + 10; if (fogAt(clearAt) === 0 && skyAt(clearAt) === skyAt(s)) break; cd++; }
    for (const t of [s, clearAt]) { t.zombies = []; t.player.x = 8.5; t.player.y = 9.5; spawnZombie(t, 8.5 + 9, 9.5); }
    const chaseIn = (t: GameState) => timeToChase(t, idle, 8);
    expect(chaseIn(s)).toBeGreaterThan(chaseIn(clearAt));
  });
});

