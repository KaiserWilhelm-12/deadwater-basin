import { describe, expect, it } from 'vitest';
import { canCraft, craft } from '../src/sim/craft';
import { RECIPES } from '../src/sim/items';
import { generateMap } from '../src/sim/map';
import { createState } from '../src/sim/state';

const fresh = () => { const s = createState(generateMap(), 7); s.inv = {}; return s; };

describe('crafting', () => {
  it('turns materials into supplies and consumes them', () => {
    const s = fresh(); s.inv = { rag: 5, scrap: 2 };
    expect(craft(s, 'bandage')).toHaveLength(1); expect(s.inv).toMatchObject({ rag: 3, bandage: 1 });
    expect(craft(s, 'ammo')).toEqual([{ t: 'msg', text: 'Cannot make that: needs Mechanics 1' }]); expect(s.inv).toMatchObject({ rag: 3, scrap: 2 }); // the minimum level is enforced
    s.player.skills.mechanics.lvl = 1;
    expect(craft(s, 'ammo')).toHaveLength(1); expect(s.inv).toMatchObject({ rag: 2, scrap: 0, ammo: 4 });
  });
  it('refuses when short of materials, when dead, or for an unknown recipe', () => {
    const s = fresh(); s.inv = { rag: 1 };
    expect(craft(s, 'bandage')).toEqual([]); expect(s.inv).toEqual({ rag: 1 });
    s.inv = { rag: 9, scrap: 9 }; s.dead = true; expect(craft(s, 'bandage')).toEqual([]);
    s.dead = false; expect(craft(s, 'nope')).toEqual([]);
  });
  it('canCraft matches the recipe needs', () => { expect(canCraft({ rag: 2 }, RECIPES[0])).toBe(true); expect(canCraft({ rag: 1 }, RECIPES[0])).toBe(false); });
});
