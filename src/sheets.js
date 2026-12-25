// Paneller: dosya açma, öğe kartı, katmanlar, dışa aktarma, koordinat sistemi, altlık, yardım
import { S, emit, uid, savePrefs, fmtN, fmtLen, fmtArea, fmtDonum, fmt2, fmt4 } from './state.js';
import { h, icon, btn, field, toggle, seg, sheet, closeSheet, sheetOpen, toast, copy, busy, paint, $ } from './ui.js';
import { view, center, goTo, fitFeatures, robustExtent, ensureVisible, drawSelection, refresh, redraw, setBase, BASES, eachPath, nameOf } from './map.js';
import { makeDs, addDs, removeDs, sub, count, allFeatures, shown, drawDs, commit, toPlain, toExport, change, PALETTE, loadProject, listProjects, deleteProject, saveProject, dirty, flush } from './data.js';
import { CRS, crsLabel, toMap, fromMap, mercToLL, nearCity, zoneFor, planeFor, dms, inTurkey } from './crs.js';
import { measure, dist, semt } from './geo.js';
import { readFile } from './io/read.js';
import { parsePoints } from './io/points.js';
import { write, FORMATS } from './io/write.js';
import { coordInputs, readout, startEdit, startFind } from './draw.js';

const TYPE = { Point: 'Nokta', MultiPoint: 'Nokta kümesi', LineString: 'Çizgi', MultiLineString: 'Çizgi grubu', Polygon: 'Alan', MultiPolygon: 'Çok parçalı alan' };
export function crsSelect(val, f, id = 'crssel', extra) {
  const g = {};
  for (const c of Object.values(CRS)) if (!c.hidden || c.code === val) (g[c.group || 'Diğer'] ||= []).push(c);
  return h('select', { id, onchange: e => f(e.target.value) }, extra, Object.entries(g).map(([k, a]) => h('optgroup', { label: k }, a.map(c => h('option', { value: c.code, selected: c.code === val }, c.kind === 'tm' && !c.hidden ? `${c.name}  (${c.dom}° orta meridyen)` : c.name)))));
}

// ---------- Dosya açma
export async function openFiles(files) {
  for (const f of files) {
    try {
      busy(`${f.name} okunuyor`); await paint();
      const r = await readFile(await f.arrayBuffer(), f.name);
      busy(); await importSheet(r, f.name);
    } catch (e) {
      busy(); console.error(e);
      const known = e.message && !/undefined|not a function|Cannot|null/.test(e.message);
      await new Promise(ok => sheet({ title: 'Dosya açılamadı', body: [h('p', { class: 'lead' }, f.name), h('p', null, known ? e.message : 'Dosya beklenmeyen bir yapıda. DXF ya da KML olarak yeniden kaydedip deneyin.')], foot: btn('Tamam', () => closeSheet(), { kind: 'red' }), onclose: ok }));
    }
  }
}
const firstPt = c => { while (Array.isArray(c[0])) c = c[0]; return c; };
const mapDeep = (c, f) => typeof c[0] === 'number' ? f(c) : c.map(x => mapDeep(x, f));

/** Koordinat büyüklüğünden sistem türünü çıkarır */
function guess(fs) {
  const n = Math.ceil(fs.length / 3000), p = fs.filter((_, i) => i % n === 0).map(f => firstPt(f.coords));
  const med = k => p.map(c => c[k]).sort((a, b) => a - b)[p.length >> 1];
  let [a, b] = [med(0), med(1)], swap = false;
  const N = v => v > 3.8e6 && v < 4.8e6;
  if (N(a) && !N(b) && Math.abs(b) > 1e3) { [a, b] = [b, a]; swap = true; }
  if (Math.abs(a) <= 180 && Math.abs(b) <= 90) { const s = !inTurkey([a, b]) && inTurkey([b, a]); return { kind: Math.abs(a) < 1 && Math.abs(b) < 1 ? 'local' : 'geo', swap: s, m: s ? [b, a] : [a, b] }; }
  if (N(b) && a > 9e6 && a < 16e6) return { kind: 'gk', zone: Math.floor(a / 1e6), swap, m: [a, b] };
  if (N(b) && a > 5e4 && a < 1e6) return { kind: 'tm', swap, m: [a, b] };
  return { kind: 'local', swap: false, m: [a, b] };
}

