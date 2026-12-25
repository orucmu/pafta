// Koordinat sistemleri. Dizide sıra her zaman [sağa (Y/doğu/boylam), yukarı (X/kuzey/enlem)].
import proj4 from 'proj4';

const TUREF = '+ellps=GRS80 +towgs84=0,0,0 +units=m +no_defs';
// ED50 -> WGS84, Türkiye geneli (EPSG:1784, konum vektörü). Doğruluğu yaklaşık 2 m'dir.
const ED50 = '+ellps=intl +towgs84=-84.1,-101.8,-129.7,0,0,0.468,1.05 +units=m +no_defs';
const DOMS = [27, 30, 33, 36, 39, 42, 45];

export const CRS = {};
const add = (epsg, o, def) => {
  const code = 'EPSG:' + epsg;
  CRS[code] = { code, epsg, ...o };
  if (def) proj4.defs(code, def);
};
const tm = (dom, k, fe, rest) => `+proj=tmerc +lat_0=0 +lon_0=${dom} +k=${k} +x_0=${fe} +y_0=0 ${rest}`;

DOMS.forEach((dom, i) => add(5253 + i, { name: `ITRF96 TM${dom}`, short: `TM${dom}`, group: 'ITRF96 3° dilim', kind: 'tm', dom, half: 1.5 }, tm(dom, 1, 500000, TUREF)));
[35, 36, 37, 38].forEach(z => add(25800 + z, { name: `ITRF96 UTM ${z}`, short: `UTM ${z}`, group: 'ITRF96 6° dilim (UTM)', kind: 'tm', dom: z * 6 - 183, half: 3 }, tm(z * 6 - 183, 0.9996, 500000, TUREF)));
add(4326, { name: 'Enlem, boylam (ITRF/WGS84)', short: 'Enlem/Boylam', group: 'Coğrafi', kind: 'geo' });
DOMS.forEach((dom, i) => add(2319 + i, { name: `ED50 TM${dom}`, short: `ED50 TM${dom}`, group: 'ED50 3° dilim (yaklaşık, ±2 m)', kind: 'tm', dom, half: 1.5, approx: true }, tm(dom, 1, 500000, ED50)));
[35, 36, 37, 38].forEach(z => add(23000 + z, { name: `ED50 UTM ${z}`, short: `ED50 UTM ${z}`, group: 'ED50 6° dilim (yaklaşık, ±2 m)', kind: 'tm', dom: z * 6 - 183, half: 3, approx: true }, tm(z * 6 - 183, 0.9996, 500000, ED50)));
// Listede görünmeyen ama dosyalarda karşılaşılan sistemler
DOMS.forEach((dom, i) => add(5269 + i, { name: `ITRF96 3° GK ${9 + i}`, short: `GK${9 + i}`, hidden: true, kind: 'tm', dom, half: 1.5 }, tm(dom, 1, (9 + i) * 1e6 + 500000, TUREF)));
DOMS.forEach((dom, i) => add(2206 + i, { name: `ED50 3° GK ${9 + i}`, short: `ED50 GK${9 + i}`, hidden: true, kind: 'tm', dom, half: 1.5, approx: true }, tm(dom, 1, (9 + i) * 1e6 + 500000, ED50)));
add(4230, { name: 'ED50 enlem, boylam', short: 'ED50 E/B', hidden: true, kind: 'geo', approx: true }, `+proj=longlat ${ED50}`);
add(3857, { name: 'Web Mercator', short: '3857', hidden: true, kind: 'merc' });

const GEO_ALIAS = new Set([4326, 4258, 5252, 5251, 5250, 4979, 4937, 7912, 9000, 9057, 4019, 4170, 84]);

function ensure(epsg) {
  if (GEO_ALIAS.has(epsg)) return 'EPSG:4326';
  const code = 'EPSG:' + epsg;
  if (CRS[code]) return code;
  if (epsg === 900913 || epsg === 102100) return 'EPSG:3857';
  let z, s = '';
  if (epsg > 32600 && epsg <= 32660) z = epsg - 32600;
  else if (epsg > 32700 && epsg <= 32760) { z = epsg - 32700; s = ' +south'; }
  else if (epsg >= 25828 && epsg <= 25838) z = epsg - 25800;
  if (!z) return null;
  if (!s && z >= 35 && z <= 38) return 'EPSG:' + (25800 + z);
  add(epsg, { name: `WGS84 UTM ${z}${s ? 'S' : ''}`, short: `UTM ${z}`, hidden: true, kind: 'tm', dom: z * 6 - 183, half: 3 }, `+proj=utm +zone=${z}${s} +datum=WGS84 +units=m +no_defs`);
  return code;
}

/** "urn:ogc:def:crs:EPSG::5254", "EPSG:5254", "...epsg.xml#5254" -> { code, strict } */
export function parseSrs(s) {
  if (!s) return null;
  s = String(s).trim();
  if (/CRS:?84|OGC.*84$/i.test(s)) return { code: 'EPSG:4326', strict: false, raw: s };
  const m = s.match(/(\d{4,6})\s*$/);
  if (!m) return { code: null, raw: s };
  // urn / http://www.opengis.net/def biçimi EPSG'nin resmi eksen sırasını kullanır (enlem önce)
  return { code: ensure(+m[1]), strict: /urn:|opengis\.net\/def/i.test(s), raw: s };
}

const R = 6378137, D = Math.PI / 180;
export const mercToLL = c => [c[0] / R / D, (2 * Math.atan(Math.exp(c[1] / R)) - Math.PI / 2) / D];
export const llToMerc = c => [c[0] * D * R, R * Math.log(Math.tan(Math.PI / 4 + c[1] * D / 2))];

