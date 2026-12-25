import { decode } from './text.js';
import { parseSrs } from '../crs.js';
export function readGeoJson(buf) {
  const j = JSON.parse(decode(buf)), out = [];
  const crs = parseSrs(j.crs?.properties?.name)?.code || 'EPSG:4326';
  const clean = c => typeof c[0] === 'number' ? (c[2] ? c.slice(0, 3) : c.slice(0, 2)) : c.map(clean);
  const geom = (g, p) => {
    if (!g) return;
    if (g.type === 'GeometryCollection') return g.geometries.forEach(x => geom(x, p));
    const props = { ...p }, key = Object.keys(props).find(k => /^(name|ad|adi|adı|isim|title)$/i.test(k));
    const ada = Object.keys(props).find(k => /^ada(no)?$/i.test(k)), par = Object.keys(props).find(k => /^parsel(no)?$/i.test(k));
    const name = key ? String(props[key]) : ada && par ? `${props[ada]}/${props[par]}` : '';
    for (const k in props) { if (props[k] === null || props[k] === '') delete props[k]; else if (typeof props[k] === 'object') props[k] = JSON.stringify(props[k]); else props[k] = String(props[k]); }
    out.push({ type: g.type, coords: clean(g.coordinates), name, props, color: /^#[0-9a-f]{6}$/i.test(p?.stroke) ? p.stroke : null, layer: String(p?.layer || p?.Layer || 'GeoJSON') });
  };
  (j.type === 'FeatureCollection' ? j.features : [j]).forEach(f => f.type === 'Feature' ? geom(f.geometry, f.properties || {}) : geom(f, {}));
  return { format: 'GeoJSON', crs, sure: true, features: out, warnings: [] };
}
