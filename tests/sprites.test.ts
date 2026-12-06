import { describe, it, expect } from 'vitest';
import { frameName, walkFrame, CLIP_FRAMES } from '../src/anim/sprites';

describe('sprite frame selection', () => {
  it('maps octants to rendered directions, mirroring the western three', () => {
    expect(frameName('walk', 0, 3)).toEqual({ name: 'walk_E_03', mirror: false });
    expect(frameName('walk', 3, 0)).toEqual({ name: 'walk_SE_00', mirror: true });
    expect(frameName('idle', 4, 1)).toEqual({ name: 'idle_E_01', mirror: true });
    expect(frameName('idle', 5, 7)).toEqual({ name: 'idle_NE_07', mirror: true });
  });
  it('maps gait phase to a frame index in range, including negative phase', () => {
    expect(walkFrame(0)).toBe(0);
    expect(walkFrame(Math.PI)).toBe(CLIP_FRAMES / 2);
    for (const p of [-7, -0.1, 0.3, 100]) { const f = walkFrame(p); expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThan(CLIP_FRAMES); }
  });
});
