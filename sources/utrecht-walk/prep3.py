# Street life from OpenStreetMap (ODbL): bike parking, café terraces, shops, and the paths people walk.
# Writes data/bikes.csv (x, z, a, lean, s), data/terrace.csv (k, x, z, a, s), data/paths.csv (k, v).
import json, csv, math, random
from rd import to_rd
rnd = random.Random(7)
CX, CY, HALF = 136786.0, 455851.0, 350
def loc(lat, lon): x, y = to_rd(lat, lon); return x - CX, -(y - CY)
G = list(csv.DictReader(open('data/ground.csv'))); N = len(G); gx0 = float(G[0]['x0']); gz0 = float(G[0]['z']); gd = float(G[0]['dx'])
def wet(x, z):
    c, r = round((x - gx0) / gd), round((z - gz0) / gd)
    return not (0 <= r < N and 0 <= c < N) or G[r]['water'][c] == '1'
inside = lambda x, z: -HALF + 3 < x < HALF - 3 and -HALF + 3 < z < HALF - 3
doors = [(float(r['x']), float(r['z']), float(r['a'])) for r in csv.DictReader(open('data/props.csv')) if r['kind'] == 'door']
def near_door(x, z, R=18):
    best = None
    for dx, dz, a in doors:
        d = math.hypot(dx - x, dz - z)
        if d < R and (best is None or d < best[0]): best = (d, dx, dz, a)
    return best
E = json.load(open('dl/osm.json'))['elements']
bikes, terr, paths = [], [], []
def bike(x, z, a, lean=0.0):
    if inside(x, z) and not wet(x, z): bikes.append(dict(x=f'{x:.2f}', z=f'{z:.2f}', a=f'{a:.3f}', lean=f'{lean:.3f}', s=f'{rnd.random():.3f}'))
for e in E:
    t = e.get('tags', {})
    if t.get('amenity') == 'bicycle_parking':
        cap = int(t['capacity']) if str(t.get('capacity', '')).isdigit() else 10
        n = max(2, int(cap * (0.55 + 0.35 * rnd.random())))
        if e['type'] == 'way' and e.get('geometry'):
            P = [loc(g['lat'], g['lon']) for g in e['geometry']]
            # the long axis of the area or line; rows of bikes along it
            best = max(((P[i], P[i + 1]) for i in range(len(P) - 1)), key=lambda q: math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]))
            (x0, z0), (x1, z1) = best; L = math.hypot(x1 - x0, z1 - z0) or 1; ux, uz = (x1 - x0) / L, (z1 - z0) / L
            rows = max(1, min(4, n // max(1, int(L / 0.62))))
            cx = sum(p[0] for p in P) / len(P); cz = sum(p[1] for p in P) / len(P)
            for k in range(min(n, int(L / 0.62) * rows)):
                row, i = k % rows, k // rows; off = (row - (rows - 1) / 2) * 2.1
                s = -L / 2 + 0.3 + i * 0.62
                x, z = cx + ux * s - uz * off, cz + uz * s + ux * off
                bike(x + rnd.gauss(0, 0.05), z + rnd.gauss(0, 0.05), math.atan2(ux, -uz) + (math.pi if row % 2 else 0) + rnd.gauss(0, 0.08))
        elif e['type'] == 'node':
            x, z = loc(e['lat'], e['lon']); d = near_door(x, z)
            a = d[3] if d else rnd.random() * 6.28   # the facing of the nearest front: bikes stand facing it, the row runs along it
            ux, uz = -math.sin(a), math.cos(a)
            for i in range(min(n, 40)):
                s = (i - min(n, 40) / 2) * 0.6
                bike(x + ux * s, z + uz * s, a + math.pi + rnd.gauss(0, 0.1))
    elif t.get('amenity') in ('cafe', 'restaurant', 'bar', 'pub') and t.get('outdoor_seating') == 'yes':
        if e['type'] == 'node': x, z = loc(e['lat'], e['lon'])
        elif e.get('center'): x, z = loc(e['center']['lat'], e['center']['lon'])
        elif e.get('geometry'): g = e['geometry']; x, z = loc(sum(p['lat'] for p in g) / len(g), sum(p['lon'] for p in g) / len(g))
        else: continue
        d = near_door(x, z, 25)
        if not d: continue
        _, dx, dz, a = d; fx, fz = math.cos(a), math.sin(a); ux, uz = -fz, fx
        n = 2 + int(rnd.random() * 4); par = rnd.random() < 0.6
        for i in range(n):
            s = (i - (n - 1) / 2) * 2.2; out = 2.0 + (i % 2) * 1.6
            x2, z2 = dx + ux * s + fx * out, dz + uz * s + fz * out
            if inside(x2, z2) and not wet(x2, z2):
                terr.append(dict(k='table', x=f'{x2:.2f}', z=f'{z2:.2f}', a=f'{a + rnd.gauss(0, 0.2):.3f}', s=f'{rnd.random():.3f}'))
                if par and i % 2 == 0: terr.append(dict(k='parasol', x=f'{x2:.2f}', z=f'{z2:.2f}', a=f'{a:.3f}', s=f'{(hash(t.get("name", "")) % 1000) / 1000:.3f}'))
    elif 'highway' in t and e['type'] == 'way' and t['highway'] in ('footway', 'pedestrian', 'residential', 'living_street', 'service', 'unclassified', 'path', 'cycleway', 'tertiary'):
        P = [loc(g['lat'], g['lon']) for g in e.get('geometry', [])]
        P = [p for p in P if inside(*p)]
        if len(P) >= 2 and sum(math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) for i in range(len(P) - 1)) > 15:
            k = 'cycle' if t['highway'] in ('cycleway', 'residential', 'tertiary', 'unclassified') else 'foot'
            paths.append(dict(k=k, v=' '.join(f'{x:.1f},{z:.1f}' for x, z in P)))
# bikes leaning on the house fronts beside the doors: the city's other bike rack (simulated)
for dx, dz, a in doors:
    if rnd.random() < 0.28:
        fx, fz = math.cos(a), math.sin(a); ux, uz = -fz, fx
        for j in range(1 + (rnd.random() < 0.4)):
            s = rnd.choice((-1, 1)) * (1.2 + j * 0.7 + rnd.random() * 0.6)
            bike(dx + ux * s + fx * 0.45, dz + uz * s + fz * 0.45, math.atan2(uz, ux) + (math.pi if rnd.random() < 0.5 else 0), 0.22 * rnd.choice((-1, 1)))
for name, rows, f in (('bikes', bikes, ['x', 'z', 'a', 'lean', 's']), ('terrace', terr, ['k', 'x', 'z', 'a', 's']), ('paths', paths, ['k', 'v'])):
    with open(f'data/{name}.csv', 'w', newline='') as fo: w = csv.DictWriter(fo, fieldnames=f); w.writeheader(); w.writerows(rows)
print('bikes', len(bikes), 'terrace', len(terr), 'paths', len(paths), 'cycle', sum(p['k'] == 'cycle' for p in paths))
