// Çizim, ölçüm, köşe düzenleme ve arazide nokta bulma kipleri.
// Bütün noktalar parmakla değil, ekranın ortasındaki nişangâhla konur; parmak hedefi kapatmaz.
import { S, on, emit, uid, savePrefs, fmtLen, fmtArea, fmtGrad, bump } from './state.js';
import { $, h, icon, btn, field, sheet, closeSheet, toast, untoast, seg } from './ui.js';
import { map, view, center, goTo, snapAt, drawSketch, drawSelection, drawGps, eachPath, layout, scale, showExt } from './map.js';
import { drawDs, sub, commit, change, doUndo, undo, redo, norm } from './data.js';
import { fromMap, toMap, mercToLL, planeFor, CRS, crsLabel, inTurkey } from './crs.js';
import { dist, semt, polar, pathLen, ringArea, nearestOnSeg, selfIntersects, same } from './geo.js';
import { num } from './io/text.js';

let m = null;                       // etkin kip
let target = { c: [0, 0], kind: null };
export const mode = () => m;
const live = {};                    // panelde sürekli değişen alanlar
const plane = c => planeFor(S.crs, mercToLL(c)[0]);
const toPlane = (pl, p) => p.map(c => fromMap(pl, c));

// ---------- Üst şerit: nişangâhın koordinatı
export function readout(c, code = S.crs) {
  const q = fromMap(code, c);
  if (CRS[code].kind === 'geo') return [['Enlem', q[1].toFixed(7)], ['Boylam', q[0].toFixed(7)]];
  return [['Y', q[0].toFixed(2)], ['X', q[1].toFixed(2)]];
}
function update() {
  const c = center(); if (!c) return;
  const extra = m?.pts?.length ? m.pts : [];
  target = !m || m.t === 'find' ? { c, kind: null } : m.t === 'edit' && !m.held ? own(c) : snapAt(c, { extra, skip: m.f });
  const r = readout(target.c);
  $('c1k').textContent = r[0][0]; $('c1').textContent = r[0][1]; $('c2k').textContent = r[1][0]; $('c2').textContent = r[1][1];
  const z = CRS[S.crs], lon = mercToLL(c)[0], off = z.kind === 'tm' && Math.abs(lon - z.dom) > z.half + .15 && view.getZoom() > 7;
  $('crs').textContent = z.short; $('crs').classList.toggle('off', off);
  const x = $('cross');
  x.dataset.snap = target.kind || ''; x.dataset.on = m && m.t !== 'find' ? '1' : '';
  const res = view.getResolution();
  $('snap').style.transform = target.kind ? `translate(${(target.c[0] - c[0]) / res}px,${(c[1] - target.c[1]) / res}px)` : '';
  $('snapt').textContent = !m || !target.kind ? '' : target.kind === 'kose' ? 'Köşe' : 'Kenar';
  const s = scale(); $('scale').style.width = s.px + 'px'; $('scalet').textContent = s.label;
  if (m?.t === 'draw' || m?.t === 'measure') sketch();
  if (m?.t === 'edit') editMove();
  if (m?.t === 'find') findMove();
}
on('move', update);
on('crs', () => { update(); if (m) dock(); });
on('moveend', () => { if (S.sel && m?.t !== 'edit') drawSelection(S.sel); if (m?.t === 'find') findMove(); drawGps(); });
on('select', () => { if (m?.t !== 'edit') drawSelection(S.sel); });
on('edit', () => { if (m?.t === 'edit') { if (!S.sel) stop(); else { m.f = S.sel; m.held = null; S.hide = null; dock(); } } else { drawSelection(S.sel); if (!m) dock(); } });

// ---------- Alt panel
const TOOL = [['open', 'Aç'], ['draw', 'Çiz'], ['measure', 'Ölç'], ['layers', 'Katmanlar'], ['share', 'Paylaş']];
export function dock() {
  const d = $('dock');
  document.body.dataset.mode = m ? m.t : '';
  if (!m) d.replaceChildren(h('nav', { class: 'tools', 'aria-label': 'Araçlar' }, TOOL.map(([k, t]) => h('button', { type: 'button', id: 'tool-' + k, onclick: () => emit('tool', k) }, icon(k, 26), t))));
  else { d.replaceChildren(panel()); update(); }
  $('undo').hidden = !!m || !(undo.length || redo.length);
  $('undo').disabled = !undo.length; $('redo').hidden = !!m || !redo.length;
  layout(true);
}
const stat = (k, label) => h('div', null, h('span', null, label), live[k] = h('b', null, ''));
const chip = (label, f, o = {}) => h('button', { type: 'button', class: 'chip', onclick: f, disabled: o.disabled, 'aria-pressed': o.pressed === undefined ? null : String(o.pressed) }, o.icon && icon(o.icon, 18), label);
const bar = (left, main, right) => h('div', { class: 'act' }, left, main, right);
const side = (ic, label, f, dis) => h('button', { type: 'button', class: 'side', onclick: f, disabled: dis }, icon(ic, 24), label);

