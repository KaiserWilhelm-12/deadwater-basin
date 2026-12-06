import { expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { createState } from '../src/sim/state';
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
