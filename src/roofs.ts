import { Graphics } from 'pixi.js';
import { hash2, shade } from './palette';
import { worldToScreen } from './sim/iso';
import type { Building } from './sim/map';
import { STYLE } from './sim/downtown';
import { STOREY, STYLE_COL } from './facades';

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
  if (b.style !== undefined) { const c = STYLE_COL[b.style] ?? STYLE_COL[STYLE.grid]; return c[i % c.length]; }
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
  if (b.style === STYLE.skeleton) { siteTop(g, b, i, P, box); return g; }
  // flat commercial or industrial roof: membrane, parapet rim, vents and units (a garage gets a parking deck instead)
  const deck = b.style === STYLE.parking, base = deck ? 0x4c4d4b : ROOF_FLAT[i % ROOF_FLAT.length], rim = 7;
  poly([P(x0, y0, 0), P(x1, y0, 0), P(x1, y1, 0), P(x0, y1, 0)], base);
  if (deck) parkingDeck(g, b, i, P, box);
  else for (let k = 1; k < b.w; k += 3) g.moveTo(...P(x0 + k, y0)).lineTo(...P(x0 + k, y1)).stroke({ color: 0x000000, alpha: 0.14, width: 1 });
  for (let k = 0; !deck && k < 3 + Math.floor((b.w * b.h) / 260); k++) {
    const ux = x0 + 2 + hash2(i, 20 + k) * (b.w - 6), uy = y0 + 2 + hash2(i, 40 + k) * (b.h - 5), big = hash2(i, 60 + k) < 0.4;
    box(ux, uy, ux + (big ? 3 : 1.6), uy + (big ? 2.2 : 1.4), 0, big ? 7 : 5, big ? 0x8f9696 : 0x6a7070); // AC units and vents
  }
  // parapet: a raised lip drawn on the two near sides (the far sides are behind the roof plane)
  poly([P(x0, y1, 0), P(x1, y1, 0), P(x1, y1, rim), P(x0, y1, rim)], shade(wallColor(b), 0.95), shade(wallColor(b), 0.5));
  poly([P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, rim), P(x1, y0, rim)], shade(wallColor(b), 0.7), shade(wallColor(b), 0.45));
  g.moveTo(...P(x0, y0, rim)).lineTo(...P(x1, y0, rim)).lineTo(...P(x1, y1, rim)).stroke({ color: shade(wallColor(b), 1.25), width: 2 });
  g.moveTo(...P(x0, y0, rim)).lineTo(...P(x0, y1, rim)).lineTo(...P(x1, y1, rim)).stroke({ color: shade(wallColor(b), 1.25), width: 2 });
  if (b.style !== undefined && !deck) crown(g, b, i, P, box);
  return g;
}

type Pt = (x: number, y: number, h?: number) => readonly [number, number];
type Box = (x0: number, y0: number, x1: number, y1: number, h0: number, h1: number, c: number) => void;

/** What stands on a downtown roof: towers get a setback, a plant room and masts or a helipad; lower blocks get a water tank. */
function crown(g: Graphics, b: Building, i: number, P: Pt, box: Box) {
  const f = b.floors ?? 1, wc = wallColor(b), x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  const mast = (x: number, y: number, h0: number, h1: number) => { g.moveTo(...P(x, y, h0)).lineTo(...P(x, y, h1)).stroke({ color: 0x2e3236, width: 2 }); const [mx, my] = P(x, y, h1); g.circle(mx, my, 2.5).fill(0xc8463a); };
  if (f >= 10) {
    const heli = b.w >= 18 && b.h >= 16 && hash2(i, 70) < 0.35;
    const ix = b.w * 0.22, iy = b.h * 0.22, sx0 = x0 + ix, sy0 = y0 + iy, sx1 = heli ? x0 + b.w * 0.55 : x1 - ix, sy1 = heli ? y0 + b.h * 0.55 : y1 - iy;
    const hs = f >= 18 ? STOREY * 2 : STOREY; // a setback storey or two, then the plant room on top
    box(sx0, sy0, sx1, sy1, 0, hs, shade(wc, 0.92));
    box(sx0 + 1.5, sy0 + 1.5, sx0 + Math.max(3, (sx1 - sx0) * 0.5), sy0 + Math.max(2.5, (sy1 - sy0) * 0.45), hs, hs + 16, 0x7a7e7e);
    mast(sx0 + (sx1 - sx0) * 0.7, sy0 + (sy1 - sy0) * 0.6, hs, hs + 70 + hash2(i, 71) * 50);
    if (hash2(i, 72) < 0.5) mast(sx0 + (sx1 - sx0) * 0.3, sy0 + (sy1 - sy0) * 0.75, hs, hs + 40);
    if (heli) { // a helipad on the open corner of the roof
      const [cx, cy] = P(x0 + b.w * 0.76, y0 + b.h * 0.76), r = Math.min(b.w, b.h) * 0.17;
      g.ellipse(cx, cy, r * 45, r * 22.6).fill(0x3e403e).stroke({ color: 0xb8b4a0, width: 2 });
      const hw = r * 11, hh = r * 8;
      g.moveTo(cx - hw, cy - hh).lineTo(cx - hw, cy + hh).moveTo(cx + hw, cy - hh).lineTo(cx + hw, cy + hh).moveTo(cx - hw, cy).lineTo(cx + hw, cy).stroke({ color: 0xb8b4a0, width: 3 });
    }
  } else if (hash2(i, 73) < 0.55 && b.w >= 8 && b.h >= 7) { // a wooden water tank on a steel stand
    const tx = x0 + 2 + hash2(i, 74) * (b.w - 5), ty = y0 + 1.5 + hash2(i, 75) * (b.h - 4.5), [cx, cy] = P(tx + 1, ty + 1);
    for (const [dx, dy] of [[-14, 0], [14, 0], [0, -7], [0, 7]]) g.moveTo(cx + dx, cy + dy).lineTo(cx + dx * 0.8, cy + dy * 0.8 - 16).stroke({ color: 0x2e3032, width: 2 });
    g.rect(cx - 16, cy - 40, 32, 24).fill(0x6e5038);
    for (const yy of [-34, -26]) g.moveTo(cx - 16, cy + yy).lineTo(cx + 16, cy + yy).stroke({ color: 0x3a2a20, width: 1 });
    g.ellipse(cx, cy - 16, 16, 6).fill(0x5e4430);
    g.poly([cx - 18, cy - 40, cx + 18, cy - 40, cx, cy - 54]).fill(0x4a3c32);
  }
}

