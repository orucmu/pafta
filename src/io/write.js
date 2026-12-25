// Dışa aktarma. Girdi: harita (3857) koordinatlı öğeler + hedef sistem.
import { zipSync, strToU8 } from 'fflate';
import { CRS, fromMap, crsLabel } from '../crs.js';
import { openRing, measure } from '../geo.js';
import { nearestAci } from './cad.js';

export const FORMATS = {
  kml: { label: 'KML', hint: 'Google Earth, Netcad, telefon haritaları', mime: 'application/vnd.google-earth.kml+xml', geo: true },
  kmz: { label: 'KMZ', hint: 'Sıkıştırılmış KML', mime: 'application/vnd.google-earth.kmz', geo: true },
  gml: { label: 'GML', hint: 'CBS yazılımları', mime: 'application/gml+xml' },
  dxf: { label: 'DXF', hint: 'Netcad, AutoCAD ve tüm CAD yazılımları', mime: 'image/vnd.dxf' },
  dwg: { label: 'DWG', hint: 'AutoCAD 2000 ve sonrası', mime: 'image/vnd.dwg' },
  txt: { label: 'Koordinat listesi', hint: 'Nokta no, Y, X, Z (.txt)', mime: 'text/plain' },
  geojson: { label: 'GeoJSON', hint: 'QGIS ve web haritaları', mime: 'application/geo+json', geo: true },
};
const X = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const deep = (c, f) => typeof c[0] === 'number' ? f(c) : c.map(x => deep(x, f));
const r9 = c => { const o = [+c[0].toFixed(10), +c[1].toFixed(10)]; if (c[2]) o.push(+c[2].toFixed(3)); return o; };
const parts = f => f.type.startsWith('Multi') ? f.coords.map(c => ({ type: f.type.slice(5), coords: c })) : [f];
const m2 = v => v.toFixed(2);

export async function write(fmt, feats, { crs, title = 'Harita', names = true }) {
  const layers = [...new Map(feats.map(f => [f.layer, { name: f.layer, color: f.layerColor || '#ffffff' }])).values()];
  if (fmt === 'kml') return strToU8(kml(feats, layers, title, crs));
  if (fmt === 'kmz') return zipSync({ 'doc.kml': strToU8(kml(feats, layers, title, crs)) });
  if (fmt === 'geojson') return strToU8(geojson(feats, crs));
  if (fmt === 'gml') return strToU8(gml(feats, crs));
  if (fmt === 'txt') return strToU8(txt(feats, crs));
  const ents = cad(feats, crs, names), tab = cadLayers(layers);
  if (fmt === 'dxf') return dxf(ents, tab);
  if (fmt === 'dwg') return (await import('./dwg.js')).writeDwg(ents, tab);
}

const info = (f, crs) => {
  const o = {};
  if (/Polygon/.test(f.type)) { const m = measure(f.type, f.coords, crs); o['Alan (m²)'] = m2(m.area); o['Çevre (m)'] = m2(m.length); o['Ölçüm düzlemi'] = crsLabel(m.plane); }
  else if (/Line/.test(f.type)) { const m = measure(f.type, f.coords, crs); o['Uzunluk (m)'] = m2(m.length); }
  return o;
};

