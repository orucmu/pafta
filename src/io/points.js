// Nokta / koordinat listeleri: TXT, CSV, NCN, XYZ ya da panodan yapıştırılan metin.
import { decode, num } from './text.js';
import { inTurkey } from '../crs.js';

const isN = v => v > 3.8e6 && v < 4.8e6, isE = v => v > 1e5 && v < 1e6 || v > 9e6 && v < 16e6;
const HD = { e: /^(y|sa[ğg]a|e|east(ing)?|do[ğg]u|y_?koord.*|saga_?deger|x_?utm)$/i, n: /^(x|yukar[ıi]|n|north(ing)?|kuzey|x_?koord.*|yukari_?deger)$/i, lat: /^(lat(itude)?|enlem)$/i, lon: /^(lon(g|gitude)?|boylam)$/i, z: /^(z|h|kot|yükseklik|yukseklik|elev(ation)?|ortometrik.*|elips.*)$/i };

function split(lines) {
  const s = lines.slice(0, 50);
  const freq = c => s.filter(l => l.includes(c)).length;
  if (freq(';') > s.length / 2) return l => l.split(';');
  if (freq('\t') > s.length / 2) return l => l.split(/\t+/);
  // "485213,42 4421908,10" ile "1,485213.42,4421908.10" ayrımı
  if (s.filter(l => l.trim().split(/\s+/).filter(t => !isNaN(num(t))).length >= 2).length > s.length / 2) return l => l.trim().split(/\s+/);
  return l => l.split(',');
}

export function parsePoints(textOrBuf) {
  const txt = typeof textOrBuf === 'string' ? textOrBuf : decode(textOrBuf);
  const lines = txt.split(/\r\n|\r|\n/).map(l => l.trim()).filter(l => l && !/^(#|\/\/|\*)/.test(l));
  if (!lines.length) throw new Error('Listede koordinat yok.');
  const cut = split(lines), rows = lines.map(l => cut(l).map(t => t.trim().replace(/^"|"$/g, '')));
  const hi = rows.slice(0, 5).findIndex(r => r.filter(t => t && isNaN(num(t))).length >= 2 && r.some(t => Object.values(HD).some(h => h.test(t))));
  const header = hi >= 0 ? rows[hi] : null, data = rows.slice(hi + 1);
  let ie = -1, inn = -1, iz = -1, geo = false;
  const W = Math.max(...data.slice(0, 200).map(r => r.length), 0);
  const colFits = (i, f) => { let a = 0, b = 0; for (const r of data.slice(0, 200)) { const v = num(r[i]); if (!isNaN(v)) { b++; if (f(v)) a++; } } return b && a / b > .9 && b >= data.slice(0, 200).length * .6; };
  if (header) { const f = k => header.findIndex(t => HD[k].test(t)); if (f('lat') >= 0 && f('lon') >= 0) { ie = f('lon'); inn = f('lat'); geo = true; } }
  if (ie < 0) for (let i = 0; i < W; i++) { if (inn < 0 && colFits(i, isN)) inn = i; else if (ie < 0 && colFits(i, isE)) ie = i; }
  if (ie < 0 || inn < 0) {
    ie = inn = -1;
    // Coğrafi: enlem 35-43, boylam 25-46. Belirsizse Türkiye'ye düşen sıra seçilir.
    for (let i = 0; i < W - 1 && ie < 0; i++) for (let j = i + 1; j < Math.min(W, i + 3); j++) {
      const v = data.slice(0, 200).map(r => [num(r[i]), num(r[j])]).filter(p => !isNaN(p[0]) && !isNaN(p[1]));
      const dec = data.slice(0, 200).every(r => r[i] === undefined || isNaN(num(r[i])) || /[.,]\d{3,}/.test(r[i]));
      if (!v.length || !dec) continue;
      const lonlat = v.every(p => inTurkey(p)), latlon = v.every(p => inTurkey([p[1], p[0]]));
      if (latlon) { inn = i; ie = j; geo = true; break; }
      if (lonlat) { ie = i; inn = j; geo = true; break; }
    }
  }
  if (ie < 0 && header) { ie = header.findIndex(t => HD.e.test(t)); inn = header.findIndex(t => HD.n.test(t)); }
  let local = false;
  if (ie < 0 || inn < 0) {
    const nums = []; for (let i = 0; i < W; i++) if (colFits(i, () => true)) nums.push(i);
    const o = nums.length >= 3 ? 1 : 0;
    if (nums.length < 2) throw new Error('Listede Y ve X sütunları bulunamadı. Her satır "nokta no, Y, X" biçiminde olmalı.');
    ie = nums[o]; inn = nums[o + 1]; local = true;
  }
  iz = header ? header.findIndex((t, i) => i !== ie && i !== inn && HD.z.test(t)) : -1;
  if (iz < 0) { const k = Math.max(ie, inn) + 1; if (k < W && colFits(k, v => v > -500 && v < 6000)) iz = k; }
  const first = Math.min(ie, inn), out = [];
  let bad = 0;
  for (const r of data) {
    const e = num(r[ie]), n = num(r[inn]);
    if (isNaN(e) || isNaN(n)) { bad++; continue; }
    const z = iz >= 0 ? num(r[iz]) : NaN, props = {};
    const ni = header ? r.findIndex((_, i) => i !== ie && i !== inn && i !== iz) : first > 0 ? 0 : -1;
    r.forEach((t, i) => { if (i !== ie && i !== inn && i !== iz && i !== ni && t) props[header?.[i] || (i > Math.max(ie, inn) ? 'Kod' : `Sütun ${i + 1}`)] = t; });
    out.push({ type: 'Point', coords: z ? [e, n, z] : [e, n], name: ni >= 0 ? r[ni] || '' : '', props, layer: 'Noktalar' });
  }
  if (!out.length) throw new Error('Listede okunabilir koordinat yok.');
  return { format: 'Nokta listesi', crs: geo ? 'EPSG:4326' : null, sure: geo, local, list: true, features: out, warnings: bad ? [`${bad} satır koordinat içermediği için atlandı.`] : [] };
}