function panel() {
  for (const k in live) delete live[k];
  const snapChip = chip(S.snap ? 'Yakalama açık' : 'Yakalama kapalı', () => { S.snap = !S.snap; savePrefs(); dock(); }, { pressed: S.snap });
  if (m.t === 'draw') {
    const P = m.kind === 'Point', n = m.pts.length, full = P || n >= (m.kind === 'Polygon' ? 3 : 2);
    const tabs = seg([['Point', 'Nokta'], ['LineString', 'Çizgi'], ['Polygon', 'Alan']], m.kind, k => { if (m.pts.length && k === 'Point') m.pts = []; m.kind = k; dock(); }, 'Çizim türü');
    return h('div', { class: 'panel' }, tabs,
      P ? h('div', { class: 'stats one' }, h('label', { class: 'inline' }, h('span', null, 'Nokta adı'), h('input', { id: 'pname', value: S.nextPoint, autocomplete: 'off', autocapitalize: 'characters', oninput: e => { S.nextPoint = e.target.value; savePrefs(); } })))
        : h('div', { class: 'stats' }, stat('len', 'Kenar'), stat('brg', 'Semt'), stat('sum', m.kind === 'Polygon' ? 'Alan' : 'Toplam')),
      h('div', { class: 'chips' }, !P && full && chip('Çizimi sil', discard, { icon: 'trash' }), chip('Koordinat yaz', () => coordSheet(), { icon: 'list' }), !P && chip('Semt ve mesafe', () => polarSheet(), { disabled: !n }), chip('GPS konumum', gpsPoint, { icon: 'gps' }), snapChip),
      bar(side('undo', 'Geri al', back, !n && !(P && m.made)), h('button', { type: 'button', class: 'place', id: 'place', onclick: () => { update(); place(target.c); } }, live.place = h('span', null, 'Nokta koy')), full ? side('check', 'Bitir', finish) : side('close', 'Vazgeç', discard)));
  }
  if (m.t === 'measure') return h('div', { class: 'panel' }, h('div', { class: 'stats quad' }, stat('len', 'Kenar'), stat('brg', 'Semt'), stat('sum', 'Toplam'), stat('area', 'Alan')),
    h('div', { class: 'chips' }, chip('Temizle', () => { m.pts = []; dock(); }, { disabled: !m.pts.length }), chip('Alan olarak kaydet', () => { const p = m.pts; m = { t: 'draw', kind: 'Polygon', pts: p }; finish(); }, { disabled: m.pts.length < 3 }), snapChip),
    bar(side('undo', 'Geri al', back, !m.pts.length), h('button', { type: 'button', class: 'place', id: 'place', onclick: () => { update(); place(target.c); } }, live.place = h('span', null, 'Nokta koy')), side('close', 'Kapat', stop)));
  if (m.t === 'edit') return h('div', { class: 'panel' }, h('p', { class: 'say' }, live.say = h('span', null, '')),
    h('div', { class: 'chips' }, live.del = chip('Köşeyi sil', delVertex, { icon: 'trash' }), live.coord = chip('Koordinat yaz', editCoord, { icon: 'list' }), snapChip),
    bar(side('undo', 'Geri al', () => { if (m.held) { m.held = null; S.hide = null; emit('edit'); } else if (undo.length > m.base) doUndo(); dock(); }, !m.held && undo.length <= m.base), live.main = h('button', { type: 'button', class: 'place', id: 'place', onclick: editMain }, live.place = h('span', null, '')), side('check', 'Bitti', () => { update(); if (m.held) drop(); stop(); emit('open-sel'); })));
  if (m.t === 'find') return h('div', { class: 'panel find' }, h('div', { class: 'big' }, h('span', null, m.name), live.dist = h('b', null, 'GPS bekleniyor'), live.dir = h('em', null, '')),
    h('div', { class: 'stats' }, stat('dy', 'Y farkı'), stat('dx', 'X farkı'), stat('brg', 'Semt'), stat('acc', 'Hassasiyet')),
    bar(side('zoom', 'Sığdır', () => { m.follow = true; frame(); }), h('span'), side('close', 'Kapat', stop)));
}

