# King tides on the Oregon coast, 22-26 December 2026: data prep.
# Inputs (dl/): NOAA CO-OPS tide predictions (MLLW, feet, local time) for 12
# stations, 10-minute curves and high/low events; AWS Terrarium elevation tiles
# (z9). Outputs (data/): stations.csv (the view's rows) and terrain.csv.
import json, math, os, sys, csv, datetime as dt, urllib.request, io
from PIL import Image
D = os.path.dirname(os.path.abspath(__file__))
DL = D + '/dl'; OUT = D + '/data'; os.makedirs(OUT, exist_ok=True)

# north to south; place = what a visitor would call it
ST = [
  ('9439011', 'Hammond', 'Fort Stevens, Columbia River mouth'),
  ('9437540', 'Garibaldi', 'Tillamook Bay'),
  ('9436381', 'Cascade Head', 'Salmon River, north of Lincoln City'),
  ('9435827', 'Depoe Bay', 'The world’s smallest harbour'),
  ('9435380', 'Newport', 'South Beach, Yaquina Bay'),
  ('9434939', 'Waldport', 'Alsea Bay'),
  ('9434098', 'Florence', 'Siuslaw River'),
  ('9433445', 'Winchester Bay', 'Umpqua River entrance'),
  ('9432780', 'Charleston', 'Coos Bay entrance'),
  ('9431647', 'Port Orford', 'Open-ocean harbour'),
  ('9431011', 'Gold Beach', 'Rogue River mouth'),
  ('9430104', 'Brookings', 'Chetco Cove'),
]
meta = {s['id']: s for s in json.load(open(DL + '/stations.json'))['stations']}
# NOAA stations that measure water level today (not just predictions)
wl = set()
try:
    wl = {s['id'] for s in json.load(open(DL + '/wl.json'))['stations']}
except Exception: pass

T0 = dt.datetime(2026, 12, 22, 0, 0); STEP = 10; N = 5 * 24 * 6 + 1   # 22 Dec 00:00 .. 27 Dec 00:00 PST

def P(s): return dt.datetime.strptime(s, '%Y-%m-%d %H:%M')

def sun(lat, lon, day):
    """Sunrise and sunset, minutes after local midnight (PST = UTC-8), NOAA formulas."""
    n = day.timetuple().tm_yday
    g = 2 * math.pi / 365 * (n - 1 + (12 - 12) / 24)
    eq = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g) - 0.014615 * math.cos(2 * g) - 0.040849 * math.sin(2 * g))
    de = 0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g)
    la = math.radians(lat)
    ha = math.degrees(math.acos(math.cos(math.radians(90.833)) / (math.cos(la) * math.cos(de)) - math.tan(la) * math.tan(de)))
    noon = 720 - 4 * lon - eq            # minutes UTC
    return noon - 4 * ha - 480, noon + 4 * ha - 480

rows = []
for sid, name, place in ST:
    m = meta[sid]; lat, lon = m['lat'], m['lng']
    hl = [(P(e['t']), float(e['v']), e['type']) for e in json.load(open(f'{DL}/{sid}-hilo.json'))['predictions']]
    try:
        pr = {P(e['t']): float(e['v']) for e in json.load(open(f'{DL}/{sid}-10.json'))['predictions']}
    except Exception: pr = {}
    ser = []
    for k in range(N):
        t = T0 + dt.timedelta(minutes=STEP * k)
        if t in pr: ser.append(pr[t]); continue
        # subordinate station: cosine between its high and low (NOAA's own method)
        for (ta, va, _), (tb, vb, _) in zip(hl, hl[1:]):
            if ta <= t <= tb:
                f = (t - ta) / (tb - ta); ser.append(va + (vb - va) * (1 - math.cos(math.pi * f)) / 2); break
    assert len(ser) == N, sid
    # events in the window, and photo windows: a daylight high tide, an hour either side, inside daylight
    ev = []; wins = []
    for t, v, ty in hl:
        if not (T0 <= t < T0 + dt.timedelta(days=5)): continue
        mins = (t - T0).total_seconds() / 60
        ev.append(f'{round(mins)}:{v:.1f}:{ty}')
        if ty == 'H':
            day = dt.datetime(t.year, t.month, t.day); sr, ss = sun(lat, lon, day)
            m0 = (day - T0).total_seconds() / 60
            a, b = max(mins - 60, m0 + sr), min(mins + 60, m0 + ss)
            if b - a >= 30: wins.append(f'{round(a)}:{round(b)}:{round(mins)}:{v:.1f}')
    suns = []
    for d in range(5):
        sr, ss = sun(lat, lon, T0 + dt.timedelta(days=d)); suns.append(f'{round(d*1440+sr)}:{round(d*1440+ss)}')
    hi = max((e for e in hl if e[2] == 'H' and T0 <= e[0] < T0 + dt.timedelta(days=5)), key=lambda e: e[1])
    rows.append(dict(id=sid, name=name, place=place, lat=f'{lat:.4f}', lon=f'{lon:.4f}',
        gauge='yes' if sid in wl else 'no', kind='harmonic' if m.get('type') == 'R' else 'subordinate',
        peak=f'{hi[1]:.1f}', peak_t=str(round((hi[0] - T0).total_seconds() / 60)),
        series=' '.join(f'{v:.2f}' for v in ser), events=' '.join(ev), windows=' '.join(wins), sun=' '.join(suns)))
    print(name, 'peak', hi, 'windows', len(wins), 'gauge', sid in wl)

with open(OUT + '/stations.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)

# ---- terrain: land and seafloor, ~1.5 km grid, metres -------------------------
LAT0, LON0 = 44.1, -124.0
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
W_, E_, S_, N_ = -125.25, -123.25, 41.9, 46.35
Z = 9
def tile_xy(lat, lon):
    x = (lon + 180) / 360 * 2 ** Z
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** Z
    return x, y
tiles = {}
def elev(lat, lon):
    x, y = tile_xy(lat, lon); tx, ty = int(x), int(y)
    k = (tx, ty)
    if k not in tiles:
        p = f'{DL}/t{Z}_{tx}_{ty}.png'
        if not os.path.exists(p):
            urllib.request.urlretrieve(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{tx}/{ty}.png', p)
        tiles[k] = Image.open(p).convert('RGB').load()
    px = tiles[k]; u, v = (x - tx) * 256, (y - ty) * 256
    i, j = min(255, int(u)), min(255, int(v))
    r, g, b = px[i, j]
    return r * 256 + g + b / 256 - 32768
dx = 1500
x0, x1 = (W_ - LON0) * KX, (E_ - LON0) * KX
z0, z1 = -(N_ - LAT0) * KY, -(S_ - LAT0) * KY
nx = int((x1 - x0) / dx) + 1; nz = int((z1 - z0) / dx) + 1
with open(OUT + '/terrain.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['r', 'x0', 'z', 'dx', 'h'])
    for r in range(nz):
        z = z0 + r * dx; lat = LAT0 - z / KY; hs = []
        for c in range(nx):
            lon = LON0 + (x0 + c * dx) / KX
            # 3x3 box average smooths the tile's pixel noise
            s = 0
            for a in (-0.004, 0, 0.004):
                for b in (-0.005, 0, 0.005): s += elev(lat + a, lon + b)
            hs.append(str(round(s / 9)))
        w.writerow([r, round(x0), round(z), dx, ' '.join(hs)])
print('terrain', nx, 'x', nz, 'tiles', len(tiles))
