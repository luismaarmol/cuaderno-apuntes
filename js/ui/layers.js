/* Capas: menús emergentes (ratón), hojas inferiores (táctil), diálogos y avisos.
   Los menús se convierten solos en hoja inferior en el móvil y en tablet táctil. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, isTouch, layout } = Cu.util;
  const root = () => document.getElementById('layers');
  const stack = [];

  const preferSheet = () => layout() === 'phone' || (isTouch() && layout() === 'tablet');
  function push(layer) { layer.prevFocus = document.activeElement; stack.push(layer); return layer; }
  function pop(layer) {
    const i = stack.indexOf(layer); if (i >= 0) stack.splice(i, 1);
    if (layer.restoreFocus !== false && layer.prevFocus && document.contains(layer.prevFocus) && !isTouch()) try { layer.prevFocus.focus({ preventScroll: true }); } catch (e) {}
  }
  function closeTop() { const l = stack[stack.length - 1]; if (l) { l.close(); return true; } return false; }
  function closeAll() { while (stack.length) stack[stack.length - 1].close(); }
  const isOpen = () => stack.length > 0;

  function trapFocus(container, e) {
    if (e.key !== 'Tab') return;
    const f = [...container.querySelectorAll('button:not([disabled]),[href],input,select,textarea,[tabindex]:not([tabindex="-1"]),[contenteditable="true"]')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------- Posicionar junto a un ancla ---------- */
  function anchorRect(a) {
    if (!a) return { left: innerWidth / 2, top: innerHeight / 3, right: innerWidth / 2, bottom: innerHeight / 3, width: 0, height: 0 };
    if (a.getBoundingClientRect) return a.getBoundingClientRect();
    if ('x' in a && !('left' in a)) return { left: a.x, right: a.x, top: a.y, bottom: a.y, width: 0, height: 0 };
    return a;
  }
  function place(el, a, { align = 'start', gap = 6, prefer = 'below' } = {}) {
    const r = anchorRect(a); const m = 8;
    el.style.left = '0px'; el.style.top = '0px';
    const w = el.offsetWidth, hh = el.offsetHeight;
    let x = align === 'end' ? r.right - w : align === 'center' ? r.left + r.width / 2 - w / 2 : r.left;
    x = Math.max(m, Math.min(x, innerWidth - w - m));
    let y = prefer === 'above' ? r.top - hh - gap : r.bottom + gap;
    if (prefer !== 'above' && y + hh > innerHeight - m && r.top - hh - gap > m) y = r.top - hh - gap;
    if (prefer === 'above' && y < m) y = r.bottom + gap;
    y = Math.max(m, Math.min(y, innerHeight - hh - m));
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }

  /* ---------- Popover genérico ---------- */
  function popover(content, anchor, opts = {}) {
    const el = h('div', { class: 'menu ' + (opts.cls || ''), role: opts.role || 'dialog', 'aria-label': opts.label || null });
    el.append(content); root().append(el); place(el, anchor, opts);
    const layer = push({ el, close, restoreFocus: opts.restoreFocus });
    let closed = false;
    function close() { if (closed) return; closed = true; el.remove(); document.removeEventListener('pointerdown', outside, true); pop(layer); opts.onClose && opts.onClose(); }
    function outside(e) { if (!el.contains(e.target) && !(opts.keepOn && opts.keepOn.contains && opts.keepOn.contains(e.target))) close(); }
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    el.addEventListener('keydown', (e) => trapFocus(el, e));
    return { el, close, reposition: () => place(el, anchor, opts) };
  }

  /* ---------- Menú de opciones (popover o hoja) ---------- */
  function buildItems(items, close) {
    const frag = document.createDocumentFragment(); const btns = [];
    for (const it of items) {
      if (!it) continue;
      if (it === 'sep') { frag.append(h('div', { class: 'msep', role: 'separator' })); continue; }
      if (it.header) { frag.append(h('div', { class: 'mh', text: it.header })); continue; }
      const b = h('button', { type: 'button', class: 'mi' + (it.danger ? ' danger' : '') + (it.active ? ' active' : ''), role: 'menuitem', disabled: it.disabled },
        it.emoji ? h('span', { style: { width: '18px', textAlign: 'center' }, text: it.emoji }) : it.icon ? h('span', { html: Cu.icon(it.icon) }) : null,
        h('span', { class: 'lbl', text: it.label }), it.hint ? h('span', { class: 'hint', text: it.hint }) : null, it.check ? h('span', { html: Cu.icon('check', 'ic-sm') }) : null);
      b.addEventListener('mousedown', (e) => { if (it.keepFocus) e.preventDefault(); });
      b.addEventListener('click', () => { if (!it.stay) close(); it.onClick && it.onClick(); });
      btns.push(b); frag.append(b);
    }
    return { frag, btns };
  }
  function menuKeys(container, btns) {
    container.addEventListener('keydown', (e) => {
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
    });
  }
  function menu(items, anchor, opts = {}) {
    if (opts.sheet ?? preferSheet()) {
      let api;
      const { frag } = buildItems(items, () => api.close());
      api = sheet({ title: opts.title || '', body: h('div', { role: 'menu' }, frag), onClose: opts.onClose, restoreFocus: opts.restoreFocus });
      return api;
    }
    let api;
    const { frag, btns } = buildItems(items, () => api.close());
    const wrap = h('div', { role: 'menu' }, frag);
    api = popover(wrap, anchor, { ...opts, role: 'menu' });
    menuKeys(api.el, btns);
    if (!opts.noFocus && btns[0]) btns[0].focus({ preventScroll: true });
    return api;
  }

  /* ---------- Hoja inferior deslizable ---------- */
  function sheet({ title = '', body, tall = false, onClose, actions, restoreFocus } = {}) {
    const closeBtn = Cu.ibtn('x', 'Cerrar');
    const s = h('div', { class: 'sheet' + (tall ? ' tall' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Panel' },
      h('div', { class: 'sheet-grab', 'aria-hidden': 'true' }),
      h('div', { class: 'sheet-head' }, h('h2', { text: title }), actions || null, closeBtn),
      h('div', { class: 'sheet-body' }, body));
    const scrim = h('div', { class: 'sheet-scrim' });
    const wrap = h('div', { class: 'sheet-wrap' }, scrim, s);
    root().append(wrap);
    requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
    let closed = false;
    const layer = push({ el: wrap, close, restoreFocus });
    function close() {
      if (closed) return; closed = true; wrap.classList.remove('open'); s.style.setProperty('--drag-y', '0px');
      const done = () => { wrap.remove(); }; s.addEventListener('transitionend', done, { once: true }); setTimeout(done, 400);
      pop(layer); onClose && onClose();
    }
    closeBtn.addEventListener('click', close); scrim.addEventListener('click', close);
    s.addEventListener('keydown', (e) => trapFocus(s, e));
    // Arrastrar hacia abajo para cerrar (desde el asa o la cabecera)
    let y0 = null, dy = 0;
    const startDrag = (e) => { if (e.target.closest('button')) return; y0 = e.clientY; dy = 0; s.classList.add('dragging'); e.currentTarget.setPointerCapture(e.pointerId); };
    const moveDrag = (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); s.style.setProperty('--drag-y', dy + 'px'); };
    const endDrag = () => { if (y0 == null) return; y0 = null; s.classList.remove('dragging'); if (dy > 90) close(); else s.style.setProperty('--drag-y', '0px'); };
    for (const z of [s.querySelector('.sheet-grab'), s.querySelector('.sheet-head')]) { z.addEventListener('pointerdown', startDrag); z.addEventListener('pointermove', moveDrag); z.addEventListener('pointerup', endDrag); z.addEventListener('pointercancel', endDrag); }
    if (!isTouch()) setTimeout(() => { const f = s.querySelector('.sheet-body input, .sheet-body button'); if (f) f.focus({ preventScroll: true }); }, 60);
    return { el: s, body: s.querySelector('.sheet-body'), close };
  }

  /* ---------- Panel: hoja en móvil/tablet, popover con ratón ---------- */
  function panel({ title, body, anchor, tall, cls }) {
    if (preferSheet() || !anchor) return sheet({ title, body, tall });
    const wrap = h('div', { style: { padding: '8px' } }, title ? h('div', { class: 'mh', style: { padding: '0 0 8px' }, text: title }) : null, body);
    return popover(wrap, anchor, { cls: cls || '', label: title });
  }

  /* ---------- Diálogos ---------- */
  function dialog({ title, body, actions = [], wide = false, onClose, label }) {
    const box = h('div', { class: 'dialog' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': label || title });
    if (title) box.append(h('h2', { text: title }));
    if (body) box.append(typeof body === 'string' ? h('p', { text: body }) : body);
    const wrap = h('div', { class: 'dialog-wrap' }, box);
    let closed = false;
    const layer = push({ el: wrap, close });
    function close() { if (closed) return; closed = true; wrap.remove(); pop(layer); onClose && onClose(); }
    if (actions.length) {
      const acts = h('div', { class: 'acts' });
      for (const a of actions) {
        const b = h('button', { type: 'button', class: 'btn ' + (a.primary ? 'btn-primary' : a.danger ? 'btn-danger' : 'btn-outline'), text: a.label });
        b.addEventListener('click', async () => { const r = a.onClick ? await a.onClick() : undefined; if (r !== false) close(); });
        acts.append(b);
      }
      box.append(acts);
    }
    wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) close(); });
    box.addEventListener('keydown', (e) => trapFocus(box, e));
    root().append(wrap);
    setTimeout(() => { const f = box.querySelector('input, textarea') || box.querySelector('.btn-primary') || box.querySelector('button'); if (f) f.focus(); }, 30);
    return { el: box, close };
  }
  function confirm({ title, msg, ok = 'Aceptar', danger = false, cancel = 'Cancelar' }) {
    return new Promise((res) => { let v = false; dialog({ title, body: msg, actions: [{ label: cancel }, { label: ok, primary: !danger, danger, onClick: () => { v = true; } }], onClose: () => res(v) }); });
  }
  function prompt({ title, label, value = '', placeholder = '', ok = 'Guardar', type = 'text' }) {
    return new Promise((res) => {
      let v = null;
      const id = 'pr-' + Cu.util.uid(5);
      const input = h('input', { class: 'input', id, type, value, placeholder, autocomplete: 'off', enterkeyhint: 'done' });
      const body = h('div', { class: 'field' }, label ? h('label', { class: 'label', for: id, text: label }) : null, input);
      const d = dialog({ title, body, actions: [{ label: 'Cancelar' }, { label: ok, primary: true, onClick: () => { v = input.value; } }], onClose: () => res(v) });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); v = input.value; d.close(); } });
      setTimeout(() => { input.focus(); input.select(); }, 40);
    });
  }

  /* ---------- Avisos ---------- */
  let toastBox;
  function toast(msg, { action, err = false, ms = 4500 } = {}) {
    if (!toastBox) { toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(toastBox); }
    const t = h('div', { class: 'toast' + (err ? ' err' : '') }, h('span', { class: 'msg', text: msg }));
    if (action) { const b = h('button', { type: 'button', class: 'btn', text: action.label }); b.addEventListener('click', () => { action.fn(); t.remove(); }); t.append(b); }
    toastBox.append(t);
    while (toastBox.children.length > 3) toastBox.firstChild.remove();
    setTimeout(() => t.remove(), action ? Math.max(ms, 6500) : ms);
    return t;
  }

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stack.length) { e.preventDefault(); e.stopPropagation(); closeTop(); } }, true);

  Cu.layers = { menu, popover, sheet, panel, dialog, confirm, prompt, toast, place, closeAll, closeTop, isOpen, preferSheet };
})();
