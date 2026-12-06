/** 2:1 isometric math. World units are tiles; screen units are pixels at zoom 1. */
export const TILE_W = 64;
export const TILE_H = 32;

export interface Vec { x: number; y: number }

export const worldToScreen = (x: number, y: number): Vec => ({
  x: (x - y) * (TILE_W / 2),
  y: (x + y) * (TILE_H / 2),
});

export const screenToWorld = (sx: number, sy: number): Vec => ({
  x: sx / TILE_W + sy / TILE_H,
  y: sy / TILE_H - sx / TILE_W,
});

/** Convert a screen-space direction (e.g. joystick) to a unit world-space direction. */
export function screenDirToWorld(dx: number, dy: number): Vec {
  const w = screenToWorld(dx, dy);
  const len = Math.hypot(w.x, w.y);
  return len === 0 ? { x: 0, y: 0 } : { x: w.x / len, y: w.y / len };
}
