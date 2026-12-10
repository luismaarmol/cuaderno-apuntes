/* Enlaces entre páginas: autocompletado al escribir [[, títulos siempre al día,
   enlaces rotos, extracción de enlaces salientes y panel de enlaces (entrantes y salientes). */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, esc, norm } = Cu.util;
  const R = () => Cu.rt;
  const st = () => Cu.store;
  const RE = /href="#p-([a-z0-9]+)"/g;

  /** Ids de las páginas a las que enlazan unos bloques */
  function extract(blocks) {
    const out = new Set();
    const scan = (html) => { if (!html) return; let m; RE.lastIndex = 0; while ((m = RE.exec(html))) out.add(m[1]); };
    const walk = (arr) => arr.forEach((b) => { scan(b.text); if (b.props) { scan(b.props.caption); if (b.props.rows) b.props.rows.forEach((r) => r.forEach(scan)); } if (b.children) walk(b.children); });
    walk(blocks || []);
    return [...out].sort();
  }

  /** Id de página de un enlace interno: «#p-<id>» sigue el título; «#p-<id>-t» conserva su propio texto */
  const idOf = (href) => (String(href || '').match(/^#p-([a-z0-9]+)/) || [])[1] || null;
  /** Pone el título actual en cada enlace interno y marca los rotos (solo visual) */
  function refresh(root) {
    root.querySelectorAll('a[href^="#p-"]').forEach((a) => {
      const href = a.getAttribute('href'); const id = idOf(href); const p = st().page(id);
      if (p && !p.deletedAt) { const t = p.title || 'Sin título'; if (!href.endsWith('-t') && a.textContent !== t) a.textContent = t; a.removeAttribute('data-broken'); a.title = 'Ir a «' + t + '»'; }
      else { a.setAttribute('data-broken', ''); a.title = p ? 'Esta página está en la papelera' : 'Esta página ya no existe'; }
    });
  }

  /* ---------- Autocompletado [[ ---------- */
  function matchPages(q, exclude) {
    const n = norm(q).trim();
    const pages = st().livePages().filter((p) => p.id !== exclude);
    if (!n) return st().recents(8).filter((p) => p.id !== exclude).concat(pages.sort((a, b) => b.updatedAt - a.updatedAt)).filter((p, i, a) => a.indexOf(p) === i).slice(0, 8);
    return pages.map((p) => { const t = norm(p.title || 'sin titulo'); return [t.startsWith(n) ? 0 : t.includes(n) ? 1 : n.split(/\s+/).every((w) => t.includes(w)) ? 2 : -1, p]; })
      .filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0] || b[1].updatedAt - a[1].updatedAt).slice(0, 8).map(([, p]) => p);
  }
  function open(ed, id, field) {
    const cr = R().getCaret(field); if (!cr) return;
    const start = cr.start - 2;
    const list = h('div', { role: 'listbox', 'aria-label': 'Enlazar a una página' });
    let items = [], idx = 0, closed = false, query = '';
    const anchor = R().caretRect();
    const pop = Cu.layers.popover(list, anchor ? { left: anchor.left, right: anchor.left, top: anchor.top, bottom: anchor.bottom, width: 0, height: 0 } : field,
      { restoreFocus: false, prefer: document.querySelector('.app.kb-open') ? 'above' : 'below', onClose: () => { closed = true; ed.linkSug = null; } });
    pop.el.style.width = '320px';
    const draw = () => {
      list.replaceChildren(h('div', { class: 'mh', text: query ? 'Enlazar a…' : 'Escribe para buscar una página' }));
      items.forEach((it, i) => {
        const p = it.page; const s = p && p.subjectId && st().subject(p.subjectId);
        const b = h('button', { type: 'button', class: 'mi' + (i === idx ? ' active' : ''), role: 'option', 'aria-selected': String(i === idx) },
          h('span', { style: { width: '20px', textAlign: 'center' }, html: it.create ? Cu.icon('plus') : p.icon ? esc(p.icon) : Cu.icon('page') }),
          h('span', { class: 'lbl', text: it.create ? `Crear página «${query}»` : p.title || 'Sin título' }),
          !it.create && s ? h('span', { class: 'hint', text: s.name }) : null);
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => pick(it));
        list.append(b);
      });
      pop.reposition();
      list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
    };
    const api = {
      update() {
        if (closed) return;
        const c = R().getCaret(field); const txt = field.textContent;
        if (!c || c.start < start + 2 || txt.slice(start, start + 2) !== '[[') return api.close();
        query = txt.slice(start + 2, c.start);
        if (query.endsWith(']]') || query.length > 60 || query.includes('\n')) return api.close();
        items = matchPages(query, ed.pageId).map((page) => ({ page }));
        if (query.trim()) items.push({ create: true });
        idx = Math.min(idx, items.length - 1); if (idx < 0) idx = 0;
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
    function pick(it) {
      let page = it.page;
      if (it.create) {
        const cur = st().page(ed.pageId);
        page = st().createPage({ subjectId: cur ? cur.subjectId : null, title: query.trim() });
        Cu.layers.toast(`Página «${page.title}» creada`, { ms: 2500 });
      }
      const c = R().getCaret(field); api.close();
      R().setCaret(field, start, c ? c.start : start + 2 + query.length);
      document.execCommand('insertHTML', false, `<a href="#p-${page.id}">${esc(page.title || 'Sin título')}</a> `);
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertLink' }));
    }
    ed.linkSug = api; api.update();
  }
  /** Inserta «[[» donde está el cursor (botón de la barra del teclado o menú) para abrir el buscador */
  function start(ed) {
    let f = document.activeElement && document.activeElement.closest && document.activeElement.closest('#editor [data-f="text"]');
    if (!f) { const id = ed.currentId(); const c = id && ed.find(id); if (c && Cu.schema.TEXT_TYPES.has(c.b.type)) { ed.focus(id, 'end'); f = ed.navOf(id); } else { ed.beforeOp(); const nb = ed.insert(Cu.schema.newBlock('p'), { afterId: id })[0]; f = ed.navOf(nb.id); } }
    if (!f) return;
    const cr = R().getCaret(f); const before = cr ? f.textContent.slice(0, cr.start) : '';
    document.execCommand('insertText', false, before && !/\s$/.test(before) ? ' [[' : '[[');
  }

  /* ---------- Enlaces de una página: entrantes y salientes ---------- */
  function backlinks(id) { return st().livePages().filter((p) => p.id !== id && p.links.includes(id)).sort((a, b) => b.updatedAt - a.updatedAt); }
  function outgoing(id) { const p = st().page(id); return p ? p.links.map((x) => st().page(x)).filter((x) => x && !x.deletedAt) : []; }
  function panel(id, { onGo } = {}) {
    const wrap = h('div', { class: 'links-panel' });
    const back = backlinks(id), out = outgoing(id);
    const row = (p, ctxEl) => {
      const b = h('button', { type: 'button', class: 'link-row' },
        h('span', { class: 'emo', html: p.icon ? esc(p.icon) : Cu.icon('page', 'ic-sm') }),
        h('span', { class: 'grow' }, h('span', { class: 't', text: p.title || 'Sin título' }), ctxEl || null));
      b.addEventListener('click', () => { onGo && onGo(); Cu.app.navigate('p-' + p.id); });
      return b;
    };
    wrap.append(h('div', { class: 'mh', text: `Enlazan aquí (${back.length})` }));
    if (!back.length) wrap.append(h('p', { class: 'soon', text: 'Ninguna página enlaza todavía a esta. Escribe [[ en otra página para enlazarla.' }));
    back.forEach((p) => { const ctx = h('span', { class: 'ctx' }); wrap.append(row(p, ctx)); fillContext(p.id, id, ctx); });
    wrap.append(h('div', { class: 'mh', style: { marginTop: '16px' }, text: `Esta página enlaza a (${out.length})` }));
    if (!out.length) wrap.append(h('p', { class: 'soon', text: 'Escribe [[ en el texto para enlazar otra página.' }));
    out.forEach((p) => wrap.append(row(p)));
    const gbtn = h('button', { type: 'button', class: 'btn btn-outline btn-sm', style: { marginTop: '10px' }, html: Cu.icon('graph', 'ic-sm') + 'Ver en el grafo' });
    gbtn.addEventListener('click', () => { onGo && onGo(); Cu.graph.focus(id); }); wrap.append(gbtn);
    // Sugerencias de la IA
    if (st().state.offline || (Cu.env && Cu.env.local)) return wrap;
    const sug = h('div', { class: 'link-sugs', 'data-page': id });
    const btn = h('button', { type: 'button', class: 'btn btn-outline btn-block', html: Cu.icon('sparkles', 'ic-sm') + 'Sugerir páginas relacionadas' });
    btn.addEventListener('click', () => suggest(id));
    paintBox(id, sug);
    wrap.append(h('div', { class: 'mh', style: { marginTop: '16px' }, text: 'Sugerencias de conexión' }), h('p', { class: 'ai-note', text: 'La IA lee esta página y propone otras de tus apuntes con las que tiene sentido enlazarla. Tú decides.' }), btn, sug);
    return wrap;
  }

  /* ---------- Sugerir conexiones con IA ---------- */
  const STOPW = new Set('de la el en y a los las del que por con para una un es se lo al como mas o su sus le ya pero sin sobre entre cuando muy tambien hay son esta este esto eso cual donde quien porque'.split(' '));
  // Las sugerencias sobreviven a que el panel se vuelva a pintar
  let SUG = { pageId: null, busy: false, items: null, error: null };
  const boxes = (id) => document.querySelectorAll(`.link-sugs[data-page="${CSS.escape(id)}"]`);
  function paintBox(id, box) {
    if (SUG.pageId !== id) { box.replaceChildren(); return; }
    if (SUG.busy) box.replaceChildren(h('div', { class: 'ai-status' }, h('span', { class: 'spin' }), h('span', { text: 'Buscando relaciones…' })));
    else if (SUG.error) box.replaceChildren(h('div', { class: 'ai-err', role: 'alert' }, h('span', { html: Cu.icon('alert', 'ic-sm') }), h('span', { text: SUG.error })));
    else if (SUG.items) paintSug(id, box, SUG.items);
  }
  const paintAll = (id) => boxes(id).forEach((b) => paintBox(id, b));
  async function suggest(id) {
    if (SUG.busy) return;
    const ed = Cu.app.editor && Cu.app.editor.pageId === id ? Cu.app.editor : null;
    SUG = { pageId: id, busy: true, items: null, error: null }; paintAll(id);
    try {
      await Cu.search.ensure().catch(() => {});
      const me = st().page(id);
      const myText = ed ? Cu.md.fromBlocks(ed.cleanBlocks()) : (Cu.search.textOf(id) || []).join('\n');
      if (!myText.trim()) throw { msg: 'Escribe algo en la página primero.' };
      // términos más frecuentes de esta página para preseleccionar candidatas
      const freq = new Map(); Cu.util.norm(me.title + ' ' + me.title + ' ' + myText).split(/[^a-z0-9ñ]+/).forEach((w) => { if (w.length > 3 && !STOPW.has(w)) freq.set(w, (freq.get(w) || 0) + 1); });
      const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([w]) => w);
      const cands = st().livePages().filter((p) => p.id !== id && !me.links.includes(p.id) && !st().isDismissed(id, p.id)).map((p) => {
        const t = Cu.util.norm(p.title + ' ' + p.tags.join(' ') + ' ' + (Cu.search.textOf(p.id) || [p.excerpt]).join(' ').slice(0, 4000));
        return { p, s: top.reduce((a, w) => a + (t.includes(w) ? 1 : 0), 0) + (p.subjectId && p.subjectId === me.subjectId ? 1 : 0) };
      }).sort((a, b) => b.s - a.s).slice(0, 30);
      if (!cands.length) throw { msg: 'No hay otras páginas que no estén ya enlazadas.' };
      const refs = {}; const lines = cands.map(({ p }, i) => { refs['C' + (i + 1)] = p.id; const s = p.subjectId && st().subject(p.subjectId); return `[C${i + 1}] ${p.title || 'Sin título'}${s ? ' (' + s.name + ')' : ''} — ${(Cu.search.textOf(p.id) || [p.excerpt]).join(' ').replace(/\s+/g, ' ').slice(0, 260)}`; });
      const res = await Cu.ai.run(Cu.prompts.connections({ page: '# ' + (me.title || '') + '\n' + myText, candidates: lines.join('\n') }), {
        validate: (v) => { const arr = v && Array.isArray(v.links) ? v.links : Array.isArray(v) ? v : null; if (!arr) return null; return arr.map((x) => ({ pageId: refs[String((x && x.page) || '').replace(/[\[\]]/g, '')], reason: String((x && x.reason) || '').slice(0, 200), anchor: String((x && x.anchor) || '').trim().slice(0, 80) })).filter((x) => x.pageId).slice(0, 6); },
      });
      SUG.items = res;
    } catch (e) { SUG.error = e.msg || Cu.ai.explain(e); }
    SUG.busy = false; paintAll(id);
  }
  function paintSug(id, box, items) {
    if (!items.length) { box.replaceChildren(h('p', { class: 'soon', text: 'No quedan sugerencias. Pulsa el botón otra vez cuando tengas más apuntes.' })); return; }
    box.replaceChildren(...items.map((it) => {
      const p = st().page(it.pageId);
      const ok = h('button', { type: 'button', class: 'btn btn-primary', text: 'Enlazar' });
      const no = h('button', { type: 'button', class: 'btn', text: 'Descartar' });
      const row = h('div', { class: 'sug' }, h('div', { class: 't' }, h('span', { text: (p.icon || '📄') + ' ' }), h('span', { text: p.title || 'Sin título' })), h('div', { class: 'ctx', text: it.reason }), it.anchor ? h('div', { class: 'ctx', text: 'Donde: «' + it.anchor + '»' }) : null, h('div', { class: 'row' }, ok, no));
      const drop = () => { SUG.items = SUG.items.filter((x) => x !== it); paintAll(id); };
      ok.addEventListener('click', () => { if (accept(id, it)) drop(); });
      no.addEventListener('click', () => { st().dismissLink(id, it.pageId); drop(); });
      return row;
    }));
  }
  /** Enlaza en la frase indicada; si no la encuentra, añade «Relacionado: …» al final */
  function accept(id, it) {
    const ed = Cu.app.editor; if (!ed || ed.pageId !== id) { Cu.layers.toast('Abre la página para enlazarla.', { err: true }); return false; }
    const p = st().page(it.pageId); const title = p.title || 'Sin título';
    const target = it.anchor && Cu.search.normChars(it.anchor);
    if (target) {
      for (const f of ed.el.querySelectorAll('[data-f="text"]')) {
        const walker = document.createTreeWalker(f, NodeFilter.SHOW_TEXT); let n;
        while ((n = walker.nextNode())) {
          if (n.parentElement.closest('a, code')) continue;
          const i = Cu.search.normChars(n.data).indexOf(target); if (i < 0) continue;
          ed.beforeOp();
          const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + it.anchor.length);
          const a = document.createElement('a'); a.setAttribute('href', '#p-' + p.id + '-t'); r.surroundContents(a); // -t: conserva el texto de la frase
          f.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertLink' })); ed.commit(); refresh(f);
          ed.flash(f.dataset.bid); Cu.layers.toast('Enlazado en «' + it.anchor + '»', { ms: 2500 });
          return true;
        }
      }
    }
    const last = ed.blocks[ed.blocks.length - 1];
    const link = `<a href="#p-${p.id}">${esc(title)}</a>`;
    if (last && last.type === 'p' && /^Relacionado:/.test(Cu.rt.plain(last.text))) { ed.beforeOp(); last.text = Cu.rt.sanitize(last.text) + ', ' + link; ed.render(); ed.changed('op'); }
    else ed.insertAt(ed.blocks.length, [Cu.schema.newBlock('p', { text: '<b>Relacionado:</b> ' + link })]);
    Cu.layers.toast('Añadido en «Relacionado» al final de la página', { ms: 2500 });
    return true;
  }
  /** Frase de la otra página donde aparece el enlace */
  async function fillContext(fromId, toId, el) {
    try {
      const c = await st().loadContent(fromId);
      let found = '';
      const scan = (html) => { if (found || !html || !html.includes('#p-' + toId)) return; found = R().plain(html).trim(); };
      const walk = (arr) => arr.forEach((b) => { scan(b.text); if (b.props) { scan(b.props.caption); (b.props.rows || []).forEach((r) => r.forEach(scan)); } if (b.children) walk(b.children); });
      walk(c.blocks);
      if (found) el.textContent = found.length > 140 ? found.slice(0, 137) + '…' : found;
    } catch (e) {}
  }

  Cu.links = { idOf, extract, refresh, open, start, backlinks, outgoing, panel };
})();