/** The top deck of a parking garage: stall lines, a few cars left behind, two light poles. */
function parkingDeck(g: Graphics, b: Building, i: number, P: Pt, box: Box) {
  const CARS = [0x7a3a34, 0x4a5a6a, 0x8a8a84, 0x3e4a3e, 0x9a8a6a, 0x2e3236];
  for (const ry of [b.y + 1, b.y + b.h - 6]) for (let k = 0; 3 * k + 3 < b.w - 1; k++) {
    const x = b.x + 2 + 3 * k;
    g.moveTo(...P(x, ry)).lineTo(...P(x, ry + 5)).stroke({ color: 0xb8b4a0, alpha: 0.55, width: 1 });
    if (hash2(i + k, ry) < 0.3) { const c = CARS[Math.floor(hash2(k, i + ry) * CARS.length)]; box(x + 0.5, ry + 0.6, x + 2.5, ry + 4.6, 0, 8, c); box(x + 0.8, ry + 1.7, x + 2.2, ry + 3.6, 8, 14, shade(c, 0.75)); } // body and cabin
  }
  for (const [x, y] of [[b.x + b.w * 0.3, b.y + b.h * 0.5], [b.x + b.w * 0.7, b.y + b.h * 0.5]]) {
    g.moveTo(...P(x, y)).lineTo(...P(x, y, 44)).stroke({ color: 0x3a3e40, width: 2 });
    const [lx, ly] = P(x, y, 44); g.rect(lx - 4, ly - 2, 8, 3).fill(0x6a6e70);
  }
}

/** The top of a building site: a half-poured deck, column stubs at the edge and a tower crane. */
function siteTop(g: Graphics, b: Building, i: number, P: Pt, box: Box) {
  const x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h, mx = x0 + b.w * 0.6, my = y0 + b.h * 0.6;
  g.poly([...P(x0, y0), ...P(mx, y0), ...P(mx, my), ...P(x0, my)]).fill(0x9a9890);
  g.poly([...P(x0, y0), ...P(x1, y0), ...P(x1, y1), ...P(x0, y1)]).stroke({ color: 0xb4b2aa, width: 3 });
  for (let k = 0; k <= b.w; k += 4) g.moveTo(...P(x0 + k, y1)).lineTo(...P(x0 + k, y1, 14)).stroke({ color: 0x8a5a30, width: 1.5 });
  for (let k = 0; k <= b.h; k += 4) g.moveTo(...P(x1, y0 + k)).lineTo(...P(x1, y0 + k, 14)).stroke({ color: 0x8a5a30, width: 1.5 });
  const cx = x0 + 2 + hash2(i, 80) * 3, cy = y0 + 2 + hash2(i, 81) * 3, top = 150 + hash2(i, 82) * 60, Y = 0xc89a3a;
  box(cx, cy, cx + 1, cy + 1, 0, top, Y); // mast
  for (let h = 10; h < top; h += 12) g.moveTo(...P(cx, cy + 1, h)).lineTo(...P(cx + 1, cy + 1, h + 12)).stroke({ color: shade(Y, 0.55), width: 1 }); // lattice
  const jib = 22 + hash2(i, 83) * 8, tail = 7;
  g.moveTo(...P(cx - tail, cy + 0.5, top)).lineTo(...P(cx + jib, cy + 0.5, top)).stroke({ color: Y, width: 3 });
  g.moveTo(...P(cx + 0.5, cy + 0.5, top + 22)).lineTo(...P(cx + jib * 0.7, cy + 0.5, top)).moveTo(...P(cx + 0.5, cy + 0.5, top + 22)).lineTo(...P(cx - tail, cy + 0.5, top)).stroke({ color: shade(Y, 0.7), width: 1.5 });
  box(cx - tail, cy, cx - tail + 2, cy + 1, top - 10, top + 2, 0x6a6c6a); // counterweight
  const hx = cx + jib * (0.4 + hash2(i, 84) * 0.4);
  g.moveTo(...P(hx, cy + 0.5, top)).lineTo(...P(hx, cy + 0.5, top - 70)).stroke({ color: 0x2a2a2a, width: 1 });
  const [kx, ky] = P(hx, cy + 0.5, top - 70); g.rect(kx - 3, ky, 6, 6).fill(0x4a4a48);
}