/** auto: sistemi bilinen veriyi soru sormadan ekler (örnek çizim) */
export function importSheet(r, name, auto) {
  return new Promise(done => {
    const g = guess(r.features), own = S.datasets.some(d => count(d)) || !S.autoZone;
    let code = r.crs, swap = r.sure ? false : g.swap, as = 'Point', ds = null, ok = false, manual = false;
    if (!code) code = g.kind === 'geo' ? 'EPSG:4326' : g.kind === 'gk' ? 'EPSG:' + (5269 + g.zone - 9) : own && CRS[S.crs].kind === 'tm' ? S.crs : zoneFor(S.gps ? mercToLL(S.gps.c)[0] : mercToLL(center())[0]);
    if (g.kind === 'geo' && !r.sure && inTurkey(g.m)) r.sure = true;
    const keep = { c: center(), z: view.getZoom() };
    const color = PALETTE[1 + S.datasets.length % 6];
    const build = () => {
      const bad = c => !isFinite(c[0]) || !isFinite(c[1]) || Math.abs(c[1]) > 2e7;
      const conv = (f, c0) => { const cc = f.crs || code; return mapDeep(c0, c => { const q = swap ? [c[1], c[0], c[2]] : c; return toMap(cc, q[2] ? [q[0], q[1], q[2]] : [q[0], q[1]]); }); };
      const feats = [];
      if (r.list && as !== 'Point') {
        const pts = r.features.map(f => conv(f, f.coords)).filter(c => !bad(c));
        feats.push({ t: as, c: as === 'Polygon' ? [pts] : pts, name: name.replace(/\.\w+$/, ''), lay: as === 'Polygon' ? 'Alanlar' : 'Çizgiler' });
      }
      if (!r.list || as === 'Point') for (const f of r.features) {
        const c = conv(f, f.coords); if (bad(firstPt(c))) continue;
        feats.push({ t: f.type, c, name: f.name, note: f.note, lay: f.layer || 'Çizim', color: f.color, txt: f.txt, sym: f.sym, noLabel: f.noLabel, props: f.props && Object.keys(f.props).length ? f.props : undefined });
      }
      const subs = {}; for (const l of r.layers || []) subs[l.name] = { color: l.color, on: l.visible !== false };
      return makeDs({ name: name.replace(/\.\w{2,7}$/, '') || name, fmt: r.format, color, subs, feats });
    };
    const preview = async () => {
      if (r.features.length > 15000) { busy('Çizim hazırlanıyor'); await paint(); }
      const old = ds; ds = build();
      S.datasets = [...S.datasets.filter(d => d !== old), ds]; emit('datasets');
      fitFeatures(ds.src.getFeatures().filter(shown).length ? ds.src.getFeatures().filter(shown) : ds.src.getFeatures(), 19); busy();
      const e = robustExtent(ds.src.getFeatures()), ll = e && mercToLL([(e[0] + e[2]) / 2, (e[1] + e[3]) / 2]), city = ll && nearCity(ll);
      place.textContent = g.kind === 'local' && code !== 'EPSG:4326' ? '' : city ? `${city.name} yakınına düşüyor` : 'Türkiye dışına düşüyor';
      place.className = 'where' + (city ? '' : ' bad');
    };
    const place = h('p', { class: 'where' });
    const zones = h('div', { class: 'zones', role: 'radiogroup', 'aria-label': 'Dilim orta meridyeni' });
    const drawZones = () => zones.replaceChildren(...[27, 30, 33, 36, 39, 42, 45].map((dom, i) => {
      const c = `EPSG:${5253 + i}`; let q = null; try { q = nearCity(mercToLL(toMap(c, swap && !g.swap ? [g.m[1], g.m[0]] : g.m))); } catch { /* geçersiz */ }
      return h('button', { type: 'button', role: 'radio', 'aria-checked': String(c === code), onclick: () => { code = c; sel.value = ''; drawZones(); preview(); } }, h('b', null, `TM${dom}`), h('span', null, q ? q.name : 'sınır dışı'));
    }));
    const sel = crsSelect(r.sure || g.kind !== 'tm' ? code : '', v => { if (v) { code = v; drawZones(); preview(); } }, 'impcrs', g.kind === 'tm' && !r.sure ? h('option', { value: '' }, 'Başka sistem (UTM 6°, ED50…)') : null);
    const nL = new Set(r.features.map(f => f.layer)).size;
    const body = [
      h('p', { class: 'lead' }, `${r.format}: ${fmtN(r.features.length)} öğe${nL > 1 ? `, ${nL} katman` : ''}`),
      r.list && r.features.length > 1 && field('Noktaları nasıl alayım?', seg([['Point', 'Ayrı noktalar'], ['LineString', 'Çizgi'], ...(r.features.length > 2 ? [['Polygon', 'Alan']] : [])], as, v => { as = v; preview(); }, 'Nokta biçimi'), 'Çizgi ve alan, noktaları listedeki sırayla birleştirir.'),
      r.sure ? field('Koordinat sistemi', sel, r.crs ? 'Dosyanın içinden okundu. Yanlışsa değiştirin.' : 'Koordinatların biçiminden anlaşıldı.')
        : g.kind === 'tm' ? [h('p', null, `Dosyada koordinat sistemi yazmıyor. ITRF96 3° sisteminde çizim hangi ile yakın olmalı?`), zones, field('', sel)]
          : g.kind === 'gk' ? field('Koordinat sistemi', sel, `Y değerinin başındaki ${g.zone} dilim numarası olarak okundu. ED50 ise listeden seçin.`)
            : [h('p', { class: 'warn' }, `Bu çizim yerel koordinatlı görünüyor (örneğin ${g.m[0].toFixed(0)}, ${g.m[1].toFixed(0)}). Ülke sistemine dönüştürülmeden uydu görüntüsünün üstünde doğru yere oturmaz.`), field('Koordinat sistemi', sel)],
      place,
      (!r.sure || r.format === 'GML') && toggle('Y ile X yer değiştirsin', swap, v => { swap = v; if (g.kind === 'tm') drawZones(); preview(); }, 'Çizim yan yatmış ya da ters yerdeyse açın.'),
      r.warnings.map(w => h('p', { class: 'warn' }, w)),
    ];
    const finish = () => {
      if (ok) {
        ds.order = Date.now(); dirty(ds);
        if (CRS[code].kind === 'tm' && !CRS[code].approx && code !== S.crs && S.autoZone) { S.crs = CRS[code].hidden && CRS[code].epsg >= 5269 ? 'EPSG:' + (CRS[code].epsg - 16) : code; if (CRS[S.crs].epsg > 5300) S.autoZone = false; savePrefs(); emit('crs'); refresh(); }
        toast(`${fmtN(count(ds))} öğe eklendi`);
      } else { S.datasets = S.datasets.filter(d => d !== ds); emit('datasets'); view.setCenter(keep.c); view.setZoom(keep.z); }
      done();
    };
    if (auto) { preview().then(() => { ok = true; finish(); }); return; }
    drawZones();
    sheet({
      title: name, body, cls: 'import', foot: [btn('Vazgeç', () => closeSheet()), btn('Haritaya ekle', () => { ok = true; closeSheet(); }, { kind: 'red' })],
      onclose: finish,
    });
    preview();
  });
}
export function pasteSheet() {
  const t = h('textarea', { id: 'plist', rows: 7, placeholder: 'P.1  541200.000  4401350.000\nP.2  541240.165  4401362.280\nP.3  541223.207  4401417.745', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
  const go = () => { try { const r = parsePoints(t.value); importSheet(r, 'Yapıştırılan liste'); } catch (e) { toast(e.message, null, null, 7000); } };
  sheet({ title: 'Koordinat listesi yapıştır', body: [h('p', { class: 'hint' }, 'Her satıra bir nokta: isterseniz nokta adı, sonra Y ve X, isterseniz kot. Excel, Netcad ya da mesajdan kopyalayabilirsiniz.'), t], foot: btn('Devam', go, { kind: 'red' }) });
  t.focus();
}
export function openSheet() {
  const row = (ic, t, s, f) => h('button', { type: 'button', class: 'row', onclick: f }, icon(ic, 26), h('span', null, h('b', null, t), h('small', null, s)));
  sheet({ title: 'Aç', body: h('div', { class: 'rows' },
    row('open', 'Dosya seç', 'DXF, DWG, KML, KMZ, GML, GeoJSON, TXT, CSV, NCN', () => $('file').click()),
    row('list', 'Koordinat listesi yapıştır', 'Noktalar, çizgi ya da alan olarak eklenir', pasteSheet),
    row('find', 'Koordinata git', 'Y ve X ya da enlem ve boylam yazın', () => crsSheet())),
  });
}

// ---------- Öğe kartı
export function selectFeature(f, open = true) { S.sel = f; drawSelection(f); if (f && open) featureSheet(f); else if (!f) closeSheet(); }
export function featureSheet(f) {
  const g = f.getGeometry(), t = g.getType(), poly = /Polygon/.test(t), pt = t === 'Point', d = f.ds;
  let vert = null;
  const name = h('input', { id: 'fname', class: 'title', value: f.get('txt') ? f.get('name').replace(/\n/g, ' ') : nameOf(f), placeholder: `${TYPE[t]} adı`, 'aria-label': 'Ad', autocomplete: 'off', onchange: e => { f = change(f, { name: e.target.value.trim() }); } });
  const ms = !pt && measure(t, g.getCoordinates(), S.crs);
  const paths = []; if (t !== 'MultiPoint') eachPath(g, (p, cl) => paths.push([p, cl]));
  const kCrs = CRS[S.crs].kind === 'geo', pl = planeFor(S.crs, mercToLL(paths[0]?.[0][0] || center())[0]);
  const total = paths.reduce((a, p) => a + p[0].length, 0);
  const rows = []; let n = 0;
  if (!pt) for (const [p, cl] of paths) {
    if (n > 300) break;
    if (paths.length > 1) rows.push(h('tr', { class: 'part' }, h('td', { colspan: 5 }, poly && rows.length ? 'İç sınır ya da diğer parça' : 'Parça')));
    p.forEach((c, i) => {
      if (++n > 300) return;
      const q = fromMap(S.crs, c), nx = i + 1 < p.length || cl ? p[(i + 1) % p.length] : null, a = fromMap(pl, c), b = nx && fromMap(pl, nx), no = n;
      const tr = h('tr', { onclick: () => { vert = { c, no }; tb.querySelectorAll('.on').forEach(x => x.classList.remove('on')); tr.classList.add('on'); goTo(c, Math.max(view.getZoom(), 18)); } }, h('th', { scope: 'row' }, no), kCrs ? [h('td', null, q[1].toFixed(7)), h('td', null, q[0].toFixed(7))] : [h('td', null, q[0].toFixed(3)), h('td', null, q[1].toFixed(3))], h('td', null, b ? fmt2(dist(a, b)) : ''), h('td', null, b ? fmt4(semt(a, b)) : ''));
      rows.push(tr);
    });
  }
  const tb = h('table', null, h('thead', null, h('tr', null, h('th', null, 'No'), h('th', null, kCrs ? 'Enlem' : 'Y'), h('th', null, kCrs ? 'Boylam' : 'X'), h('th', null, 'Kenar'), h('th', null, 'Semt'))), h('tbody', null, rows));
  const listText = () => { const o = []; let k = 0; for (const [p] of paths) for (const c of p) { const q = fromMap(S.crs, c); o.push([++k, ...(kCrs ? [q[1].toFixed(9), q[0].toFixed(9)] : [q[0].toFixed(3), q[1].toFixed(3)]), ...(c[2] ? [c[2].toFixed(3)] : [])].join('\t')); } return o.join('\n'); };
  const act = (ic, label, fn, cls = '') => h('button', { type: 'button', class: cls, onclick: fn }, icon(ic, 24), label);
  const layers = Object.keys(d.subs), curCol = () => f.get('color') || d.subs[f.get('lay')]?.color;
  const sw = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Renk' }); const drawSw = () => sw.replaceChildren(...PALETTE.map(c => h('button', { type: 'button', role: 'radio', 'aria-checked': String(curCol() === c), 'aria-label': c, style: `--c:${c}`, onclick: () => { f = change(f, { color: c }); drawSw(); } }))); drawSw();
  const props = Object.entries(f.get('props') || {});
  const P = pt && readout(g.getCoordinates());
  const ll = pt && mercToLL(g.getCoordinates());
  sheet({
    title: name, cls: 'card', onclose: () => { if (sheetOpen() || document.body.dataset.mode) return; S.sel = null; drawSelection(null); },
    body: [
      pt ? h('div', { class: 'hero' }, h('div', null, h('span', null, P[0][0] === 'Y' ? 'Y (sağa)' : 'Enlem'), h('b', null, kCrs ? P[0][1] : fromMap(S.crs, g.getCoordinates())[0].toFixed(3))), h('div', null, h('span', null, P[1][0] === 'X' ? 'X (yukarı)' : 'Boylam'), h('b', null, kCrs ? P[1][1] : fromMap(S.crs, g.getCoordinates())[1].toFixed(3))), g.getCoordinates()[2] ? h('div', null, h('span', null, 'Kot (Z)'), h('b', null, g.getCoordinates()[2].toFixed(3))) : null)
        : ms && h('div', { class: 'hero' }, poly ? [h('div', null, h('span', null, 'Alan'), h('b', { id: 'farea' }, fmtArea(ms.area)), ms.area >= 1000 && h('small', null, fmtDonum(ms.area))), h('div', null, h('span', null, 'Çevre'), h('b', null, fmtLen(ms.length)))] : h('div', null, h('span', null, 'Uzunluk'), h('b', null, fmtLen(ms.length)))),
      h('div', { class: 'acts' }, !f.get('txt') && total < 3000 && act('edit', pt ? 'Taşı' : 'Düzenle', () => startEdit(f)), act('share', 'Paylaş', () => exportSheet(f)), act('find', 'Bul', () => { const c = vert ? vert.c : pt ? g.getCoordinates() : poly && t === 'Polygon' ? g.getInteriorPoint().getCoordinates() : paths[0][0][0]; const nm = nameOf(f) || TYPE[t]; startFind(c, vert ? `${nm}, ${vert.no}. köşe` : nm); }), act('trash', 'Sil', () => { const nm = nameOf(f) || TYPE[t]; closeSheet(); S.sel = null; commit([{ ds: d, id: f.getId(), a: toPlain(f), b: null }]); drawSelection(null); toast(`${nm} silindi`, 'Geri al', () => emit('undo')); }, 'del')),
      ms && h('p', { class: 'hint' }, `Ölçüler ${crsLabel(ms.plane)} düzleminde hesaplandı.`),
      pt && h('p', { class: 'hint' }, `${crsLabel(S.crs)}. Enlem ${dms(ll[1], true)}, boylam ${dms(ll[0])}`),
      !pt && rows.length > 0 && [h('div', { class: 'sub' }, h('h3', null, 'Köşeler'), h('button', { type: 'button', class: 'link', onclick: () => copy(listText(), 'Koordinatlar kopyalandı') }, icon('copy', 18), 'Kopyala')), h('div', { class: 'scroll' }, tb), n > 300 && h('p', { class: 'hint' }, `İlk 300 köşe gösteriliyor, toplam ${fmtN(total)}. Tümü için koordinat listesi olarak paylaşın.`)],
      pt && h('div', { class: 'sub' }, h('span'), h('button', { type: 'button', class: 'link', onclick: () => copy(`${f.get('name') || ''}\t${listText().slice(2)}`.trim(), 'Koordinat kopyalandı') }, icon('copy', 18), 'Koordinatı kopyala')),
      props.length > 0 && [h('h3', null, 'Bilgiler'), h('dl', null, props.map(([k, v]) => [h('dt', null, k), h('dd', null, String(v))]))],
      h('h3', null, 'Görünüm'),
      field('Katman', h('select', { id: 'flay', onchange: e => { let v = e.target.value; if (v === '+') return newLayer(d, x => { f = change(f, { lay: x }); featureSheet(f); }); f = change(f, { lay: v }); drawSw(); } }, layers.map(l => h('option', { value: l, selected: l === f.get('lay') }, l)), h('option', { value: '+' }, 'Yeni katman…'))),
      sw,
      field('Not', h('textarea', { id: 'fnote', rows: 2, value: f.get('note') || '', onchange: e => { f = change(f, { note: e.target.value.trim() }); } })),
      h('p', { class: 'hint' }, `${TYPE[t]}, ${d.name}`),
    ],
  });
  ensureVisible(f);
}
function newLayer(d, done) {
  const i = h('input', { id: 'nlay', autocomplete: 'off', placeholder: 'Örneğin PARSEL' }), ok = () => { const n = i.value.trim(); if (!n) return; sub(d, n, PALETTE[Object.keys(d.subs).length % PALETTE.length]); dirty(d); done(n); };
  sheet({ title: 'Yeni katman', body: h('form', { onsubmit: e => { e.preventDefault(); ok(); } }, field('Katman adı', i)), foot: btn('Oluştur', ok, { kind: 'red' }) }); i.focus();
}

// ---------- Katmanlar ve projeler
const openSet = new Set();
export function layersSheet() {
  const eye = (on, f, label) => h('button', { type: 'button', class: 'ib', 'aria-pressed': String(on), 'aria-label': `${label} ${on ? 'gizle' : 'göster'}`, onclick: f }, icon(on ? 'eye' : 'eyeoff', 22));
  const list = h('div', { class: 'list' });
  const draw = () => list.replaceChildren(...(S.datasets.length ? [...S.datasets].reverse().map(d => {
    const subs = Object.entries(d.subs), op = openSet.has(d.id), cnt = {}; if (op) for (const f of d.src.getFeatures()) cnt[f.get('lay')] = (cnt[f.get('lay')] || 0) + 1;
    return h('div', { class: 'ds' + (d.visible ? '' : ' hid') },
      h('div', { class: 'dsr' }, eye(d.visible, () => { d.visible = !d.visible; redraw(); dirty(d); draw(); }, d.name),
        h('button', { type: 'button', class: 'nm', 'aria-expanded': String(op), onclick: () => { op ? openSet.delete(d.id) : openSet.add(d.id); draw(); } }, h('b', null, d.name), h('small', null, `${d.fmt ? d.fmt + ', ' : ''}${fmtN(count(d))} öğe`), icon('down', 18))),
      op && h('div', { class: 'dso' },
        h('div', { class: 'chips' }, h('button', { type: 'button', class: 'chip', onclick: () => { closeSheet(); if (count(d)) fitFeatures(d.src.getFeatures()); } }, icon('zoom', 18), 'Haritada göster'), h('button', { type: 'button', class: 'chip', onclick: () => exportSheet(d) }, icon('share', 18), 'Paylaş'), h('button', { type: 'button', class: 'chip', onclick: () => renameSheet(d) }, icon('edit', 18), 'Adını değiştir'), h('button', { type: 'button', class: 'chip', onclick: () => { removeDs(d); draw(); toast(`${d.name} kaldırıldı`, 'Geri al', () => { addDs(d); if (sheetOpen()) layersSheet(); }); } }, icon('trash', 18), 'Kaldır')),
        subs.map(([n, s]) => h('div', { class: 'subr' + (s.on ? '' : ' hid') }, eye(s.on, () => { s.on = !s.on; redraw(); dirty(d); draw(); }, n), h('button', { type: 'button', class: 'dot', style: `--c:${s.color}`, 'aria-label': `${n} rengi`, onclick: () => { const i = PALETTE.indexOf(s.color); s.color = PALETTE[(i + 1) % PALETTE.length]; d.src.getFeatures().forEach(f => { f.lk = null; }); redraw(); dirty(d); draw(); } }), h('span', null, n), h('small', null, fmtN(cnt[n] || 0))))));
  }) : [h('p', { class: 'empty' }, 'Bu projede henüz veri yok. Aç ile dosya ekleyin ya da Çiz ile yeni nokta, çizgi ve alan oluşturun.')]));
  draw();
  sheet({ title: 'Katmanlar', tall: S.datasets.length > 3, body: [h('div', { class: 'proj' }, h('span', null, h('small', null, 'Proje'), h('b', null, S.project.name)), btn('Projeler', projectsSheet)), list, h('button', { type: 'button', class: 'link help', onclick: helpSheet }, icon('help', 20), 'Yardım ve ölçü doğruluğu')] });
}
function renameSheet(d) {
  const i = h('input', { id: 'dname', value: d.name, autocomplete: 'off' }), ok = () => { if (i.value.trim()) d.name = i.value.trim(); dirty(d); layersSheet(); };
  sheet({ title: 'Adını değiştir', back: layersSheet, body: h('form', { onsubmit: e => { e.preventDefault(); ok(); } }, field('Ad', i)), foot: btn('Kaydet', ok, { kind: 'red' }) }); i.select();
}
async function projectsSheet() {
  await flush(); const ps = await listProjects();
  const go = async p => { closeSheet(); busy('Proje açılıyor'); await paint(); await loadProject(p); S.sel = null; busy(); emit('edit'); const f = allFeatures(); if (f.length) fitFeatures(f); toast(`${p.name} açıldı`); };
  const nm = h('input', { id: 'pjname', value: S.project.name, autocomplete: 'off', onchange: e => { S.project.name = e.target.value.trim() || 'Projem'; saveProject(); } });
  const ask = p => sheet({ title: 'Projeyi sil', back: projectsSheet, body: h('p', null, `${p.name} ve içindeki bütün çizimler telefondan silinecek. Bu işlem geri alınamaz.`), foot: [btn('Vazgeç', projectsSheet), btn('Projeyi sil', async () => { await deleteProject(p); projectsSheet(); }, { kind: 'red' })] });
  sheet({ title: 'Projeler', back: layersSheet, body: [field('Açık projenin adı', nm), h('div', { class: 'list' }, ps.filter(p => p.id !== S.project.id).map(p => h('div', { class: 'dsr' }, h('button', { type: 'button', class: 'nm', onclick: () => go(p) }, h('b', null, p.name), h('small', null, new Date(p.updated).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }))), h('button', { type: 'button', class: 'ib', 'aria-label': `${p.name} sil`, onclick: () => ask(p) }, icon('trash', 20)))))], foot: btn('Yeni proje', () => go({ id: uid(), name: `Proje ${ps.length + 1}`, created: Date.now(), updated: Date.now() }), { kind: 'red', icon: 'plus' }) });
}

