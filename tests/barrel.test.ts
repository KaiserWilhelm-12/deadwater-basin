import { describe, expect, it } from 'vitest';
import { generateMap, Tile, tileAt } from '../src/sim/map';
import { createState, GameState, loadSave, serialize } from '../src/sim/state';
import { TUNING } from '../src/sim/items';
import { BARREL_CAP, skyAt, tickWeather } from '../src/sim/weather';
import { homeInteract, planHome } from '../src/sim/homestead';

const map = generateMap();
/** The player on the open road crossing under the given sky, holding a rain barrel, facing east. */
const yard = (sky: 'clear' | 'rain'): GameState => {
  const s = createState(map, 5); s.zombies = []; s.player.x = 8.5; s.player.y = 9.5; s.player.fx = 1; s.player.fy = 0; s.inv.barrel = 1;
  for (let d = 0; d < 300 && skyAt(s) !== sky; d++) s.time += TUNING.dayLength;
  expect(skyAt(s)).toBe(sky);
  return s;
};
const place = (s: GameState) => { const plan = planHome(s, map, 'barrel'); if ('err' in plan) throw new Error(plan.err); plan.apply(); return s.crates[s.crates.length - 1]; };

describe('rain barrel', () => {
  it('fills with water in the rain, up to its size, and none under a clear sky', () => {
    const wet = yard('rain'), b = place(wet);
    for (let i = 0; i < 600; i++) tickWeather(wet, map, 1, []);
    expect(b.items.water).toBe(2); // ten minutes of rain: a bottle every four
    for (let i = 0; i < 5000; i++) tickWeather(wet, map, 1, []);
    expect(b.items.water).toBe(BARREL_CAP);
    const dry = yard('clear'), d = place(dry);
    for (let i = 0; i < 600; i++) tickWeather(dry, map, 1, []);
    expect(d.items.water ?? 0).toBe(0);
  });

  it('fills a bottle straight from the barrel', () => {
    const s = yard('rain'), b = place(s); b.items.water = 2; const before = s.inv.water ?? 0;
    homeInteract(s, []);
    expect(s.inv.water).toBe(before + 1); expect(b.items.water).toBe(1);
  });

  it('will not go indoors, where no rain falls', () => {
    const s = yard('rain');
    let spot: [number, number] | null = null;
    for (let y = 1; y < map.size - 2 && !spot; y++) for (let x = 1; x < map.size - 2; x++) if (tileAt(map, x + 0.5, y + 0.5) === Tile.Floor && tileAt(map, x + 1.6, y + 0.5) === Tile.Floor) { spot = [x + 0.5, y + 0.5]; break; }
    s.player.x = spot![0]; s.player.y = spot![1];
    expect(planHome(s, map, 'barrel')).toEqual({ err: 'It needs open sky to catch rain' });
  });

  it('keeps its water and the bottle in progress through a save', () => {
    const s = yard('rain'), b = place(s); b.items.water = 3; b.fill = 0.5;
    const back = loadSave(serialize(s)).state!.crates.find((c) => c.id === b.id)!;
    expect(back).toMatchObject({ kind: 'barrel', items: { water: 3 }, fill: 0.5 });
  });
});
