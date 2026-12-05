# Montgomery County bus stops (county open data, m7bi-gqx6) joined to weekday
# Ride On departures per stop from the Ride On GTFS feed (Sep 2026–Jan 2027).
import csv, collections, sys, os
D = os.path.dirname(os.path.abspath(__file__))
g = D + '/dl/gtfs/'
wk = {r['service_id'] for r in csv.DictReader(open(g + 'calendar.txt')) if r['monday'] == '1'}
trips = {r['trip_id']: r['route_id'] for r in csv.DictReader(open(g + 'trips.txt')) if r['service_id'] in wk}
rname = {r['route_id']: r['route_short_name'] for r in csv.DictReader(open(g + 'routes.txt'))}
code = {r['stop_id']: r['stop_code'] for r in csv.DictReader(open(g + 'stops.txt'))}
dep = collections.Counter(); rts = collections.defaultdict(set)
for r in csv.DictReader(open(g + 'stop_times.txt')):
    t = r['trip_id']
    if t in trips:
        c = code.get(r['stop_id']); dep[c] += 1; rts[c].add(rname.get(trips[t], ''))
out = []; matched = 0
for r in csv.DictReader(open(D + '/dl/stops.csv')):
    p = r['the_geom'].replace('POINT (', '').replace(')', '').split()
    if len(p) != 2: continue
    c = r['stopcode']; n = dep.get(c, 0); matched += c in dep
    b, s = int(r['benches'] or 0), int(r['shelters'] or 0)
    amen = 'shelter' if s > 0 else 'bench' if b > 0 else 'none'
    out.append({'stop_code': c, 'name': (r['onstreet'] + ' & ' + r['atstreet']).title(), 'heading': r['heading'], 'lon': p[0], 'lat': p[1],
                'routes': r['routes'], 'benches': b, 'shelters': s, 'trashcans': r['trashcans'], 'amenity': amen,
                'rideon_weekday_buses': n, 'rideon_routes': ' '.join(sorted(x for x in rts.get(c, ()) if x))})
w = csv.DictWriter(open(D + '/data/stops.csv', 'w', newline=''), fieldnames=list(out[0]), lineterminator='\n')
w.writeheader(); w.writerows(out)
print('stops', len(out), 'matched to Ride On', matched)
