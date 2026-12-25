// Uygulamanın gerçek kullanımını sınar. node test/app.mjs [senaryo…]
import {createRequire} from 'module'; import fs from 'fs'; import {serve} from './serve.mjs';
const {chromium,devices}=createRequire('/')('playwright');
const PORT=8140, srv=await serve('docs',PORT), b=await chromium.launch(); fs.mkdirSync('test/out/app',{recursive:true});
let bad=0; const near=(a,b,t=1e-3)=>Math.abs(a-b)<=t;
const T={},pages={};let cur;const  only=process.argv.slice(2);
const TILE=fs.readFileSync('test/karo/0.jpg');
async function open(o={}){const o0=cur;
  const cx=await b.newContext({...devices['iPhone 14'],locale:'tr-TR',acceptDownloads:true,geolocation:{latitude:39.7456,longitude:30.4815,accuracy:6},permissions:['geolocation','clipboard-read','clipboard-write'],serviceWorkers:o.sw?'allow':'block'});
  const p=await cx.newPage(); p.setDefaultTimeout(6000); p.errs=[];pages[o0]=p; p.tiles=[];
  p.on('console',m=>m.type()==='error'&&!/Failed to load resource/.test(m.text())&&p.errs.push(m.text())); p.on('pageerror',e=>p.errs.push(e.stack));
  await cx.route(/arcgisonline|openstreetmap/,r=>{const u=r.request().url();p.tiles.push(u);const z=+(u.match(/tile\/(\d+)/)||[])[1];return o.miss&&z>=o.miss?r.fulfill({status:404,headers:{'access-control-allow-origin':'*'}}):r.fulfill({contentType:'image/jpeg',headers:{'access-control-allow-origin':'*'},body:TILE})});
  await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector('body.ready');
  p.tap=(t,r='button')=>p.getByRole(r,{name:t}).first().click();
  p.demo=async()=>{await p.locator('#file').setInputFiles('test/data/ornek.dxf');await p.getByRole('radio',{name:/TM30/}).click();await p.tap('Haritaya ekle');await p.waitForTimeout(450)};
  p.n=()=>p.evaluate(()=>pafta.S.datasets.reduce((a,d)=>a+d.src.getFeatures().length,0));
  p.go=(y,x,z=20)=>p.evaluate(async([y,x,z])=>{const c=pafta.toMap('EPSG:5254',[y,x]);pafta.view.setCenter(c);if(z)pafta.view.setZoom(z);await new Promise(r=>setTimeout(r,120))},[y,x,z]);
  p.pts=()=>p.evaluate(()=>{const f=pafta.S.sel,g=f.getGeometry();let c=g.getCoordinates();if(/Polygon/.test(g.getType()))c=c[0].slice(0,-1);if(g.getType()==='Point')c=[c];return c.map(q=>pafta.fromMap('EPSG:5254',q))});
  p.card=()=>p.evaluate(()=>[...document.querySelectorAll('.hero b')].map(e=>e.textContent));
  return p;
}
const ck=(p,l,ok,info='')=>{if(!ok)bad++;p.log.push(`  ${ok?'tamam ':'HATA  '} ${l}${ok?'':'  → '+JSON.stringify(info)}`)};
const num=s=>+s.replace(/[^\d.,-]/g,'').replace(/\./g,'').replace(',','.');
const PAR=[[541200,4401350],[541240.1648,4401362.2796]];

