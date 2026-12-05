# species and planting year for every map tree, from the city's tree register (Gemeente Utrecht bomenkaart WFS, GeoJSON in WGS84)
import json, csv, math, sys
from rd import to_rd
CX, CY = 136786, 455851
reg = []
for p in json.load(open('../bomen/rd.json')):
    x, y = p['x'], p['y']
    g = (p.get('Legenda') or '').strip(); sci = p.get('Wetenschap') or ''
    if g in ('Niet', 'Onbekend', ''): g = None
    reg.append((x - CX, -(y - CY), g, sci, p.get('plantjaar') or 0))
rows = list(csv.DictReader(open('data/trees.csv')))
used = set(); out = []; exact = near = 0
pairs = sorted(((math.hypot(float(r['x']) - q[0], float(r['z']) - q[1]), i, j) for i, r in enumerate(rows) for j, q in enumerate(reg) if abs(float(r['x']) - q[0]) < 5 and abs(float(r['z']) - q[1]) < 5))
match = {}
for d, i, j in pairs:
    if d < 4 and i not in match and j not in used: match[i] = j; used.add(j)
known = [q for q in reg if q[2]]
for i, r in enumerate(rows):
    x, z = float(r['x']), float(r['z']); q = reg[match[i]] if i in match else None
    sp, yr, sci = (q[2], q[4], q[3]) if q and q[2] else (None, q[4] if q else 0, '')
    if sp: exact += 1
    else:
        n = min(known, key=lambda k: math.hypot(k[0] - x, k[1] - z)); 
        if math.hypot(n[0] - x, n[1] - z) < 30: sp, sci = n[2], n[3]; near += 1
        else: sp, sci = 'Tilia', ''
    r.update(sp=sp, yr=yr, purple=1 if ('Nigra' in sci or 'Atropurpur' in sci or 'Royal' in sci or 'Crimson' in sci or 'Faassen' in sci) else 0)
    out.append(r)
w = csv.DictWriter(open('data/trees.csv', 'w'), fieldnames=['x', 'z', 'ground', 'h', 'r', 'sp', 'yr', 'purple']); w.writeheader(); w.writerows(out)
import collections
print('trees', len(out), 'matched', exact, 'by neighbour', near, collections.Counter(r['sp'] for r in out).most_common(14), 'purple', sum(r['purple'] for r in out))
