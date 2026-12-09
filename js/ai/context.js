/* Contexto para la IA: elige qué apuntes enviar a Claude según el alcance (página, proyecto o todo)
   y la pregunta, dentro de un presupuesto de texto, y etiqueta cada página como [P1], [P2]… para citar. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const STOP = new Set('de la el en y a los las del que por con para una un es se lo al como mas o su sus le ya pero sin sobre entre cuando muy tambien hay son esta este esto eso cual que como donde quien porque mis mi tus tu me te nos'.split(' '));
  const terms = (q) => Cu.util.norm(q).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2 && !STOP.has(w));

  function pagesOf(scope) {
    const st = Cu.store;
    if (scope.type === 'page') { const p = st.page(scope.id); return p && !p.deletedAt ? [p] : []; }
    if (scope.type === 'subject') return st.livePages().filter((p) => p.subjectId === scope.id);
    return st.livePages();
  }
  function label(scope) {
    if (scope.type === 'page') { const p = Cu.store.page(scope.id); return 'la página «' + ((p && p.title) || 'Sin título') + '»'; }
    if (scope.type === 'subject') { const s = Cu.store.subject(scope.id); return 'el proyecto «' + ((s && s.name) || '') + '»'; }
    return 'todos sus apuntes';
  }
  /** Devuelve { text, refs: { P1: pageId }, list: [{ label, page }], scopeLabel, omitted } */
  async function build(scope, { question = '', budget = 45000, perPage = 15000, current = null } = {}) {
    try { await Cu.search.ensure(); } catch (e) { /* sin índice: se usan los extractos */ }
    const pages = pagesOf(scope);
    const qs = terms(question);
    const textOf = (p) => (Cu.search.textOf(p.id) || [p.excerpt || '']).join('\n');
    const scored = pages.map((p) => {
      const t = Cu.search.normChars(p.title + ' ' + p.tags.join(' ')); const body = Cu.search.normChars(textOf(p));
      let s = 0; for (const w of qs) { if (t.includes(w)) s += 6; let i = -1, n = 0; while ((i = body.indexOf(w, i + 1)) >= 0 && n < 20) n++; s += n; }
      return { p, s: s + (p.id === current ? 1000 : 0) };
    }).sort((a, b) => b.s - a.s || b.p.updatedAt - a.p.updatedAt);
    let used = 0; const refs = {}; const list = []; const parts = []; let omitted = 0;
    for (const { p } of scored) {
      let body = textOf(p).trim(); if (!body && !p.title) continue;
      if (body.length > perPage) body = body.slice(0, perPage) + ' […]';
      const lab = 'P' + (list.length + 1); const chunk = `[${lab}] ${p.title || 'Sin título'}\n${body}\n`;
      if (used + chunk.length > budget && list.length) { omitted++; continue; }
      used += chunk.length; refs[lab] = p.id; list.push({ label: lab, page: p }); parts.push(chunk);
    }
    return { text: parts.join('\n'), refs, list, scopeLabel: label(scope), omitted, total: pages.length };
  }
  Cu.ctx = { build, pagesOf, label };
})();
