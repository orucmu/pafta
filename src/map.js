// Harita: altlıklar, veri çizimi, nişangâh, yakalama ve dokunarak seçme
import OlMap from 'ol/Map.js';
import View from 'ol/View.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorImageLayer from 'ol/layer/VectorImage.js';
import VectorSource from 'ol/source/Vector.js';
import XYZ from 'ol/source/XYZ.js';
import TileWMS from 'ol/source/TileWMS.js';
import Style from 'ol/style/Style.js';
import Stroke from 'ol/style/Stroke.js';
import Fill from 'ol/style/Fill.js';
import Circle from 'ol/style/Circle.js';
import RegularShape from 'ol/style/RegularShape.js';
import Text from 'ol/style/Text.js';
import Feature from 'ol/Feature.js';
import Point from 'ol/geom/Point.js';
import LineString from 'ol/geom/LineString.js';
import Polygon from 'ol/geom/Polygon.js';
import CircleGeom from 'ol/geom/Circle.js';
import DragRotate from 'ol/interaction/DragRotate.js';
import { defaults } from 'ol/interaction/defaults.js';
import Attribution from 'ol/control/Attribution.js';
import { createEmpty, extend, isEmpty, containsExtent, boundingExtent } from 'ol/extent.js';
import { S, on, emit, savePrefs, fmtLen, fmtArea } from './state.js';
import { $, sheetOpen } from './ui.js';
import { shown } from './data.js';
import { measure, nearestOnSeg, dist, openRing } from './geo.js';
import { fromMap, mercToLL, planeFor, zoneFor, CRS } from './crs.js';

export const FONT = '"Sofia Sans Semi Condensed Variable", system-ui, sans-serif';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
export const BASES = {
  uydu: { label: 'Uydu' }, hibrit: { label: 'Uydu ve yer adları' }, sokak: { label: 'Sokak haritası' }, bos: { label: 'Altlık yok' }, ozel: { label: 'Kendi altlığım' },
};
const esri = (name, attr, max) => new XYZ({ url: `${ESRI}${name}/MapServer/tile/{z}/{y}/{x}?blankTile=false`, maxZoom: max, attributions: attr, transition: 120, crossOrigin: 'anonymous' });
const sat = new TileLayer({ source: esri('World_Imagery', 'Görüntü: Esri, Maxar, Earthstar Geographics', 19), preload: 1 });
const roads = new TileLayer({ source: esri('Reference/World_Transportation', '', 19), visible: false });
const places = new TileLayer({ source: esri('Reference/World_Boundaries_and_Places', '', 19), visible: false });
const osm = new TileLayer({ source: new XYZ({ url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19, attributions: '© OpenStreetMap katkıcıları', crossOrigin: 'anonymous' }), visible: false });
const custom = new TileLayer({ visible: false });

export function setBase(b) {
  S.base = b;
  sat.setVisible(b === 'uydu' || b === 'hibrit'); roads.setVisible(b === 'hibrit'); places.setVisible(b === 'hibrit'); osm.setVisible(b === 'sokak');
  custom.setVisible(b === 'ozel');
  if (b === 'ozel' && S.customUrl) custom.setSource(customSource(S.customUrl));
  document.body.dataset.base = b;
  cache.clear(); S.datasets.forEach(d => d.src.changed());
  savePrefs();
}
function customSource(url) {
  if (/\{x\}/.test(url)) return new XYZ({ url, maxZoom: 21, attributions: 'Kendi altlığınız' });
  const u = new URL(url), p = {};
  for (const [k, v] of [...u.searchParams]) { if (/^(layers|styles|format|version|transparent|map|token|key)$/i.test(k)) p[k.toUpperCase() === 'MAP' ? k : k.toUpperCase()] = v; }
  return new TileWMS({ url: u.origin + u.pathname, params: { FORMAT: 'image/png', TRANSPARENT: true, ...p }, attributions: 'Kendi altlığınız' });
}
let tileErr = 0, tileOk = 0;
for (const l of [sat, osm]) { l.getSource().on('tileloadend', () => { if (!tileOk++) emit('tiles', true); tileErr = 0; }); l.getSource().on('tileloaderror', () => { if (++tileErr === 12 && !navigator.onLine) emit('tiles', false); }); }

