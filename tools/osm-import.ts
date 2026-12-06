// Usage: node tools/osm-import.ts <overpass.json> [out.json] [--km 60] [--north 39.95] [--west -105.35]
// Turns an Overpass extract (see tools/osm-query.overpassql) into public/region/front-range.json, which the game loads in place of the built-in sketch.
// The real area (`--km` wide) is compressed into the 5 km playable square, so a game tile stands for km*1000/5120 metres of geography.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { osmToRegion } from '../src/sim/osm.ts';

const args = process.argv.slice(2), flag = (n: string, d: number) => { const i = args.indexOf(`--${n}`); if (i < 0) return d; const v = Number(args[i + 1]); args.splice(i, 2); return v; };
const km = flag('km', 60), north = flag('north', 39.95), west = flag('west', -105.35);
const [input, output = 'public/region/front-range.json'] = args;
if (!input) { console.error('usage: node tools/osm-import.ts <overpass.json> [out.json] [--km 60] [--north 39.95] [--west -105.35]'); process.exit(1); }
const region = osmToRegion(JSON.parse(readFileSync(input, 'utf8')), {
  id: 'front-range', name: 'Front Range: mountains to the airport', north, west, tileMeters: (km * 1000) / 5120, start: { lat: 39.7555, lon: -105.2211 },
});
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(region));
console.log(`wrote ${output}: ${region.roads.length} roads, ${region.water.length} water, ${region.areas.length} areas, ${region.pois.length} pois, ${region.places.length} places`);
