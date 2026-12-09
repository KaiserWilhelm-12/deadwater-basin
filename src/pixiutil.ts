import type { Application } from 'pixi.js';

/** Tear down a PixiJS Application without disturbing any other one on the page.
 *  `app.destroy(true)` also runs `GlobalResourceRegistry.release()`, which destroys the module-level Batch, texture and canvas pools shared by EVERY renderer.
 *  The character-creator preview is a second Application next to the game's, so destroying it that way left the game's batcher holding dead batches
 *  and the first frame after "Begin" threw ("Cannot read properties of null (reading 'clear')") and killed the ticker: a black, frozen screen. */
export function destroyApp(app: Application): void {
  app.destroy({ removeView: true });
}
