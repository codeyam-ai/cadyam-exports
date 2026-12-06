# The surroundings: MassGIS 2023 statewide orthophoto (web tiles, level 16, ~1.8 m here), resampled onto the
# local grid (x east, z south, centred on the box) as a 4 km, 2048 px picture -> data/outer.csv
import math, os, io, base64, csv, urllib.request
import numpy as np
from PIL import Image
from pyproj import Transformer
D = os.path.dirname(os.path.abspath(__file__)); DL = D + '/dl'; T = DL + '/tiles'; os.makedirs(T, exist_ok=True)
FT = 0.3048006096012192
TO_SP = Transformer.from_crs(4326, 2249, always_xy=True); SP_TO_M = Transformer.from_crs(2249, 3857, always_xy=True)
CXF, CYF = TO_SP.transform(-71.1180, 42.3738); CYF -= 700.0 / FT   # the river tile: 700 m south of the Square tile, edge to edge
Z = 16; R0 = 20037508.342789244; RES = 2 * R0 / 256 / 2 ** Z
N = 2048; SPAN = 4000.0
xs = (np.arange(N) + 0.5) / N * SPAN - SPAN / 2
X, Zs = np.meshgrid(xs, xs)                       # local metres; rows go south
mx, my = SP_TO_M.transform(CXF + X.ravel() / FT, CYF - Zs.ravel() / FT)
tx = (np.array(mx) + R0) / RES; ty = (R0 - np.array(my)) / RES   # global pixel coordinates at level Z
c0, c1 = int(tx.min() // 256), int(tx.max() // 256); r0, r1 = int(ty.min() // 256), int(ty.max() // 256)
mos = Image.new('RGB', ((c1 - c0 + 1) * 256, (r1 - r0 + 1) * 256))
for r in range(r0, r1 + 1):
    for c in range(c0, c1 + 1):
        p = f'{T}/{Z}_{r}_{c}.jpg'
        if not os.path.exists(p):
            u = f'https://tiles.arcgis.com/tiles/hGdibHYSPO59RG1h/arcgis/rest/services/orthos2023/MapServer/tile/{Z}/{r}/{c}'
            open(p, 'wb').write(urllib.request.urlopen(u, timeout=60).read())
        mos.paste(Image.open(p).convert('RGB'), ((c - c0) * 256, (r - r0) * 256))
A = np.asarray(mos).astype(np.float32)
px = tx - c0 * 256 - 0.5; py = ty - r0 * 256 - 0.5
x0 = np.clip(np.floor(px).astype(int), 0, A.shape[1] - 2); y0 = np.clip(np.floor(py).astype(int), 0, A.shape[0] - 2)
fx = (px - x0)[:, None]; fy = (py - y0)[:, None]
out = (A[y0, x0] * (1 - fx) * (1 - fy) + A[y0, x0 + 1] * fx * (1 - fy) + A[y0 + 1, x0] * (1 - fx) * fy + A[y0 + 1, x0 + 1] * fx * fy)
img = Image.fromarray(out.reshape(N, N, 3).clip(0, 255).astype(np.uint8))
img.save(DL + '/outer.jpg', quality=85)
buf = io.BytesIO(); img.save(buf, 'JPEG', quality=70, optimize=True); b = base64.b64encode(buf.getvalue()).decode()
with open(D + '/data/outer.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['i', 'b64'])
    for k in range(0, len(b), 60000): w.writerow([k // 60000, b[k:k + 60000]])
print('tiles', (c1 - c0 + 1) * (r1 - r0 + 1), 'outer bytes', len(buf.getvalue()))
