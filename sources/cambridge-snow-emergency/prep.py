# Cambridge snow-emergency lookup: for every address, is its side of its
# street a snow-emergency tow route, and where are the nearest free
# snow-emergency garage and the nearest salt barrel?  Plus the basemap
# layers for the 3D city (buildings with heights, street centrelines, tow
# routes offset to the side they cover).
# All from the City of Cambridge GIS repository (ODC PDDL).
import json, csv, math, os, re, collections
D = os.path.dirname(os.path.abspath(__file__))
L = lambda n: json.load(open(D + '/dl/' + n))
LAT0, LON0 = 42.375, -71.11
KX, KY = 111320 * math.cos(LAT0 * math.pi / 180), 110574
def m(lon, lat): return ((lon - LON0) * KX, (lat - LAT0) * KY)
def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dy * dy
    t = 0 if L2 == 0 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy), t, (dx, dy)
def line_dist(p, pts):
    best = (1e9, None)
    for i in range(len(pts) - 1):
        d, t, v = seg_dist(p, pts[i], pts[i + 1])
        if d < best[0]: best = (d, (i, t, v))
    return best
def parts(g):
    return g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]

# ---- tow routes ------------------------------------------------------------
tow = []
for f in L('DPW_SnowEmergencyTowRoutes.geojson')['features']:
    p = f['properties']
    for line in parts(f['geometry']):
        tow.append({'street': p['street'], 'side': (p['side'] or 'both').lower(), 'type': (p['type'] or '').lower(), 'route': p['route'], 'pts': [m(*q[:2]) for q in line], 'll': line})

# ---- centrelines: which blocks lie under a tow route ------------------------
cl = []
for f in L('centerlines.geojson')['features']:
    p = f['properties']; g = f['geometry']
    if not g: continue
    for line in parts(g):
        pts = [m(*q[:2]) for q in line]
        # sample along the block; it is towed if most samples sit on one tow line
        samples = []
        for i in range(len(pts) - 1):
            for k in range(4): samples.append((pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / 4, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / 4))
        samples.append(pts[-1])
        votes = collections.Counter()
        for s in samples:
            for j, t in enumerate(tow):
                if abs(s[0] - t['pts'][0][0]) > 3000 and abs(s[1] - t['pts'][0][1]) > 3000: continue
                if line_dist(s, t['pts'])[0] < 12: votes[j] += 1
        tj, n = (votes.most_common(1)[0] if votes else (None, 0))
        towed = tj is not None and n >= 0.6 * len(samples)
        cl.append({'street': p.get('Street') or '', 'name': (p.get('Street_Name') or '').lower(), 'lf': p.get('L_From') or 0, 'lt': p.get('L_To') or 0, 'rf': p.get('R_From') or 0, 'rt': p.get('R_To') or 0,
                   'pts': pts, 'll': line, 'tow': tow[tj] if towed else None})
print('blocks', len(cl), 'towed blocks', sum(1 for c in cl if c['tow']))

# Which side of a block holds odd numbers: left if its left range is odd.
def odd_side(c):
    for a in (c['lf'], c['lt']):
        if a: return 'L' if a % 2 else 'R'
    for a in (c['rf'], c['rt']):
        if a: return 'R' if a % 2 else 'L'
    return None

# ---- addresses ---------------------------------------------------------------
by_street = collections.defaultdict(list)
for c in cl: by_street[c['street'].lower()].append(c)
lots = [(f['properties']['Name'], f['properties']['Address'], f['properties']['Owner'], f['geometry']['coordinates']) for f in L('TRAFFIC_SnowEmergencyParking.geojson')['features']]
barrels = [(f['properties']['Location'], f['properties']['Street'], f['geometry']['coordinates']) for f in L('DPW_SaltBarrels.geojson')['features']]
rows = []; stats = collections.Counter(); seen = set()
for f in L('ADDRESS_AddressPoints.geojson')['features']:
    p = f['properties']; addr = (p.get('Full_Addr') or '').strip()
    if not addr or addr in seen: continue
    seen.add(addr)
    lon, lat = p.get('lon'), p.get('lat')
    if lon is None: lon, lat = f['geometry']['coordinates'][:2]
    num = re.match(r'(\d+)', str(p.get('StNm') or '')); num = int(num.group(1)) if num else None
    st = (p.get('StName') or '').lower(); P = m(lon, lat)
    cands = by_street.get(st, [])
    blk = None
    if num is not None:
        inr = [c for c in cands if min(c['lf'], c['lt'], c['rf'], c['rt'] or 1e9) <= num <= max(c['lf'], c['lt'], c['rf'], c['rt'])]
        if inr: blk = min(inr, key=lambda c: line_dist(P, c['pts'])[0])
    if blk is None and cands:
        c = min(cands, key=lambda c: line_dist(P, c['pts'])[0])
        if line_dist(P, c['pts'])[0] < 80: blk = c
    towed, side, ttype = 0, '', ''
    if blk and blk['tow']:
        side, ttype = blk['tow']['side'], blk['tow']['type']
        if side == 'both' or num is None or (side == 'odd') == (num % 2 == 1): towed = 1
    stats['matched' if blk else 'unmatched'] += 1; stats['towed'] += towed
    near = lambda lst, at: min(range(len(lst)), key=lambda i: math.hypot(*(a - b for a, b in zip(m(*lst[i][at][:2]), P))))
    li = near(lots, 3); bi = near(barrels, 2)
    rows.append({'address': addr, 'number': num if num is not None else '', 'street': p.get('StName') or '', 'lat': round(lat, 6), 'lon': round(lon, 6),
                 'towed': towed, 'tow_side': side, 'tow_type': ttype, 'block_on_route': 1 if blk and blk['tow'] else 0,
                 'lot': li, 'lot_m': round(math.hypot(*(a - b for a, b in zip(m(*lots[li][3][:2]), P)))), 'barrel': bi, 'barrel_m': round(math.hypot(*(a - b for a, b in zip(m(*barrels[bi][2][:2]), P))))})
