import type { LL, RegionData } from './region';

/**
 * The playable square: 5 km x 5 km (640 x 640 tiles of 7.8 m, 20 x 20 sectors of 32 tiles = 250 m), laid out west to east in five bands:
 *   0-1.25 km   Rocky Mountains, the high tunnel, Boulder, the red-rock amphitheater
 *   1.25-2.25   Golden, Lakewood, Littleton (the first fully playable slice runs Golden -> west Denver along the interstate)
 *   2.25-3.25   Downtown, the stadium, the state capitol, the rail station
 *   3.25-4.25   Thornton, Aurora, the big mall, the amusement park, Parker
 *   4.25-5.0    Air base and the international airport
 * The real geography is compressed heavily, so zones follow these bands, not true positions. Venue and business names are generic.
 * Hand-authored (NOT surveyed): `tools/osm-import.ts` produces the same shape from OpenStreetMap (ODbL) and replaces this when
 * `public/region/front-range.json` exists.
 */
export const REGION_N = 640;
const TM = 5000 / REGION_N, NORTH = 39.83, WEST = -105.29;
const latSpan = (REGION_N * TM) / 111200;
const lonSpan = (REGION_N * TM) / (111320 * Math.cos(((NORTH - latSpan / 2) * Math.PI) / 180));
/** Tile coordinates (x east, y south) to [lat, lon]. */
const T = (x: number, y: number): LL => [NORTH - (y / REGION_N) * latSpan, WEST + (x / REGION_N) * lonSpan];
const line = (...p: [number, number][]) => p.map(([x, y]) => T(x, y));
const rect = (x0: number, y0: number, x1: number, y1: number): LL[] => [T(x0, y0), T(x1, y0), T(x1, y1), T(x0, y1)];
const poi = (kind: string, name: string, x: number, y: number) => { const [lat, lon] = T(x, y); return { kind, name, lat, lon }; };
const place = (kind: string, name: string, x: number, y: number) => { const [lat, lon] = T(x, y); return { kind, name, lat, lon }; };
const [sLat, sLon] = T(196, 300);

