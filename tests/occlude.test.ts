import { describe, expect, it } from 'vitest';
import { occludes } from '../src/world';
import type { Building } from '../src/sim/map';

// A 10-storey block at x 100..120, y 100..110: 72 + 9 * 36 = 396 px tall, so it covers figures up to 12.4 tiles behind it along the screen-up diagonal.
const tower = { x: 100, y: 100, w: 20, h: 10, floors: 10 } as Building;

describe('tall buildings turn see-through only while they hide the player', () => {
  it('fades for a player just behind (north-west of) the block', () => {
    expect(occludes(tower, 105, 99)).toBe(true);
    expect(occludes(tower, 99, 105)).toBe(true);
    expect(occludes(tower, 96, 94)).toBe(true);
  });
  it('does not fade for a player in front of it, beside it or far behind it', () => {
    expect(occludes(tower, 110, 111)).toBe(false); // in front of the south face
    expect(occludes(tower, 121, 105)).toBe(false); // in front of the east face
    expect(occludes(tower, 140, 90)).toBe(false); // off to the side on screen
    expect(occludes(tower, 85, 85)).toBe(false); // behind, but above the roofline
  });
  it('hides a raised window behind it only below its roofline', () => {
    // a window h px up at (110, 99), on the south face of a building just north of the block, shows where ground point (x - h/32, y - h/32) does
    const at = (h: number) => occludes(tower, 110 - h / 32, 99 - h / 32, h / 32);
    expect(at(200)).toBe(true);
    expect(at(500)).toBe(false); // above the 396 px roof
  });
  it('ignores one-storey buildings', () => {
    expect(occludes({ ...tower, floors: 1 }, 105, 99)).toBe(false);
    expect(occludes({ ...tower, floors: undefined }, 105, 99)).toBe(false);
  });
});
