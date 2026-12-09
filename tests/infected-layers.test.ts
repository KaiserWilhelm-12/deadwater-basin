import { describe, expect, it } from 'vitest';
import { INFECTED_LAYER_IDS, infectedSex, infectedStack, makeInfectedFigure, mute } from '../src/anim/layered';
import { isCrawler, zombieLook } from '../src/anim/look';

describe('layered infected', () => {
  it('stacks a baked untinted body under torn clothes and matted hair', () => {
    const s = infectedStack(zombieLook(1), 'f');
    expect(s.map((l) => l.id)).toEqual(['L_f_body_infected', 'L_f_pants_torn', 'L_f_top_torn', 'L_f_hair_matted']);
    expect(s[0].tint).toBe(0xffffff);
  });
  it('every stack id is in the preload list, and both sexes occur', () => {
    const sexes = new Set<string>();
    for (let id = 0; id < 200; id++) { const x = infectedSex(id); sexes.add(x); for (const l of infectedStack(zombieLook(id), x)) expect(INFECTED_LAYER_IDS).toContain(l.id); }
    expect(sexes.size).toBe(2);
  });
  it('mute darkens and never overflows a channel', () => {
    for (const c of [0xffffff, 0x000000, 0xff0000, 0x4fa3a0]) { const m = mute(c); expect(m).toBeLessThanOrEqual(0xffffff); expect(m & 255).toBeLessThanOrEqual(c & 255 || 255); }
  });
  it('falls back (null) when atlases are not loaded and for crawlers', () => {
    expect(makeInfectedFigure(zombieLook(1), 1)).toBeNull();
    const c = Array.from({ length: 100 }, (_, i) => i).find(isCrawler)!;
    expect(makeInfectedFigure(zombieLook(c), c)).toBeNull();
  });
});
