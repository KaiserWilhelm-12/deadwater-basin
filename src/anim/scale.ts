// One world scale for everything drawn standing in the world: characters (procedural and layered), cars, props and the
// overlays attached to them. A tile is 1 m and the projection is 2:1 dimetric with the camera 30 degrees down, the same
// camera the Blender sprites are rendered with (blender/dw_cam.py, S = 45.255 px/m), so the sprites need no fudge factor.
// The one stylised element left is architecture: walls (WALL_H 72 px, about 1.84 m) and upper storeys are a low cutaway.
import type { Sex } from '../sim/appearance';

/** Screen pixels per metre along the ground (a tile edge: 32 px across x sqrt 2) and straight up (16 x sqrt 6). */
export const PX_M = 32 * Math.SQRT2, PX_UP = 16 * Math.sqrt(6);
/** Mean standing height (m), crown to sole, that each sex's builds vary around (build and Look heights multiply it). */
export const STAND_M: Record<Sex, number> = { m: 1.77, f: 1.64 };
/** Figures with no sex of their own (the archetype looks used by the procedural fallback). */
export const ADULT_M = 1.72;
/** Crown height (m) of the Blender body models as rendered, measured on L_<sex>_body idle_S_00 (tests/scale.test.ts checks it against the atlas data). */
export const MODEL_M: Record<Sex, number> = { m: 1.81, f: 1.56 };
/** Sprite scale that draws a layered body at its sex's standing height (times the build's height factor). */
export const layerScale = (sex: Sex) => STAND_M[sex] / MODEL_M[sex];
/** Blender sprites without a body model to normalise (cars, the crawler, old archetype sheets): drawn at camera scale. */
export const SPRITE_SCALE = 1;
/** The ground shadow under a standing figure, as ellipse half-axes in px: 0.29 m across, flattened by the camera. */
export const SHADOW = { rx: 0.29 * PX_M, ry: 0.29 * PX_M * 0.46 };
/** Height (m) of a pistol held at aim, where tracers start and end. */
export const MUZZLE_M = 1.38;
/** Height (m) of a car's tail lights. */
export const TAIL_LIGHT_M = 0.7;
