/* Modo local (navegador normal, p. ej. GitHub Pages): sustitutos de las capacidades `db`, `user` y `assets`
   de Claude, con la MISMA API, guardados en IndexedDB de este navegador.
   - db.js los usa en lugar de window.claude.use(...); el resto de la app no sabe la diferencia.
   - Documentos con la misma ruta que en la base de datos de Claude: data/users/local/ws_demo/<colección>/<id>.
   - Los cambios se avisan a las suscripciones (onSnapshot) de esta pestaña y de las demás (BroadcastChannel).
   Solo se activa si Cu.env.local; dentro de Claude este archivo no hace nada. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  if (!Cu.env || !Cu.env.local) return;
  const { clone, uid } = Cu.util;
  const DBN = 'cuaderno-web';

  /* ---------- IndexedDB ---------- */
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open(DBN, 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          d.createObjectStore('docs', { keyPath: 'path' }).createIndex('parent', 'parent');
          d.createObjectStore('assets', { keyPath: 'id' });
        };
        r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
        r.onerror = () => rej(r.error);
        r.onblocked = () => rej(new Error('blocked'));
      } catch (e) { rej(e); }
    });
    dbp.catch(() => { dbp = null; });
    return dbp;
  }
  const fail = (e) => ({ code: e && e.name === 'QuotaExceededError' ? 'quota_exceeded' : 'local_error', message: (e && e.message) || String(e) });
  /** Ejecuta fn(store) en una transacción; resuelve con el resultado de la última petición al terminar */
  async function tx(store, mode, fn) {
    let d; try { d = await open(); } catch (e) { throw fail(e); }
    return new Promise((res, rej) => {
      let t; try { t = d.transaction(store, mode); } catch (e) { rej(fail(e)); return; }
      let out; const r = fn(t.objectStore(store));
      if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = t.onabort = () => rej(fail(t.error));
    });
  }
  const parentOf = (path) => path.slice(0, path.lastIndexOf('/'));
  const idOf = (path) => path.slice(path.lastIndexOf('/') + 1);
  const readDoc = (path) => tx('docs', 'readonly', (s) => s.get(path)).then((r) => (r ? r.data : undefined));
  const readCol = (col) => tx('docs', 'readonly', (s) => s.index('parent').getAll(col)).then((rs) => rs || []);

  /* ---------- Avisos de cambios ---------- */
  const docWatchers = new Map(); // ruta → Set(fn(data))
  const colWatchers = new Map(); // ruta de colección → Set(fn(path, data))
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel(DBN) : null;
  function notify(path, data) {
    (docWatchers.get(path) || []).forEach((fn) => fn(data));
    (colWatchers.get(parentOf(path)) || []).forEach((fn) => fn(path, data));
  }
  function changed(path, data) { notify(path, data); if (bc) bc.postMessage({ path }); }
  const addTo = (map, k, fn) => { (map.get(k) || map.set(k, new Set()).get(k)).add(fn); return () => { const s = map.get(k); if (s) { s.delete(fn); if (!s.size) map.delete(k); } }; };

  /* ---------- Instantáneas (misma forma que la base de datos de Claude) ---------- */
  const docSnap = (path, data) => ({ id: idOf(path), exists: data !== undefined, data: () => (data === undefined ? undefined : clone(data)) });
  const querySnap = (docs, changes) => ({ docs, size: docs.length, empty: !docs.length, docChanges: () => changes || docs.map((doc) => ({ type: 'added', doc })) });

  /* ---------- Escrituras ---------- */
  async function setDoc(path, data) {
    const v = clone(data);
    await tx('docs', 'readwrite', (s) => s.put({ path, parent: parentOf(path), data: v }));
    changed(path, v);
  }
  async function updateDoc(path, patch) {
    let v;
    await tx('docs', 'readwrite', (s) => {
      const r = s.get(path);
      r.onsuccess = () => { if (!r.result) { r.transaction.abort(); return; } v = { ...r.result.data, ...clone(patch) }; s.put({ path, parent: parentOf(path), data: v }); };
    }).catch((e) => { throw v === undefined ? { code: 'not_found' } : e; });
    changed(path, v);
  }
  async function deleteDoc(path) {
    await tx('docs', 'readwrite', (s) => s.delete(path));
    changed(path, undefined);
  }

  /* ---------- Referencias ---------- */
  function docRef(path) {
    return {
      id: idOf(path), path,
      collection: (name) => colRef(path + '/' + name),
      get: async () => docSnap(path, await readDoc(path)),
      set: (data) => setDoc(path, data),
      update: (patch) => updateDoc(path, patch),
      delete: () => deleteDoc(path),
      onSnapshot(onNext, onErr) {
        let live = true, ready = false; const pending = [];
        const off = addTo(docWatchers, path, (data) => { if (!live) return; if (ready) onNext(docSnap(path, data)); else pending.push(data); });
        readDoc(path).then((data) => {
          if (!live) return;
          ready = true; onNext(docSnap(path, pending.length ? pending.at(-1) : data));
        }).catch((e) => { if (live && onErr) onErr(e); });
        return () => { live = false; off(); };
      },
    };
  }
  const OPS = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b };
  function query(col, q) {
    const field = (r, f) => (r.data && r.data[f] !== undefined ? r.data[f] : f === 'id' ? idOf(r.path) : undefined);
    return {
      where: (f, op, v) => query(col, { ...q, filters: [...q.filters, [f, op, v]] }),
      orderBy: (f, dir = 'asc') => query(col, { ...q, order: [f, dir] }),
      limit: (n) => query(col, { ...q, lim: n }),
      async get() {
        let rs = await readCol(col);
        for (const [f, op, v] of q.filters) { const t = OPS[op]; if (!t) throw { code: 'invalid_argument' }; rs = rs.filter((r) => t(field(r, f), v)); }
        const [of, dir] = q.order || ['id', 'asc'];
        rs.sort((a, b) => { const x = field(a, of), y = field(b, of); const c = x < y ? -1 : x > y ? 1 : 0; return dir === 'desc' ? -c : c; });
        if (q.lim != null) rs = rs.slice(0, q.lim);
        return querySnap(rs.map((r) => docSnap(r.path, r.data)));
      },
    };
  }
  function colRef(col) {
    const base = query(col, { filters: [], order: null, lim: null });
    return {
      ...base, path: col,
      doc: (id) => docRef(col + '/' + (id || uid(20))),
      onSnapshot(onNext, onErr) {
        let live = true, ready = false; const pending = []; const docs = new Map();
        const apply = (path, data) => {
          const had = docs.has(path); const doc = docSnap(path, data);
          if (data === undefined) { if (!had) return; docs.delete(path); onNext(querySnap([...docs.values()], [{ type: 'removed', doc }])); return; }
          docs.set(path, doc); onNext(querySnap([...docs.values()], [{ type: had ? 'modified' : 'added', doc }]));
        };
        const off = addTo(colWatchers, col, (path, data) => { if (!live) return; if (ready) apply(path, data); else pending.push([path, data]); });
        readCol(col).then((rs) => {
          if (!live) return;
          rs.forEach((r) => docs.set(r.path, docSnap(r.path, r.data)));
          ready = true; onNext(querySnap([...docs.values()]));
          pending.splice(0).forEach(([p, d]) => apply(p, d));
        }).catch((e) => { if (live && onErr) onErr(e); });
        return () => { live = false; off(); };
      },
    };
  }

  /* ---------- Archivos (imágenes y copias) ---------- */
  const urls = new Map(); // id → objectURL
  async function loadAsset(id) {
    const a = await tx('assets', 'readonly', (s) => s.get(id)).catch(() => null);
    if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
    if (a && a.blob) urls.set(id, URL.createObjectURL(a.blob));
  }
  const assets = {
    async upload(blob, opts = {}) {
      const type = opts.type || blob.type || 'application/octet-stream';
      const b = blob.type === type ? blob : new Blob([blob], { type });
      const id = 'a' + uid(16);
      await tx('assets', 'readwrite', (s) => s.put({ id, blob: b, type, size: b.size, createdAt: Date.now() }));
      urls.set(id, URL.createObjectURL(b));
      if (bc) bc.postMessage({ asset: id });
      return { id, size: b.size, type };
    },
    async delete(id) {
      await tx('assets', 'readwrite', (s) => s.delete(id));
      if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
      if (bc) bc.postMessage({ asset: id });
    },
    async list() {
      const all = (await tx('assets', 'readonly', (s) => s.getAll())) || [];
      const bytes = all.reduce((n, a) => n + (a.size || 0), 0);
      let maxBytes = 1024 * 1048576;
      try { const e = await navigator.storage.estimate(); if (e && e.quota) maxBytes = e.quota; } catch (e) { /* valor por defecto */ }
      return { assets: all.map(({ id, size, type, createdAt }) => ({ id, size, type, createdAt })), usage: { bytes, files: all.length, maxBytes } };
    },
    /** URL para mostrar la imagen (síncrona: todas se preparan al abrir) */
    urlOf: (id) => urls.get(id) || null,
  };

  if (bc) bc.onmessage = (e) => {
    const m = e.data || {};
    if (m.path) readDoc(m.path).then((data) => notify(m.path, data)).catch(() => {});
    if (m.asset) loadAsset(m.asset);
  };

  /* ---------- Arranque: abrir la base y preparar las URL de las imágenes ---------- */
  const ready = (async () => {
    try { await open(); } catch (e) { throw { code: 'no_idb' }; }
    const all = (await tx('assets', 'readonly', (s) => s.getAll()).catch(() => [])) || [];
    all.forEach((a) => { if (a.blob) urls.set(a.id, URL.createObjectURL(a.blob)); });
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* opcional */ }
  })();
  ready.catch(() => {});

  Cu.localCaps = {
    ready,
    db: { doc: (path) => docRef(path), collection: (path) => colRef(path) },
    user: { id: async () => 'local' },
    assets,
  };
})();
