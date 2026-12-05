# Walk Utrecht's old centre: street detail.
# Inputs (dl/): bag-utrecht.json (3D BAG, LOD 2.2), dtm.tif / dsm.tif (AHN4, 1 m),
# BGT via PDOK OGC API (fetch2.py): pand_nummeraanduiding (house numbers on the
# fronts), paal (lamps, bollards), straatmeubilair (benches), overbruggingsdeel
# (bridge decks); data/ground.csv from prep.py.
# Outputs (data/): props.csv (one row per thing: kind, position, angle, length,
# heights, a seed and for gables the front's roof outline), bridges.csv (deck
# triangles), and ground.csv again with bridge cells marked '2'.
import json, math, csv, os, random
from PIL import Image, ImageDraw

D = os.path.dirname(os.path.abspath(__file__)); DL = D + '/dl'; OUT = D + '/data'
X0, Y0, X1, Y1 = 136436, 455501, 137136, 456201
CX, CY = 136786, 455851
def loc(x, y): return (x - CX, -(y - CY))
rnd = random.Random(7)
dtm = Image.open(DL + '/dtm.tif').load(); dsm = Image.open(DL + '/dsm.tif').load()
def dt(x, y):
    c, r = int(x - X0), int(Y1 - y)
    vals = [dtm[min(699, max(0, c + a)), min(699, max(0, r + b))] for a in (-1, 0, 1) for b in (-1, 0, 1)]
    vals = [v for v in vals if -20 < v < 60]
    return sorted(vals)[len(vals) // 2] if vals else None

# ---- footprints: one mask of every building at 0.5 m, and each building's front edges ----
M = 2  # px per metre
mask = Image.new('L', (700 * M, 700 * M), 0); dr = ImageDraw.Draw(mask)
def mpx(x, y): return ((x - X0) * M, (Y1 - y) * M)
bag = json.load(open(DL + '/bag-utrecht.json'))
blds = []
for f in bag['features']:
    sc, tr = f['transform']['scale'], f['transform']['translate']
    Vw = [(v[0] * sc[0] + tr[0], v[1] * sc[1] + tr[1], v[2] * sc[2] + tr[2]) for v in f['vertices']]
    objs = f['CityObjects']; bld = next((o for o in objs.values() if o['type'] == 'Building'), None)
    if not bld: continue
    A = bld['attributes']; rings = []; walls = []
    for o in objs.values():
        if o['type'] != 'BuildingPart': continue
        g = next((g for g in o.get('geometry', []) if g['lod'] == '2.2'), None)
        if not g: continue
        surf = g['semantics']['surfaces']; vals = g['semantics']['values']
        for si, shell in enumerate(g['boundaries']):
            for fi, rs in enumerate(shell):
                t = surf[vals[si][fi]]['type']
                if t == 'GroundSurface': rings.append([Vw[k] for k in rs[0]])
                elif t == 'WallSurface': walls.append([Vw[k] for k in rs[0]])
    if not rings: continue
    for R in rings: dr.polygon([mpx(p[0], p[1]) for p in R], fill=255)
    blds.append(dict(id=(A.get('identificatie') or '').replace('NL.IMBAG.Pand.', ''), year=A.get('oorspronkelijkbouwjaar') or 0,
                     ground=A.get('b3_h_maaiveld') or 0, eave=A.get('b3_h_dak_min') or 0, top=A.get('b3_h_dak_max') or 0,
                     rings=rings, walls=walls))
mk = mask.load()
def built(x, y):
    a, b = mpx(x, y); a, b = int(a), int(b)
    return 0 <= a < 700 * M and 0 <= b < 700 * M and mk[a, b] > 0
print('buildings with footprints', len(blds))

# The top of a front: the highest wall point above each of n samples along the edge,
# from the wall polygons standing in the edge's vertical plane.
def front_profile(p, q, walls, n=12):
    ex, ey = q[0] - p[0], q[1] - p[1]; L = math.hypot(ex, ey); ux, uy = ex / L, ey / L
    tops = [None] * n
    for W in walls:
        if max(abs((v[0] - p[0]) * uy - (v[1] - p[1]) * ux) for v in W) > 0.35: continue
        P2 = [((v[0] - p[0]) * ux + (v[1] - p[1]) * uy, v[2]) for v in W]
        for i in range(n):
            s = (i + 0.5) / n * L; best = None
            for j in range(len(P2)):
                a, b = P2[j], P2[(j + 1) % len(P2)]
                if (a[0] - s) * (b[0] - s) <= 0 and a[0] != b[0]:
                    y = a[1] + (b[1] - a[1]) * (s - a[0]) / (b[0] - a[0]); best = y if best is None else max(best, y)
            if best is not None: tops[i] = best if tops[i] is None else max(tops[i], best)
    return tops

props = []
def add(kind, x, y, z, a=0.0, l=0.0, h=0.0, s=None, p='', o=0.0, yr=0):
    lx, lz = loc(x, z)
    props.append(dict(kind=kind, x=f'{lx:.2f}', z=f'{lz:.2f}', y=f'{y:.2f}', a=f'{a:.3f}', l=f'{l:.2f}', h=f'{h:.2f}', s=f'{rnd.random() if s is None else s:.3f}', p=p, o=f'{o:.3f}', yr=yr))

fronts = []  # (bld, p, q, outward unit normal in RD, ground)
for b in blds:
    if b['top'] - b['ground'] < 3: continue
    for R in b['rings']:
        for i in range(len(R)):
            p, q = R[i], R[(i + 1) % len(R)]
            L = math.hypot(q[0] - p[0], q[1] - p[1])
            if L < 2.0: continue
            ux, uy = (q[0] - p[0]) / L, (q[1] - p[1]) / L
            mx, my = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
            for sgn in (1, -1):
                nx, ny = uy * sgn, -ux * sgn
                if built(mx + nx * 0.6, my + ny * 0.6) or not built(mx - nx * 0.6, my - ny * 0.6): continue
                if built(mx + nx * 2.0, my + ny * 2.0): continue   # a shared party wall, not a front
                g = dt(mx + nx * 2.0, my + ny * 2.0)
                fronts.append((b, p, q, (nx, ny), g if g is not None else b['ground']))
                break
print('fronts', len(fronts))

# cornices on fronts whose wall tops out at the eave; gable copings where it rises into a gable
gables = cornices = 0
for b, p, q, (nx, ny), g in fronts:
    if b['top'] - b['ground'] > 30 and 0 < b['year'] < 1700: continue   # churches keep their stone
    tops = front_profile(p, q, b['walls'])
    known = [t for t in tops if t is not None]
    if not known: continue
    lo, hi = min(known), max(known)
    L = math.hypot(q[0] - p[0], q[1] - p[1]); ang = math.atan2(-(q[1] - p[1]), q[0] - p[0])   # angle in local x/z
    seed = rnd.random(); out = math.atan2(-ny, nx); yr = b['year'] or 0
    if hi - lo > 1.6 and L < 16:
        prof = ' '.join(f'{(t if t is not None else lo):.2f}' for t in tops)
        add('gable', p[0], lo, p[1], ang, L, hi - lo, seed, prof, out, yr); gables += 1
    elif hi - lo < 0.8:
        add('cornice', p[0], hi, p[1], ang, L, 0.0, seed, '', out, yr); cornices += 1
    # a downpipe at each end of a front, ground to its eave
    if L > 4 and rnd.random() < 0.6: add('pipe', p[0] + (q[0] - p[0]) * 0.02, g, p[1] + (q[1] - p[1]) * 0.02, ang, 0, lo - g, None, '', out, yr)
print('gables', gables, 'cornices', cornices)

# doors: at each house-number point, on the nearest front within 7 m
doors = 0
for f in json.load(open(DL + '/pand_nummeraanduiding.json')):
    x, y = f['geometry']['coordinates'][:2]; best = None
    for b, p, q, (nx, ny), g in fronts:
        if abs(p[0] - x) > 40 or abs(p[1] - y) > 40: continue
        ex, ey = q[0] - p[0], q[1] - p[1]; L2 = ex * ex + ey * ey
        t = max(0.08, min(0.92, ((x - p[0]) * ex + (y - p[1]) * ey) / L2))
        cx, cy = p[0] + ex * t, p[1] + ey * t; d = math.hypot(cx - x, cy - y)
        if d < 7 and (best is None or d < best[0]): best = (d, cx, cy, nx, ny, g, b)
    if not best: continue
    d, cx, cy, nx, ny, g, b = best
    a = math.atan2(-ny, nx)   # outward normal as an angle in local x/z
    add('door', cx + nx * 0.03, g, cy + ny * 0.03, a, 0, 2.3 if b['year'] < 1900 else 2.2, None, '', a, b['year'] or 0); doors += 1
print('doors', doors)

# lamps, bollards, benches: BGT points on the ground
def ground_pt(x, y):
    g = dt(x, y); return g if g is not None else 2.0
counts = {}
for c, kinds in (('paal', {'lichtmast': 'lamp', 'afsluitpaal': 'bollard'}), ('straatmeubilair', {'bank': 'bench'})):
    for f in json.load(open(DL + c + '.json' if False else DL + '/' + c + '.json')):
        k = kinds.get(f['properties'].get('plus_type') or f['properties'].get('type'))
        if not k: continue
        x, y = f['geometry']['coordinates'][:2]
        if not (X0 + 2 < x < X1 - 2 and Y0 + 2 < y < Y1 - 2) or built(x, y): continue
        # face away from the nearest building
        best = None
        for i in range(16):
            a = i / 16 * 2 * math.pi
            for d in (1, 2, 3, 4, 6, 8):
                if built(x + math.cos(a) * d, y + math.sin(a) * d):
                    if best is None or d < best[0]: best = (d, a)
                    break
        a = math.atan2(-math.sin(best[1]), math.cos(best[1])) + math.pi if best else rnd.random() * 6.28
        add(k, x, ground_pt(x, y), y, a); counts[k] = counts.get(k, 0) + 1
print(counts)

# ---- bridges: deck triangles at the surface model's height; their ground cells walkable ----
def tri_poly(R):
    P = R[:-1] if R[0] == R[-1] else R[:]
    idx = list(range(len(P))); out = []
    area = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
    if area < 0: idx.reverse()
    guard = 0
    while len(idx) > 3 and guard < 5000:
        guard += 1; n = len(idx); found = False
        for i in range(n):
            a, b, c = P[idx[i - 1]], P[idx[i]], P[idx[(i + 1) % n]]
            if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0: continue
            ok = True
            for j in idx:
                if j in (idx[i - 1], idx[i], idx[(i + 1) % n]): continue
                p = P[j]
                d1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); d2 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0]); d3 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0])
                if d1 >= 0 and d2 >= 0 and d3 >= 0: ok = False; break
            if ok: out.append((idx[i - 1], idx[i], idx[(i + 1) % n])); idx.pop(i); found = True; break
        if not found: break
    if len(idx) == 3: out.append(tuple(idx))
    return P, out
