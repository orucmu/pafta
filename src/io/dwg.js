// DWG (R14 – 2018+) ve ikili DXF. acad-ts (MIT) büyük olduğundan yalnızca gerektiğinde yüklenir.
import { DwgReader, DwgWriter, DxfReader, CadDocument, ACadVersion, Layer, Color, Point, LwPolyline, LwPolylineVertex, TextEntity, XYZ, XY } from '@node-projects/acad-ts';
import { arc, ellipse, spline, bulgeSeg, pt } from '../geo.js';
import { cadToFeatures } from './cad.js';

const colOf = c => !c ? 256 : c.isByLayer ? 256 : c.isByBlock ? 0 : c.isTrueColor ? '#' + [c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('') : c.index;
const P = p => pt(p.x, p.y, p.z);
const neg = e => e.normal && e.normal.z < 0;

function toDoc(cad) {
  const doc = { layers: {}, blocks: {}, ents: [], skipped: {} };
  for (const l of cad.layers || []) { const c = colOf(l.color); doc.layers[l.name] = { color: c === 256 || c === 0 ? 7 : c, off: !l.isOn || (l.layerFlags & 1) === 1 }; }
  const block = r => {
    if (doc.blocks[r.name]) return;
    const b = doc.blocks[r.name] = { base: r.blockEntity?.basePoint ? [r.blockEntity.basePoint.x, r.blockEntity.basePoint.y] : [0, 0], ents: [] };
    for (const e of r.entities) conv(e, b.ents);
  };
  const conv = (e, into) => {
    if (e.isInvisible) return;
    const b = { lay: e.layer?.name || '0', col: colOf(e.color) };
    const F = p => neg(e) ? p.map(q => { q = q.slice(); q[0] = -q[0]; return q; }) : p;
    const pl = (pts, closed) => pts.length > 1 && into.push({ ...b, k: 'pl', closed: !!closed, pts: F(pts) });
    const poly = (v, closed) => {
      if (!v.length) return;
      const p = [pt(v[0][0], v[0][1], v[0][2])];
      for (let i = 1; i < v.length; i++) p.push(...bulgeSeg(v[i - 1], v[i], v[i - 1][3], v[i][2]));
      if (closed && v[v.length - 1][3]) p.push(...bulgeSeg(v[v.length - 1], v[0], v[v.length - 1][3], v[0][2]).slice(0, -1));
      pl(p, closed);
    };
    const tx = (t, extra) => {
      const ha = t.horizontalAlignment || 0, va = t.verticalAlignment || 0, al = (ha || va) && t.alignmentPoint, q = al ? t.alignmentPoint : t.insertPoint;
      return { ...b, lay: t.layer?.name || b.lay, col: colOf(t.color), k: 'tx', x: neg(t) ? -q.x : q.x, y: q.y, h: t.height || 1, rot: t.rotation || 0, text: t.value, al: al ? 10 + (ha === 1 || ha === 4 ? 1 : ha === 2 ? 2 : 0) + (ha === 4 || va === 2 ? 3 : va === 3 ? 6 : 0) : 0, ...extra };
    };
    switch (e.objectName) {
      case 'POINT': into.push({ ...b, k: 'pt', x: e.location.x, y: e.location.y, z: e.location.z }); break;
      case 'LINE': pl([P(e.startPoint), P(e.endPoint)]); break;
      case 'LWPOLYLINE': poly(e.vertices.map(v => [v.location.x, v.location.y, e.elevation, v.bulge]), e.isClosed); break;
      case 'POLYLINE': {
        if (e.flags & 80) { doc.skipped.MESH = (doc.skipped.MESH || 0) + 1; break; }
        const v = [...e.vertices].filter(v => !(v.flags & 16));
        poly(v.map(v => [v.location.x, v.location.y, v.location.z || e.elevation, v.bulge || 0]), e.isClosed); break;
      }
      case 'CIRCLE': pl(arc(e.center.x, e.center.y, e.radius, 0, 2 * Math.PI, e.center.z), true); break;
      case 'ARC': pl(arc(e.center.x, e.center.y, e.radius, e.startAngle, e.endAngle, e.center.z)); break;
      case 'ELLIPSE': into.push({ ...b, k: 'pl', pts: ellipse(e.center.x, e.center.y, e.majorAxisEndPoint.x, e.majorAxisEndPoint.y, e.radiusRatio * (neg(e) ? -1 : 1), e.startParameter, e.endParameter, e.center.z) }); break;
      case 'SPLINE': {
        const c = e.controlPoints.map(p => [p.x, p.y]), f = e.fitPoints.map(p => [p.x, p.y]);
        const p = c.length > 1 ? spline(e.degree, e.knots, c, e.weights?.length === c.length ? e.weights : null) : f;
        if (p.length > 1) into.push({ ...b, k: 'pl', closed: e.isClosed, pts: p }); break;
      }
      case 'TEXT': if (e.value) into.push(tx(e)); break;
      case 'MTEXT': into.push({ ...b, k: 'tx', m: 1, x: e.insertPoint.x, y: e.insertPoint.y, h: e.height || 1, rot: e.rotation || 0, text: e.value, al: e.attachmentPoint || 1 }); break;
      case 'INSERT': case 'MINSERT': {
        if (!e.block) break;
        block(e.block);
        into.push({ ...b, k: 'ins', block: e.block.name, x: e.insertPoint.x, y: e.insertPoint.y, z: e.insertPoint.z, sx: e.xScale || 1, sy: e.yScale || 1, rot: e.rotation || 0, nc: e.columnCount || 1, nr: e.rowCount || 1, dc: e.columnSpacing, dr: e.rowSpacing, flip: neg(e), attrs: [...(e.attributes || [])].map(a => tx(a, { tag: a.tag, hidden: (a.flags & 1) === 1 })) }); break;
      }
      case 'SOLID': case 'TRACE': case '3DFACE': {
        const q = e.objectName === '3DFACE' ? [e.firstCorner, e.secondCorner, e.thirdCorner, e.fourthCorner] : [e.firstCorner, e.secondCorner, e.fourthCorner, e.thirdCorner];
        const u = q.map(P).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
        if (u.length > 2) pl(u, true); break;
      }
      case 'MLINE': pl(e.vertices.map(v => pt(v.position.x, v.position.y)), (e.flags & 2) === 2); break;
      case 'VIEWPORT': case 'ATTDEF': break;
      default: {
        const blk = e.block;   // ölçüler ve tablolar kendi bloklarıyla çizilir
        if (blk && blk.entities) { block(blk); const q = e.insertPoint || e.insertionPoint; into.push({ ...b, k: 'ins', block: blk.name, x: q?.x || 0, y: q?.y || 0, z: 0, sx: 1, sy: 1, rot: 0, attrs: [] }); }
        else { const n = e.objectName || 'UNKNOWN'; doc.skipped[n] = (doc.skipped[n] || 0) + 1; }
      }
    }
  };
  for (const e of cad.entities || []) { try { conv(e, doc.ents); } catch { doc.skipped.UNKNOWN = (doc.skipped.UNKNOWN || 0) + 1; } }
  return doc;
}

export function readDwg(buf) {
  const v = new TextDecoder().decode(new Uint8Array(buf, 0, 6));
  let cad;
  try { cad = DwgReader.readFromStream(buf); } catch (e) {
    console.error(e);
    throw new Error(`Bu DWG okunamadı (sürüm ${v}). Çizimi AutoCAD ya da Netcad'den DXF olarak kaydedip deneyin.`);
  }
  const r = cadToFeatures(toDoc(cad), 'DWG');
  if (!r.features.length) r.warnings.push('Çizimin model alanında öğe yok.');
  return r;
}
export function readBinaryDxf(buf) { return cadToFeatures(toDoc(new DxfReader(buf).read()), 'DXF'); }

/** R2000 biçimi: Türkçe metin için 1254. Kütüphanenin 3B POLYLINE çıktısı başka okuyucularda açılmadığı
 *  için çizgiler düz LWPOLYLINE yazılır (kot = ilk köşenin kotu); noktalarda kot korunur.
 *  ents: [{ kind:'pt'|'pl'|'tx', layer, color(ACI)|null, pts, closed, text, h }] */
export function writeDwg(ents, layers) {
  const doc = new CadDocument(ACadVersion.AC1015), L = {};
  doc.header.codePage = 'ANSI_1254';
  for (const l of layers) { const y = new Layer(l.name); y.color = new Color(l.aci); if (l.name !== '0') doc.layers.add(y); L[l.name] = l.name === '0' ? doc.layers.get?.('0') || y : y; }
  const add = (e, s) => { e.layer = L[s.layer]; if (s.color) e.color = new Color(s.color); doc.entities.add(e); };
  for (const s of ents) {
    if (s.kind === 'pt') add(new Point(new XYZ(s.pts[0][0], s.pts[0][1], s.pts[0][2] || 0)), s);
    else if (s.kind === 'tx') { const t = new TextEntity(s.text); t.insertPoint = new XYZ(s.pts[0][0], s.pts[0][1], 0); t.height = s.h; t.rotation = s.rot || 0; add(t, s); }
    else { const p = new LwPolyline(s.pts.map(p => new LwPolylineVertex(new XY(p[0], p[1])))); p.isClosed = !!s.closed; p.elevation = s.pts[0][2] || 0; add(p, s); }
  }
  return DwgWriter.writeToBuffer(doc);
}
