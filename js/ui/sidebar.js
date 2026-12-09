/* Barra lateral: favoritos y árbol Proyectos → páginas → subpáginas (sin límite de niveles).
   Ratón: arrastrar y soltar, clic derecho. Táctil: mantener pulsado y arrastrar, botón ⋯. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, $, ls, isTouch, bus, longPress } = Cu.util;
  const st = () => Cu.store;
  let treeEl, expanded;

  function init() {
    treeEl = $('#sb-tree');
    expanded = new Set(ls.get('expanded', []));
    treeEl.addEventListener('click', onClick);
    treeEl.addEventListener('contextmenu', (e) => { const r = e.target.closest('.tr'); if (!r || isTouch()) return; e.preventDefault(); rowMenu(r, { x: e.clientX, y: e.clientY }); });
    treeEl.addEventListener('keydown', onKey);
    treeEl.addEventListener('pointerdown', onPointerDown);
    attachLongPress();
    bus.on('pages', render); bus.on('subjects', render); bus.on('route', render);
  }
  const saveExp = () => ls.set('expanded', [...expanded].slice(-400));
  function expand(id, v = true) { if (v) expanded.add(id); else expanded.delete(id); saveExp(); }
  /** Abre todos los antecesores para que la página actual se vea en el árbol */
  function reveal(pageId) { const p = st().page(pageId); if (!p) return; if (p.subjectId) expanded.add('s:' + p.subjectId); st().ancestors(pageId).forEach((a) => expanded.add(a.id)); saveExp(); }

  /* ---------- Pintado ---------- */
  function render() {
    if (!treeEl || !st().state.ready) return;
    const cur = Cu.app && Cu.app.route && Cu.app.route.page;
    const frag = document.createDocumentFragment();
    // Favoritos
    const favs = st().favorites();
    if (favs.length) {
      const sec = h('div', { class: 'sb-sec' }, h('div', { class: 'sb-sec-head' }, h('span', { text: 'Favoritos' })));
      const t = h('div', { class: 'tree', role: 'group' });
      favs.forEach((p) => t.append(pageRow(p, 0, cur, { fav: true })));
      sec.append(t); frag.append(sec);
    }
    // Proyectos (en el código se llaman "subjects")
    const add = Cu.ibtn('plus', 'Nuevo proyecto', { 'data-a': 'new-subject' });
    const sec = h('div', { class: 'sb-sec' }, h('div', { class: 'sb-sec-head' }, h('span', { text: 'Proyectos' }), add));
    const tree = h('div', { class: 'tree', role: 'tree', 'aria-label': 'Proyectos y páginas' });
    const subs = st().subjectsSorted();
    for (const s of subs) {
      const open = expanded.has('s:' + s.id);
      tree.append(subjectRow(s, open, Cu.app && Cu.app.route && Cu.app.route.subject === s.id));
      if (open) branch(tree, s.id, null, 1, cur);
    }
    if (!subs.length) tree.append(h('div', { class: 'tree-empty', style: { '--d': 0, paddingLeft: '12px' }, text: 'Crea tu primer proyecto con el botón +' }));
    sec.append(tree); frag.append(sec);
    // Páginas sin proyecto
    const loose = st().children(null, null);
    if (loose.length) {
      const s2 = h('div', { class: 'sb-sec' }, h('div', { class: 'sb-sec-head' }, h('span', { text: 'Sin proyecto' })));
      const t2 = h('div', { class: 'tree', role: 'tree', 'data-drop-subject': '' });
      branch(t2, null, null, 0, cur); s2.append(t2); frag.append(s2);
    }
    treeEl.replaceChildren(frag);
  }
  function branch(container, subjectId, parentId, depth, cur) {
    const kids = st().children(subjectId, parentId);
    if (!kids.length && parentId) { container.append(h('div', { class: 'tree-empty', style: { '--d': depth }, text: 'Sin subpáginas' })); return; }
    if (!kids.length && !parentId && subjectId) { container.append(h('div', { class: 'tree-empty', style: { '--d': depth }, text: 'Sin páginas todavía' })); return; }
    for (const p of kids) {
      const open = expanded.has(p.id);
      container.append(pageRow(p, depth, cur, { open }));
      if (open) branch(container, subjectId, p.id, depth + 1, cur);
    }
  }
  function subjectRow(s, open, current) {
    const n = st().countIn(s.id);
    return h('div', { class: 'tr subject', role: 'treeitem', tabindex: '0', 'aria-expanded': String(open), 'aria-level': 1, 'data-kind': 'subject', 'data-id': s.id, style: { '--d': 0 }, 'aria-current': current ? 'page' : null },
      h('button', { type: 'button', class: 'twisty', tabindex: '-1', 'aria-label': open ? 'Plegar' : 'Desplegar', 'data-a': 'twisty', html: Cu.icon('right') }),
      h('span', { class: 'emo', text: s.icon || '📘' }),
      h('span', { class: 'lbl', text: s.name }),
      h('span', { class: 'count', 'aria-label': n + ' páginas', text: n || '' }),
      h('span', { class: 'acts' }, Cu.ibtn('more', 'Opciones de ' + s.name, { 'data-a': 'menu', tabindex: '-1' }), Cu.ibtn('plus', 'Nueva página en ' + s.name, { 'data-a': 'add', tabindex: '-1', class: 'add-child' })));
  }
  function pageRow(p, depth, cur, { fav = false, open = false } = {}) {
    const hasKids = !fav && st().hasChildren(p);
    const title = p.title || 'Sin título';
    return h('div', { class: 'tr', role: 'treeitem', tabindex: '0', 'aria-level': depth + 1, 'aria-expanded': hasKids ? String(open) : null, 'data-kind': fav ? 'fav' : 'page', 'data-id': p.id, style: { '--d': depth }, 'aria-current': cur === p.id ? 'page' : null },
      fav ? h('span', { class: 'twisty leaf', 'aria-hidden': 'true', html: Cu.icon('right') }) : h('button', { type: 'button', class: 'twisty' + (hasKids ? '' : ' leaf'), tabindex: '-1', 'aria-label': hasKids ? (open ? 'Plegar' : 'Desplegar') : 'Sin subpáginas', 'data-a': hasKids ? 'twisty' : null, html: Cu.icon('right') }),
      h('span', { class: 'emo', html: p.icon ? Cu.util.esc(p.icon) : Cu.icon('page', 'ic-sm') }),
      h('span', { class: 'lbl', text: title }),
      h('span', { class: 'acts' }, Cu.ibtn('more', 'Opciones de ' + title, { 'data-a': 'menu', tabindex: '-1' }), fav ? null : Cu.ibtn('plus', 'Añadir subpágina', { 'data-a': 'add', tabindex: '-1', class: 'add-child' })));
  }

  /* ---------- Interacción ---------- */
  function onClick(e) {
    if (justDragged) return;
    const a = e.target.closest('[data-a]');
    if (a && a.dataset.a === 'new-subject') { newSubject(); return; }
    const r = e.target.closest('.tr'); if (!r) return;
    const id = r.dataset.id, kind = r.dataset.kind;
    if (a) {
      if (a.dataset.a === 'twisty') { expand(kind === 'subject' ? 's:' + id : id, r.getAttribute('aria-expanded') !== 'true'); render(); return; }
      if (a.dataset.a === 'menu') { rowMenu(r, a); return; }
      if (a.dataset.a === 'add') { addChild(r); return; }
    }
    if (kind === 'subject') { if (r.getAttribute('aria-expanded') !== 'true') expand('s:' + id, true); Cu.app.navigate('s-' + id); render(); }
    else Cu.app.navigate('p-' + id);
  }
  function addChild(r) {
    const id = r.dataset.id;
    if (r.dataset.kind === 'subject') { expand('s:' + id, true); Cu.app.newPage({ subjectId: id }); }
    else { expand(id, true); Cu.app.newPage({ parentId: id }); }
  }
  function onKey(e) {
    const r = e.target.closest('.tr'); if (!r) return;
    const rows = [...treeEl.querySelectorAll('.tr')]; const i = rows.indexOf(r);
    const kind = r.dataset.kind, id = r.dataset.id, key = kind === 'subject' ? 's:' + id : id;
    if (e.key === 'ArrowDown') { e.preventDefault(); rows[i + 1]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); rows[i - 1]?.focus(); }
    else if (e.key === 'ArrowRight' && r.getAttribute('aria-expanded') === 'false') { e.preventDefault(); expand(key, true); render(); treeEl.querySelector(`.tr[data-id="${CSS.escape(id)}"]`)?.focus(); }
    else if (e.key === 'ArrowLeft' && r.getAttribute('aria-expanded') === 'true') { e.preventDefault(); expand(key, false); render(); treeEl.querySelector(`.tr[data-id="${CSS.escape(id)}"]`)?.focus(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.click(); }
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); rowMenu(r, r); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && kind !== 'subject') { e.preventDefault(); Cu.app.trashPage(id); }
  }

  /* ---------- Menús contextuales ---------- */
  function rowMenu(r, anchor) {
    const id = r.dataset.id;
    if (r.dataset.kind === 'subject') return subjectMenu(id, anchor);
    const p = st().page(id); if (!p) return;
    Cu.layers.menu([
      { header: p.title || 'Sin título' },
      { label: 'Abrir', icon: 'page', onClick: () => Cu.app.navigate('p-' + id) },
      { label: 'Añadir subpágina', icon: 'plus', onClick: () => { expand(id, true); Cu.app.newPage({ parentId: id }); } },
      { label: p.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos', icon: p.favorite ? 'starFill' : 'star', onClick: () => st().toggleFavorite(id) },
      'sep',
      { label: 'Renombrar', icon: 'edit', onClick: () => renamePage(id) },
      { label: 'Cambiar icono', icon: 'smile', onClick: () => Cu.emoji.pick(r, { current: p.icon, onPick: (e) => st().patchPage(id, { icon: e }) }) },
      { label: 'Mover a…', icon: 'folderMove', onClick: () => movePicker(id) },
      'sep',
      { label: 'Mover a la papelera', icon: 'trash', danger: true, onClick: () => Cu.app.trashPage(id) },
    ], anchor, { title: p.title || 'Página' });
  }
  function subjectMenu(id, anchor) {
    const s = st().subject(id); if (!s) return;
    const list = st().subjectsSorted(); const i = list.findIndex((x) => x.id === id);
    Cu.layers.menu([
      { header: s.name },
      { label: 'Nueva página', icon: 'plus', onClick: () => { expand('s:' + id, true); Cu.app.newPage({ subjectId: id }); } },
      { label: 'Ver proyecto', icon: 'book', onClick: () => Cu.app.navigate('s-' + id) },
      'sep',
      { label: 'Renombrar', icon: 'edit', onClick: () => renameSubject(id) },
      { label: 'Cambiar icono', icon: 'smile', onClick: () => Cu.emoji.pick(anchor && anchor.nodeType ? anchor : null, { current: s.icon, onPick: (e) => st().patchSubject(id, { icon: e || '📘' }) }) },
      { label: 'Subir', icon: 'up', disabled: i <= 0, onClick: () => st().moveSubject(id, i - 1) },
      { label: 'Bajar', icon: 'dn', disabled: i >= list.length - 1, onClick: () => st().moveSubject(id, i + 2) },
      'sep',
      { label: 'Eliminar proyecto', icon: 'trash', danger: true, onClick: () => Cu.app.trashSubject(id) },
    ], anchor, { title: s.name });
  }
  async function newSubject() {
    const name = await Cu.layers.prompt({ title: 'Nuevo proyecto', label: 'Nombre', placeholder: 'p. ej. Contabilidad de costes', ok: 'Crear' });
    if (!name || !name.trim()) return;
    const s = st().createSubject(name); expand('s:' + s.id, true); render();
    Cu.layers.toast(`Proyecto «${s.name}» creado`);
    return s;
  }
  async function renamePage(id) { const p = st().page(id); const v = await Cu.layers.prompt({ title: 'Renombrar página', label: 'Título', value: p.title }); if (v != null) { st().patchPage(id, { title: v.trim() }); bus.emit('title-changed', id); } }
  async function renameSubject(id) { const s = st().subject(id); const v = await Cu.layers.prompt({ title: 'Renombrar proyecto', label: 'Nombre', value: s.name }); if (v && v.trim()) st().patchSubject(id, { name: v.trim() }); }

  /* Selector de destino para «Mover a…» */
  function movePicker(id) {
    const p = st().page(id); const bad = new Set([id, ...st().descendants(id).map((d) => d.id)]);
    const q = h('input', { class: 'input', type: 'search', placeholder: 'Buscar destino…', 'aria-label': 'Buscar destino' });
    const list = h('div', { role: 'listbox' });
    let api;
    const opt = (label, emo, depth, fn, current) => { const b = h('button', { type: 'button', class: 'mi', style: { paddingLeft: 8 + depth * 18 + 'px' } }, h('span', { style: { width: '20px', textAlign: 'center' }, text: emo }), h('span', { class: 'lbl', text: label }), current ? h('span', { class: 'hint', text: 'actual' }) : null); b.addEventListener('click', () => { api.close(); fn(); }); return b; };
    const draw = () => {
      const n = Cu.util.norm(q.value); list.replaceChildren();
      const move = (subjectId, parentId) => { st().movePage(id, { subjectId, parentId, index: null }); if (parentId) expand(parentId, true); if (subjectId) expand('s:' + subjectId, true); Cu.layers.toast('Página movida'); };
      for (const s of st().subjectsSorted()) {
        const rows = [];
        const walk = (pid, d) => st().children(s.id, pid).forEach((x) => { if (bad.has(x.id)) return; if (!n || Cu.util.norm(x.title).includes(n)) rows.push(opt(x.title || 'Sin título', x.icon || '📄', d, () => move(s.id, x.id), p.parentId === x.id)); walk(x.id, d + 1); });
        walk(null, 1);
        if (!n || Cu.util.norm(s.name).includes(n) || rows.length) { list.append(opt(s.name, s.icon, 0, () => move(s.id, null), p.subjectId === s.id && !p.parentId)); rows.forEach((r) => list.append(r)); }
      }
      if (!n) list.append(opt('Sin proyecto', '📄', 0, () => move(null, null), !p.subjectId && !p.parentId));
    };
    q.addEventListener('input', draw); draw();
    api = Cu.layers.panel({ title: 'Mover «' + (p.title || 'Sin título') + '» a…', body: h('div', { style: { display: 'grid', gap: '8px', minWidth: '280px' } }, q, list), tall: true });
  }

  /* ---------- Arrastrar y soltar (ratón inmediato; táctil tras mantener pulsado) ---------- */
  let justDragged = false;
  function onPointerDown(e) {
    const r = e.target.closest('.tr'); if (!r || e.target.closest('.acts, .twisty') || e.button > 0) return;
    if (e.pointerType === 'mouse') { const x0 = e.clientX, y0 = e.clientY; const mv = (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5) { cleanup(); startDrag(r, ev); } }; const cleanup = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', cleanup); }; document.addEventListener('pointermove', mv); document.addEventListener('pointerup', cleanup); }
  }
  function attachLongPress() { longPress(treeEl, (e) => { const r = e.target.closest('.tr'); if (r && !e.target.closest('.acts')) startDrag(r, e, true); }); }

  function startDrag(row, e, touch = false) {
    const kind = row.dataset.kind === 'fav' ? 'page' : row.dataset.kind; const id = row.dataset.id;
    const label = row.querySelector('.lbl').textContent;
    const ghost = h('div', { class: 'drag-ghost', text: label }); document.body.append(ghost);
    row.classList.add('dragging'); document.body.classList.add('dragging-tree');
    let target = null, where = null; const scroller = $('#sb-scroll'); let auto = 0;
    const blockScroll = (ev) => ev.preventDefault();
    if (touch) document.addEventListener('touchmove', blockScroll, { passive: false });
    const clear = () => treeEl.querySelectorAll('.drop-before,.drop-after,.drop-inside').forEach((x) => x.classList.remove('drop-before', 'drop-after', 'drop-inside'));
    const move = (ev) => {
      ghost.style.left = ev.clientX + 14 + 'px'; ghost.style.top = ev.clientY + 6 + 'px';
      clear(); target = null;
      const t = document.elementFromPoint(ev.clientX, ev.clientY); const tr = t && t.closest('#sb-tree .tr');
      if (tr && tr !== row && tr.dataset.kind !== 'fav') {
        const rc = tr.getBoundingClientRect(); const y = (ev.clientY - rc.top) / rc.height;
        if (kind === 'subject') { if (tr.dataset.kind === 'subject') { where = y < 0.5 ? 'before' : 'after'; target = tr; } }
        else if (tr.dataset.kind === 'subject') { where = 'inside'; target = tr; }
        else if (!st().descendants(id).some((d) => d.id === tr.dataset.id)) { where = y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside'; target = tr; }
        if (target) target.classList.add('drop-' + where);
      }
      const sr = scroller.getBoundingClientRect(); clearInterval(auto);
      const d = ev.clientY < sr.top + 40 ? -10 : ev.clientY > sr.bottom - 40 ? 10 : 0; if (d) auto = setInterval(() => (scroller.scrollTop += d), 16);
    };
    const up = () => {
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
      if (touch) document.removeEventListener('touchmove', blockScroll);
      clearInterval(auto); ghost.remove(); row.classList.remove('dragging'); document.body.classList.remove('dragging-tree'); clear();
      justDragged = true; setTimeout(() => (justDragged = false), 60);
      if (target) drop(kind, id, target, where);
    };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
    move(e);
  }
  function drop(kind, id, tr, where) {
    const tid = tr.dataset.id;
    if (kind === 'subject') { const list = st().subjectsSorted().filter((s) => s.id !== id); const i = list.findIndex((s) => s.id === tid); st().moveSubject(id, where === 'before' ? i : i + 1); return; }
    if (tr.dataset.kind === 'subject') { expand('s:' + tid, true); st().movePage(id, { subjectId: tid, parentId: null, index: null }); return; }
    const t = st().page(tid); if (!t) return;
    if (where === 'inside') { expand(tid, true); st().movePage(id, { subjectId: t.subjectId, parentId: tid, index: null }); return; }
    const sibs = st().children(t.subjectId, t.parentId).filter((x) => x.id !== id);
    const i = sibs.findIndex((x) => x.id === tid);
    st().movePage(id, { subjectId: t.subjectId, parentId: t.parentId, index: where === 'before' ? i : i + 1 });
  }

  Cu.sidebar = { init, render, reveal, expand, newSubject, movePicker, renamePage, attachLongPress, rowMenu };
})();
