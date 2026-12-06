# Ground classes at 0.5 m from the city's planimetric layers -> data/gclass.csv (a PNG, base64 in chunks)
# R: 1 street asphalt (outside every parcel), 0 inside parcels (the photo decides), 2 concrete sidewalk, 3 brick sidewalk,
#    4 asphalt sidewalk, 5 plaza, 6 tree well, 7 driveway or parking, 8 traffic island, 9 stairs
# G: distance to the nearest mapped curb line, 0..2.55 m in 1 cm steps (255 = farther)
# B: lawn (255) vs path (0) inside parcels, from the photo
import json, os, io, base64, csv, math
import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
D = os.path.dirname(os.path.abspath(__file__)); DL = D + '/dl'
FT = 0.3048006096012192
T = Transformer.from_crs(4326, 2249, always_xy=True); CXF, CYF = T.transform(-71.1180, 42.3738); CYF -= 700.0 / FT   # the river tile: 700 m south of the Square tile, edge to edge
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

# B: lawn inside parcels, from the 2025 photo (255 lawn, 0 path or paving). Paths are lighter than their
# surroundings and not green, or light and smooth; specks under ~75 m2 that join no network are dropped.
class nd:
    @staticmethod
    def uniform_filter(a,k):
        a=np.asarray(a,np.float64); p=k//2; P=np.pad(a,p,mode='edge'); c=P.cumsum(0).cumsum(1); c=np.pad(c,((1,0),(1,0)))
        H,W=a.shape; return ((c[k:k+H,k:k+W]-c[0:H,k:k+W]-c[k:k+H,0:W]+c[0:H,0:W])/(k*k)).astype(np.float32)
    @staticmethod
    def binary_opening(m,iterations=1): return nd._mx(nd._mn(m))
    @staticmethod
    def binary_closing(m,iterations=1): return nd._mn(nd._mx(m))
    @staticmethod
    def _mx(m): return nd.uniform_filter(m.astype(np.float32),3)>0.01
    @staticmethod
    def _mn(m): return nd.uniform_filter(m.astype(np.float32),3)>0.99
full=np.asarray(Image.open(''+DL+'/photo-box.jpg').convert('RGB')).astype(np.float32)/255   # 4096 px, 17 cm
Lf=0.2126*full[...,0]+0.7152*full[...,1]+0.0722*full[...,2]
# texture: local std of luminance over ~0.7 m, at full res, then pooled to 0.5 m
m=nd.uniform_filter(Lf,5); v=nd.uniform_filter(Lf*Lf,5)-m*m; sd=np.sqrt(np.maximum(v,0))
def pool(a): return np.asarray(Image.fromarray(a.astype(np.float32),'F').resize((N,N),Image.BOX))
sd=pool(sd); L=pool(Lf); gr=pool(full[...,1]-full[...,0]); bl=pool(full[...,2]-full[...,0])
for a in (sd,L,gr): pass
sd=nd.uniform_filter(sd,3); L=nd.uniform_filter(L,3); gr=nd.uniform_filter(gr,3)
Lb = nd.uniform_filter(L, 15)
path = ((L - Lb > 0.025) & (gr < -0.005)) | ((L > 0.5) & (sd < 0.05))
path = nd.binary_closing(nd.binary_opening(path))
def label(m):
    # union-find over 4-connected runs
    H,W=m.shape; lab=np.zeros((H,W),np.int32); par=[0]; nxt=1
    def find(a):
        while par[a]!=a: par[a]=par[par[a]]; a=par[a]
        return a
    for y in range(H):
        row=m[y]; xs=np.flatnonzero(row)
        if not len(xs): continue
        br=np.flatnonzero(np.diff(xs)!=1)+1; starts=np.split(xs,br)
        for run in starts:
            up=lab[y-1,run[0]:run[-1]+1] if y else np.zeros(0,np.int32); ups=set(up[up>0].tolist())
            if ups:
                r=min(find(u) for u in ups)
                for u in ups: par[find(u)]=r
            else: r=nxt; par.append(nxt); nxt+=1
            lab[y,run[0]:run[-1]+1]=r
    P=np.array([find(i) for i in range(nxt)],np.int32); return P[lab]
lab = label(path); ids, cnt = np.unique(lab, return_counts=True); path = np.isin(lab, ids[(cnt >= 300) & (ids > 0)])
# where the city maps nothing (the river banks, Boston across the river), OpenStreetMap's roads decide: outside the
# parcels a pixel stays street only within a road's width; footways and cycleways are paths, never lawn
import os
if os.path.exists(DL + '/osm-hw.json'):
    WID = {'motorway': 8, 'trunk': 8, 'primary': 12, 'secondary': 10, 'tertiary': 9, 'residential': 7.5, 'unclassified': 7, 'living_street': 6,
           'service': 4.5, 'motorway_link': 6, 'trunk_link': 6, 'primary_link': 6, 'secondary_link': 6}
    rim = Image.new('L', (N, N), 0); fim = Image.new('L', (N, N), 0); rd = ImageDraw.Draw(rim); fd = ImageDraw.Draw(fim)
    for e in json.load(open(DL + '/osm-hw.json'))['elements']:
        t = e.get('tags', {}); h = t.get('highway'); P = [px(p['lon'], p['lat']) for p in e.get('geometry', [])]
        if len(P) < 2 or not near(P) or t.get('area') == 'yes': continue
        try: wv = float(str(t.get('width', '')).replace('m', '').strip())
        except ValueError: wv = 0
        if h in WID:
            w_ = wv or WID[h]; rd.line(P, fill=255, width=max(1, int(round(w_ / RES)))); [rd.ellipse((x - w_ / RES / 2, y - w_ / RES / 2, x + w_ / RES / 2, y + w_ / RES / 2), fill=255) for x, y in P]
        elif h in ('footway', 'cycleway', 'path', 'pedestrian', 'steps', 'bridleway'):
            w_ = wv or (3.0 if h in ('cycleway', 'pedestrian') else 2.2); fd.line(P, fill=255, width=max(1, int(round(w_ / RES))))
    road = np.array(rim) > 127; foot_ = np.array(fim) > 127
    water = (np.array(Image.open(DL + '/water.png')) > 127) if os.path.exists(DL + '/water.png') else np.zeros_like(road)
    loose = (cls == 1) & ~road & ~water
    cls[loose] = 0
    path = path | (foot_ & (cls == 0))
    print('street outside any road, now traced', round(loose.mean(), 3))
lawn = ((cls == 0) & ~path).astype(np.float32)
lawn = np.clip(nd.uniform_filter(lawn, 3) * 255, 0, 255).astype(np.uint8)
rgb = np.dstack([cls.astype(np.uint8), G, lawn])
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
