# Every ski lift in New York: data prep.
# Inputs (dl/): osm.json (Overpass: aerialway ways + landuse=winter_sports in NY,
# `out tags geom`), state/cb_2023_us_state_20m.* (Census), Terrarium z13 tiles
# (fetched here). Outputs (data/): areas.csv (the view's rows: one per named ski
# area, with its terrain grid), lifts.csv (every lift as local-metre points),
# state.csv (New York's outline, local metres).
import json, math, os, sys, csv, struct, urllib.request
from PIL import Image
D = os.path.dirname(os.path.abspath(__file__)); DL = D + '/dl'; OUT = D + '/data'
os.makedirs(OUT, exist_ok=True)
LAT0, LON0 = 42.9, -75.5
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
def xz(la, lo): return ((lo - LON0) * KX, -(la - LAT0) * KY)

els = json.load(open(DL + '/osm.json'))['elements']
KEEP = {'chair_lift', 'gondola', 't-bar', 'rope_tow', 'magic_carpet', 'platter', 'drag_lift', 'j-bar', 'cable_car', 'mixed_lift', 'unknown'}
NOT_SKI = {'Roosevelt Island Tramway', 'Whirlpool Aero Car', 'Minifigure Skyflyer'}
lifts = [e for e in els if e['type'] == 'way' and e.get('tags', {}).get('aerialway') in KEEP and e.get('geometry') and e['tags'].get('name') not in NOT_SKI]
# Great Escape's Sky Ride (an amusement park, not skiing)
lifts = [l for l in lifts if not (l['tags'].get('name') == 'Sky Ride' and abs(l['geometry'][0]['lat'] - 43.35) < 0.05)]

# named areas: OSM's winter_sports polygons, plus clusters OSM leaves unnamed
# that are unambiguous (checked by their lifts' names and place)
OSM_SHORT = {
  'Whiteface Mountain Ski Center': 'Whiteface', 'Holiday Valley': 'Holiday Valley', 'Gore Mountain': 'Gore Mountain',
  "Peek'n Peak Ski Area": "Peek'n Peak", 'Titus Mountain': 'Titus Mountain', 'Greek Peak Mountain Resort': 'Greek Peak',
  'Kissing Bridge': 'Kissing Bridge', 'Holimont': 'HoliMont', 'West Mountain Ski Resort': 'West Mountain',
  'Bristol Mountain Ski Resort': 'Bristol Mountain', 'Brantling Ski Slopes': 'Brantling', 'Buffalo Ski Club': 'Buffalo Ski Club',
  'McCauley Mountain Ski Area': 'McCauley Mountain', 'Mount Peter': 'Mount Peter', 'Willard Mountain': 'Willard Mountain',
  'Labrador Mountain': 'Labrador Mountain', 'Song Mountain Resort': 'Song Mountain', 'Dry Hill Ski Area': 'Dry Hill',
  'Maple Ski Ridge': 'Maple Ski Ridge', 'Catamount Mountain Resort': 'Catamount', 'Hunt Hollow Ski Club': 'Hunt Hollow',
  'Woods Valley': 'Woods Valley', 'Villa Roma Ski Area': 'Villa Roma', 'Mount Pisgah Ski Center': 'Mount Pisgah',
  'Victor Constant Ski Area': 'Victor Constant (West Point)', 'Plattekill Mountain Ski Area': 'Plattekill',
  'Newcomb Ski Slope': 'Newcomb', 'Belleayre Mountain Ski Center': 'Belleayre', 'Windham Mountain Club': 'Windham Mountain',
}
SEEDS = [  # name, lat, lon (an unnamed cluster's centre; its lifts are within 3 km)
  ('Hunter Mountain', 42.2026, -74.2181), ('Windham Mountain', 42.296, -74.258), ('Belleayre', 42.1377, -74.5127),
  ('Snow Ridge', 43.6408, -75.4238), ('Hickory', 43.4724, -73.8151), ('Oak Mountain', 43.516, -74.362),
  ('Toggenburg', 42.826, -75.963), ('Holiday Mountain', 41.6265, -74.6107), ('Royal Mountain', 43.0821, -74.505),
  ('Big Tupper', 44.1686, -74.4775), ('Swain', 42.4741, -77.8554), ('Thunder Ridge', 41.5081, -73.5833),
  ('Val Bialas', 43.0828, -75.2497), ('Beartown', 44.7639, -73.586), ('Cockaigne', 42.2638, -79.1667),
  ('Olympic Jumping Complex', 44.2561, -73.9648),
]
def km(a, b): return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * math.cos(math.radians(a[0])))
def mid(l): g = l['geometry']; return (sum(p['lat'] for p in g) / len(g), sum(p['lon'] for p in g) / len(g))
polys = []
for e in els:
    t = e.get('tags', {})
    if t.get('landuse') != 'winter_sports' or t.get('name') not in OSM_SHORT: continue
    pts = [(g['lat'], g['lon']) for g in e.get('geometry', [])] if e['type'] == 'way' else [(g['lat'], g['lon']) for m in e.get('members', []) for g in (m.get('geometry') or [])]
    if pts: polys.append((OSM_SHORT[t['name']], pts))
