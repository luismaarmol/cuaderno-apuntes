/* Pantallas: Inicio, Proyecto, Página (cabecera + editor), Buscar, IA, Ajustes,
   paleta de búsqueda (Cmd+K) y panel derecho (índice e información). */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, $, esc, norm, fmtRel, fmtFull, isTouch, layout, bus, modName } = Cu.util;
  const st = () => Cu.store;
  const L = () => Cu.layers;
  const view = () => $('#view');
  const LOCAL = !!(Cu.env && Cu.env.local); // navegador normal: sin IA (ver js/core/env.js)

  /* ---------- Barra superior ---------- */
  function topbar(crumbs, actions = []) {
    const c = $('#crumbs'); c.replaceChildren();
    crumbs.forEach((cr, i) => {
      if (i) c.append(h('span', { class: 'crumb-sep', 'aria-hidden': 'true', text: '/' }));
      const el = h(cr.href ? 'button' : 'span', { type: cr.href ? 'button' : null, class: 'crumb', 'aria-current': i === crumbs.length - 1 ? 'page' : null },
        cr.icon ? h('span', { class: 'emo', text: cr.icon }) : null, h('span', { class: 'ellipsis', text: cr.label }));
      if (cr.href) el.addEventListener('click', () => Cu.app.navigate(cr.href));
      c.append(el);
    });
    $('#tb-acts').replaceChildren(...actions.filter(Boolean));
  }
  const saveBadge = () => h('span', { class: 'save-state', role: 'status', 'data-s': 'saved' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { class: 'txt', text: 'Guardado' }));
  const tagColor = (t) => { let x = 0; for (const ch of t) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return Cu.schema.COLORS[x % Cu.schema.COLORS.length]; };
  const subjOf = (p) => p && p.subjectId && st().subject(p.subjectId);

  /* ---------- Fila de nota con deslizar (favorito / papelera) ---------- */
  function noteRow(p, { meta } = {}) {
    const s = subjOf(p);
    const row = h('button', { type: 'button', class: 'nrow', 'data-id': p.id },
      h('span', { class: 'emo', html: p.icon ? esc(p.icon) : Cu.icon('page') }),
      h('span', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 't', text: p.title || 'Sin título' }), h('div', { class: 'm', text: meta || [s ? s.name : 'Sin proyecto', fmtRel(p.updatedAt)].join(' · ') })),
      p.favorite ? h('span', { class: 'star', html: Cu.icon('starFill', 'ic-sm'), 'aria-label': 'Favorito' }) : null);
    const item = h('div', { class: 'nitem' },
      h('div', { class: 'nitem-acts', 'aria-hidden': 'true' }, h('span', { class: 'sw sw-fav', html: Cu.icon('star') + (p.favorite ? 'Quitar' : 'Favorito') }), h('span', { class: 'sw sw-del', html: 'Papelera' + Cu.icon('trash') })),
      row);
    row.addEventListener('click', () => { if (!row.dataset.swiped) Cu.app.navigate('p-' + p.id); });
    row.addEventListener('contextmenu', (e) => { if (isTouch()) return; e.preventDefault(); Cu.sidebar.rowMenu(Object.assign(h('div'), { dataset: { id: p.id, kind: 'page' } }), { x: e.clientX, y: e.clientY }); });
    swipeable(row, { right: () => st().toggleFavorite(p.id), left: () => Cu.app.trashPage(p.id) });
    return item;
  }
  function swipeable(row, { left, right }) {
    let x0 = null, y0 = 0, dx = 0, lock = null;
    row.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; x0 = e.clientX; y0 = e.clientY; dx = 0; lock = null; });
    row.addEventListener('pointermove', (e) => {
      if (x0 == null) return; const mx = e.clientX - x0, my = e.clientY - y0;
      if (!lock) lock = Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my) ? 'x' : Math.abs(my) > 8 ? 'y' : null;
      if (lock !== 'x') return;
      dx = Math.max(-140, Math.min(140, mx)); row.classList.add('swiping'); row.style.transform = `translateX(${dx}px)`;
      row.parentElement.querySelector('.sw-fav').style.opacity = dx > 0 ? '1' : '0'; row.parentElement.querySelector('.sw-del').style.opacity = dx < 0 ? '1' : '0';
    });
    const end = () => {
      if (x0 == null) return; x0 = null; row.classList.remove('swiping'); row.style.transform = '';
      if (lock === 'x') { row.dataset.swiped = '1'; setTimeout(() => delete row.dataset.swiped, 50); if (navigator.vibrate && Math.abs(dx) > 90) navigator.vibrate(10); if (dx > 90) right(); else if (dx < -90) left(); }
    };
    row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end);
  }

  /* ---------- Inicio ---------- */
  function greeting() { const hr = new Date().getHours(); return hr < 6 ? 'Buenas noches' : hr < 13 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches'; }
  function renderHome() {
    topbar([{ label: 'Inicio' }], [saveBadge()]);
    const subs = st().subjectsSorted(); const pages = st().livePages();
    const scr = h('div', { class: 'screen' }, h('h1', { class: 'screen-title', text: greeting() }), h('p', { class: 'screen-sub', text: pages.length ? `${pages.length} ${pages.length === 1 ? 'página' : 'páginas'} en ${subs.length} ${subs.length === 1 ? 'proyecto' : 'proyectos'}` : 'Tus apuntes, ordenados y conectados.' }));
    if (!pages.length && !subs.length) { scr.append(emptyHome()); view().replaceChildren(scr); return; }
    const favs = st().favorites();
    if (favs.length) {
      const cards = h('div', { class: 'cards', role: 'list' });
      favs.forEach((p) => { const s = subjOf(p); const c = h('button', { type: 'button', class: 'card', role: 'listitem' }, h('span', { class: 'emo', text: p.icon || '📄' }), h('span', { class: 't', text: p.title || 'Sin título' }), h('span', { class: 'm', text: s ? s.name : fmtRel(p.updatedAt) })); c.addEventListener('click', () => Cu.app.navigate('p-' + p.id)); cards.append(c); });
      scr.append(h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h2', { text: 'Favoritos' })), cards));
    }
    const rec = st().recents(8); const seen = new Set(rec.map((p) => p.id));
    const recentList = rec.concat(pages.slice().sort((a, b) => b.updatedAt - a.updatedAt).filter((p) => !seen.has(p.id))).slice(0, 8);
    const nl = h('div', { class: 'nlist' }); recentList.forEach((p) => nl.append(noteRow(p)));
    scr.append(h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h2', { text: 'Recientes' }), isTouch() ? h('span', { class: 'muted', style: { fontSize: '12.5px' }, text: 'Desliza una nota para más acciones' }) : null), nl));
    const grid = h('div', { class: 'subjects' });
    subs.forEach((s) => { const n = st().countIn(s.id); const b = h('button', { type: 'button', class: 'subj' }, h('span', { class: 'emo', text: s.icon }), h('span', null, h('div', { class: 't', text: s.name }), h('div', { class: 'm', text: n + (n === 1 ? ' página' : ' páginas') }))); b.addEventListener('click', () => Cu.app.navigate('s-' + s.id)); grid.append(b); });
    const add = h('button', { type: 'button', class: 'subj', style: { background: 'transparent', border: '1px dashed var(--line-strong)' } }, h('span', { class: 'emo', html: Cu.icon('plus') }), h('span', { class: 't', text: 'Nuevo proyecto' }));
    add.addEventListener('click', () => Cu.sidebar.newSubject()); grid.append(add);
    scr.append(h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h2', { text: 'Proyectos' })), grid));
    view().replaceChildren(scr);
  }
  function emptyHome() {
    const art = '<svg class="art" viewBox="0 0 84 84" fill="none" aria-hidden="true"><rect x="14" y="8" width="54" height="68" rx="6" fill="var(--accent-soft)" stroke="currentColor" stroke-width="2"/><path d="M24 8v68" stroke="currentColor" stroke-width="2"/><path d="M32 26h26M32 36h26M32 46h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="62" cy="62" r="13" fill="var(--bg)" stroke="currentColor" stroke-width="2"/><path d="M62 56v12M56 62h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    const b1 = h('button', { type: 'button', class: 'btn btn-primary', html: Cu.icon('book', 'ic-sm') + 'Crear proyecto' });
    const b2 = h('button', { type: 'button', class: 'btn btn-outline', html: Cu.icon('plus', 'ic-sm') + 'Nueva página' });
    const b3 = h('button', { type: 'button', class: 'btn', text: 'Ver apuntes de ejemplo' });
    b1.addEventListener('click', () => Cu.sidebar.newSubject()); b2.addEventListener('click', () => Cu.app.newPage({}));
    b3.addEventListener('click', () => { const id = Cu.sample.create(); Cu.layers.toast('Apuntes de ejemplo creados. Bórralos cuando quieras.'); Cu.app.navigate('p-' + id); });
    return h('div', { class: 'empty' }, h('div', { html: art }), h('h3', { text: 'Empieza tu cuaderno' }), h('p', { text: 'Crea un proyecto (un curso, una asignatura, un trabajo…) y dentro tus páginas de apuntes. Se guardan solas y las verás igual en el Mac, el iPhone y el iPad.' }), h('div', { class: 'row' }, b1, b2, b3));
  }

  /* ---------- Proyecto (subject en el código) ---------- */
  function renderSubject(id) {
    const s = st().subject(id); if (!s || s.deletedAt) return notFound();
    const more = Cu.ibtn('more', 'Opciones del proyecto');
    more.addEventListener('click', () => Cu.sidebar.rowMenu(Object.assign(h('div'), { dataset: { id, kind: 'subject' } }), more));
    topbar([{ label: s.name, icon: s.icon }], [saveBadge(), more]);
    const ico = h('button', { type: 'button', class: 'page-icon', 'aria-label': 'Cambiar icono del proyecto', text: s.icon });
    ico.addEventListener('click', () => Cu.emoji.pick(ico, { current: s.icon, onPick: (e) => st().patchSubject(id, { icon: e || '📘' }) }));
    const newBtn = h('button', { type: 'button', class: 'btn btn-primary', html: Cu.icon('plus', 'ic-sm') + 'Nueva página' });
    newBtn.addEventListener('click', () => Cu.app.newPage({ subjectId: id }));
    const askBtn = h('button', { type: 'button', class: 'btn btn-outline needs-ai', html: Cu.icon('search', 'ic-sm') + 'Preguntar' }); askBtn.addEventListener('click', () => Cu.chat.ask({ type: 'subject', id }));
    const stBtn = h('button', { type: 'button', class: 'btn btn-outline needs-ai', html: Cu.icon('todo', 'ic-sm') + 'Estudiar' }); stBtn.addEventListener('click', () => Cu.study.create({ scope: { type: 'subject', id } }));
    const xpBtn = h('button', { type: 'button', class: 'btn btn-outline', html: Cu.icon('download', 'ic-sm') + 'Exportar' }); xpBtn.addEventListener('click', () => Cu.exporter.dialog({ type: 'subject', id }));
    const list = h('div', { class: 'nlist' });
    const walk = (pid, d) => st().children(id, pid).forEach((p) => { const it = noteRow(p, { meta: fmtRel(p.updatedAt) + (p.words ? ` · ${p.words} palabras` : '') }); it.querySelector('.nrow').style.paddingLeft = 4 + d * 22 + 'px'; list.append(it); walk(p.id, d + 1); });
    walk(null, 0);
    const n = st().countIn(id);
    const scr = h('div', { class: 'screen' }, ico, h('h1', { class: 'screen-title', text: s.name }), h('p', { class: 'screen-sub', text: n ? `${n} ${n === 1 ? 'página' : 'páginas'}` : 'Todavía no hay páginas en este proyecto.' }), h('div', { class: 'row', style: { flexWrap: 'wrap' } }, newBtn, askBtn, stBtn, xpBtn),
      h('section', { class: 'sec' }, n ? list : h('div', { class: 'empty' }, h('h3', { text: 'Sin páginas' }), h('p', { text: 'Crea la primera página de este proyecto.' }))));
    view().replaceChildren(scr);
  }

  /* ---------- Página ---------- */
  let pageToken = 0, unwatch = null;
  async function renderPage(id) {
    const token = ++pageToken;
    if (unwatch) { unwatch(); unwatch = null; }
    const p = st().page(id);
    if (!p) return notFound();
    if (p.deletedAt) return trashed(p);
    paintPageTop(p);
    const wrap = h('article', { class: 'page-wrap' + (p.cover ? ' has-cover' : ''), 'aria-label': p.title || 'Sin título' });
    const head = pageHead(p);
    const edEl = h('div', { class: 'editor', id: 'editor', 'aria-label': 'Contenido de la página' }, h('div', { class: 'row muted', style: { padding: '8px 2px', fontSize: '14px' } }, h('span', { class: 'spin' }), 'Cargando…'));
    const pg = h('div', { class: 'page' }, head, h('div', { class: 'page-sep', 'aria-hidden': 'true' }), edEl);
    wrap.append(...(p.cover ? [coverEl(p)] : []), pg);
    view().replaceChildren(wrap); view().scrollTop = 0;
    let content;
    try { content = await st().loadContent(id); }
    catch (e) { if (token !== pageToken) return; edEl.replaceChildren(h('div', { class: 'empty' }, h('h3', { text: 'No se ha podido abrir la página' }), h('p', { text: Cu.db.explain(e).msg }), h('button', { type: 'button', class: 'btn btn-primary', text: 'Reintentar', onclick: () => renderPage(id) }))); return; }
    if (token !== pageToken) return;
    if (st().state.offline) { // copia sin conexión: solo lectura
      const ro = Cu.blocks.readonly(content.blocks); ro.classList.remove('ai-mini'); ro.id = 'editor';
      edEl.replaceWith(ro); head.querySelectorAll('[contenteditable]').forEach((n) => n.setAttribute('contenteditable', 'false'));
      return;
    }
    let tpl = null;
    const ed = new Cu.Editor(edEl, id, Cu.util.clone(content), { reveal: (n) => Cu.shell.revealCaret(n), onChange: () => { panelSoon(); if (tpl && !edEl.classList.contains('single')) { tpl.remove(); tpl = null; } } });
    Cu.app.editor = ed;
    if (edEl.classList.contains('single') && !p.template) { tpl = templatePicker(id, ed, () => { tpl = null; }); edEl.after(tpl); }
    if (Cu.app.aiOnLoad) { const t = Cu.app.aiOnLoad; Cu.app.aiOnLoad = null; setTimeout(() => Cu.aiPanel.open(t), 150); }
    if (Cu.app.pendingBlock) { const b = Cu.app.pendingBlock; Cu.app.pendingBlock = null; if (ed.find(b)) setTimeout(() => ed.scrollToBlock(b), 60); }
    unwatch = st().watchContent(id, (c) => { if (!ed.applyRemote(Cu.util.clone(c))) L().toast('Esta página ha cambiado en otro dispositivo.', { action: { label: 'Cargar', fn: () => { ed.blocks = Cu.util.clone(c.blocks); ed.render(); ed.dirty = false; } } }); else panelSoon(); });
    st().touchRecent(id);
    renderPanel();
    if (Cu.app.focusTitleNext === id) { Cu.app.focusTitleNext = null; const t = $('.page-title'); if (t && !isTouch()) { t.focus(); } else if (t) t.focus(); }
  }
  function paintPageTop(p) {
    const s = subjOf(p);
    const crumbs = [];
    if (s) crumbs.push({ label: s.name, icon: s.icon, href: 's-' + s.id });
    st().ancestors(p.id).forEach((a) => crumbs.push({ label: a.title || 'Sin título', icon: a.icon, href: 'p-' + a.id }));
    crumbs.push({ label: p.title || 'Sin título', icon: p.icon });
    const star = Cu.ibtn(p.favorite ? 'starFill' : 'star', p.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos', { 'aria-pressed': String(p.favorite) });
    star.addEventListener('click', () => { st().toggleFavorite(p.id); paintPageTop(st().page(p.id)); });
    const ai = Cu.ibtn('sparkles', 'IA: resumir, mejorar, esquemas…', { class: 'needs-online needs-ai' }); ai.addEventListener('click', () => Cu.aiPanel.open());
    const panel = Cu.ibtn('panelRight', 'Índice, enlaces e información', { 'data-shell': 'panel', class: 'not-phone' });
    const more = Cu.ibtn('more', 'Opciones de la página');
    more.addEventListener('click', () => pageMenu(p.id, more));
    topbar(crumbs, [saveBadge(), ai, star, panel, more]);
  }
  function pageMenu(id, anchor) {
    const p = st().page(id);
    L().menu([
      { label: p.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos', icon: p.favorite ? 'starFill' : 'star', onClick: () => { st().toggleFavorite(id); paintPageTop(st().page(id)); } },
      ...(LOCAL ? [] : [
        { label: 'IA: resumir, mejorar, esquemas…', icon: 'sparkles', onClick: () => Cu.aiPanel.open() },
        { label: 'Preguntar sobre esta página', icon: 'search', onClick: () => Cu.chat.ask({ type: 'page', id }) },
        { label: 'Estudiar esta página (test o tarjetas)', icon: 'todo', onClick: () => Cu.study.create({ scope: { type: 'page', id } }) },
      ]),
      { label: 'Índice, enlaces e información', icon: 'list2', onClick: () => panelSheet() },
      { label: 'Ver en el grafo', icon: 'graph', onClick: () => Cu.graph.focus(id) },
      { label: 'Exportar (PDF o Markdown)…', icon: 'download', onClick: () => Cu.exporter.dialog({ type: 'page', id, sub: st().hasChildren(p) }) },
      'sep',
      { label: p.icon ? 'Cambiar icono' : 'Añadir icono', icon: 'smile', onClick: () => pickIcon(id, anchor) },
      { label: p.cover ? 'Cambiar portada' : 'Añadir portada', icon: 'image', onClick: () => coverMenu(id, anchor) },
      { label: 'Mover a…', icon: 'folderMove', onClick: () => Cu.sidebar.movePicker(id) },
      { label: 'Añadir subpágina', icon: 'plus', onClick: () => { Cu.sidebar.expand(id, true); Cu.app.newPage({ parentId: id }); } },
      'sep',
      { label: 'Página ancha', icon: 'width', check: st().settings.width === 'wide', onClick: () => Cu.app.setSetting('width', st().settings.width === 'wide' ? 'normal' : 'wide') },
      { label: 'Deshacer', icon: 'undo', hint: isTouch() ? '' : modName + '+Z', onClick: () => Cu.app.editor && Cu.app.editor.undo() },
      { label: 'Rehacer', icon: 'redo', hint: isTouch() ? '' : modName + '+⇧+Z', onClick: () => Cu.app.editor && Cu.app.editor.redo() },
      'sep',
      { label: 'Mover a la papelera', icon: 'trash', danger: true, onClick: () => Cu.app.trashPage(id) },
    ], anchor, { title: p.title || 'Página' });
  }
  function pageHead(p) {
    const head = h('header', { class: 'page-head page-top' });
    if (p.icon) { const ic = h('button', { type: 'button', class: 'page-icon', 'aria-label': 'Cambiar icono', text: p.icon }); ic.addEventListener('click', () => pickIcon(p.id, ic)); head.append(ic); }
    const acts = h('div', { class: 'page-hacts' });
    if (!p.icon) { const b = h('button', { type: 'button', class: 'btn', html: Cu.icon('smile', 'ic-sm') + 'Añadir icono' }); b.addEventListener('click', () => pickIcon(p.id, b)); acts.append(b); }
    if (!p.cover) { const b = h('button', { type: 'button', class: 'btn', html: Cu.icon('image', 'ic-sm') + 'Añadir portada' }); b.addEventListener('click', () => coverMenu(p.id, b)); acts.append(b); }
    if (acts.childNodes.length) head.append(acts);
    const title = h('h1', { class: 'page-title', contenteditable: 'true', role: 'textbox', 'aria-label': 'Título de la página', 'data-ph': 'Sin título', spellcheck: 'true', enterkeyhint: 'next' });
    title.textContent = p.title;
    title.addEventListener('input', () => {
      if (title.children.length) title.textContent = title.textContent;
      const v = title.textContent.replace(/\n/g, ' ');
      st().patchPage(p.id, { title: v });
      const last = $('#crumbs .crumb:last-child .ellipsis'); if (last) last.textContent = v || 'Sin título';
    });
    title.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s*\n\s*/g, ' ')); });
    title.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' && !e.isComposing) || (e.key === 'ArrowDown' && Cu.rt.onLastLine(title))) {
        e.preventDefault(); const ed = Cu.app.editor; if (!ed) return;
        const first = ed.blocks[0];
        if (e.key === 'Enter' && first && !ed.isEmptyText(first)) { ed.beforeOp(); ed.insert(Cu.schema.newBlock('p'), { beforeId: first.id }); } else if (first) ed.focus(first.id, 0);
      }
    });
    title.addEventListener('blur', () => st().savePage(p.id, { now: true }));
    head.append(title, propsEl(p));
    return head;
  }
  function propsEl(p) {
    const g = h('div', { class: 'props', role: 'group', 'aria-label': 'Propiedades' });
    const row = (icon, label, val) => { g.append(h('div', { class: 'prop-k', html: Cu.icon(icon, 'ic-sm') + '<span>' + esc(label) + '</span>' }), h('div', { class: 'prop-v' }, val)); };
    const s = subjOf(p);
    const sb = h('button', { type: 'button', class: 'prop-btn' + (s ? '' : ' ph'), 'aria-label': 'Cambiar proyecto' }, s ? h('span', { text: s.icon }) : null, h('span', { text: s ? s.name : 'Sin proyecto' }));
    sb.addEventListener('click', () => subjectPicker(p.id, sb));
    row('book', 'Proyecto', sb);
    const tags = h('div', { class: 'prop-v', style: { minHeight: 0 } });
    p.tags.forEach((t) => { const x = h('button', { type: 'button', class: 'tag-x', 'aria-label': 'Quitar etiqueta ' + t, html: Cu.icon('x', 'ic-sm') }); x.addEventListener('click', () => { st().patchPage(p.id, { tags: st().page(p.id).tags.filter((y) => y !== t) }); refreshProps(); }); tags.append(h('span', { class: 'chip', 'data-c': tagColor(t) }, h('span', { text: t }), x)); });
    const add = h('button', { type: 'button', class: 'prop-btn ph', html: Cu.icon('plus', 'ic-sm') + (p.tags.length ? '' : 'Añadir etiqueta'), 'aria-label': 'Añadir etiqueta' });
    add.addEventListener('click', () => addTags(p.id));
    tags.append(add);
    row('tag', 'Etiquetas', tags);
    const back = Cu.links.backlinks(p.id);
    if (back.length) { const b = h('button', { type: 'button', class: 'prop-btn', html: Cu.icon('link', 'ic-sm') }); b.append(`${back.length} ${back.length === 1 ? 'página enlaza' : 'páginas enlazan'} aquí`); b.addEventListener('click', () => openPanel('links')); row('link', 'Enlaces', b); }
    row('clock', 'Modificada', h('span', { class: 'muted', 'data-prop': 'updated', text: fmtFull(p.updatedAt) }));
    if (layout() !== 'phone') row('calendar', 'Creada', h('span', { class: 'muted', text: fmtFull(p.createdAt) }));
    return g;
  }
  function refreshProps() { const p = st().page(Cu.app.route.page); const old = $('.page-head .props'); if (p && old) old.replaceWith(propsEl(p)); }
  async function addTags(id) {
    const all = new Set(); st().livePages().forEach((p) => p.tags.forEach((t) => all.add(t)));
    const sug = [...all].slice(0, 12).join(', ');
    const v = await L().prompt({ title: 'Añadir etiquetas', label: 'Separadas por comas' + (sug ? ` (usadas: ${sug})` : ''), placeholder: 'examen, tema 3', ok: 'Añadir' });
    if (!v) return;
    const p = st().page(id); const nt = v.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    st().patchPage(id, { tags: [...new Set([...p.tags, ...nt])].slice(0, 30) }); refreshProps();
  }
  function subjectPicker(id, anchor) {
    const p = st().page(id);
    const items = st().subjectsSorted().map((s) => ({ label: s.name, emoji: s.icon, check: p.subjectId === s.id, onClick: () => { st().movePage(id, { subjectId: s.id, parentId: null, index: null }); afterMove(id); } }));
    items.push('sep', { label: 'Sin proyecto', icon: 'page', check: !p.subjectId, onClick: () => { st().movePage(id, { subjectId: null, parentId: null, index: null }); afterMove(id); } });
    items.push({ label: 'Nuevo proyecto…', icon: 'plus', onClick: async () => { const s = await Cu.sidebar.newSubject(); if (s) { st().movePage(id, { subjectId: s.id, parentId: null, index: null }); afterMove(id); } } });
    L().menu(items, anchor, { title: 'Proyecto' });
  }
  function afterMove(id) { paintPageTop(st().page(id)); refreshProps(); Cu.sidebar.reveal(id); }
  function pickIcon(id, anchor) {
    const p = st().page(id);
    Cu.emoji.pick(anchor, { current: p.icon, onPick: (e) => { st().patchPage(id, { icon: e }); rerenderHead(id); } });
  }
  function rerenderHead(id) {
    const p = st().page(id); const wrap = $('.page-wrap'); if (!p || !wrap) return;
    wrap.classList.toggle('has-cover', !!p.cover);
    const oldCover = wrap.querySelector('.cover'); if (oldCover) oldCover.remove();
    if (p.cover) wrap.prepend(coverEl(p));
    $('.page-head').replaceWith(pageHead(p)); paintPageTop(p);
  }
  function coverEl(p) {
    const c = h('div', { class: 'cover' + (p.cover.type === 'gradient' ? ' ' + p.cover.value : ''), role: 'img', 'aria-label': 'Portada' });
    if (p.cover.type === 'image') { const img = h('img', { alt: '', src: Cu.images.url(p.cover.assetId), style: { objectPosition: `center ${p.cover.pos}%` } }); c.append(img); }
    const ch = h('button', { type: 'button', class: 'btn', text: 'Cambiar portada' }); ch.addEventListener('click', () => coverMenu(p.id, ch));
    const rm = h('button', { type: 'button', class: 'btn', text: 'Quitar' }); rm.addEventListener('click', () => { st().patchPage(p.id, { cover: null }); rerenderHead(p.id); });
    c.append(h('div', { class: 'cover-acts' }, ch, rm));
    return c;
  }
  function coverMenu(id, anchor) {
    const sw = h('div', { class: 'swatches' });
    let api;
    Cu.schema.COVERS.forEach((g, i) => { const b = h('button', { type: 'button', class: 'swatch ' + g, style: { width: '72px', height: '44px' }, 'aria-label': 'Degradado ' + (i + 1) }); b.addEventListener('click', () => { api.close(); st().patchPage(id, { cover: { type: 'gradient', value: g } }); rerenderHead(id); }); sw.append(b); });
    const up = h('button', { type: 'button', class: 'btn btn-outline btn-block', html: Cu.icon('upload', 'ic-sm') + 'Subir una imagen' });
    up.addEventListener('click', () => {
      api.close();
      const inp = h('input', { type: 'file', accept: 'image/*', style: { position: 'fixed', left: '-9999px' } }); document.body.append(inp);
      inp.addEventListener('change', async () => {
        const f = inp.files[0]; inp.remove(); if (!f) return;
        const t = L().toast('Subiendo portada…', { ms: 20000 });
        try { const { blob } = await Cu.images.compress(f); const r = await Cu.images.upload(blob); st().patchPage(id, { cover: { type: 'image', assetId: r.id, pos: 50 } }); rerenderHead(id); t.remove(); }
        catch (e) { t.remove(); L().toast(e.msg || 'No se ha podido subir la portada', { err: true }); }
      }, { once: true });
      inp.click();
    });
    api = L().panel({ title: 'Portada', body: h('div', { style: { display: 'grid', gap: '12px' } }, sw, up), anchor });
  }
  function notFound() {
    topbar([{ label: 'No encontrada' }]);
    const b = h('button', { type: 'button', class: 'btn btn-primary', text: 'Volver al inicio' }); b.addEventListener('click', () => Cu.app.navigate('inicio'));
    view().replaceChildren(h('div', { class: 'screen' }, h('div', { class: 'empty' }, h('h3', { text: 'Esta página no existe' }), h('p', { text: 'Puede que se haya borrado o que el enlace no sea correcto.' }), b)));
  }
  function trashed(p) {
    topbar([{ label: p.title || 'Sin título', icon: p.icon }]);
    const r = h('button', { type: 'button', class: 'btn btn-primary', text: 'Restaurar' }); r.addEventListener('click', () => { st().restorePage(p.trashRoot && !p.trashRoot.startsWith('subj:') ? p.trashRoot : p.id); renderPage(p.id); });
    view().replaceChildren(h('div', { class: 'screen' }, h('div', { class: 'empty' }, h('h3', { text: 'Esta página está en la papelera' }), h('p', { text: 'Puedes restaurarla para seguir editándola.' }), r)));
  }

  /* ---------- Plantillas (en una página vacía) ---------- */
  function templatePicker(pageId, ed, onDone) {
    const box = h('div', { class: 'tpl-pick', role: 'group', 'aria-label': 'Plantillas' }, h('div', { class: 'mh', text: 'Empieza con una plantilla' }));
    const grid = h('div', { class: 'tpl-grid' });
    Cu.templates.list.forEach((t) => {
      const b = h('button', { type: 'button', class: 'tpl' }, h('span', { class: 'emo', text: t.icon }), h('span', { class: 'grow' }, h('span', { class: 't', text: t.name }), h('span', { class: 'm', text: t.desc })));
      b.addEventListener('click', () => {
        ed.beforeOp(); ed.blocks = t.blocks(); ed.render(); ed.changed('op');
        const pg = st().page(pageId); st().patchPage(pageId, { template: t.id, icon: pg.icon || t.icon });
        box.remove(); onDone(); rerenderHead(pageId);
        const title = $('.page-title'); if (title && !title.textContent.trim()) { title.focus(); return; }
        const first = ed.navs().find((n) => n.isContentEditable && Cu.rt.isEmpty(n)); if (first) ed.focusNav(first);
      });
      grid.append(b);
    });
    box.append(grid);
    return box;
  }

  /* ---------- Papelera ---------- */
  function renderTrash() {
    topbar([{ label: 'Papelera' }], [saveBadge()]);
    const t = st().trashed(); const n = t.pages.length + t.subjects.length;
    const empty = h('button', { type: 'button', class: 'btn btn-danger', disabled: !n, html: Cu.icon('trash', 'ic-sm') + 'Vaciar papelera' });
    empty.addEventListener('click', async () => {
      if (!(await L().confirm({ title: '¿Vaciar la papelera?', msg: 'Se borrarán para siempre todas las páginas y proyectos de la papelera, con sus imágenes. No se puede deshacer.', ok: 'Vaciar', danger: true }))) return;
      empty.disabled = true; const k = await st().emptyTrash(); L().toast(`${k} ${k === 1 ? 'página borrada' : 'páginas borradas'} para siempre`); renderTrash();
    });
    const list = h('div', { class: 'nlist' });
    const item = (icon, title, meta, onRestore, onDelete) => {
      const r = h('button', { type: 'button', class: 'btn btn-outline', text: 'Restaurar' }); r.addEventListener('click', onRestore);
      const d = Cu.ibtn('trash', 'Eliminar para siempre «' + title + '»', { class: 'danger-ib' }); d.addEventListener('click', onDelete);
      return h('div', { class: 'trow' }, h('span', { class: 'emo', html: icon }), h('span', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 't', text: title }), h('div', { class: 'm', text: meta })), r, d);
    };
    const del = async (key, title) => {
      if (!(await L().confirm({ title: `¿Eliminar «${title}» para siempre?`, msg: 'Se borrará con sus subpáginas e imágenes. No se puede deshacer.', ok: 'Eliminar', danger: true }))) return;
      await st().purge(key); L().toast('Eliminado para siempre'); renderTrash();
    };
    t.subjects.forEach((x) => { const c = [...st().state.pages.values()].filter((p) => p.trashRoot === 'subj:' + x.id).length;
      list.append(item(esc(x.icon), x.name, `Proyecto · ${c} ${c === 1 ? 'página' : 'páginas'} · ${fmtRel(x.deletedAt)}`, () => { st().restoreSubject(x.id); L().toast(`«${x.name}» restaurado`); renderTrash(); }, () => del('subj:' + x.id, x.name))); });
    t.pages.forEach((p) => { const s = subjOf(p); const kids = st().descendants(p.id).filter((d) => d.trashRoot === p.id).length;
      list.append(item(p.icon ? esc(p.icon) : Cu.icon('page'), p.title || 'Sin título', [s ? s.name : 'Sin proyecto', kids ? `+${kids} subpáginas` : '', fmtRel(p.deletedAt)].filter(Boolean).join(' · '),
        () => { st().restorePage(p.id); L().toast(`«${p.title || 'Sin título'}» restaurada`); renderTrash(); }, () => del(p.id, p.title || 'Sin título'))); });
    view().replaceChildren(h('div', { class: 'screen' }, h('h1', { class: 'screen-title', text: 'Papelera' }),
      h('p', { class: 'screen-sub', text: n ? 'Lo que borras queda aquí hasta que lo restaures o lo elimines para siempre.' : 'La papelera está vacía.' }),
      h('div', { class: 'row' }, empty), h('section', { class: 'sec' }, n ? list : h('div', { class: 'empty' }, h('div', { html: Cu.icon('trash', 'ic-lg') }), h('h3', { text: 'Nada por aquí' }), h('p', { text: 'Cuando muevas una página o un proyecto a la papelera, aparecerá aquí.' })))));
  }

  /* ---------- Panel derecho / hoja: índice e información ---------- */
  let panelTab = 'toc';
  const panelSoon = Cu.util.debounce(() => renderPanel(), 500);
  function panelContent() {
    const ed = Cu.app.editor; const p = Cu.app.route.page && st().page(Cu.app.route.page);
    if (!ed || !p) return h('div', { class: 'soon' }, h('b', { text: 'Sin página abierta' }), 'Abre una página para ver su índice y su información.');
    if (panelTab === 'toc') {
      const toc = ed.toc();
      if (!toc.length) return h('div', { class: 'soon' }, h('b', { text: 'Sin títulos todavía' }), 'Usa Título 1, 2 o 3 (o escribe «# » al principio de una línea) y aquí aparecerá el índice de la página.');
      const nav = h('nav', { class: 'toc', 'aria-label': 'Índice de la página' });
      toc.forEach((t) => { const b = h('button', { type: 'button', 'data-l': t.level, text: t.text || 'Sin título' }); b.addEventListener('click', () => { ed.scrollToBlock(t.id); if (Cu.layers.isOpen()) Cu.layers.closeTop(); }); nav.append(b); });
      return nav;
    }
    if (panelTab === 'info') {
      const s = ed.stats(); const subj = subjOf(p);
      const dl = h('dl', { class: 'stat' });
      [['Palabras', s.words.toLocaleString('es')], ['Caracteres', s.chars.toLocaleString('es')], ['Bloques', s.blocks], ['Lectura', Math.max(1, Math.round(s.words / 200)) + ' min'], ['Proyecto', subj ? subj.name : '—'], ['Creada', fmtFull(p.createdAt)], ['Modificada', fmtFull(p.updatedAt)]]
        .forEach(([k, v]) => dl.append(h('dt', { text: k }), h('dd', { text: String(v) })));
      return dl;
    }
    if (panelTab === 'links') return Cu.links.panel(p.id, { onGo: () => { if (Cu.layers.isOpen()) Cu.layers.closeAll(); } });
    if (LOCAL) return h('p', { class: 'ai-off-note', text: Cu.env.AI_NOTICE });
    if (panelTab === 'chat') return Cu.chat.el({ compact: true, scope: { type: 'page', id: p.id } });
    return Cu.aiPanel.el();
  }
  function tabs(onSwitch) {
    const t = h('div', { class: 'rp-tabs', role: 'tablist' });
    if (LOCAL && (panelTab === 'ai' || panelTab === 'chat')) panelTab = 'toc';
    [['toc', 'Índice'], ['info', 'Info'], ['links', 'Enlaces'], ...(LOCAL ? [] : [['ai', 'IA'], ['chat', 'Chat']])].forEach(([k, l]) => { const b = h('button', { type: 'button', class: 'rp-tab', role: 'tab', 'aria-selected': String(panelTab === k), text: l }); b.addEventListener('click', () => { panelTab = k; onSwitch(); }); t.append(b); });
    return t;
  }
  function renderPanel() {
    const rp = $('#rpanel'); if (!rp || layout() !== 'desktop') return; // en móvil/tablet el panel va en una hoja
    const close = Cu.ibtn('x', 'Cerrar panel'); close.addEventListener('click', () => Cu.shell.setPanel(false));
    rp.replaceChildren(h('div', { class: 'rp-head' }, tabs(renderPanel), close), h('div', { class: 'rp-body' + (panelTab === 'chat' ? ' rp-chat' : '') }, panelContent()));
  }
  function openPanel(tab) {
    if (tab) panelTab = tab;
    if (layout() === 'desktop') { Cu.shell.setPanel(true); renderPanel(); } else panelSheet();
  }
  function panelSheet() {
    const body = h('div');
    const draw = () => { if (panelTab === 'chat') { L().closeAll(); Cu.chat.ask({ type: 'page', id: Cu.app.route.page }); return; } body.replaceChildren(tabs(draw), h('div', { style: { paddingTop: '12px' } }, panelContent())); };
    draw(); L().sheet({ title: 'Página', body, tall: false });
  }
  bus.on('panel-sheet', panelSheet);

  /* ---------- Búsqueda global (título, etiquetas, proyecto y contenido) ---------- */
  const snipEl = (sn) => (sn ? h('span', { class: 'snip' }, sn.pre, h('mark', { text: sn.hit }), sn.post) : null);
  function openResult(r) { Cu.app.pendingBlock = r.blockId || null; Cu.app.navigate('p-' + r.page.id); }
  function resultRow(r) {
    const s = subjOf(r.page);
    const b = h('button', { type: 'button', class: 'sres' },
      h('span', { class: 'emo', html: r.page.icon ? esc(r.page.icon) : Cu.icon('page') }),
      h('span', { class: 'grow', style: { minWidth: 0 } },
        h('span', { class: 't', text: r.page.title || 'Sin título' }),
        h('span', { class: 'm', text: [s ? s.name : 'Sin proyecto', r.where === 'title' ? 'en el título' : r.where === 'tag' ? 'en las etiquetas' : 'en el contenido'].join(' · ') }),
        snipEl(r.snip)));
    b.addEventListener('click', () => openResult(r));
    return b;
  }
  function recentList(n = 10) { const r = st().recents(n); const seen = new Set(r.map((p) => p.id)); return r.concat(st().livePages().sort((a, b) => b.updatedAt - a.updatedAt).filter((p) => !seen.has(p.id))).slice(0, n); }
  function renderSearch() {
    topbar([{ label: 'Buscar' }]);
    const input = h('input', { class: 'input', type: 'search', placeholder: 'Buscar en tus apuntes…', 'aria-label': 'Buscar', autocomplete: 'off', enterkeyhint: 'search' });
    const status = h('p', { class: 'muted', style: { fontSize: '13px', margin: '8px 2px 16px' }, role: 'status', text: 'Busca por título, etiqueta, proyecto o contenido.' });
    const list = h('div', { class: 'nlist' });
    const draw = () => {
      const q = input.value.trim();
      if (!q) { list.replaceChildren(h('div', { class: 'mh', text: 'Recientes' }), ...recentList().map((p) => noteRow(p))); return; }
      const r = Cu.search.query(q);
      list.replaceChildren(...(r.length ? r.map(resultRow) : [h('p', { class: 'muted', style: { padding: '16px 4px' }, text: 'Sin resultados.' })]));
      status.textContent = Cu.search.ready() ? `${r.length} ${r.length === 1 ? 'resultado' : 'resultados'}` : 'Buscando también dentro de las páginas…';
    };
    input.addEventListener('input', draw); draw();
    const off = bus.on('search-ready', () => { if (input.isConnected) draw(); else off(); });
    Cu.search.ensure().catch(() => { status.textContent = 'No se ha podido cargar el contenido; busco solo por título.'; });
    view().replaceChildren(h('div', { class: 'screen search-screen' }, h('h1', { class: 'screen-title', text: 'Buscar' }), h('div', { class: 'search-wrap' }, h('span', { html: Cu.icon('search') }), input), status, list));
    setTimeout(() => input.focus(), 50);
  }
  function palette() {
    if ($('.palette')) return;
    const input = h('input', { type: 'text', placeholder: 'Buscar páginas o acciones…', 'aria-label': 'Buscar', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true' });
    const list = h('div', { class: 'palette-list', role: 'listbox' });
    const wrap = h('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Búsqueda rápida' },
      h('div', { class: 'palette-box' }, h('div', { class: 'palette-in' }, h('span', { html: Cu.icon('search'), class: 'muted' }), input), list,
        h('div', { class: 'palette-foot' }, h('span', { html: '<span class="kbd">↑</span> <span class="kbd">↓</span> moverse' }), h('span', { html: '<span class="kbd">↵</span> abrir' }), h('span', { html: '<span class="kbd">Esc</span> cerrar' }))));
    let items = [], idx = 0;
    const layer = { close };
    const actions = [
      { label: 'Nueva página', icon: 'plus', run: () => Cu.app.newPage({}) },
      { label: 'Nuevo proyecto', icon: 'book', run: () => Cu.sidebar.newSubject() },
      { label: 'Ir a Inicio', icon: 'home', run: () => Cu.app.navigate('inicio') },
      { label: 'Ajustes', icon: 'settings', run: () => Cu.app.navigate('ajustes') },
      { label: 'Papelera', icon: 'trash', run: () => Cu.app.navigate('papelera') },
      { label: 'Grafo de páginas', icon: 'graph', run: () => Cu.app.navigate('grafo') },
      { label: 'Exportar (PDF o Markdown)…', icon: 'download', run: () => Cu.exporter.dialog() },
      { label: 'Descargar copia completa', icon: 'archive', run: () => Cu.exporter.backup() },
      { label: 'Importar notas o una copia…', icon: 'upload', run: () => Cu.importer.pick() },
      { label: 'Atajos de teclado', icon: 'keyboard', run: () => shortcutsDialog() },
      ...Cu.templates.list.map((t) => ({ label: 'Nueva página · ' + t.name, emoji: t.icon, run: () => Cu.app.newPage({ template: t.id }) })),
    ];
    Cu.search.ensure().then(() => { if (wrap.isConnected) draw(); }).catch(() => {});
    function draw() {
      const q = input.value.trim(); const pages = q ? Cu.search.query(q, { limit: 12 }) : recentList(8).map((page) => ({ page }));
      const acts = actions.filter((a) => !q || norm(a.label).includes(norm(q)));
      items = [...pages, ...acts]; idx = Math.min(idx, Math.max(0, items.length - 1));
      list.replaceChildren();
      if (pages.length) list.append(h('div', { class: 'mh', text: q ? 'Páginas' : 'Recientes' }));
      items.forEach((it, i) => {
        if (i === pages.length && acts.length) list.append(h('div', { class: 'mh', text: 'Acciones' }));
        const b = it.page
          ? h('button', { type: 'button', class: 'mi', role: 'option', 'aria-selected': String(i === idx) }, h('span', { style: { width: '20px', textAlign: 'center', alignSelf: 'flex-start', marginTop: '2px' }, html: it.page.icon ? esc(it.page.icon) : Cu.icon('page') }),
              h('span', { class: 'mi-txt' }, h('span', { class: 'ellipsis', text: it.page.title || 'Sin título' }), it.snip && it.where !== 'title' ? h('small', { class: 'snip' }, it.snip.pre, h('mark', { text: it.snip.hit }), it.snip.post) : null),
              h('span', { class: 'hint', text: (subjOf(it.page) || {}).name || '' }))
          : h('button', { type: 'button', class: 'mi', role: 'option', 'aria-selected': String(i === idx) }, it.emoji ? h('span', { style: { width: '18px', textAlign: 'center' }, text: it.emoji }) : h('span', { html: Cu.icon(it.icon) }), h('span', { class: 'lbl', text: it.label }));
        b.addEventListener('click', () => run(it)); b.addEventListener('mousemove', () => { if (idx !== i) { idx = i; mark(); } });
        list.append(b);
      });
      if (!items.length) list.append(h('div', { class: 'mh', text: 'Sin resultados' }));
    }
    const mark = () => { const bs = list.querySelectorAll('.mi'); bs.forEach((b, i) => b.setAttribute('aria-selected', String(i === idx))); bs[idx]?.scrollIntoView({ block: 'nearest' }); };
    function run(it) { close(); if (it.page) openResult(it); else it.run(); }
    function close() { wrap.remove(); const i = paletteStack.indexOf(layer); if (i >= 0) paletteStack.splice(i, 1); }
    input.addEventListener('input', () => { idx = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(items.length - 1, idx + 1); mark(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); mark(); }
      else if (e.key === 'Enter' && items[idx]) { e.preventDefault(); run(items[idx]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
    wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) close(); });
    document.getElementById('layers').append(wrap); paletteStack.push(layer);
    draw(); input.focus();
  }
  const paletteStack = [];

  /* ---------- IA: chat con tus apuntes y modo estudio ---------- */
  function aiTabs(active) {
    const t = h('div', { class: 'seg ai-tabs', role: 'tablist', 'aria-label': 'IA' });
    [['ia', 'Chat'], ['estudiar', 'Estudiar']].forEach(([k, l]) => { const b = h('button', { type: 'button', role: 'tab', 'aria-pressed': String(active === k), 'aria-selected': String(active === k), text: l }); b.addEventListener('click', () => Cu.app.navigate(k)); t.append(b); });
    return t;
  }
  function topbarSimple(label, onBack) {
    const crumbs = onBack ? [{ label: 'Estudiar', href: 'estudiar' }, { label }] : [{ label }];
    let back = null; if (onBack) { back = Cu.ibtn('left', 'Volver', { class: 'only-phone' }); back.addEventListener('click', onBack); }
    topbar(crumbs, [back]);
  }
  function renderAI() {
    topbar([{ label: 'IA' }]);
    view().classList.add('view-chat');
    view().replaceChildren(h('div', { class: 'screen chat-screen' }, aiTabs('ia'), Cu.chat.el({})));
  }

  /** Modo local: lo que se ve en #ia y #estudiar */
  function renderAINotice() {
    topbar([{ label: 'IA' }]);
    const home = h('button', { type: 'button', class: 'btn btn-outline', text: 'Ir al inicio' }); home.addEventListener('click', () => Cu.app.navigate('inicio'));
    view().replaceChildren(h('div', { class: 'screen' }, h('div', { class: 'empty' }, h('span', { html: Cu.icon('sparkles', 'ic-lg'), class: 'muted' }), h('h3', { text: 'IA no disponible en esta versión' }), h('p', { text: Cu.env.AI_NOTICE + '.' }), home)));
  }

  /* ---------- Ajustes ---------- */
  function seg(key, opts) {
    const cur = st().settings[key] || opts[0][0];
    const s = h('div', { class: 'seg', role: 'group' });
    opts.forEach(([v, l]) => { const b = h('button', { type: 'button', 'aria-pressed': String(cur === v), text: l }); b.addEventListener('click', () => { Cu.app.setSetting(key, v); s.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }); s.append(b); });
    return s;
  }
  function renderSettings() {
    topbar([{ label: 'Ajustes' }], [saveBadge()]);
    const row = (icon, t, d, ctrl) => h('div', { class: 'set-row' }, h('span', { html: Cu.icon(icon), class: 'muted' }), h('div', { class: 'txt' }, h('span', { text: t }), d ? h('small', { text: d }) : null), ctrl);
    const storage = h('small', { text: 'Calculando…' }); const meter = h('div', { class: 'meter' }, h('i', { style: { width: '0%' } }));
    Cu.images.usage().then((u) => { if (!u) { storage.textContent = 'No disponible'; return; } storage.textContent = `${Cu.util.fmtBytes(u.bytes)} de ${Cu.util.fmtBytes(u.maxBytes)} · ${u.files} archivos`; meter.firstChild.style.width = Math.min(100, (u.bytes / u.maxBytes) * 100).toFixed(1) + '%'; });
    const sample = h('button', { type: 'button', class: 'btn btn-outline', text: 'Cargar datos de ejemplo' });
    sample.addEventListener('click', () => { const id = Cu.sample.create(); L().toast('Apuntes de ejemplo creados'); Cu.app.navigate('p-' + id); });
    const wipe = h('button', { type: 'button', class: 'btn btn-outline', text: 'Borrar todos los datos' });
    wipe.addEventListener('click', async () => { if (!(await L().confirm({ title: '¿Borrar todos los datos?', msg: 'Se borrarán para siempre todos los proyectos, páginas, imágenes, chats, tarjetas y tests, y los ajustes. No se puede deshacer.', ok: 'Borrar todo', danger: true }))) return; wipe.disabled = true; wipe.textContent = 'Borrando…'; try { await Cu.sample.wipe(); } catch (e) { wipe.disabled = false; wipe.textContent = 'Borrar todos los datos'; L().toast('No se ha podido borrar todo. Inténtalo de nuevo.', { err: true }); } });
    const sc = h('button', { type: 'button', class: 'btn btn-outline', text: 'Ver' }); sc.addEventListener('click', shortcutsDialog);
    const n = st().livePages().length;
    view().replaceChildren(h('div', { class: 'screen' }, h('h1', { class: 'screen-title', text: 'Ajustes' }),
      h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h2', { text: 'Apariencia' })), h('div', { class: 'set-group' },
        row('sun', 'Tema', 'Sistema sigue el modo claro u oscuro de tu dispositivo', seg('theme', [['system', 'Sistema'], ['light', 'Claro'], ['dark', 'Oscuro']])),
        row('width', 'Ancho de página', 'En pantallas grandes', seg('width', [['normal', 'Normal'], ['wide', 'Ancho']])),
        row('textSize', 'Tamaño del texto', null, seg('text', [['normal', 'Normal'], ['large', 'Grande']])))),
      h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h2', { text: 'Datos' })), h('div', { class: 'set-group' },
        row('database', 'Páginas', LOCAL ? 'Guardadas en este navegador (IndexedDB). No salen de este dispositivo' : 'Guardadas en tu espacio privado y sincronizadas entre dispositivos', h('span', { class: 'muted', text: String(n) })),
        h('div', { class: 'set-row' }, h('span', { html: Cu.icon('image'), class: 'muted' }), h('div', { class: 'txt' }, h('span', { text: 'Imágenes' }), storage, meter)),
        row('trash', 'Papelera', 'Restaurar o borrar para siempre', (() => { const b = h('button', { type: 'button', class: 'btn btn-outline', text: 'Abrir' }); b.addEventListener('click', () => Cu.app.navigate('papelera')); return b; })()),
        row('layers', 'Apuntes de ejemplo', 'Para probar la app; llevan la etiqueta «ejemplo»', sample),
        st().state.readOnly ? null : row('trash', 'Borrar todos los datos', 'Deja la app vacía, como recién instalada', wipe),
        null)),
      exportSection(row), offlineSection(row), LOCAL ? null : desktopSection(row),
      h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h2', { text: 'Ayuda' })), h('div', { class: 'set-group' },
        Object.assign(row('keyboard', 'Atajos de teclado', null, sc), { className: 'set-row not-touch' }),
        LOCAL ? row('sparkles', 'Funciones de IA', Cu.env.AI_NOTICE + '.', null) : null,
        row('info', 'Cuaderno · Fase 5', 'Modelo de datos v' + Cu.schema.SCHEMA_VERSION + (LOCAL ? ' · versión web' : ''), null)))));
  }
  function btn(label, fn, cls = 'btn-outline') { const b = h('button', { type: 'button', class: 'btn ' + cls, text: label }); b.addEventListener('click', fn); return b; }
  function exportSection(row) {
    const last = st().settings.lastBackup;
    const ro = st().state.readOnly;
    return h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h2', { text: 'Exportar y copias' })), h('div', { class: 'set-group' },
      row('download', 'Exportar', 'Una página, un proyecto o todo, en PDF o Markdown', btn('Exportar', () => Cu.exporter.dialog())),
      row('archive', 'Copia completa', (last ? 'Última: ' + Cu.util.fmtRel(last) : 'Aún no has hecho ninguna') + '. Un .zip con todo: páginas, imágenes, tarjetas y chats', btn('Descargar', () => Cu.exporter.backup())),
      ro ? null : row('upload', 'Importar', 'Una copia de Cuaderno, o notas en Markdown de Obsidian o Notion (.md o .zip)', btn('Elegir archivo', () => Cu.importer.pick()))));
  }
  function offlineSection(row) {
    const info = h('small', { text: 'Calculando…' });
    const paint = () => Cu.offline.info().then((i) => { if (!info.isConnected && info.dataset.done) return; info.dataset.done = '1'; info.textContent = !Cu.offline.enabled() ? 'Desactivada en este dispositivo' : i.at ? `${i.pages} páginas (${i.contents} con contenido) e ${i.images} ${i.images === 1 ? 'imagen' : 'imágenes'} (${Cu.util.fmtBytes(i.imgBytes)}) · actualizada ${Cu.util.fmtRel(Math.max(i.at, i.contentAt || 0))}` : 'Se prepara unos segundos después de abrir la app'; });
    const sw = (on, fn, label) => { const b = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on), 'aria-label': label }); b.addEventListener('click', () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); fn(v); setTimeout(paint, 400); }); return b; };
    const upd = btn('Actualizar ahora', async () => { upd.disabled = true; upd.textContent = 'Actualizando…'; await Cu.offline.refresh(); upd.disabled = false; upd.textContent = 'Actualizar ahora'; paint(); });
    const off = Cu.util.bus.on('offline-info', () => { if (!info.isConnected) { off(); return; } paint(); });
    paint();
    return h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h2', { text: 'Sin conexión' })), h('div', { class: 'set-group' },
      row('wifi', 'Copia de lectura en este dispositivo', 'Si falla la conexión, podrás seguir leyendo tus apuntes (sin editar)', sw(Cu.offline.enabled(), (v) => Cu.offline.setEnabled(v), 'Copia de lectura sin conexión')),
      row('image', 'Incluir imágenes', 'Hasta 60 MB, empezando por las páginas más recientes', sw(Cu.offline.withImages(), (v) => Cu.offline.setImages(v), 'Incluir imágenes en la copia')),
      h('div', { class: 'set-row' }, h('span', { html: Cu.icon('clock'), class: 'muted' }), h('div', { class: 'txt' }, h('span', { text: 'Estado' }), info), upd)));
  }
  function desktopSection(row) {
    const ctl = h('span', { class: 'muted', text: '…' }); const sub = h('small', { text: 'Comprobando…' });
    Cu.desktopApp.state().then((s) => {
      if (s === 'in-app') { sub.textContent = 'Estás usando la app de Mac. Menú Archivo e Ir con atajos; los cambios se sincronizan con el iPhone.'; ctl.textContent = 'Instalada'; }
      else if (s === 'installed') { sub.textContent = 'Ya está instalada en este ordenador: búscala en Aplicaciones o en el Dock.'; ctl.textContent = 'Instalada'; }
      else if (s === 'available') { sub.textContent = 'Ventana e icono propios en el Dock. Tus apuntes siguen sincronizados con el iPhone.'; const b = btn('Instalar', async () => { b.disabled = true; const r = await Cu.desktopApp.install(); b.disabled = false; if (r === 'installed') { L().toast('Instalando Cuaderno en el Mac…', { ms: 3000 }); ctl.replaceWith(h('span', { class: 'muted', text: 'Instalada' })); } else if (r === 'failed' || r === 'unavailable') L().toast('No se ha podido instalar desde aquí.', { err: true }); }, 'btn-primary'); ctl.replaceWith(b); }
      else { sub.textContent = 'Abre Cuaderno en la app de Claude para Mac y vuelve aquí para instalarla.'; ctl.textContent = ''; }
    });
    return h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h2', { text: 'App de Mac' })), h('div', { class: 'set-group' },
      h('div', { class: 'set-row' }, h('span', { html: Cu.icon('laptop'), class: 'muted' }), h('div', { class: 'txt' }, h('span', { text: 'Cuaderno como app' }), sub), ctl)));
  }
  function shortcutsDialog() {
    const k = (...keys) => h('span', { class: 'k' }, ...keys.map((x) => h('span', { class: 'kbd', text: x })));
    const g = h('div', { class: 'shortcuts' });
    const add = (label, ...keys) => g.append(h('span', { text: label }), k(...keys));
    const sec = (t) => g.append(h('h3', { text: t }));
    const M = modName;
    sec('General');
    add('Buscar / ir a una página', M, 'K'); add('Nueva página', M, 'N'); add('Nueva página (en el navegador)', 'Alt', 'N');
    add('Grafo', M, '⇧', 'G'); add('Exportar', M, '⇧', 'E');
    add('Plegar barra lateral', M, '\\'); add('· con teclado español', M, 'ç'); add('Panel derecho', M, '⇧', '\\'); add('Esta lista', M, '/');
    sec('Editor');
    add('Insertar bloque', '/'); add('Deshacer / rehacer', M, 'Z'); add('', M, '⇧', 'Z'); add('Negrita · cursiva · subrayado', M, 'B'); add('', M, 'I'); add('', M, 'U');
    add('Código en línea', M, 'E'); add('Tachado · resaltar', M, '⇧', 'S'); add('', M, '⇧', 'H'); add('Enlace (con texto seleccionado)', M, 'K');
    add('Texto · Título 1 · 2 · 3', M, Cu.util.isMac ? '⌥' : 'Alt', '0–3'); add('Mover bloque', M, '⇧', '↑/↓'); add('Duplicar bloque', M, 'D'); add('Sangría', 'Tab'); add('Quitar sangría', '⇧', 'Tab');
    sec('Atajos Markdown (al principio de una línea)');
    add('Títulos', '#', '##', '###'); add('Lista · numerada', '-', '1.'); add('Tareas', '[]'); add('Cita · desplegable', '>', '>>'); add('Aviso · fórmula', '!', '$$'); add('Código · separador', '```', '---'); add('Enlazar otra página', '[[');
    add('En línea: **negrita**, *cursiva*, `código`, ~~tachado~~, ==resaltado==', '');
    L().dialog({ title: 'Atajos de teclado', body: g, wide: true, actions: [{ label: 'Cerrar', primary: true }] });
  }

  Cu.views = { renderAINotice, renderHome, renderSubject, renderPage, renderSearch, renderAI, renderSettings, renderPanel, palette, shortcutsDialog, paintPageTop, refreshProps, openPanel, renderTrash, aiTabs, topbarSimple, paletteOpen: () => paletteStack.length > 0, closePalette: () => paletteStack.forEach((l) => l.close()) };
})();