T.ciz=async()=>{const p=await open();p.log=[];await p.tap('Kapat');await p.go(541220,4401380,19);
  await p.tap('Çiz');await p.tap('Koordinat yaz');
  const c=[[541200,4401350],[541240.165,4401362.28],[541223.207,4401417.745],[541183.042,4401405.466]];
  for(const [y,x] of c){await p.fill('#ca',String(y));await p.fill('#cb',String(x));await p.tap('Noktayı ekle')}
  await p.tap('Bitti');await p.tap('Bitir');await p.waitForSelector('.hero');
  const q=await p.pts();ck(p,'yazılan koordinatlar aynen saklanıyor',q.length===4&&q.every((a,i)=>near(a[0],c[i][0],1e-6)&&near(a[1],c[i][1],1e-6)),q);
  let A=0;c.forEach((a,i)=>{const b=c[(i+1)%4];A+=(a[0]-541000)*(b[1]-4401000)-(b[0]-541000)*(a[1]-4401000)});A=Math.abs(A/2);
  const h=await p.card();ck(p,`alan ${h[0]} = ${A.toFixed(2)}`,near(num(h[0]),A,.006),h);
  await p.waitForTimeout(450);ck(p,'biten alan panelin üstünde görünüyor',await p.evaluate(()=>{const t=document.querySelector('.sheet').offsetTop,s=document.getElementById('strip').offsetHeight,q=pafta.map.getPixelFromCoordinate(pafta.S.sel.getGeometry().getInteriorPoint().getCoordinates());return q[1]>s&&q[1]<t}));
  await p.screenshot({path:'test/out/app/ciz.png'});
  await p.tap('Kapat');await p.tap('Geri al');ck(p,'geri al alanı kaldırıyor',await p.n()===0);await p.tap('Yinele');ck(p,'yinele geri getiriyor',await p.n()===1);
  // nişangâh = harita merkezi
  await p.tap('Çiz');await p.tap('Nokta','radio');await p.go(541300.5,4401300.25,20);
  ck(p,'panel değişince nişangâh aynı koordinatta',await p.evaluate(async()=>{const a=pafta.view.getCenter().join();document.querySelector('#dock .panel').style.paddingTop='70px';await new Promise(r=>setTimeout(r,200));const b=pafta.view.getCenter().join();document.querySelector('#dock .panel').style.paddingTop='';await new Promise(r=>setTimeout(r,200));return a===b}));
  const d=await p.evaluate(()=>{const r=document.querySelector('#cross>svg').getBoundingClientRect(),a=pafta.map.getPixelFromCoordinate(pafta.view.getCenter());return [r.x+r.width/2-a[0],r.y+r.height/2-a[1]]});
  ck(p,'nişangâh harita merkezinde',Math.hypot(...d)<.6,d);
  await p.fill('#pname','RP.7');await p.tap('Nokta koy');
  await p.go(541310.5,4401310.25,20);await p.tap('Nokta koy');
  const N=await p.evaluate(()=>pafta.S.datasets.flatMap(d=>d.src.getFeatures()).filter(f=>f.getGeometry().getType()==='Point').map(f=>[f.get('name'),...pafta.fromMap('EPSG:5254',f.getGeometry().getCoordinates())]));
  ck(p,'nokta adı artıyor, yeri doğru',N.length===2&&N[0][0]==='RP.7'&&N[1][0]==='RP.8'&&near(N[0][1],541300.5,1e-4)&&near(N[1][2],4401310.25,1e-4),N);
  return p};

