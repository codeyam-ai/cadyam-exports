# Walk Utrecht's old centre: data prep.
# Inputs (dl/): bag-utrecht.json (3D BAG 2.0 CityJSON features, LOD 2.2, via
# api.3dbag.nl, fetch.py), o_i_j.jpg (PDOK aerial photo, 2x2 tiles of 350 m at
# 2048 px), dtm.tif (AHN4 0.5 m DTM resampled to 1 m via PDOK WCS), water.json
# (BGT waterdeel via PDOK OGC API; fetched here with paging).
# Outputs (data/): buildings.csv (one row per building: year, storeys, roof type,
# indexed vertices in 5 cm units, roof and wall triangles), ground.csv (2 m height
# grid with canal water filled), photo.csv (the aerial photo as base64 JPEG chunks).
import json, math, os, csv, base64, io, urllib.request, collections
from PIL import Image
D = os.path.dirname(os.path.abspath(__file__)); DL = D + '/dl'; OUT = D + '/data'; os.makedirs(OUT, exist_ok=True)
X0, Y0, X1, Y1 = 136436, 455501, 137136, 456201
CX, CY = (X0 + X1) / 2, (Y0 + Y1) / 2
def loc(x, y): return (x - CX, -(y - CY))     # local metres: x east, z south

# ---- triangulation ---------------------------------------------------------------
def area2(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
def inside_tri(p, a, b, c):
    d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1])
    d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1])
    d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1])
    return not ((d1 < 0 or d2 < 0 or d3 < 0) and (d1 > 0 or d2 > 0 or d3 > 0))
def earcut(idx, P):
    """idx: polygon vertex indices (CCW in 2D P); returns triangles of indices."""
    idx = idx[:]; out = []; guard = 0
    while len(idx) > 3 and guard < 10000:
        guard += 1; n = len(idx); found = False
        for i in range(n):
            a, b, c = idx[i - 1], idx[i], idx[(i + 1) % n]
            A, B, C = P[a], P[b], P[c]
            if (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) <= 1e-12: continue
            if any(inside_tri(P[k], A, B, C) for k in idx if k not in (a, b, c) and P[k] not in (A, B, C)): continue
            out.append((a, b, c)); idx.pop(i); found = True; break
        if not found: break
    if len(idx) == 3: out.append(tuple(idx))
    return out
def tri_surface(rings, V):
    """rings: [outer, *holes] of vertex ids; V: id -> (x, y, z). Triangulates in the best-fit plane."""
    o = rings[0]; nx = ny = nz = 0
    for i in range(len(o)):
        a, b = V[o[i]], V[o[(i + 1) % len(o)]]
        nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1])
    ax = max(range(3), key=lambda k: abs((nx, ny, nz)[k]))
    u, v = [(1, 2), (2, 0), (0, 1)][ax]; sgn = 1 if (nx, ny, nz)[ax] > 0 else -1
    P = {k: (V[k][u], V[k][v] * sgn) for r in rings for k in r}
    outer = o[:]
    if area2([P[k] for k in outer]) < 0: outer.reverse()
    # bridge holes into the outer ring (rightmost hole vertex to the nearest outer vertex right of it)
    for h in rings[1:]:
        h = h[:]
        if area2([P[k] for k in h]) > 0: h.reverse()
        m = max(range(len(h)), key=lambda i: P[h[i]][0]); hm = P[h[m]]
        cand = [i for i in range(len(outer)) if P[outer[i]][0] >= hm[0]] or list(range(len(outer)))
        j = min(cand, key=lambda i: (P[outer[i]][0] - hm[0]) ** 2 + (P[outer[i]][1] - hm[1]) ** 2)
        hh = h[m:] + h[:m]
        outer = outer[:j + 1] + hh + [hh[0], outer[j]] + outer[j + 1:]
    # duplicate ids from bridging: give them their own index so the clipper sees distinct vertices
    keys = []; P2 = []
    for k in outer: keys.append(k); P2.append(P[k])
    tris = earcut(list(range(len(keys))), P2)
    return [(keys[a], keys[b], keys[c]) for a, b, c in tris]

