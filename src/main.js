import { S, on, emit, savePrefs, bump } from './state.js';
import { $, icon, toast, untoast, closeSheet, sheetOpen, onLayout } from './ui.js';
import { map, view, layout, setBase, refresh, goTo, hit, drawGps, fitFeatures } from './map.js';
import { loadProject, doUndo, doRedo, allFeatures, flush, removeDs } from './data.js';
import { dock, startDraw, startMeasure, stop, mode, tap, findMove } from './draw.js';
import { openFiles, importSheet, openSheet, layersSheet, exportSheet, crsSheet, baseSheet, selectFeature, featureSheet, welcome } from './sheets.js';
import { llToMerc, toMap, fromMap } from './crs.js';
import { readFile } from './io/read.js';
import { demoFile, DEMO_CRS } from './demo.js';

onLayout(() => layout());
for (const [id, ic] of [['undo', 'undo'], ['redo', 'redo'], ['base', 'base'], ['gps', 'gps']]) $(id).append(icon(ic, 24));

// --- Araç çubuğu
on('tool', k => ({ open: openSheet, draw: () => startDraw(), measure: startMeasure, layers: layersSheet, share: () => allFeatures().length ? exportSheet() : toast('Paylaşılacak veri yok. Önce dosya açın ya da çizin.') })[k]());
$('strip').addEventListener('click', crsSheet);
$('base').addEventListener('click', baseSheet);
$('undo').addEventListener('click', () => { closeSheet(); doUndo(); });
$('redo').addEventListener('click', () => { closeSheet(); doRedo(); });
$('file').addEventListener('change', async e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) { S.seen = true; savePrefs(); closeSheet(); await openFiles(f); } });
on('undo', doUndo);
on('bump', () => { S.nextPoint = bump(S.nextPoint); savePrefs(); });
on('open-sel', () => { if (S.sel) featureSheet(S.sel); });
on('toast', o => toast(o.text, null, null, 9000));
on('crs', refresh);
on('tiles', ok => { if (!ok) toast('İnternet yok. Uydu görüntüsü yüklenemiyor, çizimleriniz çalışmaya devam eder.'); });
on('demo', async () => { S.seen = true; savePrefs(); closeSheet(); const f = demoFile(), r = await readFile(await f.arrayBuffer(), f.name); await importSheet({ ...r, crs: DEMO_CRS, sure: true }, f.name, true); });

// --- Haritaya dokunma: seç ya da çizim kipine ilet
map.on('singleclick', e => {
  if (tap(e.coordinate)) return;
  const f = hit(e.coordinate);
  if (f) selectFeature(f); else { selectFeature(null); }
});

// --- GPS
let watch = null, waiting = [], follow = false, asked = 0;
function gpsStart() {
  if (!navigator.geolocation) return toast('Bu tarayıcı konum vermiyor.');
  if (watch !== null) return;
  asked = Date.now(); $('gps').classList.add('wait');
  watch = navigator.geolocation.watchPosition(p => {
    const first = !S.gps;
    S.gps = { c: llToMerc([p.coords.longitude, p.coords.latitude]), acc: p.coords.accuracy, t: Date.now() };
    $('gps').classList.remove('wait'); $('gps').classList.add('on');
    if (first) untoast(true);
    drawGps();
    const w = waiting; waiting = []; w.forEach(f => f(S.gps));
    if (follow) { if (first) goTo(S.gps.c, Math.max(view.getZoom(), 17), 600); else if (!mode()) goTo(S.gps.c); }
    if (mode()?.t === 'find') { findMove(true); }
  }, e => {
    $('gps').classList.remove('wait');
    if (e.code === 1) { gpsStop(); waiting = []; toast('Konum izni kapalı. Ayarlar, Gizlilik, Konum Servisleri bölümünden Safari\'ye izin verin ve Tam Konum\'u açın.', null, null, 9000); }
    else if (Date.now() - asked > 15000) { asked = Date.now(); toast('GPS sinyali zayıf. Açık alana çıkın.'); }
  }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}
function gpsStop() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; follow = false; S.gps = null; $('gps').className = 'fab'; drawGps(); }
on('gps', cb => { if (S.gps && Date.now() - S.gps.t < 8000) return cb(S.gps); waiting.push(cb); if (watch === null) { toast('Konum alınıyor'); gpsStart(); } });
const gpsToggle = () => {
  if (watch === null) { follow = true; gpsStart(); }
  else if (!follow) { follow = true; if (S.gps) goTo(S.gps.c, Math.max(view.getZoom(), 17)); }
  else if (S.gps && !sheetOpen()) gpsStop();
  $('gps').classList.toggle('follow', follow);
};
$('gps').addEventListener('click', gpsToggle); on('gps-toggle', gpsToggle);
map.on('pointerdrag', () => { if (follow) { follow = false; $('gps').classList.remove('follow'); } if (mode()) mode().follow = false; });

// --- Klavye, sürükle bırak, ekran
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (sheetOpen()) closeSheet(); else if (mode()) stop(); }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
});
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length) { closeSheet(); openFiles([...e.dataTransfer.files]); } });
addEventListener('resize', () => layout(true));
const vv = window.visualViewport;
// iPhone klavyesi sayfayı küçültmez, üstüne biner; panel klavyenin üst kenarına oturur
const kbd = () => { const kb = innerHeight - vv.height - vv.offsetTop; document.documentElement.style.setProperty('--kb', (innerHeight - vv.height > 90 ? Math.max(0, kb) : 0) + 'px'); };
vv?.addEventListener('resize', kbd); vv?.addEventListener('scroll', kbd);
addEventListener('focusout', () => setTimeout(() => { if (!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) scrollTo(0, 0); }, 60));
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
document.addEventListener('gesturestart', e => e.preventDefault());

// --- Açılış
(async () => {
  setBase(S.base);
  await loadProject();
  dock();
  document.fonts?.ready.then(refresh);
  if (!S.view) { const f = allFeatures(); if (f.length) fitFeatures(f); }
  if (!S.seen) welcome();
  navigator.storage?.persist?.().catch(() => {});
  document.body.classList.add('ready');
})();
if ('serviceWorker' in navigator && window.isSecureContext) {
  const sw = navigator.serviceWorker, had = !!sw.controller; let ask = false;
  const offer = w => { if (w && had && !ask) { ask = true; toast('Yeni sürüm hazır', 'Yenile', async () => { await flush(); sw.addEventListener('controllerchange', () => location.reload(), { once: true }); w.postMessage('gec'); }, 20000); } };
  sw.register('sw.js').then(r => { offer(r.waiting); r.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); }); }).catch(() => {});
}
window.pafta = { S, map, view, toMap, fromMap, select: selectFeature, remove: removeDs };   // hata ayıklama ve testler için
