// Metin çözme ve sayı okuma. Türkçe dosyalarda UTF-8, Windows-1254 ve DOS-857 görülür.
const CP857 = { 0x80: 'Ç', 0x81: 'ü', 0x87: 'ç', 0x8D: 'ı', 0x94: 'ö', 0x98: 'İ', 0x99: 'Ö', 0x9A: 'Ü', 0x9E: 'Ş', 0x9F: 'ş', 0xA6: 'Ğ', 0xA7: 'ğ' };

export function decode(buf, hint) {
  const u8 = new Uint8Array(buf);
  if (u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8);
  if (u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8);
  if (!/857/.test(hint || '')) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch { /* UTF-8 değil */ }
    if (hint && !/utf/i.test(hint)) { try { return new TextDecoder(hint).decode(u8); } catch { /* bilinmeyen kodlama */ } }
    return new TextDecoder('windows-1254').decode(u8);
  }
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += Array.from(u8.subarray(i, i + 8192), b => CP857[b] || String.fromCharCode(b)).join('');
  return s;
}
export const head = (buf, n = 4096) => new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(n, buf.byteLength)));

/** "485213.42", "485213,42", "485.213,42", "4 421 908.10" -> sayı ya da NaN */
export function num(s) {
  if (typeof s === 'number') return s;
  s = String(s ?? '').trim().replace(/[\s\u00a0\u202f']/g, '').replace(/^\+/, '');
  if (!/^-?[\d.,]+(e[+-]?\d+)?$/i.test(s) || !/\d/.test(s)) return NaN;
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = s.indexOf(',') === c ? s.replace(',', '.') : s.replace(/,/g, '');
  else if (d >= 0 && s.indexOf('.') !== d) s = s.replace(/\./g, '');
  return parseFloat(s);
}