export const view = new View({ center: S.view?.c || [3920000, 4720000], zoom: S.view?.z || 6, maxZoom: 23, minZoom: 3, enableRotation: false, smoothExtentConstraint: true });
const sketchSrc = new VectorSource({ wrapX: false }), selSrc = new VectorSource({ wrapX: false }), gpsSrc = new VectorSource({ wrapX: false });
const sketchLayer = new VectorLayer({ source: sketchSrc, zIndex: 30, updateWhileInteracting: true, updateWhileAnimating: true, style: f => f.sty });
const selLayer = new VectorLayer({ source: selSrc, zIndex: 20, updateWhileInteracting: true, updateWhileAnimating: true, style: f => f.sty });
const gpsLayer = new VectorLayer({ source: gpsSrc, zIndex: 40, updateWhileInteracting: true, updateWhileAnimating: true, style: f => f.sty });

export const map = new OlMap({
  target: 'map', view, controls: [new Attribution({ collapsible: false })], pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
  interactions: defaults({ altShiftDragRotate: false, pinchRotate: false, doubleClickZoom: false }),
  layers: [sat, roads, places, osm, custom, selLayer, sketchLayer, gpsLayer], moveTolerance: 4,
});

// --- Veri katmanları
on('datasets', () => {
  const want = new Set(S.datasets);
  for (const l of map.getLayers().getArray().slice()) if (l.ds && !want.has(l.ds)) map.removeLayer(l);
  for (const d of S.datasets) if (!d.layer) attach(d); else if (!map.getLayers().getArray().includes(d.layer)) map.addLayer(d.layer);
  S.datasets.forEach((d, i) => { d.layer.setZIndex(d.kind === 'draw' ? 15 : 1 + i * .01); d.layer.setVisible(d.visible); });
});
export function attach(d) {
  const big = d.src.getFeatures().length > 2500;
  const o = { source: d.src, style: (f, r) => styleOf(d, f, r), declutter: `d${d.id}` };
  if (big) o.declutter = false;
  d.big = big;
  Object.defineProperty(d, 'layer', { value: big ? new VectorImageLayer({ ...o, imageRatio: 1.4 }) : new VectorLayer(o), enumerable: false, writable: true, configurable: true });
  d.layer.ds = d; map.addLayer(d.layer);
}

const cache = new Map(), memo = (k, f) => { let s = cache.get(k); if (!s) cache.set(k, s = f()); return s; };
const dark = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return v[0] * .3 + v[1] * .59 + v[2] * .11 < 40; };
const light = c => /^#(f[0-9a-f]){3}$/i.test(c);
/** Uyduda siyah, boş zeminde beyaz çizgi görünmez; ikisi de okunur renge döner. */
export const visColor = c => { const pale = S.base === 'bos' || S.base === 'sokak'; return pale && light(c) ? '#000000' : !pale && dark(c) ? '#ffffff' : c; };
const halo = () => S.base === 'bos' || S.base === 'sokak' ? 'rgba(255,255,255,.75)' : 'rgba(0,0,0,.55)';
const hexA = (c, a) => c + Math.round(a * 255).toString(16).padStart(2, '0');
const lineSt = c => memo('l' + c, () => [new Style({ stroke: new Stroke({ color: halo(), width: 4.6 }) }), new Style({ stroke: new Stroke({ color: c, width: 2.2 }) })]);
const thinSt = c => memo('t' + c, () => [new Style({ stroke: new Stroke({ color: c, width: 1.6 }) })]);
const polySt = c => memo('p' + c, () => [new Style({ stroke: new Stroke({ color: halo(), width: 4.6 }) }), new Style({ stroke: new Stroke({ color: c, width: 2.2 }), fill: new Fill({ color: hexA(c, .1) }) })]);
const ptSt = c => memo('d' + c, () => [new Style({ image: new Circle({ declutterMode: 'none', radius: 5, fill: new Fill({ color: c }), stroke: new Stroke({ color: light(c) ? '#000' : '#fff', width: 1.6 }) }) })]);
const cross = c => memo('x' + c, () => [new Style({ image: new RegularShape({ declutterMode: 'none', points: 4, radius: 5, radius2: 0, stroke: new Stroke({ color: c, width: 1.6 }) }) })]);
const label = (text, c, o = {}) => new Text({ text, font: `${o.w || 650} ${o.px || 14}px ${FONT}`, fill: new Fill({ color: c }), stroke: new Stroke({ color: S.base === 'bos' || S.base === 'sokak' ? '#fff' : '#000', width: 3.2 }), overflow: true, ...o });
const cosLat = y => 1 / Math.cosh(y / 6378137);

