# The river tile's extras from OpenStreetMap (dl/osm-b.json: buildings in the box, the Charles as natural=water):
# - the river as water in data/ground.csv (2 m cells), flattened to one level;
# - buildings across the river in Boston (the city of Cambridge's 3D models stop at its line), extruded from their
#   outlines with building:levels (3 storeys when untagged), flat roofs, brick -> appended to data/buildings.csv;
# - dl/water.png and dl/boston.png (0.5 m masks) for ground.py.
import json, csv, math, statistics; csv.field_size_limit(10**9)
import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from geom import earcut, area2
FT = 0.3048006096012192
T = Transformer.from_crs(4326, 2249, always_xy=True); CXF, CYF = T.transform(-71.1180, 42.3738); CYF -= 700.0 / FT
HALF = 350.0
def loc(lon, lat): X, Y = T.transform(lon, lat); return ((X - CXF) * FT, -(Y - CYF) * FT)
E = json.load(open('dl/osm-b.json'))['elements']
# water rings (ways and relation members; inner rings are holes)
rings = []
for e in E:
    t = e.get('tags', {})
    if t.get('natural') != 'water': continue
    if e['type'] == 'way': rings.append(('outer', [loc(p['lon'], p['lat']) for p in e['geometry']]))
    else:
        for m in e.get('members', []):
            if m.get('geometry'): rings.append((m.get('role') or 'outer', [loc(p['lon'], p['lat']) for p in m['geometry']]))
# relation members are open segments: join them into closed rings
def join(segs):
    segs = [s[:] for s in segs]; out = []
    while segs:
        cur = segs.pop(0)
        while math.dist(cur[0], cur[-1]) > 0.5:
            for i, s in enumerate(segs):
                if math.dist(cur[-1], s[0]) < 0.5: cur += s[1:]; segs.pop(i); break
                if math.dist(cur[-1], s[-1]) < 0.5: cur += s[::-1][1:]; segs.pop(i); break
            else: break
        out.append(cur)
    return out
outer = join([r for k, r in rings if k == 'outer']); inner = join([r for k, r in rings if k == 'inner'])
def mask(res, rings_o, rings_i):
    n = int(2 * HALF / res); im = Image.new('L', (n, n), 0); d = ImageDraw.Draw(im)
    f = lambda r: [((x + HALF) / res, (z + HALF) / res) for x, z in r]
    for r in rings_o:
        if len(r) > 2: d.polygon(f(r), fill=255)
    for r in rings_i:
        if len(r) > 2: d.polygon(f(r), fill=0)
    return np.array(im) > 127
W2 = mask(2.0, outer, inner); W05 = mask(0.5, outer, inner)
Image.fromarray((W05 * 255).astype(np.uint8)).save('dl/water.png')
# ground: water flags and one water level
rows = list(csv.DictReader(open('data/ground.csv')))
H = np.array([[float(v) for v in r['h'].split()] for r in rows]); N = H.shape[0]
# ground cell (r, c) sits at x = -HALF + 1 + 2c, z = -HALF + 1 + 2r: the 2 m mask's pixel (c, r)
wet = W2[:N, :N]
level = float(np.percentile(H[wet], 20)) if wet.any() else 0.0
H[wet] = level
for i, r in enumerate(rows):
    r['h'] = ' '.join(f'{v:.2f}' for v in H[i]); r['water'] = ''.join('1' if w else '0' for w in wet[i])
