import type { Building } from './map';

/** Furniture type ids; the renderer (props.ts) draws each one. */
export const F = { bed: 0, wardrobe: 1, sofa: 2, tv: 3, books: 4, fridge: 5, stove: 6, counter: 7, table: 8, goods: 9, locker: 10, plant: 11, crate: 12, desk: 13, toilet: 14, sink: 15, tub: 16 } as const;
export interface Furn { x: number; y: number; type: number; r: number; rug?: boolean }

function h32(a: number, b: number, c = 0): number {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Deterministic furnishing of a building from the building alone (so every chunk it crosses agrees).
 * Solid items stand against the north and west walls (the door is on the south wall, so doorways stay clear);
 * a shop also gets aisle shelves with gaps. Rugs are flat and walkable. Positions are tile coords inside the building.
 */
export function furnishing(b: Building): Furn[] {
  const out: Furn[] = [];
  if (b.w < 6 || b.h < 5) return out;
  const id = b.id ?? b.x * 31 + b.y, kind = b.kind ?? 'house';
  const pick = <T,>(a: T[], k: number) => a[Math.floor(h32(id, k) * a.length) % a.length];
  const put = (lx: number, ly: number, type: number, r: number, rug = false) => out.push({ x: b.x + lx, y: b.y + ly, type, r, rug });
  if (kind === 'house') {
    const px = Math.round(b.w * 0.55); // the partition: kitchen and living room west of it, bedroom and bath east
    const kit = [F.counter, F.stove, F.fridge, F.counter, F.counter, F.books], bed = [F.bed, F.wardrobe, F.sink, F.toilet, F.tub, F.wardrobe];
    const liv = [F.sofa, F.tv, F.books, F.plant, F.desk], bedW = [F.bed, F.wardrobe, F.desk, F.plant];
    let k = 0;
    for (let lx = 2; lx < b.w - 2; lx++) { if (lx === px) continue; if (h32(id, lx, 7) < 0.8) put(lx, 1, lx < px ? kit[k++ % kit.length] : bed[k++ % bed.length], 0); }
    k = 0;
    for (let ly = 2; ly < b.h - 3; ly++) if (h32(id, ly, 8) < 0.6) put(1, ly, liv[k++ % liv.length], 1);
    k = 0;
    for (let ly = 2; ly < b.h - 3; ly++) if (h32(id, ly, 9) < 0.6 && Math.abs(b.w - 2 - px) > 1) put(b.w - 2, ly, bedW[k++ % bedW.length], 2);
    if (b.w >= 9 && b.h >= 8) { put(Math.floor(b.w / 2), Math.floor(b.h / 2), F.table, 0); put(Math.floor(b.w / 2) - 1, Math.floor(b.h / 2) - 1, 99, 0, true); }
    return out;
  }
  const shop = kind === 'shop';
  for (let lx = 2; lx < b.w - 2; lx++) put(lx, 1, shop ? F.goods : pick([F.locker, F.crate, F.desk], lx), 0);
  for (let ly = 3; ly < b.h - 3; ly += 2) put(1, ly, shop ? F.goods : pick([F.crate, F.locker], ly + 40), 1);
  if (b.h >= 9) for (let lx = 3; lx < b.w - 3; lx++) if (lx % 4 !== 0) put(lx, 4, shop ? F.goods : F.crate, 0);
  if (shop && b.w >= 8) put(Math.floor(b.w / 2), b.h - 3, F.counter, 0);
  return out;
}