function styleOf(d, f, res) {
  const s = d.subs[f.get('lay')];
  if (s && !s.on) return null;
  if (S.hide === f) return null;
  const c = visColor(f.get('color') || s?.color || '#ffffff'), g = f.getGeometry(), t = g.getType(), txt = f.get('txt');
  if (txt) {
    const px = txt.h / res / cosLat(g.getFlatCoordinates()[1]);
    if (px < 6.5) return null;
    const k = Math.min(48, Math.round(px)), a = txt.a || 0;
    const ax = a > 9 ? (a - 10) % 3 : (a - 1) % 3, ay = a > 9 ? Math.floor((a - 10) / 3) : a ? 2 - Math.floor((a - 1) / 3) : 0;
    const key = `x${k}|${c}|${txt.r.toFixed(3)}|${a}`, st = f.sty || (f.sty = {});
    if (st.k !== key) { st.k = key; st.s = new Style({ text: label(f.get('name'), c, { px: k, w: 500, textAlign: ['left', 'center', 'right'][Math.max(0, ax)], textBaseline: ['alphabetic', 'middle', 'top'][ay] || 'alphabetic', rotation: -txt.r, rotateWithView: true, justify: 'left' }), zIndex: 2 }); st.s.getText().setDeclutterMode?.('none'); }
    return st.s;
  }
  const poly = t === 'Polygon' || t === 'MultiPolygon', pt = t === 'Point' || t === 'MultiPoint';
  const base = pt ? (f.get('sym') ? cross(c) : ptSt(c)) : d.big || f.get('sym') ? thinSt(c) : poly ? polySt(c) : lineSt(c);
  if (d.big && res > .6) return base;
  const name = S.labels.name && !f.get('noLabel') ? f.get('name') : '';
  let show = false, area = '';
  if (pt) show = !!name && res < 3;
  else {
    const e = g.getExtent(), w = Math.max(e[2] - e[0], e[3] - e[1]) / res;
    show = w > 46;
    if (poly && S.labels.area && w > 90 && (d.kind === 'draw' || name)) area = fmtArea((f.ms ||= measure(t, g.getCoordinates(), S.crs)).area);
  }
  const out = show && (name || area) ? [...base, lab(f, [name, area].filter(Boolean).join('\n'), c, pt, poly)] : base;
  return S.labels.edge && d.kind === 'draw' && !pt ? [...out, ...edges(f, res)] : out;
}
function lab(f, text, c, pt, poly) {
  const k = text + c + S.base;
  if (f.lk === k) return f.ls;
  f.lk = k;
  const ink = S.base === 'bos' || S.base === 'sokak' ? '#000000' : '#ffffff';
  return f.ls = new Style({ geometry: poly && f.getGeometry().getType() === 'Polygon' ? f.getGeometry().getInteriorPoint() : undefined, text: label(text, ink, pt ? { offsetX: 9, offsetY: -9, textAlign: 'left' } : poly ? {} : { placement: 'line', textBaseline: 'bottom', offsetY: -5 }) });
}
/** Kenar uzunlukları */
function edges(f, res) {
  const g = f.getGeometry(), o = [];
  eachPath(g, (p, closed) => { for (let i = 0; i + 1 < p.length + (closed ? 1 : 0) && i < 200; i++) { const s = edgeLabel(p[i], p[(i + 1) % p.length], res); if (s) o.push(s); } });
  return o;
}
export function edgeLabel(a, b, res, color = '#ffffff') {
  if (dist(a, b) / res < 44) return null;
  const pl = planeFor(S.crs, mercToLL(a)[0]), L = dist(fromMap(pl, a), fromMap(pl, b));
  return new Style({ geometry: new LineString([a.slice(0, 2), b.slice(0, 2)]), text: label(fmtLen(L).replace(' m', ''), S.base === 'bos' || S.base === 'sokak' ? '#000' : color, { px: 13, w: 600, placement: 'line', textBaseline: 'bottom', offsetY: -5 }), zIndex: 5 });
}
export const refresh = () => { cache.clear(); S.datasets.forEach(d => d.src.getFeatures().forEach(f => { f.ms = f.lk = f.sty = null; })); S.datasets.forEach(d => d.src.changed()); };
export const redraw = () => S.datasets.forEach(d => { d.layer?.setVisible(d.visible); d.src.changed(); });

