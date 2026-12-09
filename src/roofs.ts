import { Graphics } from 'pixi.js';
import { hash2, shade } from './palette';
import { worldToScreen } from './sim/iso';
import type { Building } from './sim/map';

/** Muted American siding and trim colours: weathered, never saturated. */
const SIDING = [0xb9b3a0, 0xa9a28a, 0x8c9a9c, 0x7f8f84, 0xa88c78, 0x9a7a62, 0x8d95a3, 0xb2a48c, 0x7b6a58, 0xa7a79c];
const BRICK = [0x8a4f3e, 0x7c5446, 0x6f4a3c, 0x93705a];
const COMMERCIAL = [0x9a9486, 0x84867f, 0x8f7e6c, 0x7a8590];
const METAL = [0x7d8582, 0x6f7a7c, 0x8a8a80];
const SHINGLE = [0x4a3f3a, 0x6a4636, 0x3e4448, 0x58604a, 0x7a4a36, 0x5a554e, 0x44403c, 0x6e5a48];
const ROOF_FLAT = [0x4a4a46, 0x55544e, 0x3e403f];

export const PITCHED = new Set(['house', 'cabin', 'farm', 'church', 'garage']);
export const isPitched = (b: Building) => (b.kind ? PITCHED.has(b.kind) : b.w * b.h < 400);
const idOf = (b: Building) => Math.abs(b.id ?? b.x * 31 + b.y);
export function wallColor(b: Building): number {
  const i = idOf(b), k = b.kind;
  if (k === 'house' || k === 'cabin' || k === 'farm' || k === 'garage' || k === undefined) return SIDING[i % SIDING.length];
  if (k === 'shop' || k === 'grocery' || k === 'pharmacy' || k === 'diner' || k === 'hardware' || k === 'library') return hash2(i, 4) < 0.55 ? BRICK[i % BRICK.length] : COMMERCIAL[i % COMMERCIAL.length];
  if (k === 'warehouse' || k === 'depot') return METAL[i % METAL.length];
  return COMMERCIAL[i % COMMERCIAL.length];
}