function kml(feats, layers, title, crs) {
  const kc = (h, a = 'ff') => a + h.slice(5, 7) + h.slice(3, 5) + h.slice(1, 3);
  const g = 'EPSG:4326', ll = c => r9(fromMap(g, c)).join(',');
  const style = c => `<Style><IconStyle><color>${kc(c)}</color><scale>0.8</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LineStyle><color>${kc(c)}</color><width>2</width></LineStyle><PolyStyle><color>${kc(c, '33')}</color></PolyStyle></Style>`;
  const geom = p => p.type === 'Point' ? `<Point><coordinates>${ll(p.coords)}</coordinates></Point>`
    : p.type === 'LineString' ? `<LineString><tessellate>1</tessellate><coordinates>${p.coords.map(ll).join(' ')}</coordinates></LineString>`
      : `<Polygon><tessellate>1</tessellate>${p.coords.map((r, i) => `<${i ? 'inner' : 'outer'}BoundaryIs><LinearRing><coordinates>${r.map(ll).join(' ')}</coordinates></LinearRing></${i ? 'inner' : 'outer'}BoundaryIs>`).join('')}</Polygon>`;
  const pm = f => {
    const ps = parts(f), d = { ...f.props, ...info(f, crs) };
    return `<Placemark><name>${X(f.name)}</name>${f.note ? `<description>${X(f.note)}</description>` : ''}${style(f.color || f.layerColor || '#ffffff')}${Object.keys(d).length ? `<ExtendedData>${Object.entries(d).map(([k, v]) => `<Data name="${X(k)}"><value>${X(v)}</value></Data>`).join('')}</ExtendedData>` : ''}${ps.length > 1 ? `<MultiGeometry>${ps.map(geom).join('')}</MultiGeometry>` : geom(ps[0])}</Placemark>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${X(title)}</name>\n${layers.map(l => `<Folder><name>${X(l.name)}</name>\n${feats.filter(f => f.layer === l.name).map(pm).join('\n')}\n</Folder>`).join('\n')}\n</Document></kml>`;
}

function geojson(feats, crs) {
  return JSON.stringify({ type: 'FeatureCollection', features: feats.map(f => ({ type: 'Feature', properties: { name: f.name || null, layer: f.layer, note: f.note || undefined, stroke: f.color || f.layerColor, ...f.props, ...info(f, crs) }, geometry: { type: f.type, coordinates: deep(f.coords, c => r9(fromMap('EPSG:4326', c))) } })) }, null, 1);
}

function gml(feats, crs) {
  // srsName "EPSG:n" biçimi: sıra sağa (Y), yukarı (X). QGIS/GDAL ve Netcad bu biçimi böyle okur.
  const geo = CRS[crs].kind === 'geo', srs = `srsName="${crs}"`;
  const P = c => { const q = fromMap(crs, c); return `${geo ? q[0].toFixed(10) : q[0].toFixed(4)} ${geo ? q[1].toFixed(10) : q[1].toFixed(4)}`; };
  let x0 = 1 / 0, y0 = 1 / 0, x1 = -1 / 0, y1 = -1 / 0, id = 0;
  const pts = c => { deep(c, p => { const q = fromMap(crs, p); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); return p; }); };
  feats.forEach(f => pts(f.coords));
  const pl = r => `<gml:posList srsDimension="2">${r.map(P).join(' ')}</gml:posList>`;
  const geom = (p, s, i) => p.type === 'Point' ? `<gml:Point ${s} gml:id="${i}"><gml:pos>${P(p.coords)}</gml:pos></gml:Point>`
    : p.type === 'LineString' ? `<gml:LineString ${s} gml:id="${i}">${pl(p.coords)}</gml:LineString>`
      : `<gml:Polygon ${s} gml:id="${i}">${p.coords.map((r, k) => `<gml:${k ? 'interior' : 'exterior'}><gml:LinearRing>${pl(r)}</gml:LinearRing></gml:${k ? 'interior' : 'exterior'}>`).join('')}</gml:Polygon>`;
  const T = { Point: 'Nokta', LineString: 'Cizgi', Polygon: 'Alan' }, MT = { Point: ['MultiPoint', 'pointMember'], LineString: ['MultiCurve', 'curveMember'], Polygon: ['MultiSurface', 'surfaceMember'] };
  const tag = k => { k = k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, ''); return /^[A-Za-z]/.test(k) ? k : 'a_' + k; };
  const body = feats.map(f => {
    const ps = parts(f), t = ps[0].type, i = 'o' + ++id, d = { ad: f.name, katman: f.layer, aciklama: f.note }, seen = new Set(['ad', 'katman', 'aciklama', 'geom']);
    for (const [k, v] of Object.entries({ ...f.props, ...info(f, crs) })) { let n = tag(k); while (seen.has(n)) n += '_'; seen.add(n); d[n] = v; }
    const g = ps.length > 1 ? `<gml:${MT[t][0]} ${srs} gml:id="${i}g">${ps.map((p, k) => `<gml:${MT[t][1]}>${geom(p, '', `${i}g${k}`)}</gml:${MT[t][1]}>`).join('')}</gml:${MT[t][0]}>` : geom(ps[0], srs, i + 'g');
    return `<gml:featureMember><h:${T[t]} gml:id="${i}"><h:geom>${g}</h:geom>${Object.entries(d).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `<h:${k}>${X(v)}</h:${k}>`).join('')}</h:${T[t]}></gml:featureMember>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gml:FeatureCollection xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:h="urn:pafta" gml:id="fc">\n<gml:boundedBy><gml:Envelope ${srs}><gml:lowerCorner>${x0} ${y0}</gml:lowerCorner><gml:upperCorner>${x1} ${y1}</gml:upperCorner></gml:Envelope></gml:boundedBy>\n${body}\n</gml:FeatureCollection>`;
}

function txt(feats, crs) {
  const geo = CRS[crs].kind === 'geo', o = [`# Koordinat sistemi: ${crsLabel(crs)} (${crs})`, `# ${geo ? 'Nokta no\tEnlem\tBoylam\tZ' : 'Nokta no\tY (sağa)\tX (yukarı)\tZ'}`];
  const F = (c, n) => { const q = fromMap(crs, c); return [n, ...(geo ? [q[1].toFixed(9), q[0].toFixed(9)] : [q[0].toFixed(3), q[1].toFixed(3)]), (c[2] || 0).toFixed(3)].join('\t'); };
  let n = 0;
  const clean = s => String(s).replace(/\s+/g, '_');
  for (const f of feats.filter(f => f.type === 'Point' && !f.txt)) o.push(F(f.coords, clean(f.name || ++n)));
  for (const f of feats.filter(f => /Line|Polygon/.test(f.type))) for (const p of parts(f)) for (const r of p.type === 'Polygon' ? p.coords.map(openRing) : [p.coords]) {
    o.push(`# ${f.name || (p.type === 'Polygon' ? 'Alan' : 'Çizgi')} (${f.layer})`);
    r.forEach((c, i) => o.push(F(c, i + 1)));
  }
  return o.join('\r\n') + '\r\n';
}

const cadLayers = layers => {
  const o = layers.map(l => ({ name: l.name, aci: nearestAci(l.color) }));
  if (!o.some(l => l.name === '0')) o.unshift({ name: '0', aci: 7 });
  return o;
};
function cad(feats, crs, names) {
  const C = CRS[crs].kind === 'geo' ? c => { const q = fromMap(crs, c); return q; } : c => fromMap(crs, c);
  const out = [];
  for (const f of feats) {
    const b = { layer: f.layer, color: f.color && f.color !== f.layerColor ? nearestAci(f.color) : null };
    if (f.txt) {
      const q = C(f.coords), { h, r = 0 } = f.txt;
      f.name.split('\n').forEach((s, i) => s.trim() && out.push({ ...b, kind: 'tx', pts: [[q[0] + Math.sin(r) * i * h * 1.6, q[1] - Math.cos(r) * i * h * 1.6]], text: s, h, rot: r }));
      continue;
    }
    for (const p of parts(f)) {
      if (p.type === 'Point') out.push({ ...b, kind: 'pt', pts: [C(p.coords)] });
      else if (p.type === 'LineString') out.push({ ...b, kind: 'pl', pts: p.coords.map(C) });
      else for (const r of p.coords) out.push({ ...b, kind: 'pl', closed: true, pts: openRing(r).map(C) });
    }
    if (names && f.name && !f.sym) {
      const q = f.label ? C(f.label) : C(parts(f)[0].coords.flat(3).length ? firstPt(f.coords) : f.coords);
      const h = f.type === 'Point' ? 1 : Math.min(8, Math.max(0.5, Math.sqrt(measure(f.type, f.coords, crs).area || 400) / 25));
      out.push({ ...b, kind: 'tx', pts: [f.type === 'Point' ? [q[0] + .6, q[1] + .6] : q], text: f.name, h });
    }
  }
  return out;
}
const firstPt = c => { while (Array.isArray(c[0])) c = c[0]; return c; };

function dxf(ents, layers) {
  // R12 (AC1009): Netcad, AutoCAD, Eghas ve eski yazılımların hepsinin açtığı en uyumlu biçim. Metinler Windows-1254.
  const o = [], w = (...a) => { for (let i = 0; i < a.length; i += 2) o.push(a[i], a[i + 1]); };
  const n = v => (Math.round(v * 1e6) / 1e6).toString(), L = s => s.replace(/[<>/\\":;?*|=`,]/g, '_').slice(0, 250) || '0';
  let x0 = 1 / 0, y0 = 1 / 0, x1 = -1 / 0, y1 = -1 / 0;
  for (const e of ents) for (const p of e.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  w(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$DWGCODEPAGE', 3, 'ANSI_1254', 9, '$INSBASE', 10, 0, 20, 0, 30, 0, 9, '$EXTMIN', 10, n(x0), 20, n(y0), 30, 0, 9, '$EXTMAX', 10, n(x1), 20, n(y1), 30, 0, 9, '$PDMODE', 70, 35, 9, '$PDSIZE', 40, '0.5', 0, 'ENDSEC');
  w(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, '0.0', 0, 'ENDTAB', 0, 'TABLE', 2, 'LAYER', 70, layers.length);
  for (const l of layers) w(0, 'LAYER', 2, L(l.name), 70, 0, 62, l.aci, 6, 'CONTINUOUS');
  w(0, 'ENDTAB', 0, 'TABLE', 2, 'STYLE', 70, 1, 0, 'STYLE', 2, 'STANDARD', 70, 0, 40, '0.0', 41, '1.0', 50, '0.0', 71, 0, 42, '2.5', 3, 'arial.ttf', 4, '', 0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  for (const e of ents) {
    const h = t => { w(0, t, 8, L(e.layer)); if (e.color) w(62, e.color); }, p = e.pts[0];
    if (e.kind === 'pt') { h('POINT'); w(10, n(p[0]), 20, n(p[1]), 30, n(p[2] || 0)); }
    else if (e.kind === 'tx') { h('TEXT'); w(10, n(p[0]), 20, n(p[1]), 30, 0, 40, n(e.h), 1, e.text); if (e.rot) w(50, n(e.rot * 180 / Math.PI)); }
    else {
      const d3 = e.pts.some(q => q[2]);
      h('POLYLINE'); w(66, 1, 10, 0, 20, 0, 30, 0, 70, (e.closed ? 1 : 0) + (d3 ? 8 : 0));
      for (const q of e.pts) { h('VERTEX'); w(10, n(q[0]), 20, n(q[1]), 30, n(q[2] || 0)); if (d3) w(70, 32); }
      w(0, 'SEQEND', 8, L(e.layer));
    }
  }
  w(0, 'ENDSEC', 0, 'EOF');
  return enc1254(o.join('\r\n') + '\r\n');
}
const T54 = { 'Ğ': 0xD0, 'İ': 0xDD, 'Ş': 0xDE, 'ğ': 0xF0, 'ı': 0xFD, 'ş': 0xFE, '–': 0x96, '—': 0x97, '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '€': 0x80, '…': 0x85 };
export function enc1254(s) {
  const o = [];
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (T54[ch]) o.push(T54[ch]);
    else if (c < 256 && ![0xD0, 0xDD, 0xDE, 0xF0, 0xFD, 0xFE].includes(c)) o.push(c);
    else for (const b of `\\U+${c.toString(16).toUpperCase().padStart(4, '0')}`) o.push(b.charCodeAt(0));
  }
  return new Uint8Array(o);
}