T.duzenle=async()=>{const p=await open();p.log=[];await p.demo();await p.go(541220,4401365,20);
  await p.evaluate(()=>{const f=pafta.S.datasets[0].src.getFeaturesAtCoordinate(pafta.toMap('EPSG:5254',[541220,4401365])).find(f=>f.get('lay')==='PARSEL');pafta.select(f)});await p.waitForSelector('.hero');await p.waitForTimeout(350);
  const ttl=await p.inputValue('#fname');ck(p,'başlık parselin içindeki numara',ttl==='1247/1',ttl);
  const A0=num((await p.card())[0]);const q0=await p.pts();await p.waitForTimeout(400);ck(p,'seçilen parsel panelin üstünde görünüyor',await p.evaluate(()=>{const t=document.querySelector('.sheet').offsetTop,s=document.getElementById('strip').offsetHeight,e=pafta.S.sel.getGeometry().getInteriorPoint().getCoordinates(),q=pafta.map.getPixelFromCoordinate(e);return q[1]>s&&q[1]<t}));await p.tap('Düzenle');await p.waitForTimeout(500);
  const px=c=>p.evaluate(c=>pafta.map.getPixelFromCoordinate(pafta.toMap('EPSG:5254',c)),c);
  let a=await px(q0[1]);await p.touchscreen.tap(...a);await p.waitForTimeout(900);
  ck(p,'dokunulan köşe tutuluyor',await p.locator('#place').innerText()==='Buraya bırak',await p.locator('#place').innerText());
  await p.go(q0[1][0]-4,q0[1][1]-4,20);await p.tap('Buraya bırak');
  let q=await p.pts();ck(p,'köşe taşındı, diğerleri yerinde',near(q[1][0],q0[1][0]-4,.01)&&near(q[1][1],q0[1][1]-4,.01)&&[0,2,3].every(i=>near(q[i][0],q0[i][0],1e-6)&&near(q[i][1],q0[i][1],1e-6)),[q0,q]);
  await p.go((q[0][0]+q[1][0])/2,(q[0][1]+q[1][1])/2,0);await p.tap('Köşe ekle');await p.waitForTimeout(400);await p.go((q[0][0]+q[1][0])/2+1,(q[0][1]+q[1][1])/2-6,0);await p.tap('Buraya bırak');
  q=await p.pts();ck(p,'kenara köşe eklendi',q.length===5,q);
  await p.go(...q[1],0);await p.tap('Köşeyi sil');q=await p.pts();ck(p,'köşe silindi',q.length===4,q);
  for(let i=0;i<5&&await p.locator('#dock').getByRole('button',{name:'Geri al'}).isEnabled();i++)await p.locator('#dock').getByRole('button',{name:'Geri al'}).click();
  q=await p.pts();ck(p,'geri alınca ilk hâline dönüyor',q.length===4&&q.every((a,i)=>near(a[0],q0[i][0],1e-6)&&near(a[1],q0[i][1],1e-6)),q);
  await p.go(...q0[0],0);await p.tap('Koordinat yaz');await p.fill('#ca','541198.500');await p.fill('#cb','4401348.250');await p.tap('Köşeyi buraya taşı');await p.waitForTimeout(400);
  q=await p.pts();ck(p,'köşe yazılan koordinata gidiyor',near(q[0][0],541198.5,1e-6)&&near(q[0][1],4401348.25,1e-6),q[0]);
  await p.tap('Bitti');const A1=num((await p.card())[0]);ck(p,'kart yeni alanı gösteriyor',A1!==A0,[A0,A1]);
  await p.tap('Sil');ck(p,'öğe silindi',await p.n()===24);await p.locator('#toast').getByRole('button').click();ck(p,'silme geri alındı',await p.n()===25);
  return p};

T.sil=async()=>{const p=await open();p.log=[];await p.demo();const n0=await p.n(),mode=()=>p.evaluate(()=>document.body.dataset.mode);
  const bt=t=>p.locator('#dock').getByRole('button',{name:t,exact:true}),kose=async a=>{for(const c of a){await p.go(...c,19);await bt('Nokta koy').click();await p.waitForTimeout(60)}};
  await p.tap('Çiz');ck(p,'boşken Vazgeç açık',await bt('Vazgeç').isEnabled()&&await bt('Bitir').count()===0);await bt('Vazgeç').click();ck(p,'Vazgeç çizimden çıkarıyor',await mode()==='');
  await p.tap('Çiz');await kose([[541500,4401300],[541540,4401300]]);await bt('Vazgeç').click();ck(p,'iki noktayla da çıkılıyor',await mode()===''&&await p.n()===n0);
  await p.locator('#toast').getByRole('button',{name:'Geri al'}).click();ck(p,'yanlışlıkla silinen taslak geri geliyor',await mode()==='draw'&&await bt('Vazgeç').count()===1);
  await kose([[541540,4401340]]);ck(p,'üç noktada Bitir ve Çizimi sil var',await bt('Bitir').isEnabled()&&await bt('Çizimi sil').isVisible());
  await p.screenshot({path:'test/out/app/sil-1.png'});await bt('Çizimi sil').click();ck(p,'Çizimi sil taslağı kaldırıyor',await mode()===''&&await p.n()===n0);
  // kendi alanım açılan dosyadaki parsellerin üstünde
  const e=await p.evaluate(()=>{const f=pafta.S.datasets[0].src.getFeatures().filter(f=>f.get('lay')==='PARSEL')[0],x=f.getGeometry().getExtent();return [[x[0]-9,x[1]-9],[x[2]+9,x[1]-9],[x[2]+9,x[3]+9],[x[0]-9,x[3]+9]].map(c=>pafta.fromMap('EPSG:5254',c)).concat([pafta.fromMap('EPSG:5254',f.getGeometry().getInteriorPoint().getCoordinates().slice(0,2))])});
  await p.evaluate(()=>{pafta.S.snap=false});await p.tap('Çiz');await kose(e.slice(0,4));await bt('Bitir').click();await p.waitForSelector('.hero');await p.tap('Kapat');await p.waitForTimeout(400);
  await p.go(...e[4],19);const dok=async()=>{const q=await p.evaluate(c=>pafta.map.getPixelFromCoordinate(pafta.toMap('EPSG:5254',c)),e[4]);await p.touchscreen.tap(...q);await p.waitForTimeout(750);return p.inputValue('#fname')};
  const a=await dok();ck(p,'dokununca önce kendi alanım seçiliyor',a==='Alan 1',a);await p.screenshot({path:'test/out/app/sil-2.png'});const b=await dok();ck(p,'yeniden dokununca alttaki parsel',b!=='Alan 1'&&!!b,b);let c=b;for(let i=0;i<4&&c!=='Alan 1';i++)c=await dok();ck(p,'sonra yine kendi alanım',c==='Alan 1',c);
  await p.locator('.acts .del').click();await p.waitForTimeout(300);ck(p,'Sil alanı siliyor, parseller duruyor',await p.n()===n0,await p.n());await p.waitForTimeout(700);await p.reload();await p.waitForSelector('body.ready');ck(p,'kapatıp açınca da silinmiş',await p.n()===n0,await p.n());
  return p};