/** Bütün parçaları gezer: cb(köşeler[], kapalı, yol) */
export function eachPath(g, cb) {
  const t = g.getType(), c = g.getCoordinates();
  if (t === 'Point') cb([c], false, []);
  else if (t === 'MultiPoint' || t === 'LineString') cb(c, false, []);
  else if (t === 'MultiLineString') c.forEach((l, i) => cb(l, false, [i]));
  else if (t === 'Polygon') c.forEach((r, i) => cb(openRing(r), true, [i]));
  else if (t === 'MultiPolygon') c.forEach((p, j) => p.forEach((r, i) => cb(openRing(r), true, [j, i])));
}

// --- Seçim ve taslak görünümü
const white = (r, num) => new Style({ image: new RegularShape({ points: 4, angle: Math.PI / 4, radius: r, fill: new Fill({ color: '#fff' }), stroke: new Stroke({ color: '#000', width: 1.4 }) }), text: num ? label(num, '#fff', { px: 13, offsetX: 9, offsetY: -9, textAlign: 'left' }) : undefined, zIndex: 9 });
export const vertexStyle = white;
export const fg = (geom, sty) => { const f = new Feature(geom); f.sty = sty; return f; };
export function drawSelection(f, held) {
  selSrc.clear();
  if (!f) return;
  const g = f.getGeometry(), res = view.getResolution(), out = [], t = g.getType();
  if (f.get('txt') || t === 'Point') out.push(fg(g, new Style({ image: new Circle({ radius: 11, stroke: new Stroke({ color: '#ffd400', width: 3 }) }) })), fg(g, new Style({ image: new Circle({ radius: 13, stroke: new Stroke({ color: '#000', width: 1 }) }) })));
  else {
    out.push(fg(g, [new Style({ stroke: new Stroke({ color: 'rgba(0,0,0,.65)', width: 7 }) }), new Style({ stroke: new Stroke({ color: '#ffd400', width: 3.4 }), fill: new Fill({ color: 'rgba(255,212,0,.12)' }) })]));
    let n = 0;
    eachPath(g, (p, closed) => {
      if (p.length > 300) return;
      const e = boundingExtent(p), sp = Math.max(e[2] - e[0], e[3] - e[1]) / res / Math.sqrt(p.length);
      p.forEach((c, i) => {
        n++;
        if (sp > 7) out.push(fg(new Point(c.slice(0, 2)), white(6, sp > 22 ? String(n) : '')));
        if (!held && (i + 1 < p.length || closed)) { const s = edgeLabel(c, p[(i + 1) % p.length], res, '#ffd400'); if (s) out.push(fg(s.getGeometry(), s)); }
      });
    });
  }
  selSrc.addFeatures(out);
}
/** Çizim sürerken jalon gibi kırmızı beyaz şerit */
const jalon = [new Style({ stroke: new Stroke({ color: 'rgba(0,0,0,.7)', width: 7.5, lineCap: 'butt' }) }), new Style({ stroke: new Stroke({ color: '#fff', width: 5, lineCap: 'butt' }) }), new Style({ stroke: new Stroke({ color: '#e0121b', width: 5, lineCap: 'butt', lineDash: [12, 12] }) })];
const rubber = [new Style({ stroke: new Stroke({ color: 'rgba(0,0,0,.6)', width: 4 }) }), new Style({ stroke: new Stroke({ color: '#fff', width: 1.8, lineDash: [6, 6] }) })];
export function drawSketch(o) {
  sketchSrc.clear();
  if (!o) return;
  const fs = [], res = view.getResolution(), c2 = c => c.slice(0, 2);
  if (o.fill && o.fill.length > 2) fs.push(fg(new Polygon([[...o.fill, o.fill[0]].map(c2)]), new Style({ fill: new Fill({ color: 'rgba(224,18,27,.16)' }) })));
  for (const l of o.solid || []) if (l.length > 1) fs.push(fg(new LineString(l.map(c2)), jalon));
  for (const l of o.dash || []) if (l.length > 1) fs.push(fg(new LineString(l.map(c2)), rubber));
  for (const [a, b] of o.edges || []) { const s = edgeLabel(a, b, res); if (s) fs.push(fg(s.getGeometry(), s)); }
  (o.pts || []).forEach((c, i) => fs.push(fg(new Point(c2(c)), white(6.5, o.num === false ? '' : String(i + 1)))));
  sketchSrc.addFeatures(fs);
}
export function drawGps() {
  gpsSrc.clear();
  const g = S.gps; if (!g) return;
  const k = 1 / cosLat(g.c[1]);
  if (g.acc < 2000) gpsSrc.addFeature(fg(new CircleGeom(g.c, g.acc * k), new Style({ fill: new Fill({ color: 'rgba(20,110,255,.14)' }), stroke: new Stroke({ color: 'rgba(20,110,255,.7)', width: 1.2 }) })));
  gpsSrc.addFeature(fg(new Point(g.c), new Style({ image: new Circle({ radius: 8, fill: new Fill({ color: '#146eff' }), stroke: new Stroke({ color: '#fff', width: 3 }) }) })));
}

