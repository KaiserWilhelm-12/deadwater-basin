// Usage: node tools/osm-import.ts <overpass.json> [out.json] [--km 60] [--north 39.95] [--west -105.35]
// Turns an Overpass extract (see tools/osm-query.overpassql) into public/region/front-range.json, which the game loads in place of the built-in sketch.
// The real area (`--km` wide) is compressed into the 5 km playable square, so a game tile stands for km*1000/5120 metres of geography.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { osmToRegion } from '../src/sim/osm.ts';

const args = process.argv.slice(2), flag = (n: string, d: number) => { const i = args.indexOf(`--${n}`); if (i < 0) return d; const v = Number(args[i + 1]); args.splice(i, 2); return v; };
const km = flag('km', 60), north = flag('north', 39.95), west = flag('west', -105.35), slat = flag('slat', 39.7555), slon = flag('slon', -105.2211);
const [input, output = 'public/region/front-range.json'] = args;
if (!input) { console.error('usage: node tools/osm-import.ts <overpass.json> [out.json] [--km 60] [--north 39.95] [--west -105.35] [--slat 39.7555] [--slon -105.2211]'); process.exit(1); }
const region = osmToRegion(JSON.parse(readFileSync(input, 'utf8')), {
  id: 'front-range', name: 'Front Range: mountains to the airport', north, west, tileMeters: (km * 1000) / 5120, start: { lat: slat, lon: slon },
});
// shrink: a game tile spans km*1000/5120 m, so detail below a few metres, and tiny polygons, only cost download size
const tol = ((km * 1000) / 5120 / 111200) * 0.8, r5 = (n: number) => Math.round(n * 1e5) / 1e5;
type P = [number, number];
function dp(pts: P[], t: number): P[] {
  if (pts.length < 3) return pts;
  if (pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1] && pts.length > 4) { // closed ring: split at the far point so the chord is not degenerate
    let fi = 1, fd = -1; for (let i = 1; i < pts.length - 1; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; fi = i; } }
    return [...dp(pts.slice(0, fi + 1), t), ...dp(pts.slice(fi), t).slice(1)];
  }
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st: [number, number][] = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop()!; let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-12;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > md) { md = d; mi = i; } }
    if (md > t && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]).map(([a, b]) => [r5(a), r5(b)] as P);
}
const spanDeg = (p: P[]) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [y, x] of p) { a = Math.min(a, y); b = Math.max(b, y); c = Math.min(c, x); d = Math.max(d, x); } return Math.max(b - a, (d - c) * 0.77); };
region.roads.forEach((r) => { r.pts = dp(r.pts, tol); });
region.water.forEach((w) => { w.pts = dp(w.pts, tol); });
region.areas = region.areas.filter((a) => spanDeg(a.poly) > tol * 6).map((a) => ({ ...a, poly: dp(a.poly, tol) })).filter((a) => a.poly.length >= 4);
region.water = region.water.filter((w) => w.kind === 'river' || spanDeg(w.pts) > tol * 4);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(region));
console.log(`wrote ${output}: ${region.roads.length} roads, ${region.water.length} water, ${region.areas.length} areas, ${region.pois.length} pois, ${region.places.length} places`);