T.olc=async()=>{const p=await open();p.log=[];await p.demo();await p.go(541200,4401350,20);
  await p.tap('Çiz');await p.tap('Çizgi','radio');await p.go(541200.3,4401350.2,0);await p.tap('Nokta koy');
  let s=await p.evaluate(()=>1);await p.tap('Semt ve mesafe');await p.fill('#pg','100');await p.fill('#pd','25,5');await p.tap('Noktayı ekle');await p.waitForTimeout(350);
  await p.tap('Semt ve mesafe');await p.tap('Sağa dik');ck(p,'sağa dik semt 200',await p.inputValue('#pg')==='200.0000',await p.inputValue('#pg'));await p.fill('#pd','10');await p.tap('Noktayı ekle');await p.waitForTimeout(350);
  await p.tap('Bitir');const q=await p.pts();
  ck(p,'ilk nokta parsel köşesine yapıştı',near(q[0][0],541200,2e-6)&&near(q[0][1],4401350,2e-6),q[0]);
  ck(p,'semt mesafe doğru',near(q[1][0],541225.5,1e-5)&&near(q[1][1],4401350,1e-5)&&near(q[2][0],541225.5,1e-5)&&near(q[2][1],4401340,1e-5),q);
  const h=await p.card();ck(p,'uzunluk 35,50 m',h[0]==='35,50 m',h);await p.tap('Kapat');
  await p.tap('Ölç');for(const c of [[541200,4401350],[541240.165,4401362.28],[541223.207,4401417.745],[541183.042,4401405.466]]){await p.go(...c,0);await p.tap('Nokta koy')}
  const st=await p.locator('#dock .stats').innerText();ck(p,'ölçüm alanı 2.436',/2\.43\d,\d\d m²/.test(st),st);await p.screenshot({path:'test/out/app/olc.png'});
  await p.locator('#dock').getByRole('button',{name:'Kapat'}).click();
  await p.tap('Çiz');await p.tap('Nokta','radio');await p.tap('GPS konumum');await p.waitForFunction(()=>pafta.S.datasets.some(d=>d.src.getFeatures().some(f=>f.get('lay')==='Noktalar')));
  const g=await p.evaluate(()=>{const f=pafta.S.datasets.flatMap(d=>d.src.getFeatures()).find(f=>f.get('lay')==='Noktalar');return pafta.fromMap('EPSG:4326',f.getGeometry().getCoordinates())});ck(p,'GPS noktası konumda',near(g[0],30.4815,1e-7)&&near(g[1],39.7456,1e-7),g);
  await p.tap('Bitir');await p.evaluate(()=>pafta.select(pafta.S.datasets.flatMap(d=>d.src.getFeatures()).find(f=>f.get('lay')==='Noktalar')));await p.tap('Bul');await p.waitForTimeout(300);
  const f=await p.locator('.find .big b').innerText();ck(p,'bulma uzaklığı 0,0 m',f==='0,0 m',f);await p.screenshot({path:'test/out/app/bul.png'});
  await p.locator('#dock').getByRole('button',{name:'Kapat'}).click();await p.evaluate(()=>pafta.select(pafta.S.datasets[0].src.getFeatures().find(f=>f.get('lay')==='YOL')));await p.tap('Bul');await p.waitForTimeout(600);
  ck(p,'bul ekranında konum ve hedef birlikte görünüyor',await p.evaluate(()=>{const v=document.getElementById('dock').offsetTop,s=document.getElementById('strip').offsetHeight,q=pafta.map.getPixelFromCoordinate(pafta.S.gps.c),h=document.querySelector('.find b').textContent;return q[0]>0&&q[0]<innerWidth&&q[1]>s&&q[1]<v&&/m$/.test(h)}));await p.screenshot({path:'test/out/app/bul2.png'});
  return p};

