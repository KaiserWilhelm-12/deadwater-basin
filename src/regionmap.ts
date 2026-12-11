import type { RegionWorld } from './sim/worldgen';
import { WORLD } from './sim/worldgen';

const ZONE_COL = ['#7a7650', '#8a8478', '#5d7a4e', '#6f6f66', '#35573a', '#5e6460', '#7b7468', '#4d7f52', '#8c8350'];

/** The whole region as one 1280 px image (4 tiles per pixel): zones, rivers, lakes, roads by class, points of interest. Built once, drawn from vectors, so it stays crisp. */
export function buildMapImage(w: RegionWorld): HTMLCanvasElement {
  const c = document.createElement('canvas'), S = 1280, k = S / WORLD;
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = ZONE_COL[0]; g.fillRect(0, 0, S, S);
  const cell = S / 640;
  for (let y = 0; y < 640; y++) for (let x = 0; x < 640; x++) { const z = w.zone[y * 640 + x]; if (z) { g.fillStyle = ZONE_COL[z] ?? ZONE_COL[0]; g.fillRect(x * cell, y * cell, cell + 0.6, cell + 0.6); } }
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.fillStyle = '#3a6e96'; for (const l of w.vec.lakes) { g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k))); g.closePath(); g.fill(); }
  g.strokeStyle = '#3a6e96'; g.lineWidth = 3; for (const r of w.vec.rivers) { g.beginPath(); r.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k))); g.stroke(); }
  for (const cls of ['col', 'art', 'hwy']) for (const r of w.vec.roads) if (r.cls === cls) { g.strokeStyle = cls === 'hwy' ? '#e8d9a0' : '#c9c4b4'; g.lineWidth = cls === 'hwy' ? 3 : 1.6; g.beginPath(); r.pts.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k))); g.stroke(); }
  const dt = w.dt;
  if (dt) { // downtown has its own street grid: paint over the data streets inside it, keep the highways on top
    const L = dt.lines(), X0 = dt.x0 * k, Y0 = dt.y0 * k, X1 = dt.x1 * k, Y1 = dt.y1 * k;
    g.fillStyle = '#6d6a66'; g.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
    g.fillStyle = '#c9c4b4';
    L.xs.forEach((x, i) => g.fillRect(x * k, Y0, Math.max(1, L.w(i) * k), Y1 - Y0));
    L.ys.forEach((y, j) => g.fillRect(X0, y * k, X1 - X0, Math.max(1, L.w(j) * k)));
    g.save(); g.beginPath(); g.rect(X0, Y0, X1 - X0, Y1 - Y0); g.clip(); g.strokeStyle = '#e8d9a0'; g.lineWidth = 3;
    for (const r of w.vec.roads) if (r.cls === 'hwy') { g.beginPath(); r.pts.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k))); g.stroke(); }
    g.restore();
  }
  g.fillStyle = '#d96a4a'; for (const p of w.vec.pois) g.fillRect(p.x * k - 1.5, p.y * k - 1.5, 3, 3);
  return c;
}