// ---------- Dışa aktarma
let last = { fmt: 'kml', names: true };
export function exportSheet(what) {
  const vis = S.datasets.filter(d => d.visible);
  const opts = [['all', `Görünen her şey (${fmtN(allFeatures().filter(shown).length)} öğe)`], ...S.datasets.map(d => [d.id, `${d.name} (${fmtN(count(d))} öğe)`])];
  let pick = 'all';
  if (what?.getGeometry) { opts.unshift(['sel', `Yalnızca ${nameOf(what) || TYPE[what.getGeometry().getType()]}`]); pick = 'sel'; } else if (what) pick = what.id;
  let code = S.crs, file = null;
  const feats = () => (pick === 'sel' ? [what] : pick === 'all' ? vis.flatMap(d => d.src.getFeatures()).filter(shown) : S.datasets.find(d => d.id === pick).src.getFeatures());
  const clean = s => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'pafta';
  const base = () => clean(pick === 'sel' ? nameOf(what) || 'cizim' : pick === 'all' ? S.project.name : S.datasets.find(d => d.id === pick).name);
  const fn = h('input', { id: 'exname', value: base(), autocomplete: 'off', oninput: reset }), extEl = h('span', null);
  const crsEl = h('div'), namesEl = h('div'), note = h('p', { class: 'hint' });
  const fmts = h('div', { class: 'fmts', role: 'radiogroup', 'aria-label': 'Biçim' });
  const go = btn('Paylaş ya da kaydet', () => run(false), { kind: 'red', icon: 'share' }), dl = btn('İndir', () => run(true));
  function reset() { file = null; go.lastChild.textContent = 'Paylaş ya da kaydet'; }
  function draw() {
    reset(); const F = FORMATS[last.fmt];
    fmts.replaceChildren(...Object.entries(FORMATS).map(([k, f]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === last.fmt), onclick: () => { last.fmt = k; draw(); } }, h('b', null, f.label), h('small', null, f.hint))));
    extEl.textContent = '.' + last.fmt;
    crsEl.replaceChildren(F.geo ? h('p', { class: 'hint' }, `${F.label} her zaman enlem ve boylam (WGS84/ITRF) kullanır.`) : field('Koordinat sistemi', crsSelect(code, v => { code = v; reset(); draw(); }, 'excrs')));
    namesEl.replaceChildren(/dxf|dwg/.test(last.fmt) ? toggle('Adlar yazı olarak eklensin', last.names, v => { last.names = v; reset(); }) : '');
    note.textContent = CRS[code].approx && !F.geo ? 'ED50 dönüşümü Türkiye geneli ortalama parametrelerle yapılır, hatası 2 metreyi bulabilir. Resmî işte yerel dönüşüm kullanın.' : last.fmt === 'dwg' ? 'DWG açılmazsa DXF deneyin; en uyumlu biçim odur.' : '';
  }
  async function run(down) {
    try {
      if (!file) {
        const fs = feats(); if (!fs.length) return toast('Paylaşılacak öğe yok.');
        busy('Dosya hazırlanıyor'); await paint();
        const F = FORMATS[last.fmt], data = await write(last.fmt, fs.map(f => pick === 'sel' ? { ...toExport(f), name: nameOf(f) } : toExport(f)), { crs: code, title: fn.value, names: last.names });
        file = new File([data], `${clean(fn.value)}.${last.fmt}`, { type: F.mime }); busy();
      }
      if (!down && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; }
        catch (e) { if (e.name === 'AbortError') return; if (e.name === 'NotAllowedError') { go.lastChild.textContent = 'Dosya hazır, paylaş'; return; } }
      }
      const a = h('a', { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      toast(`${file.name} indirildi`);
    } catch (e) { busy(); console.error(e); toast('Dosya oluşturulamadı. Başka bir biçim deneyin.'); }
  }
  sheet({ title: 'Paylaş', tall: true, body: [field('Ne paylaşılsın?', h('select', { id: 'exwhat', onchange: e => { pick = e.target.value; fn.value = base(); reset(); } }, opts.map(([v, t]) => h('option', { value: v, selected: v === pick }, t)))), field('Biçim', fmts), crsEl, namesEl, h('label', { class: 'field' }, h('span', null, 'Dosya adı'), h('span', { class: 'suffix' }, fn, extEl)), note], foot: [dl, go] });
  draw();
}

