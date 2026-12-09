/* Modo estudio: tarjetas (flashcards) con repaso espaciado y tests de opción múltiple,
   generados con IA a partir de una página, un proyecto o todos los apuntes, cuando tú los pides.
   Se guardan en la colección «decks» y recuerdan qué fallas. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, esc, uid, isTouch, layout, fmtRel, fmtDate } = Cu.util;
  const L = () => Cu.layers;
  const st = () => Cu.store;
  const DAY = 864e5;

  const D = { decks: null, loading: null };
  async function load() {
    if (D.decks) return D.decks;
    if (D.loading) return D.loading;
    D.loading = (async () => {
      const out = []; let after = '';
      for (let i = 0; i < 50; i++) { const ds = await Cu.db.getAfter('decks', after, 100); ds.forEach((d) => out.push(norm(d.data()))); if (ds.length < 100) break; after = ds[ds.length - 1].id; }
      D.decks = out.sort((a, b) => b.updatedAt - a.updatedAt); return D.decks;
    })().catch((e) => { D.loading = null; throw e; });
    return D.loading;
  }
  function norm(d) { d.items = Array.isArray(d.items) ? d.items : []; d.stats = d.stats || {}; d.kind = d.kind === 'quiz' ? 'quiz' : 'cards'; return d; }
  const saveSoon = new Map();
  function save(deck) {
    deck.updatedAt = Date.now();
    clearTimeout(saveSoon.get(deck.id));
    saveSoon.set(deck.id, setTimeout(() => Cu.db.write('decks', deck.id, 'set', deck).catch(() => L().toast('No se ha podido guardar tu progreso de estudio.', { err: true })), 400));
  }

  /* ---------- Repaso espaciado (SM-2 simplificado) ---------- */
  function schedule(c, g) { // g: 0 otra vez, 1 difícil, 2 bien, 3 fácil
    const ease = c.ease || 2.5, ivl = c.ivl || 0, reps = c.reps || 0;
    const o = { ...c };
    if (g === 0) { o.ivl = 0; o.ease = Math.max(1.3, ease - 0.2); o.lapses = (c.lapses || 0) + 1; o.reps = 0; o.due = Date.now() + 10 * 60e3; o.lastWrong = true; return o; }
    if (g === 1) { o.ivl = Math.max(1, Math.round((ivl || 1) * 1.2)); o.ease = Math.max(1.3, ease - 0.15); }
    if (g === 2) { o.ivl = reps === 0 ? 1 : reps === 1 ? 3 : Math.round(ivl * ease); }
    if (g === 3) { o.ivl = reps === 0 ? 3 : Math.round(Math.max(1, ivl) * ease * 1.3) + 1; o.ease = ease + 0.15; }
    o.reps = reps + 1; o.due = Date.now() + o.ivl * DAY; o.lastWrong = false;
    return o;
  }
  const ivlLabel = (c, g) => { const n = schedule(c, g); return g === 0 ? '<10 min' : n.ivl === 1 ? '1 día' : n.ivl < 30 ? n.ivl + ' días' : Math.round(n.ivl / 30) + ' mes' + (n.ivl >= 60 ? 'es' : ''); };
  const dueCards = (d) => d.items.filter((c) => !c.due || c.due <= Date.now());

  /* ---------- Validación de lo que devuelve la IA ---------- */
  function validCards(v, refs) {
    const arr = v && Array.isArray(v.cards) ? v.cards : Array.isArray(v) ? v : null; if (!arr) return null;
    const seen = new Set(); const out = [];
    for (const c of arr.slice(0, 60)) {
      if (!c || typeof c !== 'object') continue;
      const front = String(c.front ?? '').trim().slice(0, 300), back = String(c.back ?? '').trim().slice(0, 700);
      if (!front || !back || seen.has(front.toLowerCase())) continue;
      seen.add(front.toLowerCase()); out.push({ id: uid(8), front, back, page: refs[String(c.page || '').replace(/[\[\]]/g, '')] || null, due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0 });
    }
    return out.length >= 2 ? out : null;
  }
  function validQuiz(v, refs) {
    const arr = v && Array.isArray(v.questions) ? v.questions : Array.isArray(v) ? v : null; if (!arr) return null;
    const out = [];
    for (const q of arr.slice(0, 40)) {
      if (!q || typeof q !== 'object' || !Array.isArray(q.options)) continue;
      const text = String(q.q ?? q.question ?? '').trim().slice(0, 400);
      const options = q.options.map((o) => String(o ?? '').trim().slice(0, 240)).filter(Boolean);
      const ans = Number(q.answer);
      if (!text || options.length < 3 || options.length > 5 || new Set(options.map((o) => o.toLowerCase())).size !== options.length || !Number.isInteger(ans) || ans < 0 || ans >= options.length) continue;
      out.push({ id: uid(8), q: text, options, answer: ans, explanation: String(q.explanation ?? '').trim().slice(0, 500), page: refs[String(q.page || '').replace(/[\[\]]/g, '')] || null, right: 0, wrong: 0, lastWrong: false });
    }
    return out.length >= 2 ? out : null;
  }

  /* ---------- Crear (desde la pantalla Estudiar, el chat, una página o un proyecto) ---------- */
  function scopeOptions(current) {
    const opts = []; const pg = Cu.app.route.page && st().page(Cu.app.route.page);
    if (pg) opts.push(['page:' + pg.id, 'Esta página: ' + (pg.title || 'Sin título')]);
    if (current && current.type === 'page' && (!pg || pg.id !== current.id) && st().page(current.id)) opts.push(['page:' + current.id, 'Página: ' + (st().page(current.id).title || 'Sin título')]);
    st().subjectsSorted().forEach((s) => opts.push(['subject:' + s.id, 'Proyecto: ' + s.name]));
    opts.push(['all', 'Todos mis apuntes']);
    return opts;
  }
  const key = (s) => (s.type === 'all' ? 'all' : s.type + ':' + s.id);
  const parse = (k) => (k === 'all' ? { type: 'all' } : { type: k.split(':')[0], id: k.split(':')[1] });

  function create({ scope, kind = 'cards' } = {}) {
    scope = scope || Cu.chat.defaultScope();
    const sel = h('select', { class: 'select', 'aria-label': 'De qué apuntes', id: 'st-src' }, scopeOptions(scope).map(([v, l]) => h('option', { value: v, text: l, selected: v === key(scope) })));
    const state = { kind, n: kind === 'quiz' ? 10 : 15 };
    const seg = (opts, cur, pick, label) => { const s = h('div', { class: 'seg', role: 'group', 'aria-label': label }); opts.forEach(([v, l]) => { const b = h('button', { type: 'button', 'aria-pressed': String(cur() === v), text: l }); b.addEventListener('click', () => { pick(v); s.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }); s.append(b); }); return s; };
    const nSeg = h('div');
    const drawN = () => nSeg.replaceChildren(seg(state.kind === 'quiz' ? [[5, '5'], [10, '10'], [20, '20']] : [[10, '10'], [15, '15'], [25, '25']], () => state.n, (v) => { state.n = v; }, 'Cantidad'));
    drawN();
    const kindSeg = seg([['cards', 'Tarjetas'], ['quiz', 'Test']], () => state.kind, (v) => { state.kind = v; state.n = v === 'quiz' ? 10 : 15; drawN(); }, 'Tipo');
    const go = h('button', { type: 'button', class: 'btn btn-primary btn-block', html: Cu.icon('sparkles', 'ic-sm') + 'Generar' });
    const out = h('div', { class: 'ai-out' });
    const body = h('div', { class: 'ai-body st-create' },
      h('label', { class: 'label', for: 'st-src', text: 'De qué apuntes' }), sel,
      h('div', { class: 'label', text: 'Tipo' }), kindSeg,
      h('div', { class: 'label', text: 'Cuántas' }), nSeg,
      h('p', { class: 'ai-note', text: 'Tarjetas: pregunta por delante y respuesta por detrás; te las vuelvo a enseñar según lo bien que las sepas. Test: 4 opciones con explicación.' }),
      go, out);
    const api = L().panel({ title: 'Estudiar con IA', body, tall: false, anchor: null });
    let ctl = null;
    go.addEventListener('click', async () => {
      if (ctl) { ctl.abort(); return; }
      ctl = new AbortController(); go.innerHTML = Cu.icon('stop', 'ic-sm') + 'Parar';
      out.replaceChildren(h('div', { class: 'ai-status' }, h('span', { class: 'spin' }), h('span', { text: state.kind === 'quiz' ? 'Preparando el test…' : 'Preparando las tarjetas…' })));
      try {
        const sc = parse(sel.value);
        const deck = await generate({ scope: sc, kind: state.kind, n: state.n, signal: ctl.signal });
        api.close(); L().toast(`${deck.items.length} ${deck.kind === 'quiz' ? 'preguntas listas' : 'tarjetas listas'}`, { ms: 2500 });
        Cu.app.navigate('estudiar'); setTimeout(() => (deck.kind === 'quiz' ? runQuiz(deck) : review(deck)), 80);
      } catch (e) {
        if (e.code !== 'cancelled') out.replaceChildren(h('div', { class: 'ai-err', role: 'alert' }, h('span', { html: Cu.icon('alert', 'ic-sm') }), h('span', { text: e.msg || Cu.ai.explain(e) })));
        else out.replaceChildren();
      }
      ctl = null; go.innerHTML = Cu.icon('sparkles', 'ic-sm') + 'Generar';
    });
  }
  async function generate({ scope, kind, n, signal, deck = null }) {
    const ctx = await Cu.ctx.build(scope, { budget: 50000, perPage: 12000, current: scope.type === 'page' ? scope.id : null });
    if (!ctx.list.length) throw { code: 'empty', msg: 'No hay apuntes en ese alcance todavía.' };
    const avoid = deck ? deck.items.map((x) => x.front || x.q) : [];
    const p = kind === 'quiz' ? Cu.prompts.quiz({ ctx: ctx.text, n, avoid }) : Cu.prompts.flashcards({ ctx: ctx.text, n, avoid });
    const items = await Cu.ai.run(p, { signal, fresh: true, validate: (v) => (kind === 'quiz' ? validQuiz(v, ctx.refs) : validCards(v, ctx.refs)) });
    await load();
    if (deck) { deck.items.push(...items); save(deck); return deck; }
    const label = scope.type === 'page' ? (st().page(scope.id) || {}).title || 'Página' : scope.type === 'subject' ? (st().subject(scope.id) || {}).name || 'Proyecto' : 'Todos mis apuntes';
    const d = norm({ id: uid(10), title: (kind === 'quiz' ? 'Test · ' : 'Tarjetas · ') + label, kind, scope, items, stats: {}, createdAt: Date.now(), updatedAt: Date.now() });
    D.decks.unshift(d); save(d);
    return d;
  }

  /* ---------- Pantalla «Estudiar» ---------- */
  function hubHeader() { return Cu.views.aiTabs('estudiar'); }
  async function renderHub() {
    Cu.views.topbarSimple('Estudiar');
    const view = document.getElementById('view');
    const list = h('div', { class: 'nlist' }, h('div', { class: 'row muted', style: { padding: '12px 4px' } }, h('span', { class: 'spin' }), 'Cargando…'));
    const nc = h('button', { type: 'button', class: 'btn btn-primary', html: Cu.icon('plus', 'ic-sm') + 'Crear tarjetas' }); nc.addEventListener('click', () => create({ kind: 'cards' }));
    const nq = h('button', { type: 'button', class: 'btn btn-outline', html: Cu.icon('todo', 'ic-sm') + 'Crear test' }); nq.addEventListener('click', () => create({ kind: 'quiz' }));
    view.replaceChildren(h('div', { class: 'screen' }, hubHeader(), h('h1', { class: 'screen-title', text: 'Estudiar' }),
      h('p', { class: 'screen-sub', text: 'Tarjetas y tests hechos con tus apuntes. Te repito más lo que fallas.' }), h('div', { class: 'row', style: { flexWrap: 'wrap' } }, nc, nq), h('section', { class: 'sec' }, list)));
    let decks;
    try { decks = await load(); } catch (e) { list.replaceChildren(h('div', { class: 'ai-err' }, Cu.db.explain(e).msg)); return; }
    if (!document.body.contains(list)) return;
    if (!decks.length) { list.replaceChildren(h('div', { class: 'empty' }, h('div', { html: '<span style="font-size:40px">🃏</span>' }), h('h3', { text: 'Aún no tienes tarjetas ni tests' }), h('p', { text: 'Créalos aquí, desde una página (menú ⋯ → Estudiar esta página) o pidiéndoselo al chat: «hazme un test».' }))); return; }
    list.replaceChildren(...decks.map(deckRow));
  }
  function deckRow(d) {
    const due = d.kind === 'cards' ? dueCards(d).length : 0;
    const failed = d.kind === 'quiz' ? d.items.filter((q) => q.lastWrong).length : 0;
    const meta = d.kind === 'cards' ? `${d.items.length} tarjetas · ${due ? due + ' para repasar hoy' : 'al día'}` : `${d.items.length} preguntas${d.stats.last != null ? ` · última nota ${d.stats.last}/${d.stats.lastN}` : ''}${failed ? ` · ${failed} falladas` : ''}`;
    const go = h('button', { type: 'button', class: 'btn ' + ((d.kind === 'cards' && due) || d.kind === 'quiz' ? 'btn-primary' : 'btn-outline'), text: d.kind === 'quiz' ? 'Hacer test' : due ? 'Repasar' : 'Repasar igual' });
    go.addEventListener('click', () => (d.kind === 'quiz' ? runQuiz(d) : review(d, { all: !due })));
    const more = Cu.ibtn('more', 'Opciones de «' + d.title + '»'); more.addEventListener('click', () => deckMenu(d, more));
    return h('div', { class: 'trow' }, h('span', { class: 'emo', text: d.kind === 'quiz' ? '📝' : '🃏' }), h('span', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 't', text: d.title }), h('div', { class: 'm', text: meta + ' · ' + fmtRel(d.updatedAt) })), go, more);
  }
  function deckMenu(d, anchor) {
    L().menu([
      { label: 'Ver y editar', icon: 'edit', onClick: () => manage(d) },
      { label: d.kind === 'quiz' ? 'Generar más preguntas' : 'Generar más tarjetas', icon: 'sparkles', onClick: () => more(d) },
      d.kind === 'quiz' && d.items.some((q) => q.lastWrong) ? { label: 'Repetir solo las falladas', icon: 'refresh', onClick: () => runQuiz(d, { onlyFailed: true }) } : null,
      { label: 'Renombrar', icon: 'edit', onClick: async () => { const v = await L().prompt({ title: 'Renombrar', label: 'Nombre', value: d.title }); if (v && v.trim()) { d.title = v.trim(); save(d); renderHub(); } } },
      'sep',
      { label: 'Eliminar', icon: 'trash', danger: true, onClick: async () => { if (!(await L().confirm({ title: `¿Eliminar «${d.title}»?`, msg: 'Se borrarán las tarjetas o preguntas y tu progreso. No se puede deshacer.', ok: 'Eliminar', danger: true }))) return; D.decks = D.decks.filter((x) => x !== d); Cu.db.write('decks', d.id, 'delete').catch(() => {}); renderHub(); } },
    ].filter(Boolean), anchor, { title: d.title });
  }
  async function more(d) {
    const t = L().toast('Generando más…', { ms: 120000 });
    try { const before = d.items.length; await generate({ scope: d.scope || { type: 'all' }, kind: d.kind, n: d.kind === 'quiz' ? 10 : 15, deck: d }); t.remove(); L().toast(`${d.items.length - before} nuevas añadidas`); renderHub(); }
    catch (e) { t.remove(); if (e.code !== 'cancelled') L().toast(e.msg || Cu.ai.explain(e), { err: true }); }
  }

  /* ---------- Ver y editar un mazo ---------- */
  function manage(d) {
    const view = document.getElementById('view'); Cu.views.topbarSimple(d.title, () => renderHub());
    const list = h('div', { class: 'st-manage' });
    const draw = () => list.replaceChildren(...d.items.map((it, i) => {
      const del = Cu.ibtn('trash', 'Eliminar', { class: 'danger-ib' }); del.addEventListener('click', () => { d.items.splice(i, 1); save(d); draw(); });
      const ed = Cu.ibtn('edit', 'Editar'); ed.addEventListener('click', async () => {
        if (d.kind === 'cards') { const f = await L().prompt({ title: 'Pregunta', label: 'Anverso', value: it.front }); if (f == null) return; const b = await L().prompt({ title: 'Respuesta', label: 'Reverso', value: it.back }); if (b == null) return; it.front = f.trim() || it.front; it.back = b.trim() || it.back; }
        else { const q = await L().prompt({ title: 'Pregunta', label: 'Enunciado', value: it.q }); if (q == null) return; it.q = q.trim() || it.q; }
        save(d); draw();
      });
      const page = it.page && st().page(it.page);
      return h('div', { class: 'st-item' }, h('div', { class: 'grow' },
        h('div', { class: 't', text: (i + 1) + '. ' + (it.front || it.q) }),
        h('div', { class: 'm', text: d.kind === 'cards' ? it.back : '✔ ' + it.options[it.answer] }),
        h('div', { class: 'm2', text: [page ? '📄 ' + (page.title || 'Sin título') : '', d.kind === 'cards' ? (it.reps ? 'próximo repaso ' + (it.due > Date.now() ? fmtDate(it.due) : 'hoy') : 'nueva') : (it.right + it.wrong ? `${it.right}✓ ${it.wrong}✗` : 'sin responder')].filter(Boolean).join(' · ') })), ed, del);
    }));
    draw();
    view.replaceChildren(h('div', { class: 'screen' }, h('h1', { class: 'screen-title', text: d.title }), h('p', { class: 'screen-sub', text: `${d.items.length} ${d.kind === 'quiz' ? 'preguntas' : 'tarjetas'}` }), list));
  }

  /* ---------- Repasar tarjetas ---------- */
  function review(d, { all = false } = {}) {
    const view = document.getElementById('view'); Cu.views.topbarSimple(d.title, () => renderHub());
    let queue = (all ? d.items.slice() : dueCards(d)).sort((a, b) => (a.due || 0) - (b.due || 0)).slice(0, 40);
    const stats = { seen: 0, again: 0 };
    if (!queue.length) {
      const next = d.items.reduce((m, c) => Math.min(m, c.due || Infinity), Infinity);
      const b = h('button', { type: 'button', class: 'btn btn-primary', text: 'Repasar todas igualmente' }); b.addEventListener('click', () => review(d, { all: true }));
      const back = h('button', { type: 'button', class: 'btn btn-outline', text: 'Volver' }); back.addEventListener('click', renderHub);
      view.replaceChildren(h('div', { class: 'screen' }, h('div', { class: 'empty' }, h('div', { html: '<span style="font-size:40px">✅</span>' }), h('h3', { text: '¡Al día!' }), h('p', { text: next < Infinity ? 'Tu próximo repaso es el ' + fmtDate(next) + '.' : 'No hay tarjetas.' }), h('div', { class: 'row' }, b, back))));
      return;
    }
    let cur = null, flipped = false; const total = queue.length;
    const stage = h('div', { class: 'st-stage' });
    const wrap = h('div', { class: 'screen st-screen' }, stage);
    view.replaceChildren(wrap); view.scrollTop = 0;
    const onKey = (e) => {
      if (!document.body.contains(stage)) { document.removeEventListener('keydown', onKey); return; }
      if (e.target.closest && e.target.closest('input,textarea,[contenteditable]')) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!flipped) flip(); }
      else if (flipped && /^[1-4]$/.test(e.key)) { e.preventDefault(); rate(+e.key - 1); }
    };
    document.addEventListener('keydown', onKey);
    function show() {
      if (!queue.length) return finish();
      cur = queue[0]; flipped = false;
      const page = cur.page && st().page(cur.page);
      const card = h('button', { type: 'button', class: 'fc', 'aria-label': 'Tarjeta: pulsa para ver la respuesta' },
        h('div', { class: 'fc-side' }, h('div', { class: 'fc-k', text: 'Pregunta' }), h('div', { class: 'fc-t', html: Cu.md.inline(cur.front) })));
      card.addEventListener('click', () => { if (!flipped) flip(); });
      const prog = h('div', { class: 'st-prog' }, h('span', { text: `${Math.min(stats.seen + 1, total)} / ${total}` }), h('div', { class: 'meter' }, h('i', { style: { width: (stats.seen / total) * 100 + '%' } })));
      const src = page ? h('button', { type: 'button', class: 'btn st-src', html: Cu.icon('page', 'ic-sm') + esc(page.title || 'Sin título') }) : null;
      if (src) src.addEventListener('click', () => Cu.app.navigate('p-' + page.id));
      const hint = h('p', { class: 'ai-note st-hint', text: isTouch() ? 'Toca la tarjeta para ver la respuesta' : 'Espacio para ver la respuesta · 1–4 para puntuar' });
      stage.replaceChildren(prog, card, h('div', { class: 'st-rate', id: 'st-rate' }), hint, src || '');
    }
    function flip() {
      flipped = true;
      const card = stage.querySelector('.fc'); card.classList.add('flipped'); card.setAttribute('aria-label', 'Respuesta');
      card.append(h('div', { class: 'fc-side back' }, h('div', { class: 'fc-k', text: 'Respuesta' }), h('div', { class: 'fc-t', html: Cu.md.inline(cur.back) })));
      const rates = [['Otra vez', 'again'], ['Difícil', 'hard'], ['Bien', 'good'], ['Fácil', 'easy']];
      const r = stage.querySelector('#st-rate'); r.replaceChildren(...rates.map(([l, c], g) => { const b = h('button', { type: 'button', class: 'rate ' + c }, h('span', { text: l }), h('small', { text: ivlLabel(cur, g) })); b.addEventListener('click', () => rate(g)); return b; }));
      stage.querySelector('.st-hint').textContent = isTouch() ? '¿Qué tal la sabías?' : '1 Otra vez · 2 Difícil · 3 Bien · 4 Fácil';
      r.querySelector('.rate.good').focus({ preventScroll: true });
    }
    function rate(g) {
      const i = d.items.indexOf(cur); const nc = schedule(cur, g);
      if (i >= 0) d.items[i] = nc; save(d);
      queue.shift(); stats.seen++;
      if (g === 0) { stats.again++; queue.splice(Math.min(3, queue.length), 0, nc); }
      show();
    }
    function finish() {
      document.removeEventListener('keydown', onKey);
      d.stats.sessions = (d.stats.sessions || 0) + 1; save(d);
      const back = h('button', { type: 'button', class: 'btn btn-primary', text: 'Volver a Estudiar' }); back.addEventListener('click', renderHub);
      stage.replaceChildren(h('div', { class: 'empty' }, h('div', { html: '<span style="font-size:40px">🎉</span>' }), h('h3', { text: 'Repaso terminado' }), h('p', { text: `${total} tarjetas repasadas${stats.again ? ` · ${stats.again} para volver a ver pronto` : ''}.` }), back));
    }
    show();
  }

  /* ---------- Hacer un test ---------- */
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function runQuiz(d, { onlyFailed = false } = {}) {
    const view = document.getElementById('view'); Cu.views.topbarSimple(d.title, () => renderHub());
    const qs = shuffle(onlyFailed ? d.items.filter((q) => q.lastWrong) : d.items);
    if (!qs.length) { L().toast('No hay preguntas falladas. ¡Bien!'); renderHub(); return; }
    let i = 0, score = 0, answered = false; const wrong = [];
    const stage = h('div', { class: 'st-stage' });
    view.replaceChildren(h('div', { class: 'screen st-screen' }, stage)); view.scrollTop = 0;
    const onKey = (e) => {
      if (!document.body.contains(stage)) { document.removeEventListener('keydown', onKey); return; }
      if (e.target.closest && e.target.closest('input,textarea,[contenteditable]')) return;
      if (!answered && /^[1-5]$/.test(e.key)) { const b = stage.querySelectorAll('.qopt')[+e.key - 1]; if (b) { e.preventDefault(); b.click(); } }
      else if (answered && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); stage.querySelector('.st-next')?.click(); }
    };
    document.addEventListener('keydown', onKey);
    function show() {
      if (i >= qs.length) return finish();
      answered = false; const q = qs[i];
      const order = shuffle(q.options.map((o, k) => k));
      const opts = h('div', { class: 'qopts', role: 'group', 'aria-label': 'Opciones' });
      order.forEach((k, n) => { const b = h('button', { type: 'button', class: 'qopt' }, h('span', { class: 'qk', text: String.fromCharCode(65 + n) }), h('span', { class: 'grow', html: Cu.md.inline(q.options[k]) })); b.dataset.k = k; b.addEventListener('click', () => answer(k)); opts.append(b); });
      stage.replaceChildren(h('div', { class: 'st-prog' }, h('span', { text: `Pregunta ${i + 1} de ${qs.length}` }), h('div', { class: 'meter' }, h('i', { style: { width: (i / qs.length) * 100 + '%' } }))),
        h('h2', { class: 'qtext', html: Cu.md.inline(q.q) }), opts, h('div', { class: 'qfeed', 'aria-live': 'polite' }));
    }
    function answer(k) {
      if (answered) return; answered = true; const q = qs[i]; const ok = k === q.answer;
      const item = d.items.find((x) => x.id === q.id);
      if (item) { if (ok) item.right++; else item.wrong++; item.lastWrong = !ok; }
      if (ok) score++; else wrong.push(q);
      stage.querySelectorAll('.qopt').forEach((b) => { b.disabled = true; const kk = +b.dataset.k; if (kk === q.answer) b.classList.add('ok'); else if (kk === k) b.classList.add('bad'); });
      const page = q.page && st().page(q.page);
      const next = h('button', { type: 'button', class: 'btn btn-primary st-next', text: i + 1 < qs.length ? 'Siguiente' : 'Ver resultado' }); next.addEventListener('click', () => { i++; show(); });
      const src = page ? h('button', { type: 'button', class: 'btn', html: Cu.icon('page', 'ic-sm') + 'Ver en «' + esc(page.title || 'Sin título') + '»' }) : null;
      if (src) src.addEventListener('click', () => Cu.app.navigate('p-' + page.id));
      stage.querySelector('.qfeed').replaceChildren(h('div', { class: 'qres ' + (ok ? 'ok' : 'bad') }, h('b', { text: ok ? '¡Correcto!' : 'No es correcta' }), q.explanation ? h('span', { html: ' ' + Cu.md.inline(q.explanation) }) : null), h('div', { class: 'row', style: { flexWrap: 'wrap' } }, next, src || ''));
      save(d); next.focus({ preventScroll: true });
    }
    function finish() {
      document.removeEventListener('keydown', onKey);
      d.stats.last = score; d.stats.lastN = qs.length; d.stats.best = Math.max(d.stats.best || 0, score); save(d);
      const again = h('button', { type: 'button', class: 'btn btn-outline', text: 'Repetir todo' }); again.addEventListener('click', () => runQuiz(d));
      const fails = h('button', { type: 'button', class: 'btn btn-primary', text: 'Repetir las falladas' }); fails.addEventListener('click', () => runQuiz(d, { onlyFailed: true }));
      const back = h('button', { type: 'button', class: 'btn', text: 'Volver' }); back.addEventListener('click', renderHub);
      const pct = Math.round((score / qs.length) * 100);
      stage.replaceChildren(h('div', { class: 'qscore' }, h('div', { class: 'big', text: `${score}/${qs.length}` }), h('p', { text: pct >= 90 ? '¡Excelente! 🎉' : pct >= 70 ? 'Muy bien. Repasa las que fallaste.' : pct >= 50 ? 'Aprobado. Vuelve a las falladas para afianzar.' : 'Toca repasar: empieza por las falladas.' }),
        h('div', { class: 'row', style: { flexWrap: 'wrap', justifyContent: 'center' } }, wrong.length ? fails : null, again, back)),
        ...(wrong.length ? [h('div', { class: 'mh', text: 'Las que fallaste' }), ...wrong.map((q) => h('div', { class: 'st-item' }, h('div', { class: 'grow' }, h('div', { class: 't', html: Cu.md.inline(q.q) }), h('div', { class: 'm', html: '✔ ' + Cu.md.inline(q.options[q.answer]) }))))] : []));
    }
    show();
  }

  Cu.study = { create, renderHub, review, runQuiz, load, schedule };
})();
