#!/usr/bin/env python3
"""Read an OpenStreetMap GeoPackage extract (BBBike / GDAL layout) and write the Overpass-style JSON that tools/osm-import.ts reads.
Usage: python3 tools/gpkg-to-overpass.py <file.gpkg> <out.json> [south west north east]
Map data (c) OpenStreetMap contributors, ODbL."""
import json, math, re, sqlite3, struct, sys

def wkb(buf, o=0):
    """Return (type, coordinates) for Point / LineString / Polygon / Multi* WKB, plus the new offset."""
    bo = '<' if buf[o] == 1 else '>'; t = struct.unpack_from(bo + 'I', buf, o + 1)[0] % 1000; o += 5
    if t == 1: x, y = struct.unpack_from(bo + 'dd', buf, o); return 1, (x, y), o + 16
    if t == 2:
        n = struct.unpack_from(bo + 'I', buf, o)[0]; o += 4
        pts = [struct.unpack_from(bo + 'dd', buf, o + 16 * i) for i in range(n)]; return 2, pts, o + 16 * n
    if t == 3:
        nr = struct.unpack_from(bo + 'I', buf, o)[0]; o += 4; rings = []
        for _ in range(nr):
            n = struct.unpack_from(bo + 'I', buf, o)[0]; o += 4
            rings.append([struct.unpack_from(bo + 'dd', buf, o + 16 * i) for i in range(n)]); o += 16 * n
        return 3, rings, o
    n = struct.unpack_from(bo + 'I', buf, o)[0]; o += 4; parts = []
    for _ in range(n):
        tt, g, o = wkb(buf, o); parts.append((tt, g))
    return t, parts, o

def geom(blob):
    flags = blob[3]; env = [0, 32, 48, 48, 64][(flags >> 1) & 7]
    return wkb(blob, 8 + env)[:2]

def polys(g):
    t, v = g
    if t == 3: return [v[0]] if v else []
    if t == 6: return [p[1][0] for p in v if p[1]]
    return []

def lines(g):
    t, v = g
    if t == 2: return [v]
    if t == 5: return [p[1] for p in v]
    return []

def hstore(s):
    return dict(re.findall(r'"([^"]+)"=>"((?:[^"\\]|\\.)*)"', s or ''))

S, W, N, E = (float(a) for a in sys.argv[3:7]) if len(sys.argv) >= 7 else (-90, -180, 90, 180)
db = sqlite3.connect(sys.argv[1]); out = []
inb = lambda pts: any(S <= y <= N and W <= x <= E for x, y in pts[:: max(1, len(pts) // 20)])
ll = lambda pts: [{'lat': y, 'lon': x} for x, y in pts]
area = lambda pts: abs(sum(pts[i][0] * math.cos(math.radians(pts[0][1])) * 111320 * pts[(i + 1) % len(pts)][1] * 111200 - pts[(i + 1) % len(pts)][0] * math.cos(math.radians(pts[0][1])) * 111320 * pts[i][1] * 111200 for i in range(len(pts)))) / 2
n = 0
def add(kind, tags, pts):
    global n; n += 1; out.append({'type': 'way', 'id': n, 'tags': {k: v for k, v in tags.items() if v}, 'geometry': ll(pts)})

for osm_id, name, hw, ww, rail, ot, blob in db.execute("select osm_id,name,highway,waterway,railway,other_tags,geom from lines where highway in ('motorway','trunk','primary','secondary','tertiary') or waterway in ('river','canal','stream')"):
    for ln in lines(geom(blob)):
        if inb(ln): add('l', {'highway': hw, 'waterway': ww, 'name': name, 'ref': hstore(ot).get('ref')}, ln)
for osm_id, name, ot, blob, *cols in db.execute("select osm_id,name,other_tags,geom,natural,landuse,leisure,amenity,shop,tourism,building,aeroway from multipolygons where natural in ('water','wood','bare_rock','scree') or landuse in ('residential','commercial','retail','industrial','forest','farmland','meadow','grass','recreation_ground','cemetery','reservoir') or leisure in ('park','golf_course','nature_reserve','stadium') or amenity in ('hospital','police','fire_station','school','college','university','fuel','place_of_worship','pharmacy','library','restaurant') or shop in ('supermarket','convenience','mall','department_store','doityourself','hardware') or tourism in ('hotel','motel') or aeroway in ('aerodrome','terminal') or building in ('warehouse','industrial','farm','barn','commercial','retail','hospital','school','church')"):
    nat, lu, lei, am, sh, tu, b, aero = cols
    for pl in polys(geom(blob)):
        if len(pl) < 4 or not inb(pl): continue
        if b and not (nat or lu or lei or am or sh or tu) and area(pl) < 2500: continue
        add('p', {'natural': nat, 'landuse': lu, 'leisure': lei, 'amenity': am, 'shop': sh, 'tourism': tu, 'building': b, 'aeroway': aero, 'name': name}, pl)
for osm_id, name, place, ot, blob in db.execute("select osm_id,name,place,other_tags,geom from points where (place in ('city','town','village','suburb','neighbourhood','hamlet') and name is not null) or other_tags like '%\"natural\"=>\"peak\"%'"):
    g = geom(blob)
    if g[0] != 1: continue
    x, y = g[1]
    if not (S <= y <= N and W <= x <= E): continue
    t = {'name': name}
    if place: t['place'] = place
    else: t['natural'] = 'peak'
    n += 1; out.append({'type': 'node', 'id': n, 'lat': y, 'lon': x, 'tags': t})
json.dump({'elements': out}, open(sys.argv[2], 'w'))
print(f'{len(out)} elements')
