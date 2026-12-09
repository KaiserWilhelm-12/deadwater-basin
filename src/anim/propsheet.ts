import { Assets, Rectangle, Sprite, Texture } from 'pixi.js';

interface Fr { x: number; y: number; w: number; h: number; ox: number; oy: number }
const tex = new Map<string, { t: Texture; ax: number; ay: number }>();
let scale = 1;

/** Blender-rendered prop sprites (furniture, street and yard props). Cells are 160x192 with the tile centre at (80,140). */
export async function loadProps(): Promise<void> {
  try {
    const base = await Assets.load<Texture>(`${import.meta.env.BASE_URL}props/props.png`);
    const data = await (await fetch(`${import.meta.env.BASE_URL}props/props.json`)).json() as { frames: Record<string, Fr>; scale?: number };
    scale = data.scale ?? 1;
    for (const [name, f] of Object.entries(data.frames)) tex.set(name, { t: new Texture({ source: base.source, frame: new Rectangle(f.x, f.y, f.w, f.h) }), ax: -f.ox / f.w, ay: -f.oy / f.h });
  } catch { /* sheet missing: callers fall back to drawn shapes */ }
}
export const hasProp = (name: string) => tex.has(name);
/** A sprite for `name` ('bed_A', 'tree_round_A' ...), or null if the sheet is not loaded. */
export function propSprite(name: string): Sprite | null {
  const e = tex.get(name); if (!e) return null;
  const s = new Sprite(e.t); s.anchor.set(e.ax, e.ay); s.scale.set(scale); return s;
}