for l in lifts:
    m = mid(l); best, bd = None, 2.0
    for nm, pts in polys:
        d = min(km(m, p) for p in pts)
        if d < bd: bd, best = d, nm
    if not best:
        for nm, la, lo in SEEDS:
            d = km(m, (la, lo))
            if d < 3.2 and d < bd + 1.2: bd, best = d, nm
    l['area'] = best or ''

# ---- elevation from Terrarium tiles -------------------------------------------
Z = 13; tiles = {}
def elev(la, lo):
    x = (lo + 180) / 360 * 2 ** Z; y = (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * 2 ** Z
    tx, ty = int(x), int(y); k = (tx, ty)
    if k not in tiles:
        p = f'{DL}/t{Z}_{tx}_{ty}.png'
        if not os.path.exists(p): urllib.request.urlretrieve(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{tx}/{ty}.png', p)
        tiles[k] = Image.open(p).convert('RGB').load()
    u, v = (x - tx) * 256, (y - ty) * 256
    # bilinear
    i0, j0 = int(u - 0.5), int(v - 0.5); fu, fv = u - 0.5 - i0, v - 0.5 - j0
    def px(i, j):
        i, j = max(0, min(255, i)), max(0, min(255, j)); r, g, b = tiles[k][i, j]; return r * 256 + g + b / 256 - 32768
    return (px(i0, j0) * (1 - fu) + px(i0 + 1, j0) * fu) * (1 - fv) + (px(i0, j0 + 1) * (1 - fu) + px(i0 + 1, j0 + 1) * fu) * fv

# ---- lifts ---------------------------------------------------------------------
KIND = {'chair_lift': 'chair', 'gondola': 'gondola', 'cable_car': 'gondola', 't-bar': 'surface', 'platter': 'surface', 'drag_lift': 'surface',
        'j-bar': 'surface', 'rope_tow': 'surface', 'magic_carpet': 'carpet', 'mixed_lift': 'chair', 'unknown': 'surface'}
rows = []
for l in lifts:
    g = l['geometry']; pts = []
    for p in g:
        x, z = xz(p['lat'], p['lon']); pts.append((x, z, elev(p['lat'], p['lon'])))
    L = sum(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) for i in range(len(pts) - 1))
    vert = abs(pts[-1][2] - pts[0][2])
    rows.append(dict(id=str(l['id']), area=l['area'], name=l['tags'].get('name', ''), kind=KIND[l['tags']['aerialway']],
        length=f'{L:.0f}', vertical=f'{vert:.0f}', pts=' '.join(f'{x:.1f},{z:.1f},{h:.1f}' for x, z, h in pts)))
with open(OUT + '/lifts.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)

# ---- areas, each with a terrain grid around its lifts ----------------------------
N = 56
areas = []
names = sorted(set(r['area'] for r in rows if r['area']))
for nm in names:
    ls = [l for l in lifts if l['area'] == nm]
    la = [p['lat'] for l in ls for p in l['geometry']]; lo = [p['lon'] for l in ls for p in l['geometry']]
    cla, clo = (min(la) + max(la)) / 2, (min(lo) + max(lo)) / 2
    span = max(2600, max((max(la) - min(la)) * KY, (max(lo) - min(lo)) * KX) + 1400)
    dx = span / (N - 1); cx, cz = xz(cla, clo); x0, z0 = cx - span / 2, cz - span / 2
    hs = []
    for r in range(N):
        for c in range(N):
            x, z = x0 + c * dx, z0 + r * dx
            hs.append(str(round(elev(LAT0 - z / KY, LON0 + x / KX))))
    rs = [r for r in rows if r['area'] == nm]
    tops = [max(float(q.split(',')[2]) for q in r['pts'].split()) for r in rs]
    bots = [min(float(q.split(',')[2]) for q in r['pts'].split()) for r in rs]
    areas.append(dict(area=nm, lat=f'{cla:.4f}', lon=f'{clo:.4f}', lifts=str(len(rs)), summit=f'{max(tops):.0f}', base=f'{min(bots):.0f}',
        x0=f'{x0:.1f}', z0=f'{z0:.1f}', dx=f'{dx:.2f}', n=str(N), h=' '.join(hs)))
    print(nm, len(rs), 'lifts', 'vertical', round(max(tops) - min(bots)))
with open(OUT + '/areas.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(areas[0])); w.writeheader(); w.writerows(areas)

# ---- New York's outline -------------------------------------------------------------
base = DL + '/state/cb_2023_us_state_20m'
dbf = open(base + '.dbf', 'rb').read(); n, hl, rl = struct.unpack('<xxxxIHH', dbf[:12])
fields = []; o = 32
while dbf[o] != 0x0D: fields.append((dbf[o:o + 11].split(b'\0')[0].decode(), dbf[o + 16])); o += 32
idx = None
for i in range(n):
    rec = dbf[hl + i * rl + 1: hl + (i + 1) * rl]; p = 0; vals = {}
    for fn, ln in fields: vals[fn] = rec[p:p + ln].decode('latin1').strip(); p += ln
    if vals.get('STUSPS') == 'NY': idx = i
shx = open(base + '.shx', 'rb').read(); off = struct.unpack('>I', shx[100 + idx * 8: 104 + idx * 8])[0] * 2
shp = open(base + '.shp', 'rb').read(); c = off + 8
npart, npt = struct.unpack('<ii', shp[c + 36:c + 44]); parts = list(struct.unpack('<%di' % npart, shp[c + 44:c + 44 + 4 * npart])) + [npt]; q = c + 44 + 4 * npart
P = [struct.unpack('<dd', shp[q + 16 * k:q + 16 * k + 16]) for k in range(npt)]
with open(OUT + '/state.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['part', 'ring'])
    for k in range(npart):
        ring = P[parts[k]:parts[k + 1]]
        if len(ring) < 8: continue
        w.writerow([k, ' '.join(f'{xz(la, lo)[0]:.0f},{xz(la, lo)[1]:.0f}' for lo, la in ring)])
print('lifts', len(rows), 'in areas', sum(1 for r in rows if r['area']), 'areas', len(areas), 'tiles', len(tiles))

# ---- statewide relief: ~3 km grid, cells outside New York marked -9999 -------------
rings = []
for k in range(npart):
    ring = P[parts[k]:parts[k + 1]]
    if len(ring) >= 8: rings.append([xz(la, lo) for lo, la in ring])
def inside(x, z):
    c = False
    for R in rings:
        j = len(R) - 1
        for i in range(len(R)):
            (xi, zi), (xj, zj) = R[i], R[j]
            if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: c = not c
            j = i
    return c
Z = 9; tiles.clear()
xs = [p[0] for R in rings for p in R]; zs = [p[1] for R in rings for p in R]
DXS = 3000; gx0, gz0 = min(xs) - DXS, min(zs) - DXS
NC, NR = int((max(xs) - gx0) / DXS) + 2, int((max(zs) - gz0) / DXS) + 2
with open(OUT + '/relief.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['r', 'x0', 'z', 'dx', 'h'])
    for r in range(NR):
        z = gz0 + r * DXS; hs = []
        for c in range(NC):
            x = gx0 + c * DXS
            # keep a cell if it or a neighbour is inside, so the edge triangles reach the border
            if inside(x, z):
                hs.append(str(max(0, round(elev(LAT0 - z / KY, LON0 + x / KX)))))
            else: hs.append('-9999')
        w.writerow([r, round(gx0), round(z), DXS, ' '.join(hs)])
print('relief', NC, 'x', NR)