/** A roof for a building: a gable or hip roof with eaves, gutters and a chimney for houses; a flat roof with parapet and rooftop gear for the rest. */
export function drawRoof(b: Building, wallH: number): Graphics {
  const g = new Graphics(), i = idOf(b);
  const P = (x: number, y: number, h = 0) => { const s = worldToScreen(x, y); return [s.x, s.y - wallH - h] as const; };
  const poly = (pts: (readonly [number, number])[], fill: number, stroke?: number) => { g.poly(pts.flat()).fill(fill); if (stroke !== undefined) g.poly(pts.flat()).stroke({ color: stroke, width: 1 }); };
  const box = (x0: number, y0: number, x1: number, y1: number, h0: number, h1: number, c: number) => {
    poly([P(x0, y1, h0), P(x1, y1, h0), P(x1, y1, h1), P(x0, y1, h1)], shade(c, 1.0), shade(c, 0.5));  // south face
    poly([P(x1, y0, h0), P(x1, y1, h0), P(x1, y1, h1), P(x1, y0, h1)], shade(c, 0.74), shade(c, 0.45)); // east face
    poly([P(x0, y0, h1), P(x1, y0, h1), P(x1, y1, h1), P(x0, y1, h1)], shade(c, 1.18), shade(c, 0.5));   // top
  };
  const x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  if (isPitched(b)) {
    const base = SHINGLE[i % SHINGLE.length], e = 0.8, alongX = b.w >= b.h, hip = hash2(i, 9) < 0.8 && Math.min(b.w, b.h) > 7;
    const span = alongX ? b.h : b.w, rise = Math.min(44, 14 + span * 2.4);
    const ex0 = x0 - e, ey0 = y0 - e, ex1 = x1 + e, ey1 = y1 + e, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const course = (a: readonly [number, number], bb: readonly [number, number], c: readonly [number, number], d: readonly [number, number]) => { // shingle courses between edge a-bb and c-d
      for (let k = 1; k < 6; k++) { const t = k / 6; g.moveTo(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t).lineTo(bb[0] + (d[0] - bb[0]) * t, bb[1] + (d[1] - bb[1]) * t).stroke({ color: 0x000000, alpha: 0.2, width: 1 }); }
    };
    if (alongX) {
      const rA = hip ? x0 + span * 0.5 : x0, rB = hip ? x1 - span * 0.5 : x1, gx0 = hip ? ex0 : x0, gx1 = hip ? ex1 : x1; // a gable roof ends flush with the wall; a hip roof overhangs all round
      // far (north) slope, then near (south) slope, then the east end
      const n = [P(gx0, ey0), P(gx1, ey0), P(rB, my, rise), P(rA, my, rise)] as const;
      poly([...n], shade(base, 0.82)); course(n[0], n[1], n[3], n[2]);
      if (hip) poly([P(ex0, ey0), P(rA, my, rise), P(ex0, ey1)], shade(base, 0.9));
      const s = [P(gx0, ey1), P(gx1, ey1), P(rB, my, rise), P(rA, my, rise)] as const;
      poly([...s], shade(base, 1.08)); course(s[0], s[1], s[3], s[2]);
      if (hip) poly([P(ex1, ey0), P(ex1, ey1), P(rB, my, rise)], shade(base, 0.7));
      else { poly([P(x1, y0, 0), P(x1, y1, 0), P(x1, my, rise * 0.92)], shade(wallColor(b), 0.7), 0x2a2420); } // gable end shows siding
      g.moveTo(...P(gx0, ey1)).lineTo(...P(gx1, ey1)).stroke({ color: 0x20201e, width: 2.2 }); // gutter
      g.moveTo(...P(rA, my, rise)).lineTo(...P(rB, my, rise)).stroke({ color: shade(base, 0.55), width: 2 }); // ridge cap
      if (hash2(i, 12) < 0.7) box(x0 + b.w * (0.2 + hash2(i, 13) * 0.5), my - 0.4, x0 + b.w * (0.2 + hash2(i, 13) * 0.5) + 1.2, my + 0.5, rise * 0.55, rise + 8, 0x7a4a3c); // chimney
    } else {
      const rA = hip ? y0 + span * 0.5 : y0, rB = hip ? y1 - span * 0.5 : y1, gy0 = hip ? ey0 : y0, gy1 = hip ? ey1 : y1;
      const w = [P(ex0, gy0), P(ex0, gy1), P(mx, rB, rise), P(mx, rA, rise)] as const;
      poly([...w], shade(base, 0.85)); course(w[0], w[1], w[3], w[2]);
      if (hip) poly([P(ex0, ey0), P(ex1, ey0), P(mx, rA, rise)], shade(base, 0.8));
      const ea = [P(ex1, gy0), P(ex1, gy1), P(mx, rB, rise), P(mx, rA, rise)] as const;
      poly([...ea], shade(base, 0.72)); course(ea[0], ea[1], ea[3], ea[2]);
      if (hip) poly([P(ex0, ey1), P(ex1, ey1), P(mx, rB, rise)], shade(base, 1.05));
      else poly([P(x0, y1, 0), P(x1, y1, 0), P(mx, y1, rise * 0.92)], shade(wallColor(b), 1.0), 0x2a2420);
      g.moveTo(...P(ex1, gy0)).lineTo(...P(ex1, gy1)).stroke({ color: 0x20201e, width: 2.2 });
      g.moveTo(...P(mx, rA, rise)).lineTo(...P(mx, rB, rise)).stroke({ color: shade(base, 0.55), width: 2 });
      if (hash2(i, 12) < 0.7) box(mx - 0.6, y0 + b.h * (0.2 + hash2(i, 13) * 0.5), mx + 0.6, y0 + b.h * (0.2 + hash2(i, 13) * 0.5) + 1.2, rise * 0.55, rise + 8, 0x7a4a3c);
    }
    return g;
  }
  // flat commercial or industrial roof: membrane, parapet rim, vents and units
  const base = ROOF_FLAT[i % ROOF_FLAT.length], rim = 7;
  poly([P(x0, y0, 0), P(x1, y0, 0), P(x1, y1, 0), P(x0, y1, 0)], base);
  for (let k = 1; k < b.w; k += 3) g.moveTo(...P(x0 + k, y0)).lineTo(...P(x0 + k, y1)).stroke({ color: 0x000000, alpha: 0.14, width: 1 });
  for (let k = 0; k < 3 + Math.floor((b.w * b.h) / 260); k++) {
    const ux = x0 + 2 + hash2(i, 20 + k) * (b.w - 6), uy = y0 + 2 + hash2(i, 40 + k) * (b.h - 5), big = hash2(i, 60 + k) < 0.4;
    box(ux, uy, ux + (big ? 3 : 1.6), uy + (big ? 2.2 : 1.4), 0, big ? 7 : 5, big ? 0x8f9696 : 0x6a7070); // AC units and vents
  }
  // parapet: a raised lip drawn on the two near sides (the far sides are behind the roof plane)
  poly([P(x0, y1, 0), P(x1, y1, 0), P(x1, y1, rim), P(x0, y1, rim)], shade(wallColor(b), 0.95), shade(wallColor(b), 0.5));
  poly([P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, rim), P(x1, y0, rim)], shade(wallColor(b), 0.7), shade(wallColor(b), 0.45));
  g.moveTo(...P(x0, y0, rim)).lineTo(...P(x1, y0, rim)).lineTo(...P(x1, y1, rim)).stroke({ color: shade(wallColor(b), 1.25), width: 2 });
  g.moveTo(...P(x0, y0, rim)).lineTo(...P(x0, y1, rim)).lineTo(...P(x1, y1, rim)).stroke({ color: shade(wallColor(b), 1.25), width: 2 });
  return g;
}
