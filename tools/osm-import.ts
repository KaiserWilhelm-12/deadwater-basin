// Usage: node tools/osm-import.ts <overpass.json> [out.json]
// Turns an Overpass extract (see tools/osm-query.overpassql) into public/region/front-range.json, which the game loads in place of the built-in sketch.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { osmToRegion } from '../src/sim/osm.ts';

const [, , input, output = 'public/region/front-range.json'] = process.argv;
if (!input) { console.error('usage: node tools/osm-import.ts <overpass.json> [out.json]'); process.exit(1); }
const region = osmToRegion(JSON.parse(readFileSync(input, 'utf8')), {
  id: 'front-range', name: 'Front Range: Golden to West Denver', north: 39.83, west: -105.29, start: { lat: 39.7555, lon: -105.2211 },
});
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(region));
console.log(`wrote ${output}: ${region.roads.length} roads, ${region.water.length} water, ${region.areas.length} areas, ${region.pois.length} pois, ${region.places.length} places`);