const FILES=[['halihazir.dxf',1],['r12.dxf',1],['parsel.kml',0],['parsel.geojson',0],['parsel_gml2.gml',0],['parsel_gml3.gml',0],['parsel_gml32.gml',0],['parsel_4326.gml',0]];
T.ac=async()=>{const p=await open();p.log=[];await p.tap('Kapat');await p.go(541220,4401380,12);
  const exp=JSON.parse(fs.readFileSync('test/data/beklenen.json')).area.reduce((a,b)=>a+b,0);
  for(const [f,ask] of FILES){await p.locator('#file').setInputFiles('test/data/'+f);await p.waitForSelector('.sheet.import');
    if(ask){const z=await p.getByRole('radio',{checked:true}).first().innerText();ck(p,`${f}: dilim önerisi TM30`,/TM30/.test(z),z)}
    const w=await p.locator('.where').innerText();await p.tap('Haritaya ekle');
    const a=await p.evaluate(()=>{const d=pafta.S.datasets.at(-1),R=c=>c.map(q=>pafta.fromMap('EPSG:5254',q)),ar=r=>{const c=R(r);let s=0;for(let i=0;i+1<c.length;i++)s+=(c[i][0]-c[0][0])*(c[i+1][1]-c[0][1])-(c[i+1][0]-c[0][0])*(c[i][1]-c[0][1]);return Math.abs(s/2)};const L=Object.keys(d.subs);return {L,A:d.src.getFeatures().filter(f=>/Polygon/.test(f.getGeometry().getType())&&(L.length<2||/parsel/i.test(f.get('lay')))).flatMap(f=>f.getGeometry().getType()==='Polygon'?[f.getGeometry().getCoordinates()]:f.getGeometry().getCoordinates()).reduce((s,q)=>s+ar(q[0]),0)}});
    ck(p,`${f}: ${w}, toplam alan ${a.A.toFixed(3)}`,near(a.A,exp,.02)&&/Eskişehir/.test(w),[a,exp,w])}
  await p.locator('#file').setInputFiles('test/data/noktalar.ncn');await p.waitForSelector('.sheet.import');await p.tap('Haritaya ekle');
  const n=await p.evaluate(()=>{const f=pafta.S.datasets.at(-1).src.getFeatures()[0];return [f.get('name'),...pafta.fromMap('EPSG:5254',f.getGeometry().getCoordinates())]});ck(p,'NCN noktası',n[0]==='P.100'&&near(n[1],541156.546,1e-6)&&near(n[2],4401471.609,1e-6)&&near(n[3],869.416,1e-6),n);
  await p.tap('Aç');await p.tap(/Koordinat listesi/);await p.fill('#plist','1 541200,000 4401350,000\n2 541240,165 4401362,280\n3 541223,207 4401417,745\n4 541183,042 4401405,466');await p.tap('Devam');await p.tap('Alan','radio');await p.waitForTimeout(200);await p.screenshot({path:'test/out/app/liste.png'});await p.tap('Haritaya ekle');
  const v=await p.evaluate(()=>{const f=pafta.S.datasets.at(-1).src.getFeatures();pafta.select(f[0]);return [f.length,f[0].getGeometry().getType()]});const h=await p.card();ck(p,'yapıştırılan liste alan oldu 2.436 m²',v[0]===1&&v[1]==='Polygon'&&/^2\.43[56],/.test(h[0]),[v,h]);
  return p};

