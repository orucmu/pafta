// Veri kümeleri (her açılan dosya bir küme), öğeler, geri alma ve otomatik kayıt
import Feature from 'ol/Feature.js';
import VectorSource from 'ol/source/Vector.js';
import Point from 'ol/geom/Point.js';
import LineString from 'ol/geom/LineString.js';
import Polygon from 'ol/geom/Polygon.js';
import MultiPoint from 'ol/geom/MultiPoint.js';
import MultiLineString from 'ol/geom/MultiLineString.js';
import MultiPolygon from 'ol/geom/MultiPolygon.js';
import { S, emit, uid, savePrefs } from './state.js';
import * as db from './store.js';
import { closeRing } from './geo.js';

const G = { Point, LineString, Polygon, MultiPoint, MultiLineString, MultiPolygon };
export const MINE = 'Çizimlerim';
export const PALETTE = ['#ff2d2d', '#ffd400', '#00e5ff', '#57ff57', '#ff66ff', '#ff9500', '#ffffff', '#4d94ff'];

/** Tüm köşeler aynı boyutta olsun (kot varsa hepsinde), halkalar kapansın. */
export function norm(type, c) {
  let z = false;
  (function look(x) { if (typeof x[0] === 'number') { if (x[2]) z = true; } else x.forEach(look); })(c);
  const fix = x => typeof x[0] === 'number' ? (z ? [x[0], x[1], x[2] || 0] : [x[0], x[1]]) : x.map(fix);
  c = fix(c);
  if (type === 'Polygon') return c.map(closeRing);
  if (type === 'MultiPolygon') return c.map(p => p.map(closeRing));
  return c;
}
export const makeGeom = (type, c) => { c = norm(type, c); let f = c; while (Array.isArray(f[0])) f = f[0]; return new G[type](c, f.length > 2 ? 'XYZ' : 'XY'); };

const KEYS = ['name', 'note', 'lay', 'color', 'txt', 'sym', 'noLabel', 'props'];
export function toFeature(p) {
  const f = new Feature();
  f.setId(p.id || uid());
  for (const k of KEYS) if (p[k] !== undefined && p[k] !== null && p[k] !== '') f.set(k, p[k], true);
  f.setGeometry(makeGeom(p.t, p.c));
  return f;
}
export function toPlain(f) {
  const g = f.getGeometry(), o = { id: f.getId(), t: g.getType(), c: g.getCoordinates() };
  for (const k of KEYS) { const v = f.get(k); if (v !== undefined) o[k] = v; }
  return o;
}
/** Dışa aktarma / ölçüm için sade öğe */
export const toExport = f => { const g = f.getGeometry(), d = f.ds, l = f.get('lay'); return { type: g.getType(), coords: g.getCoordinates(), name: f.get('name') || '', note: f.get('note') || '', layer: l, layerColor: d.subs[l]?.color, color: f.get('color'), txt: f.get('txt'), sym: f.get('sym'), noLabel: f.get('noLabel'), props: f.get('props') || {}, label: g.getType() === 'Polygon' ? g.getInteriorPoint().getCoordinates().slice(0, 2) : null }; };

export function makeDs(o) {
  const ds = { id: uid(), name: 'Katman', kind: 'import', fmt: '', visible: true, subs: {}, order: Date.now(), ...o, src: new VectorSource({ wrapX: false }) };
  delete ds.feats;
  addFeats(ds, o.feats || []);
  return ds;
}
export function addFeats(ds, plain) {
  const fs = plain.map(p => { const f = toFeature(p); f.ds = ds; sub(ds, f.get('lay') || 'Çizim'); return f; });
  ds.src.addFeatures(fs);
  return fs;
}
export function sub(ds, name, color) { return ds.subs[name] ||= { color: color || (ds.kind === 'draw' ? PALETTE[0] : ds.color || PALETTE[Object.keys(ds.subs).length % 6 + 1]), on: true }; }
export const shown = f => f.ds.visible && f.ds.subs[f.get('lay')]?.on !== false;
export const count = ds => ds.src.getFeatures().length;
export const allFeatures = () => S.datasets.flatMap(d => d.src.getFeatures());
export const drawDs = () => {
  let d = S.datasets.find(d => d.kind === 'draw');
  if (!d) { d = makeDs({ name: MINE, kind: 'draw', order: Date.now() }); addDs(d); }
  return d;
};
export function addDs(d) { S.datasets.push(d); S.datasets.sort((a, b) => a.order - b.order); emit('datasets'); dirty(d); }
export function removeDs(d) { S.datasets = S.datasets.filter(x => x !== d); emit('datasets'); db.del('datasets', d.id).catch(() => {}); }