// ---------- Başlat / bitir
export function startDraw(kind = 'Polygon') { closeSheet(); untoast(true); S.sel = null; emit('select'); m = { t: 'draw', kind, pts: [] }; near(); dock(); }
export function startMeasure() { closeSheet(); untoast(true); S.sel = null; emit('select'); m = { t: 'measure', pts: [] }; near(); dock(); }
const near = () => { if (view.getZoom() < 14) toast('Hassas çizim için haritayı biraz yakınlaştırın.'); };
export function stop() { m = null; S.hide = null; drawSketch(null); drawSelection(S.sel); closeSheet(); dock(); }

function place(c) {
  const p = c.slice();
  if (m.kind === 'Point' && m.t === 'draw') {
    const ds = drawDs(); sub(ds, 'Noktalar');
    const id = uid(), name = S.nextPoint.trim();
    commit([{ ds, id, a: null, b: { id, t: 'Point', c: p, name, lay: 'Noktalar' } }]);
    m.made = (m.made || 0) + 1; S.nextPoint = bump(name); savePrefs();
    toast(`${name || 'Nokta'} eklendi`); dock(); return;
  }
  if (m.kind === 'Polygon' && m.pts.length > 2 && same(p, m.pts[0], 1e-6)) return finish();
  if (m.pts.length && same(p, m.pts[m.pts.length - 1], 1e-3)) return toast('Haritayı kaydırıp bir sonraki köşeye gelin.');
  m.pts.push(p); navigator.vibrate?.(8); dock();
}
function back() { if (m.kind === 'Point' && m.t === 'draw') { if (m.made) { doUndo(); m.made--; } } else m.pts.pop(); dock(); }
/** Bitmemiş çizimi bırakır; yanlışlıkla basılırsa kaldığı yerden sürer */
function discard() { const k = m; stop(); if (k.pts.length) toast('Çizim silindi', 'Geri al', () => { closeSheet(); S.sel = null; emit('select'); m = k; dock(); }); }
function finish() {
  if (m.kind === 'Point') return stop();
  const P = m.kind === 'Polygon', lay = P ? 'Alanlar' : 'Çizgiler', ds = drawDs(); sub(ds, lay);
  if (P && selfIntersects(m.pts)) toast('Alanın kenarları birbirini kesiyor. Köşe sırasını kontrol edin.', null, null, 7000);
  const id = uid(), n = ds.src.getFeatures().filter(f => f.get('lay') === lay).length + 1;
  commit([{ ds, id, a: null, b: { id, t: m.kind, c: P ? [m.pts] : m.pts, name: `${P ? 'Alan' : 'Çizgi'} ${n}`, lay } }]);
  S.sel = ds.src.getFeatureById(id);
  stop(); emit('open-sel');
}

// ---------- Taslak ve canlı değerler
function sketch() {
  const p = m.pts, c = target.c, last = p[p.length - 1], P = m.kind === 'Polygon' || m.t === 'measure';
  const full = last && !same(last, c, 1e-3) ? [...p, c] : p;
  if (live.place) live.place.textContent = m.kind === 'Polygon' && p.length > 2 && same(c, p[0], 1e-6) ? 'Alanı kapat' : 'Nokta koy';
  drawSketch(m.kind === 'Point' ? null : { fill: P ? full : null, solid: [p], dash: last ? [[last, c], P && p.length > 1 ? [c, p[0]] : []] : [], pts: p, edges: p.slice(1).map((q, i) => [p[i], q]) });
  if (!live.len) return;
  const pl = plane(c), q = toPlane(pl, full), a = q[q.length - 2], b = q[q.length - 1], has = full.length > 1;   // nişangâh son noktanın üstündeyse son kenar
  live.len.textContent = has ? fmtLen(dist(a, b)) : p.length ? '0,00 m' : m.t === 'measure' ? '' : 'İlk noktayı koyun';
  live.brg.textContent = has ? fmtGrad(semt(a, b)) : '';
  const area = full.length > 2 ? fmtArea(Math.abs(ringArea(q))) : '';
  if (m.t === 'measure') { live.sum.textContent = p.length ? fmtLen(pathLen(q)) : ''; live.area.textContent = area; }
  else live.sum.textContent = m.kind === 'Polygon' ? area : p.length ? fmtLen(pathLen(q)) : '';
}

