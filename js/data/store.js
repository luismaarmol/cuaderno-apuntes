/* Estado de la app en memoria + acciones (crear, mover, borrar, favoritos, recientes…).
   La interfaz lee de aquí y escucha eventos: 'pages', 'subjects', 'meta', 'ready'. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { bus, debounce, uid, ls } = Cu.util;
  const S = () => Cu.schema;
  const D = () => Cu.db;

  const state = { meta: null, subjects: new Map(), pages: new Map(), contents: new Map(), readOnly: false, ready: false };
  let index = null; // caché del árbol: clave "proyecto:padre" → páginas ordenadas
  const now = () => Date.now();

  /* ---------- Arranque ---------- */
  async function init() {
    await D().connect();
    const snap = await D().get('ws', 'ws');
    if (!snap.exists) { state.meta = S().newMeta(); await D().write('ws', 'ws', 'set', state.meta); }
    else state.meta = S().normMeta(snap.data());
    if (state.meta.schemaVersion > S().SCHEMA_VERSION) { state.readOnly = true; bus.emit('newer-version'); }
    else if (state.meta.schemaVersion < S().SCHEMA_VERSION) await migrate();
    bus.emit('meta', state.meta);

    let gotPages = false, gotSubjects = false;
    await new Promise((resolve) => {
      const done = () => { if (gotPages && gotSubjects) resolve(); };
      const timer = setTimeout(() => { bus.emit('slow-load'); resolve(); }, 10000);
      D().watchCol('subjects', (qs) => { applyChanges(qs, state.subjects, S().normSubject); gotSubjects = true; emitSoon('subjects'); if (gotPages) clearTimeout(timer); done(); }, onWatchError);
      D().watchCol('pages', (qs) => { applyChanges(qs, state.pages, S().normPage); gotPages = true; index = null; emitSoon('pages'); if (gotSubjects) clearTimeout(timer); done(); }, onWatchError);
    });
    D().watchDoc('ws', 'ws', (s) => {
      if (!s.exists || metaDirty) return;
      const m = S().normMeta(s.data());
      if (m.updatedAt >= (state.meta.updatedAt || 0)) { state.meta = m; bus.emit('meta', m); }
    }, onWatchError);
    state.ready = true;
    restoreDrafts();
    bus.emit('ready');
  }
  function onWatchError(e) { bus.emit('save-error', D().explain(e)); }

  const localNewer = new Map(); // id → updatedAt de cambios locales aún no confirmados
  function applyChanges(qs, map, norm) {
    for (const ch of qs.docChanges()) {
      const id = ch.doc.id;
      if (ch.type === 'removed') { map.delete(id); continue; }
      const incoming = norm(ch.doc.data(), id);
      const mine = localNewer.get(id);
      if (mine && mine > incoming.updatedAt) continue; // conservar el cambio local más nuevo
      map.set(id, incoming);
    }
  }
  const emitTimers = {};
  function emitSoon(ev) { if (emitTimers[ev]) return; emitTimers[ev] = requestAnimationFrame(() => { emitTimers[ev] = 0; bus.emit(ev); }); }

  /* ---------- Migraciones (con copia de seguridad previa) ---------- */
  async function migrate() {
    const from = state.meta.schemaVersion;
    bus.emit('migrating', { from, to: S().SCHEMA_VERSION });
    const original = await exportAll();
    let data = Cu.util.clone(original);
    for (let v = from + 1; v <= S().SCHEMA_VERSION; v++) if (S().migrations[v]) data = S().migrations[v](data);
    // ¿qué documentos cambia de verdad la migración?
    const before = new Map();
    for (const [name, list] of [['subjects', original.subjects], ['pages', original.pages], ['contents', original.contents]]) list.forEach((d) => before.set(name + '/' + d.id, JSON.stringify(d)));
    const changed = [];
    for (const [name, list] of [['subjects', data.subjects], ['pages', data.pages], ['contents', data.contents]])
      for (const d of list) if (before.get(name + '/' + d.id) !== JSON.stringify(d)) changed.push([name, d]);
    // copia de seguridad solo si se va a modificar algún dato
    if (changed.length) await backup(original, from);
    for (const [name, d] of changed) await D().write(name, d.id, 'set', d);
    state.meta.schemaVersion = S().SCHEMA_VERSION; state.meta.updatedAt = now();
    await D().write('ws', 'ws', 'set', state.meta);
  }
  /** Copia completa: primero como archivo; si no se puede, en la base de datos por trozos */
  async function backup(data, from) {
    const json = JSON.stringify(data); let err = null;
    if (D().assets) {
      try { const r = await D().assets.upload(new Blob([json], { type: 'application/json' }), { type: 'application/json' }); state.meta.backups.push({ assetId: r.id, at: now(), fromVersion: from }); return; }
      catch (e) { err = e; console.warn('Copia en archivo no disponible', e); }
    }
    try {
      const id = 'b' + now(); const size = 180000; const parts = Math.ceil(json.length / size) || 1;
      for (let i = 0; i < parts; i++) await D().write('backups', id + '-' + i, 'set', { id: id + '-' + i, backup: id, part: i, parts, data: json.slice(i * size, (i + 1) * size) });
      state.meta.backups.push({ db: id, parts, at: now(), fromVersion: from }); return;
    } catch (e) { err = e; }
    throw { code: 'backup_failed', message: 'No se pudo hacer la copia previa a la actualización; no se ha tocado nada. (' + ((err && err.code) || 'error') + ')' };
  }
  async function exportAll() {
    const all = async (n) => { const out = []; let after = ''; for (let i = 0; i < 500; i++) { const ds = await D().getAfter(n, after, 200); ds.forEach((d) => out.push({ ...d.data(), id: d.id })); if (ds.length < 200) break; after = ds[ds.length - 1].id; } return out; };
    const [subjects, pages, contents] = await Promise.all(['subjects', 'pages', 'contents'].map(all));
    const opt = async (n) => { try { return await all(n); } catch (e) { return []; } };
    const [decks, chats] = await Promise.all([opt('decks'), opt('chats')]);
    return { app: 'Cuaderno', exportedAt: now(), schemaVersion: state.meta.schemaVersion, meta: state.meta, subjects, pages, contents, decks, chats };
  }

  /* ---------- Árbol ---------- */
  const live = (p) => p && !p.deletedAt;
  function buildIndex() {
    index = new Map();
    for (const p of state.pages.values()) {
      if (!live(p)) continue;
      const k = (p.subjectId || '') + ':' + (p.parentId || '');
      (index.get(k) || index.set(k, []).get(k)).push(p);
    }
    for (const arr of index.values()) arr.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  }
  function children(subjectId, parentId) { if (!index) buildIndex(); return index.get((subjectId || '') + ':' + (parentId || '')) || []; }
  function hasChildren(p) { return children(p.subjectId, p.id).length > 0; }
  function ancestors(id) { const out = []; let p = state.pages.get(id); const seen = new Set(); while (p && p.parentId && !seen.has(p.parentId)) { seen.add(p.parentId); p = state.pages.get(p.parentId); if (p) out.unshift(p); } return out; }
  function descendants(id) { const out = []; const st = [id]; while (st.length) { const cur = st.pop(); for (const p of state.pages.values()) if (p.parentId === cur && !out.includes(p)) { out.push(p); st.push(p.id); } } return out; }
  function subjectsSorted() { return [...state.subjects.values()].filter((s) => !s.deletedAt).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt); }
  function livePages() { return [...state.pages.values()].filter(live); }
  function countIn(subjectId) { let n = 0; for (const p of state.pages.values()) if (live(p) && p.subjectId === subjectId) n++; return n; }
  function orderBetween(a, b) { if (a == null && b == null) return 1000; if (a == null) return b - 1000; if (b == null) return a + 1000; return (a + b) / 2; }

  /* ---------- Escrituras de páginas ---------- */
  const pageSavers = new Map();
  function savePage(id, { now: immediate = false } = {}) {
    let fn = pageSavers.get(id);
    if (!fn) { fn = debounce(() => { const p = state.pages.get(id); if (p) D().write('pages', id, 'set', p).finally(() => { if (localNewer.get(id) === p.updatedAt) localNewer.delete(id); }); }, 700); pageSavers.set(id, fn); }
    if (immediate) fn.flush(); else fn();
  }
  function patchPage(id, patch, opts = {}) {
    const p = state.pages.get(id); if (!p || state.readOnly) return null;
    Object.assign(p, patch); if (!opts.keepTime) p.updatedAt = now();
    localNewer.set(id, p.updatedAt); index = null;
    savePage(id, { now: !!opts.now }); emitSoon('pages');
    return p;
  }

  function createPage({ id: wantId = null, subjectId = null, parentId = null, title = '', icon = '', blocks = null, index: at = null, tags = [], createdAt = null, updatedAt = null } = {}) {
    if (state.readOnly) return null;
    if (parentId) subjectId = (state.pages.get(parentId) || {}).subjectId || subjectId;
    const sibs = children(subjectId, parentId);
    const pos = at == null ? sibs.length : at;
    const order = orderBetween(sibs[pos - 1]?.order, sibs[pos]?.order);
    const id = wantId && !state.pages.has(wantId) ? wantId : uid(10);
    const p = S().normPage({ id, title, icon, subjectId, parentId, order, tags, createdAt: createdAt || now(), updatedAt: updatedAt || now() }, id);
    if (blocks && blocks.length) { // plantilla o importación: ficha completa desde el principio
      const txt = Cu.rt ? Cu.rt.plainOfBlocks(blocks) : '';
      Object.assign(p, { excerpt: txt.slice(0, 220), words: txt ? txt.split(/\s+/).filter(Boolean).length : 0, links: Cu.links ? Cu.links.extract(blocks) : [] });
    }
    state.pages.set(id, p); localNewer.set(id, p.updatedAt); index = null;
    D().write('pages', id, 'set', p);
    const content = S().normContent({ id, blocks: blocks || [S().newBlock('p')] }, id);
    saveContent(id, content.blocks, { silentMeta: true });
    emitSoon('pages');
    return p;
  }
  function movePage(id, { subjectId, parentId = null, index: at }) {
    const p = state.pages.get(id); if (!p) return false;
    if (parentId === id || descendants(id).some((d) => d.id === parentId)) return false;
    if (parentId) subjectId = (state.pages.get(parentId) || {}).subjectId ?? subjectId;
    const sibs = children(subjectId, parentId).filter((x) => x.id !== id);
    const pos = at == null ? sibs.length : Math.max(0, Math.min(at, sibs.length));
    let order = orderBetween(sibs[pos - 1]?.order, sibs[pos]?.order);
    if (sibs[pos - 1] && sibs[pos] && Math.abs(sibs[pos].order - sibs[pos - 1].order) < 1e-6) {
      sibs.forEach((s, i) => patchPage(s.id, { order: (i + (i >= pos ? 1 : 0)) * 1000 }, { keepTime: true }));
      order = pos * 1000;
    }
    const subjChanged = (p.subjectId || null) !== (subjectId || null);
    patchPage(id, { subjectId: subjectId || null, parentId: parentId || null, order }, { keepTime: true });
    if (subjChanged) descendants(id).forEach((d) => patchPage(d.id, { subjectId: subjectId || null }, { keepTime: true }));
    return true;
  }
  function trashPage(id) {
    const t = now();
    [state.pages.get(id), ...descendants(id)].filter(live).forEach((p) => patchPage(p.id, { deletedAt: t, trashRoot: id, favorite: false }, { keepTime: true, now: true }));
    return t;
  }
  function restorePage(id) {
    for (const p of state.pages.values()) if (p.trashRoot === id) patchPage(p.id, { deletedAt: null, trashRoot: null }, { keepTime: true, now: true });
    const root = state.pages.get(id);
    if (root && root.parentId && !live(state.pages.get(root.parentId))) patchPage(id, { parentId: null }, { keepTime: true, now: true });
    // si su proyecto ya no existe (o está en la papelera), la página vuelve a «Sin proyecto»
    if (root && root.subjectId) { const s = state.subjects.get(root.subjectId); if (!s || s.deletedAt) [root, ...descendants(id)].forEach((p) => patchPage(p.id, { subjectId: null }, { keepTime: true, now: true })); }
  }
  function toggleFavorite(id) { const p = state.pages.get(id); if (p) patchPage(id, { favorite: !p.favorite, favOrder: now() }, { keepTime: true, now: true }); }
  function favorites() { return livePages().filter((p) => p.favorite).sort((a, b) => a.favOrder - b.favOrder); }

  /* ---------- Proyectos (en el código: subjects) ---------- */
  const SUBJ_ICONS = [[/derech|jur[ií]d|ley|mercantil|fiscal|tribut/, '⚖️'], [/contab|coste|auditor/, '🧾'], [/finanz|inver|banca|burs/, '📈'], [/program|python|c[oó]dig|software|algorit/, '💻'],
    [/estad[ií]st|probab|econometr/, '📊'], [/dato|data|sql|etl|anal[ií]t/, '🗄️'], [/matem|c[aá]lculo|[aá]lgebra/, '🧮'], [/econom/, '💶'], [/market|comercial/, '📣'],
    [/[ée]tica|human|filosof/, '🧭'], [/recursos|rrhh|organiza|direcci/, '🏢'], [/idioma|ingl[eé]s|english/, '🗣️'], [/nlp|lenguaje|ia\b|inteligencia|machine|aprendizaje/, '🤖'], [/simula|operac|log[ií]st/, '⚙️'], [/decision|juego|experiment/, '🎲'], [/curso|cuatrimestre|semestre|grado|master/, '🎓'], [/tfg|tfm|trabajo|proyecto|practica/, '🧩'], [/personal|ideas|diario/, '💡']];
  function guessIcon(name) { const n = Cu.util.norm(name); for (const [re, e] of SUBJ_ICONS) if (re.test(n)) return e; return '📁'; }
  function createSubject(name) {
    const list = subjectsSorted();
    const id = uid(10);
    const s = S().normSubject({ id, name: name.trim() || 'Proyecto', icon: guessIcon(name), color: S().COLORS[(list.length + 5) % S().COLORS.length], order: (list.at(-1)?.order || 0) + 1000, createdAt: now(), updatedAt: now() }, id);
    state.subjects.set(id, s); D().write('subjects', id, 'set', s); emitSoon('subjects');
    return s;
  }
  function patchSubject(id, patch) { const s = state.subjects.get(id); if (!s) return; Object.assign(s, patch, { updatedAt: now() }); D().write('subjects', id, 'set', s); emitSoon('subjects'); emitSoon('pages'); }
  function trashSubject(id) {
    const t = now(); patchSubject(id, { deletedAt: t });
    livePages().filter((p) => p.subjectId === id).forEach((p) => patchPage(p.id, { deletedAt: t, trashRoot: 'subj:' + id }, { keepTime: true, now: true }));
  }
  function restoreSubject(id) { patchSubject(id, { deletedAt: null }); restorePage('subj:' + id); }
  function moveSubject(id, at) {
    const list = subjectsSorted().filter((s) => s.id !== id);
    patchSubject(id, { order: orderBetween(list[at - 1]?.order, list[at]?.order) });
  }

  /* ---------- Papelera ---------- */
  function trashed() {
    const pages = [...state.pages.values()].filter((p) => p.deletedAt && p.trashRoot === p.id);
    const subjects = [...state.subjects.values()].filter((x) => x.deletedAt);
    return { pages: pages.sort((a, b) => b.deletedAt - a.deletedAt), subjects: subjects.sort((a, b) => b.deletedAt - a.deletedAt) };
  }
  /** Borra para siempre: una página (con sus subpáginas) o un proyecto ('subj:<id>'). Las imágenes solo se
      borran si ninguna otra página las usa. */
  async function purge(key) {
    const victims = [...state.pages.values()].filter((p) => p.trashRoot === key || (!key.startsWith('subj:') && p.id === key));
    await Cu.search.ensure();
    const ids = new Set(victims.map((p) => p.id));
    const used = Cu.search.assetsUsedOutside(ids);
    const assets = new Set();
    victims.forEach((p) => { Cu.search.assetsOf(p.id).forEach((a) => assets.add(a)); if (p.cover && p.cover.assetId) assets.add(p.cover.assetId); });
    for (const p of victims) {
      state.pages.delete(p.id); state.contents.delete(p.id); Cu.search.forget(p.id); ls.del('draft.' + p.id);
      await Promise.all([D().write('pages', p.id, 'delete'), D().write('contents', p.id, 'delete')]);
    }
    if (key.startsWith('subj:')) { const sid = key.slice(5); state.subjects.delete(sid); await D().write('subjects', sid, 'delete'); emitSoon('subjects'); }
    index = null; emitSoon('pages');
    if (D().assets) for (const a of assets) if (!used.has(a)) { try { await D().assets.delete(a); } catch (e) { /* si falla, la imagen queda huérfana pero no rompe nada */ } }
    return victims.length;
  }
  async function emptyTrash() {
    const t = trashed(); let n = 0;
    for (const x of t.subjects) n += await purge('subj:' + x.id);
    for (const p of trashed().pages) n += await purge(p.id);
    return n;
  }

  /* ---------- Contenido de las páginas ---------- */
  async function loadContent(id) {
    if (state.contents.has(id)) return state.contents.get(id);
    let c;
    if (state.offline) {
      const o = Cu.offline && (await Cu.offline.getContent(id));
      if (!o) throw { code: 'offline_missing', message: 'Esta página no está en la copia sin conexión de este dispositivo.' };
      c = S().normContent(o, id); state.contents.set(id, c); return c;
    }
    try { const s = await D().get('contents', id); c = S().normContent(s.exists ? s.data() : null, id); bus.emit('content-loaded', c); }
    catch (e) { const d = ls.get('draft.' + id, null); if (d) c = S().normContent(d, id); else throw e; }
    const draft = ls.get('draft.' + id, null);
    if (draft && draft.updatedAt > c.updatedAt) { c = S().normContent(draft, id); D().write('contents', id, 'set', c); }
    state.contents.set(id, c);
    if (state.contents.size > 40) state.contents.delete(state.contents.keys().next().value);
    return c;
  }
  function saveContent(id, blocks, { silentMeta = false } = {}) {
    if (state.readOnly) return;
    const c = { id, blocks, updatedAt: now(), rev: uid(8), by: D().DEVICE };
    state.contents.set(id, c);
    D().write('contents', id, 'set', c);
    if (!silentMeta) {
      const txt = Cu.rt ? Cu.rt.plainOfBlocks(blocks) : '';
      const patch = { excerpt: txt.slice(0, 220), words: txt ? txt.split(/\s+/).filter(Boolean).length : 0 };
      const links = Cu.links ? Cu.links.extract(blocks) : [];
      const p = state.pages.get(id); if (p && JSON.stringify(p.links) !== JSON.stringify(links)) patch.links = links;
      patchPage(id, patch);
    }
    bus.emit('content-saved', { id, blocks });
    return c;
  }
  function watchContent(id, cb) {
    return D().watchDoc('contents', id, (s) => {
      if (!s.exists) return;
      const data = s.data(); const cur = state.contents.get(id);
      if (data.by === D().DEVICE || (cur && (data.rev === cur.rev || data.updatedAt <= cur.updatedAt))) return;
      const c = S().normContent(data, id); state.contents.set(id, c); bus.emit('content-saved', { id, blocks: c.blocks }); cb(c);
    });
  }
  function restoreDrafts() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith('cg.draft.')) continue;
        const id = k.slice(9); const d = ls.get('draft.' + id, null);
        if (d && state.pages.has(id)) D().get('contents', id).then((s) => { const r = s.exists ? s.data() : null; if (!r || (r.updatedAt || 0) < d.updatedAt) D().write('contents', id, 'set', d); else ls.del('draft.' + id); }).catch(() => {});
      }
    } catch (e) {}
  }

  /* ---------- Ajustes y recientes (documento ws) ---------- */
  let metaDirty = false;
  const saveMeta = debounce(() => { state.meta.updatedAt = now(); D().write('ws', 'ws', 'set', state.meta).finally(() => { metaDirty = false; }); }, 900);
  function setSetting(k, v) { state.meta.settings[k] = v; metaDirty = true; saveMeta(); bus.emit('meta', state.meta); }
  function touchRecent(id) {
    if (state.readOnly || !state.meta) return;
    const r = state.meta.recent.filter((x) => x.id !== id); r.unshift({ id, at: now() });
    state.meta.recent = r.slice(0, 20); metaDirty = true; saveMeta();
  }
  /** Recuerda que una sugerencia de enlace se descartó (para no volver a proponerla) */
  function dismissLink(from, to) { const d = state.meta.dismissedLinks || []; if (!d.includes(from + '>' + to)) { state.meta.dismissedLinks = d.concat(from + '>' + to).slice(-500); metaDirty = true; saveMeta(); } }
  const isDismissed = (from, to) => (state.meta.dismissedLinks || []).includes(from + '>' + to);
  function recents(n = 12) { return state.meta ? state.meta.recent.map((r) => state.pages.get(r.id)).filter(live).slice(0, n) : []; }

  /** Abre la copia sin conexión del dispositivo en modo solo lectura */
  function loadOffline(snap) {
    state.meta = S().normMeta(snap.meta || {});
    state.subjects = new Map((snap.subjects || []).map((x) => [x.id, S().normSubject(x, x.id)]));
    state.pages = new Map((snap.pages || []).map((x) => [x.id, S().normPage(x, x.id)]));
    index = null; state.readOnly = true; state.offline = snap.at || true; state.ready = true;
    bus.emit('meta', state.meta); bus.emit('subjects'); bus.emit('pages');
  }

  Cu.store = {
    state, init, exportAll, loadOffline,
    children, hasChildren, ancestors, descendants, subjectsSorted, livePages, countIn, favorites, recents,
    page: (id) => state.pages.get(id), subject: (id) => state.subjects.get(id), isLive: live,
    createPage, patchPage, savePage, movePage, trashPage, restorePage, toggleFavorite,
    createSubject, patchSubject, trashSubject, restoreSubject, moveSubject, guessIcon, trashed, purge, emptyTrash,
    loadContent, saveContent, watchContent, setSetting, touchRecent, dismissLink, isDismissed,
    get settings() { return (state.meta && state.meta.settings) || {}; },
    flushAll() { pageSavers.forEach((f) => f.flush()); if (metaDirty) saveMeta.flush(); },
  };
})();
