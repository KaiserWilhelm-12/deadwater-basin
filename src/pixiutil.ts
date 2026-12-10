import type { Application } from 'pixi.js';

/** Tear down a PixiJS Application without disturbing any other one on the page.
 *  `app.destroy(true)` also runs `GlobalResourceRegistry.release()`, which destroys the module-level Batch, texture and canvas pools shared by EVERY renderer.
 *  The character-creator preview is a second Application next to the game's, so destroying it that way left the game's batcher holding dead batches
 *  and the first frame after "Begin" threw ("Cannot read properties of null (reading 'clear')") and killed the ticker: a black, frozen screen. */
export function destroyApp(app: Application): void {
  app.destroy({ removeView: true });
}

/** Composite flat colour layers (bottom first, `over` blending) into one colour and alpha, so a full-screen grade is a single tinted Sprite instead of a Graphics redrawn every frame. */
export function flattenLayers(layers: { color: number; alpha: number }[]): { color: number; alpha: number } {
  let r = 0, g = 0, b = 0, a = 0; // premultiplied
  for (const l of layers) {
    const k = 1 - l.alpha;
    r = r * k + ((l.color >> 16) & 255) * l.alpha; g = g * k + ((l.color >> 8) & 255) * l.alpha; b = b * k + (l.color & 255) * l.alpha; a = a * k + l.alpha;
  }
  if (a <= 0) return { color: 0, alpha: 0 };
  return { color: (Math.round(r / a) << 16) | (Math.round(g / a) << 8) | Math.round(b / a), alpha: a };
}
