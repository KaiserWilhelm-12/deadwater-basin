import type { AreaKind, LL, RegionData, RoadClass } from './region';

/** Overpass `out geom` JSON, the parts we read. */
export interface OsmElement {
  type: 'node' | 'way' | 'relation'; id: number; lat?: number; lon?: number;
  tags?: Record<string, string>; geometry?: { lat: number; lon: number }[];
  members?: { type: string; role: string; geometry?: { lat: number; lon: number }[] }[];
}
export interface OsmJson { elements: OsmElement[] }

const HWY: Record<string, RoadClass> = { motorway: 'hwy', trunk: 'hwy', primary: 'art', secondary: 'art', tertiary: 'col' };
const LANDUSE: Record<string, AreaKind> = {
  residential: 'suburb', commercial: 'urban', retail: 'urban', industrial: 'industrial', forest: 'forest', farmland: 'farm', meadow: 'farm', grass: 'park',
  recreation_ground: 'park', cemetery: 'park', village_green: 'park',
};
/** Generic names only: OSM business names are brands and are never copied. */
const GENERIC: Record<string, string> = {
  hospital: 'General Hospital', police: 'Police Station', fire: 'Fire Station', grocery: 'Corner Market', school: 'School', gas: 'Fuel Stop', mall: 'Shopping Centre',
  stadium: 'Stadium', warehouse: 'Warehouse', church: 'Chapel', pharmacy: 'Pharmacy', library: 'Library', hotel: 'Motel', depot: 'Depot', farm: 'Farm', hardware: 'Hardware', diner: 'Diner',
};

function poiKind(t: Record<string, string>): string | null {
  const a = t.amenity, sh = t.shop, b = t.building;
  if (a === 'hospital') return 'hospital';
  if (a === 'police') return 'police';
  if (a === 'fire_station') return 'fire';
  if (a === 'school' || a === 'college' || a === 'university') return 'school';
  if (a === 'fuel') return 'gas';
  if (a === 'place_of_worship') return 'church';
  if (a === 'pharmacy') return 'pharmacy';
  if (a === 'library') return 'library';
  if (a === 'restaurant' || a === 'cafe' || a === 'fast_food') return 'diner';
  if (sh === 'supermarket' || sh === 'convenience' || sh === 'grocery') return 'grocery';
  if (sh === 'mall' || sh === 'department_store') return 'mall';
  if (sh === 'doityourself' || sh === 'hardware') return 'hardware';
  if (t.leisure === 'stadium') return 'stadium';
  if (t.tourism === 'hotel' || t.tourism === 'motel') return 'hotel';
  if (b === 'warehouse' || b === 'industrial') return 'warehouse';
  if (b === 'farm' || b === 'barn') return 'farm';
  return null;
}

const centroid = (g: { lat: number; lon: number }[]): LL => [g.reduce((a, p) => a + p.lat, 0) / g.length, g.reduce((a, p) => a + p.lon, 0) / g.length];
const toLL = (g: { lat: number; lon: number }[]): LL[] => g.map((p) => [p.lat, p.lon]);

/** Rough ground area (m²) of a footprint, planar approximation. */
function areaM2(g: { lat: number; lon: number }[]): number {
  const k = Math.cos((g[0].lat * Math.PI) / 180) * 111320, l = 111200;
  let a = 0;
  for (let i = 0; i < g.length; i++) { const p = g[i], q = g[(i + 1) % g.length]; a += p.lon * k * (q.lat * l) - q.lon * k * (p.lat * l); }
  return Math.abs(a) / 2;
}

/**
 * Convert an Overpass extract into RegionData. Roads below tertiary are dropped (at 64 m per tile the game generates its own street
 * lattice inside residential/commercial areas), small buildings become that lattice, large ones become named-by-kind points of interest.
 */
