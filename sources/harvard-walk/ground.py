# Ground classes at 0.5 m from the city's planimetric layers -> data/gclass.csv (a PNG, base64 in chunks)
# R: 1 street asphalt (outside every parcel), 0 inside parcels (the photo decides), 2 concrete sidewalk, 3 brick sidewalk,
#    4 asphalt sidewalk, 5 plaza, 6 tree well, 7 driveway or parking, 8 traffic island, 9 stairs
# G: distance to the nearest mapped curb line, 0..2.55 m in 1 cm steps (255 = farther)
import json, os, io, base64, csv, math
import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
D = os.path.dirname(os.path.abspath(__file__)); DL = D + '/dl'
FT = 0.3048006096012192
T = Transformer.from_crs(4326, 2249, always_xy=True); CXF, CYF = T.transform(-71.1180, 42.3738)
N = 1400; RES = 0.5; HALF = 350.0
def px(lon, lat):
    X, Y = T.transform(lon, lat); return (((X - CXF) * FT + HALF) / RES, (-(Y - CYF) * FT + HALF) / RES)
def rings(g):
    if g['type'] == 'Polygon': return [g['coordinates']]
    if g['type'] == 'MultiPolygon': return g['coordinates']
    return []
def near(pts): return any(-200 < x < N + 200 and -200 < y < N + 200 for x, y in pts)
img = Image.new('L', (N, N), 1); dr = ImageDraw.Draw(img)
def fill(path, val, pick=lambda p: True):
    for f in json.load(open(path))['features']:
        if not f.get('geometry') or not pick(f['properties']): continue
        for poly in rings(f['geometry']):
            outer = [px(*c[:2]) for c in poly[0]]
            if len(outer) < 3 or not near(outer): continue
            v = val(f['properties']) if callable(val) else val
            dr.polygon(outer, fill=v)
            for hole in poly[1:]: dr.polygon([px(*c[:2]) for c in hole], fill=1 if v == 0 else 0)
fill(DL + '/parcels.geojson', 0)
SW = {'SW-CONCRETE': 2, 'SW-BRICK': 3, 'SW-BITMINOUS': 4, 'SW-OPWALK': 2, 'SW-BRIDGE': 2, None: 2}
fill(DL + '/BASEMAP_Driveways.geojson', 7)
fill(DL + '/BASEMAP_Plazas.geojson', 5)
fill(DL + '/BASEMAP_Sidewalks.geojson', lambda p: SW.get(p.get('TYPE'), 2), lambda p: p.get('TYPE') != 'TREE-WELL')
fill(DL + '/BASEMAP_Roads.geojson', 8, lambda p: p.get('TYPE') == 'RD-TRAF-ISLAND')
fill(DL + '/BASEMAP_Sidewalks.geojson', 6, lambda p: p.get('TYPE') == 'TREE-WELL')
fill(DL + '/BASEMAP_Stairs.geojson', 9)
cls = np.array(img)
# curb distance field
dist = np.full((N, N), 2.55, np.float32)
ys, xs = np.mgrid[0:N, 0:N]; cx = (xs + 0.5); cy = (ys + 0.5)
nseg = 0
for f in json.load(open(DL + '/BASEMAP_Curbs.geojson'))['features']:
    g = f['geometry']; lines = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates'] if g['type'] == 'MultiLineString' else []
    for ln in lines:
        P = [px(*c[:2]) for c in ln]
        if not near(P): continue
        for (ax, ay), (bx, by) in zip(P, P[1:]):
            x0 = int(max(0, min(ax, bx) - 6)); x1 = int(min(N, max(ax, bx) + 7)); y0 = int(max(0, min(ay, by) - 6)); y1 = int(min(N, max(ay, by) + 7))
            if x0 >= x1 or y0 >= y1: continue
            X = cx[y0:y1, x0:x1]; Y = cy[y0:y1, x0:x1]; dx, dy = bx - ax, by - ay; L2 = dx * dx + dy * dy or 1e-9
            t = np.clip(((X - ax) * dx + (Y - ay) * dy) / L2, 0, 1)
            d = np.hypot(X - ax - t * dx, Y - ay - t * dy) * RES
            np.minimum(dist[y0:y1, x0:x1], d, out=dist[y0:y1, x0:x1]); nseg += 1
G = np.clip(np.round(dist * 100), 0, 255).astype(np.uint8)
rgb = np.dstack([cls.astype(np.uint8), G, np.zeros_like(G)])
im = Image.fromarray(rgb, 'RGB'); im.save(DL + '/gclass.png', optimize=True)
b = base64.b64encode(open(DL + '/gclass.png', 'rb').read()).decode()
with open(D + '/data/gclass.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['i', 'b64'])
    for k in range(0, len(b), 60000): w.writerow([k // 60000, b[k:k + 60000]])
u, c = np.unique(cls, return_counts=True)
print('curb segments', nseg, 'classes', dict(zip(u.tolist(), (c / c.sum()).round(3).tolist())), 'png bytes', len(b) * 3 // 4)
pal = np.array([[90, 90, 90], [30, 30, 30], [200, 200, 195], [170, 70, 50], [60, 60, 70], [220, 180, 120], [110, 80, 40], [70, 70, 70], [150, 200, 150], [240, 240, 240]], np.uint8)
vis = pal[np.clip(cls, 0, 9)]; vis[dist < 0.3] = [255, 255, 0]
Image.fromarray(vis).save(DL + '/gclass-vis.png')
