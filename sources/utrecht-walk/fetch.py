# Fetch 3D BAG buildings (CityJSON features) for the Utrecht centre box, following paging.
import json, sys, urllib.request, os
D = os.path.dirname(os.path.abspath(__file__)) + '/dl'
X0, Y0, X1, Y1 = 136436, 455501, 137136, 456201
url = f'https://api.3dbag.nl/collections/pand/items?bbox={X0},{Y0},{X1},{Y1}&limit=100'
feats, meta, n = [], None, 0
while url:
    d = json.load(urllib.request.urlopen(url, timeout=120))
    meta = meta or d['metadata']
    for f in d['features']: f['transform'] = d['metadata']['transform']
    feats += d['features']; n += 1
    url = next((l['href'] for l in d.get('links', []) if l['rel'] == 'next'), None)
    print(n, len(feats), d.get('numberMatched'), file=sys.stderr)
json.dump({'metadata': meta, 'features': feats}, open(D + '/bag-utrecht.json', 'w'))