T.dwg=async()=>{const p=await open();p.log=[];await p.tap('Kapat');const fs2=fs.readdirSync('test/cad').filter(f=>/\.dwg$/i.test(f)).slice(0,6);
  for(const f of fs2){await p.locator('#file').setInputFiles('test/cad/'+f);await p.waitForSelector('.sheet.import',{timeout:25000});const l=await p.locator('.sheet .lead').innerText();await p.waitForTimeout(150);if(f===fs2[0])await p.screenshot({path:'test/out/app/dwg.png'});await p.tap('Haritaya ekle');ck(p,`${f}: ${l}`,/DWG/.test(l)&&!/: 0 öğe/.test(l),l)}
  await p.locator('#file').setInputFiles({name:'proje.ncz',mimeType:'application/octet-stream',buffer:Buffer.from('NCZ\x00\x01\x02xxxxxxxx')});await p.getByText('Dosya açılamadı').waitFor();const t=await p.locator('.sheet .body').innerText();ck(p,'NCZ için yol gösteriyor',/DXF/.test(t),t);p.errs=p.errs.filter(e=>!/ncz|NCZ|Netcad/.test(e));
  return p};

T.kaydet=async()=>{const p=await open();p.log=[];await p.demo();
  await p.tap('Çiz');await p.go(541220,4401330,20);await p.tap('Koordinat yaz');for(const c of [[541200,4401300],[541250,4401300],[541250,4401320],[541200,4401320]]){await p.fill('#ca',''+c[0]);await p.fill('#cb',''+c[1]);await p.tap('Noktayı ekle')}await p.tap('Bitti');await p.tap('Bitir');await p.fill('#fname','Şantiye ğüİıçö');await p.locator('#fname').press('Enter');await p.locator('#fname').blur();await p.tap('Kapat');
  for(const k of ['KML','KMZ','GML','DXF','DWG','Koordinat listesi','GeoJSON']){
    await p.tap('Paylaş');await p.locator('#exwhat').selectOption({index:2});await p.getByRole('radio',{name:new RegExp('^'+k)}).first().click();
    const w=p.waitForEvent('download',{timeout:20000});await p.tap('İndir');const d=await w,f='test/out/app/'+d.suggestedFilename();await d.saveAs(f);await p.tap('Kapat');
    const n0=await p.evaluate(()=>pafta.S.datasets.length);await p.locator('#file').setInputFiles(f);await p.waitForSelector('.sheet.import',{timeout:20000});
    if(k==='Koordinat listesi')await p.tap('Alan','radio');await p.waitForTimeout(100);await p.tap('Haritaya ekle');
    const r=await p.evaluate(()=>{const d=pafta.S.datasets.at(-1),f=d.src.getFeatures().find(f=>/Polygon/.test(f.getGeometry().getType()));if(!f)return null;const c=f.getGeometry().getCoordinates().flat(f.getGeometry().getType()==='Polygon'?1:2).map(q=>pafta.fromMap('EPSG:5254',q));const nm=d.src.getFeatures().map(f=>f.get('name')).filter(Boolean);return {c,nm}});
    const E=[[541200,4401300],[541250,4401300],[541250,4401320],[541200,4401320]],ok=r&&E.every(e=>r.c.some(q=>near(q[0],e[0],.0015)&&near(q[1],e[1],.0015)));
    ck(p,`${k} → ${d.suggestedFilename()} → yeniden açıldı`,ok&&(k==='Koordinat listesi'||r.nm.includes('Şantiye ğüİıçö')),r);
    await p.evaluate(()=>{pafta.remove(pafta.S.datasets.at(-1))})}
  return p};

T.kalici=async()=>{const p=await open();p.log=[];await p.demo();await p.go(541210,4401300,20);await p.tap('Çiz');await p.tap('Nokta','radio');await p.tap('Nokta koy');await p.tap('Bitir');await p.waitForTimeout(900);
  await p.reload();await p.waitForSelector('body.ready');ck(p,'yeniden açınca veriler duruyor',await p.n()===26,await p.n());ck(p,'karşılama yeniden çıkmıyor',await p.locator('.sheet').count()===0);
  const c=await p.evaluate(()=>pafta.fromMap('EPSG:5254',pafta.view.getCenter()));ck(p,'aynı yerde açılıyor',near(c[0],541210,.5)&&near(c[1],4401300,.5),c);
  await p.tap('Katmanlar');await p.tap('Projeler');await p.fill('#pjname','Eski iş');await p.locator('#pjname').blur();await p.tap('Yeni proje');await p.waitForTimeout(500);ck(p,'yeni proje boş',await p.n()===0);
  await p.tap('Katmanlar');await p.tap('Projeler');await p.screenshot({path:'test/out/app/projeler.png'});await p.tap(/^Eski iş/);await p.waitForTimeout(600);ck(p,'eski proje geri geldi',await p.n()===26,await p.n());
  await p.tap('Katmanlar');await p.tap(/ornek.*öğe/);await p.tap('Kaldır');ck(p,'katman kaldırıldı',await p.n()===1);await p.locator('#toast').getByRole('button').click();ck(p,'katman geri alındı',await p.n()===26);await p.waitForTimeout(700);await p.reload();await p.waitForSelector('body.ready');ck(p,'geri alınan katman kalıcı',await p.n()===26,await p.n());
  return p};

