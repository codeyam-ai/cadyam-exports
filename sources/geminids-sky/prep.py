import csv, sys
src, out = sys.argv[1], sys.argv[2]
rows = []
with open(src, newline='') as f:
    for r in csv.DictReader(f):
        try: mag = float(r['mag'])
        except: continue
        if r['proper'] == 'Sol' or mag > 6.5: continue
        ci = r['ci'] or '0.6'
        rows.append([round(float(r['ra']) * 15, 4), round(float(r['dec']), 4), round(mag, 2), round(float(ci), 2), r['proper'], r['con']])
rows.sort(key=lambda x: x[2])
with open(out, 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['ra_deg', 'dec_deg', 'mag', 'color_index', 'name', 'constellation']); w.writerows(rows)
print(len(rows), 'stars', sum(1 for r in rows if r[2] <= 5.0), 'to mag 5')
