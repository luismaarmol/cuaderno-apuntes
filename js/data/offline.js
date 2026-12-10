/* Copia de lectura sin conexión (fase 5).
   Guarda en ESTE dispositivo (IndexedDB) una copia de tus páginas, su contenido y, si quieres, las imágenes.
   No sustituye a la base de datos: solo sirve para seguir leyendo si la conexión falla o la base de datos no responde.
   - Fichas, proyectos y ajustes: se copian unos segundos después de cada cambio.
   - Contenido: al cargar el índice de búsqueda (que se hace solo, en segundo plano, al abrir) y cada vez que guardas.
   - Imágenes: después del contenido, hasta 60 MB (las más recientes primero). */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { bus, ls, debounce } = Cu.util;
  const DBN = 'cuaderno-demo-offline';
  const IMG_BUDGET = 60 * 1048576;

  const enabled = () => ls.get('offline', true) !== false;
  const withImages = () => ls.get('offlineImg', true) !== false;

  /* ---------- IndexedDB mínimo ---------- */
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open(DBN, 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('img'); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
        r.onblocked = () => rej(new Error('blocked'));
      } catch (e) { rej(e); }
    });
    dbp.catch(() => { dbp = null; });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode); const s = t.objectStore(store); let out;
      const r = fn(s); if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error);
    });
  }
  const get = (k, st = 'kv') => tx(st, 'readonly', (s) => s.get(k));
  const put = (k, v, st = 'kv') => tx(st, 'readwrite', (s) => s.put(v, k));
  const keys = (st) => tx(st, 'readonly', (s) => s.getAllKeys());
  const safe = (p) => p.catch((e) => { console.warn('Copia sin conexión no disponible', e); return null; });

  /* ---------- Escritura ---------- */
  const saveSnap = debounce(() => {
    if (!enabled() || !Cu.store.state.ready || Cu.store.state.offline) return;
    const s = Cu.store.state;
    safe(put('snap', { at: Date.now(), uid: Cu.db.uid, meta: s.meta, subjects: [...s.subjects.values()], pages: [...s.pages.values()] }));
  }, 3000);
  bus.on('pages', saveSnap); bus.on('subjects', saveSnap); bus.on('meta', saveSnap);

  function putContents(list) {
    if (!enabled() || !list.length) return;
    safe(tx('kv', 'readwrite', (s) => { list.forEach((c) => s.put({ id: c.id, blocks: c.blocks, updatedAt: c.updatedAt || Date.now() }, 'c:' + c.id)); }));
  }
  bus.on('contents-batch', putContents);
  bus.on('content-saved', ({ id, blocks }) => putContents([{ id, blocks }]));
  bus.on('content-loaded', (c) => putContents([c]));

  /* ---------- Imágenes ---------- */
  let syncing = false;
  async function syncImages() {
    if (syncing || !enabled() || !withImages() || !navigator.onLine || Cu.store.state.offline) return;
    syncing = true;
    try {
      const have = new Set(await keys('img'));
      let used = (await get('imgBytes')) || 0;
      // primero las imágenes de las páginas modificadas más recientemente
      const pages = Cu.store.livePages().sort((a, b) => b.updatedAt - a.updatedAt);
      const ids = [];
      for (const p of pages) {
        if (p.cover && p.cover.type === 'image' && p.cover.assetId) ids.push(p.cover.assetId);
        Cu.search.assetsOf(p.id).forEach((a) => ids.push(a));
      }
      for (const id of [...new Set(ids)]) {
        if (have.has(id)) continue;
        if (used > IMG_BUDGET || !navigator.onLine) break;
        try {
          const r = await fetch(Cu.images.url(id)); if (!r.ok) continue;
          const blob = await r.blob(); if (used + blob.size > IMG_BUDGET) continue;
          await put(id, blob, 'img'); used += blob.size; await put('imgBytes', used);
        } catch (e) { /* se reintentará otro día */ }
        await Cu.util.sleep(150);
      }
      await put('imgAt', Date.now());
    } catch (e) { console.warn(e); }
    syncing = false;
    bus.emit('offline-info');
  }

  /** Tras arrancar: carga en segundo plano todo el contenido (lo usa también la búsqueda) y luego las imágenes */
  function start() {
    if (!enabled()) return;
    const go = () => Cu.search.ensure().then(() => { put('contentAt', Date.now()).catch(() => {}); bus.emit('offline-info'); return syncImages(); }).catch(() => {});
    if ('requestIdleCallback' in window) setTimeout(() => requestIdleCallback(go, { timeout: 8000 }), 4000); else setTimeout(go, 5000);
  }

  /* ---------- Lectura ---------- */
  async function load() { return safe(get('snap')); }
  async function getContent(id) { return safe(get('c:' + id)); }
  const urls = new Map();
  async function imageUrl(id) {
    if (urls.has(id)) return urls.get(id);
    const b = await safe(get(id, 'img')); if (!b) return null;
    const u = URL.createObjectURL(b); urls.set(id, u); return u;
  }
  // Si una imagen no carga (sin conexión), se busca en la copia del dispositivo
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || img.dataset.offTried) return;
    const m = (img.getAttribute('src') || '').match(/\/_blob\/([^/?#]+)/); if (!m) return;
    img.dataset.offTried = '1';
    imageUrl(m[1]).then((u) => { if (u) img.src = u; });
  }, true);

  async function info() {
    const snap = await safe(get('snap'));
    const k = (await safe(keys('kv'))) || [];
    return {
      at: snap ? snap.at : 0, pages: snap ? snap.pages.filter((p) => !p.deletedAt).length : 0,
      contents: k.filter((x) => String(x).startsWith('c:')).length,
      images: ((await safe(keys('img'))) || []).length, imgBytes: (await safe(get('imgBytes'))) || 0,
      contentAt: (await safe(get('contentAt'))) || 0,
    };
  }
  async function clear() {
    urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear();
    await safe(tx('kv', 'readwrite', (s) => s.clear())); await safe(tx('img', 'readwrite', (s) => s.clear()));
    bus.emit('offline-info');
  }
  function setEnabled(v) { ls.set('offline', !!v); if (v) { saveSnap(); start(); } else clear(); }
  function setImages(v) { ls.set('offlineImg', !!v); if (v) syncImages(); else { tx('img', 'readwrite', (s) => s.clear()).then(() => put('imgBytes', 0)).catch(() => {}).finally(() => bus.emit('offline-info')); } }
  async function refresh() { saveSnap(); saveSnap.flush && saveSnap.flush(); await Cu.search.ensure().catch(() => {}); await put('contentAt', Date.now()).catch(() => {}); await syncImages(); }

  /* ---------- Avisos de conexión ---------- */
  if (!(Cu.env && Cu.env.local)) window.addEventListener('offline', () => { if (Cu.store.state.ready) Cu.layers.toast('Sin conexión. Puedes seguir leyendo; lo que escribas se guarda en este dispositivo y se sube al volver.', { ms: 7000 }); });
  if (!(Cu.env && Cu.env.local)) window.addEventListener('online', () => { if (Cu.store.state.ready && !Cu.store.state.offline) Cu.layers.toast('Conexión recuperada.', { ms: 2500 }); });

  Cu.offline = { enabled, withImages, setEnabled, setImages, start, load, getContent, imageUrl, info, clear, refresh, syncImages };
})();
