// DXF ve DWG okuyucularının ortak ara biçimini harita öğelerine çevirir.
//   varlık: { k:'pt'|'pl'|'tx'|'ins', lay, col, ... }   col: '#rrggbb' | 256 (katmandan) | 0 (bloktan) | ACI
import { same } from '../geo.js';

const HUE = [[255, 0, 0], [255, 63, 0], [255, 127, 0], [255, 191, 0], [255, 255, 0], [191, 255, 0], [127, 255, 0], [63, 255, 0], [0, 255, 0], [0, 255, 63], [0, 255, 127], [0, 255, 191], [0, 255, 255], [0, 191, 255], [0, 127, 255], [0, 63, 255], [0, 0, 255], [63, 0, 255], [127, 0, 255], [191, 0, 255], [255, 0, 255], [255, 0, 191], [255, 0, 127], [255, 0, 63]];
const BASE = ['#ffffff', '#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ffffff', '#808080', '#c0c0c0'];
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export function aci(n) {
  if (n < 10) return BASE[n] || '#ffffff';
  if (n >= 250) return hex([51, 91, 132, 173, 214, 255].slice(n - 250, n - 249).flatMap(v => [v, v, v]));
  const h = HUE[Math.floor(n / 10) - 1], v = [1, .74, .51, .41, .31][Math.floor(n % 10 / 2)];
  return hex(h.map(c => (n % 2 ? (c + 255) / 2 : c) * v));
}
export function nearestAci(color) {
  const c = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  if (c.every(v => v > 235) || c.every(v => v < 24)) return 7;
  let b = 7, bd = 1e9;
  for (let i = 1; i < 250; i++) { if (i === 7) continue; const h = aci(i), d = [1, 3, 5].reduce((s, k, j) => s + (parseInt(h.slice(k, k + 2), 16) - c[j]) ** 2, 0); if (d < bd) { bd = d; b = i; } }
  return b;
}
export const cadText = s => String(s ?? '').replace(/\^J/g, '\n').replace(/\^[IM]/g, ' ').replace(/\^ /g, '^').replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/%%[uUoOkK]/g, '').replace(/%%[dD]/g, '°').replace(/%%[cC]/g, 'Ø').replace(/%%[pP]/g, '±').replace(/%%(\d{3})/g, (_, n) => String.fromCharCode(+n));
export function mtext(s) {
  return cadText(String(s ?? '').replace(/\\\\/g, '\u0001').replace(/\\P/g, '\n').replace(/\\~/g, ' ').replace(/\\S([^;^#/]*)[\^#/]([^;]*);/g, '$1/$2').replace(/\\U\+/g, '\u0002').replace(/\\[ACcFfHQTWpX][^;\\{}]*;/g, '').replace(/\\[LlOoKkNn]/g, '').replace(/[{}]/g, '').replace(/\u0002/g, '\\U+').replace(/\u0001/g, '\\')).trim();
}

const MAX = 400000;
/** doc: { layers:{ad:{color,off}}, blocks:{ad:{base:[x,y], ents:[]}}, ents:[], skipped:{tür:adet} } */
export function cadToFeatures(doc, format) {
  const out = [], L = {}, warn = [];
  const layerInfo = n => { const l = doc.layers[n] || (doc.layers[n] = {}); return l; };
  const resolve = (e, ctx) => {
    const lay = ctx && (e.lay === '0' || !e.lay) ? ctx.lay : e.lay || '0';
    let c = e.col;
    if (c === 0) c = ctx ? ctx.col : 7;
    if (c === undefined || c === null || c === 256) c = null;
    return { lay, col: typeof c === 'number' ? aci(Math.abs(c)) : c };
  };
  const push = f => {
    if (out.length >= MAX) return;
    const li = layerInfo(f.layer);
    L[f.layer] ||= { name: f.layer, color: typeof li.color === 'number' ? aci(Math.abs(li.color)) : li.color || '#ffffff', visible: !li.off };
    if (f.color === L[f.layer].color) f.color = null;
    out.push(f);
  };
  const sizes = {};
  const blockSize = n => {
    if (sizes[n]) return sizes[n];
    sizes[n] = { n: 0, w: 0 };
    let x0 = 1e99, y0 = 1e99, x1 = -1e99, y1 = -1e99, cnt = 0;
    for (const e of doc.blocks[n]?.ents || []) {
      const ps = e.k === 'pl' ? e.pts : e.k === 'ins' ? [] : [[e.x, e.y]];
      if (e.k === 'ins') { const s = blockSize(e.block); cnt += s.n; const w = s.w * Math.max(Math.abs(e.sx), Math.abs(e.sy)); ps.push([e.x - w, e.y - w], [e.x + w, e.y + w]); } else cnt++;
      for (const p of ps) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    }
    return sizes[n] = { n: cnt, w: cnt ? Math.max(x1 - x0, y1 - y0, 0) : 0 };
  };
  const ID = p => p;
  function emit(ents, T, ctx, depth, sym) {
    for (const e of ents) {
      const { lay, col } = resolve(e, ctx);
      if (e.k === 'pl') {
        let p = e.pts.map(T.f);
        if (p.length < 2) continue;
        if (sym) { if (e.closed && !same(p[0], p[p.length - 1])) p.push(p[0]); sym.lines.push(p); continue; }
        const shut = p.length > 3 && same(p[0], p[p.length - 1], 1e-4);
        if ((e.closed && p.length > 2) || shut) { if (shut) p[p.length - 1] = p[0]; else p.push(p[0]); push({ type: 'Polygon', coords: [p], layer: lay, color: col, name: '' }); }
        else push({ type: 'LineString', coords: p, layer: lay, color: col, name: '' });
      } else if (e.k === 'pt') { if (!sym) push({ type: 'Point', coords: T.f([e.x, e.y, e.z]), layer: lay, color: col, name: '' }); }
      else if (e.k === 'tx') {
        const s = e.m ? mtext(e.text) : cadText(e.text).trim();
        if (s) push({ type: 'Point', coords: T.f([e.x, e.y]), layer: lay, color: col, name: s, txt: { h: (e.h || 1) * T.s, r: (e.rot || 0) + T.r, a: e.al || 0 } });
      } else if (e.k === 'ins') {
        const b = doc.blocks[e.block];
        const at = (e.attrs || []).filter(a => a.text && !a.hidden);
        const here = { lay, col: e.col === 0 ? ctx?.col : e.col === 256 || e.col == null ? layerInfo(lay).color ?? 7 : e.col };
        for (const a of at) emit([{ ...a, k: 'tx' }], T, here, depth);
        if (!b || depth > 8 || out.length >= MAX) continue;
        const cs = Math.cos(e.rot || 0), sn = Math.sin(e.rot || 0), [bx, by] = b.base || [0, 0];
        const sz = blockSize(e.block), nC = Math.min(e.nc || 1, 500), nR = Math.min(e.nr || 1, 500);
        for (let r = 0; r < nR; r++) for (let c = 0; c < nC; c++) {
          const ox = c * (e.dc || 0), oy = r * (e.dr || 0);
          const f = p => {
            let x = (p[0] - bx) * e.sx + ox, y = (p[1] - by) * e.sy + oy;
            let X = e.x + x * cs - y * sn; const Y = e.y + x * sn + y * cs;
            if (e.flip) X = -X;
            return T.f(p[2] || e.z ? [X, Y, (p[2] || 0) + (e.z || 0)] : [X, Y]);
          };
          const T2 = { f, s: T.s * Math.abs(e.sy), r: T.r + (e.rot || 0) };
          const small = sz.w * Math.max(Math.abs(e.sx), Math.abs(e.sy)) * T.s < 12 && sz.n <= 80;
          if (small && !sym) {
            // Küçük semboller (ağaç, kapak, poligon işareti…) tek öğe olarak kalır
            const g = { lines: [] };
            emit(b.ents, T2, here, depth + 1, g);
            const name = at[0]?.text ? cadText(at[0].text) : '';
            const props = { Blok: e.block }; for (const a of e.attrs || []) if (a.tag) props[a.tag] = cadText(a.text);
            const ip = f([bx, by]);
            if (e.block[0] !== '*' || !g.lines.length) push({ type: 'Point', coords: ip, layer: lay, color: resolve(e, ctx).col, name, props, sym: g.lines.length ? 1 : 0, noLabel: !!at.length });
            if (g.lines.length) push({ type: g.lines.length > 1 ? 'MultiLineString' : 'LineString', coords: g.lines.length > 1 ? g.lines : g.lines[0], layer: lay, color: resolve(e, ctx).col, name: '', sym: 1 });
          } else emit(b.ents, T2, here, depth + 1, sym);
        }
      }
    }
  }
  emit(doc.ents, { f: ID, s: 1, r: 0 }, null, 0);
  const by = {};
  for (const [k, n] of Object.entries(doc.skipped || {})) { const t = NAMES[k] || k; by[t] = (by[t] || 0) + n; }
  const sk = Object.entries(by);
  if (sk.length) warn.push('Haritaya alınmayanlar: ' + sk.map(([k, n]) => `${n} ${k}`).join(', ') + '.');
  if (out.length >= MAX) warn.push(`Çizim çok büyük, ilk ${MAX.toLocaleString('tr')} öğe alındı.`);
  return { format, crs: null, sure: false, features: out, layers: Object.values(L), warnings: warn };
}
const NAMES = { HATCH: 'tarama', IMAGE: 'resim', '3DSOLID': '3B katı', REGION: 'bölge', XLINE: 'sonsuz çizgi', RAY: 'ışın', LEADER: 'kılavuz çizgi', MULTILEADER: 'kılavuz çizgi', TOLERANCE: 'tolerans', WIPEOUT: 'maske', OLE2FRAME: 'gömülü nesne', MESH: 'ağ yüzey', ACAD_TABLE: 'tablo', SHAPE: 'şekil', PDFUNDERLAY: 'PDF altlığı', UNKNOWN: 'tanınmayan nesne' };