// ---------- Koordinat ve sistem
export function crsSheet() {
  const c = center(), r = readout(c), ll = mercToLL(c), inp = coordInputs(null, false);
  const go = () => { const p = inp.get(); if (p) { closeSheet(); goTo(p, Math.max(view.getZoom(), 17), 500); } };
  const add = () => { const p = inp.get(); if (!p) return; const ds = drawDs(); sub(ds, 'Noktalar'); const id = uid(); commit([{ ds, id, a: null, b: { id, t: 'Point', c: p, name: S.nextPoint, lay: 'Noktalar' } }]); emit('bump'); goTo(p, Math.max(view.getZoom(), 17)); selectFeature(ds.src.getFeatureById(id)); };
  sheet({
    title: 'Koordinat', body: [
      field('Koordinat sistemi', crsSelect(S.crs, v => { S.crs = v; S.autoZone = false; savePrefs(); emit('crs'); refresh(); crsSheet(); })),
      toggle('Dilimi haritaya göre seç', S.autoZone, v => { S.autoZone = v; if (v) { S.crs = zoneFor(mercToLL(center())[0]); emit('crs'); refresh(); } savePrefs(); crsSheet(); }, 'Harita kaydıkça ITRF96 3° dilimi kendiliğinden değişir.'),
      CRS[S.crs].approx && h('p', { class: 'warn' }, 'ED50 dönüşümü yaklaşıktır, hatası 2 metreyi bulabilir.'),
      h('h3', null, 'Koordinata git'), h('form', { onsubmit: e => { e.preventDefault(); go(); } }, inp.el, h('div', { class: 'two' }, btn('Nokta olarak ekle', add), h('button', { type: 'submit', class: 'btn red' }, 'Git'))),
      h('h3', null, 'Ekranın ortası'),
      h('dl', null, h('dt', null, r[0][0]), h('dd', null, r[0][1]), h('dt', null, r[1][0]), h('dd', null, r[1][1]), h('dt', null, 'Enlem'), h('dd', null, `${ll[1].toFixed(8)}  (${dms(ll[1], true)})`), h('dt', null, 'Boylam'), h('dd', null, `${ll[0].toFixed(8)}  (${dms(ll[0])})`)),
      btn('Kopyala', () => copy(r.map(x => x[1]).join('\t'), 'Koordinat kopyalandı'), { icon: 'copy' }),
    ],
  });
}

