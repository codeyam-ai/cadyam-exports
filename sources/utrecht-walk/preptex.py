# CC0 materials from ambientCG → data/tex.csv: per layer a colour and a normal map, 512 px JPEG, base64 in chunks
import csv, base64, io, glob
from PIL import Image
X = '/private/tmp/claude-501/s/176692384569/scratchpad/tex/x'
LAYERS = ['Bricks097', 'Bricks059', 'Bricks085', 'PaintedBricks004', 'Plaster001', 'Bricks084', 'RoofingTiles012A', 'RoofingTiles013A', 'PavingStones114', 'PavingStones098']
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
