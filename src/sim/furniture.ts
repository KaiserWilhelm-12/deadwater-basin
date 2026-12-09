import type { Building } from './map';

/** Sprite names (from the Blender prop kit) a furnishing can use. Prop.v on a 'furn' prop indexes this list. */
export const FN = ['bed', 'bed_double', 'wardrobe', 'dresser', 'nightstand', 'sofa', 'armchair', 'tv_stand', 'bookshelf', 'counter0', 'counter1', 'counter2', 'sink_counter', 'stove', 'fridge', 'washer', 'table', 'chair', 'desk', 'locker', 'metal_shelf', 'goods_shelf', 'register', 'crate', 'boxes', 'water_jugs', 'workbench', 'filing', 'toilet', 'vanity', 'bathtub', 'plant', 'floor_lamp', 'piano', 'cot', 'stove_wood', 'rug_round', 'trash_bag_pile', 'tool_chest'] as const;
const I = (n: (typeof FN)[number]) => FN.indexOf(n);
export interface Furn { x: number; y: number; type: number; r: number; rug?: boolean; solid?: boolean }

function h32(a: number, b: number, c = 0): number {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Deterministic furnishing of a building from the building alone (every chunk it crosses agrees).
 * Solid items stand against the north and west walls (the door is on the south wall, so doorways stay clear); rugs are flat and walkable.
 * Houses are split by their partition into a kitchen/living side and a bedroom/bath side; shops, warehouses and workplaces get their own sets.
 */
export function furnishing(b: Building): Furn[] {
  const out: Furn[] = [];
  if (b.w < 6 || b.h < 5) return out;
  const id = b.id ?? b.x * 31 + b.y, kind = b.kind ?? 'house';
  const put = (lx: number, ly: number, name: (typeof FN)[number], r: number) => out.push({ x: b.x + lx, y: b.y + ly, type: I(name), r, rug: name === 'rug_round' });
  const pickN = <T,>(a: T[], k: number) => a[Math.floor(h32(id, k) * a.length) % a.length];
  if (kind === 'house') {
    const px = Math.round(b.w * 0.55);
    const kit = ['counter1', 'stove', 'fridge', 'counter0', 'sink_counter', 'counter2', 'bookshelf', 'counter1'] as const;
    const bath = ['vanity', 'toilet', 'bathtub', 'washer', 'wardrobe', 'dresser'] as const;
    const liv = ['sofa', 'tv_stand', 'bookshelf', 'plant', 'armchair', 'floor_lamp', 'desk', 'dresser'] as const;
    const bedW = ['bed', 'nightstand', 'wardrobe', 'dresser', 'bed_double', 'plant', 'filing', 'floor_lamp'] as const;
    let k = Math.floor(h32(id, 5) * 8);
    for (let lx = 2; lx < b.w - 2; lx++) { if (lx === px) continue; if (h32(id, lx, 7) < 0.85) put(lx, 1, lx < px ? kit[k++ % kit.length] : bath[k++ % bath.length], 0); }
    k = Math.floor(h32(id, 6) * 8);
    for (let ly = 2; ly < b.h - 3; ly++) if (h32(id, ly, 8) < 0.7) put(1, ly, liv[k++ % liv.length], 1);
    k = Math.floor(h32(id, 16) * 8);
    for (let ly = 2; ly < b.h - 3; ly++) if (h32(id, ly, 9) < 0.7 && Math.abs(b.w - 2 - px) > 1) put(b.w - 2, ly, bedW[k++ % bedW.length], 2);
    if (b.w >= 9 && b.h >= 8) {
      const cx = Math.floor(b.w / 2) - 2, cy = Math.floor(b.h / 2);
      put(cx, cy, 'table', 0); put(cx - 1, cy - 1, 'rug_round', 0); put(cx + 1, cy, 'chair', 0);
      if (h32(id, 30) < 0.6) put(2, b.h - 3, pickN(['armchair', 'plant', 'boxes', 'trash_bag_pile'] as const, 31), 1);
      if (h32(id, 32) < 0.6) put(b.w - 3, b.h - 3, pickN(['plant', 'boxes', 'floor_lamp', 'chair'] as const, 33), 1);
      if (h32(id, 34) < 0.5) put(px + 2, cy + 1, 'rug_round', 0);
    }
    return out;
  }
  if (kind === 'shop') {
    for (let lx = 2; lx < b.w - 2; lx++) put(lx, 1, h32(id, lx, 3) < 0.15 ? 'locker' : 'goods_shelf', 0);
    for (let ly = 3; ly < b.h - 3; ly += 2) put(1, ly, h32(id, ly, 4) < 0.3 ? 'boxes' : 'goods_shelf', 1);
    if (b.h >= 9) for (let lx = 3; lx < b.w - 3; lx++) if (lx % 4 !== 0) put(lx, 4, h32(id, lx, 5) < 0.2 ? 'boxes' : 'goods_shelf', 0);
    if (b.w >= 8) { put(Math.floor(b.w / 2), b.h - 3, 'register', 0); put(Math.floor(b.w / 2) + 1, b.h - 3, 'counter0', 0); }
    return out;
  }
  if (kind === 'garage') {
    for (let lx = 2; lx < b.w - 1; lx++) put(lx, 1, (['workbench', 'metal_shelf', 'tool_chest', 'boxes', 'water_jugs'] as const)[Math.floor(h32(id, lx, 3) * 5)], 0);
    for (let ly = 2; ly < b.h - 3; ly++) if (h32(id, ly, 4) < 0.7) put(1, ly, (['crate', 'boxes', 'trash_bag_pile', 'metal_shelf'] as const)[Math.floor(h32(id, ly, 6) * 4)], 1);
    return out;
  }
  // warehouse, workplace and the rest
  for (let lx = 2; lx < b.w - 2; lx++) put(lx, 1, (['metal_shelf', 'metal_shelf', 'locker', 'crate', 'workbench', 'filing', 'boxes'] as const)[Math.floor(h32(id, lx, 3) * 7)], 0);
  for (let ly = 3; ly < b.h - 3; ly += 1) if (h32(id, ly, 4) < 0.6) put(1, ly, (['crate', 'boxes', 'water_jugs', 'tool_chest', 'metal_shelf', 'cot', 'filing'] as const)[Math.floor(h32(id, ly, 6) * 7)], 1);
  if (b.h >= 9) for (let lx = 3; lx < b.w - 3; lx++) if (lx % 4 !== 0 && h32(id, lx, 9) < 0.8) put(lx, 4, (['crate', 'boxes', 'metal_shelf', 'water_jugs'] as const)[Math.floor(h32(id, lx, 8) * 4)], 0);
  if (b.w >= 9) { put(b.w - 2, 2, 'trash_bag_pile', 2); put(Math.floor(b.w / 2), b.h - 3, 'rug_round', 0); }
  return out;
}
