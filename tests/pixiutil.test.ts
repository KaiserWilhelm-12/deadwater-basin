import { describe, expect, it, vi } from 'vitest';
import { destroyApp } from '../src/pixiutil';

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
