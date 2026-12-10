/* Acceso a la base de datos del artefacto.
   - Todo vive en tu espacio privado: data/users/<tu id>/ws_demo (+ subcolecciones).
   - Cola de escritura: una escritura a la vez por documento, fusionando ráfagas.
   - Reintentos si falla la conexión y copia local de lo pendiente para no perder nada. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { bus, sleep, ls } = Cu.util;

  let db = null, user = null, assets = null, uid = null, ws = null;
  const DEVICE = (() => { try { let d = sessionStorage.getItem('cu.device'); if (!d) { d = Cu.util.uid(8); sessionStorage.setItem('cu.device', d); } return d; } catch (e) { return Cu.util.uid(8); } })();

  const LOCAL = !!(Cu.env && Cu.env.local); // navegador normal: capacidades locales (localdb.js), sin esperas
  const online = () => LOCAL || navigator.onLine;

  async function cap(name) {
    if (LOCAL) { try { await Cu.localCaps.ready; return Cu.localCaps[name] || null; } catch (e) { return null; } }
    for (let i = 0; i < 60 && !(window.claude && window.claude.use); i++) await sleep(100);
    if (!(window.claude && window.claude.use)) return null;
    try { return await Promise.race([window.claude.use(name), sleep(10000).then(() => null)]); } catch (e) { return null; }
  }

  async function connect() {
    [db, user, assets] = await Promise.all([cap('db'), cap('user'), cap('assets')]);
    if (!db || !user) throw { code: 'no_db' };
    uid = await user.id();
    if (!uid) throw { code: 'no_user' };
    ws = db.doc('data/users/' + uid + '/ws_demo');
    return { uid, hasAssets: !!assets };
  }
  const col = (name) => ws.collection(name);
  const ref = (name, id) => (name === 'ws' ? ws : ws.collection(name).doc(id));

  /* ---------- Mensajes de error claros ---------- */
  function explain(err) {
    const c = err && err.code;
    if (!online()) return { kind: 'offline', msg: 'Sin conexión. Tus cambios se guardarán cuando vuelva internet.' };
    switch (c) {
      case 'quota_exceeded': return { kind: 'quota', msg: 'Has llegado al límite de almacenamiento de la app. Vacía la papelera o borra imágenes que no uses.' };
      case 'invalid_argument': return { kind: 'invalid', msg: 'Esta página es demasiado grande para guardarse de una vez. Divide el contenido en varias páginas.' };
      case 'resource_exhausted': return { kind: 'busy', msg: 'Demasiados cambios seguidos. Reintentando en unos segundos…' };
      case 'revoked': case 'not_granted': return { kind: 'revoked', msg: 'Se ha perdido el acceso a tus datos. Recarga la app.' };
      case 'unavailable': return { kind: 'offline', msg: 'No se puede conectar ahora mismo. Reintentando…' };
      default: return { kind: 'error', msg: 'No se ha podido guardar. Reintentando…' };
    }
  }

  /* ---------- Cola de escritura ---------- */
  const queue = new Map(); // clave → { running, next, waiters }
  let lastError = null;
  function status() {
    let pending = 0; for (const e of queue.values()) if (e.running || e.next) pending++;
    const s = lastError ? (lastError.kind === 'offline' ? 'offline' : 'error') : pending ? 'saving' : 'saved';
    bus.emit('save-status', { state: s, pending, error: lastError });
  }
  function write(name, id, op, data) {
    const key = name + '/' + id;
    return new Promise((resolve, reject) => {
      let e = queue.get(key);
      if (!e) { e = { running: false, next: null, waiters: [] }; queue.set(key, e); }
      e.next = { name, id, op, data };
      e.waiters.push({ resolve, reject });
      if (op === 'set' && name === 'contents') ls.set('draft.' + id, data); // red de seguridad local
      status(); pump(key);
    });
  }
  async function pump(key) {
    const e = queue.get(key);
    if (!e || e.running || !e.next) return;
    e.running = true;
    const job = e.next; e.next = null;
    const waiters = e.waiters; e.waiters = [];
    try {
      await attempt(job);
      if (job.name === 'contents' && !e.next) ls.del('draft.' + job.id);
      lastError = null;
      waiters.forEach((w) => w.resolve());
    } catch (err) {
      const ex = explain(err); lastError = ex;
      waiters.forEach((w) => w.reject(err));
      bus.emit('save-error', ex);
    } finally {
      e.running = false;
      if (e.next) pump(key); else queue.delete(key);
      status();
    }
  }
  async function attempt({ name, id, op, data }) {
    const r = ref(name, id);
    let delay = 800;
    for (let i = 0; ; i++) {
      try {
        if (op === 'set') await r.set(data);
        else if (op === 'update') await r.update(data);
        else if (op === 'delete') await r.delete();
        return;
      } catch (err) {
        const c = err && err.code;
        const transient = !c || c === 'unavailable' || c === 'resource_exhausted' || !online();
        if (!transient || i >= 7) throw err;
        lastError = explain(err); status();
        if (!online()) await new Promise((r) => window.addEventListener('online', r, { once: true }));
        else await sleep(delay + Math.random() * 400);
        delay = Math.min(delay * 2, 15000);
      }
    }
  }
  const pendingCount = () => [...queue.values()].filter((e) => e.running || e.next).length;
  async function flush() { while (pendingCount()) await sleep(80); }

  /* ---------- Suscripciones (una por consulta, nunca en el render) ---------- */
  function watchCol(name, onSnap, onErr) { return col(name).onSnapshot(onSnap, (e) => { console.warn('db', name, e); onErr && onErr(e); }); }
  function watchDoc(name, id, onSnap, onErr) { return ref(name, id).onSnapshot(onSnap, (e) => { console.warn('db', name, id, e); onErr && onErr(e); }); }
  async function get(name, id) {
    for (let i = 0; i < 3; i++) {
      try { return await ref(name, id).get(); } catch (e) { if (e && e.code !== 'unavailable') throw e; await sleep(600 * (i + 1)); }
    }
    return ref(name, id).get();
  }
  async function getAll(name) { const s = await col(name).get(); return s.docs; }
  /** Lee una colección por tandas ordenadas por id (para colecciones grandes) */
  async function getAfter(name, afterId, n = 200) { const s = await col(name).where('id', '>', afterId || '').orderBy('id').limit(n).get(); return s.docs; }

  if (!LOCAL) {
    window.addEventListener('online', () => { lastError = null; status(); });
    window.addEventListener('offline', () => { lastError = explain({ code: 'unavailable' }); status(); });
  }

  Cu.db = {
    connect, write, flush, local: LOCAL, watchCol, watchDoc, get, getAll, getAfter, pendingCount, explain,
    get assets() { return assets; }, get user() { return user; }, get uid() { return uid; }, DEVICE,
  };
})();
