import { decode, head } from './text.js';
export function parseXml(buf) {
  const enc = head(buf, 200).match(/encoding=["']([\w-]+)["']/i)?.[1];
  const txt = decode(buf, enc).replace(/^\uFEFF/, '').replace(/^\s+(?=<\?xml)/, '').replace(/^<\?xml[^>]*\?>/, '');
  const doc = new DOMParser().parseFromString(txt, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length && !doc.documentElement.children.length) throw new Error('Dosya bozuk: XML okunamadı.');
  return doc;
}
export const kids = (el, name) => { const o = []; for (const c of el.children) if (!name || c.localName === name) o.push(c); return o; };
export const kid = (el, name) => { for (const c of el.children) if (c.localName === name) return c; return null; };
export const all = (el, name) => el.getElementsByTagNameNS('*', name);
export const text = el => el ? el.textContent.trim() : '';
export const stripHtml = s => /<[a-z]/i.test(s) ? new DOMParser().parseFromString(s.replace(/<\/(tr|p|div|li)>|<br\s*\/?>/gi, '$&\n'), 'text/html').body.textContent.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim() : s;