os.makedirs(D + '/data', exist_ok=True)
w = csv.DictWriter(open(D + '/data/addresses.csv', 'w', newline=''), fieldnames=list(rows[0]), lineterminator='\n'); w.writeheader(); w.writerows(rows)
print('addresses', len(rows), dict(stats))

# ---- layers -------------------------------------------------------------------
R5 = lambda q: [round(q[0], 6), round(q[1], 6)]
def fc(feats): return {'type': 'FeatureCollection', 'features': feats}
def dump(name, obj): json.dump(obj, open(D + '/data/' + name, 'w'), separators=(',', ':'))
# Tow routes, each as the city drew it, with the side it covers. For odd or
# even, which way to offset the line: +1 = to the left of its direction.
tf = []
for t in tow:
    off = 0
    if t['side'] in ('odd', 'even'):
        # the blocks under this line say which side holds odd numbers
        vs = collections.Counter()
        for c in cl:
            if c['tow'] is t:
                o = odd_side(c)
                if not o: continue
                # same direction as the tow line?
                a, b = c['pts'][0], c['pts'][-1]; ta, tb = t['pts'][0], t['pts'][-1]
                same = (b[0] - a[0]) * (tb[0] - ta[0]) + (b[1] - a[1]) * (tb[1] - ta[1]) >= 0
                left_is_odd = (o == 'L') == same
                vs[1 if left_is_odd == (t['side'] == 'odd') else -1] += 1
        off = vs.most_common(1)[0][0] if vs else 0
    tf.append({'type': 'Feature', 'properties': {'street': t['street'], 'side': t['side'], 'type': t['type'], 'route': t['route'], 'offset': off}, 'geometry': {'type': 'LineString', 'coordinates': [R5(q) for q in t['ll']]}})
dump('tow.geojson', fc(tf))
print('tow lines', len(tf), collections.Counter(f['properties']['offset'] for f in tf))
dump('streets.geojson', fc([{'type': 'Feature', 'properties': {'name': c['street']}, 'geometry': {'type': 'LineString', 'coordinates': [R5(q) for q in c['ll']]}} for c in cl]))
dump('places.geojson', fc([{'type': 'Feature', 'properties': {'kind': 'lot', 'i': i, 'name': n, 'address': a, 'owner': o}, 'geometry': {'type': 'Point', 'coordinates': R5(c)}} for i, (n, a, o, c) in enumerate(lots)] +
                          [{'type': 'Feature', 'properties': {'kind': 'barrel', 'i': i, 'name': n, 'address': a}, 'geometry': {'type': 'Point', 'coordinates': R5(c)}} for i, (n, a, c) in enumerate(barrels)]))
# Buildings: footprints simplified to ~0.6 m, heights in metres; sheds left out.
def simplify(pts, tol):
    if len(pts) < 4: return pts
    keep = [0, len(pts) - 1]; stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop(); best, bi = 0, None
        for k in range(i + 1, j):
            d = seg_dist(pts[k], pts[i], pts[j])[0]
            if d > best: best, bi = d, k
        if bi is not None and best > tol: keep.append(bi); stack += [(i, bi), (bi, j)]
    return [pts[k] for k in sorted(keep)]
bf = []; npts = 0
for f in L('BASEMAP_Buildings.geojson')['features']:
    p = f['properties']
    if p.get('TYPE') not in ('BLDG', 'MOBILE') or not p.get('TOP_GL'): continue
    g = f['geometry']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    for poly in polys:
        ring = poly[0]; mp = [m(*q[:2]) for q in ring]
        keep = simplify(mp, 0.6)
        if len(keep) < 4: continue
        ll = [[round(LON0 + x / KX, 6), round(LAT0 + y / KY, 6)] for x, y in keep]
        npts += len(ll)
        bf.append({'type': 'Feature', 'properties': {'h': round(p['TOP_GL'] * 0.3048, 1)}, 'geometry': {'type': 'Polygon', 'coordinates': [ll]}})
dump('buildings.geojson', fc(bf))
print('buildings', len(bf), 'points', npts)
nb = L('BOUNDARY_CDDNeighborhoods.geojson')
dump('neighborhoods.geojson', fc([{'type': 'Feature', 'properties': {'name': f['properties'].get('NAME') or f['properties'].get('Name') or ''}, 'geometry': f['geometry']} for f in nb['features']]))
