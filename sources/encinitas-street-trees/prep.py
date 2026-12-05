import json,csv,sys,collections as C
D=sys.argv[1]
def J(n): return json.load(open(f'{D}/{n}'))
s=J('street.json'); comm=J('communities.geojson')
# communities: keep the 5 named ones
polys=[]
for f in comm['features']:
    nm=f['properties']['comments']
    if nm=='Sphere of Influence': continue
    g=f['geometry']; ps=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
    for p in ps: polys.append((nm,p[0]))
def pip(r,x,y):
    ins=False;n=len(r);j=n-1
    for i in range(n):
        xi,yi=r[i];xj,yj=r[j]
        if (yi>y)!=(yj>y) and x<(xj-xi)*(y-yi)/(yj-yi)+xi: ins=not ins
        j=i
    return ins
def community(x,y):
    for nm,r in polys:
        if pip(r,x,y): return nm
    return ''
MID={'01-15':8,'15-30':22,'30-45':38,'45-60':52,'60+':66}
def form(r):
    n=(r.get('commonname') or '').upper(); t=r.get('treetype')
    if 'PALM' in n or t=='P': return 'palm'
    if t=='C': return 'conifer'
    if t in('E','Evergreen'): return 'evergreen'
    if t in('D','Deciduous'): return 'deciduous'
    return 'other'
rows=[];stat=C.Counter()
for r in s:
    ls=r.get('lifecyclestatus'); n=(r.get('commonname') or '').strip()
    if ls=='ACT' and n.upper() not in('VACANT SITE','STUMP','UNSUITABLE SITE'): kind='tree'
    elif n.upper()=='VACANT SITE' or ls=='VCT': kind='vacant'
    elif n.upper()=='STUMP' or ls=='PRM': kind='stump'
    elif ls=='PRP': kind='proposed'
    else: continue
    x,y=r['the_geom']['coordinates']
    h=r.get('wca_height')
    rows.append(dict(lat=round(y,6),lon=round(x,6),kind=kind,
      name=n.title() if n.isupper() else n, botanical=r.get('botanicalname') or '',
      form=form(r) if kind in('tree','proposed') else '',
      height_band=h if h in MID else '', height_ft=MID.get(h,'') if kind=='tree' else '',
      dbh_band=r.get('wca_dbh') if r.get('wca_dbh') not in(None,'---') else '',
      value=int(float(r['estimatedvalue'])) if kind=='tree' and r.get('estimatedvalue') else '',
      address=(r.get('location') or '').title(), community=community(x,y)))
    stat[kind]+=1
print(stat, C.Counter(r['community'] for r in rows))
with open(f'{D}/encinitas-street-trees.csv','w',newline='') as fh:
    w=csv.DictWriter(fh,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
# basemap layers, rounded
def rnd(c):
    if isinstance(c[0],(int,float)): return [round(c[0],5),round(c[1],5)]
    return [rnd(x) for x in c]
out={'type':'FeatureCollection','features':[{'type':'Feature','properties':{'name':nm},'geometry':{'type':'Polygon','coordinates':[rnd(r)]}} for nm,r in polys]}
json.dump(out,open(f'{D}/encinitas-communities.geojson','w'),separators=(',',':'))
st=J('streets_raw.geojson')
keep=[{'type':'Feature','properties':{'cls':f['properties'].get('functionclass') or '','name':f['properties'].get('fullname') or ''},'geometry':{'type':f['geometry']['type'],'coordinates':rnd(f['geometry']['coordinates'])}} for f in st['features'] if f.get('geometry') and f['properties'].get('functionclass') not in('Driveway',)]
json.dump({'type':'FeatureCollection','features':keep},open(f'{D}/encinitas-streets.geojson','w'),separators=(',',':'))
b=J('buildings.geojson'); bf=[]
for f in b['features']:
    g=f.get('geometry')
    if not g: continue
    ps=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
    for p in ps:
        ring=rnd(p[0]); ded=[ring[0]]
        for q in ring[1:]:
            if q!=ded[-1]: ded.append(q)
        if len(ded)>=4: bf.append({'type':'Feature','properties':{},'geometry':{'type':'Polygon','coordinates':[ded]}})
json.dump({'type':'FeatureCollection','features':bf},open(f'{D}/encinitas-buildings.geojson','w'),separators=(',',':'))
print(len(bf))