with open('data/ground.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
print('water cells', int(wet.sum()), 'level', round(level, 2))
def ground(x, z):
    c = min(N - 1, max(0, int((x + HALF) / 2))); r = min(N - 1, max(0, int((z + HALF) / 2))); return H[r][c]
# Boston: land across the river from Cambridge's parcels (farther than 40 m from any of them, not water)
foot = np.array(Image.open('dl/foot.png')) > 127
B = list(csv.DictReader(open('data/buildings.csv'))); B = [b for b in B if not b['id'].startswith('OSM_')]
for b in B:
    if 'Bridge' in b['kind']: b['mat'] = 'wall'        # the city's bridge model: masonry, no windows
# years from the buildings' histories (Wikipedia): the river houses, the footbridge, Harvard Business School's 1927 campus
RIVER_YEARS = {'Dunster House': 1930, 'Mather House': 1970, 'Eliot House': 1931, 'Eliot House Masters Residence': 1931, 'Leverett Tower F': 1960,
    'Leverett Tower G': 1960, 'Leverett Library Building': 1960, 'McKinlock Hall, Leverett House': 1925, 'Gore Hall, Winthrop House': 1914,
    'Standish Hall, Winthrop House': 1914, 'Lowell House': 1930, 'Kirkland House': 1932, 'John W. Weeks Footbridge': 1927,
    'Baker Library': 1927, 'Morgan Hall': 1927, 'McCulloch Hall': 1927, 'Chase Hall': 1927, 'Mellon Hall': 1927, 'Dillon House': 1927,
    'Gallatin Hall': 1927, 'Morris Hall': 1927, 'Hamilton Hall': 1927, 'Klarman Hall': 2018}
def year_fix(b):
    y = RIVER_YEARS.get(b['name'])
    if y: b['year'] = str(y)
for b in B: year_fix(b)
added = 0; bos_rings = []
for e in E:
    t = e.get('tags', {})
    if 'building' not in t or e['type'] != 'way': continue
    P = [loc(p['lon'], p['lat']) for p in e['geometry']]
    if math.dist(P[0], P[-1]) < 0.01: P = P[:-1]
    if len(P) < 3: continue
    cx = sum(p[0] for p in P) / len(P); cz = sum(p[1] for p in P) / len(P)
    if abs(cx) > HALF + 10 or abs(cz) > HALF + 10: continue
    px, pz = int((cx + HALF) * 2), int((cz + HALF) * 2)
    if 0 <= px < 1400 and 0 <= pz < 1400 and foot[pz, px]: continue          # Cambridge already modelled it
    # only across the river: the straight line to the box's north-east corner (Cambridge) crosses water
    xs = np.linspace(cx, 340, 60); zs = np.linspace(cz, -340, 60)
    if not any(W05[min(1399, max(0, int((z + HALF) * 2))), min(1399, max(0, int((x + HALF) * 2)))] for x, z in zip(xs, zs)): continue
    try: lv = float(t.get('building:levels', '') or 0)
    except ValueError: lv = 0
    if not lv: lv = 3
    g = min(ground(x, z) for x, z in P); top = g + lv * 3.6 + 0.6
    if area2(P) < 0: P = P[::-1]
    n = len(P); V = [(x, g - 0.5, z) for x, z in P] + [(x, top, z) for x, z in P]
    roofs = [(a + n, c + n, b + n) for a, b, c in earcut(list(range(n)), P)]   # P runs counter-clockwise in (x, z); roofs wind the other way, as the city's models do
    walls = []
    for i in range(n):
        j = (i + 1) % n; walls += [(i, j, j + n), (i, j + n, i + n)]
    yr = t.get('start_date', '')[:4]
    B.append(dict(id=f'OSM_{e["id"]}', year=yr if yr.isdigit() else '', floors=str(int(lv)), roof='flat', ground=f'{g:.2f}', eave=f'{top:.2f}', top=f'{top:.2f}',
                  cx=f'{cx:.1f}', cz=f'{cz:.1f}', v=' '.join(f'{round(x * 20)},{round(y * 20)},{round(z * 20)}' for x, y, z in V),
                  r=' '.join(f'{a},{b},{c}' for a, b, c in roofs), w=' '.join(f'{a},{b},{c}' for a, b, c in walls),
                  mat='brick', name=t.get('name', ''), kind='OSM')); year_fix(B[-1])
    bos_rings.append(P); added += 1
with open('data/buildings.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=list(B[0])); w.writeheader(); w.writerows(B)
print('osm buildings added', added, 'total', len(B))
# bridges: OSM man_made=bridge outlines -> data/bridges.csv (deck polygon, triangles, deck height = the higher bank);
# the water cells under a deck become '2' (water with a deck over it)
BR = [e for e in json.load(open('dl/osm-br.json'))['elements'] if e.get('tags', {}).get('man_made') == 'bridge']
rows = list(csv.DictReader(open('data/ground.csv'))); out = []
for e in BR:
    P = [loc(p['lon'], p['lat']) for p in e['geometry']]
    if math.dist(P[0], P[-1]) < 0.01: P = P[:-1]
    if not any(abs(x) < HALF and abs(z) < HALF for x, z in P): continue
    if area2(P) < 0: P = P[::-1]
    dry = [ground(x, z) for x, z in P if not W2[min(N - 1, max(0, int((z + HALF) / 2))), min(N - 1, max(0, int((x + HALF) / 2)))]]
    Y = (max(dry) if dry else level + 4.0) + 0.3
    tris = earcut(list(range(len(P))), P)
    out.append({'v': ' '.join(f'{x:.2f},{z:.2f}' for x, z in P), 't': ' '.join(f'{a},{b},{c}' for a, b, c in tris), 'y': f'{Y:.2f}'})
    im = Image.new('L', (N, N), 0); ImageDraw.Draw(im).polygon([((x + HALF - 1) / 2 + 0.5, (z + HALF - 1) / 2 + 0.5) for x, z in P], fill=255); m = np.array(im) > 127
    for i, r in enumerate(rows):
        r['water'] = ''.join('2' if (ch == '1' and m[i][j]) else ch for j, ch in enumerate(r['water']))
    print('bridge', e['tags'].get('name'), 'deck', round(Y, 2), 'cells', int((m & wet).sum()))
with open('data/ground.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
with open('data/bridges.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=['v', 't', 'y']); w.writeheader(); w.writerows(out or [{'v': '9000,9000 9001,9000 9001,9001', 't': '0,1,2', 'y': '0'}])