T.sistem=async()=>{const p=await open();p.log=[];await p.demo();await p.evaluate(()=>pafta.select(pafta.S.datasets[0].src.getFeatures().find(f=>f.get('lay')==='PARSEL')));const a0=(await p.card())[0];await p.tap('Kapat');
  await p.tap('Koordinat ve koordinat sistemi');await p.locator('#crssel').selectOption('EPSG:5255');await p.waitForTimeout(200);ck(p,'dilim dışında uyarı rengi',await p.evaluate(()=>document.getElementById('crs').className)==='off'&&/TM33/.test(await p.locator('#crs').innerText()));
  await p.locator('#crssel').selectOption('EPSG:4326');await p.waitForTimeout(150);await p.fill('#ca','39.7456');await p.fill('#cb','30.4815');await p.tap('Git');await p.waitForTimeout(900);const t=await p.locator('#strip').innerText();ck(p,'enlem boylam ile gidiyor',/39\.7456000/.test(t)&&/30\.4815000/.test(t),t);
  await p.tap('Koordinat ve koordinat sistemi');await p.getByRole('switch').first().check();await p.waitForTimeout(200);ck(p,'otomatik dilim TM30',await p.locator('#crs').innerText()==='TM30');
  await p.fill('#ca','4401400');await p.fill('#cb','541250');await p.tap('Git');await p.waitForTimeout(900);const u=await p.evaluate(()=>pafta.fromMap('EPSG:5254',pafta.view.getCenter()));ck(p,'ters yazılan Y X düzeltiliyor',near(u[0],541250,.01)&&near(u[1],4401400,.01),u);
  await p.evaluate(()=>{pafta.view.setCenter(pafta.toMap('EPSG:4326',[43.3,38.5]))});await p.waitForTimeout(500);ck(p,'Van\'a gidince TM42',await p.locator('#crs').innerText()==='TM42',await p.locator('#crs').innerText());
  return p};

T.cevrimdisi=async()=>{const p=await open({sw:true});p.log=[];await p.demo();await p.waitForFunction(()=>navigator.serviceWorker.controller,null,{timeout:8000});await p.waitForTimeout(900);await p.context().setOffline(true);await p.reload();await p.waitForSelector('body.ready');ck(p,'uçak kipinde açılıyor, veriler duruyor',await p.n()===25,await p.n());
  await p.locator('#file').setInputFiles('test/cad/'+fs.readdirSync('test/cad').find(f=>/\.dwg$/i.test(f)));await p.waitForSelector('.sheet.import',{timeout:20000});ck(p,'internetsiz DWG okunuyor',true);p.errs=p.errs.filter(e=>!/ERR_INTERNET|Failed to fetch|fetch/.test(e));return p};

T.karo=async()=>{const p=await open({miss:18});p.log=[];await p.demo();await p.go(541250,4401400,20);await p.waitForTimeout(1500);const z=Math.max(...p.tiles.map(u=>+(u.match(/tile\/(\d+)/)||[0,0])[1]));ck(p,'19 üstü karo istenmiyor',z<=19,z);
  const px=await p.evaluate(()=>{const c=[...document.querySelectorAll('#map canvas')][0],q=c.getContext('2d').getImageData(c.width/2|0,c.height*.8|0,1,1).data;return [...q]});ck(p,'görüntü olmayan yerde alt düzey büyütülüyor',px[3]===255,px);await p.screenshot({path:'test/out/app/karo.png'});return p};

