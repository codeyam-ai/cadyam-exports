# CC0 materials from ambientCG -> data/tex.csv: per layer a colour and a normal map, 512 px JPEG, base64 in chunks
# 0-2 brick walls, 3 clapboard (relief only; the paint is per building), 4 plaster, 5 stone, 6 clay tile, 7 slate,
# 8 brick sidewalk, 9 street asphalt, 10 concrete sidewalk, 11 lawn, 12 gravel path
import csv, base64, io, glob, os
from PIL import Image
X = os.path.dirname(os.path.abspath(__file__)) + '/dl/tex'
LAYERS = ['Bricks097', 'Bricks059', 'Bricks085', 'WoodSiding005', 'Plaster001', 'Bricks084', 'RoofingTiles012A', 'RoofingTiles013A', 'PavingStones114', 'Asphalt031', 'Concrete042A', 'Grass004', 'Gravel022']
CH = 60000; rows = []; total = 0
for L, name in enumerate(LAYERS):
    for k, suf in (('c', 'Color'), ('n', 'NormalGL')):
        f = glob.glob(f'{X}/{name}/*_{suf}.jpg')[0]
        im = Image.open(f).convert('RGB').resize((512, 512), Image.LANCZOS)
        buf = io.BytesIO(); im.save(buf, 'JPEG', quality=86 if k == 'c' else 90); b = base64.b64encode(buf.getvalue()).decode(); total += len(b)
        for i in range(0, len(b), CH): rows.append({'L': L, 'k': k, 'i': i // CH, 'b64': b[i:i + CH]})
with open('data/tex.csv', 'w', newline='') as fo:
    w = csv.DictWriter(fo, fieldnames=['L', 'k', 'i', 'b64']); w.writeheader(); w.writerows(rows)
print('layers', len(LAYERS), 'rows', len(rows), 'b64 bytes', total)
