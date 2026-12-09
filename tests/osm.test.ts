import { expect, it } from 'vitest';
import { osmToRegion, OsmJson } from '../src/sim/osm';
import { RegionWorld } from '../src/sim/worldgen';

const ring = (lat: number, lon: number, d: number) => [[lat, lon], [lat, lon + d], [lat - d, lon + d], [lat - d, lon], [lat, lon]].map(([a, b]) => ({ lat: a, lon: b }));
const sample: OsmJson = {
  elements: [
    { type: 'way', id: 1, tags: { highway: 'motorway', ref: 'I 70' }, geometry: [{ lat: 39.7, lon: -105.28 }, { lat: 39.76, lon: -105.1 }] },
    { type: 'way', id: 2, tags: { highway: 'residential' }, geometry: [{ lat: 39.7, lon: -105.28 }, { lat: 39.71, lon: -105.28 }] },
    { type: 'way', id: 3, tags: { waterway: 'river' }, geometry: [{ lat: 39.76, lon: -105.28 }, { lat: 39.77, lon: -105.1 }] },
    { type: 'way', id: 4, tags: { landuse: 'residential' }, geometry: ring(39.78, -105.2, 0.1) },
    { type: 'way', id: 5, tags: { amenity: 'hospital', name: 'Mercy Brand Hospital' }, geometry: ring(39.75, -105.15, 0.002) },
    { type: 'node', id: 6, lat: 39.7555, lon: -105.2211, tags: { place: 'town', name: 'Golden' } },
  ],
};
it('converts an Overpass extract: keeps arterials, drops local roads, genericises names', () => {
  const r = osmToRegion(sample, { id: 't', name: 't', north: 39.83, west: -105.29, start: { lat: 39.7555, lon: -105.2211 } });
  expect(r.roads).toHaveLength(1); expect(r.roads[0].cls).toBe('hwy');
  expect(r.water).toHaveLength(1); expect(r.areas[0].kind).toBe('suburb');
  expect(r.pois[0].kind).toBe('hospital'); expect(r.pois[0].name).not.toMatch(/Mercy/);
  expect(r.places[0].name).toBe('Golden');
  const w = new RegionWorld(r);
  expect(w.get(100, 40).own.length + w.get(101, 40).own.length + w.get(60, 40).own.length).toBeGreaterThanOrEqual(0); // generates without throwing
});
