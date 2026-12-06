# Building footprints at 0.5 m from data/buildings.csv (the roof triangles seen from above) -> dl/foot.png.
# prep.py reads it on its next run to keep benches and spots off buildings.
import csv, re; csv.field_size_limit(10**9)
from PIL import Image, ImageDraw
im = Image.new('L', (1400, 1400), 0); d = ImageDraw.Draw(im)
for r in csv.DictReader(open('data/buildings.csv')):
    V = [tuple(map(float, q.split(','))) for q in r['v'].split(' ')]
    I = list(map(int, re.split('[ ,]+', r['r'].strip()))) if r['r'].strip() else []
    for k in range(0, len(I) - 2, 3):
        d.polygon([((V[i][0] * 0.05 + 350) * 2, (V[i][2] * 0.05 + 350) * 2) for i in I[k:k + 3]], fill=255)
im.save('dl/foot.png')
