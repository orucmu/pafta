// Safari'nin motoru WebKit'te duman testi (WebKitGTK + WebDriver). xvfb-run -a node test/webkit.mjs
import {spawn} from 'child_process'; import fs from 'fs'; import path from 'path'; import {serve} from './serve.mjs';
const PORT=8150,WD=8151,srv=await serve('docs',PORT);
const drv=spawn('WebKitWebDriver',['--port='+WD],{stdio:['ignore','pipe','pipe'],env:{...process.env,WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS:'1',WEBKIT_DISABLE_COMPOSITING_MODE:'1',GDK_BACKEND:'x11',http_proxy:'',https_proxy:'',HTTP_PROXY:'',HTTPS_PROXY:'',no_proxy:'*'}});
const sleep=t=>new Promise(r=>setTimeout(r,t)); await sleep(700);
const rq=async(m,u,b)=>{const r=await fetch(`http://127.0.0.1:${WD}${u}`,{method:m,body:b&&JSON.stringify(b),signal:AbortSignal.timeout(25000)}),j=await r.json();if(!r.ok)throw Error(`${u.split('/').slice(3).join('/')}: ${j.value?.error} ${j.value?.message}`);return j.value};
let bad=0,sid; const ck=(l,ok,i)=>{if(!ok)bad++;console.log(`  ${ok?'tamam ':'HATA  '} ${l}${ok?'':' → '+JSON.stringify(i)}`)};
try{
  const s=await rq('POST','/session',{capabilities:{alwaysMatch:{'webkitgtk:browserOptions':{binary:'/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser',args:['--automation']}}}}); sid=s.sessionId; const P='/session/'+sid;
  console.log(s.capabilities.browserName,s.capabilities.browserVersion);
  const js=(f,...a)=>rq('POST',P+'/execute/sync',{script:`return (${f}).apply(null,arguments)`,args:a}), aj=(f,...a)=>rq('POST',P+'/execute/async',{script:`const cb=arguments[arguments.length-1];Promise.resolve((${f}).apply(null,[].slice.call(arguments,0,-1))).then(cb,e=>cb('HATA '+e.stack))`,args:a});
  const shot=async n=>fs.writeFileSync(`test/out/app/wk-${n}.png`,Buffer.from(await rq('GET',P+'/screenshot'),'base64'));
  const btn=async t=>{const e=await js(t=>{const b=[...document.querySelectorAll('button')].find(b=>b.offsetParent&&((b.getAttribute('aria-label')||b.textContent).trim().startsWith(t)));return b||null},t);if(!e)throw Error('düğme yok: '+t);await rq('POST',`${P}/element/${Object.values(e)[0]}/click`,{});await sleep(250)};
  await rq('POST',P+'/window/rect',{width:430,height:800});
  const load=async()=>{await rq('POST',P+'/url',{url:`http://localhost:${PORT}/`});for(let i=0;i<40&&!await js(()=>document.body.classList.contains('ready'));i++)await sleep(100);await js(()=>{window.E=[];addEventListener('error',e=>E.push(e.message));addEventListener('unhandledrejection',e=>E.push(String(e.reason)))})};
  await load(); await shot('1'); await btn('Örnek çizimi göster'); await sleep(900); await shot('2');
  ck('örnek çizim',await js(()=>pafta.S.datasets[0].src.getFeatures().length)===20);
  await js(()=>pafta.select(pafta.S.datasets[0].src.getFeatures().find(f=>f.get('lay')==='TARLA')));await sleep(700);await shot('3');
  ck('öğe kartı',/m²/.test(await js(()=>document.querySelector('.hero').textContent)));await btn('Kapat');
  await btn('Çiz');for(const d of [[0,0],[-90,0],[0,90],[90,0]]){await js((x,y)=>{const v=pafta.view,c=v.getCenter(),r=v.getResolution();v.setCenter([c[0]+x*r,c[1]+y*r])},...d);await sleep(150);await btn('Nokta koy')}await shot('4');await btn('Bitir');await sleep(500);await shot('5');
  ck('alan çizildi',await js(()=>pafta.S.sel?.getGeometry().getType())==='Polygon');await btn('Kapat');
  const file=async f=>{const e=await js(()=>document.getElementById('file'));await rq('POST',`${P}/element/${Object.values(e)[0]}/value`,{text:path.resolve(f)});for(let i=0;i<120&&!await js(()=>!!document.querySelector('.sheet.import, .sheet .body p'));i++)await sleep(100);await sleep(200);const t=await js(()=>document.querySelector('.sheet .body').innerText.split('\n')[0]);await btn('Haritaya ekle');return t};
  for(const f of ['test/data/halihazir.dxf','test/data/parsel.kml','test/data/parsel_gml32.gml','test/data/parsel_4326.gml','test/cad/acs_AC1032.dwg','test/cad/example_2004.dwg']){const t0=Date.now();const t=await file(f);ck(`${path.basename(f)}: ${t} (${Date.now()-t0} ms)`,/öğe/.test(t),t)}
  await btn('Paylaş');await sleep(200);
  const out=await aj(async()=>{const o={};const real=URL.createObjectURL;let got;URL.createObjectURL=f=>{got=f;return 'about:blank#'};const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){};
    for(const k of ['KML','KMZ','GML','DXF','DWG','Koordinat','GeoJSON']){[...document.querySelectorAll('.fmts button')].find(b=>b.textContent.startsWith(k)).click();got=null;[...document.querySelectorAll('footer .btn')][0].click();for(let i=0;i<80&&!got;i++)await new Promise(r=>setTimeout(r,100));o[k]=got&&[got.name,got.size]}
    URL.createObjectURL=real;HTMLAnchorElement.prototype.click=click;return o});
  for(const k in out)ck(`${k} yazıldı ${out[k]}`,out[k]?.[1]>200,out[k]); if(typeof out==='string')ck('dışa aktarma',false,out);
  await btn('Kapat');await sleep(800);const n=await js(()=>pafta.S.datasets.reduce((a,d)=>a+d.src.getFeatures().length,0));const er=await js(()=>E);ck('sayfa hatası yok',!er.length,er);
  await load();ck('yeniden açınca kayıtlı',await js(()=>pafta.S.datasets.reduce((a,d)=>a+d.src.getFeatures().length,0))===n);await shot('6');
}catch(e){bad++;console.log('YARIDA KALDI',e.stack)}
if(sid)await rq('DELETE','/session/'+sid).catch(()=>{});drv.kill();srv.close();console.log(bad?`${bad} HATA`:'HEPSİ TAMAM');process.exit(bad?1:0);
