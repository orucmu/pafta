// ASCII DXF okuyucu (R12 – 2018). Netcad, AutoCAD, Eghas vb. çıktılarındaki eksik bölümlere toleranslıdır.
import { arc, ellipse, spline, bulgeSeg, pt } from '../geo.js';
import { decode, head } from './text.js';
import { cadToFeatures } from './cad.js';

const RAD = Math.PI / 180;
const INFO = new Set(['VIEWPORT', 'SEQEND', 'ATTDEF', 'BODY', 'LIGHT', 'SUN', 'ACAD_PROXY_ENTITY']);

export const isBinaryDxf = buf => head(buf, 22).startsWith('AutoCAD Binary DXF');

export function readDxf(buf) {
  const h = head(buf, 20000);
  const cp = h.match(/\$DWGCODEPAGE\s+3\s+(\S+)/i)?.[1] || '';
  const doc = parseDxf(decode(buf, /857/.test(cp) ? '857' : cp.replace(/ansi_/i, 'windows-')));
  return cadToFeatures(doc, 'DXF');
}

export function parseDxf(src) {
  let pos = 0, code = 0, val = '', back = false;
  const len = src.length;
  const line = () => {
    if (pos >= len) return null;
    let e = src.indexOf('\n', pos);
    if (e < 0) e = len;
    const s = src.slice(pos, src.charCodeAt(e - 1) === 13 ? e - 1 : e);
    pos = e + 1;
    return s;
  };
  const next = () => {
    if (back) { back = false; return true; }
    let a = line();
    while (a !== null && a.trim() === '') { if (pos >= len) return false; a = line(); }
    const b = line();
    if (a === null || b === null) return false;
    code = parseInt(a, 10); val = b;
    return true;
  };
  const doc = { layers: {}, blocks: {}, ents: [], skipped: {}, vars: {} };
  const skip = t => { if (!INFO.has(t)) doc.skipped[t] = (doc.skipped[t] || 0) + 1; };

  /** Bir varlığın grup kodlarını okur; sonraki 0 koduna gelince durur. */
  const groups = () => { const g = []; while (next()) { if (code === 0) { back = true; break; } g.push([code, val]); } return g; };
  const V = (g, c, d = 0) => { for (const x of g) if (x[0] === c) { const n = parseFloat(x[1]); return isNaN(n) ? d : n; } return d; };
  const S = (g, c, d = '') => { for (const x of g) if (x[0] === c) return x[1].trim(); return d; };
  const base = g => {
    const tc = V(g, 420, -1), c62 = V(g, 62, 256);
    return { lay: S(g, 8, '0'), col: tc >= 0 ? '#' + (tc & 0xffffff).toString(16).padStart(6, '0') : c62 };
  };
  const flipped = g => V(g, 230, 1) < 0 && Math.abs(V(g, 210)) < 0.02;
  const F = (g, p) => flipped(g) ? p.map(q => { const r = q.slice(); r[0] = -r[0]; return r; }) : p;

  function entity(type, into) {
    const g = groups();
    if (V(g, 67) === 1 && into === doc.ents) { if (type === 'POLYLINE' || (type === 'INSERT' && V(g, 66))) seq(); return; }
    const b = base(g), hidden = V(g, 60) === 1;
    if (hidden) return;
    switch (type) {
      case 'POINT': into.push({ ...b, k: 'pt', x: V(g, 10), y: V(g, 20), z: V(g, 30) }); break;
      case 'LINE': into.push({ ...b, k: 'pl', pts: [pt(V(g, 10), V(g, 20), V(g, 30)), pt(V(g, 11), V(g, 21), V(g, 31))] }); break;
      case 'LWPOLYLINE': {
        const v = [], z = V(g, 38);
        for (const [c, s] of g) { if (c === 10) v.push([+s, 0, z, 0]); else if (c === 20 && v.length) v[v.length - 1][1] = +s; else if (c === 42 && v.length) v[v.length - 1][3] = +s; }
        poly(into, b, v, (V(g, 70) & 1) === 1, g); break;
      }
      case 'POLYLINE': {
        const fl = V(g, 70), z0 = V(g, 30), v = seq().filter(e => e.type === 'VERTEX').filter(e => !(fl & 4 && V(e.g, 70) & 16)).map(e => [V(e.g, 10), V(e.g, 20), fl & 8 ? V(e.g, 30) : V(e.g, 30) || z0, V(e.g, 42)]);
        if (fl & 80) { skip('MESH'); break; }
        poly(into, b, v, (fl & 1) === 1, g); break;
      }
      case 'CIRCLE': into.push({ ...b, k: 'pl', closed: true, pts: F(g, arc(V(g, 10), V(g, 20), V(g, 40), 0, 2 * Math.PI, V(g, 30))) }); break;
      case 'ARC': into.push({ ...b, k: 'pl', pts: F(g, arc(V(g, 10), V(g, 20), V(g, 40), V(g, 50) * RAD, V(g, 51) * RAD, V(g, 30))) }); break;
      case 'ELLIPSE': {
        const neg = V(g, 230, 1) < 0, a0 = V(g, 41), a1 = V(g, 42, 2 * Math.PI);
        into.push({ ...b, k: 'pl', pts: ellipse(V(g, 10), V(g, 20), V(g, 11), V(g, 21), V(g, 40, 1) * (neg ? -1 : 1), a0, a1, V(g, 30)) }); break;
      }
      case 'SPLINE': {
        const kn = [], w = [], cp = [], fp = [];
        for (const [c, s] of g) { const n = +s; if (c === 40) kn.push(n); else if (c === 41) w.push(n); else if (c === 10) cp.push([n, 0]); else if (c === 20 && cp.length) cp[cp.length - 1][1] = n; else if (c === 11) fp.push([n, 0]); else if (c === 21 && fp.length) fp[fp.length - 1][1] = n; }
        const p = cp.length > 1 ? spline(V(g, 71, 3), kn, cp, w.length === cp.length ? w : null) : fp;
        if (p.length > 1) into.push({ ...b, k: 'pl', closed: (V(g, 70) & 1) === 1, pts: p }); break;
      }
      case 'TEXT': case 'ATTRIB': {
        const t = textEnt(g, b); if (t.text) into.push(t); break;
      }
      case 'MTEXT': {
        let s = ''; for (const [c, v] of g) if (c === 3) s += v; for (const [c, v] of g) if (c === 1) s += v;
        const hasDir = g.some(x => x[0] === 11);
        into.push({ ...b, k: 'tx', m: 1, x: V(g, 10), y: V(g, 20), h: V(g, 40, 1), rot: hasDir ? Math.atan2(V(g, 21), V(g, 11)) : V(g, 50) * RAD, text: s, al: V(g, 71, 1) }); break;
      }
      case 'INSERT': {
        const attrs = V(g, 66) === 1 ? seq().filter(e => e.type === 'ATTRIB').map(e => ({ ...textEnt(e.g, base(e.g)), tag: S(e.g, 2), hidden: (V(e.g, 70) & 1) === 1 })) : [];
        into.push({ ...b, k: 'ins', block: S(g, 2), x: V(g, 10), y: V(g, 20), z: V(g, 30), sx: V(g, 41, 1) || 1, sy: V(g, 42, 1) || 1, rot: V(g, 50) * RAD, nc: V(g, 70, 1), nr: V(g, 71, 1), dc: V(g, 44), dr: V(g, 45), flip: flipped(g), attrs }); break;
      }
      case 'DIMENSION': case 'ARC_DIMENSION': case 'LARGE_RADIAL_DIMENSION': case 'ACAD_TABLE': {
        const n = S(g, 2); if (n) into.push({ ...b, k: 'ins', block: n, x: V(g, type === 'ACAD_TABLE' ? 10 : 12), y: V(g, type === 'ACAD_TABLE' ? 20 : 22), z: 0, sx: 1, sy: 1, rot: 0, attrs: [] }); else skip(type); break;
      }
      case 'SOLID': case 'TRACE': case '3DFACE': {
        const q = [10, 11, 12, 13].filter(c => g.some(x => x[0] === c)).map(c => pt(V(g, c), V(g, c + 10), V(g, c + 20)));
        if (type !== '3DFACE' && q.length === 4) [q[2], q[3]] = [q[3], q[2]];
        const u = q.filter((p, i) => !i || p[0] !== q[i - 1][0] || p[1] !== q[i - 1][1]);
        if (u.length > 2) into.push({ ...b, k: 'pl', closed: true, pts: F(g, u) }); break;
      }
      case 'MLINE': {
        const p = []; for (const [c, s] of g) { if (c === 11) p.push([+s, 0]); else if (c === 21 && p.length) p[p.length - 1][1] = +s; }
        if (p.length > 1) into.push({ ...b, k: 'pl', pts: p, closed: (V(g, 71) & 2) === 2 }); break;
      }
      default: skip(type);
    }
  }
  const textEnt = (g, b) => {
    const ha = V(g, 72), va = Math.max(V(g, 73), V(g, 74)), al = (ha || va) && g.some(x => x[0] === 11);
    const f = flipped(g) ? -1 : 1;
    return { ...b, k: 'tx', x: f * V(g, al ? 11 : 10), y: V(g, al ? 21 : 20), h: V(g, 40, 1), rot: V(g, 50) * RAD, text: S(g, 1), al: al ? 10 + (ha === 1 || ha === 4 ? 1 : ha === 2 ? 2 : 0) + (ha === 4 || va === 2 ? 3 : va === 3 ? 6 : 0) : 0 };
  };
  function poly(into, b, v, closed, g) {
    if (!v.length) return;
    const p = [pt(v[0][0], v[0][1], v[0][2])];
    for (let i = 1; i < v.length; i++) p.push(...bulgeSeg(v[i - 1], v[i], v[i - 1][3], v[i][2]));
    if (closed && v[v.length - 1][3]) p.push(...bulgeSeg(v[v.length - 1], v[0], v[v.length - 1][3], v[0][2]).slice(0, -1));
    into.push({ ...b, k: 'pl', closed, pts: F(g, p) });
  }
  /** POLYLINE/INSERT ardından gelen VERTEX/ATTRIB dizisi (SEQEND'e kadar) */
  function seq() {
    const o = [];
    while (next()) {
      if (code !== 0) continue;
      const t = val.trim();
      if (t === 'SEQEND') { groups(); break; }
      if (t !== 'VERTEX' && t !== 'ATTRIB') { back = true; break; }
      o.push({ type: t, g: groups() });
    }
    return o;
  }

  let sec = '';
  while (next()) {
    if (code !== 0) {
      if (sec === 'HEADER' && code === 9) { const n = val.trim(); if (next()) { if (code === 0 || code === 9) back = true; else doc.vars[n] = val.trim(); } }
      continue;
    }
    const t = val.trim().toUpperCase();
    if (t === 'EOF') break;
    if (t === 'SECTION') { next(); sec = val.trim().toUpperCase(); continue; }
    if (t === 'ENDSEC') { sec = ''; continue; }
    if (sec === 'TABLES' && t === 'LAYER') {
      const g = groups(), n = S(g, 2), c = V(g, 62, 7), tc = V(g, 420, -1);
      if (n) doc.layers[n] = { color: tc >= 0 ? '#' + (tc & 0xffffff).toString(16).padStart(6, '0') : Math.abs(c), off: c < 0 || (V(g, 70) & 1) === 1 };
    } else if (sec === 'BLOCKS' && t === 'BLOCK') {
      const g = groups(), blk = { base: [V(g, 10), V(g, 20)], ents: [] };
      doc.blocks[S(g, 2)] = blk;
      while (next()) { if (code !== 0) continue; const e = val.trim().toUpperCase(); if (e === 'ENDBLK' || e === 'ENDSEC') { if (e === 'ENDSEC') back = true; break; } entity(e, blk.ents); }
    } else if (sec === 'ENTITIES') entity(t, doc.ents);
  }
  if (!doc.ents.length && !Object.keys(doc.blocks).length && !/\bSECTION\b/.test(src.slice(0, 4000))) throw new Error('Bu dosya geçerli bir DXF değil.');
  return doc;
}
