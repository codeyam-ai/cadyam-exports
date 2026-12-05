import json, urllib.request, sys
X0,Y0,X1,Y1 = 136436, 455501, 137136, 456201
def get(coll):
    out=[]; url=f'https://api.pdok.nl/lv/bgt/ogc/v1/collections/{coll}/items?bbox={X0},{Y0},{X1},{Y1}&bbox-crs=http://www.opengis.net/def/crs/EPSG/0/28992&crs=http://www.opengis.net/def/crs/EPSG/0/28992&limit=1000&f=json'
    while url:
        d=json.load(urllib.request.urlopen(url, timeout=60))
        out+=d['features']; url=next((l['href'] for l in d.get('links',[]) if l.get('rel')=='next'), None)
    cur=[f for f in out if not f['properties'].get('eind_registratie') and not f['properties'].get('termination_date')]
    json.dump(cur, open(f'dl/{coll}.json','w')); return cur
for c in sys.argv[1:]:
    f=get(c); from collections import Counter
    keys=[k for k in (f[0]['properties'] if f else {}) if 'type' in k or 'functie' in k]
    print(c, len(f), keys, Counter(str(x['properties'].get('plus_type') or x['properties'].get('type') or x['properties'].get('functie')) for x in f).most_common(8))
