import { describe, expect, it } from 'vitest';
import { CATALOG, DEFAULT_APPEARANCE, layerStack, randomAppearance, type Appearance, type Sex } from '../src/sim/appearance';
import { heldFrame, weaponLayerId } from '../src/anim/layered';
import { Interp } from '../src/interp';
import { loadSave, serialize, createState } from '../src/sim/state';
import { generateMap } from '../src/sim/map';

// vite's glob (no node typings needed): the JSON atlases are read, the PNGs only have to exist
const JSONS = import.meta.glob<{ frames: Record<string, unknown> }>('../public/chars/*.json', { eager: true, import: 'default' });
const PNGS = new Set(Object.keys(import.meta.glob('../public/chars/*.png', { query: '?url', import: 'default' })));
const hasJson = (id: string) => `../public/chars/${id}.json` in JSONS, hasPng = (id: string) => PNGS.has(`../public/chars/${id}.png`);
const frames = (id: string): string[] => Object.keys(JSONS[`../public/chars/${id}.json`].frames);

/** Every look the creator can build, one option at a time (layers are independent, so this covers every layer file). */
function everyOption(sex: Sex): Appearance[] {
  const base: Appearance = { ...DEFAULT_APPEARANCE, sex };
  const out: Appearance[] = [base];
  for (const hair of CATALOG.hair[sex]) out.push({ ...base, hair });
  if (sex === 'm') for (const beard of CATALOG.beard) out.push({ ...base, beard });
  for (const top of CATALOG.top) out.push({ ...base, top });
  for (const pants of CATALOG.pants) if (sex === 'f' || pants !== 'skirt') out.push({ ...base, pants });
  for (const shoes of CATALOG.shoes) out.push({ ...base, shoes });
  for (const hat of CATALOG.hat) out.push({ ...base, hat });
  for (const glasses of CATALOG.glasses) out.push({ ...base, glasses });
  for (const outer of CATALOG.outer) out.push({ ...base, outer });
  out.push({ ...base, pack: true });
  return out;
}

describe('layered survivor atlases', () => {
  for (const sex of ['m', 'f'] as const) {
    it(`every ${sex} creator option has an atlas with the same frames as the body`, () => {
      const body = frames(`L_${sex}_body`).sort();
      expect(body.length).toBeGreaterThan(100);
      const ids = new Set<string>([weaponLayerId({ ...DEFAULT_APPEARANCE, sex })]);
      for (const a of everyOption(sex)) for (const l of layerStack(a)) ids.add(l.id);
      for (const id of ids) {
        expect(hasPng(id), `${id}.png`).toBe(true);
        expect(hasJson(id), `${id}.json`).toBe(true);
        if (!id.endsWith('_weapon')) expect(frames(id).sort(), id).toEqual(body); // all layers share frame names, so one pose picks one frame from each
      }
    });
    it(`the ${sex} weapon layer holds the swing, aim, fire and bat/pistol idle, walk and hit frames`, () => {
      const w = new Set(frames(`L_${sex}_weapon`)), body = frames(`L_${sex}_body`);
      for (const n of body) {
        if (n.startsWith('swing_') || n.startsWith('aim_') || n.startsWith('fire_')) continue;
        if (n.startsWith('idle_') || n.startsWith('walk_') || n.startsWith('hit_')) { expect(w.has(`bat_${n}`), `bat_${n}`).toBe(true); expect(w.has(`pistol_${n}`), `pistol_${n}`).toBe(true); }
      }
      for (const n of body.filter((x) => x.startsWith('swing_'))) expect(w.has(n), n).toBe(true);
      for (const n of body.filter((x) => x.startsWith('aim_') || x.startsWith('fire_'))) expect(w.has(n), n).toBe(true);
    });
  }
  it('random looks never ask for a missing atlas', () => {
    let n = 7; const r = () => ((n = (n * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 300; i++) for (const l of layerStack(randomAppearance(r))) { expect(hasPng(l.id), l.id).toBe(true); expect(hasJson(l.id), l.id).toBe(true); }
  });
});

describe('held weapon frames', () => {
  it('draws the bat only for a bat swing: a bare-fisted punch shows no weapon', () => {
    expect(heldFrame('swing', 'bat', 'swing_E_02')).toBe('swing_E_02');
    expect(heldFrame('swing', 'none', 'swing_E_02')).toBeNull();
    expect(heldFrame('swing', 'pistol', 'swing_E_02')).toBeNull();
  });
  it('draws the pistol for aim and fire only', () => {
    expect(heldFrame('aim', 'pistol', 'aim_S_00')).toBe('aim_S_00');
    expect(heldFrame('fire', 'pistol', 'fire_S_00')).toBe('fire_S_00');
    expect(heldFrame('aim', 'none', 'aim_S_00')).toBeNull();
  });
  it('uses the per-weapon set for idle, walk and hit, and nothing for other clips or no weapon', () => {
    expect(heldFrame('walk', 'bat', 'walk_N_03')).toBe('bat_walk_N_03');
    expect(heldFrame('idle', 'pistol', 'idle_S_00')).toBe('pistol_idle_S_00');
    expect(heldFrame('idle', 'none', 'idle_S_00')).toBeNull();
    expect(heldFrame('death', 'bat', 'death_S_00')).toBeNull();
  });
});

describe('render interpolation', () => {
  it('blends survivors (NPCs) like everything else that moves, and forgets the ones that left', () => {
    const s = createState(generateMap(), 3);
    s.npcs = [{ id: 9, x: 10, y: 10 } as never];
    const ip = new Interp(); ip.snap(s);
    s.npcs[0].x = 10.5; ip.alpha = 0.5;
    expect(ip.at('n9', s.npcs[0]).x).toBeCloseTo(10.25);
    s.npcs = []; for (let i = 0; i < 100; i++) { s.zombies = []; ip.snap(s); }
    expect(ip.at('n9', { x: 99, y: 99 })).toEqual({ x: 99, y: 99 });
  });
});

describe('saves', () => {
  it('repair a saved look that names layers which do not exist', () => {
    const s = createState(generateMap(), 4); s.player.app = { ...DEFAULT_APPEARANCE, hair: 'zzz', top: 'nope', skin: -3 } as never;
    const r = loadSave(serialize(s));
    expect(r.state?.player.app?.hair).toBe('short'); expect(r.state?.player.app?.top).toBe(DEFAULT_APPEARANCE.top); expect(r.state?.player.app?.skin).toBe(0);
  });
});