// --- Kayıt
const pend = new Map();
let warned = false;
export function dirty(d) {
  clearTimeout(pend.get(d));
  pend.set(d, setTimeout(() => save(d), 500));
}
async function save(d) {
  clearTimeout(pend.get(d)); pend.delete(d);
  if (!S.datasets.includes(d)) return;
  const { src, layer, ...rest } = d;
  try {
    await db.put('datasets', { ...rest, project: S.project.id, feats: src.getFeatures().map(toPlain) });
    S.project.updated = Date.now(); await db.put('projects', S.project); savePrefs();
  } catch (e) { console.error(e); if (!warned) { warned = true; emit('toast', { text: 'Telefona kaydedilemedi. Çalışmanızı kaybetmemek için dışa aktarın.' }); } }
}
export const flush = () => Promise.all([...pend.keys()].map(save));

export async function loadProject(p) {
  await flush();
  S.datasets = [];
  let rows = [];
  if (!p) {
    try { const ps = await db.all('projects'); p = ps.find(x => x.id === S.project?.id) || ps.sort((a, b) => b.updated - a.updated)[0]; } catch { /* depo yok */ }
  }
  if (!p) p = { id: uid(), name: 'Projem', created: Date.now(), updated: Date.now() };
  S.project = p;
  try { await db.put('projects', p); rows = await db.byProject(p.id); } catch { /* depo yok */ }
  undo.length = redo.length = 0;
  S.datasets = rows.sort((a, b) => a.order - b.order).map(makeDs);
  savePrefs(); emit('datasets'); emit('project');
}
export const listProjects = () => db.all('projects').then(a => a.sort((x, y) => y.updated - x.updated)).catch(() => [S.project]);
export async function deleteProject(p) { for (const d of await db.byProject(p.id)) await db.del('datasets', d.id); await db.del('projects', p.id); }
export const saveProject = () => db.put('projects', S.project).catch(() => {});

// --- Geri al / yinele: her adım [{ ds, id, a: önce, b: sonra }]
export const undo = [], redo = [];
export function commit(changes) {
  for (const c of changes) put(c, 'b');
  undo.push(changes); redo.length = 0;
  if (undo.length > 100) undo.shift();
  emit('edit');
}
function put(c, side) {
  const p = c[side], ds = c.ds, old = ds.src.getFeatureById(c.id);
  if (old) ds.src.removeFeature(old);
  if (p) { const [f] = addFeats(ds, [p]); if (S.sel && S.sel.getId() === c.id) S.sel = f; }
  else if (S.sel?.getId() === c.id) S.sel = null;
  if (!S.datasets.includes(ds)) addDs(ds);
  dirty(ds);
}
export function step(from, to, side) {
  const c = from.pop();
  if (!c) return false;
  for (const x of side === 'a' ? [...c].reverse() : c) put(x, side);
  to.push(c); emit('edit'); emit('select');
  return true;
}
export const doUndo = () => step(undo, redo, 'a');
export const doRedo = () => step(redo, undo, 'b');
export const change = (f, patch) => { const a = toPlain(f), b = { ...a, ...patch }; for (const k in patch) if (patch[k] === null || patch[k] === '') delete b[k]; commit([{ ds: f.ds, id: a.id, a, b }]); return f.ds.src.getFeatureById(a.id); };