# ---- buildings ---------------------------------------------------------------------
bag = json.load(open(DL + '/bag-utrecht.json'))
T = bag['metadata']['transform']; sc, tr = T['scale'], T['translate']
rows = []; dropped = 0
for f in bag['features']:
    sc, tr = f['transform']['scale'], f['transform']['translate']
    verts = f['vertices']
    Vw = [(v[0] * sc[0] + tr[0], v[1] * sc[1] + tr[1], v[2] * sc[2] + tr[2]) for v in verts]
    objs = f['CityObjects']
    bld = next((o for o in objs.values() if o['type'] == 'Building'), None)
    if not bld: continue
    A = bld['attributes']
    roofs, walls = [], []
    for o in objs.values():
        if o['type'] != 'BuildingPart': continue
        g = next((g for g in o.get('geometry', []) if g['lod'] == '2.2'), None)
        if not g: continue
        surf = g['semantics']['surfaces']; vals = g['semantics']['values']
        for si, shell in enumerate(g['boundaries']):
            for fi, rings in enumerate(shell):
                t = surf[vals[si][fi]]['type']
                if t == 'GroundSurface': continue
                V = {k: (Vw[k][0], Vw[k][1], Vw[k][2]) for r in rings for k in r}
                try: tris = tri_surface(rings, V)
                except Exception: dropped += 1; continue
                (roofs if t == 'RoofSurface' else walls).extend(tris)
    if not roofs and not walls: continue
    used = sorted({k for t in roofs + walls for k in t}); remap = {k: i for i, k in enumerate(used)}
    pts = []
    for k in used:
        x, z = loc(Vw[k][0], Vw[k][1]); pts.append(f'{round(x * 20)},{round(Vw[k][2] * 20)},{round(z * 20)}')
    xs = [loc(Vw[k][0], Vw[k][1])[0] for k in used]; zs = [loc(Vw[k][0], Vw[k][1])[1] for k in used]
    if max(xs) < -350 or min(xs) > 350 or max(zs) < -350 or min(zs) > 350: continue
    rows.append(dict(id=bld.get('attributes', {}).get('identificatie', '').replace('NL.IMBAG.Pand.', ''),
        year=str(A.get('oorspronkelijkbouwjaar') or ''), floors=str(A.get('b3_bouwlagen') or ''), roof=str(A.get('b3_dak_type') or ''),
        ground=f"{A.get('b3_h_maaiveld') or 0:.2f}", eave=f"{A.get('b3_h_dak_min') or 0:.2f}", top=f"{A.get('b3_h_dak_max') or 0:.2f}",
        cx=f'{(min(xs) + max(xs)) / 2:.1f}', cz=f'{(min(zs) + max(zs)) / 2:.1f}',
        v=' '.join(pts), r=' '.join(f'{remap[a]},{remap[b]},{remap[c]}' for a, b, c in roofs), w=' '.join(f'{remap[a]},{remap[b]},{remap[c]}' for a, b, c in walls)))
