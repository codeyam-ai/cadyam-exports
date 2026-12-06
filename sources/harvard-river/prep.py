# Walk Harvard Square: data prep.
# Inputs (dl/): the City of Cambridge 3D building models for tile E-3 (OBJ, 2023, state plane feet, offset
# 731100 / 2902903.2 ft), the 2025 Cambridge orthophoto for E-3, the 2018 terrain mesh (OBJ), the FY2026
# parcels and property database (year built, walls, storeys), Wikidata buildings with dates, and Wikipedia
# build years for Harvard Yard (yard_years below).
# Outputs (data/): buildings.csv (same columns as the Utrecht walk, plus mat), ground.csv, photo.csv.
import csv, json, math, os, io, base64, sys, collections
from PIL import Image
from pyproj import Transformer
D = os.path.dirname(os.path.abspath(__file__)); DL = D + '/dl'; OUT = D + '/data'; os.makedirs(OUT, exist_ok=True)
FT = 0.3048006096012192
TO_SP = Transformer.from_crs(4326, 2249, always_xy=True); TO_LL = Transformer.from_crs(2249, 4326, always_xy=True)
CXF, CYF = TO_SP.transform(-71.1180, 42.3738); CYF -= 700.0 / FT   # the river tile: 700 m south of the Square tile, edge to edge          # box centre: between the Square and Widener, in feet
HALF = 350.0
OX, OY = 731100.2856, 2902899.7143                     # the E-3 tile's OBJ offset from state plane (the photo's corner minus 25000/55000 ft)
def loc_ft(X, Y): return ((X - CXF) * FT, -(Y - CYF) * FT)   # local metres: x east, z south

# ---- build years ----------------------------------------------------------------------------------
# Wikipedia (Harvard Yard, the freshman dormitories list and each building's article), for the building standing now
yard_years = {
    'Massachusetts Hall': 1720, 'Harvard Hall': 1766, 'Hollis Hall': 1763, 'Stoughton Hall': 1805, 'Holworthy Hall': 1812,
    'University Hall': 1815, 'Holden Chapel': 1744, 'Widener Library': 1915, 'Memorial Church': 1932, 'Sever Hall': 1880,
    'Boylston Hall': 1858, 'Lehman Hall, Dudley House': 1925, 'Lamont Library': 1949, 'Houghton Library': 1942,
    'Canaday Hall': 1974, 'Grays Hall': 1863, 'Matthews Hall': 1872, 'Mower Hall': 1925, 'Lionel Hall': 1925,
    'Straus Hall': 1926, 'Thayer Hall': 1870, 'Weld Hall': 1870, 'Wigglesworth Hall': 1931, 'Wigglesworth Hall C': 1931,
    'Carpenter Center': 1962, 'Fogg Art Museum': 1925, 'Sackler Museum': 1984, 'Smith Campus Center Shops': 1966,
    'Smith Center Health Services': 1966, 'Smith Campus Center Garage': 1966,
}
wd = []
for b in json.load(open(DL + '/wdb.json'))['results']['bindings']:
    dt = (b.get('inc') or b.get('open') or b.get('built') or {}).get('value')
    if not dt: continue
    lon, lat = map(float, b['coord']['value'][6:-1].split())
    X, Y = TO_SP.transform(lon, lat); wd.append((b['itemLabel']['value'], int(dt[:4]), X, Y))
