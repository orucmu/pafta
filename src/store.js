// IndexedDB: projeler ve veri kümeleri. Depo açılamazsa uygulama kayıtsız çalışmayı sürdürür.
let db;
const open = () => db ||= new Promise((ok, no) => {
  const r = indexedDB.open('pafta', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('datasets', { keyPath: 'id' }).createIndex('project', 'project'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (store, mode, f) => {
  const d = await open();
  return new Promise((ok, no) => { const t = d.transaction(store, mode), q = f(t.objectStore(store)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); });
};
export const put = (s, v) => run(s, 'readwrite', o => o.put(v));
export const del = (s, id) => run(s, 'readwrite', o => o.delete(id));
export const all = s => run(s, 'readonly', o => o.getAll());
export const byProject = id => run('datasets', 'readonly', o => o.index('project').getAll(id));
