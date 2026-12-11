import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { createState, deserialize, GameState, serialize, spawnZombie } from '../src/sim/state';
import { step, StepInput } from '../src/sim/step';
import { TUNING } from '../src/sim/items';
import { canCraft, craftBlock, craftCtx } from '../src/sim/craft';
import { RECIPES } from '../src/sim/items';

const map = generateMap();
const idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
const fresh = (): GameState => { const s = createState(map, 42); s.zombies = []; s.containers = []; s.player.x = 8.5; s.player.y = 9.5; s.inv = {}; return s; };
const run = (s: GameState, secs: number, input = idle) => { const ev = []; for (let i = 0; i < Math.round(secs / TUNING.dt); i++) ev.push(...step(s, map, input)); return ev; };
const cmd = (s: GameState, c: StepInput['cmd']) => step(s, map, { ...idle, cmd: c });

describe('timed actions', () => {
  it('eating takes time, uses up one item and applies its effect once, at the end', () => {
    const s = fresh(); s.inv.canned = 2; s.player.hunger = 20;
    const ev = cmd(s, { t: 'use', id: 'canned' });
    expect(ev).toContainEqual({ t: 'act', phase: 'start', kind: 'eat' });
    expect(s.inv.canned).toBe(2); // nothing used yet
    cmd(s, { t: 'use', id: 'canned' }); cmd(s, { t: 'use', id: 'canned' }); // tapping again while eating does not stack
    const done = run(s, 3.2);
    expect(done.filter((e) => e.t === 'act' && e.phase === 'done')).toHaveLength(1);
    expect(s.inv.canned).toBe(1);
    expect(s.player.hunger).toBeCloseTo(20 + 35, 0);
    expect(s.player.act).toBeUndefined();
  });

  it('stationary work stops when you move and costs nothing; eating can be done at a walk', () => {
    const s = fresh(); s.inv.bandage = 1; s.player.hp = 50;
    cmd(s, { t: 'use', id: 'bandage' }); run(s, 1);
    const ev = run(s, 0.1, { ...idle, mx: 1, my: 0 });
    expect(ev).toContainEqual({ t: 'act', phase: 'cancel', kind: 'bandage' });
    expect(s.inv.bandage).toBe(1); expect(s.player.hp).toBeLessThan(51);
    s.inv.water = 1; s.player.thirst = 10; const x0 = s.player.x;
    cmd(s, { t: 'use', id: 'water' }); run(s, 2, { ...idle, mx: 1, my: 0 });
    expect(s.inv.water).toBe(0); expect(s.player.thirst).toBeGreaterThan(45); expect(s.player.x).toBeGreaterThan(x0 + 1);
  });

  it('a hit interrupts the action', () => {
    const s = fresh(); s.inv.bandage = 1; s.player.hp = 60;
    cmd(s, { t: 'use', id: 'bandage' });
    spawnZombie(s, s.player.x + 0.5, s.player.y); const z = s.zombies[0]; z.wind = TUNING.dt * 0.5; z.mode = 'chase';
    const ev = run(s, 0.1);
    expect(ev.some((e) => e.t === 'hurt')).toBe(true);
    expect(ev).toContainEqual({ t: 'act', phase: 'cancel', kind: 'bandage' });
    expect(s.inv.bandage).toBe(1);
  });

  it('crafting consumes materials only on completion, once; materials gone mid-job means no product and no loss', () => {
    const s = fresh(); s.inv.rag = 4;
    cmd(s, { t: 'craft', id: 'bandage' });
    expect(s.inv.rag).toBe(4);
    run(s, 3.2);
    expect(s.inv).toMatchObject({ rag: 2, bandage: 1 });
    cmd(s, { t: 'craft', id: 'bandage' }); run(s, 1);
    s.inv.rag = 1; // dropped or stored halfway through
    const ev = run(s, 3);
    expect(ev).toContainEqual({ t: 'act', phase: 'cancel', kind: 'craft' });
    expect(s.inv).toMatchObject({ rag: 1, bandage: 1 });
  });

  it('"make several" repeats only while it can', () => {
    const s = fresh(); s.inv.rag = 5;
    cmd(s, { t: 'craft', id: 'bandage', n: 5 });
    run(s, 12);
    expect(s.inv).toMatchObject({ rag: 1, bandage: 2 }); expect(s.player.act).toBeUndefined();
  });

  it('reports what blocks a recipe: materials, tool, skill, station', () => {
    const s = fresh(), R = (id: string) => RECIPES.find((r) => r.id === id)!;
    expect(craftBlock({}, R('bandage'), craftCtx(s))).toBe('materials');
    expect(craftBlock({ planks: 9, nails: 9 }, R('wallkit'), craftCtx(s))).toBe('needs Hammer');
    expect(craftBlock({ planks: 9, nails: 9, hammer: 1 }, R('crate'), craftCtx(s))).toBe('needs Carpentry 1');
    expect(craftBlock({ fish: 1 }, R('grilled'), craftCtx(s))).toBe('needs a lit fire');
    expect(craftBlock({ scrap: 1, rag: 1 }, R('mend'), { ...craftCtx(s), weapon: 'fists' })).toBe('needs a melee weapon in hand');
    expect(canCraft({ rag: 2 }, R('bandage'), craftCtx(s))).toBe(true);
    s.inv = { planks: 9, nails: 9 }; const ev = cmd(s, { t: 'craft', id: 'crate' });
    expect(ev.some((e) => e.t === 'msg' && /needs Hammer/.test(e.text))).toBe(true); expect(s.player.act).toBeUndefined();
  });

  it('cooking at a lit fire makes the dish when done; a fire that goes out spoils nothing', () => {
    const s = fresh(); s.player.skills.cooking.lvl = 3; s.inv.fish = 2;
    s.fires.push({ id: 900, x: s.player.x + 1, y: s.player.y, fuel: 500, lit: true });
    cmd(s, { t: 'craft', id: 'grilled' });
    expect(s.player.act?.kind).toBe('cook');
    run(s, 6);
    expect(s.inv.grilled).toBe(1); expect(s.inv.fish).toBe(1);
    cmd(s, { t: 'craft', id: 'grilled' }); run(s, 1); s.fires[0].lit = false;
    run(s, 6);
    expect(s.inv.fish).toBe(1); expect(s.inv.grilled).toBe(1);
  });

  it('mending restores the weapon in hand', () => {
    const s = fresh(); s.inv = { bat: 1, scrap: 1, rag: 1 }; s.weapon = 'bat'; s.cond.bat = 0.3;
    cmd(s, { t: 'craft', id: 'mend' }); run(s, 7);
    expect(s.cond.bat).toBeCloseTo(0.65, 2); expect(s.inv.scrap).toBe(0);
  });

  it('a save in the middle of an action loads idle with the materials untouched', () => {
    const s = fresh(); s.inv.rag = 2;
    cmd(s, { t: 'craft', id: 'bandage' }); run(s, 1);
    const back = deserialize(serialize(s))!;
    expect(back.player.act).toBeUndefined(); expect(back.inv.rag).toBe(2); expect(back.inv.bandage ?? 0).toBe(0);
    expect(s.player.act?.kind).toBe('craft'); // the live game carries on
  });

  it('searching a container takes a moment; walking off abandons it', () => {
    const s = fresh(); s.containers.push({ id: 5, x: 8.5, y: 10.2, looted: false, items: { water: 2 } });
    step(s, map, { ...idle, interact: true }); run(s, 0.3); run(s, 0.2, { ...idle, mx: -1, my: 0 });
    expect(s.containers[0].looted).toBe(false); expect(s.inv.water ?? 0).toBe(0);
    s.player.x = 8.5; s.player.y = 9.5;
    step(s, map, { ...idle, interact: true }); run(s, 1);
    expect(s.containers[0].looted).toBe(true); expect(s.inv.water).toBe(2);
  });
});