// --- Nişangâh (görünen alanın tam ortası)
let pads = [0, 0, 0, 0];
/** Panel boyu değişince görünen alanı yeniler. keep: nişangâhın gösterdiği koordinat yerinde kalır (harita kayar). */
export function layout(keep = !!document.body.dataset.mode || !document.body.classList.contains('ready')) {
  const H = window.innerHeight, sh = sheetOpen(), wide = window.innerWidth >= 820;
  const el = sh ? sh.el : $('dock');   // offset ölçüleri açılış canlandırmasından etkilenmez
  const top = $('strip').offsetHeight;
  const b = wide && sh ? 0 : Math.max(0, H - el.offsetTop), l = wide && sh ? el.offsetLeft + el.offsetWidth : 0;
  const next = [top, 0, Math.min(b, H - top - 60), l], at = view.getCenter();
  if (String(next) !== String(pads)) {   // aynı değeri yeniden vermek süren kaydırmayı keser
    const going = view.getAnimating() && move;
    keep ||= next[0] !== pads[0];   // üst şerit yazı tipi yüklenince büyür
    pads = next; view.padding = pads;
    if (going) going(); else if (keep && at) view.setCenter(at);
  }
  document.documentElement.style.setProperty('--below', `${pads[2]}px`);
  const [x, y] = centerPx();
  $('cross').style.transform = `translate(${x}px,${y}px)`;
  emit('move');
}
export const centerPx = () => { const w = window.innerWidth, H = window.innerHeight; return [(pads[3] + w - pads[1]) / 2, (pads[0] + H - pads[2]) / 2]; };
export const center = () => view.getCenter();
/** Ekran noktasının koordinatı; son çizilen kareye değil görünümün o anki hâline göre */
const atPx = (px, py) => { const [x, y] = centerPx(), c = center(), r = view.getResolution(); return [c[0] + (px - x) * r, c[1] - (py - y) * r]; };
let move = null;   // süren kaydırma; panel boyu değişirse yeni ölçüyle baştan başlar
export const goTo = (c, zoom, ms = 260) => { zoom ||= view.getZoom(); move = () => glide(c, zoom, ms); move(); };
const glide = (c, zoom, ms) => { view.cancelAnimations(); view.animate({ center: c.slice(0, 2), zoom, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms }); };
export function fitExt(e, max = 20) { if (isEmpty(e) || !isFinite(e[0])) return; move = () => view.fit(e, { padding: [50, 62, 50, 46], maxZoom: max, duration: 250 }); move(); }
export function fitFeatures(fs, max) {
  const e = robustExtent(fs); if (e) fitExt(e, max);
}
/** Çizimlerde (0,0) gibi kopuk öğeler olur; ortancadan 60 km'den uzak olanlar sığdırmada sayılmaz. */
export function robustExtent(fs) {
  if (!fs.length) return null;
  const m = median(fs), e = createEmpty();
  for (const f of fs) { const x = f.getGeometry().getExtent(); if (Math.abs(x[0] - m[0]) < 8e4 && Math.abs(x[1] - m[1]) < 8e4 && Math.abs(x[2] - m[0]) < 8e4) extend(e, x); }
  return isEmpty(e) ? fs[0].getGeometry().getExtent() : e;
}
const median = fs => { const n = Math.ceil(fs.length / 4000), a = fs.filter((_, i) => i % n === 0).map(f => f.getGeometry().getExtent()); const q = k => a.map(e => e[k]).sort((x, y) => x - y)[a.length >> 1]; return [q(0), q(1)]; };
export const ensureVisible = f => showExt(f.getGeometry().getExtent());
/** Kapsam görünen alana sığmıyorsa oraya gider. tight: çok küçük kaldıysa, mid: ortadan uzaksa da gider */
export function showExt(e, tight, mid) {
  const a = atPx(pads[3], window.innerHeight - pads[2]), b = atPx(window.innerWidth, pads[0]);
  const pad = 24 * view.getResolution(), v = [a[0] + pad, a[1] + pad, b[0] - pad, b[1] - pad];
  const small = tight && Math.max((e[2] - e[0]) / (v[2] - v[0]), (e[3] - e[1]) / (v[3] - v[1])) < .22 && view.getZoom() < 20.5;
  const c = center(), far = mid && (Math.abs((e[0] + e[2]) / 2 - c[0]) > (v[2] - v[0]) * .2 || Math.abs((e[1] + e[3]) / 2 - c[1]) > (v[3] - v[1]) * .2);
  if (small || far || !containsExtent(v, e)) { if (e[0] === e[2] && e[1] === e[3]) goTo(e); else fitExt(e, tight ? 21 : Math.max(view.getZoom(), 15)); }
}