// ---------- Koordinat girişi
/** Y/X (ya da enlem/boylam) giriş kutuları. İlk kutuya "Y X" birlikte yapıştırılabilir. */
export function coordInputs(init, withZ) {
  const geo = CRS[S.crs].kind === 'geo', r = init ? fromMap(S.crs, init) : null, v = r ? (geo ? [r[1].toFixed(8), r[0].toFixed(8)] : [r[0].toFixed(3), r[1].toFixed(3)]) : ['', ''];
  const o = { inputmode: 'decimal', autocomplete: 'off' };
  const a = h('input', { id: 'ca', ...o, value: v[0], placeholder: geo ? '39.7452132' : '541200.00' }), b = h('input', { id: 'cb', ...o, value: v[1], placeholder: geo ? '30.4806875' : '4401350.00' }), z = withZ && h('input', { id: 'cz', ...o, value: init?.[2] ? init[2].toFixed(3) : '', placeholder: 'isteğe bağlı' });
  a.addEventListener('paste', e => {
    const t = (e.clipboardData.getData('text') || '').trim().split(/[\s;]+|,\s+/).filter(x => !isNaN(num(x)));
    if (t.length >= 2) { e.preventDefault(); a.value = t[0]; b.value = t[1]; if (z && t[2]) z.value = t[2]; }
  });
  const el = h('div', { class: 'pair' }, field(geo ? 'Enlem' : 'Y (sağa)', a), field(geo ? 'Boylam' : 'X (yukarı)', b), z && field('Kot (Z)', z));
  const get = () => {
    let p = num(a.value), q = num(b.value); const k = z ? num(z.value) : NaN;
    if (isNaN(p) || isNaN(q)) { toast('İki koordinatı da yazın.'); return null; }
    let e = geo ? q : p, n = geo ? p : q;
    if (!geo && e > 3.8e6 && e < 4.8e6 && n < 1e6) { [e, n] = [n, e]; toast('X ve Y ters yazılmıştı, düzeltildi.'); }
    if (geo ? Math.abs(n) > 85 || Math.abs(e) > 180 : e < 0 || e > 2e7 || n < 0 || n > 1e7) { toast(`Bu değerler ${crsLabel(S.crs)} sistemine uymuyor.`); return null; }
    const c = toMap(S.crs, k ? [e, n, k] : [e, n]);
    if (!inTurkey(mercToLL(c))) toast('Bu koordinat Türkiye dışına düşüyor. Koordinat sistemini kontrol edin.', null, null, 7000);
    return c;
  };
  return { el, get, clear: () => { a.value = b.value = ''; if (z) z.value = ''; a.focus(); } };
}
function coordSheet() {
  const f = coordInputs(null, true), n = h('p', { class: 'hint' }, `Sistem: ${crsLabel(S.crs)}. Her iki değeri ilk kutuya birlikte yapıştırabilirsiniz.`);
  const add = () => { const c = f.get(); if (!c) return; const k = m.pts.length; place(c); goTo(c, Math.max(view.getZoom(), 17)); if (!m) return; n.textContent = m.kind === 'Point' ? `Sıradaki nokta: ${S.nextPoint}` : `${m.pts.length} köşe girildi.`; if (m.kind === 'Point' || m.pts.length > k) f.clear(); };
  sheet({ title: 'Koordinat yaz', body: h('form', { onsubmit: e => { e.preventDefault(); add(); } }, f.el, n, h('button', { type: 'submit', hidden: true })), foot: [btn('Bitti', () => closeSheet()), btn('Noktayı ekle', add, { kind: 'red' })] });
}
function polarSheet() {
  const last = m.pts[m.pts.length - 1], pl = plane(last), a = fromMap(pl, last), pv = m.pts.length > 1 ? semt(fromMap(pl, m.pts[m.pts.length - 2]), a) : null;
  const s = h('input', { id: 'pg', inputmode: 'decimal', autocomplete: 'off', placeholder: '0 – 400' }), d = h('input', { id: 'pd', inputmode: 'decimal', autocomplete: 'off', placeholder: '25,00' });
  const set = k => () => { s.value = ((pv + k + 400) % 400).toFixed(4); d.focus(); };
  const add = () => { const g = num(s.value), l = num(d.value); if (isNaN(g) || isNaN(l) || l <= 0) return toast('Semt ve mesafeyi yazın.'); const c = toMap(pl, polar(a, g, l)); closeSheet(); place(c); goTo(c); };
  sheet({ title: 'Semt ve mesafe', body: h('form', { onsubmit: e => { e.preventDefault(); add(); } }, h('p', { class: 'hint' }, 'Son noktadan başlar. Semt grad cinsindendir, kuzeyden saat yönünde artar.'), h('div', { class: 'pair' }, field('Semt (grad)', s), field('Mesafe (m)', d)), pv !== null && h('div', { class: 'chips' }, chip('Düz devam', set(0)), chip('Sağa dik', set(100)), chip('Sola dik', set(-100))), h('button', { type: 'submit', hidden: true })), foot: btn('Noktayı ekle', add, { kind: 'red' }) });
  s.focus();
}
function gpsPoint() {
  emit('gps', c => { if (!m || !c) return; toast(`GPS hassasiyeti ±${Math.round(c.acc)} m. ${c.acc > 8 ? 'Kaba bir konumdur.' : ''}`); goTo(c.c, Math.max(view.getZoom(), 18)); place(c.c); });
}

