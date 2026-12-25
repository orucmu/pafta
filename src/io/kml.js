import { parseXml, kid, kids, all, text, stripHtml } from './xml.js';
import { unzipSync } from 'fflate';

const coords = s => s.trim().replace(/\s*,\s*/g, ',').split(/\s+/).map(t => t.split(',').map(Number)).filter(c => c.length > 1 && isFinite(c[0]) && isFinite(c[1])).map(c => c[2] ? c.slice(0, 3) : c.slice(0, 2));
const color = s => { const m = /^#?([0-9a-f]{8})$/i.exec((s || '').trim()); return m ? '#' + m[1].slice(6, 8) + m[1].slice(4, 6) + m[1].slice(2, 4) : null; };

export function readKmz(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: f => /\.kml$/i.test(f.name) });
  const n = Object.keys(z).sort((a, b) => a.length - b.length)[0];
  if (!n) throw new Error('KMZ içinde KML bulunamadı.');
  const u = z[n];
  return readKml(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength));
}

export function readKml(buf) {
  const doc = parseXml(buf), styles = {}, maps = {}, out = [], warn = [];
  const styleOf = el => {
    const c = kid(el, 'LineStyle') && color(text(kid(kid(el, 'LineStyle'), 'color')));
    const p = kid(el, 'PolyStyle') && color(text(kid(kid(el, 'PolyStyle'), 'color')));
    const i = kid(el, 'IconStyle') && color(text(kid(kid(el, 'IconStyle'), 'color')));
    return { line: c || p, icon: i };
  };
  for (const s of all(doc, 'Style')) if (s.getAttribute('id')) styles[s.getAttribute('id')] = styleOf(s);
  for (const s of all(doc, 'StyleMap')) {
    const p = kids(s, 'Pair').find(p => text(kid(p, 'key')) === 'normal');
    if (p) maps[s.getAttribute('id')] = text(kid(p, 'styleUrl')).split('#').pop();
  }
  const folder = pm => {
    const o = [];
    for (let e = pm.parentElement; e; e = e.parentElement) if (e.localName === 'Folder') { const n = text(kid(e, 'name')); if (n) o.unshift(n); }
    return o.join(' / ');
  };
  for (const pm of all(doc, 'Placemark')) {
    const props = {}, name = text(kid(pm, 'name'));
    const ed = kid(pm, 'ExtendedData');
    if (ed) {
      for (const d of kids(ed, 'Data')) { const v = text(kid(d, 'value')); if (v) props[text(kid(d, 'displayName')) || d.getAttribute('name')] = v; }
      for (const sd of all(ed, 'SimpleData')) if (text(sd)) props[sd.getAttribute('name')] = text(sd);
    }
    const desc = text(kid(pm, 'description')), note = desc ? stripHtml(desc) : '';
    const url = text(kid(pm, 'styleUrl')).split('#').pop(), inl = kid(pm, 'Style');
    const st = (inl && styleOf(inl)) || styles[url] || styles[maps[url]] || {};
    const base = { name, note, props, layer: folder(pm) || 'KML' };
    const g = { Point: [], LineString: [], Polygon: [] };
    const walk = el => {
      for (const c of el.children) {
        const k = c.localName;
        if (k === 'Point') { const p = coords(text(kid(c, 'coordinates'))); if (p[0]) g.Point.push(p[0]); }
        else if (k === 'LineString') { const p = coords(text(kid(c, 'coordinates'))); if (p.length > 1) g.LineString.push(p); }
        else if (k === 'LinearRing') { const p = coords(text(kid(c, 'coordinates'))); if (p.length > 2) g.Polygon.push([p]); }
        else if (k === 'Polygon') {
          const r = [...kids(c, 'outerBoundaryIs'), ...kids(c, 'innerBoundaryIs')].map(b => coords(text(all(b, 'coordinates')[0]))).filter(p => p.length > 2);
          if (r.length) g.Polygon.push(r);
        } else if (k === 'Track') { const p = kids(c, 'coord').map(e => text(e).split(/\s+/).map(Number)); if (p.length > 1) g.LineString.push(p); }
        else if (k === 'MultiGeometry' || k === 'MultiTrack') walk(c);
      }
    };
    walk(pm);
    for (const t in g) if (g[t].length) out.push({ ...base, color: t === 'Point' ? st.icon : st.line, type: g[t].length > 1 ? 'Multi' + t : t, coords: g[t].length > 1 ? g[t] : g[t][0] });
  }
  if (all(doc, 'GroundOverlay').length) warn.push('Dosyadaki resim katmanları alınmadı.');
  if (!out.length && all(doc, 'NetworkLink').length) throw new Error('Bu KML yalnızca internet bağlantısı içeriyor, çizim yok.');
  return { format: 'KML', crs: 'EPSG:4326', sure: true, features: out, warnings: warn };
}