// --- Yakalama: önce köşe, sonra kenar
export function snapAt(c, { skip, extra } = {}) {
  const res = view.getResolution();
  let vd = 18 * res, v = null, ed = 11 * res, e = null;
  const walk = (p, closed) => {
    for (let i = 0; i < p.length; i++) {
      const d = dist(p[i], c); if (d < vd) { vd = d; v = p[i]; }
      if (i + 1 < p.length || (closed && p.length > 2)) { const q = nearestOnSeg(c, p[i], p[(i + 1) % p.length]), k = dist(q, c); if (k < ed) { ed = k; e = q; } }
    }
  };
  if (S.snap) near(c, 18 * res, f => { if (f !== skip && !f.get('txt')) eachPath(f.getGeometry(), (p, cl) => walk(p, cl)); });
  for (const p of extra || []) { const d = dist(p, c); if (d < vd) { vd = d; v = p; } }
  return v ? { c: v, kind: 'kose' } : e ? { c: e, kind: 'kenar' } : { c, kind: null };
}
function near(c, r, cb) {
  const ext = [c[0] - r, c[1] - r, c[0] + r, c[1] + r];
  for (const d of S.datasets) if (d.visible) d.src.forEachFeatureInExtent(ext, f => { if (shown(f)) cb(f); });
}
/** Adı olmayan alanın içindeki yazı (CAD çizimlerinde ada/parsel no ayrı bir yazıdır) */
export function nameOf(f) {
  const nm = f.get('name'), g = f.getGeometry();
  if (nm || !/Polygon/.test(g.getType()) || !f.ds) return nm || '';
  const t = [];
  f.ds.src.forEachFeatureInExtent(g.getExtent(), x => { if (x.get('txt') && x.get('name') && g.intersectsCoordinate(x.getGeometry().getCoordinates())) t.push(x.get('name').split('\n')[0].trim()); });
  if (t.length > 12) return '';
  return t.find(x => /^\d+\s*[\/-]\s*\d+$/.test(x)) || t.find(x => /^\d+$/.test(x)) || t[0] || '';
}
/** Dokunulan öğe: nokta > çizgi/kenar > kendi çizdiğim alan > en küçük alan. Seçili öğeye yeniden dokununca altındaki gelir. */
export function hit(c) {
  const res = view.getResolution(), r = 20 * res, found = [];
  near(c, r, f => {
    const g = f.getGeometry(), t = g.getType();
    let s;
    if (f.get('txt')) { const e = g.getCoordinates(); s = dist(e, c) < r ? 1e17 + dist(e, c) : 1e18; }
    else if (/Point/.test(t)) { const d = dist(g.getClosestPoint(c), c); s = d < r ? d / res : 1e18; }
    else {
      const d = dist(g.getClosestPoint(c), c);
      if (/Polygon/.test(t)) s = g.intersectsCoordinate(c) ? (f.ds.kind === 'draw' ? 1e6 : 1e12) + g.getArea() / 1e3 : 1e18; else s = d < r * .7 ? 1e3 + d / res : 1e18;
      if (/Polygon/.test(t) && s === 1e18) { let m = 1e18; eachPath(g, (p, cl) => { for (let i = 0; i < p.length; i++) m = Math.min(m, dist(nearestOnSeg(c, p[i], p[(i + 1) % p.length]), c)); }); if (m < r * .6) s = 2e3 + m / res; }
    }
    if (s < 1e18) found.push([s, f]);
  });
  found.sort((a, b) => a[0] - b[0]);
  return found.length ? found[(found.findIndex(x => x[1] === S.sel) + 1) % found.length][1] : null;
}

// Merkez hareketini kare başına bir kez duyur
let q = false;
const tick = () => { if (!q) { q = true; requestAnimationFrame(() => { q = false; emit('move'); }); } };
view.on(['change:center', 'change:resolution'], tick);
map.on('moveend', () => {
  S.view = { c: view.getCenter(), z: view.getZoom() }; savePrefs();
  if (S.autoZone && view.getZoom() > 7) {
    const lon = mercToLL(view.getCenter())[0], z = CRS[S.crs];
    if (z.epsg >= 5253 && z.epsg <= 5259 && Math.abs(lon - z.dom) > 1.6 && zoneFor(lon) !== S.crs) { S.crs = zoneFor(lon); emit('crs'); }
  }
  emit('moveend');
});
/** Ölçek çubuğu: zemindeki yuvarlak uzunluk */
export function scale() {
  const m = view.getResolution() * cosLat(view.getCenter()[1]), t = 92 * m, p = 10 ** Math.floor(Math.log10(t)), k = [5, 2, 1].find(k => k * p <= t) * p;
  return { px: k / m, label: k >= 1000 ? `${k / 1000} km` : k >= 1 ? `${k} m` : `${Math.round(k * 100)} cm` };
}