with open(OUT + '/buildings.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
print('buildings', len(rows), 'dropped surfaces', dropped, 'size', os.path.getsize(OUT + '/buildings.csv'))

# ---- water (current BGT water polygons) ----------------------------------------------
wp = DL + '/water-all.json'
if not os.path.exists(wp):
    url = f'https://api.pdok.nl/lv/bgt/ogc/v1/collections/waterdeel/items?bbox={X0},{Y0},{X1},{Y1}&bbox-crs=http://www.opengis.net/def/crs/EPSG/0/28992&crs=http://www.opengis.net/def/crs/EPSG/0/28992&limit=1000&f=json'
    feats = []
    while url:
        d = json.load(urllib.request.urlopen(url, timeout=120)); feats += d['features']
        url = next((l['href'] for l in d.get('links', []) if l['rel'] == 'next'), None)
    json.dump(feats, open(wp, 'w'))
water = [f for f in json.load(open(wp)) if not f['properties'].get('eind_registratie') and not f['properties'].get('termination_date')]
polys = []
for f in water:
    g = f['geometry']; cs = g['coordinates'] if g['type'] == 'Polygon' else [r for p in g['coordinates'] for r in p]
    if g['type'] == 'Polygon': polys.append(cs[0])
    else: polys += [p[0] for p in g['coordinates']]
def in_water(x, y):
    for R in polys:
        c = False; j = len(R) - 1
        for i in range(len(R)):
            xi, yi = R[i][0], R[i][1]; xj, yj = R[j][0], R[j][1]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
            j = i
        if c: return True
    return False
print('water polygons', len(polys))

# ---- ground: AHN DTM at 2 m; water at its level; gaps under buildings filled ------------
im = Image.open(DL + '/dtm.tif'); px = im.load(); W, H = im.size   # 1 m, row 0 = north
G = 2; N = 700 // G
WATER = 0.55   # Oudegracht water level, m NAP (Kromme Rijn / city canals)
grid = [[None] * N for _ in range(N)]; wet = [[False] * N for _ in range(N)]
for r in range(N):
    for c in range(N):
        x, y = X0 + c * G + 1, Y1 - r * G - 1
        if in_water(x, y): grid[r][c] = WATER; wet[r][c] = True; continue
        vals = [px[min(W - 1, c * G + a), min(H - 1, r * G + b)] for a in (0, 1) for b in (0, 1)]
        vals = [v for v in vals if -20 < v < 60]
        if vals: grid[r][c] = sum(vals) / len(vals)
# fill gaps (under buildings) from neighbours, repeatedly
for it in range(200):
    miss = [(r, c) for r in range(N) for c in range(N) if grid[r][c] is None]
    if not miss: break
    upd = {}
    for r, c in miss:
        nb = [grid[r + a][c + b] for a, b in ((-1, 0), (1, 0), (0, -1), (0, 1)) if 0 <= r + a < N and 0 <= c + b < N and grid[r + a][c + b] is not None and not wet[r + a][c + b]]
        if nb: upd[(r, c)] = sum(nb) / len(nb)
    for (r, c), v in upd.items(): grid[r][c] = v
with open(OUT + '/ground.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['r', 'x0', 'z', 'dx', 'h', 'water'])
    for r in range(N):
        x0, z = loc(X0 + 1, Y1 - r * G - 1)
        w.writerow([r, f'{x0:.1f}', f'{z:.1f}', G, ' '.join(f'{(grid[r][c] if grid[r][c] is not None else 3):.2f}' for c in range(N)), ''.join('1' if wet[r][c] else '0' for c in range(N))])

# ---- aerial photo: stitched 4096 px, JPEG, base64 in chunks ------------------------------------
S = 2048; big = Image.new('RGB', (2 * S, 2 * S))
for i in (0, 1):
    for j in (0, 1):
        big.paste(Image.open(f'{DL}/o_{i}_{j}.jpg').convert('RGB'), (i * S, (1 - j) * S))
buf = io.BytesIO(); big.save(buf, 'JPEG', quality=72, optimize=True, progressive=False); b = base64.b64encode(buf.getvalue()).decode()
CH = 60000
with open(OUT + '/photo.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['i', 'b64'])
    for k in range(0, len(b), CH): w.writerow([k // CH, b[k:k + CH]])
print('photo bytes', len(buf.getvalue()), 'chunks', (len(b) + CH - 1) // CH)

# ---- the surroundings: a 4 km aerial photo at 2 m per pixel, drawn flat beyond the model ------------
ob = base64.b64encode(open(DL + '/outer-q.jpg', 'rb').read()).decode()
with open(OUT + '/outer.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['i', 'b64'])
    for k in range(0, len(ob), CH): w.writerow([k // CH, ob[k:k + CH]])
print('outer chunks', (len(ob) + CH - 1) // CH)

# ---- trees: BGT tree points, height from AHN surface minus ground ---------------------------------------
tj = json.load(open(DL + '/trees-all.json'))
ds = Image.open(DL + '/dsm.tif').load(); dt = Image.open(DL + '/dtm.tif').load()
trees = []
for f in tj:
    x, y = f['geometry']['coordinates'][:2]
    c, r = int(x - X0), int(Y1 - y)
    if not (8 <= c < 692 and 8 <= r < 692): continue
    top = max(ds[c + a, r + b] for a in range(-3, 4) for b in range(-3, 4) if -20 < ds[c + a, r + b] < 80) if any(-20 < ds[c + a, r + b] < 80 for a in range(-3, 4) for b in range(-3, 4)) else None
    gs = [dt[c + a, r + b] for a in range(-6, 7) for b in range(-6, 7) if -20 < dt[c + a, r + b] < 60]
    if top is None or not gs: continue
    g = sorted(gs)[len(gs) // 2]; h = top - g
    if h < 3 or h > 35: h = 8.0
    # crown radius: how far the canopy stays within 3 m of its top
    rad = 2.0
    for k in range(2, 9):
        ring = [ds[min(699, max(0, c + int(k * math.cos(a)))), min(699, max(0, r + int(k * math.sin(a))))] for a in [i * math.pi / 4 for i in range(8)]]
        if sum(1 for v in ring if v > top - 3.5) >= 5: rad = k
        else: break
    lx, lz = loc(x, y)
    trees.append([f'{lx:.1f}', f'{lz:.1f}', f'{g:.2f}', f'{h:.1f}', f'{rad + 0.8:.1f}'])
with open(OUT + '/trees.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['x', 'z', 'ground', 'h', 'r']); w.writerows(trees)
print('trees', len(trees))
