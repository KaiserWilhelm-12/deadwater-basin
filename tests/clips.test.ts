import { describe, expect, it } from 'vitest';
import { HUMAN_CLIPS, INFECTED_CLIPS, type ClipSpec } from '../src/anim/clips';
import { angles, NEUTRAL } from '../src/anim/pose';
import { type Clip, pickClip } from '../src/anim/sprites';

const roundTrip = (table: Record<string, ClipSpec>) => {
  const len = (c: Clip) => table[c]?.n ?? 0;
  for (const [clip, spec] of Object.entries(table)) {
    for (let i = 0; i < spec.n; i++) {
      if (clip === 'death' && i === 0) continue; // the first death frame is the standing pose; the game shows idle until the fall begins
      expect(pickClip({ ...NEUTRAL, ...spec.at(i, spec.n) }, len), `${clip} ${i}`).toEqual({ clip, i, gap: null });
    }
  }
};

describe('the rendered clip table and the game agree', () => {
  it('maps every survivor frame the renderer draws back to that frame', () => roundTrip(HUMAN_CLIPS));
  it('maps every infected frame back to that frame', () => roundTrip(INFECTED_CLIPS));
  it('renders a weapon frame only where the pose holds that weapon', () => {
    for (const [clip, spec] of Object.entries(HUMAN_CLIPS)) {
      for (const w of spec.weapons ?? []) for (let i = 0; i < spec.n; i++) expect(angles({ ...NEUTRAL, ...spec.at(i, spec.n), weapon: w }).held, `${w} ${clip}`).toBe(true);
    }
    expect(HUMAN_CLIPS.mouth.weapons).toBeUndefined(); // put away to eat
  });
  it('pins the axe chop strike frame (catches an angle change that the renders would not get)', () => {
    const a = angles({ ...NEUTRAL, ...HUMAN_CLIPS.chop.at(2, HUMAN_CLIPS.chop.n) });
    expect(a.armR).toBeCloseTo(1.68, 2); expect(a.armL).toBeCloseTo(1.57, 2); expect(a.lean).toBeCloseTo(0.18, 2);
  });
});