// ---------- Köşe düzenleme
export function startEdit(f) { closeSheet(); untoast(true); S.sel = f; m = { t: 'edit', f, held: null, base: undo.length }; if (f.getGeometry().getType() === 'Point') { goTo(f.getGeometry().getCoordinates()); setTimeout(() => m && grab({ path: [], i: 0 }), 290); dock(); } else { dock(); showExt(f.getGeometry().getExtent(), false, true); } }
function own(c) {
  const res = view.getResolution(); let vd = 20 * res, ed = 13 * res, v = null, e = null;
  eachPath(m.f.getGeometry(), (p, cl, path) => p.forEach((q, i) => {
    const d = dist(q, c); if (d < vd) { vd = d; v = { c: q, kind: 'kose', path, i }; }
    if (i + 1 < p.length || (cl && p.length > 2)) { const o = nearestOnSeg(c, q, p[(i + 1) % p.length]), k = dist(o, c); if (k < ed) { ed = k; e = { c: o, kind: 'kenar', path, i }; } }
  }));
  return v || e || { c, kind: null };
}
const clone = c => typeof c[0] === 'number' ? c.slice() : c.map(clone);
/** Öğenin koordinatlarında bir köşeyi değiştirir / ekler / siler */
function withVertex(f, { path, i }, op, c) {
  const g = f.getGeometry(), t = g.getType(), all = clone(g.getCoordinates());
  if (t === 'Point') return op === 'set' ? c : null;
  const r = path.reduce((a, k) => a[k], all), closed = /Polygon/.test(t);
  if (closed) r.pop();
  if (op === 'set') { if (r[i].length > 2 && c.length < 3) c = [c[0], c[1], r[i][2]]; r[i] = c; }
  else if (op === 'add') r.splice(i + 1, 0, c);
  else { if (r.length <= (closed ? 3 : 2)) return null; r.splice(i, 1); }
  if (closed) r.push(r[0].slice());
  return all;
}
function grab(v) { m.held = v; S.hide = m.f; m.f.ds.src.changed(); dock(); }
function drop() {
  const c = withVertex(m.f, m.held, 'set', target.c.slice()); m.held = null; S.hide = null;
  m.f = change(m.f, { c }); S.sel = m.f; navigator.vibrate?.(8);
}
function editMain() {
  update();
  if (m.held) { const pt = m.f.getGeometry().getType() === 'Point'; drop(); if (pt) { stop(); emit('open-sel'); } else dock(); return; }
  if (target.kind === 'kose') { goTo(target.c); const v = target; setTimeout(() => m?.t === 'edit' && grab(v), 280); }
  else if (target.kind === 'kenar') { const v = target, c = withVertex(m.f, v, 'add', v.c.slice(0, 2)); m.f = change(m.f, { c }); S.sel = m.f; goTo(v.c); setTimeout(() => m?.t === 'edit' && grab({ path: v.path, i: v.i + 1 }), 280); }
}
function delVertex() {
  const v = m.held || target; m.held = null; S.hide = null;
  const c = withVertex(m.f, v, 'del');
  if (!c) { toast('Bu öğe daha az köşeyle var olamaz. Tümünü silmek için kartındaki Sil düğmesini kullanın.'); return dock(); }
  m.f = change(m.f, { c }); S.sel = m.f; dock();
}
function editCoord() {
  const v = m.held || target, g = m.f.getGeometry(); let cur;
  eachPath(g, (p, cl, path) => { if (String(path) === String(v.path)) cur = p[v.i] || cur; });
  const f = coordInputs(cur, true);
  const ok = () => { const c = f.get(); if (!c) return; m.held = null; S.hide = null; m.f = change(m.f, { c: withVertex(m.f, v, 'set', c) }); S.sel = m.f; closeSheet(); goTo(c); if (g.getType() === 'Point') { stop(); emit('open-sel'); } else dock(); };
  sheet({ title: `${v.i + 1}. köşenin koordinatı`, body: h('form', { onsubmit: e => { e.preventDefault(); ok(); } }, f.el, h('p', { class: 'hint' }, `Sistem: ${crsLabel(S.crs)}`), h('button', { type: 'submit', hidden: true })), foot: btn('Köşeyi buraya taşı', ok, { kind: 'red' }) });
}
let tmp = null;
function editMove() {
  const on = m.held || target.kind === 'kose';
  live.del.disabled = !on || m.f.getGeometry().getType() === 'Point'; live.coord.disabled = !on;
  live.main.disabled = !m.held && !target.kind;
  live.place.textContent = m.held ? 'Buraya bırak' : target.kind === 'kose' ? 'Köşeyi tut' : target.kind === 'kenar' ? 'Köşe ekle' : 'Köşe seçin';
  live.say.textContent = m.held ? 'Haritayı kaydırıp köşeyi yeni yerine getirin.' : 'Köşeye dokunun ya da nişangâhı üstüne getirin.';
  if (m.held) { const g = m.f.getGeometry().clone(), c = withVertex(m.f, m.held, 'set', target.c.slice()); g.setCoordinates(norm(g.getType(), c)); tmp = { getGeometry: () => g, get: () => null }; drawSelection(tmp); }
  else drawSelection(m.f);
}
/** Haritaya dokunma. Kip işlediyse true döner. */
export function tap(c) {
  if (!m) return false;
  if (m.t === 'edit' && !m.held) {
    const res = view.getResolution(), v = (() => { const o = own(c); return o.kind ? o : null; })();
    if (v?.kind === 'kose' && dist(v.c, c) < 26 * res) { goTo(v.c); setTimeout(() => m?.t === 'edit' && !m.held && grab(v), 290); return true; }
    goTo(v ? v.c : c); return true;
  }
  if (m.t === 'find') return true;
  const s = snapAt(c, { extra: m.pts, skip: m.f }); goTo(s.c); return true;
}

