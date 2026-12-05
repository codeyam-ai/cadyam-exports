# Basemap for the bus-stop map: Montgomery County's outline (Census cartographic
# boundary, 1:500k) and the Ride On route network (GTFS shapes, simplified),
# with each route's weekday trips.
import struct, json, csv, os, collections
D = os.path.dirname(os.path.abspath(__file__))
def county(geoid='24031'):
    base = D + '/dl/county/cb_2023_us_county_500k'
    dbf = open(base + '.dbf', 'rb').read()
    n, hl, rl = struct.unpack('<xxxxIHH', dbf[:12])
    fields = []; o = 32
    while dbf[o] != 0x0D:
        fields.append((dbf[o:o+11].split(b'\0')[0].decode(), dbf[o+16])); o += 32
    idx = None
    for i in range(n):
        rec = dbf[hl + i * rl + 1: hl + (i + 1) * rl]; p = 0; vals = {}
        for f, ln in fields: vals[f] = rec[p:p+ln].decode('latin1').strip(); p += ln
        if vals.get('GEOID') == geoid: idx = i; break
    shx = open(base + '.shx', 'rb').read(); off = struct.unpack('>I', shx[100 + idx * 8: 104 + idx * 8])[0] * 2
    shp = open(base + '.shp', 'rb').read(); c = off + 8
    st, = struct.unpack('<i', shp[c:c+4]); npart, npt = struct.unpack('<ii', shp[c+36:c+44])
    parts = list(struct.unpack('<%di' % npart, shp[c+44:c+44+4*npart])) + [npt]; q = c + 44 + 4 * npart
    pts = [struct.unpack('<dd', shp[q+16*k:q+16*k+16]) for k in range(npt)]
    return [[[round(x, 5), round(y, 5)] for x, y in pts[parts[k]:parts[k+1]]] for k in range(npart)]
def simplify(pts, tol):
    if len(pts) < 3: return pts
    def d(p, a, b):
        ax, ay = a; bx, by = b; px, py = p; dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy
        t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
        return ((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2) ** 0.5
    keep = [0, len(pts) - 1]; stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop(); best, bi = 0, None
        for k in range(i + 1, j):
            v = d(pts[k], pts[i], pts[j])
            if v > best: best, bi = v, k
        if bi is not None and best > tol: keep.append(bi); stack += [(i, bi), (bi, j)]
    return [pts[k] for k in sorted(keep)]
rings = county()
g = D + '/dl/gtfs/'
wk = {r['service_id'] for r in csv.DictReader(open(g + 'calendar.txt')) if r['monday'] == '1'}
rname = {r['route_id']: r['route_short_name'] for r in csv.DictReader(open(g + 'routes.txt'))}
trips_by_shape = collections.Counter(); shape_route = {}
for r in csv.DictReader(open(g + 'trips.txt')):
    if r['service_id'] in wk: trips_by_shape[r['shape_id']] += 1
    shape_route[r['shape_id']] = rname.get(r['route_id'], '')
shapes = collections.defaultdict(list)
for r in csv.DictReader(open(g + 'shapes.txt')):
    shapes[r['shape_id']].append((int(r['shape_pt_sequence']), float(r['shape_pt_lon']), float(r['shape_pt_lat'])))
# One line per route: its most-run shape (the main pattern), weekday trips summed over the route.
by_route = collections.defaultdict(list)
for sid, pts in shapes.items(): by_route[shape_route.get(sid, '')].append(sid)
feats = []
for rt, sids in by_route.items():
    tot = sum(trips_by_shape[s] for s in sids)
    if not tot: continue
    main = max(sids, key=lambda s: (trips_by_shape[s], len(shapes[s])))
    pts = [[p[1], p[2]] for p in sorted(shapes[main])]
    pts = [[round(x, 5), round(y, 5)] for x, y in simplify(pts, 0.00012)]
    feats.append({'type': 'Feature', 'properties': {'route': rt, 'weekday_trips': tot}, 'geometry': {'type': 'LineString', 'coordinates': pts}})
json.dump({'type': 'FeatureCollection', 'features': feats}, open(D + '/data/routes.geojson', 'w'), separators=(',', ':'))
json.dump({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {'name': 'Montgomery County'}, 'geometry': {'type': 'Polygon', 'coordinates': [simplify(r, 0.0004) for r in rings]}}]}, open(D + '/data/county.geojson', 'w'), separators=(',', ':'))
print('routes', len(feats), 'county rings', len(rings), [len(r) for r in rings])