T.buyuk=async()=>{const p=await open();p.log=[];await p.tap('Kapat');const o=['0','SECTION','2','ENTITIES'];const N=60000;for(let i=0;i<N;i++){const x=540000+(i%300)*12,y=4400000+Math.floor(i/300)*12;if(i%5===0)o.push('0','TEXT','8','NO','10',x+3,'20',y+5,'40','2','1','P'+i);else o.push('0','LWPOLYLINE','8','PARSEL','90','4','70','1','10',x,'20',y,'10',x+11,'20',y,'10',x+11,'20',y+11,'10',x,'20',y+11)}o.push('0','ENDSEC','0','EOF');
  const t0=Date.now();await p.locator('#file').setInputFiles({name:'buyuk.dxf',mimeType:'application/dxf',buffer:Buffer.from(o.join('\n'))});await p.waitForSelector('.sheet.import',{timeout:40000});await p.waitForTimeout(100);const t1=Date.now()-t0;await p.tap('Haritaya ekle');ck(p,`60 bin öğe ${(t1/1000).toFixed(1)} sn`,t1<15000);
  const fps=await p.evaluate(async()=>{const v=pafta.view,c=v.getCenter();v.setZoom(18);await new Promise(r=>setTimeout(r,800));let n=0,mx=0,l=performance.now(),t=l;while(performance.now()-t<2000){v.setCenter([c[0]+n*2,c[1]]);await new Promise(r=>requestAnimationFrame(r));const k=performance.now();mx=Math.max(mx,k-l);l=k;n++}return [n/2,mx|0]});ck(p,`kaydırma ${fps[0]} kare/sn, en uzun kare ${fps[1]} ms`,fps[0]>15,fps);
  const s=Date.now();await p.waitForTimeout(3000);await p.reload();await p.waitForSelector('body.ready');ck(p,'büyük çizim kalıcı',await p.n()===N,await p.n());return p};

T.surum=async()=>{const src=fs.readFileSync('docs/sw.js','utf8'),dir='test/out/surum';fs.rmSync(dir,{recursive:true,force:true});fs.cpSync('docs',dir,{recursive:true});const s2=await serve(dir,PORT+5);
  const cx=await b.newContext({...devices['iPhone 14'],locale:'tr-TR'}),p=await cx.newPage();pages[cur]=p;p.setDefaultTimeout(6000);p.errs=[];p.log=[];p.on('pageerror',e=>p.errs.push(e.stack));await cx.route(/arcgisonline/,r=>r.abort());
  await p.goto(`http://localhost:${PORT+5}/`);await p.waitForFunction(()=>navigator.serviceWorker.controller);await p.getByRole('button',{name:'Örnek çizimi göster'}).click();await p.waitForTimeout(900);
  fs.writeFileSync(dir+'/sw.js',src.replace(/pafta-' \+ V/,"pafta-' + V + 'b'"));fs.writeFileSync(dir+'/index.html',fs.readFileSync(dir+'/index.html','utf8').replace('<title>Pafta','<title>Pafta 2'));
  await p.reload();await p.waitForSelector('body.ready');ck(p,'eski sürüm açık kalıyor',await p.title()==='Pafta',await p.title());await p.getByRole('button',{name:'Yenile'}).click();await p.waitForFunction(()=>document.title==='Pafta 2');await p.waitForSelector('body.ready');
  ck(p,'Yenile deyince yeni sürüm, veriler yerinde',await p.evaluate(()=>pafta.S.datasets[0]?.src.getFeatures().length)===20);s2.close();return p};

const L=Object.keys(T).filter(k=>!only.length||only.includes(k)), heavy=['buyuk'];
const go=async k=>{cur=k;const t=Date.now();let p;try{p=await T[k]()}catch(e){bad++;const q=pages[k];console.log(q?.log?.join('\n'),q?.errs);await q?.screenshot({path:`test/out/app/HATA-${k}.png`});console.log(`${k}: YARIDA KALDI\n${(e.stack||e).split('\n').filter(x=>!/node_modules/.test(x)).slice(0,9).join('\n')}`);return}
  if(p.errs.length){bad++;p.log.push('  HATA   konsol: '+p.errs.slice(0,3).join(' | '))}console.log(`${k} (${((Date.now()-t)/1000).toFixed(1)} sn)\n${p.log.join('\n')}`);await p.context().close()};
const q=L.filter(k=>!heavy.includes(k));await Promise.all([0,1,2,3].map(async()=>{while(q.length)await go(q.shift())}));for(const k of L.filter(k=>heavy.includes(k)))await go(k);
await b.close();srv.close();console.log(bad?`\n${bad} HATA`:'\nHEPSİ TAMAM');process.exit(bad?1:0);