export function osmToRegion(osm: OsmJson, opts: { id: string; name: string; north: number; west: number; tileMeters?: number; start: { lat: number; lon: number }; maxPois?: number }): RegionData {
  const roads: RegionData['roads'] = [], water: RegionData['water'] = [], areas: RegionData['areas'] = [], places: RegionData['places'] = [];
  const poiCand: { kind: string; lat: number; lon: number; area: number }[] = [];
  const seenRoad = new Set<string>();
  for (const e of osm.elements) {
    const t = e.tags ?? {};
    if (e.type === 'node' && e.lat !== undefined && e.lon !== undefined && t.name && ['city', 'town', 'village', 'suburb', 'neighbourhood', 'hamlet'].includes(t.place ?? '')) {
      places.push({ kind: t.place === 'city' || t.place === 'town' ? 'town' : 'hamlet', name: t.name, lat: e.lat, lon: e.lon });
      continue;
    }
    if (e.type === 'node' && e.lat !== undefined && e.lon !== undefined && t.natural === 'peak' && t.name) { places.push({ kind: 'peak', name: t.name, lat: e.lat, lon: e.lon }); continue; }
    const g = e.geometry;
    if (!g || g.length < 2) continue;
    if (t.highway && HWY[t.highway] && !t.highway.endsWith('_link')) {
      const cls = HWY[t.highway], key = `${t.ref ?? t.name ?? e.id}`;
      roads.push({ cls, pts: toLL(g), name: t.name ?? t.ref });
      seenRoad.add(key);
      continue;
    }
    if (t.waterway === 'river' || t.waterway === 'canal' || (t.waterway === 'stream' && t.name)) { water.push({ kind: 'river', pts: toLL(g), width: t.waterway === 'river' ? 26 : 10 }); continue; }
    const closed = g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon;
    if (closed && (t.natural === 'water' || t.landuse === 'reservoir')) { if (areaM2(g) > 3000) water.push({ kind: 'lake', pts: toLL(g) }); continue; }
    if (closed && (t.natural === 'wood' || t.landuse === 'forest')) { areas.push({ kind: 'forest', poly: toLL(g) }); continue; }
    if (closed && (t.natural === 'bare_rock' || t.natural === 'scree' || t.natural === 'cliff')) { areas.push({ kind: 'mountain', poly: toLL(g) }); continue; }
    if (closed && t.leisure && ['park', 'golf_course', 'nature_reserve', 'pitch'].includes(t.leisure)) { areas.push({ kind: 'park', poly: toLL(g) }); continue; }
    if (closed && t.landuse && LANDUSE[t.landuse]) { areas.push({ kind: LANDUSE[t.landuse], poly: toLL(g) }); continue; }
    const k = poiKind(t);
    if (k) { const c = centroid(g), a = areaM2(g.length > 2 ? g : [g[0], g[0], g[0]]); poiCand.push({ kind: k, lat: c[0], lon: c[1], area: a }); }
    else if (t.building && closed) { const a = areaM2(g); if (a > 2500) { const c = centroid(g); poiCand.push({ kind: 'warehouse', lat: c[0], lon: c[1], area: a }); } }
  }
  // keep the biggest few, spaced out: a region only has room for so many
  poiCand.sort((a, b) => b.area - a.area);
  const pois: RegionData['pois'] = [], counts: Record<string, number> = {};
  for (const c of poiCand) {
    if (pois.length >= (opts.maxPois ?? 140)) break;
    if (pois.some((p) => Math.abs(p.lat - c.lat) < 0.0012 && Math.abs(p.lon - c.lon) < 0.0015)) continue;
    counts[c.kind] = (counts[c.kind] ?? 0) + 1;
    pois.push({ kind: c.kind, name: `${GENERIC[c.kind] ?? 'Building'} ${counts[c.kind]}`, lat: c.lat, lon: c.lon });
  }
  void seenRoad;
  return {
    id: opts.id, name: opts.name, attribution: '© OpenStreetMap contributors (ODbL). Business names are replaced with generic ones.',
    north: opts.north, west: opts.west, tileMeters: opts.tileMeters ?? 5000 / 5120, roads, water, areas, pois, places, start: opts.start,
  };
}