# parcels and the property database
def pip(x, y, R):
    c = False; j = len(R) - 1
    for i in range(len(R)):
        xi, yi = R[i]; xj, yj = R[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
        j = i
    return c
parcels = []
for f in json.load(open(DL + '/parcels.geojson'))['features']:
    g = f['geometry']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    for p in polys:
        R = [TO_SP.transform(x, y) for x, y in p[0]]
        xs = [r[0] for r in R]; ys = [r[1] for r in R]
        if max(xs) < CXF - 1400 or min(xs) > CXF + 1400 or max(ys) < CYF - 1400 or min(ys) > CYF + 1400: continue
        parcels.append((f['properties']['ML'], R, (min(xs), min(ys), max(xs), max(ys))))
assess = collections.defaultdict(list)
for r in json.load(open(DL + '/assess.json')): assess[r['map_lot']].append(r)
WALL = {'BRICK': 'brick', 'BRICK/STONE': 'brick', 'STONE': 'stone', 'CONCRETE': 'concrete', 'PRECAST-CONC': 'concrete', 'CONC-BLOCK': 'concrete',
        'GLASS/STONE': 'glass', 'GLASS': 'glass', 'METAL': 'glass', 'CLAPBOARD': 'wood', 'WOOD-SHN-SHK': 'wood', 'WOOD-SHINGLE': 'wood', 'VINYL': 'wood',
        'ALUM/VINYL': 'wood', 'ALUMINUM': 'wood', 'ASBEST-SHNG': 'wood', 'STUCCO': 'stucco', 'ASPHALT-SHNG': 'wood', 'WOOD': 'wood'}
def parcel_info(X, Y):
    for ml, R, bb in parcels:
        if bb[0] <= X <= bb[2] and bb[1] <= Y <= bb[3] and pip(X, Y, R):
            rows = [r for r in assess.get(ml, []) if r.get('condition_yearbuilt') not in (None, '', '0')]
            blds = {r.get('bldgnum') for r in rows}
            return ml, rows, len(blds)
    return None, [], 0

# ---- buildings --------------------------------------------------------------------------------------
B = DL + '/Camb3D_E-3_2023_Bulding_Models_OBJ'
cat = list(csv.DictReader(open(B + '/catalog/catalog.csv', encoding='utf-8-sig')))
rows = []; src = collections.Counter(); mats = collections.Counter()
for c in cat:
    m = c['Model_ID']; p = f'{B}/models/{m}_OBJ/{m}_OBJ.obj'
    if not os.path.exists(p): continue
    P = []; F = []
    for l in open(p):
        if l.startswith('v '): a = l.split(); P.append((float(a[1]) + OX, float(a[2]) + OY, float(a[3])))
        elif l.startswith('f '): F.append([int(t.split('/')[0]) - 1 for t in l.split()[1:]])
    if not P or not F: continue
    xs = [q[0] for q in P]; ys = [q[1] for q in P]
    cxf, cyf = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    lx, lz = loc_ft(cxf, cyf)
    if abs(lx) > HALF + 15 or abs(lz) > HALF + 15: continue
    # local metres, y up
    L = [(loc_ft(q[0], q[1])[0], q[2] * FT, loc_ft(q[0], q[1])[1]) for q in P]
    gmin = min(q[1] for q in L); gmax = max(q[1] for q in L)
    mx = sum(q[0] for q in L) / len(L); mz = sum(q[2] for q in L) / len(L)
    roofs, walls = [], []
    for f in F:
        for k in range(1, len(f) - 1):
            a, b, cc = f[0], f[k], f[k + 1]
            A, Bv, C = L[a], L[b], L[cc]
            u = [Bv[i] - A[i] for i in range(3)]; w = [C[i] - A[i] for i in range(3)]
            n = (u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
            ln = math.sqrt(sum(t * t for t in n)) or 1; ny = n[1] / ln
            ym = (A[1] + Bv[1] + C[1]) / 3
            if abs(ny) > 0.3:
                if ym < gmin + 0.4 and gmax - gmin > 1.0: continue              # the floor
                roofs.append((a, b, cc) if ny > 0 else (a, cc, b))
            else:
                fx, fz = (A[0] + Bv[0] + C[0]) / 3 - mx, (A[2] + Bv[2] + C[2]) / 3 - mz
                walls.append((a, b, cc) if n[0] * fx + n[2] * fz >= 0 else (a, cc, b))
    if not roofs and not walls: continue
    used = sorted({k for t in roofs + walls for k in t}); remap = {k: i for i, k in enumerate(used)}
    pts = ' '.join(f'{round(L[k][0] * 20)},{round(L[k][1] * 20)},{round(L[k][2] * 20)}' for k in used)
    # years and materials
    name = c['Name'].strip(); typ = c['POI_Type'].strip()
    year = 0; how = 'none'; mat = ''; floors = ''
    if name in yard_years: year, how = yard_years[name], 'wikipedia'
    if not year:
        hit = [w for w in wd if min(xs) <= w[2] <= max(xs) and min(ys) <= w[3] <= max(ys)]
        if hit: year, how = min(h[1] for h in hit), 'wikidata'
    ml, prow, nb = parcel_info(cxf, cyf)
    if prow:
        wt = collections.Counter(WALL.get(r.get('exterior_walltype', ''), '') for r in prow).most_common(1)[0][0]; mat = wt
        if nb == 1:
            if not year: year, how = int(prow[0]['condition_yearbuilt']), 'assessor'
            try: floors = str(round(float(prow[0].get('exterior_numstories') or 0)))
            except ValueError: pass
    if typ == 'Wall': mat = 'wall'
    mat = {'University Hall': 'stone'}.get(name, mat)            # Bulfinch's hall is granite
    roofy = [L[k][1] for t in roofs for k in t]
    # the eave: where most of the roof starts (area-weighted median of each roof triangle's low edge), not a porch roof's
    def tarea(t):
        A, Bv, C = L[t[0]], L[t[1]], L[t[2]]; u = [Bv[i] - A[i] for i in range(3)]; v = [C[i] - A[i] for i in range(3)]
        return math.sqrt((u[1]*v[2]-u[2]*v[1])**2 + (u[2]*v[0]-u[0]*v[2])**2 + (u[0]*v[1]-u[1]*v[0])**2) / 2
    ew = sorted((min(L[k][1] for k in t), tarea(t)) for t in roofs)
    if ew:
        tot = sum(w for _, w in ew); acc = 0; eave = ew[-1][0]
        for y, w in ew:
            acc += w
            if acc >= tot / 2: eave = y; break
    else: eave = gmax
    # flat if (nearly) every roof triangle faces straight up
    flat = sum(1 for t in roofs if True) and all(
        abs((lambda A, Bv, C: (lambda n: n[1] / (math.sqrt(sum(q * q for q in n)) or 1))(((Bv[1]-A[1])*(C[2]-A[2])-(Bv[2]-A[2])*(C[1]-A[1]), (Bv[2]-A[2])*(C[0]-A[0])-(Bv[0]-A[0])*(C[2]-A[2]), (Bv[0]-A[0])*(C[1]-A[1])-(Bv[1]-A[1])*(C[0]-A[0]))))(L[t[0]], L[t[1]], L[t[2]])) > 0.97 for t in roofs)
    src[how] += 1; mats[mat] += 1
    est = not floors and typ != 'Wall'
    if est: floors = str(max(1, round((eave - gmin) / 3.4)))
    rows.append(dict(id=m, year=str(year or ''), floors=floors, roof='flat' if flat else 'slanted', ground=f'{gmin:.2f}', eave=f'{eave:.2f}', top=f'{gmax:.2f}',
        cx=f'{lx:.1f}', cz=f'{lz:.1f}', v=pts, r=' '.join(f'{remap[a]},{remap[b]},{remap[cc]}' for a, b, cc in roofs),
        w=' '.join(f'{remap[a]},{remap[b]},{remap[cc]}' for a, b, cc in walls), mat=mat, name=name, kind=typ, _est=est))
with open(OUT + '/buildings.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=list(rows[0]), extrasaction='ignore'); w.writeheader(); w.writerows(rows)
print('buildings', len(rows), 'years from', dict(src), 'walls', dict(mats), 'size', os.path.getsize(OUT + '/buildings.csv'))

# ---- ground: the city's 2018 terrain mesh, sampled on a 2 m grid ----------------------------------------
G = 2; N = 700 // G
grid = [[None] * N for _ in range(N)]
TP = []; TF = []
for l in open(DL + '/CAMB3D_E-3_2018_TerrainMesh_OBJ/CAMB3D_E-3_TerrainMesh_2018.obj'):
    if l.startswith('v '): a = l.split(); x, z = loc_ft(float(a[1]) + OX, float(a[2]) + OY); TP.append((x, float(a[3]) * FT, z))
    elif l.startswith('f '): TF.append([int(t.split('/')[0]) - 1 for t in l.split()[1:4]])
for f in TF:
    A, Bv, C = TP[f[0]], TP[f[1]], TP[f[2]]
    x0 = min(A[0], Bv[0], C[0]); x1 = max(A[0], Bv[0], C[0]); z0 = min(A[2], Bv[2], C[2]); z1 = max(A[2], Bv[2], C[2])
    if x1 < -HALF or x0 > HALF or z1 < -HALF or z0 > HALF: continue
    det = (Bv[2] - C[2]) * (A[0] - C[0]) + (C[0] - Bv[0]) * (A[2] - C[2])
    if abs(det) < 1e-9: continue
    for r in range(max(0, int((z0 + HALF - 1) / G)), min(N - 1, int((z1 + HALF - 1) / G) + 1) + 1):
        pz = -HALF + r * G + 1
        for cc in range(max(0, int((x0 + HALF - 1) / G)), min(N - 1, int((x1 + HALF - 1) / G) + 1) + 1):
            px = -HALF + cc * G + 1
            l1 = ((Bv[2] - C[2]) * (px - C[0]) + (C[0] - Bv[0]) * (pz - C[2])) / det
            l2 = ((C[2] - A[2]) * (px - C[0]) + (A[0] - C[0]) * (pz - C[2])) / det
            if l1 < -1e-6 or l2 < -1e-6 or l1 + l2 > 1 + 1e-6: continue
            grid[r][cc] = l1 * A[1] + l2 * Bv[1] + (1 - l1 - l2) * C[1]
miss = sum(1 for r in range(N) for c in range(N) if grid[r][c] is None)
for it in range(50):
    upd = {}
    for r in range(N):
        for c in range(N):
            if grid[r][c] is None:
                nb = [grid[r + a][c + b] for a, b in ((-1, 0), (1, 0), (0, -1), (0, 1)) if 0 <= r + a < N and 0 <= c + b < N and grid[r + a][c + b] is not None]
                if nb: upd[(r, c)] = sum(nb) / len(nb)
    if not upd: break
    for (r, c), v in upd.items(): grid[r][c] = v
with open(OUT + '/ground.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['r', 'x0', 'z', 'dx', 'h', 'water'])
    for r in range(N):
        w.writerow([r, f'{-HALF + 1:.1f}', f'{-HALF + r * G + 1:.1f}', G, ' '.join(f'{(grid[r][c] if grid[r][c] is not None else 5):.2f}' for c in range(N)), '0' * N])
hs = [v for row in grid for v in row if v is not None]
print('ground', N, 'x', N, 'filled', miss, 'range', round(min(hs), 2), round(max(hs), 2))

# ---- each building stands on the terrain: the models reach ~3 m below grade, so its ground is the lowest terrain under its outline
def terr(x, z):
    c = min(N - 1, max(0, int((x + HALF) / G))); r = min(N - 1, max(0, int((z + HALF) / G))); return grid[r][c] if grid[r][c] is not None else 5.0
for row in rows:
    P = [tuple(int(q) / 20 for q in t.split(',')) for t in row['v'].split(' ')]
    low = min(p[1] for p in P)
    foot = [p for p in P if p[1] < low + 0.5] or P
    g = min(terr(p[0], p[2]) for p in foot)
    g = max(g, low)                                   # never below the model's own base
    row['ground'] = f'{g:.2f}'
    if row['kind'] != 'Wall' and row.get('_est'): row['floors'] = str(max(1, round((float(row['eave']) - g) / 3.3)))
for row in rows: row.pop('_est', None)
with open(OUT + '/buildings.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
print('grade', sorted(round(float(r['ground']), 1) for r in rows)[::60])

# ---- aerial photo: the 2025 Cambridge orthophoto, cropped to the box at 4096 px ----------------------------
Image.MAX_IMAGE_PIXELS = None
im = Image.open(DL + '/CAMB3D_E-3_2025_OrthoPhoto_JPG/CAMB3D_E-3_2025_OrthoPhoto.JPG')
jgw = [float(t) for t in open(DL + '/CAMB3D_E-3_2025_OrthoPhoto_JPG/CAMB3D_E-3_2025_OrthoPhoto.jgw').read().split()]
PS, X0p, Y1p = jgw[0], jgw[4] - jgw[0] / 2, jgw[5] + jgw[0] / 2
HF = HALF / FT
box = ((CXF - HF - X0p) / PS, (Y1p - (CYF + HF)) / PS, (CXF + HF - X0p) / PS, (Y1p - (CYF - HF)) / PS)
crop = im.transform((4096, 4096), Image.EXTENT, box, Image.BICUBIC)
crop.save(DL + '/photo-box.jpg', quality=90)
buf = io.BytesIO(); crop.save(buf, 'JPEG', quality=72, optimize=True); b = base64.b64encode(buf.getvalue()).decode()
CH = 60000
with open(OUT + '/photo.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['i', 'b64'])
    for k in range(0, len(b), CH): w.writerow([k // CH, b[k:k + CH]])
print('photo bytes', len(buf.getvalue()))

# ---- trees: the city's tree inventory (street, park and Harvard trees), sized from trunk diameter -----------
# No heights or planting dates are recorded: height and crown come from the trunk's diameter at breast height,
# and the planting year is estimated at about 4 years per inch of trunk.
FIX = {'Planatus': 'Platanus', 'Styphnoloblum': 'Styphnolobium'}
def gh(x, z):
    c = min(N - 1, max(0, int((x + HALF) / G))); r = min(N - 1, max(0, int((z + HALF) / G))); return grid[r][c]
trees = []
for f in json.load(open(DL + '/ENVIRONMENTAL_StreetTrees.geojson'))['features']:
    p = f['properties']
    if p.get('SiteType') != 'Tree': continue
    X, Y = TO_SP.transform(*f['geometry']['coordinates'][:2]); x, z = loc_ft(X, Y)
    if abs(x) > HALF - 3 or abs(z) > HALF - 3: continue
    d = float(p.get('diameter') or 0) or 6.0
    h = 2.5 + 7.5 * math.log(1 + d / 3.0); r = min(9.0, 1.4 + 0.17 * d)
    g = p.get('Genus') or ''; g = FIX.get(g, g)
    yr = max(1850, round(2025 - 4 * d))
    trees.append([f'{x:.1f}', f'{z:.1f}', f'{gh(x, z):.2f}', f'{h:.1f}', f'{r:.1f}', g, yr, 1 if 'purple' in str(p.get('CommonName', '')).lower() or 'crimson' in str(p.get('CommonName', '')).lower() else 0])
with open(OUT + '/trees.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['x', 'z', 'ground', 'h', 'r', 'sp', 'yr', 'purple']); w.writerows(trees)
print('trees', len(trees))

# ---- props: the city's street lights and park benches, on the terrain ----------------------------------------
import random
rnd = random.Random(7)
from PIL import Image as _I
FOOT = _I.open(DL + '/foot.png') if os.path.exists(DL + '/foot.png') else None
def built(x, z):
    if FOOT is None: return False
    px, pz = int((x + HALF) * 2), int((z + HALF) * 2)
    return 0 <= px < 1400 and 0 <= pz < 1400 and FOOT.getpixel((px, pz)) > 0
props = []
def addp(kind, x, z, a=0.0):
    props.append(dict(kind=kind, x=f'{x:.2f}', z=f'{z:.2f}', y=f'{gh(x, z):.2f}', a=f'{a:.3f}', l='0', h='0', s=f'{rnd.random():.3f}', p='', o='0', yr=0))
for name, kind in (('INFRA_StreetLights', 'lamp'), ('Park_Benches', 'bench')):
    for f in json.load(open(DL + '/' + name + '.geojson'))['features']:
        g = f.get('geometry')
        if not g: continue
        if g['type'] == 'Point': pts = [g['coordinates']]
        elif g['type'] in ('LineString', 'MultiPoint'): pts = g['coordinates']
        elif g['type'] == 'Polygon': pts = g['coordinates'][0]
        else: continue
        L = [loc_ft(*TO_SP.transform(*c[:2])) for c in pts]
        x = sum(q[0] for q in L) / len(L); z = sum(q[1] for q in L) / len(L)
        # a bench outline: its long axis (principal direction of the outline)
        sxx = sum((q[0] - x) ** 2 for q in L); szz = sum((q[1] - z) ** 2 for q in L); sxz = sum((q[0] - x) * (q[1] - z) for q in L)
        ax = 0.5 * math.atan2(2 * sxz, sxx - szz)
        if abs(x) > HALF - 3 or abs(z) > HALF - 3 or built(x, z): continue
        a = rnd.random() * 6.28
        if kind == 'bench':   # back to the nearest building, if one is close
            best = None
            for i in range(16):
                aa = i / 16 * 2 * math.pi
                for d in (1, 2, 3, 4, 6, 8, 12):
                    if built(x + math.cos(aa) * d, z + math.sin(aa) * d):
                        if best is None or d < best[0]: best = (d, aa)
                        break
            if best: a = best[1] + math.pi
            # face square to the bench's own long axis, on the side away from the building
            n1 = ax + math.pi / 2
            a = n1 if math.cos(n1 - a) >= 0 else n1 + math.pi
        addp(kind, x, z, a)
with open(OUT + '/props.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=['kind', 'x', 'z', 'y', 'a', 'l', 'h', 's', 'p', 'o', 'yr']); w.writeheader(); w.writerows(props)
print('props', collections.Counter(p['kind'] for p in props))
