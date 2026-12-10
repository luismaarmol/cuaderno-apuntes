/* Menús del editor: menú «/», botón «+», opciones de bloque, formato (barra flotante con ratón
   y barra fija sobre el teclado en táctil), enlaces, avisos, tablas y reordenar en táctil. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, norm, isTouch, modName } = Cu.util;
  const L = () => Cu.layers;
  const R = () => Cu.rt;

  /* ---------- Lista de tipos filtrable ---------- */
  function matchTypes(q) {
    const n = norm(q).trim();
    let list = Cu.blocks.TYPES.map((t) => ({ ...t }));
    if (isTouch()) list.splice(list.findIndex((t) => t.type === 'image') + 1, 0, { type: 'image', camera: true, label: 'Foto con la cámara', icon: 'camera', desc: 'Haz una foto ahora', kw: 'camara foto pizarra' });
    list.splice(1, 0, { type: 'pagelink', label: 'Enlace a página', icon: 'page', desc: 'Busca otra página y enlázala ([[)', kw: 'enlace pagina link wiki conectar' });
    if (!(Cu.env && Cu.env.local)) list.push(
      { type: 'ai', tool: 'summary', label: 'Resumir con IA', icon: 'sparkles', desc: 'Resumen de la página o la sección', kw: 'ia resumir resumen claude' },
      { type: 'ai', tool: 'improve', label: 'Mejorar texto con IA', icon: 'sparkles', desc: 'Corregir, aclarar o estructurar', kw: 'ia mejorar corregir ortografia aclarar estructurar claude' },
      { type: 'ai', tool: 'diagram', label: 'Esquema con IA', icon: 'diagram', desc: 'Mapa conceptual, mental o de flujo', kw: 'ia esquema mapa conceptual mental diagrama flujo claude' },
      { type: 'ai-photo', label: 'Foto → apuntes (IA)', icon: 'camera', desc: 'Pizarra o apuntes a mano', kw: 'ia foto pizarra transcribir ocr camara claude' });
    if (Cu.ai && Cu.ai.dictOK) list.push({ type: 'dictate', label: 'Dictar', icon: 'mic', desc: 'Escribe hablando', kw: 'dictar voz hablar microfono' });
    if (!n) return list;
    return list.map((t) => { const hay = norm(t.label + ' ' + t.kw); const s = norm(t.label).startsWith(n) ? 0 : hay.split(' ').some((w) => w.startsWith(n)) ? 1 : hay.includes(n) ? 2 : -1; return [s, t]; })
      .filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0]).map(([, t]) => t);
  }
  function typeItem(t, onPick, active) {
    const b = h('button', { type: 'button', class: 'mi' + (active ? ' active' : ''), role: 'option', 'aria-selected': active ? 'true' : 'false' },
      h('span', { class: 'mi-ico', html: t.glyph ? Cu.util.esc(t.glyph) : Cu.icon(t.icon) }),
      h('span', { class: 'mi-txt' }, h('span', { text: t.label }), h('small', { text: t.desc })));
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => onPick(t));
    return b;
  }

  function aiPick(t) {
    if (t.type === 'ai') { Cu.aiPanel.open(t.tool); return true; }
    if (t.type === 'ai-photo') { Cu.aiPanel.pickPhoto(false); return true; }
    if (t.type === 'dictate') { Cu.aiPanel.dictate(); return true; }
    return false;
  }

  /* ---------- Menú «/» mientras escribes ---------- */
  function openSlash(ed, id, field) {
    const cr = R().getCaret(field); if (!cr) return;
    const start = cr.start - 1;
    const list = h('div', { role: 'listbox', 'aria-label': 'Insertar bloque' });
    let items = [], idx = 0, closed = false;
    const anchor = R().caretRect();
    const pop = L().popover(list, anchor ? { left: anchor.left, right: anchor.left, top: anchor.top, bottom: anchor.bottom, width: 0, height: 0 } : field, { restoreFocus: false, prefer: document.querySelector('.app.kb-open') ? 'above' : 'below', onClose: () => { closed = true; ed.slash = null; } });
    pop.el.style.width = '300px';
    const draw = () => {
      list.replaceChildren(...(items.length ? items.map((t, i) => typeItem(t, pick, i === idx)) : [h('div', { class: 'mh', text: 'Sin resultados' })]));
      pop.reposition();
      const a = list.children[idx]; if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' });
    };
    const api = {
      update() {
        if (closed) return;
        const c = R().getCaret(field); const txt = field.textContent;
        if (!c || c.start <= start || txt[start] !== '/') return api.close();
        const q = txt.slice(start + 1, c.start);
        if (q.length > 24 || /\s\s/.test(q)) return api.close();
        items = matchTypes(q); idx = 0;
        if (!items.length && /\s/.test(q)) return api.close();
        draw();
      },
      key(e) {
        if (closed) return false;
        if (e.key === 'ArrowDown') { e.preventDefault(); idx = (idx + 1) % Math.max(1, items.length); draw(); return true; }
        if (e.key === 'ArrowUp') { e.preventDefault(); idx = (idx - 1 + items.length) % Math.max(1, items.length); draw(); return true; }
        if ((e.key === 'Enter' || e.key === 'Tab') && items[idx]) { e.preventDefault(); pick(items[idx]); return true; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); api.close(); return true; }
        return false;
      },
      close() { if (!closed) pop.close(); },
    };
    function pick(t) {
      const c = R().getCaret(field); api.close();
      if (c) { R().setCaret(field, start, c.start); document.execCommand('delete'); }
      const b = ed.find(id); if (b) b.b.text = field.innerHTML;
      if (t.type === 'pagelink') { Cu.links.start(ed); return; }
      if (aiPick(t)) return;
      ed.insertType(t.type, { afterId: id, camera: !!t.camera });
    }
    ed.slash = api; api.update();
  }

  /* ---------- Botón «+» (asa del bloque, barra del teclado) ---------- */
  function openPicker(ed, id, anchor, { replaceEmpty = false } = {}) {
    const wrap = h('div', { role: 'listbox', 'aria-label': 'Insertar bloque' });
    let api;
    const pick = (t) => { api.close(); if (t.type === 'pagelink') { ed.last = { id }; Cu.links.start(ed); return; } if (aiPick(t)) return; ed.insertType(t.type, { afterId: id, replaceEmpty, camera: !!t.camera }); };
    matchTypes('').forEach((t) => wrap.append(typeItem(t, pick)));
    if (L().preferSheet() || !anchor) api = L().sheet({ title: 'Insertar bloque', body: wrap, tall: false, restoreFocus: false });
    else { api = L().popover(wrap, anchor, { label: 'Insertar bloque' }); api.el.style.width = '300px'; wrap.querySelector('button')?.focus(); }
    return api;
  }

  /* ---------- Opciones de un bloque ---------- */
  function blockMenu(ed, id, anchor) {
    const c = ed.find(id); if (!c) return;
    const b = c.b; const blk = ed.blkEl(id); blk && blk.classList.add('sel');
    const isText = Cu.schema.TEXT_TYPES.has(b.type);
    const items = [{ header: Cu.blocks.label(b.type) }];
    if (isText) items.push({ label: 'Convertir en…', icon: 'refresh', onClick: () => convertMenu(ed, id, anchor) });
    if (b.type === 'callout') items.push({ label: 'Icono y color', icon: 'smile', onClick: () => calloutMenu(ed, id, anchor) });
    if (b.type === 'image' && (b.props.assetId || b.props._local)) {
      items.push({ label: 'Tamaño pequeño', icon: 'width', check: b.props.width <= 45, onClick: () => ed.setImageWidth(id, 40) });
      items.push({ label: 'Tamaño mediano', icon: 'width', check: b.props.width > 45 && b.props.width < 95, onClick: () => ed.setImageWidth(id, 70) });
      items.push({ label: 'Ancho completo', icon: 'width', check: b.props.width >= 95, onClick: () => ed.setImageWidth(id, 100) });
      items.push({ label: 'Reemplazar imagen', icon: 'upload', onClick: () => ed.pickImage({ replace: id }) });
    }
    if (b.type === 'code') items.push({ label: 'Copiar código', icon: 'copy', onClick: () => navigator.clipboard?.writeText(b.props.code || '').then(() => L().toast('Código copiado', { ms: 1500 })) });
    if (b.type === 'table') items.push({ label: 'Opciones de tabla…', icon: 'table', onClick: () => tableMenu(ed, id, anchor) });
    items.push('sep');
    items.push({ label: 'Duplicar', icon: 'copy', hint: isTouch() ? '' : modName + '+D', onClick: () => ed.duplicate(id) });
    items.push({ label: 'Mover arriba', icon: 'up', hint: isTouch() ? '' : modName + '+⇧+↑', disabled: c.i === 0, onClick: () => ed.moveBy(id, -1) });
    items.push({ label: 'Mover abajo', icon: 'dn', hint: isTouch() ? '' : modName + '+⇧+↓', disabled: c.i === c.arr.length - 1, onClick: () => ed.moveBy(id, 1) });
    if (isTouch()) items.push({ label: 'Reordenar bloques…', icon: 'move', onClick: () => reorderSheet(ed, id) });
    if (c.i > 0 && Cu.schema.NESTABLE.has(c.arr[c.i - 1].type)) items.push({ label: 'Aumentar sangría', icon: 'indent', hint: isTouch() ? '' : 'Tab', onClick: () => ed.indent(id) });
    if (c.parent) items.push({ label: 'Reducir sangría', icon: 'outdent', hint: isTouch() ? '' : '⇧+Tab', onClick: () => ed.outdent(id) });
    items.push('sep');
    items.push({ label: 'Eliminar bloque', icon: 'trash', danger: true, hint: isTouch() ? '' : 'Supr', onClick: () => { ed.beforeOp(); ed.remove(id); } });
    L().menu(items, anchor, { title: 'Bloque', onClose: () => blk && blk.classList.remove('sel') });
  }
  function convertMenu(ed, id, anchor) {
    const cur = ed.find(id).b.type;
    const items = Cu.blocks.CONVERTIBLE.concat(['code', 'math']).map((t) => ({ label: Cu.blocks.byType[t].label, icon: Cu.blocks.byType[t].icon || 'text', check: t === cur,
      onClick: () => { const s = ed.selState(); ed.beforeOp(); ed.convert(id, t); if (Cu.schema.TEXT_TYPES.has(t)) ed.restoreSel(s); else ed.afterInsert(id, t); } }));
    L().menu(items, anchor, { title: 'Convertir en' });
  }

  /* ---------- Aviso (callout): icono y color ---------- */
  const CALLOUT_EMOJI = ['💡', '⚠️', '🎯', '📌', '❗', '❓', '✅', '❌', '📝', '📚', '🔑', '⭐', '🧠', '📊', '💰', '⚖️', '🔥', 'ℹ️'];
  function calloutMenu(ed, id, anchor) {
    const c = ed.find(id); if (!c) return;
    const grid = h('div', { class: 'emoji-grid', role: 'group', 'aria-label': 'Icono' });
    const set = (patch) => { ed.beforeOp(); Object.assign(c.b.props, patch); ed.replaceBlockEl(id); ed.changed('op'); };
    CALLOUT_EMOJI.forEach((e) => { const b = h('button', { type: 'button', text: e, 'aria-label': 'Icono ' + e }); b.addEventListener('click', () => { set({ icon: e }); api.close(); }); grid.append(b); });
    const sw = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Color' });
    const names = { gray: 'Gris', brown: 'Marrón', orange: 'Naranja', yellow: 'Amarillo', green: 'Verde', blue: 'Azul', purple: 'Morado', pink: 'Rosa', red: 'Rojo' };
    Cu.schema.COLORS.forEach((col) => { const b = h('button', { type: 'button', class: 'swatch', style: { background: `var(--c-${col}-bg)` }, 'aria-label': 'Color ' + names[col], 'aria-pressed': String(c.b.props.color === col) }); b.addEventListener('click', () => { set({ color: col }); sw.querySelectorAll('.swatch').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }); sw.append(b); });
    const body = h('div', { class: 'emoji-pick' }, h('div', { class: 'mh', text: 'Icono' }), grid, h('div', { class: 'mh', text: 'Color' }), sw);
    const api = L().panel({ title: 'Aviso destacado', body, anchor, cls: 'emoji-menu' });
  }

  /* ---------- Tabla ---------- */
  function tableMenu(ed, id, anchor) {
    const c = ed.find(id); if (!c) return;
    const cur = ed.curCell && ed.curCell.id === id ? ed.curCell : { r: c.b.props.rows.length - 1, c: c.b.props.rows[0].length - 1 };
    L().menu([
      { label: 'Primera fila como encabezado', icon: 'table', check: c.b.props.header, onClick: () => ed.tableOp(id, 'header') },
      'sep',
      { label: 'Insertar fila encima', icon: 'up', onClick: () => ed.tableOp(id, 'row-above', cur.r) },
      { label: 'Insertar fila debajo', icon: 'dn', onClick: () => ed.tableOp(id, 'row-below', cur.r) },
      { label: 'Insertar columna a la izquierda', icon: 'left', onClick: () => ed.tableOp(id, 'col-left', cur.c) },
      { label: 'Insertar columna a la derecha', icon: 'right', onClick: () => ed.tableOp(id, 'col-right', cur.c) },
      'sep',
      { label: `Eliminar fila ${cur.r + 1}`, icon: 'minus', danger: true, disabled: c.b.props.rows.length < 2, onClick: () => ed.tableOp(id, 'del-row', cur.r) },
      { label: `Eliminar columna ${cur.c + 1}`, icon: 'minus', danger: true, disabled: c.b.props.rows[0].length < 2, onClick: () => ed.tableOp(id, 'del-col', cur.c) },
      { label: 'Eliminar tabla', icon: 'trash', danger: true, onClick: () => { ed.beforeOp(); ed.remove(id); } },
    ], anchor, { title: 'Tabla' });
  }

  /* ---------- Enlaces ---------- */
  function linkMenu(ed, a) {
    const href = a.getAttribute('href') || '';
    const body = h('div', { style: { display: 'grid', gap: '8px', minWidth: '240px' } },
      h('div', { class: 'ellipsis muted', style: { fontSize: '13px' }, text: href }),
      h('div', { class: 'row', style: { flexWrap: 'wrap' } },
        h('a', { class: 'btn btn-primary', href, target: '_blank', rel: 'noopener noreferrer', html: Cu.icon('link', 'ic-sm') + 'Abrir' }),
        h('button', { type: 'button', class: 'btn btn-outline', 'data-x': 'edit', text: 'Editar' }),
        h('button', { type: 'button', class: 'btn btn-danger', 'data-x': 'rm', text: 'Quitar enlace' })));
    const api = L().panel({ title: 'Enlace', body, anchor: a });
    body.addEventListener('click', async (e) => {
      const x = e.target.closest('[data-x]'); if (!x) { if (e.target.closest('a')) api.close(); return; }
      api.close();
      const field = a.closest('[data-f]');
      if (x.dataset.x === 'rm') { a.replaceWith(...a.childNodes); }
      else { const v = await L().prompt({ title: 'Editar enlace', label: 'Dirección', value: href, type: 'url' }); const u = fixUrl(v); if (u) a.setAttribute('href', u); }
      field && field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'formatCreateLink' }));
    });
  }
  const fixUrl = (v) => { v = (v || '').trim(); if (!v) return ''; if (!/^[a-z]+:/i.test(v)) v = 'https://' + v; return R().safeHref(v); };

  /* ---------- Formato del texto seleccionado ---------- */
  try { document.execCommand('styleWithCSS', false, false); } catch (e) {}
  function activeField() { const s = window.getSelection(); const n = s.anchorNode; const el = n && (n.nodeType === 1 ? n : n.parentElement); return el && el.closest('.editor [data-f]:not([data-f="code"])'); }
  function toggleWrap(tag) {
    const s = window.getSelection(); if (!s.rangeCount || s.isCollapsed) { L().toast('Selecciona primero el texto', { ms: 1500 }); return; }
    const r = s.getRangeAt(0); const anc = r.commonAncestorContainer; const host = (anc.nodeType === 1 ? anc : anc.parentElement).closest(tag);
    if (host && host.closest('[data-f]')) { const parent = host.parentNode; while (host.firstChild) parent.insertBefore(host.firstChild, host); host.remove(); parent.normalize(); return; }
    const frag = r.extractContents(); frag.querySelectorAll(tag).forEach((x) => x.replaceWith(...x.childNodes));
    const el = document.createElement(tag); el.append(frag); r.insertNode(el);
    const nr = document.createRange(); nr.selectNodeContents(el); s.removeAllRanges(); s.addRange(nr);
  }
  async function format(cmd) {
    const field = activeField(); if (!field) return;
    if (cmd === 'link') {
      const s = window.getSelection(); if (s.isCollapsed) { L().toast('Selecciona el texto que quieres enlazar', { ms: 1800 }); return; }
      const range = s.getRangeAt(0).cloneRange();
      const v = await L().prompt({ title: 'Añadir enlace', label: 'Dirección (URL)', placeholder: 'https://…', type: 'url', ok: 'Enlazar' });
      const u = fixUrl(v); if (!u) return;
      field.focus({ preventScroll: true }); s.removeAllRanges(); s.addRange(range);
      document.execCommand('createLink', false, u);
    } else if (cmd === 'code' || cmd === 'mark') { toggleWrap(cmd); field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'format' })); }
    else document.execCommand({ bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough' }[cmd]);
    updateStates();
  }
  function states() {
    const q = (c) => { try { return document.queryCommandState(c); } catch (e) { return false; } };
    const s = window.getSelection(); const n = s.anchorNode; const el = n && (n.nodeType === 1 ? n : n.parentElement);
    return { bold: q('bold'), italic: q('italic'), underline: q('underline'), strike: q('strikeThrough'), code: !!(el && el.closest('.rt code')), mark: !!(el && el.closest('.rt mark')), link: !!(el && el.closest('.rt a')) };
  }
  const FMT = [['bold', 'bold', 'Negrita', 'B'], ['italic', 'italic', 'Cursiva', 'I'], ['underline', 'underline', 'Subrayado', 'U'], ['strike', 'strike', 'Tachado', '⇧S'], ['code', 'code', 'Código en línea', 'E'], ['mark', 'mark', 'Resaltar', '⇧H'], ['link', 'link', 'Enlace', 'K']];
  const keepSel = (b) => b.addEventListener('mousedown', (e) => e.preventDefault());

  /* Barra flotante (ratón): aparece al seleccionar texto */
  let ftb = null;
  function ensureFtb() {
    if (ftb) return ftb;
    ftb = h('div', { class: 'ftb', role: 'toolbar', 'aria-label': 'Formato de texto', hidden: true });
    const conv = h('button', { type: 'button', class: 'btn', 'data-fmt': 'convert', html: 'Texto ' + Cu.icon('down', 'ic-sm') });
    keepSel(conv); conv.addEventListener('click', () => { const ed = Cu.app.editor; const id = ed && ed.currentId(); if (id) convertMenu(ed, id, conv); });
    const aiB = h('button', { type: 'button', class: 'btn ftb-ai', html: Cu.icon('sparkles', 'ic-sm') + 'IA' }); keepSel(aiB); aiB.addEventListener('click', () => { ftb.hidden = true; Cu.aiPanel.open('improve', { scope: 'selection' }); });
    if (Cu.env && Cu.env.local) ftb.append(conv, h('span', { class: 'sep' }));
    else ftb.append(aiB, h('span', { class: 'sep' }), conv, h('span', { class: 'sep' }));
    for (const [cmd, ic, label, k] of FMT) { const b = Cu.ibtn(ic, `${label} (${modName}+${k})`, { 'data-fmt': cmd }); keepSel(b); b.addEventListener('click', () => format(cmd)); ftb.append(b); }
    document.body.append(ftb);
    return ftb;
  }
  function updateStates() {
    const st = states();
    document.querySelectorAll('[data-fmt]').forEach((b) => { if (b.dataset.fmt in st) b.setAttribute('aria-pressed', String(st[b.dataset.fmt])); });
    if (ftb && !ftb.hidden) { const ed = Cu.app.editor; const c = ed && ed.currentId() && ed.find(ed.currentId()); const lab = ftb.querySelector('[data-fmt="convert"]'); if (c) lab.innerHTML = Cu.util.esc(Cu.blocks.byType[c.b.type].label) + Cu.icon('down', 'ic-sm'); }
  }
  let raf = 0;
  document.addEventListener('selectionchange', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const kb = document.getElementById('kbbar'); if (kb && !kb.hidden) updateStates();
      if (isTouch()) { if (ftb) ftb.hidden = true; return; }
      const s = window.getSelection(); const field = activeField();
      if (!field || s.isCollapsed || !s.rangeCount || !field.closest('.editor')) { if (ftb) ftb.hidden = true; return; }
      const bar = ensureFtb(); bar.hidden = false;
      const rect = s.getRangeAt(0).getBoundingClientRect();
      L().place(bar, rect, { align: 'center', prefer: 'above', gap: 8 });
      updateStates();
    });
  });

  /* Barra sobre el teclado (táctil) */
  function initKbbar(bar) {
    const ed = () => Cu.app.editor;
    const cur = () => { const e = ed(); return e && e.currentId(); };
    const btn = (ic, label, fn, fmt) => { const b = Cu.ibtn(ic, label, fmt ? { 'data-fmt': fmt } : {}); keepSel(b); b.addEventListener('click', fn); return b; };
    bar.append(
      btn('plus', 'Insertar bloque', () => { const e = ed(), id = cur(); if (e && id) openPicker(e, id, null, { replaceEmpty: true }); }),
      ...(Cu.env && Cu.env.local ? [] : [btn('sparkles', 'IA: resumir, mejorar, esquemas…', () => { Cu.aiPanel.open(); })]),
      (() => { const b = btn('mic', 'Dictar', () => Cu.aiPanel.dictate()); b.setAttribute('data-dictate', ''); b.setAttribute('aria-pressed', 'false'); b.hidden = true; Cu.ai.dictationAvailable().then((ok) => { b.hidden = !ok; }); return b; })(),
      btn('text', 'Convertir bloque en…', () => { const e = ed(), id = cur(); if (e && id && Cu.schema.TEXT_TYPES.has(e.find(id)?.b.type)) convertMenu(e, id, null); else if (e && id) blockMenu(e, id, null); }),
      h('span', { class: 'sep' }),
      ...FMT.map(([cmd, ic, label]) => btn(ic, label, () => format(cmd), cmd)),
      btn('page', 'Enlazar a una página', () => { const e = ed(); if (e) Cu.links.start(e); }),
      h('span', { class: 'sep' }),
      btn('outdent', 'Reducir sangría', () => { const e = ed(), id = cur(); if (e && id) e.outdent(id); }),
      btn('indent', 'Aumentar sangría', () => { const e = ed(), id = cur(); if (e && id) e.indent(id); }),
      btn('undo', 'Deshacer', () => ed() && ed().undo()),
      btn('redo', 'Rehacer', () => ed() && ed().redo()),
      btn('more', 'Opciones del bloque', () => { const e = ed(), id = cur(); if (e && id) blockMenu(e, id, null); }),
      btn('kbHide', 'Ocultar teclado', () => { document.activeElement && document.activeElement.blur(); }),
    );
    bar.lastChild.classList.add('done');
  }

  /* ---------- Reordenar en táctil: mantener y arrastrar ---------- */
  function reorderSheet(ed, id) {
    const c = ed.find(id); if (!c) return;
    const arr = c.arr; const order = arr.slice();
    const ul = h('ul', { class: 'reorder', 'aria-label': 'Bloques' });
    const label = (b) => { const t = Cu.blocks.label(b.type); const txt = b.text != null ? R().plain(b.text) : b.type === 'code' ? b.props.code : b.type === 'math' ? b.props.latex : b.type === 'image' ? R().plain(b.props.caption) : ''; return [t, (txt || '').slice(0, 80)]; };
    const draw = () => ul.replaceChildren(...order.map((b) => { const [t, txt] = label(b); return h('li', { 'data-id': b.id, class: b.id === id ? 'cur' : '' }, h('span', { class: 't' }, h('small', { text: t }), txt || ''), h('span', { class: 'grip', 'aria-label': 'Mantén y arrastra para mover', role: 'button', html: Cu.icon('grip') })); }));
    draw();
    let api;
    const doneBtn = h('button', { type: 'button', class: 'btn btn-primary', text: 'Hecho' });
    doneBtn.addEventListener('click', () => api.close());
    api = L().sheet({ title: 'Reordenar', body: h('div', null, h('p', { class: 'muted', style: { fontSize: '14px', margin: '0 4px 12px' }, text: 'Mantén pulsado el asa y arrastra.' }), ul), actions: doneBtn, tall: order.length > 6,
      onClose: () => { if (order.some((b, i) => b !== arr[i])) { ed.beforeOp(); arr.splice(0, arr.length, ...order); ed.render(); ed.changed('op'); ed.flash(id); } } });
    ul.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('.grip'); if (!g) return;
      e.preventDefault(); const li = g.closest('li'); const from = order.findIndex((b) => b.id === li.dataset.id);
      li.classList.add('lift'); g.setPointerCapture(e.pointerId); if (navigator.vibrate) navigator.vibrate(8);
      const y0 = e.clientY; const hgt = li.offsetHeight + 4; let to = from;
      const mv = (ev) => {
        const dy = ev.clientY - y0; li.style.transform = `translateY(${dy}px) scale(1.02)`;
        to = Math.max(0, Math.min(order.length - 1, from + Math.round(dy / hgt)));
        [...ul.children].forEach((x, i) => { if (x === li) return; let s = 0; if (from < to && i > from && i <= to) s = -hgt; if (from > to && i < from && i >= to) s = hgt; x.style.transform = s ? `translateY(${s}px)` : ''; x.style.transition = 'transform .15s'; });
      };
      const upFn = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', upFn); g.removeEventListener('pointercancel', upFn); const [m] = order.splice(from, 1); order.splice(to, 0, m); draw(); };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', upFn); g.addEventListener('pointercancel', upFn);
    });
  }

  Cu.menus = { openSlash, openPicker, blockMenu, convertMenu, calloutMenu, tableMenu, linkMenu, format, initKbbar, reorderSheet, updateStates };
})();
