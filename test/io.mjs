import {createRequire} from 'module'; import fs from 'fs'; import {execSync} from 'child_process';
const {chromium}=createRequire('/')('playwright');
execSync('npx esbuild test/lib.js --bundle --splitting --format=esm --outdir=test/tmp/lib --log-level=error');
const b=await chromium.launch(), p=await b.newPage(); p.on('console',m=>console.log('>',m.text())); p.on('pageerror',e=>console.log('HATA',e.message));
await p.route('http://t/**',r=>{const u=new URL(r.request().url()).pathname; if(u==='/')return r.fulfill({contentType:'text/html',body:'<script type=module src=/lib.js></script>'}); r.fulfill({contentType:'text/javascript',body:fs.readFileSync('test/tmp/lib'+u)})});
await p.goto('http://t/'); await p.waitForFunction('window.T');
const exp=JSON.parse(fs.readFileSync('test/data/beklenen.json'));
for(const f of fs.readdirSync('test/data').filter(f=>!/\.json$|\.xsd$|\.gfs$/.test(f))){
 const r=await p.evaluate(async([b64,n,exp])=>{const u=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));try{
   const r=await T.readFile(u.buffer,n), c=r.crs||'EPSG:5254'; const M=x=>typeof x[0]==='number'?T.crs.toMap(c,x):x.map(M);
   const areas=r.features.filter(f=>/Polygon/.test(f.type)).slice(0,10).map(f=>T.geo.measure(f.type,M(f.coords),'EPSG:5254').area);
   const fp=r.features.find(f=>/Polygon/.test(f.type)); const one=fp&&T.crs.fromMap('EPSG:5254',M(fp.coords.flat(9).slice(0,2)));
   const cnt={};r.features.forEach(f=>cnt[f.type]=(cnt[f.type]||0)+1);
   return {fmt:r.format,crs:r.crs,cnt,layers:(r.layers||[]).map(l=>l.name+':'+l.color+(l.visible?'':' gizli')).join(' '),names:r.features.slice(0,60).map(f=>f.name).filter(Boolean).slice(0,12).join(' | '),dA:areas.length===10?Math.max(...areas.map((a,i)=>Math.abs(a-exp.area[i]))):null,dXY:one?Math.hypot(one[0]-exp.first[0],one[1]-exp.first[1]):null,s:JSON.stringify(r.features[0]).slice(0,230),w:r.warnings}}catch(e){return e.stack}},[fs.readFileSync('test/data/'+f).toString('base64'),f,exp]);
 console.log(f,r);
}
// dışa aktarma: DXF'i oku, tüm biçimlerde yaz
const outs=await p.evaluate(async b64=>{const u=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const r=await T.readFile(u.buffer,'a.dxf');const M=x=>typeof x[0]==='number'?T.crs.toMap('EPSG:5254',x):x.map(M);
 const lc=Object.fromEntries(r.layers.map(l=>[l.name,l.color]));const fs=r.features.map((f,i)=>({...f,coords:M(f.coords),layerColor:lc[f.layer],props:f.props||{}}));let k=1;fs.forEach(f=>{if(f.layer==='PARSEL'){f.name='1247/'+k++;f.note='Şefin notu & <x>'}});
 const o={};for(const t of ['kml','kmz','gml','dxf','dwg','txt','geojson']){const d=await T.write(t,fs,{crs:'EPSG:5254',title:'Işıklar'});let s='';for(let i=0;i<d.length;i+=4096)s+=String.fromCharCode(...d.subarray(i,i+4096));o[t]=btoa(s)}return o},fs.readFileSync('test/data/halihazir.dxf').toString('base64'));
for(const k in outs)fs.writeFileSync('test/out/cikti.'+k,Buffer.from(outs[k],'base64'));
await b.close();
