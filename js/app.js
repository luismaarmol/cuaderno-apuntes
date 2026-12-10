/* Arranque de la app y navegación entre pantallas (#inicio, #p-<id>, #s-<id>, #buscar, #ia, #ajustes). */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { $, $$, bus, layout, h } = Cu.util;
  const st = () => Cu.store;

  const LOCAL = !!(Cu.env && Cu.env.local);
  const app = (Cu.app = { route: { name: 'home' }, editor: null, focusTitleNext: null });

  function parse() {
    const x = decodeURIComponent(location.hash.slice(1));
    if (x.startsWith('p-')) return { name: 'page', page: Cu.links.idOf('#' + x) || x.slice(2) };
    if (x.startsWith('s-')) return { name: 'subject', subject: x.slice(2) };
    if (x === 'buscar' || x === 'ia' || x === 'ajustes' || x === 'papelera' || x === 'estudiar' || x === 'grafo') return { name: x };
    return { name: 'home' };
  }
  app.navigate = (hash) => { if (location.hash.slice(1) === hash) route(); else location.hash = hash; };
  function route() {
    if (!st().state.ready) return;
    if (app.editor) { app.editor.destroy(); app.editor = null; }
    Cu.layers.closeAll(); Cu.views.closePalette();
    const r = parse(); app.route = r;
    $('#view').classList.remove('view-chat');
    $('#app').classList.toggle('no-page', r.name !== 'page');
    const nav = { home: 'inicio', buscar: 'buscar', ia: 'ia', estudiar: 'ia', ajustes: 'ajustes', papelera: 'papelera', grafo: 'grafo' }[r.name];
    $$('.bn-btn[data-nav]').forEach((b) => b.setAttribute('aria-current', b.dataset.nav === nav ? 'page' : 'false'));
    $$('.srow[data-nav]').forEach((b) => b.setAttribute('aria-current', b.dataset.nav === (r.name === 'estudiar' ? 'estudiar' : nav) ? 'page' : 'false'));
    if (r.page) Cu.sidebar.reveal(r.page);
    if (LOCAL && (r.name === 'ia' || r.name === 'estudiar')) { Cu.views.renderAINotice(); r.name = 'ai-off'; }
    switch (r.name) {
      case 'ai-off': break;
      case 'page': Cu.views.renderPage(r.page); break;
      case 'subject': Cu.views.renderSubject(r.subject); break;
      case 'buscar': Cu.views.renderSearch(); break;
      case 'ia': Cu.views.renderAI(); break;
      case 'ajustes': Cu.views.renderSettings(); break;
      case 'papelera': Cu.views.renderTrash(); break;
      case 'estudiar': Cu.study.renderHub(); break;
      case 'grafo': Cu.graph.render(); break;
      default: Cu.views.renderHome();
    }
    if (r.name !== 'page') Cu.views.renderPanel();
    $('#view').scrollTop = 0;
    Cu.shell.afterNavigate();
    bus.emit('route', r);
  }
  window.addEventListener('hashchange', route);

  /* ---------- Acciones de alto nivel ---------- */
  app.newPage = ({ subjectId, parentId, template } = {}) => {
    if (st().state.readOnly) { Cu.layers.toast('Modo solo lectura: recarga la app para actualizarla.', { err: true }); return; }
    if (subjectId === undefined && parentId === undefined) {
      const r = app.route;
      if (r.page) { const p = st().page(r.page); subjectId = p ? p.subjectId : null; }
      else if (r.subject) subjectId = r.subject;
      else subjectId = null;
    }
    const tpl = template && Cu.templates.get(template);
    const p = st().createPage({ subjectId: subjectId || null, parentId: parentId || null, blocks: tpl ? tpl.blocks() : null, icon: tpl ? tpl.icon : '' });
    if (p && tpl) st().patchPage(p.id, { template: tpl.id }, { keepTime: true });
    if (!p) return;
    if (parentId) Cu.sidebar.expand(parentId, true);
    app.focusTitleNext = p.id; app.navigate('p-' + p.id);
  };
  app.trashPage = (id) => {
    const p = st().page(id); if (!p) return;
    const affected = new Set([id, ...st().descendants(id).map((d) => d.id)]);
    st().trashPage(id);
    if (app.route.page && affected.has(app.route.page)) app.navigate(p.parentId && st().isLive(st().page(p.parentId)) ? 'p-' + p.parentId : p.subjectId ? 's-' + p.subjectId : 'inicio');
    else if (app.route.name === 'home' || app.route.name === 'subject') route();
    Cu.layers.toast(`«${p.title || 'Sin título'}» movida a la papelera`, { action: { label: 'Deshacer', fn: () => { st().restorePage(id); if (app.route.name !== 'page') route(); } } });
  };
  app.trashSubject = async (id) => {
    const s = st().subject(id); if (!s) return;
    const n = st().countIn(id);
    if (n && !(await Cu.layers.confirm({ title: `¿Eliminar «${s.name}»?`, msg: `El proyecto y sus ${n} ${n === 1 ? 'página' : 'páginas'} irán a la papelera. Podrás deshacerlo.`, ok: 'Eliminar', danger: true }))) return;
    const inIt = app.route.subject === id || (app.route.page && (st().page(app.route.page) || {}).subjectId === id);
    st().trashSubject(id);
    if (inIt) app.navigate('inicio'); else if (app.route.name === 'home') route();
    Cu.layers.toast(`«${s.name}» eliminado`, { action: { label: 'Deshacer', fn: () => { st().restoreSubject(id); if (app.route.name === 'home') route(); } } });
  };
  app.setSetting = (k, v) => { st().setSetting(k, v); Cu.shell.applySettings(st().settings); };

  /* ---------- Reacciones a cambios de datos ---------- */
  const refresh = Cu.util.debounce(() => {
    const r = app.route;
    if (r.name === 'home' || r.name === 'subject' || r.name === 'papelera') { const y = $('#view').scrollTop; ({ home: Cu.views.renderHome, papelera: Cu.views.renderTrash }[r.name] || (() => Cu.views.renderSubject(r.subject)))(); $('#view').scrollTop = y; }
    else if (r.name === 'page') {
      const p = st().page(r.page);
      if (!p || p.deletedAt) return;
      if (!document.activeElement || !document.activeElement.classList.contains('page-title')) Cu.views.paintPageTop(p);
      const u = $('[data-prop="updated"]'); if (u) u.textContent = Cu.util.fmtFull(p.updatedAt);
      const props = $('.page-head .props'); if (props && !props.contains(document.activeElement)) Cu.views.refreshProps();
      if (app.editor && !app.editor.el.contains(document.activeElement)) Cu.links.refresh(app.editor.el);
    }
  }, 120);
  bus.on('pages', refresh); bus.on('subjects', refresh);
  bus.on('meta', () => Cu.shell.applySettings(st().settings));
  const lastErr = {};
  bus.on('save-error', (ex) => { const t = Date.now(); if (lastErr[ex.kind] && t - lastErr[ex.kind] < 20000) return; lastErr[ex.kind] = t; Cu.layers.toast(ex.msg, { err: true, ms: 7000 }); });
  bus.on('newer-version', () => { const b = h('div', { class: 'banner', role: 'alert', html: Cu.icon('alert', 'ic-sm') + '<span>Tus datos se guardaron con una versión más nueva de Cuaderno. Recarga la app; mientras tanto está en solo lectura.</span>' }); $('#main').prepend(b); });
  bus.on('slow-load', () => Cu.layers.toast('Está tardando en cargar. Si sigue así, revisa tu conexión.', { ms: 6000 }));
  bus.on('layout', () => { if (app.route.name !== 'page') route(); else Cu.views.renderPanel(); });
  const flush = () => { if (app.editor) app.editor.flush(); if (st().state.ready) st().flushAll(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);

  /* ---------- Botones de navegación ---------- */
  function bindNav() {
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-nav]'); if (!b || b.closest('#editor')) return;
      const n = b.dataset.nav;
      if (n === 'new') app.newPage();
      else if (n === 'search') { if (layout() === 'desktop') Cu.views.palette(); else app.navigate('buscar'); }
      else if (n === 'shortcuts') Cu.views.shortcutsDialog();
      else app.navigate(n);
    });
  }

  /* ---------- Arranque ---------- */
  async function boot() {
    Cu.shell.init(); Cu.sidebar.init(); bindNav();
    const bootEl = $('#boot');
    try { await st().init(); }
    catch (e) {
      console.error(e);
      const msg = LOCAL && e && e.code === 'no_db' ? 'Este navegador no deja guardar datos (IndexedDB). Prueba fuera del modo privado o con otro navegador.'
        : e && e.code === 'no_db' ? 'No se puede acceder a tus datos. Abre Cuaderno desde Claude con tu sesión iniciada.'
        : e && e.code === 'no_user' ? 'Esta vista no tiene un espacio privado para guardar apuntes. Ábrela con tu cuenta de Claude.'
        : (e && e.message) || Cu.db.explain(e).msg;
      const retry = h('button', { type: 'button', class: 'btn btn-primary', text: 'Reintentar' });
      retry.addEventListener('click', () => location.reload());
      const btns = h('div', { class: 'boot-btns' }, retry);
      bootEl.firstElementChild.replaceChildren(h('span', { html: Cu.icon('cloudOff', 'ic-lg') }), h('p', { style: { maxWidth: '34ch', textAlign: 'center', color: 'var(--ink-2)' }, text: msg }), btns);
      const snap = Cu.offline && Cu.offline.enabled() ? await Cu.offline.load() : null;
      if (snap && snap.pages && snap.pages.length) {
        const off = h('button', { type: 'button', class: 'btn btn-outline', text: 'Leer la copia sin conexión (' + Cu.util.fmtRel(snap.at) + ')' });
        off.addEventListener('click', () => startOffline(snap, bootEl));
        btns.append(off);
      }
      return;
    }
    if (LOCAL) seedOnce();
    Cu.shell.applySettings(st().settings);
    Cu.ai.dictationAvailable().catch(() => {});
    Cu.sidebar.render();
    route();
    demoBanner();
    bootEl.classList.add('gone'); setTimeout(() => bootEl.remove(), 400);
    if (Cu.offline) Cu.offline.start();
    if (Cu.desktopApp) Cu.desktopApp.init();
  }
  /** Modo local: la primera vez que se abre la demo en este navegador, se cargan los apuntes de ejemplo.
      La marca va fuera de las claves «cg.» para que «Borrar todos los datos» deje la app vacía de verdad. */
  function seedOnce() {
    const K = 'cuaderno-web.seeded';
    try { if (localStorage.getItem(K)) return; localStorage.setItem(K, String(Date.now())); } catch (e) { return; }
    if (st().state.pages.size || st().state.subjects.size || st().state.readOnly) return;
    try { Cu.sample.create(); } catch (e) { console.warn('No se han podido crear los datos de ejemplo', e); }
  }
  /** Modo local: aviso de demo mientras haya apuntes de ejemplo, con «Empezar de cero» (borra todo, con confirmación) */
  function demoBanner() {
    if (!LOCAL || !st().state.ready) return;
    const has = st().livePages().some((p) => (p.tags || []).includes('ejemplo'));
    let b = $('#demo-banner');
    if (!has) { if (b) b.remove(); return; }
    if (b) return;
    const btn = h('button', { type: 'button', class: 'btn btn-sm btn-outline', text: 'Empezar de cero' });
    btn.addEventListener('click', async () => {
      if (!(await Cu.layers.confirm({ title: '¿Empezar de cero?', msg: 'Se borrarán los apuntes de ejemplo y todo lo que hayas creado en este navegador. No se puede deshacer.', ok: 'Borrar y empezar', danger: true }))) return;
      btn.disabled = true; btn.textContent = 'Borrando…';
      try { await Cu.sample.wipe(); } catch (e) { btn.disabled = false; btn.textContent = 'Empezar de cero'; Cu.layers.toast('No se ha podido borrar todo. Inténtalo de nuevo.', { err: true }); }
    });
    b = h('div', { id: 'demo-banner', class: 'banner info demo-banner', role: 'status' }, h('span', { class: 'demo-ic', html: Cu.icon('info', 'ic-sm') }), h('span', { class: 'demo-txt', text: 'Demo con datos ficticios' }), btn);
    $('#main').prepend(b);
  }
  if (LOCAL) bus.on('pages', Cu.util.debounce(demoBanner, 150));

  function startOffline(snap, bootEl) {
    st().loadOffline(snap); document.documentElement.classList.add('is-offline');
    Cu.shell.applySettings(st().settings);
    Cu.sidebar.render();
    const b = h('div', { class: 'banner info', role: 'status', html: Cu.icon('cloudOff', 'ic-sm') + '<span>Sin conexión: estás leyendo la copia de este dispositivo (' + Cu.util.esc(Cu.util.fmtRel(snap.at)) + '). No se pueden hacer cambios.</span>' });
    const again = h('button', { type: 'button', class: 'btn btn-sm btn-outline', text: 'Reconectar' }); again.addEventListener('click', () => location.reload()); b.append(again);
    $('#main').prepend(b);
    route();
    bootEl.classList.add('gone'); setTimeout(() => bootEl.remove(), 400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
