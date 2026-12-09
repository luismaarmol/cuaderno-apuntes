/* Editor por bloques: teclado, operaciones (dividir, unir, sangría, mover, convertir),
   deshacer/rehacer, pegar, imágenes, arrastrar y guardado automático. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, debounce, mod, clamp, isTouch } = Cu.util;
  const R = () => Cu.rt;
  const S = () => Cu.schema;

  const LISTY = new Set(['ul', 'ol', 'todo']);
  const EXIT_ON_EMPTY = new Set(['ul', 'ol', 'todo', 'quote', 'callout', 'toggle']);

  class Editor {
    constructor(el, pageId, content, opts = {}) {
      this.el = el; this.pageId = pageId; this.opts = opts;
      this.blocks = content.blocks; this.hist = new Cu.History();
      this.saveSoon = debounce(() => this.save(), 700);
      this.commitSoon = debounce(() => this.commit(), 650);
      this.files = new Map(); // archivos de imágenes pendientes (para reintentar)
      this.last = null; this.curCell = null; this.slash = null;
      this.render(); this.hist.reset({ blocks: this.blocks, sel: null });
      this.bind();
    }

    /* ================= Árbol ================= */
    find(id, arr = this.blocks, parent = null) {
      for (let i = 0; i < arr.length; i++) {
        const b = arr[i];
        if (b.id === id) return { b, arr, i, parent };
        if (b.children && b.children.length) { const r = this.find(id, b.children, b); if (r) return r; }
      }
      return null;
    }
    blkEl(id) { return this.el.querySelector(`.blk[data-id="${CSS.escape(id)}"]`); }
    navOf(id) { const e = this.blkEl(id); return e && e.querySelector(':scope > .blk-row [data-nav]'); }
    navs() { return [...this.el.querySelectorAll('[data-nav]')].filter((n) => n.offsetParent !== null || n.getClientRects().length); }
    blockIdOf(node) { const b = node && node.closest && node.closest('.blk'); return b ? b.dataset.id : null; }

    /* ================= Pintado ================= */
    render() {
      this.el.replaceChildren(this.renderList(this.blocks, 0));
      Cu.links.refresh(this.el);
      this.centerDiagrams(this.el);
      this.refreshSingle();
    }
    renderList(arr, depth) {
      const frag = document.createDocumentFragment(); let n = 0;
      for (const b of arr) {
        n = b.type === 'ol' ? n + 1 : 0;
        frag.append(this.renderBlock(b, depth, n));
      }
      return frag;
    }
    renderBlock(b, depth, number) {
      const el = Cu.blocks.build(b, { depth, number });
      const kids = el.querySelector(':scope > .blk-children');
      if (kids) {
        if (b.children.length) kids.append(this.renderList(b.children, depth + 1));
        else if (b.type === 'toggle') kids.append(h('div', { class: 'tgl-empty', 'data-act': 'tgl-add', text: isTouch() ? 'Desplegable vacío. Toca para añadir contenido.' : 'Desplegable vacío. Haz clic para añadir contenido.' }));
      }
      return el;
    }
    replaceBlockEl(id) {
      const old = this.blkEl(id); const c = this.find(id); if (!old || !c) return;
      const nb = this.renderBlock(c.b, +old.dataset.depth || 0, 1); old.replaceWith(nb); Cu.links.refresh(nb); this.centerDiagrams(nb);
      if (c.b.type === 'ol' || c.arr.some((x) => x.type === 'ol')) this.renumber();
    }
    renumber() { const walk = (arr) => { let n = 0; for (const b of arr) { n = b.type === 'ol' ? n + 1 : 0; if (b.type === 'ol') { const m = this.blkEl(b.id)?.querySelector(':scope > .blk-row .mk.num'); if (m) m.textContent = n + '.'; } if (b.children) walk(b.children); } }; walk(this.blocks); }
    centerDiagrams(root) { root.querySelectorAll('.dg-frame').forEach((f) => { if (f.scrollWidth > f.clientWidth) f.scrollLeft = (f.scrollWidth - f.clientWidth) / 2; }); }
    refreshSingle() { const one = this.blocks.length === 1 && this.blocks[0].type === 'p' && !R().plain(this.blocks[0].text).trim(); this.el.classList.toggle('single', one); }

    /* ================= Foco y cursor ================= */
    focus(id, offset = 0) {
      const n = this.navOf(id); if (!n) return;
      n.focus({ preventScroll: true });
      if (n.isContentEditable) R().setCaret(n, offset === 'end' ? Infinity : offset);
      this.reveal(n);
    }
    focusNav(n, atEnd) { if (!n) return; n.focus({ preventScroll: true }); if (n.isContentEditable) R().setCaret(n, atEnd ? Infinity : 0); this.reveal(n); }
    reveal(n) { if (this.opts.reveal) this.opts.reveal(n); else n.scrollIntoView({ block: 'nearest' }); }
    selState() {
      const a = document.activeElement; if (!a || !this.el.contains(a)) return this.last;
      const f = a.closest('[data-f]'); const id = this.blockIdOf(a); if (!id) return null;
      const s = { id, f: f ? f.dataset.f : null };
      if (f && f.isContentEditable) { const c = R().getCaret(f); s.offset = c ? c.start : 0; }
      if (f && f.dataset.f === 'cell') { s.r = +f.dataset.r; s.c = +f.dataset.c; }
      return s;
    }
    restoreSel(s) {
      if (!s || !this.find(s.id)) { const first = this.navs()[0]; if (first) this.focusNav(first); return; }
      let n;
      if (s.f === 'cell') n = this.el.querySelector(`[data-bid="${CSS.escape(s.id)}"][data-r="${s.r}"][data-c="${s.c}"]`);
      else if (s.f) n = this.el.querySelector(`[data-bid="${CSS.escape(s.id)}"][data-f="${s.f}"]`);
      n = n || this.navOf(s.id); if (!n) return;
      n.focus({ preventScroll: true }); if (n.isContentEditable) R().setCaret(n, s.offset || 0); this.reveal(n);
    }
    currentId() { const s = this.selState(); return (s && s.id) || (this.last && this.last.id) || null; }

    /* ================= Cambios, historial y guardado ================= */
    changed(kind = 'op') {
      this.dirty = true; this.saveSoon(); this.refreshSingle();
      if (kind === 'typing') this.commitSoon(); else this.commit();
      this.opts.onChange && this.opts.onChange(kind);
    }
    commit() { this.commitSoon.cancel(); this.hist.push({ blocks: this.blocks, sel: this.selState() }); Cu.util.bus.emit('history', this); }
    beforeOp() { if (this.commitSoon) { this.commitSoon.cancel(); this.hist.push({ blocks: this.blocks, sel: this.selState() }); } }
    apply(state) { this.blocks = state.blocks; this.render(); this.restoreSel(state.sel); this.dirty = true; this.saveSoon(); Cu.util.bus.emit('history', this); this.opts.onChange && this.opts.onChange('history'); }
    undo() { this.beforeOp(); const s = this.hist.undo(); if (s) this.apply(s); else Cu.layers.toast('No hay nada que deshacer', { ms: 1500 }); }
    redo() { const s = this.hist.redo(); if (s) this.apply(s); }
    cleanBlocks() {
      const clean = (arr) => arr.map((b) => {
        if (b.unknown) { const o = { ...b }; delete o.unknown; return o; }
        const o = { id: b.id, type: b.type };
        if (b.text != null) o.text = R().sanitize(b.text);
        if (b.props) { o.props = {}; for (const k in b.props) if (k[0] !== '_') o.props[k] = b.props[k]; }
        if (b.type === 'image' && o.props) o.props.caption = R().sanitize(o.props.caption);
        if (b.type === 'table') o.props.rows = b.props.rows.map((r) => r.map((c) => R().sanitize(c)));
        if (b.children) o.children = clean(b.children);
        return o;
      });
      return clean(this.blocks);
    }
    save() { this.saveSoon.cancel(); if (!this.dirty) return; this.dirty = false; Cu.store.saveContent(this.pageId, this.cleanBlocks()); }
    flush() { this.commitSoon.flush && this.commitSoon.cancel(); this.save(); }

    /* ================= Operaciones ================= */
    insert(blocks, { afterId = null, beforeId = null, focus = true, offset = 0, parentId } = {}) {
      blocks = [].concat(blocks);
      if (parentId) { const p = this.find(parentId); p.b.children.unshift(...blocks); if (p.b.type === 'toggle') p.b.props.open = true; }
      else if (afterId) { const c = this.find(afterId); c.arr.splice(c.i + 1, 0, ...blocks); }
      else if (beforeId) { const c = this.find(beforeId); c.arr.splice(c.i, 0, ...blocks); }
      else this.blocks.push(...blocks);
      this.render();
      if (focus) this.focus(blocks[focus === 'last' ? blocks.length - 1 : 0].id, offset);
      this.changed('op');
      return blocks;
    }
    remove(id, { focus = 'prev' } = {}) {
      const c = this.find(id); if (!c) return;
      const navs = this.navs(); const me = this.navOf(id); const k = navs.indexOf(me);
      const prev = navs[k - 1], next = navs.slice(k + 1).find((n) => !this.blkEl(id).contains(n));
      const prevId = prev && this.blockIdOf(prev), nextId = next && this.blockIdOf(next);
      c.arr.splice(c.i, 1);
      if (!this.blocks.length) this.blocks.push(S().newBlock('p'));
      this.render();
      const target = focus === 'next' ? nextId || prevId : prevId || nextId;
      if (target && this.find(target)) this.focus(target, focus === 'next' ? 0 : 'end'); else this.focus(this.blocks[0].id);
      this.changed('op');
    }
    convert(id, type, extra = {}) {
      const c = this.find(id); if (!c) return; const b = c.b; const old = b.type;
      const TT = S().TEXT_TYPES, NE = S().NESTABLE;
      if (TT.has(type) && TT.has(old)) {
        b.type = type; const dp = S().defaultProps(type);
        if (dp) b.props = { ...dp, ...(extra.props || {}) }; else delete b.props;
        if (NE.has(type)) b.children = b.children || [];
        else if (b.children) { const kids = b.children; delete b.children; c.arr.splice(c.i + 1, 0, ...kids); }
      } else {
        const plain = TT.has(old) ? R().plain(b.text).trim() : '';
        const nb = S().newBlock(type, extra);
        if (type === 'code' && plain) nb.props.code = plain;
        if (type === 'math' && plain) nb.props.latex = plain;
        nb.id = b.id;
        const kids = b.children || [];
        c.arr.splice(c.i, 1, nb, ...(NE.has(type) ? [] : kids));
        if (NE.has(type)) nb.children = kids;
      }
      this.render(); this.changed('op');
    }
    indent(id) {
      const c = this.find(id); if (!c || c.i === 0) return false;
      const prev = c.arr[c.i - 1]; if (!S().NESTABLE.has(prev.type)) return false;
      const s = this.selState(); this.beforeOp();
      c.arr.splice(c.i, 1); prev.children.push(c.b); if (prev.type === 'toggle') prev.props.open = true;
      this.render(); this.restoreSel(s); this.changed('op'); return true;
    }
    outdent(id) {
      const c = this.find(id); if (!c || !c.parent) return false;
      const p = this.find(c.parent.id); const s = this.selState(); this.beforeOp();
      c.arr.splice(c.i, 1);
      const following = c.arr.splice(c.i);
      if (following.length && S().NESTABLE.has(c.b.type)) c.b.children.push(...following); else c.arr.push(...following);
      p.arr.splice(p.i + 1, 0, c.b);
      this.render(); this.restoreSel(s); this.changed('op'); return true;
    }
    moveBy(id, dir) {
      const c = this.find(id); if (!c) return;
      const j = c.i + dir; if (j < 0 || j >= c.arr.length) return;
      const s = this.selState(); this.beforeOp();
      c.arr.splice(c.i, 1); c.arr.splice(j, 0, c.b);
      this.render(); if (s && s.id === id) this.restoreSel(s); this.flash(id); this.changed('op');
    }
    moveTo(id, targetId, where) {
      if (id === targetId) return;
      const c = this.find(id); if (!c) return;
      if (this.find(targetId, c.b.children || [])) return; // no dentro de sí mismo
      this.beforeOp();
      c.arr.splice(c.i, 1);
      const t = this.find(targetId);
      if (where === 'inside' && S().NESTABLE.has(t.b.type)) { t.b.children.push(c.b); if (t.b.type === 'toggle') t.b.props.open = true; }
      else t.arr.splice(t.i + (where === 'after' ? 1 : 0), 0, c.b);
      this.render(); this.flash(id); this.changed('op');
    }
    duplicate(id) {
      const c = this.find(id); if (!c) return;
      const copy = Cu.util.clone(c.b);
      const reid = (b) => { b.id = Cu.util.uid(8); (b.children || []).forEach(reid); };
      reid(copy); delete copy.props?._local;
      this.beforeOp(); this.insert(copy, { afterId: id });
    }
    flash(id) { const e = this.blkEl(id); if (e) { e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); } }

    /** Inserta bloques nuevos de un tipo (desde el menú / o el botón +) */
    insertType(type, { afterId, replaceEmpty = true, camera = false } = {}) {
      const c = afterId && this.find(afterId);
      if (type === 'image') return this.pickImage({ afterId, camera, replace: c && replaceEmpty && this.isEmptyText(c.b) ? afterId : null });
      if (type === 'diagram') { const nb = S().newBlock('diagram', { props: Cu.diagram.layout(Cu.diagram.blank()) }); this.beforeOp(); if (c && replaceEmpty && this.isEmptyText(c.b)) { nb.id = afterId; c.arr.splice(c.i, 1, nb); this.render(); this.changed('op'); } else this.insert(nb, { afterId: afterId || null, focus: false }); this.openDiagram(nb.id); return nb.id; }
      this.beforeOp();
      if (c && replaceEmpty && this.isEmptyText(c.b)) {
        if (S().TEXT_TYPES.has(type)) { this.convert(afterId, type); this.focus(afterId, 0); }
        else { this.convert(afterId, type); this.afterInsert(afterId, type); }
        return afterId;
      }
      const nb = S().newBlock(type);
      this.insert(nb, { afterId: afterId || null, focus: S().TEXT_TYPES.has(type) || type === 'code' });
      this.afterInsert(nb.id, type);
      return nb.id;
    }
    afterInsert(id, type) {
      if (type === 'divider') { const c = this.find(id); const after = c.arr[c.i + 1]; if (!after) { const p = S().newBlock('p'); c.arr.splice(c.i + 1, 0, p); this.render(); this.focus(p.id); this.changed('op'); } else this.focus(after.id); }
      else if (type === 'math') this.openMath(id);
      else if (type === 'table') { const n = this.el.querySelector(`[data-bid="${CSS.escape(id)}"][data-r="0"][data-c="0"]`); if (n) { n.focus(); R().setCaret(n, 0); } }
      else if (type === 'code') { const n = this.navOf(id); if (n) { n.focus(); R().setCaret(n, Infinity); } }
    }
    isEmptyText(b) { return S().TEXT_TYPES.has(b.type) && !R().plain(b.text).trim() && !(b.children && b.children.length); }

    /* ================= Eventos ================= */
    bind() {
      const el = this.el;
      el.addEventListener('input', (e) => this.onInput(e));
      el.addEventListener('keydown', (e) => this.onKey(e));
      el.addEventListener('beforeinput', (e) => this.onBeforeInput(e));
      el.addEventListener('click', (e) => this.onClick(e));
      el.addEventListener('change', (e) => this.onChange(e));
      el.addEventListener('focusin', (e) => this.onFocusIn(e));
      el.addEventListener('focusout', (e) => this.onFocusOut(e));
      el.addEventListener('paste', (e) => this.onPaste(e));
      el.addEventListener('copy', (e) => this.onCopy(e));
      el.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); const b = e.target.closest('.blk'); this.el.querySelectorAll('.img-drop').forEach((x) => x.classList.remove('img-drop')); if (b) b.classList.add('img-drop'); } });
      el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.querySelectorAll('.img-drop').forEach((x) => x.classList.remove('img-drop')); });
      el.addEventListener('drop', (e) => this.onDrop(e));
      el.addEventListener('pointerdown', (e) => this.onPointerDown(e));
      el.addEventListener('compositionstart', () => { this.composing = true; });
      el.addEventListener('compositionend', () => { this.composing = false; });
    }

    onInput(e) {
      const f = e.target.closest('[data-f]'); if (!f) return;
      const id = f.dataset.bid; const c = this.find(id); if (!c) return; const b = c.b;
      switch (f.dataset.f) {
        case 'text': {
          if (e.inputType === 'insertText' && !this.composing) {
            if (this.tryBlockShortcut(f, b, e.data)) return;
            if (/[*_`~=]/.test(e.data || '')) R().inlineMarkdown();
          }
          b.text = f.innerHTML;
          if (R().isEmpty(f)) { f.setAttribute('data-empty', ''); if (f.innerHTML === '<br>') f.innerHTML = ''; } else f.removeAttribute('data-empty');
          if (e.data === '/' && !this.slash) Cu.menus.openSlash(this, id, f);
          else if (this.slash) this.slash.update();
          if (e.data && e.data.endsWith('[') && !this.linkSug) { const cr = R().getCaret(f); if (cr && f.textContent.slice(cr.start - 2, cr.start) === '[[') Cu.links.open(this, id, f); }
          else if (this.linkSug) this.linkSug.update();
          break;
        }
        case 'code': b.props.code = f.textContent.replace(/\n$/, ''); break;
        case 'caption': b.props.caption = f.innerHTML; f.toggleAttribute('data-empty', R().isEmpty(f)); break;
        case 'cell': b.props.rows[+f.dataset.r][+f.dataset.c] = f.innerHTML; break;
      }
      this.changed('typing');
    }
    tryBlockShortcut(f, b, ch) {
      const txt = f.textContent.replace(/ /g, ' ').replace(/​/g, '');
      const caret = R().getCaret(f); if (!caret || !caret.collapsed) return false;
      if (b.type === 'p' && ch === '`' && txt === '```') { f.innerHTML = ''; b.text = ''; this.beforeOp(); this.convert(b.id, 'code'); this.afterInsert(b.id, 'code'); return true; }
      if (b.type === 'p' && ch === '-' && txt === '---') { f.innerHTML = ''; b.text = ''; this.beforeOp(); this.convert(b.id, 'divider'); this.afterInsert(b.id, 'divider'); return true; }
      if (ch !== ' ' || caret.start > 4) return false;
      const prefix = txt.slice(0, caret.start - 1);
      if (!(b.type === 'p' || (LISTY.has(b.type) && /^#/.test(prefix)))) return false;
      const t = R().blockPrefix(prefix); if (!t) return false;
      stripLeading(f, caret.start);
      b.text = f.innerHTML; this.beforeOp();
      if (t === 'math') { this.convert(b.id, 'math'); this.openMath(b.id); return true; }
      this.convert(b.id, t === 'todo-x' ? 'todo' : t, t === 'todo-x' ? { props: { checked: true } } : {});
      this.focus(b.id, 0); return true;
    }

    onBeforeInput(e) {
      const t = e.inputType;
      if (t === 'historyUndo') { e.preventDefault(); this.undo(); return; }
      if (t === 'historyRedo') { e.preventDefault(); this.redo(); return; }
      const f = e.target.closest && e.target.closest('[data-f="text"]'); if (!f || this.composing) return;
      // Teclados que no envían keydown fiable (Android): Enter y borrar al inicio
      if (t === 'insertParagraph') { e.preventDefault(); const c = this.find(f.dataset.bid); if (c) this.onEnter(c, f); }
      if (t === 'deleteContentBackward') { const cr = R().getCaret(f); if (cr && cr.collapsed && cr.start === 0) { e.preventDefault(); const c = this.find(f.dataset.bid); if (c) this.onBackspace(c, f); } }
    }

    onKey(e) {
      if (this.slash && this.slash.key(e)) return;
      if (this.linkSug && this.linkSug.key(e)) return;
      const m = mod(e); const k = e.key; const kl = k.length === 1 ? k.toLowerCase() : k;
      if (m && kl === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
      if (m && kl === 'y' && !Cu.util.isMac) { e.preventDefault(); this.redo(); return; }
      const t = e.target; const f = t.closest('[data-f]'); const id = this.blockIdOf(t); if (!id) return;
      const c = this.find(id); if (!c) return;
      // Formato
      if (m && !e.altKey && f && f.dataset.f !== 'code') {
        if (kl === 'b' && !e.shiftKey) { e.preventDefault(); Cu.menus.format('bold'); return; }
        if (kl === 'i' && !e.shiftKey) { e.preventDefault(); Cu.menus.format('italic'); return; }
        if (kl === 'u' && !e.shiftKey) { e.preventDefault(); Cu.menus.format('underline'); return; }
        if (kl === 'e' && !e.shiftKey) { e.preventDefault(); Cu.menus.format('code'); return; }
        if ((kl === 's' || kl === 'x') && e.shiftKey) { e.preventDefault(); Cu.menus.format('strike'); return; }
        if (kl === 'h' && e.shiftKey) { e.preventDefault(); Cu.menus.format('mark'); return; }
        if (kl === 'k' && !window.getSelection().isCollapsed) { e.preventDefault(); e.stopPropagation(); Cu.menus.format('link'); return; }
      }
      if (m && kl === 'd' && !e.shiftKey) { e.preventDefault(); this.duplicate(id); return; }
      if (m && e.shiftKey && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); this.moveBy(id, k === 'ArrowUp' ? -1 : 1); return; }
      if (m && e.altKey && /^Digit[0-3]$/.test(e.code)) { e.preventDefault(); const tt = ['p', 'h1', 'h2', 'h3'][+e.code.slice(5)]; if (S().TEXT_TYPES.has(c.b.type)) { const s = this.selState(); this.beforeOp(); this.convert(id, tt); this.restoreSel(s); } return; }
      if (e.isComposing || this.composing) return;
      const ff = f ? f.dataset.f : null;
      if (ff === 'text') return this.keyText(e, c, f);
      if (ff === 'code') return this.keyCode(e, c, f);
      if (ff === 'cell') return this.keyCell(e, c, f);
      if (ff === 'caption') return this.keyCaption(e, c, f);
      if (t.matches('[data-nav]')) return this.keyNav(e, c, t);
    }
    keyText(e, c, f) {
      const k = e.key;
      if (k === 'Enter' && !e.shiftKey) { e.preventDefault(); this.onEnter(c, f); return; }
      if (k === 'Tab') { e.preventDefault(); e.shiftKey ? this.outdent(c.b.id) : this.indent(c.b.id); return; }
      const sel = window.getSelection();
      if (k === 'Backspace' && sel.isCollapsed) { const cr = R().getCaret(f); if (cr && cr.start === 0) { e.preventDefault(); this.onBackspace(c, f); } return; }
      if (k === 'Delete' && sel.isCollapsed) { const cr = R().getCaret(f); if (cr && cr.start >= R().textLen(f)) { e.preventDefault(); this.onDelete(c, f); } return; }
      if (e.shiftKey || e.altKey || mod(e)) return;
      if (k === 'ArrowUp' && R().onFirstLine(f)) { const p = this.prevNav(f); if (p) { e.preventDefault(); this.focusNav(p, true); } }
      else if (k === 'ArrowDown' && R().onLastLine(f)) { const n = this.nextNav(f); if (n) { e.preventDefault(); this.focusNav(n, false); } }
      else if (k === 'ArrowLeft') { const cr = R().getCaret(f); if (cr && cr.collapsed && cr.start === 0) { const p = this.prevNav(f); if (p) { e.preventDefault(); this.focusNav(p, true); } } }
      else if (k === 'ArrowRight') { const cr = R().getCaret(f); if (cr && cr.collapsed && cr.start >= R().textLen(f)) { const n = this.nextNav(f); if (n) { e.preventDefault(); this.focusNav(n, false); } } }
      else if (k === 'Escape') { f.blur(); }
    }
    prevNav(n) { const a = this.navs(); return a[a.indexOf(n) - 1] || null; }
    nextNav(n) { const a = this.navs(); const i = a.indexOf(n); return i >= 0 ? a[i + 1] || null : null; }

    onEnter(c, f) {
      const b = c.b; this.beforeOp();
      if (EXIT_ON_EMPTY.has(b.type) && R().isEmpty(f) && !(b.children && b.children.length)) {
        if (c.parent) { this.outdent(b.id); this.focus(b.id, 0); } else { this.convert(b.id, 'p'); this.focus(b.id, 0); }
        return;
      }
      const cr = R().getCaret(f);
      if (cr && cr.start === 0 && cr.end === 0 && !R().isEmpty(f)) {
        const nb = S().newBlock(LISTY.has(b.type) ? b.type : 'p');
        c.arr.splice(c.i, 0, nb); this.render(); this.focus(b.id, 0); this.changed('op'); return;
      }
      const [before, after] = R().splitAtCaret(f);
      b.text = before;
      if (b.type === 'toggle' && b.props.open && !R().plain(after).trim()) {
        const nb = S().newBlock('p'); b.children.unshift(nb); this.render(); this.focus(nb.id, 0); this.changed('op'); return;
      }
      const nb = S().newBlock(LISTY.has(b.type) ? b.type : 'p', { text: after });
      if (LISTY.has(b.type) && b.children && b.children.length) { b.children.unshift(nb); }
      else c.arr.splice(c.i + 1, 0, nb);
      this.render(); this.focus(nb.id, 0); this.changed('op');
    }
    onBackspace(c, f) {
      const b = c.b;
      if (b.type !== 'p' && S().TEXT_TYPES.has(b.type)) { this.beforeOp(); this.convert(b.id, 'p'); this.focus(b.id, 0); return; }
      if (c.parent) { this.outdent(b.id); this.focus(b.id, 0); return; }
      const prev = this.prevNav(f); if (!prev) return;
      const pid = this.blockIdOf(prev); const pc = this.find(pid);
      this.beforeOp();
      if (prev.dataset.f === 'text') {
        const len = R().textLen(prev);
        pc.b.text = R().sanitize(prev.innerHTML) + R().sanitize(f.innerHTML);
        const kids = b.children || []; c.arr.splice(c.i, 1);
        if (kids.length) { if (S().NESTABLE.has(pc.b.type)) pc.b.children.push(...kids); else { const pc2 = this.find(pid); pc2.arr.splice(pc2.i + 1, 0, ...kids); } }
        this.render(); this.focus(pid, len); this.changed('op');
      } else if (R().isEmpty(f)) { c.arr.splice(c.i, 1); if (!this.blocks.length) this.blocks.push(S().newBlock('p')); this.render(); const n = this.navOf(pid); this.focusNav(n, true); this.changed('op'); }
      else this.focusNav(prev, true);
    }
    onDelete(c, f) {
      const next = this.nextNav(f); if (!next || next.dataset.f !== 'text') return;
      const nid = this.blockIdOf(next); const nc = this.find(nid); const len = R().textLen(f);
      this.beforeOp();
      c.b.text = R().sanitize(f.innerHTML) + R().sanitize(next.innerHTML);
      const kids = nc.b.children || []; nc.arr.splice(nc.i, 1);
      if (kids.length) { const cc = this.find(c.b.id); if (S().NESTABLE.has(cc.b.type)) cc.b.children.push(...kids); else cc.arr.splice(cc.i + 1, 0, ...kids); }
      this.render(); this.focus(c.b.id, len); this.changed('op');
    }
    keyCode(e, c, f) {
      const k = e.key;
      if (k === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); return; }
      if (k === 'Enter' && (mod(e) || e.shiftKey)) { e.preventDefault(); this.exitAfter(c.b.id); return; }
      if (k === 'Enter') {
        e.preventDefault();
        const cr = R().getCaret(f); const atEnd = cr && cr.start >= R().textLen(f.cloneNode(true)) - (f.textContent.endsWith('\n') ? 1 : 0);
        document.execCommand('insertText', false, '\n');
        if (atEnd && !f.textContent.endsWith('\n\n')) { f.append(document.createTextNode('\n')); }
        return;
      }
      if (k === 'Escape') { e.preventDefault(); f.blur(); return; }
      if (k === 'Backspace' && !f.textContent.replace(/\n/g, '')) { e.preventDefault(); this.beforeOp(); this.convert(c.b.id, 'p'); this.focus(c.b.id, 0); return; }
      if (k === 'ArrowUp' && R().onFirstLine(f)) { const p = this.prevNav(f); if (p) { e.preventDefault(); this.focusNav(p, true); } }
      if (k === 'ArrowDown' && R().onLastLine(f)) { e.preventDefault(); const n = this.nextNav(f); if (n) this.focusNav(n, false); else this.exitAfter(c.b.id); }
    }
    exitAfter(id) {
      const c = this.find(id); const nx = c.arr[c.i + 1];
      if (nx && S().TEXT_TYPES.has(nx.type)) this.focus(nx.id, 0);
      else { this.beforeOp(); this.insert(S().newBlock('p'), { afterId: id }); }
    }
    keyCaption(e, c, f) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.exitAfter(c.b.id); }
      else if (e.key === 'ArrowUp' && R().onFirstLine(f)) { e.preventDefault(); this.navOf(c.b.id)?.focus(); }
      else if (e.key === 'ArrowDown' && R().onLastLine(f)) { const n = this.nextNav(this.navOf(c.b.id)); if (n) { e.preventDefault(); this.focusNav(n, false); } }
    }
    keyCell(e, c, f) {
      const r = +f.dataset.r, col = +f.dataset.c, rows = c.b.props.rows;
      const cell = (rr, cc) => this.el.querySelector(`[data-bid="${CSS.escape(c.b.id)}"][data-r="${rr}"][data-c="${cc}"]`);
      const go = (rr, cc, end) => { const n = cell(rr, cc); if (n) { n.focus(); R().setCaret(n, end ? Infinity : 0); n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } };
      if (e.key === 'Tab') {
        e.preventDefault();
        if (e.shiftKey) { if (col > 0) go(r, col - 1, true); else if (r > 0) go(r - 1, rows[0].length - 1, true); return; }
        if (col < rows[0].length - 1) go(r, col + 1); else if (r < rows.length - 1) go(r + 1, 0); else { this.tableOp(c.b.id, 'row-below', r); go(r + 1, 0); }
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (r < rows.length - 1) go(r + 1, col); else { this.tableOp(c.b.id, 'row-below', r); go(r + 1, col); } return; }
      if (e.key === 'ArrowUp' && R().onFirstLine(f)) { e.preventDefault(); if (r > 0) go(r - 1, col, true); else { const p = this.prevNav(this.navOf(c.b.id)); if (p) this.focusNav(p, true); } }
      if (e.key === 'ArrowDown' && R().onLastLine(f)) { e.preventDefault(); if (r < rows.length - 1) go(r + 1, col); else { const n = this.nextNav(this.navOf(c.b.id)); if (n) this.focusNav(n, false); else this.exitAfter(c.b.id); } }
    }
    keyNav(e, c, t) {
      const k = e.key;
      if (k === 'Enter') { e.preventDefault(); if (c.b.type === 'diagram') this.openDiagram(c.b.id); else if (c.b.type === 'math') this.openMath(c.b.id); else if (c.b.type === 'image' && !c.b.props.assetId && !c.b.props._local) this.pickImage({ replace: c.b.id }); else this.exitAfter(c.b.id); }
      else if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); this.beforeOp(); this.remove(c.b.id, { focus: k === 'Delete' ? 'next' : 'prev' }); }
      else if (k === 'ArrowUp' || k === 'ArrowLeft') { const p = this.prevNav(t); if (p) { e.preventDefault(); this.focusNav(p, true); } }
      else if (k === 'ArrowDown' || k === 'ArrowRight') {
        e.preventDefault();
        if (c.b.type === 'image') { const cap = this.el.querySelector(`[data-bid="${CSS.escape(c.b.id)}"][data-f="caption"]`); if (cap) { cap.focus(); R().setCaret(cap, 0); return; } }
        const n = this.nextNav(t); if (n) this.focusNav(n, false); else this.exitAfter(c.b.id);
      }
    }

    onClick(e) {
      const t = e.target;
      const a = t.closest('.rt a');
      if (a && !t.closest('[data-act]')) {
        e.preventDefault();
        const href = a.getAttribute('href') || '';
        if (href.startsWith('#p-') && !e.altKey) { if (a.hasAttribute('data-broken')) Cu.layers.toast(a.title, { ms: 2500 }); else { this.flush(); Cu.app.navigate('p-' + Cu.links.idOf(href)); } return; }
        Cu.menus.linkMenu(this, a); return;
      }
      const act = t.closest('[data-act]');
      if (act && this.el.contains(act)) {
        const id = this.blockIdOf(act); const c = id && this.find(id);
        switch (act.dataset.act) {
          case 'toggle': this.beforeOp(); c.b.props.open = !c.b.props.open; this.replaceBlockEl(id); this.changed('op'); this.blkEl(id)?.querySelector('.tgl')?.focus(); return;
          case 'tgl-add': { this.beforeOp(); const nb = S().newBlock('p'); c.b.children.push(nb); this.render(); this.focus(nb.id); this.changed('op'); return; }
          case 'callout': Cu.menus.calloutMenu(this, id, act); return;
          case 'math-edit': this.openMath(id); return;
          case 'img-pick': this.pickImage({ replace: id }); return;
          case 'img-retry': this.retryImage(id); return;
          case 'copy-code': navigator.clipboard?.writeText(c.b.props.code || '').then(() => Cu.layers.toast('Código copiado', { ms: 1500 })).catch(() => Cu.layers.toast('No se pudo copiar', { err: true })); return;
          case 'tbl-row': this.tableOp(id, 'row-below', this.curCell && this.curCell.id === id ? this.curCell.r : c.b.props.rows.length - 1); return;
          case 'tbl-col': this.tableOp(id, 'col-right', this.curCell && this.curCell.id === id ? this.curCell.c : c.b.props.rows[0].length - 1); return;
          case 'tbl-menu': Cu.menus.tableMenu(this, id, act); return;
          case 'dg-edit': this.openDiagram(id); return;
          case 'dg-png': Cu.diagram.exportPNG(c.b.props); return;
          case 'add': Cu.menus.openPicker(this, id, act); return;
          case 'handle': return; // gestionado en pointerdown (clic = menú, arrastre = mover)
        }
      }
      if (t === this.el) this.focusEnd();
    }
    focusEnd() {
      const last = this.blocks[this.blocks.length - 1];
      if (last && this.isEmptyText(last) && last.type === 'p') this.focus(last.id, 0);
      else { this.beforeOp(); this.insert(S().newBlock('p'), { afterId: last ? last.id : null }); }
    }
    onChange(e) {
      const t = e.target; const id = this.blockIdOf(t); const c = id && this.find(id); if (!c) return;
      if (t.dataset.act === 'check') { this.beforeOp(); c.b.props.checked = t.checked; this.blkEl(id).classList.toggle('done', t.checked); this.changed('op'); }
      if (t.dataset.act === 'lang') { this.beforeOp(); c.b.props.lang = t.value; const code = this.navOf(id); Cu.blocks.highlight(code, t.value); this.changed('op'); }
    }
    onFocusIn(e) {
      const t = e.target; const id = this.blockIdOf(t); if (!id) return;
      this.el.querySelectorAll('.img-blk.focus').forEach((x) => x.classList.remove('focus'));
      if (t.classList.contains('img-frame')) t.closest('.img-blk').classList.add('focus');
      const f = t.closest('[data-f]');
      this.last = { id, f: f ? f.dataset.f : null };
      if (f && f.dataset.f === 'cell') { this.curCell = { id, r: +f.dataset.r, c: +f.dataset.c }; this.el.querySelectorAll('td.cur').forEach((x) => x.classList.remove('cur')); f.parentElement.classList.add('cur'); }
      Cu.util.bus.emit('editor-focus', { editor: this, el: t });
    }
    onFocusOut(e) {
      const t = e.target;
      if (t.dataset && t.dataset.f === 'code') { const c = this.find(t.dataset.bid); if (c) setTimeout(() => Cu.blocks.highlight(t, c.b.props.lang), 0); }
      if (t.classList && t.classList.contains('img-frame')) t.closest('.img-blk').classList.remove('focus');
      if (t.dataset && t.dataset.f === 'cell') t.parentElement.classList.remove('cur');
      if (!this.el.contains(e.relatedTarget)) { this.flush(); Cu.util.bus.emit('editor-blur', { editor: this }); }
    }

    /* ================= Copiar / pegar / soltar ================= */
    onCopy() { /* copia nativa del texto seleccionado */ }
    onPaste(e) {
      const f = e.target.closest('[data-f]'); if (!f) return;
      const cd = e.clipboardData; if (!cd) return;
      const files = [...(cd.files || [])].filter((x) => /^image\//.test(x.type));
      if (files.length) { e.preventDefault(); this.insertImages(files, { afterId: f.dataset.bid }); return; }
      const ff = f.dataset.f;
      const text = cd.getData('text/plain') || '';
      if (ff === 'code') { e.preventDefault(); document.execCommand('insertText', false, text); return; }
      const html = cd.getData('text/html');
      if (ff !== 'text') { e.preventDefault(); document.execCommand('insertText', false, text.replace(/\s*\n\s*/g, ' ')); return; }
      // Enlace pegado sobre texto seleccionado → crear enlace
      if (/^https?:\/\/\S+$/.test(text.trim()) && !window.getSelection().isCollapsed) { e.preventDefault(); document.execCommand('createLink', false, text.trim()); return; }
      let blocks = null;
      if (html && /<(p|div|h[1-6]|li|table|pre|blockquote|br)\b/i.test(html)) blocks = R().htmlToBlocks(html);
      else if (text.includes('\n')) blocks = R().markdownToBlocks(text);
      if (!blocks || blocks.length <= 1) {
        e.preventDefault();
        if (blocks && blocks.length === 1 && blocks[0].text != null && S().TEXT_TYPES.has(blocks[0].type)) document.execCommand('insertHTML', false, blocks[0].text || Cu.util.esc(text));
        else if (/^```|^\$\$/.test(text.trim()) && blocks && blocks.length === 1) { this.beforeOp(); this.insert(blocks, { afterId: f.dataset.bid }); }
        else document.execCommand('insertText', false, text);
        return;
      }
      e.preventDefault();
      const c = this.find(f.dataset.bid); this.beforeOp();
      // la primera línea se une al bloque actual en el cursor; el resto van detrás
      const [before, after] = R().splitAtCaret(f);
      const first = blocks[0];
      let startIdx = 0;
      if (!R().plain(before).trim() && !R().plain(after).trim() && c.b.type === 'p' && !(c.b.children || []).length) {
        c.arr.splice(c.i, 1, ...blocks); this.render(); this.focus(blocks[blocks.length - 1].id, 'end'); this.changed('op'); return; // bloque vacío: se sustituye
      }
      if (S().TEXT_TYPES.has(first.type) && (first.type === c.b.type || first.type === 'p')) { c.b.text = before + (first.text || ''); startIdx = 1; } else c.b.text = before;
      const rest = blocks.slice(startIdx);
      if (after && R().plain(after).trim()) rest.push(S().newBlock(c.b.type === 'p' || !S().TEXT_TYPES.has(c.b.type) ? 'p' : c.b.type, { text: after }));
      c.arr.splice(c.i + 1, 0, ...rest);
      this.render();
      const lastId = rest.length ? rest[rest.length - 1].id : c.b.id;
      this.focus(lastId, 'end'); this.changed('op');
    }
    onDrop(e) {
      const files = [...(e.dataTransfer?.files || [])].filter((x) => /^image\//.test(x.type));
      this.el.querySelectorAll('.img-drop').forEach((x) => x.classList.remove('img-drop'));
      if (!files.length) return;
      e.preventDefault();
      const id = this.blockIdOf(e.target) || (this.blocks.at(-1) || {}).id;
      this.insertImages(files, { afterId: id });
    }

    /* ================= Imágenes ================= */
    pickImage({ afterId = null, replace = null, camera = false } = {}) {
      const inp = h('input', { type: 'file', accept: 'image/*', multiple: !camera && !replace, style: { position: 'fixed', left: '-9999px' } });
      if (camera) inp.setAttribute('capture', 'environment');
      document.body.append(inp);
      inp.addEventListener('change', () => { const fs = [...inp.files]; inp.remove(); if (fs.length) this.insertImages(fs, { afterId, replace }); }, { once: true });
      inp.click();
      setTimeout(() => inp.isConnected && !inp.files.length && inp.remove(), 120000);
    }
    insertImages(files, { afterId = null, replace = null } = {}) {
      if (!Cu.db.assets) { Cu.layers.toast('No tienes permiso para subir imágenes en esta app.', { err: true }); return; }
      this.beforeOp();
      const made = files.map((file) => { const b = S().newBlock('image'); b.props._local = URL.createObjectURL(file); b.props._uploading = true; this.files.set(b.id, file); return b; });
      if (replace && this.find(replace)) { const c = this.find(replace); const first = made[0]; first.id = replace; this.files.set(replace, files[0]); this.files.delete(made[0].id); c.arr.splice(c.i, 1, ...made); }
      else if (afterId && this.find(afterId)) { const c = this.find(afterId); const empty = this.isEmptyText(c.b) && c.b.type === 'p'; c.arr.splice(empty ? c.i : c.i + 1, empty ? 1 : 0, ...made); }
      else this.blocks.push(...made);
      const lastId = made[made.length - 1].id; const c2 = this.find(lastId);
      if (!c2.arr[c2.i + 1]) c2.arr.push(S().newBlock('p'));
      this.render(); this.changed('op');
      made.forEach((b) => this.uploadImage(b.id));
    }
    async uploadImage(id) {
      const file = this.files.get(id); const c = this.find(id); if (!file || !c) return;
      const p = c.b.props; p._uploading = true; delete p._error; this.replaceBlockEl(id);
      try {
        const { blob, w, h: hh } = await Cu.images.compress(file);
        const r = await Cu.images.upload(blob);
        const cc = this.find(id); if (!cc) return;
        Object.assign(cc.b.props, { assetId: r.id, w, h: hh }); delete cc.b.props._uploading;
        this.files.delete(id);
        this.replaceBlockEl(id); this.dirty = true; this.save(); this.hist.push({ blocks: this.blocks, sel: this.selState() });
        setTimeout(() => { const x = this.find(id); if (x && x.b.props._local) { URL.revokeObjectURL(x.b.props._local); delete x.b.props._local; } }, 4000);
      } catch (err) {
        const cc = this.find(id); if (!cc) return;
        delete cc.b.props._uploading; cc.b.props._error = 'No subida';
        this.replaceBlockEl(id);
        Cu.layers.toast(err.msg || 'No se ha podido subir la imagen.', { err: true, action: { label: 'Reintentar', fn: () => this.retryImage(id) } });
      }
    }
    retryImage(id) { if (this.files.has(id)) this.uploadImage(id); else this.pickImage({ replace: id }); }
    setImageWidth(id, pct) { const c = this.find(id); if (!c) return; this.beforeOp(); c.b.props.width = pct; this.replaceBlockEl(id); this.changed('op'); }

    /* ================= Tablas ================= */
    tableOp(id, op, idx = 0) {
      const c = this.find(id); if (!c) return; const P = c.b.props; const cols = P.rows[0].length;
      this.beforeOp();
      switch (op) {
        case 'row-above': P.rows.splice(idx, 0, Array(cols).fill('')); break;
        case 'row-below': P.rows.splice(idx + 1, 0, Array(cols).fill('')); break;
        case 'col-left': P.rows.forEach((r) => r.splice(idx, 0, '')); break;
        case 'col-right': P.rows.forEach((r) => r.splice(idx + 1, 0, '')); break;
        case 'del-row': if (P.rows.length > 1) P.rows.splice(idx, 1); break;
        case 'del-col': if (cols > 1) P.rows.forEach((r) => r.splice(idx, 1)); break;
        case 'header': P.header = !P.header; break;
      }
      this.replaceBlockEl(id); this.changed('op');
    }

    /* ================= Esquemas ================= */
    openDiagram(id) {
      const c = this.find(id); if (!c) return;
      Cu.diagram.open(c.b.props, { onSave: (P) => { const x = this.find(id); if (!x) return; this.beforeOp(); x.b.props = P; this.replaceBlockEl(id); this.changed('op'); }, onClose: () => { const n = this.navOf(id); if (n && !isTouch()) n.focus({ preventScroll: true }); } });
    }

    /* ================= Utilidades para la IA ================= */
    /** Índice del bloque de primer nivel que contiene a id */
    topIndex(id) { if (!id) return -1; let c = this.find(id); while (c && c.parent) c = this.find(c.parent.id); return c ? this.blocks.indexOf(c.b) : -1; }
    /** [inicio, fin) de la sección (desde el título anterior hasta el siguiente del mismo nivel o superior) */
    sectionRange(id) {
      const i = this.topIndex(id); if (i < 0) return [0, this.blocks.length];
      let s = i; while (s >= 0 && !/^h[123]$/.test(this.blocks[s].type)) s--;
      if (s < 0) { let e = i; while (e < this.blocks.length && !/^h[123]$/.test(this.blocks[e].type)) e++; return [0, e]; }
      const lvl = +this.blocks[s].type[1]; let e = s + 1;
      while (e < this.blocks.length && !(/^h[123]$/.test(this.blocks[e].type) && +this.blocks[e].type[1] <= lvl)) e++;
      return [s, e];
    }
    /** Sustituye los bloques [inicio, fin) de primer nivel por otros (un solo paso de deshacer) */
    replaceRange(start, end, blocks) {
      this.beforeOp(); this.blocks.splice(start, end - start, ...blocks);
      if (!this.blocks.length) this.blocks.push(S().newBlock('p'));
      this.render(); this.changed('op'); if (blocks[0]) { this.scrollToBlock(blocks[0].id); }
    }
    insertAt(index, blocks) { this.beforeOp(); this.blocks.splice(Math.max(0, Math.min(index, this.blocks.length)), 0, ...blocks); this.render(); this.changed('op'); if (blocks[0]) this.scrollToBlock(blocks[0].id); }

    /* ================= Fórmulas ================= */
    openMath(id) {
      const c = this.find(id); const el = this.blkEl(id); if (!c || !el) return;
      const box = el.querySelector('.math-blk');
      const ta = h('textarea', { 'aria-label': 'Fórmula en LaTeX', placeholder: 'p. ej. \\frac{a}{b} + x^2', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' });
      ta.value = c.b.props.latex || '';
      const prev = h('div', { class: 'math-view' });
      const done = h('button', { type: 'button', class: 'btn btn-primary', text: 'Hecho' });
      const panel = h('div', { class: 'math-edit' }, ta, prev, h('div', { class: 'row' }, h('span', { text: isTouch() ? 'Vista previa en directo' : 'Esc o ' + Cu.util.modName + '+Enter para cerrar' }), done));
      box.replaceChildren(panel);
      Cu.blocks.renderMath(prev, ta.value);
      ta.addEventListener('input', (e) => { e.stopPropagation(); c.b.props.latex = ta.value; Cu.blocks.renderMath(prev, ta.value); this.changed('typing'); });
      let closed = false;
      const close = (focusView = true) => { if (closed) return; closed = true; this.commit(); this.replaceBlockEl(id); if (focusView) this.navOf(id)?.focus(); };
      ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (mod(e) || e.shiftKey))) { e.preventDefault(); close(); } });
      done.addEventListener('mousedown', (e) => e.preventDefault());
      done.addEventListener('click', () => close());
      panel.addEventListener('focusout', (e) => { if (!panel.contains(e.relatedTarget)) setTimeout(() => close(false), 0); });
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    }

    /* ================= Arrastrar bloques y redimensionar imágenes (ratón y lápiz) ================= */
    onPointerDown(e) {
      const t = e.target;
      if (t.closest('[data-act="img-resize"]')) return this.startResize(e, t.closest('[data-act="img-resize"]'));
      const handle = t.closest('[data-act="handle"]'); if (!handle) return;
      e.preventDefault();
      const id = this.blockIdOf(handle); const blk = this.blkEl(id);
      const x0 = e.clientX, y0 = e.clientY; let dragging = false, ghost = null, target = null, where = null;
      const view = this.el.closest('.view');
      let scrollTimer = null;
      const clear = () => this.el.querySelectorAll('.drop-before,.drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
      const move = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
        if (!dragging) { dragging = true; blk.classList.add('dragging'); ghost = h('div', { class: 'drag-ghost', text: R().plain(this.find(id).b.text || '') || Cu.blocks.label(this.find(id).b.type) }); document.body.append(ghost); }
        ghost.style.left = ev.clientX + 12 + 'px'; ghost.style.top = ev.clientY + 8 + 'px';
        clear(); target = null;
        const under = document.elementFromPoint(ev.clientX, ev.clientY);
        const tb = under && under.closest('.blk');
        if (tb && this.el.contains(tb) && !blk.contains(tb)) {
          const r = tb.querySelector(':scope > .blk-row').getBoundingClientRect();
          where = ev.clientY < r.top + r.height / 2 ? 'before' : 'after';
          tb.classList.add(where === 'before' ? 'drop-before' : 'drop-after'); target = tb.dataset.id;
        }
        clearInterval(scrollTimer);
        if (view) { const vr = view.getBoundingClientRect(); const d = ev.clientY < vr.top + 60 ? -12 : ev.clientY > vr.bottom - 60 ? 12 : 0; if (d) scrollTimer = setInterval(() => (view.scrollTop += d), 16); }
      };
      const up = () => {
        document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); clearInterval(scrollTimer);
        clear(); blk.classList.remove('dragging'); ghost && ghost.remove();
        if (!dragging) { Cu.menus.blockMenu(this, id, handle); return; }
        if (target) this.moveTo(id, target, where);
      };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
    }
    startResize(e, hd) {
      e.preventDefault(); e.stopPropagation();
      const id = this.blockIdOf(hd); const fig = hd.closest('.img-blk'); const frame = hd.closest('.img-frame');
      const full = fig.getBoundingClientRect().width; const w0 = frame.getBoundingClientRect().width; const x0 = e.clientX; const side = hd.dataset.side;
      hd.setPointerCapture(e.pointerId); let pct = null;
      const move = (ev) => { const dx = (ev.clientX - x0) * (side === 'r' ? 1 : -1) * 2; pct = clamp(Math.round(((w0 + dx) / full) * 100 / 5) * 5, 20, 100); fig.style.setProperty('--w', pct + '%'); };
      const up = () => { hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up); if (pct) this.setImageWidth(id, pct); };
      hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
    }

    /* ================= Utilidades para otras partes de la app ================= */
    applyRemote(content) {
      if (this.dirty || this.el.contains(document.activeElement)) return false;
      this.blocks = content.blocks; this.render(); this.hist.push({ blocks: this.blocks, sel: null }); return true;
    }
    toc() { const out = []; const walk = (arr) => arr.forEach((b) => { if (/^h[123]$/.test(b.type)) out.push({ id: b.id, level: +b.type[1], text: R().plain(b.text) }); if (b.children && b.type !== 'toggle') walk(b.children); }); walk(this.blocks); return out; }
    stats() { const txt = R().plainOfBlocks(this.blocks); let n = 0; const walk = (a) => a.forEach((b) => { n++; if (b.children) walk(b.children); }); walk(this.blocks); return { words: txt ? txt.split(/\s+/).filter(Boolean).length : 0, chars: txt.length, blocks: n }; }
    scrollToBlock(id) { const e = this.blkEl(id); if (e) { e.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); this.flash(id); } }
    destroy() { this.flush(); if (this.slash) this.slash.close(); if (this.linkSug) this.linkSug.close(); this.el.replaceChildren(); }
  }

  /** Quita los primeros n caracteres de texto de un elemento (para los atajos "# ", "- "…) */
  function stripLeading(el, n) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = n, node;
    while (left > 0 && (node = walker.nextNode())) { const take = Math.min(left, node.data.length); node.data = node.data.slice(take); left -= take; }
    el.normalize();
  }

  Cu.Editor = Editor;
})();