export const FRONT_RANGE_SEED: RegionData = {
  id: 'front-range', name: 'Front Range: mountains to the airport', attribution: 'Hand-drawn sketch of the Front Range (approximate). Imported map data, when present, is © OpenStreetMap contributors (ODbL).',
  north: NORTH, west: WEST, tileMeters: 5000 / 5120,
  start: { lat: sLat, lon: sLon },
  roads: [
    { cls: 'hwy', name: 'Interstate 70', pts: line([4, 292], [60, 296], [120, 300], [196, 304], [260, 300], [330, 296], [420, 290], [500, 270], [560, 240], [620, 215]) },
    { cls: 'hwy', name: 'Interstate 25', pts: line([338, 0], [336, 140], [338, 296], [345, 420], [352, 640]) },
    { cls: 'hwy', name: 'Interstate 225', pts: line([345, 420], [400, 380], [470, 360], [500, 300]) },
    { cls: 'hwy', name: 'Beltway', pts: line([150, 470], [220, 500], [300, 520], [360, 520], [440, 500], [520, 470], [580, 420], [600, 330], [590, 250]) },
    { cls: 'hwy', name: 'Boulder Turnpike', pts: line([336, 140], [300, 120], [240, 100], [180, 80], [130, 64]) },
    { cls: 'hwy', name: 'Airport Highway', pts: line([470, 330], [520, 300], [570, 250], [622, 190]) },
    { cls: 'art', name: 'Foothills Highway', pts: line([196, 304], [192, 200], [188, 130], [130, 64]) },
    { cls: 'art', name: 'Canyon Road', pts: line([196, 304], [150, 330], [120, 400], [140, 360]) },
    { cls: 'art', name: 'Sixth Avenue', pts: line([196, 340], [260, 342], [330, 344]) },
    { cls: 'art', name: 'Colfax Avenue', pts: line([196, 322], [280, 322], [338, 322], [420, 322], [500, 322]) },
    { cls: 'art', name: 'Hampden Avenue', pts: line([176, 420], [260, 420], [338, 420]) },
    { cls: 'art', name: 'Littleton Road', pts: line([238, 330], [244, 420], [250, 520]) },
    { cls: 'art', name: 'Federal Boulevard', pts: line([300, 0], [300, 640]) },
    { cls: 'art', name: 'Wadsworth Boulevard', pts: line([260, 40], [260, 600]) },
    { cls: 'art', name: 'Parker Road', pts: line([420, 322], [470, 420], [520, 560]) },
    { cls: 'art', name: 'Quebec Street', pts: line([400, 60], [400, 600]) },
    { cls: 'art', name: 'Airport Boulevard', pts: line([560, 100], [560, 560]) },
    { cls: 'art', name: 'Airfield Road', pts: line([520, 400], [570, 380], [620, 360]) },
    { cls: 'art', name: 'Thornton Parkway', pts: line([380, 110], [460, 110], [540, 110]) },
    { cls: 'hwy', name: 'Runway 17', pts: line([600, 130], [604, 250]) },
    { cls: 'hwy', name: 'Runway 25', pts: line([566, 380], [632, 380]) },
  ],
  water: [
    { kind: 'river', width: 26, pts: line([326, 0], [330, 120], [326, 260], [334, 330], [330, 440], [338, 560], [334, 640]) }, // river through downtown
    { kind: 'river', width: 14, pts: line([150, 300], [200, 286], [260, 290], [326, 300]) },
    { kind: 'river', width: 14, pts: line([140, 392], [200, 400], [262, 380], [326, 372]) },
    { kind: 'river', width: 14, pts: line([520, 520], [470, 440], [420, 380], [334, 340]) }, // the creek by the mall
    { kind: 'lake', pts: rect(272, 240, 282, 248) },
    { kind: 'lake', pts: rect(210, 440, 232, 452) },
    { kind: 'lake', pts: rect(440, 310, 452, 322) },
    { kind: 'lake', pts: rect(150, 70, 166, 80) },
  ],
  areas: [
    { kind: 'suburb', poly: rect(160, 0, 540, 640) },
    { kind: 'farm', poly: rect(540, 0, 640, 640) },
    { kind: 'farm', poly: rect(160, 0, 330, 56) },
    { kind: 'mountain', poly: [T(0, 0), T(150, 0), T(144, 90), T(156, 190), T(150, 300), T(160, 410), T(148, 520), T(156, 640), T(0, 640)] },
    { kind: 'forest', poly: rect(150, 0, 172, 640) },
    { kind: 'mesa', poly: rect(176, 160, 212, 196) },
    { kind: 'mesa', poly: rect(180, 360, 214, 390) },
    { kind: 'forest', poly: rect(118, 346, 164, 378) },
    { kind: 'park', poly: rect(266, 236, 288, 252) },
    { kind: 'park', poly: rect(196, 436, 246, 456) },
    { kind: 'urban', poly: rect(80, 36, 150, 92) },
    { kind: 'urban', poly: rect(176, 282, 220, 318) },
    { kind: 'urban', poly: rect(220, 296, 292, 340) },
    { kind: 'urban', poly: rect(222, 450, 270, 490) },
    { kind: 'urban', poly: rect(310, 262, 420, 340) },
    { kind: 'urban', poly: rect(400, 350, 440, 390) },
    { kind: 'urban', poly: rect(420, 96, 490, 140) },
    { kind: 'urban', poly: rect(440, 300, 520, 360) },
    { kind: 'urban', poly: rect(500, 540, 548, 580) },
    { kind: 'industrial', poly: rect(176, 308, 196, 322) },
    { kind: 'industrial', poly: rect(296, 238, 340, 262) },
    { kind: 'industrial', poly: rect(420, 270, 470, 296) },
    { kind: 'industrial', poly: rect(540, 340, 640, 420) },
    { kind: 'industrial', poly: rect(580, 100, 640, 160) },
  ],
  pois: [
    // mountains and the foothills
    poi('depot', 'Tunnel Control Station', 14, 288),
    poi('stadium', 'Red Amphitheater', 140, 362),
    poi('cabin', 'Ridge Cabin', 70, 200),
    // Boulder
    poi('school', 'Boulder High School', 110, 70),
    poi('hospital', 'Boulder General Hospital', 96, 54),
    poi('grocery', 'Flatiron Market', 124, 80),
    // Golden / Lakewood
    poi('fire', 'Golden Fire Station', 186, 296),
    poi('police', 'Golden Police', 206, 292),
    poi('brewery', 'Clear Creek Brewery', 214, 312),
    poi('grocery', 'Main Street Market', 200, 282),
    poi('gas', 'Foothills Fuel', 212, 330),
    poi('hospital', 'Lakewood Medical Center', 252, 322),
    poi('mall', 'Mills Mall', 238, 360),
    poi('depot', 'Federal Campus', 268, 340),
    poi('school', 'Lakewood High School', 244, 290),
    poi('police', 'Lakewood Police', 226, 340),
    poi('grocery', 'Valley Foods', 280, 312),
    poi('church', 'Hillside Chapel', 190, 270),
    // Littleton
    poi('school', 'Littleton High School', 240, 480),
    poi('grocery', 'Platte Market', 256, 470),
    poi('fire', 'Littleton Fire Station', 232, 460),
    poi('hospital', 'Littleton Hospital', 250, 500),
    poi('library', 'Littleton Library', 262, 484),
    // Downtown
    poi('stadium', 'The Stadium', 330, 330),
    poi('depot', 'Rail Station', 352, 286),
    poi('hotel', 'Capitol Hotel', 372, 300),
    poi('library', 'State Capitol', 384, 306),
    poi('stadium', 'Amusement Park', 316, 272),
    poi('hospital', 'Downtown Hospital', 396, 316),
    poi('police', 'Central Police', 362, 318),
    poi('fire', 'Central Fire Station', 346, 308),
    poi('grocery', 'Market Hall', 340, 290),
    poi('hardware', 'Hardware Barn', 322, 306),
    // Thornton, Aurora, Parker
    poi('grocery', 'Thornton Market', 440, 114),
    poi('school', 'Thornton High School', 460, 126),
    poi('hospital', 'Thornton Hospital', 432, 104),
    poi('fire', 'Thornton Fire Station', 476, 110),
    poi('mall', 'Creekside Mall', 420, 372),
    poi('hospital', 'Aurora Medical Center', 480, 330),
    poi('police', 'Aurora Police', 458, 340),
    poi('school', 'Aurora High School', 494, 316),
    poi('gas', 'Interchange Fuel', 440, 308),
    poi('grocery', 'Parker Market', 520, 556),
    poi('school', 'Parker High School', 536, 566),
    poi('fire', 'Parker Fire Station', 508, 548),
    // air base and airport
    poi('depot', 'Air Base Headquarters', 580, 366),
    poi('warehouse', 'Hangar A', 600, 396),
    poi('warehouse', 'Hangar B', 570, 404),
    poi('police', 'Base Security', 556, 372),
    poi('hospital', 'Base Clinic', 590, 352),
    poi('terminal', 'Airport Terminal', 590, 172),
    poi('warehouse', 'Cargo Hangar', 620, 142),
    poi('fire', 'Airport Fire Station', 570, 190),
    poi('hotel', 'Airport Hotel', 560, 160),
    poi('farm', 'Prairie Farm', 530, 40),
    poi('farm', 'Dry Creek Farm', 600, 560),
    poi('farm', 'Hillcrest Farm', 420, 600),
    poi('diner', 'Route Diner', 300, 150),
    poi('gas', 'Prairie Fuel', 560, 300),
  ],
  places: [
    place('town', 'Boulder', 114, 64), place('town', 'Golden', 196, 300), place('town', 'Lakewood', 244, 322), place('town', 'Littleton', 250, 480),
    place('town', 'Downtown', 360, 300), place('town', 'Thornton', 450, 116), place('town', 'Aurora', 480, 326), place('town', 'Parker', 524, 560),
    place('town', 'Air Base', 582, 372), place('town', 'Airport', 592, 172),
    place('peak', 'Eisenhower Tunnel', 14, 292), place('peak', 'The Foothills', 150, 220), place('peak', 'Red Rocks', 140, 362), place('peak', 'Table Mesa', 194, 178),
    place('water', 'River', 332, 200), place('water', 'Clear Creek', 240, 288), place('water', 'Cherry Creek', 400, 372),
  ],
};