// ---------- Noktayı bul
export function startFind(c, name) { closeSheet(); untoast(true); m = { t: 'find', c: c.slice(0, 2), name, follow: true }; dock(); showExt([m.c[0], m.c[1], m.c[0], m.c[1]]); emit('gps', () => findMove(true)); }
/** Konumumuz ile hedefi birlikte gösterir */
function frame() { const g = S.gps?.c, c = m.c; if (g) showExt([Math.min(g[0], c[0]), Math.min(g[1], c[1]), Math.max(g[0], c[0]), Math.max(g[1], c[1])], true, true); }
const DIR = ['Kuzey', 'Kuzeydoğu', 'Doğu', 'Güneydoğu', 'Güney', 'Güneybatı', 'Batı', 'Kuzeybatı'];
export function findMove(fresh) {
  if (m?.t !== 'find') return;
  if (fresh && m.follow) frame();
  const g = S.gps; drawSketch({ dash: g ? [[g.c, m.c]] : [], pts: [m.c], num: false });
  if (!g) return;
  const pl = plane(m.c), a = fromMap(pl, g.c), b = fromMap(pl, m.c), d = dist(a, b), s = semt(a, b);
  live.dist.textContent = d >= 1000 ? `${(d / 1000).toFixed(2).replace('.', ',')} km` : `${d.toFixed(1).replace('.', ',')} m`;
  live.dir.textContent = d <= g.acc ? 'GPS hassasiyeti içindesiniz, nokta bu civarda.' : `${DIR[Math.round(s / 50) % 8]} yönünde yürüyün`;
  live.dy.textContent = fmtLen(b[0] - a[0]); live.dx.textContent = fmtLen(b[1] - a[1]); live.brg.textContent = fmtGrad(s); live.acc.textContent = `±${Math.round(g.acc)} m`;
}
