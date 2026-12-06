import { expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { doorOf } from '../src/sim/base';
import { TUNING } from '../src/sim/items';
import { createState, spawnZombie } from '../src/sim/state';
import { useItem } from '../src/sim/step';
import { step } from '../src/sim/step';

it('sim stays cheap: 60 s of play with a full horde is well under real time', () => {
  const m = generateMap(), s = createState(m, 3);
  s.player.hp = 1e9; // measure cost, not survival
  const t0 = performance.now();
  for (let i = 0; i < 3600; i++) step(s, m, { mx: Math.sin(i / 200), my: Math.cos(i / 200), attack: false, interact: false });
  const ms = performance.now() - t0;
  console.log(`3600 ticks: ${ms.toFixed(0)} ms (${(ms / 3600).toFixed(3)} ms/tick), zombies ${s.zombies.length}, hunting ${s.zombies.filter(z => z.mode !== 'idle').length}`);
  expect(ms / 3600).toBeLessThan(4); // 60 Hz tick budget is 16.6 ms; iPad ~3x slower
});

it('infected walled off by a barricade do not re-search the map every tick', () => {
  const m = generateMap(), s = createState(m, 5), b = m.buildings[0], d = doorOf(b);
  s.zombies = []; s.player.hp = 1e9; s.inv = { kit: 1 }; s.player.x = d.cx; s.player.y = d.cy + 1.5; useItem(s, 'kit', m);
  s.player.y = d.cy - 1.5; // inside, shut in
  for (let i = 0; i < 20; i++) spawnZombie(s, d.cx - 4 + (i % 8), d.cy + 3 + Math.floor(i / 8));
  for (const z of s.zombies) { z.mode = 'chase'; z.timer = 1e6; }
  s.barricades[0].hp = 1e9; // hold the line for the whole run
  const t0 = performance.now();
  for (let i = 0; i < 600; i++) step(s, m, { mx: 0, my: 0, attack: false, interact: false });
  const ms = performance.now() - t0;
  console.log(`600 ticks, 20 walled-off chasers: ${(ms / 600).toFixed(3)} ms/tick`);
  expect(ms / 600).toBeLessThan(4);
  void TUNING;
});
