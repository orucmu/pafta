# Bağımsız araçlarla (ezdxf, GDAL) örnek dosya üretir. Alan: Eskişehir dolayı, ITRF96 TM30.
import ezdxf, geopandas as gpd, random, math
from shapely.geometry import Polygon, Point, LineString
from shapely.affinity import rotate
random.seed(4)
E0,N0=541200.0,4401350.0
def rot(x,y,a=math.radians(17)): return (round(E0+x*math.cos(a)-y*math.sin(a),3), round(N0+x*math.sin(a)+y*math.cos(a),3))
parc=[]; w=[0,42,79,128,166,210]; no=1
for r,(y0,y1) in enumerate([(0,58),(58,121)]):
    for i in range(5):
        j=lambda v:v
        ring=[(w[i],y0),(w[i+1],y0),(w[i+1],y1),(w[i],y1)]
        parc.append(dict(ada='1247',parsel=str(no),g=Polygon([rot(*p) for p in ring]))); no+=1
bld=[Polygon([rot(x+a,y+b) for a,b in [(8,10),(22,10),(22,18),(17,18),(17,26),(8,26)]]) for x,y in [(0,0),(79,0),(42,58),(166,58)]]
pts=[(f'P.{100+i}',rot(-6+i*36,-8 if i%2 else 129), round(868+random.random()*6,3)) for i in range(7)]
road=[rot(-30,-14),rot(60,-13),rot(150,-16),rot(245,-12)]
# --- DXF (R2010, Türkçe katmanlar, blok + öznitelik, bulge'lı çoklu çizgi)
d=ezdxf.new('R2010',setup=True); d.header['$INSUNITS']=6; m=d.modelspace()
for n,c in [('PARSEL',2),('BİNA',1),('YOL_ÇİZGİSİ',4),('POLİGON',3),('YAZI',7),('KAPALI',5)]: d.layers.add(n,color=c)
d.layers.get('KAPALI').off()
for p in parc:
    m.add_lwpolyline(list(p['g'].exterior.coords)[:-1],close=True,dxfattribs={'layer':'PARSEL'})
    c=p['g'].centroid; m.add_text(p['ada']+'/'+p['parsel'],height=4,rotation=17,dxfattribs={'layer':'YAZI'}).set_placement((c.x-9,c.y-2))
for b in bld: m.add_lwpolyline(list(b.exterior.coords)[:-1],close=True,dxfattribs={'layer':'BİNA'})
m.add_lwpolyline([(road[0][0],road[0][1],0),(road[1][0],road[1][1],.18),(road[2][0],road[2][1],0),(road[3][0],road[3][1],0)],format='xyb',dxfattribs={'layer':'YOL_ÇİZGİSİ'})
blk=d.blocks.new('POL_NOKTA'); blk.add_circle((0,0),.8); blk.add_line((-1.2,0),(1.2,0)); blk.add_line((0,-1.2),(0,1.2)); blk.add_attdef('NO',(1.5,.5),height=2)
for n,(x,y),z in pts: m.add_blockref('POL_NOKTA',(x,y,z),dxfattribs={'layer':'POLİGON'}).add_auto_attribs({'NO':n})
m.add_circle((E0+60,N0+150),12,dxfattribs={'layer':'YOL_ÇİZGİSİ'})
m.add_mtext('Ölçü Şefi\\PIğdır yönü',dxfattribs={'layer':'YAZI','char_height':3}).set_location(rot(100,135))
d.saveas('test/data/halihazir.dxf')
d12=ezdxf.new('R12'); d12.encoding='cp1254'; m=d12.modelspace(); d12.layers.new('PARSEL_ÇİZGİ',dxfattribs={'color':2})
for p in parc: m.add_polyline2d(list(p['g'].exterior.coords)[:-1],close=True,dxfattribs={'layer':'PARSEL_ÇİZGİ'})
d12.saveas('test/data/r12.dxf')
# --- GML / KML / GeoJSON (GDAL)
g=gpd.GeoDataFrame([dict(ADA=p['ada'],PARSEL=p['parsel'],MAHALLE='Işıklar',geometry=p['g']) for p in parc],crs=5254)
g.to_file('test/data/parsel_gml32.gml',driver='GML',engine='pyogrio',FORMAT='GML3.2')
g.to_file('test/data/parsel_gml2.gml',driver='GML',engine='pyogrio',FORMAT='GML2')
g.to_file('test/data/parsel_gml3.gml',driver='GML',engine='pyogrio',FORMAT='GML3',SRSNAME_FORMAT='OGC_URL')
g.to_crs(4326).to_file('test/data/parsel_4326.gml',driver='GML',engine='pyogrio',FORMAT='GML3.2')
k=g.to_crs(4326); k['Name']=k.ADA+'/'+k.PARSEL; k.to_file('test/data/parsel.kml',driver='KML',engine='pyogrio')
k.to_file('test/data/parsel.geojson',driver='GeoJSON',engine='pyogrio')
open('test/data/noktalar.ncn','w').write('\n'.join(f'{n} {x:.3f} {y:.3f} {z:.3f} POL' for n,(x,y),z in pts))
open('test/data/noktalar_tr.csv','w',encoding='cp1254').write('Nokta No;Sağa;Yukarı;Kot;Açıklama\n'+'\n'.join(f'{n};{x:.3f};{y:.3f};{z:.3f};çivi'.replace('.',',').replace('P,','P.') for n,(x,y),z in pts))
import json; json.dump(dict(area=[round(p['g'].area,4) for p in parc],first=list(parc[0]['g'].exterior.coords)[0]),open('test/data/beklenen.json','w'))
print('alan toplam',sum(p['g'].area for p in parc))