bridges = []; bmask = Image.new('L', (350, 350), 0); bd = ImageDraw.Draw(bmask)
for f in json.load(open(DL + '/overbruggingsdeel.json')):
    if f['properties'].get('type_overbruggingsdeel') != 'dek': continue
    g = f['geometry']; polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    for poly in polys:
        R = [tuple(p[:2]) for p in poly[0]]
        hs = [dsm[int(x - X0), int(Y1 - y)] for x, y in R if 0 <= x - X0 < 700 and 0 <= Y1 - y < 700]
        hs += [dsm[int((R[i][0] + R[j][0]) / 2 - X0), int(Y1 - (R[i][1] + R[j][1]) / 2)] for i in range(len(R)) for j in (i - 1,) if 0 <= (R[i][0] + R[j][0]) / 2 - X0 < 700 and 0 <= Y1 - (R[i][1] + R[j][1]) / 2 < 700]
        hs = sorted(v for v in hs if -5 < v < 20)
        if not hs: continue
        # the road where the bridge lands: ground-model heights at its corners on dry land
        ends = sorted(v for v in (dt(x, y) for x, y in R) if v is not None and v > 1.2)
        deck = ends[-1] + 0.05 if ends else hs[len(hs) // 2]
        deck = min(deck, hs[len(hs) // 2] + 0.3)
        P, T = tri_poly(R)
        if not T: continue
        bridges.append(dict(y=f'{deck:.2f}', v=' '.join(f'{loc(x, y)[0]:.2f},{loc(x, y)[1]:.2f}' for x, y in P), t=' '.join(f'{a},{b},{c}' for a, b, c in T)))
        bd.polygon([((x - X0) / 2, (Y1 - y) / 2) for x, y in R], fill=255)
with open(OUT + '/bridges.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=['y', 'v', 't']); w.writeheader(); w.writerows(bridges)
print('bridge decks', len(bridges))
bm = bmask.load()
rows = list(csv.DictReader(open(OUT + '/ground.csv')))
for r, row in enumerate(rows):
    wtr = list(row['water'])
    for c in range(len(wtr)):
        if bm[c, r] and wtr[c] == '1': wtr[c] = '2'
    row['water'] = ''.join(wtr)

def cell_xy(r, c): return (X0 + c * 2 + 1, Y1 - r * 2 - 1)
realpos = []
# ---- boats the survey saw: small dry islands inside the canal are moored boats ----
N = len(rows); W = [list(row['water']) for row in rows]; H = [row['h'].split(' ') for row in rows]
seen = set(); real = 0
for r0 in range(1, N - 1):
    for c0 in range(1, N - 1):
        if W[r0][c0] != '0' or (r0, c0) in seen: continue
        comp = [(r0, c0)]; seen.add((r0, c0)); k = 0
        while k < len(comp) and len(comp) <= 40:
            r, c = comp[k]; k += 1
            for dr_, dc in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                q = (r + dr_, c + dc)
                if 0 <= q[0] < N and 0 <= q[1] < N and W[q[0]][q[1]] == '0' and q not in seen: seen.add(q); comp.append(q)
        if len(comp) > 30 or len(comp) < 2 or any(r in (0, N - 1) or c in (0, N - 1) for r, c in comp): continue
        cs = set(comp); edge = wetn = 0
        for r, c in comp:
            for dr_, dc in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                q = (r + dr_, c + dc)
                if q in cs: continue
                edge += 1; wetn += W[q[0]][q[1]] != '0'
        if wetn < edge * 0.75: continue
        # the canal's water level from the wet neighbours
        lv = [float(H[r + dr_][c + dc]) for r, c in comp for dr_, dc in ((0, 1), (0, -1), (1, 0), (-1, 0)) if W[r + dr_][c + dc] == '1']
        lev = sorted(lv)[len(lv) // 2] if lv else 0.55
        for r, c in comp: W[r][c] = '1'; H[r][c] = f'{lev:.2f}'
        # length and heading from the island's principal axis
        pts = [cell_xy(r, c) for r, c in comp]; mx = sum(p[0] for p in pts) / len(pts); my = sum(p[1] for p in pts) / len(pts)
        sxx = sum((p[0] - mx) ** 2 for p in pts); syy = sum((p[1] - my) ** 2 for p in pts); sxy = sum((p[0] - mx) * (p[1] - my) for p in pts)
        th = 0.5 * math.atan2(2 * sxy, sxx - syy)  # RD angle
        ext = [ (p[0] - mx) * math.cos(th) + (p[1] - my) * math.sin(th) for p in pts]
        L = max(4.5, min(16, max(ext) - min(ext) + 2.4))
        add('boat', mx, lev, my, math.atan2(-math.sin(th), math.cos(th)), L, 0, None)
        real += 1; realpos.append((mx, my))
for r in range(N): rows[r]['water'] = ''.join(W[r]); rows[r]['h'] = ' '.join(H[r])
print('boats from the survey', real)

# ---- boats: simulated, moored along the canal edges where the water is wide enough ----
wet = [[ch != '0' for ch in row['water']] for row in rows]; N = len(rows)
placed = list(realpos); boats = 0
cells = [(r, c) for r in range(2, N - 2) for c in range(2, N - 2) if rows[r]['water'][c] == '1']
rnd.shuffle(cells)
for r, c in cells:
    for dr_, dc in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        if wet[r + dr_][c + dc]: continue
        # the canal runs across this edge; it must be 8 m wide here
        width = 0
        while 0 <= r - dr_ * (width + 1) < N and 0 <= c - dc * (width + 1) < N and wet[r - dr_ * (width + 1)][c - dc * (width + 1)]: width += 1
        if width < 4: continue
        x, y = cell_xy(r, c)
        if any(math.hypot(x - px, y - py) < 13 for px, py in placed): continue
        if any(rows[rr]['water'][cc] == '2' for rr in range(max(0, r - 4), min(N, r + 5)) for cc in range(max(0, c - 4), min(N, c + 5))): continue
        if rnd.random() > 0.45: continue
        # along the canal: perpendicular to the dry side
        L = 5 + rnd.random() * 4
        bx, by = x - dc * 0.4, y + dr_ * 0.4
        add('boat', bx, 0.55, by, math.atan2(dc, -dr_), L, 0, None)
        placed.append((x, y)); boats += 1
        break
print('boats', boats)

with open(OUT + '/ground.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
with open(OUT + '/props.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=list(props[0])); w.writeheader(); w.writerows(props)
print('props', len(props), 'size', os.path.getsize(OUT + '/props.csv'))
