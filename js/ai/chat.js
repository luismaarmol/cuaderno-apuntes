/* Chat con mis apuntes: responde solo con lo que hay en una página, un proyecto o todo,
   y cita de qué páginas sale cada dato ([P1] → botón que abre la página).
   Las conversaciones se guardan (colección chats) y se pueden retomar desde el historial. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, esc, isTouch, uid, layout, mod } = Cu.util;
  const L = () => Cu.layers;
  const st = () => Cu.store;

  const C = { id: null, scope: { type: 'all' }, title: '', messages: [], busy: false, ctl: null, el: null, saved: null, createdAt: 0 };
  const sameScope = (a, b) => a && b && a.type === b.type && (a.id || null) === (b.id || null);
  const scopeKey = (s) => s.type === 'all' ? 'all' : s.type + ':' + s.id;
  const parseKey = (k) => (k === 'all' ? { type: 'all' } : { type: k.split(':')[0], id: k.split(':')[1] });

  /* ---------- Guardar y cargar conversaciones ---------- */
  function save() {
    if (!C.messages.length) return;
    if (!C.id) { C.id = uid(10); C.createdAt = Date.now(); }
    const doc = { id: C.id, scope: C.scope, title: C.title || (C.messages.find((m) => m.role === 'user') || {}).content?.slice(0, 80) || 'Conversación',
      messages: C.messages.slice(-40).map((m) => ({ role: m.role, content: m.content, refs: m.refs || null, error: m.error || null })), createdAt: C.createdAt, updatedAt: Date.now() };
    if (C.saved) { const i = C.saved.findIndex((x) => x.id === doc.id); if (i >= 0) C.saved[i] = doc; else C.saved.unshift(doc); }
    Cu.db.write('chats', C.id, 'set', doc).catch(() => {});
  }
  async function loadSaved() {
    if (C.saved) return C.saved;
    const out = []; let after = '';
    try { for (let i = 0; i < 20; i++) { const ds = await Cu.db.getAfter('chats', after, 100); ds.forEach((d) => out.push(d.data())); if (ds.length < 100) break; after = ds[ds.length - 1].id; } } catch (e) {}
    C.saved = out.sort((a, b) => b.updatedAt - a.updatedAt);
    return C.saved;
  }
  function reset(scope) { if (C.ctl) C.ctl.abort(); Object.assign(C, { id: null, title: '', messages: [], busy: false, ctl: null, createdAt: 0 }); if (scope) C.scope = scope; }

  /* ---------- Alcance ---------- */
  function scopeOptions() {
    const opts = []; const pg = Cu.app.route.page && st().page(Cu.app.route.page);
    const cur = C.scope;
    if (pg) opts.push(['page:' + pg.id, 'Esta página: ' + (pg.title || 'Sin título')]);
    else if (cur.type === 'page' && st().page(cur.id)) opts.push(['page:' + cur.id, 'Página: ' + (st().page(cur.id).title || 'Sin título')]);
    st().subjectsSorted().forEach((s) => opts.push(['subject:' + s.id, 'Proyecto: ' + s.name]));
    opts.push(['all', 'Todos mis apuntes']);
    return opts;
  }
  function defaultScope() {
    const r = Cu.app.route;
    if (r.page && st().page(r.page)) return { type: 'page', id: r.page };
    if (r.subject) return { type: 'subject', id: r.subject };
    return { type: 'all' };
  }

  /* ---------- Interfaz ---------- */
  function el(opts = {}) {
    if (!C.el) {
      C.el = h('div', { class: 'chat' });
      C.head = h('div', { class: 'chat-head' });
      C.msgs = h('div', { class: 'chat-msgs', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversación' });
      C.input = h('textarea', { class: 'chat-ta', rows: '1', placeholder: 'Pregunta a tus apuntes…', 'aria-label': 'Escribe tu pregunta', enterkeyhint: 'send' });
      C.send = h('button', { type: 'button', class: 'chat-send', 'aria-label': 'Enviar', html: Cu.icon('up') });
      C.el.append(C.head, C.msgs, h('div', { class: 'chat-in' }, C.input, C.send));
      C.input.addEventListener('input', autosize);
      C.input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
      C.send.addEventListener('click', () => { if (C.busy) C.ctl && C.ctl.abort(); else submit(); });
    }
    if (!C.messages.length && !C.busy && opts.scope) C.scope = opts.scope;
    else if (!C.messages.length && !C.busy) C.scope = defaultScope();
    paintHead(); paintMsgs();
    C.el.classList.toggle('compact', !!opts.compact);
    return C.el;
  }
  function autosize() { C.input.style.height = 'auto'; C.input.style.height = Math.min(160, C.input.scrollHeight) + 'px'; }
  function paintHead() {
    const sel = h('select', { class: 'select chat-scope', 'aria-label': 'Sobre qué apuntes' }, scopeOptions().map(([v, l]) => h('option', { value: v, text: l, selected: v === scopeKey(C.scope) })));
    if (![...sel.options].some((o) => o.selected)) { sel.value = 'all'; C.scope = { type: 'all' }; }
    sel.addEventListener('change', () => { const s = parseKey(sel.value); if (C.messages.length) { save(); reset(s); paintMsgs(); } else C.scope = s; });
    const hist = Cu.ibtn('clock', 'Conversaciones anteriores'); hist.addEventListener('click', () => historyMenu(hist));
    const nu = Cu.ibtn('plus', 'Nueva conversación'); nu.addEventListener('click', () => { save(); reset(defaultScope()); paintHead(); paintMsgs(); C.input.focus(); });
    C.head.replaceChildren(sel, hist, nu);
  }
  async function historyMenu(anchor) {
    const list = await loadSaved();
    const items = list.slice(0, 25).map((c) => ({ label: c.title || 'Conversación', hint: Cu.util.fmtRel(c.updatedAt), icon: 'clock', check: c.id === C.id, onClick: () => { save(); open(c); } }));
    if (!items.length) items.push({ label: 'Aún no hay conversaciones guardadas', disabled: true });
    if (C.id) items.push('sep', { label: 'Borrar esta conversación', icon: 'trash', danger: true, onClick: async () => { if (!(await L().confirm({ title: '¿Borrar esta conversación?', msg: 'No se puede deshacer.', ok: 'Borrar', danger: true }))) return; Cu.db.write('chats', C.id, 'delete').catch(() => {}); C.saved = (C.saved || []).filter((x) => x.id !== C.id); reset(defaultScope()); paintHead(); paintMsgs(); } });
    L().menu(items, anchor, { title: 'Conversaciones' });
  }
  function open(doc) { reset(doc.scope); Object.assign(C, { id: doc.id, title: doc.title, createdAt: doc.createdAt, messages: (doc.messages || []).map((m) => ({ ...m })) }); paintHead(); paintMsgs(); }

  const SUGGEST = [
    ['Resume los puntos clave', 'Resume los puntos clave de estos apuntes en una lista ordenada.'],
    ['¿Qué tengo que dominar para el examen?', '¿Qué conceptos, definiciones y fórmulas tengo que dominar para el examen? Ordénalos por importancia.'],
    ['Explícame lo más difícil', 'Explícame con un ejemplo sencillo el concepto más difícil de estos apuntes.'],
    ['Hazme un test', 'Hazme un test'], ['Crea tarjetas', 'Crea tarjetas de estudio'],
  ];
  function paintMsgs() {
    if (!C.msgs) return;
    C.msgs.replaceChildren();
    if (!C.messages.length) {
      const chips = h('div', { class: 'chat-sugs' });
      SUGGEST.forEach(([l, q]) => { const b = h('button', { type: 'button', class: 'chip-btn', text: l }); b.addEventListener('click', () => { C.input.value = q; submit(); }); chips.append(b); });
      C.msgs.append(h('div', { class: 'chat-empty' }, h('span', { class: 'chat-ico', html: Cu.icon('sparkles', 'ic-lg') }), h('h3', { text: 'Pregunta a tus apuntes' }),
        h('p', { text: 'Respondo solo con lo que has escrito y te digo de qué página sale cada cosa. Elige arriba si busco en esta página, en un proyecto o en todo.' }), chips));
    } else C.messages.forEach((m) => C.msgs.append(msgEl(m)));
    C.send.innerHTML = C.busy ? Cu.icon('stop') : Cu.icon('up'); C.send.setAttribute('aria-label', C.busy ? 'Parar' : 'Enviar');
    requestAnimationFrame(() => { C.msgs.scrollTop = C.msgs.scrollHeight; });
  }
  /** Sustituye [P1] por botones que abren la página citada */
  function citeChips(root, refs) {
    if (!refs) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const nodes = [];
    while (walker.nextNode()) if (/\[P\d+(?:\s*[,;]\s*P\d+)*\]/.test(walker.currentNode.data)) nodes.push(walker.currentNode);
    nodes.forEach((n) => {
      const frag = document.createDocumentFragment(); let last = 0; const s = n.data; const re = /\[(P\d+(?:\s*[,;]\s*P\d+)*)\]/g; let m;
      while ((m = re.exec(s))) {
        frag.append(s.slice(last, m.index));
        m[1].split(/\s*[,;]\s*/).forEach((lab) => {
          const pid = refs[lab]; const p = pid && st().page(pid);
          if (!p) { frag.append('[' + lab + ']'); return; }
          const b = h('button', { type: 'button', class: 'cite', title: 'Abrir «' + (p.title || 'Sin título') + '»' }, h('span', { text: p.icon || '📄' }), h('span', { class: 'ellipsis', text: p.title || 'Sin título' }));
          b.addEventListener('click', () => Cu.app.navigate('p-' + p.id)); frag.append(b);
        });
        last = m.index + m[0].length;
      }
      frag.append(s.slice(last)); n.replaceWith(frag);
    });
  }
  function msgEl(m) {
    if (m.role === 'user') return h('div', { class: 'msg user' }, h('div', { class: 'bubble', text: m.content }));
    const box = h('div', { class: 'msg bot' });
    if (m.streaming && !m.content) box.append(h('div', { class: 'ai-status' }, h('span', { class: 'spin' }), h('span', { text: 'Buscando en tus apuntes…' })));
    else if (m.streaming) box.append(h('div', { class: 'bubble stream', text: m.content }));
    else {
      const b = h('div', { class: 'bubble' });
      try { b.append(Cu.blocks.readonly(Cu.md.toBlocks(m.content))); citeChips(b, m.refs); } catch (e) { b.textContent = m.content; }
      box.append(b);
    }
    if (m.error) box.append(h('div', { class: 'ai-err', role: 'alert' }, h('span', { html: Cu.icon('alert', 'ic-sm') }), h('span', { text: m.error })));
    if (m.action) { const a = h('button', { type: 'button', class: 'btn btn-primary', text: m.action.label }); a.addEventListener('click', m.action.fn); box.append(a); }
    if (!m.streaming && m.content && !m.action) {
      const acts = h('div', { class: 'msg-acts' });
      const cp = h('button', { type: 'button', class: 'btn', html: Cu.icon('copy', 'ic-sm') + 'Copiar' }); cp.addEventListener('click', () => navigator.clipboard?.writeText(plainWithTitles(m)).then(() => L().toast('Copiado', { ms: 1500 })).catch(() => {}));
      acts.append(cp);
      if (Cu.app.editor) { const ins = h('button', { type: 'button', class: 'btn', html: Cu.icon('plus', 'ic-sm') + 'Añadir a la página' }); ins.addEventListener('click', () => insertInPage(m)); acts.append(ins); }
      box.append(acts);
    }
    return box;
  }
  const withTitles = (m) => m.content.replace(/\[(P\d+(?:\s*[,;]\s*P\d+)*)\]/g, (_, g) => g.split(/\s*[,;]\s*/).map((lab) => { const p = m.refs && st().page(m.refs[lab]); return p ? '[[' + (p.title || 'Sin título') + ']]' : ''; }).join(' '));
  const plainWithTitles = (m) => m.content.replace(/\[(P\d+(?:\s*[,;]\s*P\d+)*)\]/g, (_, g) => '(' + g.split(/\s*[,;]\s*/).map((lab) => { const p = m.refs && st().page(m.refs[lab]); return p ? p.title : lab; }).join(', ') + ')');
  function insertInPage(m) {
    const ed = Cu.app.editor; if (!ed) return;
    const i = C.messages.indexOf(m); const q = (C.messages.slice(0, i).reverse().find((x) => x.role === 'user') || {}).content || 'Pregunta';
    const t = Cu.schema.newBlock('toggle', { text: Cu.util.esc('💬 ' + q.slice(0, 140)), props: { open: true } });
    t.children = Cu.md.toBlocks(withTitles(m));
    ed.insertAt(ed.blocks.length, [t]);
    L().toast('Respuesta añadida al final de la página', { action: { label: 'Deshacer', fn: () => ed.undo() } });
  }

  /* ---------- Enviar ---------- */
  const STUDY_RE = /\b(haz|hazme|crea|créame|creame|genera|prepara|ponme|quiero)\b.{0,30}\b(test|tipo test|examen|quiz|tarjetas|flashcards|fichas)\b/i;
  async function submit() {
    const text = C.input.value.trim(); if (!text || C.busy) return;
    C.input.value = ''; autosize();
    C.messages.push({ role: 'user', content: text });
    if (!C.title) C.title = text.slice(0, 80);
    // «Hazme un test» / «Crea tarjetas» → modo estudio con el mismo alcance
    const sm = text.match(STUDY_RE);
    if (sm) {
      const kind = /tarjetas|flashcards|fichas/i.test(sm[2]) ? 'cards' : 'quiz';
      C.messages.push({ role: 'assistant', content: kind === 'quiz' ? 'Te preparo un test con estos apuntes.' : 'Te preparo tarjetas de estudio con estos apuntes.', action: { label: kind === 'quiz' ? 'Crear el test' : 'Crear las tarjetas', fn: () => Cu.study.create({ scope: C.scope, kind }) } });
      paintMsgs(); save(); Cu.study.create({ scope: C.scope, kind }); return;
    }
    const msg = { role: 'assistant', content: '', streaming: true };
    C.messages.push(msg); C.busy = true; C.ctl = new AbortController(); paintMsgs();
    try {
      const history = C.messages.slice(0, -2).filter((m) => !m.error && !m.action && m.content).map((m) => ({ role: m.role, content: m.role === 'assistant' ? plainWithTitles(m) : m.content }));
      const ctx = await Cu.ctx.build(C.scope, { question: [text, ...history.filter((m) => m.role === 'user').slice(-2).map((m) => m.content)].join(' '), current: Cu.app.route.page });
      if (!ctx.list.length) { msg.content = 'No hay apuntes en este alcance todavía. Elige otro arriba o escribe algo primero.'; }
      else {
        msg.refs = ctx.refs;
        const p = Cu.prompts.chat({ ctx: ctx.text, scopeLabel: ctx.scopeLabel, history, question: text });
        const r = await Cu.ai.run(p, { signal: C.ctl.signal, fresh: true, onText: (t) => { msg.content = t; paintLast(); } });
        msg.content = r.text;
        if (ctx.omitted) msg.content += `\n\n*(He leído las ${ctx.list.length} páginas más relacionadas con tu pregunta de ${ctx.total}.)*`;
      }
    } catch (e) {
      if (e.code === 'cancelled') { msg.content = (e.partial || msg.content || '') + (msg.content ? '\n\n*(Detenido)*' : '*(Detenido)*'); }
      else { msg.error = e.msg || Cu.ai.explain(e); if (!msg.content) msg.content = ''; }
    }
    msg.streaming = false; C.busy = false; C.ctl = null;
    if (!msg.content && msg.error) { /* solo el error */ }
    paintMsgs(); save();
  }
  function paintLast() {
    const last = C.msgs && C.msgs.lastElementChild; const m = C.messages[C.messages.length - 1];
    if (!last || !m) return; last.replaceWith(msgEl(m)); C.msgs.scrollTop = C.msgs.scrollHeight;
  }

  /* ---------- Abrir ---------- */
  function ask(scope) {
    if (scope && C.messages.length && !sameScope(scope, C.scope)) { save(); reset(scope); }
    else if (scope && !C.messages.length) C.scope = scope;
    if (layout() === 'desktop' && Cu.app.route.page) Cu.views.openPanel('chat');
    else Cu.app.navigate('ia');
    setTimeout(() => C.input && !isTouch() && C.input.focus(), 120);
  }

  Cu.chat = { el, ask, defaultScope };
})();
