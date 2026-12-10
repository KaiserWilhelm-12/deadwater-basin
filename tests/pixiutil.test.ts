import { describe, expect, it, vi } from 'vitest';
import { destroyApp, flattenLayers } from '../src/pixiutil';

describe('destroyApp', () => {
  it('never asks PixiJS to release its global pools (they are shared with the live game renderer)', () => {
    const destroy = vi.fn();
    destroyApp({ destroy } as never);
    expect(destroy).toHaveBeenCalledTimes(1);
    const [opts] = destroy.mock.calls[0];
    expect(opts).not.toBe(true);                                           // destroy(true) === { removeView: true, releaseGlobalResources: true }
    expect((opts as { releaseGlobalResources?: boolean }).releaseGlobalResources).toBeFalsy();
    expect((opts as { removeView?: boolean }).removeView).toBe(true);      // the canvas still leaves the DOM
  });
});

describe('flattenLayers', () => {
  it('is empty with no layers and the layer itself with one', () => {
    expect(flattenLayers([]).alpha).toBe(0);
    expect(flattenLayers([{ color: 0x3a4a5a, alpha: 0.14 }])).toEqual({ color: 0x3a4a5a, alpha: 0.14 });
  });
  it('an opaque top layer wins; two layers raise total alpha', () => {
    expect(flattenLayers([{ color: 0x3a4a5a, alpha: 0.14 }, { color: 0xff0000, alpha: 1 }])).toEqual({ color: 0xff0000, alpha: 1 });
    expect(flattenLayers([{ color: 0, alpha: 0.5 }, { color: 0, alpha: 0.5 }]).alpha).toBeCloseTo(0.75);
  });
});