// ---------- Altlık ve görünüm
export function baseSheet() {
  const url = h('input', { id: 'curl', value: S.customUrl, placeholder: 'https://…/{z}/{x}/{y}.png ya da WMS adresi', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', inputmode: 'url' });
  const cu = h('div', { hidden: S.base !== 'ozel' }, field('Altlık adresi', url, 'XYZ karo adresi ya da LAYERS parametresi içeren WMS adresi. Kurumunuzun ortofoto servisini buraya yazabilirsiniz.'), btn('Uygula', () => { try { new URL(url.value.replace(/[{}]/g, '')); S.customUrl = url.value.trim(); setBase('ozel'); toast('Altlık değişti'); } catch { toast('Geçerli bir https adresi yazın.'); } }));
  const lt = (k, t, s) => toggle(t, S.labels[k], v => { S.labels[k] = v; savePrefs(); refresh(); }, s);
  sheet({ title: 'Görünüm', body: [
    h('div', { class: 'fmts', role: 'radiogroup', 'aria-label': 'Altlık' }, Object.entries(BASES).map(([k, b]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(S.base === k), onclick: () => { setBase(k); if (k === 'ozel') baseSheet(); else baseSheet(); } }, h('b', null, b.label)))), cu,
    h('h3', null, 'Haritada göster'), lt('name', 'Adlar ve nokta numaraları'), lt('area', 'Alan değerleri'), lt('edge', 'Kenar uzunlukları', 'Yalnızca kendi çizimlerinizde')] });
}

// ---------- Yardım
export function helpSheet() {
  const q = (t, ...p) => h('details', null, h('summary', null, t), p.map(x => h('p', null, x)));
  sheet({ title: 'Yardım', tall: true, back: layersSheet, body: [
    q('WhatsApp ya da postadan gelen dosyayı nasıl açarım?', 'Dosyaya dokunun, paylaş simgesinden Dosyalar\'a Kaydet\'i seçin. Sonra burada Aç, Dosya seç ile kaydettiğiniz yerden seçin.'),
    q('Nokta, çizgi ve alan nasıl çizilir?', 'Çiz\'e dokunun. Haritayı kaydırarak ekranın ortasındaki nişangâhı köşeye getirin ve Nokta koy\'a basın. Mevcut bir köşeye yaklaşınca nişangâh tam üstüne oturur.', 'Koordinatı biliyorsanız Koordinat yaz, bir öncekine göre gidecekseniz Semt ve mesafe düğmesini kullanın.'),
    q('Çizdiğimi nasıl silerim?', 'Çizerken Geri al son noktayı, Çizimi sil hepsini siler. Bitmiş bir çizimi silmek için haritada üstüne dokunun, açılan karttan Sil\'e basın.', 'Üst üste duran öğelerde aynı yere bir kez daha dokunun, alttaki seçilir. Bütün çizimleri birden kaldırmak için Katmanlar\'da Çizimlerim\'i açıp Kaldır\'a basın.'),
    q('Ölçüler ne kadar doğru?', 'Koordinat dönüşümü ITRF96 (GRS80) için milimetrenin altında doğrudur. Dosyadan gelen ya da elle yazılan koordinatlar aynen korunur.', 'Uydu görüntüsü birkaç metre kaymış olabilir, telefonun GPS\'i açık alanda 3 ile 5 metre hassastır. Bu yüzden görüntüden ya da GPS\'ten alınan noktalar keşif içindir; tescil, aplikasyon ve sınır tespiti için GNSS alıcısı ya da total station gerekir.'),
    q('ITRF96, WGS84 ve ED50', 'Varsayılan sistem ITRF96 3° dilimidir (TUREF, 2005.0). GPS ve KML\'deki WGS84 ile ITRF96 burada aynı kabul edilir; Anadolu\'daki levha hareketi yüzünden aradaki fark birkaç desimetreyi bulur, telefon GPS\'inin hatasından küçüktür.', 'ED50 dönüşümü Türkiye geneli parametrelerle yapılır (EPSG:1784) ve 2 metreye kadar hata içerir.'),
    q('Netcad dosyam (.ncz) açılmıyor', 'NCZ kapalı bir biçimdir. Netcad\'de projeyi DXF ya da KML olarak kaydedip onu açın.'),
    q('Çalışmam nerede duruyor?', 'Çizimleriniz yalnızca bu telefonda saklanır, hiçbir yere gönderilmez. İnternetten yalnızca altlık görüntüsü istenir.', 'Uygulamayı ana ekrandan kullanın. Safari, uzun süre açılmayan sitelerin verisini silebilir ve oradaki çizimler ana ekrandaki uygulamada görünmez. Önemli işleri Paylaş ile dosya olarak yedekleyin.'),
    q('İnternetsiz çalışır mı?', 'Uygulama ve çizimleriniz çalışır. Uydu görüntüsünün yalnızca daha önce baktığınız bölümleri görünür; araziye çıkmadan önce bölgeyi bir kez yakınlaştırıp gezin.'),
    h('p', { class: 'hint lic' }, h('a', { href: 'LISANSLAR.txt', target: '_blank', rel: 'noopener' }, 'Açık kaynak lisansları')),
  ] });
}
export function welcome() {
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches, ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  sheet({ title: 'Pafta', cls: 'welcome', onclose: () => { S.seen = true; savePrefs(); }, body: [
    h('p', { class: 'lead' }, 'Çizimlerinizi uydu görüntüsünün üstünde açın, ITRF koordinatlarıyla yeni nokta ve alan üretin.'),
    h('div', { class: 'rows' }, [['open', 'Dosya aç', 'DXF, DWG, KML, KMZ, GML, nokta listesi', () => $('file').click()], ['gps', 'Konumuma git', 'Haritayı bulunduğunuz yere getirir', () => { closeSheet(); emit('gps-toggle'); }], ['draw', 'Örnek çizimi göster', 'Konya\'da uydu görüntüsünden çizilmiş altı tarla', () => emit('demo')]].map(([ic, t, s, f]) => h('button', { type: 'button', class: 'row', onclick: f }, icon(ic, 26), h('span', null, h('b', null, t), h('small', null, s))))),
    ios && !standalone && h('p', { class: 'hint' }, 'Çalışmaya başlamadan ana ekrana ekleyin: Safari\'de paylaş simgesine, sonra Ana Ekrana Ekle\'ye dokunun. Safari\'deki çizimler ana ekrandaki uygulamaya geçmez.')] });
}