const cv = {};
const conv = code => cv[code] || (cv[code] = proj4('EPSG:4326', code));
export function toLL(code, c) {
  if (code === 'EPSG:4326') return [c[0], c[1]];
  if (code === 'EPSG:3857') return mercToLL(c);
  return conv(code).inverse([c[0], c[1]]);
}
export function fromLL(code, c) {
  if (code === 'EPSG:4326') return [c[0], c[1]];
  if (code === 'EPSG:3857') return llToMerc(c);
  return conv(code).forward([c[0], c[1]]);
}
const withZ = (c, o) => { if (c.length > 2) o.push(c[2]); return o; };
/** Kaynak sistem -> harita (3857) */
export const toMap = (code, c) => withZ(c, llToMerc(toLL(code, c)));
/** Harita (3857) -> hedef sistem */
export const fromMap = (code, c) => withZ(c, fromLL(code, mercToLL(c)));

export const zoneFor = lon => 'EPSG:' + (5253 + Math.min(6, Math.max(0, Math.round((lon - 27) / 3))));
/** Ölçüm düzlemi: coğrafi sistem seçiliyse boylama uyan 3° dilim. */
export const planeFor = (code, lon) => CRS[code]?.kind === 'tm' ? code : zoneFor(lon);
export const inTurkey = ([lon, lat]) => lon > 25 && lon < 45.5 && lat > 35 && lat < 42.7;
export const crsLabel = code => CRS[code]?.name || code;

// İl merkezleri: yalnızca "nereye düşüyor" ipucu için, yaklaşık konumlar.
const IL = 'Adana,35.32,37.00;Adıyaman,38.28,37.76;Afyonkarahisar,30.54,38.76;Ağrı,43.05,39.72;Amasya,35.83,40.65;Ankara,32.85,39.93;Antalya,30.71,36.89;Artvin,41.82,41.18;Aydın,27.84,37.85;Balıkesir,27.89,39.65;Bilecik,29.98,40.14;Bingöl,40.50,38.88;Bitlis,42.11,38.40;Bolu,31.61,40.74;Burdur,30.29,37.72;Bursa,29.06,40.19;Çanakkale,26.41,40.15;Çankırı,33.61,40.60;Çorum,34.95,40.55;Denizli,29.09,37.77;Diyarbakır,40.23,37.91;Edirne,26.56,41.68;Elazığ,39.22,38.68;Erzincan,39.49,39.75;Erzurum,41.27,39.90;Eskişehir,30.52,39.78;Gaziantep,37.38,37.06;Giresun,38.39,40.91;Gümüşhane,39.48,40.46;Hakkari,43.74,37.58;Hatay,36.16,36.20;Isparta,30.55,37.76;Mersin,34.64,36.80;İstanbul,28.98,41.01;İzmir,27.14,38.42;Kars,43.10,40.60;Kastamonu,33.78,41.38;Kayseri,35.49,38.73;Kırklareli,27.22,41.73;Kırşehir,34.16,39.15;Kocaeli,29.92,40.77;Konya,32.49,37.87;Kütahya,29.98,39.42;Malatya,38.31,38.35;Manisa,27.43,38.61;Kahramanmaraş,36.92,37.58;Mardin,40.74,37.31;Muğla,28.36,37.22;Muş,41.49,38.74;Nevşehir,34.71,38.62;Niğde,34.68,37.97;Ordu,37.88,40.98;Rize,40.52,41.02;Sakarya,30.40,40.76;Samsun,36.33,41.29;Siirt,41.94,37.93;Sinop,35.15,42.03;Sivas,37.02,39.75;Tekirdağ,27.51,40.98;Tokat,36.55,40.31;Trabzon,39.72,41.00;Tunceli,39.55,39.11;Şanlıurfa,38.79,37.16;Uşak,29.41,38.68;Van,43.38,38.49;Yozgat,34.81,39.82;Zonguldak,31.79,41.45;Aksaray,34.03,38.37;Bayburt,40.23,40.26;Karaman,33.22,37.18;Kırıkkale,33.51,39.85;Batman,41.13,37.88;Şırnak,42.46,37.52;Bartın,32.34,41.64;Ardahan,42.70,41.11;Iğdır,44.04,39.92;Yalova,29.27,40.65;Karabük,32.62,41.20;Kilis,37.12,36.72;Osmaniye,36.25,37.07;Düzce,31.16,40.84'
  .split(';').map(s => { const [n, a, b] = s.split(','); return { n, c: [+a, +b] }; });
export function nearCity(ll) {
  if (!ll || !isFinite(ll[0]) || !inTurkey(ll)) return null;
  let best, bd = 1e9;
  for (const p of IL) { const d = Math.hypot((p.c[0] - ll[0]) * Math.cos(ll[1] * D), p.c[1] - ll[1]); if (d < bd) { bd = d; best = p; } }
  return { name: best.n, km: bd * 111 };
}

export function dms(v, isLat) {
  const h = isLat ? (v < 0 ? 'G' : 'K') : (v < 0 ? 'B' : 'D');
  let t = Math.round(Math.abs(v) * 3600 * 1e4) / 1e4;
  const d = Math.floor(t / 3600); t -= d * 3600;
  const m = Math.floor(t / 60); t -= m * 60;
  return `${d}° ${String(m).padStart(2, '0')}′ ${t.toFixed(4).padStart(7, '0')}″ ${h}`;
}
