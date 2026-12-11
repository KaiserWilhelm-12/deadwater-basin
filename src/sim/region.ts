/** [latitude, longitude] in degrees. */
export type LL = [number, number];
export type RoadClass = 'hwy' | 'art' | 'col';
export type AreaKind = 'urban' | 'suburb' | 'industrial' | 'forest' | 'mountain' | 'mesa' | 'park' | 'farm';

/**
 * A real-world region described in geographic coordinates. Two producers fill it: `regionSeed.ts` (hand-authored, used when no OSM
 * extract is shipped) and `tools/osm-import.mjs` (OpenStreetMap, ODbL). `rasterizeRegion` turns it into the tile map the game plays on.
 */
export interface RegionData {
  id: string; name: string; attribution: string;
  /** North-west corner of the playable square, and metres per game tile (5000 / 5120: the square is 5 km). */
  north: number; west: number; tileMeters: number;
  roads: { cls: RoadClass; pts: LL[]; name?: string }[];
  /** River width in metres. */
  water: { kind: 'river' | 'lake'; pts: LL[]; width?: number }[];
  areas: { kind: AreaKind; poly: LL[] }[];
  pois: { kind: string; name: string; lat: number; lon: number }[];
  places: { kind: string; name: string; lat: number; lon: number }[];
  start: { lat: number; lon: number };
  /** Optional city core: a dense downtown grid is laid over this point, and open ground within `ring` metres becomes city blocks. */
  core?: CityCore;
}
export interface CityCore { name: string; lat: number; lon: number; ring: number }

/** City cores by region id, for extracts that do not carry one (OpenStreetMap has no landuse over most of central Denver, so it would read as prairie). */
export const CITY_CORES: Record<string, CityCore> = {
  'front-range': { name: 'Downtown', lat: 39.749, lon: -104.9932, ring: 6000 },
};

/** Footprint (w x h tiles, one tile = about 1 m) per point-of-interest kind. Generic buildings only: no brands. */
export const POI_SIZE: Record<string, [number, number]> = {
  hospital: [60, 34], police: [34, 24], fire: [30, 22], grocery: [48, 28], school: [60, 30], gas: [22, 16], mall: [90, 50], stadium: [84, 56],
  brewery: [50, 30], warehouse: [54, 30], church: [28, 20], farm: [26, 16], depot: [50, 26], hotel: [44, 24], terminal: [110, 40], diner: [24, 16],
  pharmacy: [26, 18], hardware: [40, 24], library: [34, 22], cabin: [16, 12],
};

/** Ground variety: 0 grass, 1 dry prairie, 2 forest floor, 3 rock and scree. */
export const BIOME = { grass: 0, prairie: 1, forest: 2, rock: 3 } as const;
