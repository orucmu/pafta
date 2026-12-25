// Küçük arayüz yardımcıları: öğe oluşturma, simgeler, alt panel, bildirim
export function h(tag, p, ...kids) {
  const e = document.createElement(tag);
  for (const k in p || {}) {
    const v = p[k];
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') e[k] = v;
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}
const I = {
  open: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v6M9.5 13.5 12 16l2.5-2.5',
  draw: 'M5 8l8-4 6 7-4 8-9-2zM5 8h.01M13 4h.01M19 11h.01M15 19h.01M6 17h.01',
  measure: 'M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2',
  layers: 'M12 4 3 9l9 5 9-5zM3.5 14 12 18.7 20.500 14',
  share: 'M12 15V4M8 7.500 12 3.500l4 4M6 11H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-1',
  gps: 'M12 2v3M12 19v3M2 12h3M19 12h3M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
  base: 'M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2zM9 3v16M15 5v16',
  undo: 'M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3', redo: 'M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3',
  check: 'M5 12.500l4.500 4.500L19 7', close: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14',
  eye: 'M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12zM12 9.300a2.700 2.700 0 1 0 0 5.400 2.700 2.700 0 0 0 0-5.400z',
  eyeoff: 'M4 4l16 16M9.500 5.800A10 10 0 0 1 12 5.500c6.500 0 10 6.500 10 6.500a17 17 0 0 1-3 3.700M6 7.500A16 16 0 0 0 2 12s3.500 6.500 10 6.500a10 10 0 0 0 4.500-1',
  more: 'M5 12h.01M12 12h.01M19 12h.01', edit: 'M4 20l1-5L16 4l4 4L9 19zM13.500 6.500l4 4', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  find: 'M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21zM12 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z',
  point: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 12h.01', line: 'M4 18 10 8l5 6 5-9', area: 'M5 8l8-4 6 7-4 8-9-2z',
  copy: 'M9 9h10v11H9zM5 15V4h10', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', down: 'M6 9l6 6 6-6', back: 'M15 5l-7 7 7 7', zoom: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.300-1 .800-1 1.500M12 16.500h.01', send: 'M12 3l7 17-7-4-7 4z',
};
export function icon(n, s = 24) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: s, height: s, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) e.setAttribute(k, v);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', I[n]); e.append(p);
  return e;
}
export const $ = id => document.getElementById(id);
export const btn = (label, onclick, o = {}) => h('button', { type: 'button', class: 'btn ' + (o.kind || ''), onclick, disabled: o.disabled, 'aria-pressed': o.pressed === undefined ? null : String(o.pressed) }, o.icon && icon(o.icon, 20), label);
// Düğme grupları <label> içine konmaz: etiket, dokunuşu ilk düğmeye yönlendirir.
export const field = (label, input, hint) => h(/^(INPUT|SELECT|TEXTAREA)$/.test(input.tagName) ? 'label' : 'div', { class: 'field' }, h('span', null, label), input, hint && h('small', null, hint));
export const toggle = (label, on, f, hint) => { const i = h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: () => f(i.checked) }); return h('label', { class: 'toggle' }, h('span', null, label, hint && h('small', null, hint)), i); };
export const seg = (opts, val, f, label) => { const g = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }); const draw = () => g.replaceChildren(...opts.map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === val), onclick: () => { val = v; draw(); f(v); } }, t))); draw(); return g; };

// --- Alt panel (aynı anda tek panel)
let cur = null;
export const sheetOpen = () => cur;
export function sheet({ title, body, foot, tall, onclose, cls = '', back }) {
  closeSheet(true); untoast();
  const el = h('section', { class: `sheet ${tall ? 'tall' : ''} ${cls}`, role: 'dialog', 'aria-label': typeof title === 'string' ? title : 'Panel' });
  const head = h('header', null, h('i', { class: 'grip' }), back && h('button', { type: 'button', class: 'ib', 'aria-label': 'Geri', onclick: back }, icon('back')), typeof title === 'string' ? h('h2', null, title) : title, h('button', { type: 'button', class: 'ib', 'aria-label': 'Kapat', onclick: () => closeSheet() }, icon('close')));
  const main = h('div', { class: 'body' }, body);
  el.append(head, main, foot ? h('footer', null, foot) : '');
  let y0 = null;
  head.addEventListener('pointerdown', e => { if (e.target.closest('button,input')) return; y0 = e.clientY; head.setPointerCapture(e.pointerId); });
  head.addEventListener('pointermove', e => { if (y0 !== null) el.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const up = e => { if (y0 === null) return; const d = e.clientY - y0; y0 = null; if (d > 70) closeSheet(); else el.style.transform = ''; };
  head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
  $('sheets').append(el);
  const me = cur = { el, body: main, onclose };
  document.body.classList.add('has-sheet'); document.body.classList.toggle('has-card', cls === 'card');
  watch?.observe(el);
  layoutCb();
  return me;
}
export function closeSheet(silent) {
  if (!cur) return;
  const c = cur; cur = null;
  watch?.unobserve(c.el); c.el.remove(); document.body.classList.remove('has-sheet', 'has-card');
  c.onclose?.();
  if (!silent) layoutCb();
}
let layoutCb = () => {};
// Panelin boyu içeriğiyle değişir; harita ortası ve ölçek çubuğu ona uyar.
const watch = window.ResizeObserver && new ResizeObserver(() => layoutCb());
export const onLayout = f => { layoutCb = f; watch?.observe($('dock')); watch?.observe($('strip')); };

let tt, shownAt = 0, sticky = false;
/** Yeni bir ekrana geçilince eski bildirimi kaldırır; o anda verilmiş ya da düğmeli bildirim kalır. */
export const untoast = force => { if (force || (!sticky && Date.now() - shownAt > 400)) $('toast').classList.remove('on'); };
export function toast(text, action, fn, ms = Math.max(2600, text.length * 70, action ? 6000 : 0)) {
  const t = $('toast'); shownAt = Date.now(); sticky = !!action;
  t.replaceChildren(h('span', null, text), action ? h('button', { type: 'button', onclick: () => { t.classList.remove('on'); fn(); } }, action) : '');
  t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms);
}
export async function copy(text, what = 'Kopyalandı') {
  try { await navigator.clipboard.writeText(text); toast(what); }
  catch { const a = h('textarea', { style: 'position:fixed;opacity:0' }); a.value = text; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); toast(what); }
}
export const busy = t => { $('busy').hidden = !t; $('busy').lastElementChild.textContent = t || ''; };
export const paint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
