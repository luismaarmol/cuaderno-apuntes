/* Panel de IA: Resumir, Mejorar texto, Esquema y Foto → apuntes (y Dictar donde se pueda).
   Se muestra en el panel derecho (portátil) o en una hoja inferior (móvil/tablet).
   Todo resultado se ve antes de insertarlo, se inserta como contenido editable y se puede deshacer. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, esc, isTouch, layout, bus } = Cu.util;
  const L = () => Cu.layers;

  const TOOLS = [
    { id: 'summary', label: 'Resumir', icon: 'list2', desc: 'Breve, estándar o detallado' },
    { id: 'improve', label: 'Mejorar texto', icon: 'sparkles', desc: 'Corregir, aclarar o estructurar' },
    { id: 'diagram', label: 'Esquema', icon: 'diagram', desc: 'Mapa conceptual, mental o de flujo' },
    { id: 'photo', label: 'Foto → apuntes', icon: 'camera', desc: 'Pizarra, apuntes a mano o diapositiva' },
  ];
  const SCOPES = { page: 'Toda la página', section: 'Esta sección', block: 'Este bloque', selection: 'Lo seleccionado' };

  const S = { pageId: null, tool: 'summary', scope: 'page', opts: { length: 'estandar', format: 'vinetas', mode: 'corregir', kind: 'concept', withPhoto: true, hint: '' },
    run: null, sel: null, cur: null, el: null };

  /* ---------- Recordar la selección y el bloque actual (el foco se va al pulsar el panel) ---------- */
  document.addEventListener('selectionchange', () => {
    const ed = Cu.app && Cu.app.editor; if (!ed) return;
    const s = window.getSelection(); if (!s.rangeCount) return;
    const n = s.anchorNode; const el = n && (n.nodeType === 1 ? n : n.parentElement);
    const f = el && el.closest && el.closest('#editor [data-f="text"], #editor [data-f="cell"], #editor [data-f="caption"]');
    if (!f) return;
    S.cur = f.dataset.bid;
    if (!s.isCollapsed && s.toString().trim()) S.sel = { id: f.dataset.bid, text: s.toString(), range: s.getRangeAt(0).cloneRange(), field: f };
    else if (S.sel && S.sel.field === f) S.sel = null;
  });

  /* ---------- Contenido según el alcance ---------- */
  function scopeData(ed) {
    const cur = S.cur && ed.find(S.cur) ? S.cur : ed.currentId();
    const page = Cu.store.page(ed.pageId);
    if (S.scope === 'selection' && S.sel && ed.find(S.sel.id)) { const i = ed.topIndex(S.sel.id); return { md: S.sel.text, start: i, end: i + 1, inline: true, title: page.title }; }
    if (S.scope === 'section' && cur) { const [a, b] = ed.sectionRange(cur); return { md: Cu.md.fromBlocks(ed.cleanBlocks().slice(a, b)), start: a, end: b, title: page.title }; }
    if (S.scope === 'block' && cur) { const i = ed.topIndex(cur); return { md: Cu.md.fromBlocks(ed.cleanBlocks().slice(i, i + 1)), start: i, end: i + 1, title: page.title }; }
    return { md: (page.title ? '# ' + page.title + '\n\n' : '') + Cu.md.fromBlocks(ed.cleanBlocks()), start: 0, end: ed.blocks.length, page: true, title: page.title };
  }
  function availableScopes(ed) {
    const out = ['page']; const cur = S.cur && ed.find(S.cur) ? S.cur : ed.currentId();
    if (cur) { const [a, b] = ed.sectionRange(cur); if (b - a < ed.blocks.length) out.push('section'); out.push('block'); }
    if (S.sel && ed.find(S.sel.id)) out.push('selection');
    return out;
  }

  /* ---------- Interfaz ---------- */
  const seg = (opts, cur, onPick, label) => {
    const s = h('div', { class: 'seg', role: 'group', 'aria-label': label });
    opts.forEach(([v, l]) => { const b = h('button', { type: 'button', 'aria-pressed': String(cur === v), text: l }); b.addEventListener('click', () => { onPick(v); s.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }); s.append(b); });
    return s;
  };
  function el() {
    const ed = Cu.app && Cu.app.editor;
    if (!S.el) S.el = h('div', { class: 'ai-panel' });
    if (!ed) { S.el.replaceChildren(h('div', { class: 'soon' }, h('b', { text: 'Abre una página' }), 'La IA trabaja sobre la página abierta: resúmenes, mejorar texto, esquemas y fotos de la pizarra.')); return S.el; }
    if (S.pageId !== ed.pageId) { if (S.run && S.run.ctl) S.run.ctl.abort(); S.run = null; S.pageId = ed.pageId; S.sel = null; S.scope = 'page'; }
    draw();
    return S.el;
  }
  function draw() {
    const ed = Cu.app.editor; if (!S.el || !ed) return;
    const scopes = availableScopes(ed); if (!scopes.includes(S.scope)) S.scope = scopes.includes('selection') ? 'selection' : 'page';
    const tools = h('div', { class: 'ai-tools', role: 'tablist', 'aria-label': 'Herramientas de IA' });
    TOOLS.forEach((t) => {
      const b = h('button', { type: 'button', class: 'ai-tool', role: 'tab', 'aria-selected': String(S.tool === t.id) }, h('span', { html: Cu.icon(t.icon) }), h('span', { class: 'grow' }, h('span', { class: 't', text: t.label }), h('span', { class: 'm', text: t.desc })));
      b.addEventListener('click', () => { if (S.run && S.run.busy) return; S.tool = t.id; S.run = null; draw(); });
      tools.append(b);
    });
    const body = h('div', { class: 'ai-body' });
    if (S.tool !== 'photo') body.append(h('div', { class: 'label', text: 'Sobre qué' }), seg(scopes.map((k) => [k, SCOPES[k]]), S.scope, (v) => { S.scope = v; }, 'Alcance'));
    const O = S.opts; const go = h('button', { type: 'button', class: 'btn btn-primary btn-block' });
    if (S.tool === 'summary') {
      body.append(h('div', { class: 'label', text: 'Longitud' }), seg([['breve', 'Breve'], ['estandar', 'Estándar'], ['detallado', 'Detallado']], O.length, (v) => { O.length = v; }, 'Longitud'),
        h('div', { class: 'label', text: 'Formato' }), seg([['vinetas', 'Viñetas'], ['parrafos', 'Párrafos']], O.format, (v) => { O.format = v; }, 'Formato'));
      go.innerHTML = Cu.icon('sparkles', 'ic-sm') + 'Resumir';
    } else if (S.tool === 'improve') {
      body.append(h('div', { class: 'label', text: 'Qué hacer' }), seg([['corregir', 'Corregir'], ['aclarar', 'Aclarar'], ['estructurar', 'Estructurar']], O.mode, (v) => { O.mode = v; }, 'Modo'),
        h('p', { class: 'ai-note', text: { corregir: 'Ortografía, gramática y puntuación, sin cambiar el contenido.', aclarar: 'Más claro y fácil de estudiar, sin perder información.', estructurar: 'Convierte apuntes desordenados en títulos, listas y tablas.' }[O.mode] }));
      body.querySelector('.seg:last-of-type').addEventListener('click', () => { const n = body.querySelector('.ai-note'); if (n) n.textContent = { corregir: 'Ortografía, gramática y puntuación, sin cambiar el contenido.', aclarar: 'Más claro y fácil de estudiar, sin perder información.', estructurar: 'Convierte apuntes desordenados en títulos, listas y tablas.' }[O.mode]; });
      go.innerHTML = Cu.icon('sparkles', 'ic-sm') + 'Mejorar';
    } else if (S.tool === 'diagram') {
      body.append(h('div', { class: 'label', text: 'Tipo' }), seg([['concept', 'Conceptual'], ['mind', 'Mental'], ['flow', 'Flujo']], O.kind, (v) => { O.kind = v; }, 'Tipo de esquema'));
      go.innerHTML = Cu.icon('diagram', 'ic-sm') + 'Crear esquema';
    } else if (S.tool === 'photo') {
      const hint = h('input', { class: 'input', placeholder: 'Contexto opcional (p. ej. «Tema 4 de Finanzas»)', 'aria-label': 'Contexto de la foto', value: O.hint });
      hint.addEventListener('input', () => { O.hint = hint.value; });
      const chk = h('input', { type: 'checkbox', id: 'ai-withphoto' }); chk.checked = O.withPhoto; chk.addEventListener('change', () => { O.withPhoto = chk.checked; });
      body.append(h('p', { class: 'ai-note', text: 'Haz una foto a la pizarra, a tus apuntes a mano o a una diapositiva y Claude la pasa a apuntes editables.' }), hint,
        h('label', { class: 'ai-check', for: 'ai-withphoto' }, chk, h('span', { text: 'Añadir también la foto a la página' })));
      const row = h('div', { class: 'ai-photo-btns' });
      if (isTouch()) { const cam = h('button', { type: 'button', class: 'btn btn-primary', html: Cu.icon('camera', 'ic-sm') + 'Hacer foto' }); cam.addEventListener('click', () => pickPhoto(true)); row.append(cam); }
      const gal = h('button', { type: 'button', class: 'btn ' + (isTouch() ? 'btn-outline' : 'btn-primary'), html: Cu.icon('image', 'ic-sm') + (isTouch() ? 'Elegir de la galería' : 'Elegir imagen') }); gal.addEventListener('click', () => pickPhoto(false)); row.append(gal);
      body.append(row);
    }
    if (S.tool !== 'photo') { go.addEventListener('click', () => start()); body.append(go); }
    const out = h('div', { class: 'ai-out', 'aria-live': 'polite' });
    S.el.replaceChildren(tools, body, out);
    if (S.run) paintRun();
    Cu.ai.dictationAvailable().then((ok) => { if (!ok || !S.el.isConnected || S.el.querySelector('[data-dictate]')) return; const b = h('button', { type: 'button', class: 'btn btn-outline btn-block', 'data-dictate': '', 'aria-pressed': 'false', html: Cu.icon('mic', 'ic-sm') + 'Dictar en el bloque actual' }); b.addEventListener('click', () => dictate()); body.append(b); });
  }

  /* ---------- Ejecutar ---------- */
  async function start(extra = {}) {
    const ed = Cu.app.editor; if (!ed || (S.run && S.run.busy)) return;
    ed.flush();
    const sc = scopeData(ed);
    if (!extra.images && !Cu.rt.plain(sc.md).trim() && !sc.md.trim()) { L().toast('No hay texto que procesar en ese alcance.', { ms: 2500 }); return; }
    const O = S.opts; let p;
    if (S.tool === 'summary') p = Cu.prompts.summarize({ md: sc.md, length: O.length, format: O.format, title: sc.title });
    else if (S.tool === 'improve') p = Cu.prompts.improve({ md: sc.md, mode: O.mode, inline: !!sc.inline });
    else if (S.tool === 'diagram') p = Cu.prompts.diagram({ md: sc.md, kind: O.kind, title: sc.title });
    else p = Cu.prompts.photo({ hint: O.hint });
    const ctl = new AbortController();
    S.run = { busy: true, tool: S.tool, scope: sc, text: '', ctl, error: null, result: null, opts: { ...O }, pageId: ed.pageId, photo: extra.photo || null, prompt: p, images: extra.images };
    paintRun();
    try {
      const r = await Cu.ai.run(p, { signal: ctl.signal, images: extra.images, fresh: !!extra.fresh, onText: (t) => { S.run.text = t; paintStream(); }, validate: S.tool === 'diagram' ? (v) => Cu.ai.validDiagram(v, O.kind) : null });
      if (S.run.ctl !== ctl) return;
      if (S.run.tool === 'diagram') S.run.result = { diagram: Cu.diagram.fromAI(r, O.kind) };
      else S.run.result = { blocks: S.run.scope.inline && S.run.tool === 'improve' ? null : Cu.ai.blocksFrom(r.text), text: r.text, truncated: r.truncated };
    } catch (e) {
      if (S.run && S.run.ctl === ctl) { if (e.code === 'cancelled') { S.run = null; draw(); return; } S.run.error = e.msg || Cu.ai.explain(e); }
    }
    if (S.run && S.run.ctl === ctl) { S.run.busy = false; paintRun(); }
  }
  function paintStream() { const pre = S.el && S.el.querySelector('.ai-stream'); if (pre) { pre.textContent = S.run.text; pre.scrollTop = pre.scrollHeight; const st = S.el.querySelector('.ai-status span:last-child'); if (st) st.textContent = 'Escribiendo…'; } }
  function paintRun() {
    const out = S.el && S.el.querySelector('.ai-out'); if (!out) return;
    const R = S.run; out.replaceChildren();
    if (!R) return;
    if (R.busy) {
      const stop = h('button', { type: 'button', class: 'btn btn-outline', html: Cu.icon('stop', 'ic-sm') + 'Parar' }); stop.addEventListener('click', () => R.ctl.abort());
      out.append(h('div', { class: 'ai-status' }, h('span', { class: 'spin' }), h('span', { text: R.text ? 'Escribiendo…' : R.tool === 'photo' ? 'Leyendo la imagen…' : 'Pensando…' })), stop);
      if (R.tool !== 'diagram') out.append(h('pre', { class: 'ai-stream', text: R.text }));
      return;
    }
    if (R.error) {
      const retry = h('button', { type: 'button', class: 'btn btn-outline', text: 'Reintentar' }); retry.addEventListener('click', () => { S.tool = R.tool; Object.assign(S.opts, R.opts); start({ fresh: true, images: R.images, photo: R.photo }); });
      out.append(h('div', { class: 'ai-err', role: 'alert' }, h('span', { html: Cu.icon('alert', 'ic-sm') }), h('span', { text: R.error })), retry);
      if (R.text) out.append(h('pre', { class: 'ai-stream', text: R.text }));
      return;
    }
    // Vista previa del resultado
    const prev = h('div', { class: 'ai-preview' });
    if (R.result.diagram) prev.innerHTML = Cu.diagram.preview(R.result.diagram);
    else if (R.result.blocks) prev.append(renderBlocks(R.result.blocks));
    else prev.append(h('p', { text: R.result.text }));
    out.append(h('div', { class: 'mh', text: 'Resultado' }), prev);
    if (R.result.truncated) out.append(h('p', { class: 'ai-note', text: 'La respuesta se cortó por longitud. Prueba con una sección más corta.' }));
    const acts = h('div', { class: 'ai-acts' });
    const btn = (label, cls, fn) => { const b = h('button', { type: 'button', class: 'btn ' + cls, text: label }); b.addEventListener('click', fn); acts.append(b); return b; };
    if (R.tool === 'improve') { btn('Reemplazar', 'btn-primary', () => apply('replace')); btn('Insertar debajo', 'btn-outline', () => apply('below')); }
    else if (R.tool === 'diagram') { btn('Insertar', 'btn-primary', () => apply('below')); btn('Insertar y editar', 'btn-outline', () => apply('below', true)); }
    else btn('Insertar', 'btn-primary', () => apply(R.tool === 'summary' && R.scope.page ? 'top' : 'below'));
    if (R.result.text) btn('Copiar', '', () => navigator.clipboard?.writeText(R.result.text).then(() => L().toast('Copiado', { ms: 1500 })).catch(() => L().toast('No se pudo copiar', { err: true })));
    btn('Otra versión', '', () => { S.tool = R.tool; Object.assign(S.opts, R.opts); start({ fresh: true, images: R.images, photo: R.photo }); });
    btn('Descartar', 'btn-danger', () => { S.run = null; draw(); });
    out.append(acts);
  }
  const renderBlocks = (blocks) => Cu.blocks.readonly(blocks);

  /* ---------- Aplicar a la página ---------- */
  function apply(where, thenEdit) {
    const R = S.run; const ed = Cu.app.editor;
    if (!R || !ed || ed.pageId !== R.pageId) { L().toast('Vuelve a la página original para insertar el resultado.', { err: true }); return; }
    const sc = R.scope; const reid = (b) => { b.id = Cu.util.uid(8); (b.children || []).forEach(reid); return b; };
    let newBlocks;
    if (R.result.diagram) newBlocks = [Cu.schema.newBlock('diagram', { props: Cu.util.clone(R.result.diagram) })];
    else if (R.result.blocks) newBlocks = Cu.util.clone(R.result.blocks).map(reid);
    if (R.tool === 'photo' && R.photo && S.opts.withPhoto) newBlocks.unshift(R.photo);
    if (R.tool === 'summary') {
      const t = Cu.schema.newBlock('toggle', { text: '✨ Resumen' + { breve: ' breve', estandar: '', detallado: ' detallado' }[R.opts.length], props: { open: true } });
      t.children = newBlocks; newBlocks = [t];
    }
    if (where === 'replace' && sc.inline) {
      const sel = S.sel; const f = sel && sel.field;
      if (!f || !f.isConnected) { L().toast('La selección ya no existe. Usa «Insertar debajo».', { err: true }); return; }
      f.focus(); const s = window.getSelection(); s.removeAllRanges(); s.addRange(sel.range);
      ed.beforeOp(); document.execCommand('insertText', false, R.result.text.replace(/\s*\n+\s*/g, ' ').trim()); ed.commit();
      done('Texto reemplazado', ed); return;
    }
    if (!newBlocks || !newBlocks.length) return;
    // el contenido puede haber cambiado: recalcular límites con seguridad
    const n = ed.blocks.length; const start = Math.min(sc.start, n), end = Math.min(Math.max(sc.end, start), n);
    if (where === 'replace') { ed.replaceRange(sc.page ? 0 : start, sc.page ? n : end, newBlocks); done('Contenido reemplazado', ed); }
    else if (where === 'top') { ed.insertAt(0, newBlocks); done('Resumen insertado arriba', ed); }
    else { ed.insertAt(sc.page && R.tool !== 'photo' ? n : (R.tool === 'photo' ? (S.cur && ed.find(S.cur) ? ed.topIndex(S.cur) + 1 : n) : end), newBlocks); done('Insertado en la página', ed); }
    if (thenEdit && newBlocks[0].type === 'diagram') ed.openDiagram(newBlocks[0].id);
    S.run = null; draw();
    if (L().preferSheet()) L().closeAll();
  }
  function done(msg, ed) { L().toast(msg, { action: { label: 'Deshacer', fn: () => ed.undo() } }); }

  /* ---------- Foto → apuntes ---------- */
  function pickPhoto(camera) {
    // el selector de archivos debe abrirse en el mismo toque (iOS lo bloquea si se espera antes)
    const inp = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif,image/heic,image/*', style: { position: 'fixed', left: '-9999px' } });
    if (camera) inp.setAttribute('capture', 'environment');
    document.body.append(inp);
    inp.addEventListener('change', async () => {
      const f = inp.files[0]; inp.remove(); if (!f) return;
      const lim = await Cu.ai.limits();
      if (lim && !lim.images) { L().toast('Desde aquí no se pueden enviar imágenes a Claude.', { err: true }); return; }
      S.tool = 'photo'; if (!S.el || !S.el.isConnected) open('photo'); else draw();
      let photoBlock = null, blob = f;
      try { const c = await Cu.images.compress(f); blob = c.blob; if (S.opts.withPhoto && Cu.db.assets) { const up = await Cu.images.upload(c.blob); photoBlock = Cu.schema.newBlock('image', { props: { assetId: up.id, w: c.w, h: c.h, width: 70, caption: '' } }); } }
      catch (e) { if (e && e.msg) L().toast(e.msg, { err: true }); }
      start({ images: [blob], photo: photoBlock });
    }, { once: true });
    inp.click();
  }
  function dictate() {
    const ed = Cu.app.editor; if (!ed) return;
    const id = S.cur && ed.find(S.cur) ? S.cur : ed.currentId();
    let f = id && ed.navOf(id);
    if (!f || !f.isContentEditable || f.dataset.f !== 'text') { ed.beforeOp(); const nb = ed.insert(Cu.schema.newBlock('p'), { afterId: id || (ed.blocks.at(-1) || {}).id }); f = ed.navOf(nb[0].id); }
    Cu.ai.toggleDictation(f);
  }

  /* ---------- Abrir el panel ---------- */
  function open(tool, { scope } = {}) {
    if (tool) { S.tool = tool; if (S.run && !S.run.busy) S.run = null; }
    if (scope) S.scope = scope;
    if (layout() === 'desktop') Cu.views.openPanel('ai');
    else { const body = h('div'); body.append(el()); L().sheet({ title: 'IA', body, tall: true, restoreFocus: false }); }
  }
  bus.on('route', () => { if (S.run && S.run.busy && Cu.app.route.page !== S.run.pageId) S.run.ctl.abort(); });

  Cu.aiPanel = { el, open, pickPhoto, dictate, TOOLS };
})();
