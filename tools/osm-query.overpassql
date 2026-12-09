/* Overpass QL for a 60 km x 60 km window from the foothills to the airport, which the importer compresses into the 5 km playable square. Run it at https://overpass-turbo.eu (Export > raw OSM data) or:
 *   curl -o front-range.osm.json --data-urlencode data@tools/osm-query.overpassql https://overpass-api.de/api/interpreter
 * Then: node tools/osm-import.ts front-range.osm.json
 * Data is © OpenStreetMap contributors, ODbL: keep the attribution that the importer writes into the region file.
 */
[out:json][timeout:180][bbox:39.41,-105.35,39.95,-104.66];
(
  way[highway~"^(motorway|trunk|primary|secondary|tertiary)$"];
  way[waterway~"^(river|canal|stream)$"];
  way[natural~"^(water|wood|bare_rock|scree)$"];
  way[landuse~"^(residential|commercial|retail|industrial|forest|farmland|meadow|reservoir|recreation_ground|cemetery)$"];
  way[leisure~"^(park|golf_course|nature_reserve|stadium)$"];
  way[amenity~"^(hospital|police|fire_station|school|college|university|fuel|place_of_worship|pharmacy|library)$"];
  way[shop~"^(supermarket|mall|department_store|doityourself)$"];
  way[building~"^(warehouse|industrial|farm|barn)$"];
  node[place~"^(city|town|village|suburb|hamlet)$"];
  node[natural=peak][name];
);
out geom;
