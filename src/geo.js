// Düzlem geometri: alan, uzunluk, semt, yay bölme, kağıt koordinatlarla çalışır.
import { fromMap, mercToLL, planeFor } from './crs.js';

export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Semt (açıklık açısı): kuzeyden saat yönünde, grad (0-400). */
export function semt(a, b) {
  let g = Math.atan2(b[0] - a[0], b[1] - a[1]) * 200 / Math.PI;
  if (g < 0) g += 400;
  return g >= 399.99995 ? 0 : g;
}
export const polar = (a, grad, d) => { const t = grad * Math.PI / 200; return [a[0] + d * Math.sin(t), a[1] + d * Math.cos(t)]; };
export function pathLen(p, closed) {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]);
  if (closed && p.length > 2) s += dist(p[p.length - 1], p[0]);
  return s;
}
export function ringArea(p) {
  if (p.length < 3) return 0;
  const [x0, y0] = p[0];
  let s = 0;
  for (let i = 1; i < p.length - 1; i++) s += (p[i][0] - x0) * (p[i + 1][1] - y0) - (p[i + 1][0] - x0) * (p[i][1] - y0);
  return s / 2;
}
export const same = (a, b, t = 1e-9) => Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t;
/** Kapanış köşesi tekrarını atar. */
export const openRing = r => r.length > 1 && same(r[0], r[r.length - 1]) ? r.slice(0, -1) : r;
export const closeRing = r => r.length && !same(r[0], r[r.length - 1]) ? [...r, r[0]] : r;

/** Harita (3857) geometrisi -> ölçüm düzleminde alan / çevre / uzunluk */
export function measure(type, coords, crs) {
  const first = coords.flat(Infinity);
  const plane = planeFor(crs, mercToLL([first[0], first[1]])[0]);
  const P = c => fromMap(plane, c);
  let area = 0, length = 0;
  const poly = rings => rings.forEach((r, i) => {
    const q = openRing(r).map(P);
    area += (i ? -1 : 1) * Math.abs(ringArea(q));
    length += pathLen(q, true);
  });
  if (type === 'Polygon') poly(coords);
  else if (type === 'MultiPolygon') coords.forEach(poly);
  else if (type === 'LineString') length = pathLen(coords.map(P));
  else if (type === 'MultiLineString') coords.forEach(l => length += pathLen(l.map(P)));
  return { area, length, plane };
}

export function nearestOnSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return [a[0] + t * dx, a[1] + t * dy];
}
/** Kendini kesen halka var mı? (küçük halkalar için) */
export function selfIntersects(r) {
  const n = r.length;
  if (n < 4 || n > 400) return false;
  const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = r[i], b = r[i + 1], c = r[j], d = r[(j + 1) % n];
    if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return true;
  }
  return false;
}

// Yaylar: kiriş yüksekliği (sagitta) hatası yaklaşık 1 cm olacak kadar sık bölünür.
const steps = (r, sweep) => Math.min(180, Math.max(4, Math.ceil(Math.abs(sweep) / Math.max(0.03, 2 * Math.acos(Math.max(0.2, 1 - 0.01 / Math.max(r, 0.02)))))));
export function arc(cx, cy, r, a0, a1, z) {
  let sw = a1 - a0;
  while (sw <= 1e-12) sw += 2 * Math.PI;
  const n = steps(r, sw), o = [];
  for (let i = 0; i <= n; i++) { const t = a0 + sw * i / n; o.push(pt(cx + r * Math.cos(t), cy + r * Math.sin(t), z)); }
  return o;
}
export const pt = (x, y, z) => z ? [x, y, z] : [x, y];
/** Bulge'lı kenarı ara noktalarla açar (başlangıç hariç, bitiş dahil). */
export function bulgeSeg(a, b, bulge, z) {
  if (!bulge || same(a, b)) return [pt(b[0], b[1], b[2])];
  const th = 4 * Math.atan(bulge), c = dist(a, b), r = c / (2 * Math.sin(Math.abs(th) / 2));
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, h = c / 2 * (1 - bulge * bulge) / (2 * bulge);
  const cx = mx - (b[1] - a[1]) / c * h, cy = my + (b[0] - a[0]) / c * h;
  const s = Math.atan2(a[1] - cy, a[0] - cx), n = steps(r, th), o = [];
  for (let i = 1; i < n; i++) { const t = s + th * i / n; o.push(pt(cx + r * Math.cos(t), cy + r * Math.sin(t), z)); }
  o.push(pt(b[0], b[1], b[2]));
  return o;
}
export function ellipse(cx, cy, mx, my, ratio, t0, t1, z) {
  const a = Math.hypot(mx, my), ph = Math.atan2(my, mx), b = a * ratio;
  if (t1 <= t0 + 1e-12) t1 += 2 * Math.PI;
  const n = steps(a, t1 - t0), o = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + (t1 - t0) * i / n, x = a * Math.cos(t), y = b * Math.sin(t);
    o.push(pt(cx + x * Math.cos(ph) - y * Math.sin(ph), cy + x * Math.sin(ph) + y * Math.cos(ph), z));
  }
  return o;
}
/** B-spline (De Boor). */
export function spline(deg, knots, cps, w) {
  const n = cps.length;
  if (n < 2) return cps;
  if (!knots || knots.length < n + deg + 1) return cps.map(c => pt(c[0], c[1], c[2]));
  const lo = knots[deg], hi = knots[n], N = Math.min(400, Math.max(16, n * 8)), o = [];
  for (let s = 0; s <= N; s++) {
    const u = lo + (hi - lo) * s / N;
    let k = deg;
    while (k < n - 1 && u >= knots[k + 1]) k++;
    const d = [];
    for (let j = 0; j <= deg; j++) { const c = cps[j + k - deg], q = w?.[j + k - deg] || 1; d.push([c[0] * q, c[1] * q, q]); }
    for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) {
      const i = j + k - deg, den = knots[i + deg - r + 1] - knots[i], a = den ? (u - knots[i]) / den : 0;
      for (let q = 0; q < 3; q++) d[j][q] = (1 - a) * d[j - 1][q] + a * d[j][q];
    }
    o.push([d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]]);
  }
  return o;
}
