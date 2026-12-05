# The export ships map layers' text only and rounds their coordinates to
# about 10 m, so the city's shapes go in as plain tables instead: each row a
# shape, its points as text in local metres (to 0.1 m) from 42.375 N, 71.11 W
# (x east, z south), which the module reads with ctx.table.
import json, csv, math, os
D = os.path.dirname(os.path.abspath(__file__))
LAT0, LON0 = 42.375, -71.11
KX, KY = 111320 * math.cos(LAT0 * math.pi / 180), 110574
def pts(coords): return ' '.join('%.1f,%.1f' % ((q[0] - LON0) * KX, -(q[1] - LAT0) * KY) for q in coords)
def write(name, fields, rows):
    w = csv.writer(open(D + '/data/' + name, 'w', newline=''), lineterminator='\n'); w.writerow(fields); w.writerows(rows)
    print(name, len(rows), os.path.getsize(D + '/data/' + name))
L = lambda n: json.load(open(D + '/data/' + n))
write('buildings.csv', ['h', 'ring'], [[f['properties']['h'], pts(f['geometry']['coordinates'][0])] for f in L('buildings.geojson')['features']])
write('streets.csv', ['name', 'line'], [[f['properties']['name'], pts(f['geometry']['coordinates'])] for f in L('streets.geojson')['features']])
write('tow.csv', ['street', 'side', 'type', 'offset', 'line'], [[p['street'], p['side'], p['type'], p['offset'], pts(f['geometry']['coordinates'])] for f in L('tow.geojson')['features'] for p in [f['properties']]])
