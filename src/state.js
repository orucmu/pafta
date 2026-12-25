// Uygulama durumu, tercihler ve küçük olay veriyolu
const KEY = 'pafta:tercih';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* özel gezinme */ }

export const S = {
  crs: 'EPSG:5254', autoZone: true, base: 'uydu', customUrl: '', customType: 'xyz',
  labels: { name: true, area: true, edge: false }, snap: true, nextPoint: 'N.1',
  project: null, view: null, seen: false, ...saved,
  datasets: [], gps: null, sel: null,
};
const PREF = ['crs', 'autoZone', 'base', 'customUrl', 'customType', 'labels', 'snap', 'nextPoint', 'project', 'view', 'seen'];
export const savePrefs = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(PREF.map(k => [k, S[k]])))); } catch { /* yok say */ } };

const L = {};
export const on = (e, f) => (L[e] ||= []).push(f);
export const emit = (e, x) => (L[e] || []).forEach(f => f(x));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const nf = d => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const n0 = nf(0), n2 = nf(2), n4 = nf(4);
export const fmtN = v => n0.format(v);
export const fmtLen = m => `${n2.format(m)} m`;
export const fmtArea = a => `${n2.format(a)} m²`;
export const fmtDonum = a => a >= 1e6 ? `${n2.format(a / 1e4)} hektar` : `${n2.format(a / 1000)} dönüm`;
export const fmt2 = v => n2.format(v);
export const fmt4 = v => n4.format(v);
export const fmtGrad = g => n4.format(g) + ' g';
export const bump = s => /\d+$/.test(s) ? s.replace(/\d+$/, d => String(+d + 1).padStart(d.length, '0')) : (s || 'N') + '.1';
