// GML 2 / 3.x. Şemadan bağımsız: hangi uygulama şeması olursa olsun geometriyi ve öznitelikleri toplar.
import { parseXml, kid, kids, all, text } from './xml.js';
import { parseSrs, inTurkey } from '../crs.js';
import { closeRing, arc } from '../geo.js';

const GEOM = new Set(['Point', 'LineString', 'LinearRing', 'Polygon', 'Curve', 'CompositeCurve', 'OrientableCurve', 'Surface', 'PolyhedralSurface', 'CompositeSurface', 'OrientableSurface', 'Solid', 'MultiPoint', 'MultiLineString', 'MultiCurve', 'MultiPolygon', 'MultiSurface', 'MultiSolid', 'MultiGeometry', 'GeometryCollection', 'Triangle', 'Rectangle']);
const isGml = el => /opengis\.net\/gml/.test(el.namespaceURI || '') || el.prefix === 'gml' || !el.namespaceURI;

export function readGml(buf) {
  const doc = parseXml(buf), out = [], srsSeen = {}, warn = [];
  let defSrs = null;
  for (const e of all(doc, 'Envelope')) if (e.getAttribute('srsName')) { defSrs = e.getAttribute('srsName'); break; }
  if (!defSrs) for (const e of doc.getElementsByTagName('*')) if (e.getAttribute('srsName')) { defSrs = e.getAttribute('srsName'); break; }
  const srsOf = el => { for (let e = el; e && e.getAttribute; e = e.parentElement) if (e.getAttribute('srsName')) return e.getAttribute('srsName'); return defSrs; };
  const dimOf = el => { for (let e = el; e && e.getAttribute; e = e.parentElement) { const d = +(e.getAttribute('srsDimension') || e.getAttribute('dimension')); if (d) return d; } return 0; };

  const positions = el => {
    const pl = kid(el, 'posList');
    if (pl) {
      const v = text(pl).split(/[\s,]+/).map(Number), d = dimOf(pl) || (v.length % 2 ? 3 : 2), o = [];
      for (let i = 0; i + d <= v.length; i += d) o.push(v.slice(i, i + d));
      return o;
    }
    const ps = [];
    for (const c of el.children) {
      if (c.localName === 'pos') ps.push(text(c).split(/[\s,]+/).map(Number));
      else if (c.localName === 'pointProperty' || c.localName === 'pointRep') ps.push(...positions(c.firstElementChild || c));
      else if (c.localName === 'coord') ps.push(['X', 'Y', 'Z'].map(k => kid(c, k)).filter(Boolean).map(e => +text(e)));
    }
    if (ps.length) return ps;
    const co = kid(el, 'coordinates');
    if (co) {
      const cs = co.getAttribute('cs') || ',', ts = co.getAttribute('ts') || ' ', dec = co.getAttribute('decimal') || '.';
      return text(co).split(ts === ' ' ? /\s+/ : ts).filter(Boolean).map(t => t.trim().split(cs).map(n => +(dec === '.' ? n : n.replace(dec, '.'))));
    }
    return [];
  };
  const centre = (a, b, c) => {
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 1e-9) return null;
    const s = p => p[0] * p[0] + p[1] * p[1];
    return [(s(a) * (b[1] - c[1]) + s(b) * (c[1] - a[1]) + s(c) * (a[1] - b[1])) / d, (s(a) * (c[0] - b[0]) + s(b) * (a[0] - c[0]) + s(c) * (b[0] - a[0])) / d];
  };
  const arc3 = (a, b, c, full) => {
    // Büyük koordinatlarda hassasiyet için ilk noktaya göre yerel çalış
    const L = p => [p[0] - a[0], p[1] - a[1]], m = centre(L(a), L(b), L(c));
    if (!m) return [a, b, c];
    m[0] += a[0]; m[1] += a[1];
    const r = Math.hypot(a[0] - m[0], a[1] - m[1]), A = p => Math.atan2(p[1] - m[1], p[0] - m[0]);
    if (full) return arc(m[0], m[1], r, A(a), A(a) + 2 * Math.PI);
    const ccw = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    const o = ccw ? arc(m[0], m[1], r, A(a), A(c)) : arc(m[0], m[1], r, A(c), A(a)).reverse();
    o[0] = a; o[o.length - 1] = c;
    return o;
  };
  const curve = el => {
    const k = el.localName;
    if (k === 'LineString' || k === 'LinearRing' || k === 'LineStringSegment') return positions(el);
    if (k === 'Arc' || k === 'ArcString') { const p = positions(el), o = []; for (let i = 0; i + 2 < p.length; i += 2) o.push(...arc3(p[i], p[i + 1], p[i + 2]).slice(i ? 1 : 0)); return o; }
    if (k === 'Circle') { const p = positions(el); return p.length === 3 ? arc3(...p, true) : p; }
    if (k === 'ArcByCenterPoint' || k === 'CircleByCenterPoint') {
      const c = positions(el)[0], r = +text(kid(el, 'radius')), a = +text(kid(el, 'startAngle')) || 0, b = kid(el, 'endAngle') ? +text(kid(el, 'endAngle')) : 360;
      return c && r ? arc(c[0], c[1], r, a * Math.PI / 180, b * Math.PI / 180) : [];
    }
    const o = [];
    for (const c of el.children) { const p = curve(c); if (p.length) o.push(...(o.length ? p.slice(1) : p)); }
    if (el.localName === 'OrientableCurve' && el.getAttribute('orientation') === '-') o.reverse();
    return o;
  };
  const ring = el => closeRing(curve(el));
  const g = () => ({ Point: [], LineString: [], Polygon: [] });
  const collect = (el, acc) => {
    const k = el.localName;
    if (k === 'Point') { const p = positions(el)[0]; if (p) acc.Point.push(p); }
    else if (k === 'LineString' || k === 'Curve' || k === 'CompositeCurve' || k === 'OrientableCurve') { const p = curve(el); if (p.length > 1) acc.LineString.push(p); }
    else if (k === 'LinearRing') { const p = ring(el); if (p.length > 3) acc.Polygon.push([p]); }
    else if (k === 'Polygon' || k === 'PolygonPatch' || k === 'Triangle' || k === 'Rectangle') {
      const r = [...kids(el, 'exterior'), ...kids(el, 'outerBoundaryIs'), ...kids(el, 'interior'), ...kids(el, 'innerBoundaryIs')].map(b => ring(b.firstElementChild || b)).filter(p => p.length > 3);
      if (r.length) acc.Polygon.push(r);
    } else for (const c of el.children) collect(c, acc);
    return acc;
  };

  // En dıştaki geometri öğeleri; sınır kutusu (boundedBy) hariç
  const tops = [];
  (function walk(el) {
    for (const c of el.children) {
      if (c.localName === 'boundedBy') continue;
      if (GEOM.has(c.localName) && isGml(c)) tops.push(c); else walk(c);
    }
  })(doc.documentElement.parentNode || doc);

  const feats = new Map();
  const featureOf = geomEl => {
    const chain = [];
    for (let e = geomEl.parentElement; e; e = e.parentElement) chain.push(e);
    const i = chain.findIndex(e => /^(featureMembers?|member|cityObjectMember|additionalObjects)$/.test(e.localName));
    return i > 0 ? chain[i - 1] : chain[1] || chain[0] || geomEl;
  };
  const NAMES = /^(name|ad|adi|adı|isim|label|etiket|parselno|parsel_no|parsel|nokta_?(no|adi)|ada_?parsel)$/i;
  for (const t of tops) {
    const fe = featureOf(t);
    let info = feats.get(fe);
    if (!info) {
      const props = {};
      (function leaf(el, d) {
        for (const c of el.children) {
          if (GEOM.has(c.localName) || c.localName === 'boundedBy') continue;
          if (!c.children.length) { const v = text(c); if (v && !(c.localName in props)) props[c.localName] = v; }
          else if (d < 6) leaf(c, d + 1);
        }
      })(fe, 0);
      let name = '';
      const ada = Object.keys(props).find(k => /^ada(_?no)?$/i.test(k)), par = Object.keys(props).find(k => /^parsel(_?no)?$/i.test(k));
      if (ada && par) name = `${props[ada]}/${props[par]}`;
      else { const k = Object.keys(props).find(k => NAMES.test(k)); if (k) name = props[k]; }
      feats.set(fe, info = { name, props, layer: fe.localName });
    }
    const srs = srsOf(t), p = parseSrs(srs), acc = collect(t, g());
    const key = p?.code || srs || '';
    (srsSeen[key] ||= { p, n: 0 }).n++;
    for (const k in acc) if (acc[k].length) out.push({ ...info, props: { ...info.props }, type: acc[k].length > 1 ? 'Multi' + k : k, coords: acc[k].length > 1 ? acc[k] : acc[k][0], srs: p });
  }
  // Eksen sırası: düzlem koordinatlarda büyüklükten kesin anlaşılır, coğrafide srsName biçimine bakılır.
  const flip = c => { if (typeof c[0] === 'number') { const t = c[0]; c[0] = c[1]; c[1] = t; } else c.forEach(flip); };
  const firstPt = c => { while (Array.isArray(c[0])) c = c[0]; return c; };
  for (const f of out) {
    const [a, b] = firstPt(f.coords);
    let sw;
    if (Math.abs(a) <= 180 && Math.abs(b) <= 180) {
      const asIs = inTurkey([a, b]), rev = inTurkey([b, a]);
      sw = asIs !== rev ? rev : !!f.srs?.strict;
    } else sw = a > 3.8e6 && a < 4.8e6 && !(b > 3.8e6 && b < 4.8e6);
    if (sw) flip(f.coords);
    dropZeroZ(f.coords);
  }
  const main = Object.values(srsSeen).sort((a, b) => b.n - a.n)[0]?.p;
  const codes = Object.keys(srsSeen).filter(k => k.startsWith('EPSG'));
  if (codes.length > 1) for (const f of out) f.crs = f.srs?.code || main?.code;
  if (main && !main.code) warn.push(`Dosyadaki sistem (${main.raw}) tanınmadı. Aşağıdan doğru sistemi seçin.`);
  return { format: 'GML', crs: main?.code || null, sure: !!main?.code, features: out, warnings: warn };
}
function dropZeroZ(c) { if (typeof c[0] === 'number') { if (c.length > 2) { if (!c[2] || !isFinite(c[2])) c.length = 2; else c.length = 3; } } else c.forEach(dropZeroZ); }
