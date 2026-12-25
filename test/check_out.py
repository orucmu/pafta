import pyogrio, geopandas as gpd, ezdxf, json, warnings; warnings.filterwarnings('ignore')
exp=json.load(open('test/data/beklenen.json'))
def parc(g):
    c=next((k for k in('ad','Name','name') if k in g),None)
    if not c: return g[:0]
    g=g[g[c].astype(str).str.match(r'^1247/\d+$')&g.geometry.type.isin(['Polygon'])]; return g
for f in ['cikti.kml','cikti.kmz','cikti.gml','cikti.geojson']:
    ls=pyogrio.list_layers('test/out/'+f); tot=0; out=[]
    for l in ls[:,0]:
        g=gpd.read_file('test/out/'+f,layer=l,engine='pyogrio'); tot+=len(g)
        p=parc(g)
        if len(p)==10: 
            q=p.to_crs(5254); x=q.geometry.iloc[0].exterior.coords[0]
            out.append((l,str(g.crs)[:12],'alan farkı %.5f'%max(abs(a-b) for a,b in zip(q.area,exp['area'])),'köşe farkı %.5f m'%((x[0]-exp['first'][0])**2+(x[1]-exp['first'][1])**2)**.5))
    print(f,len(ls),'katman',tot,'öğe',out)
d=ezdxf.readfile('test/out/cikti.dxf'); a=d.audit(); m=d.modelspace()
from collections import Counter
print('dxf',d.dxfversion,d.encoding,'hata',len(a.errors),Counter(e.dxftype() for e in m),[l.dxf.name for l in d.layers],[t.dxf.text for t in m.query('TEXT')][-4:])
pl=[p for p in m.query('POLYLINE[layer=="PARSEL"]')][0]; print([tuple(round(c,4) for c in v.dxf.location) for v in pl.vertices],pl.is_closed)
print(open('test/out/cikti.txt').read()[:420])
