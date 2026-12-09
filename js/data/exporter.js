/* Exportar (fase 5): Markdown (archivo .md o .zip con imágenes y subpáginas), PDF y copia completa.
   La copia completa es un .zip con cuaderno.json (todos los datos, incluidos mazos de estudio y chats)
   y la carpeta imagenes/ con cada imagen original. Se restaura desde Ajustes → Importar. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h } = Cu.util;
  const st = () => Cu.store;
  const L = () => Cu.layers;

  const loadZip = () => Cu.util.loadScript('vendor/jszip/jszip.min.js').then(() => window.JSZip);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const safeName = (t) => (String(t || '').replace(/[\\/:*?"<>|#\u0000-\u001f]+/g, ' ').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80)) || 'Sin título';
  const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/svg+xml': 'svg' };

  /* ---------- Qué páginas entran ---------- */
  function walk(subjectId, parentId, depth, out) {
    for (const p of st().children(subjectId, parentId)) { out.push({ page: p, depth }); walk(p.subjectId, p.id, depth + 1, out); }
  }
  /** scope: {type:'page', id, sub:true} | {type:'subject', id} | {type:'all'} → [{page, depth, subject}] */
  function pagesOf(scope) {
    const out = [];
    if (scope.type === 'page') { const p = st().page(scope.id); if (!p) return out; out.push({ page: p, depth: 0 }); if (scope.sub !== false) walk(p.subjectId, p.id, 1, out); }
    else if (scope.type === 'subject') walk(scope.id, null, 0, out);
    else { st().subjectsSorted().forEach((s) => { const a = []; walk(s.id, null, 0, a); a.forEach((x) => out.push({ ...x, subject: s })); }); const a = []; walk(null, null, 0, a); a.forEach((x) => out.push(x)); }
    return out;
  }
  function scopeTitle(scope) {
    if (scope.type === 'page') return (st().page(scope.id) || {}).title || 'Sin título';
    if (scope.type === 'subject') return (st().subject(scope.id) || {}).name || 'Proyecto';
    return 'Todos mis apuntes';
  }
  const walkBlocks = (bs, fn) => (bs || []).forEach((b) => { fn(b); walkBlocks(b.children, fn); });

  /* ---------- Progreso ---------- */
  function progress(title) {
    const txt = h('span', { text: 'Preparando…' });
    const bar = h('i', { style: { width: '0%' } });
    let cancelled = false;
    const d = L().dialog({ title, body: h('div', { class: 'xp-prog' }, h('div', { class: 'ai-status' }, h('span', { class: 'spin' }), txt), h('div', { class: 'meter' }, bar)), actions: [{ label: 'Cancelar', onClick: () => { cancelled = true; } }] });
    return {
      set(t, f) { txt.textContent = t; if (f != null) bar.style.width = Math.round(f * 100) + '%'; },
      close() { d.close(); },
      get cancelled() { return cancelled; },
    };
  }
  const CANCEL = { code: 'cancelled' };

  async function fetchAsset(id) {
    try { const r = await fetch(Cu.images.url(id)); if (r.ok) return await r.blob(); } catch (e) { /* sigue */ }
    const u = Cu.offline && (await Cu.offline.imageUrl(id));
    if (u) { const r = await fetch(u); return r.blob(); }
    return null;
  }

  /* ---------- Markdown ---------- */
  async function markdown(scope) {
    const list = pagesOf(scope);
    if (!list.length) { L().toast('No hay páginas que exportar.', { err: true }); return; }
    const pr = progress('Exportando a Markdown');
    try {
      // 1) rutas únicas
      const paths = new Map(); const used = new Set();
      const uniq = (dir, name) => { let n = name, i = 2; while (used.has((dir + '/' + n).toLowerCase())) n = name + ' (' + i++ + ')'; used.add((dir + '/' + n).toLowerCase()); return n; };
      for (const it of list) {
        const p = it.page;
        let dir = '';
        if (scope.type === 'all') dir = it.subject ? safeName(it.subject.name) : 'Sin proyecto';
        const parentPath = p.parentId && paths.get(p.parentId);
        if (parentPath) dir = parentPath.replace(/\.md$/, '');
        const name = uniq(dir, safeName(p.title));
        paths.set(p.id, (dir ? dir + '/' : '') + name + '.md');
      }
      // 2) contenido
      const files = []; const assets = new Map(); const diagrams = [];
      for (let i = 0; i < list.length; i++) {
        if (pr.cancelled) throw CANCEL;
        const p = list[i].page; pr.set(`Página ${i + 1} de ${list.length}`, (i / list.length) * 0.7);
        const c = await st().loadContent(p.id);
        const path = paths.get(p.id); const depth = path.split('/').length - 1; const up = '../'.repeat(depth);
        const rel = (target) => { const a = path.split('/').slice(0, -1); const b = target.split('/'); let k = 0; while (k < a.length && k < b.length - 1 && a[k] === b[k]) k++; return '../'.repeat(a.length - k) + b.slice(k).map(encodeURIComponent).join('/'); };
        const opts = {
          pretty: true,
          link: (pid, text) => (paths.has(pid) ? `[${text}](${rel(paths.get(pid))})` : null),
          image: (b) => { const id = b.props.assetId; if (!id) return null; assets.set(id, null); return up + 'imagenes/' + id + '.{ext}'; },
          diagram: (b) => { diagrams.push(b); return up + 'imagenes/esquema-' + b.id + '.png'; },
        };
        const s = p.subjectId && st().subject(p.subjectId);
        const fm = ['---', 'titulo: "' + (p.title || 'Sin título').replace(/"/g, '\\"') + '"', s ? 'proyecto: "' + s.name.replace(/"/g, '\\"') + '"' : null, (p.tags || []).length ? 'etiquetas: [' + p.tags.map((t) => '"' + t.replace(/"/g, '') + '"').join(', ') + ']' : null, 'creada: ' + new Date(p.createdAt).toISOString(), 'actualizada: ' + new Date(p.updatedAt).toISOString(), p.icon ? 'icono: "' + p.icon + '"' : null, '---'].filter(Boolean).join('\n');
        files.push({ path, text: fm + '\n\n# ' + (p.title || 'Sin título') + '\n\n' + Cu.md.fromBlocks(c.blocks, 0, opts) + '\n' });
      }
      // 3) ¿un solo archivo sin imágenes? → .md directo
      if (files.length === 1 && !assets.size && !diagrams.length) {
        pr.close();
        if (await Cu.ai.download(files[0].path.split('/').pop(), files[0].text)) L().toast('Página exportada', { ms: 2500 });
        return;
      }
      const JSZip = await loadZip(); const zip = new JSZip();
      let k = 0;
      for (const id of assets.keys()) {
        if (pr.cancelled) throw CANCEL;
        pr.set(`Imagen ${++k} de ${assets.size}`, 0.7 + (k / Math.max(1, assets.size)) * 0.2);
        const b = await fetchAsset(id); const ext = (b && EXT[b.type]) || 'jpg'; assets.set(id, ext);
        if (b) zip.file('imagenes/' + id + '.' + ext, b);
      }
      for (const d of diagrams) { try { zip.file('imagenes/esquema-' + d.id + '.png', await Cu.diagram.toPNG(d.props)); } catch (e) { /* sin imagen */ } }
      for (const f of files) zip.file(f.path, f.text.replace(/imagenes\/([a-zA-Z0-9_-]+)\.\{ext\}/g, (m, id) => 'imagenes/' + id + '.' + (assets.get(id) || 'jpg')));
      pr.set('Comprimiendo…', 0.95);
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      pr.close();
      if (await Cu.ai.download(safeName(scopeTitle(scope)) + '.zip', blob)) L().toast('Exportado a Markdown', { ms: 2500 });
    } catch (e) { pr.close(); if (e !== CANCEL) { console.error(e); L().toast('No se ha podido exportar.' + (e && e.code ? ' (' + e.code + ')' : ''), { err: true }); } }
  }

  /* ---------- PDF ---------- */
  async function pdf(scope) {
    const list = pagesOf(scope);
    if (!list.length) { L().toast('No hay páginas que exportar.', { err: true }); return; }
    const pr = progress('Creando el PDF');
    try {
      pr.set('Cargando…', 0.02);
      await Cu.pdf.load();
      const items = [];
      for (let i = 0; i < list.length; i++) {
        if (pr.cancelled) throw CANCEL;
        pr.set(`Leyendo ${i + 1} de ${list.length}`, (i / list.length) * 0.3);
        items.push({ page: list[i].page, depth: list[i].depth, blocks: (await st().loadContent(list[i].page.id)).blocks });
      }
      const blob = await Cu.pdf.build(items, scopeTitle(scope), { onProgress: (a, b) => pr.set(`Maquetando ${a} de ${b}`, 0.3 + (a / b) * 0.65) });
      if (pr.cancelled) throw CANCEL;
      pr.close();
      if (await Cu.ai.download(safeName(scopeTitle(scope)) + '.pdf', blob)) L().toast('PDF creado', { ms: 2500 });
    } catch (e) { pr.close(); if (e !== CANCEL) { console.error(e); L().toast('No se ha podido crear el PDF.' + (e && e.code ? ' (' + e.code + ')' : ''), { err: true }); } }
  }

  /* ---------- Copia completa ---------- */
  async function backup() {
    const pr = progress('Copia completa');
    try {
      pr.set('Leyendo todos tus datos…', 0.05);
      const data = await st().exportAll();
      if (pr.cancelled) throw CANCEL;
      const ids = new Set();
      data.pages.forEach((p) => { if (p.cover && p.cover.type === 'image' && p.cover.assetId) ids.add(p.cover.assetId); });
      data.contents.forEach((c) => walkBlocks(c.blocks, (b) => { if (b.type === 'image' && b.props && b.props.assetId) ids.add(b.props.assetId); }));
      const JSZip = await loadZip(); const zip = new JSZip();
      const images = {}; let k = 0, missing = 0;
      for (const id of ids) {
        if (pr.cancelled) throw CANCEL;
        pr.set(`Imagen ${++k} de ${ids.size}`, 0.1 + (k / Math.max(1, ids.size)) * 0.8);
        const b = await fetchAsset(id);
        if (!b) { missing++; continue; }
        const name = 'imagenes/' + id + '.' + (EXT[b.type] || 'bin'); zip.file(name, b); images[id] = name;
      }
      data.images = images;
      zip.file('cuaderno.json', JSON.stringify(data));
      zip.file('LEEME.txt', 'Copia completa de Cuaderno (' + today() + ').\n\nPara restaurarla: Cuaderno → Ajustes → Importar → elige este .zip.\nNo se borra nada de lo que ya tengas: solo se añade lo que falta.\n\ncuaderno.json: proyectos, páginas, contenido, mazos de estudio, chats y ajustes.\nimagenes/: las imágenes originales.\n');
      pr.set('Comprimiendo…', 0.95);
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      pr.close();
      if (await Cu.ai.download('cuaderno-copia-' + today() + '.zip', blob)) {
        st().setSetting('lastBackup', Date.now());
        L().toast(`Copia guardada: ${data.pages.length} páginas y ${Object.keys(images).length} imágenes${missing ? ` (${missing} imágenes no se pudieron leer)` : ''}`, { ms: 5000 });
        Cu.util.bus.emit('backup-done');
      }
    } catch (e) { pr.close(); if (e !== CANCEL) { console.error(e); L().toast('No se ha podido hacer la copia.' + (e && e.code ? ' (' + e.code + ')' : ''), { err: true }); } }
  }

  /* ---------- Diálogo de exportar ---------- */
  function dialog(scope) {
    scope = scope || (Cu.app.route.page ? { type: 'page', id: Cu.app.route.page } : Cu.app.route.subject ? { type: 'subject', id: Cu.app.route.subject } : { type: 'all' });
    const opts = [];
    const cur = Cu.app.route.page && st().page(Cu.app.route.page);
    if (cur) { opts.push(['page:' + cur.id, 'Esta página: ' + (cur.title || 'Sin título')]); if (st().hasChildren(cur)) opts.push(['pagesub:' + cur.id, 'Esta página y sus subpáginas']); }
    st().subjectsSorted().forEach((s) => opts.push(['subject:' + s.id, 'Proyecto: ' + s.name]));
    opts.push(['all', 'Todos mis apuntes']);
    const key = scope.type === 'page' ? (scope.sub ? 'pagesub:' : 'page:') + scope.id : scope.type === 'subject' ? 'subject:' + scope.id : 'all';
    const sel = h('select', { class: 'select', id: 'xp-scope', 'aria-label': 'Qué exportar' }, opts.map(([v, l]) => h('option', { value: v, text: l, selected: v === key })));
    let fmt = 'pdf';
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Formato' });
    const note = h('p', { class: 'ai-note' });
    const notes = { pdf: 'Para leer, imprimir o enviar. Incluye imágenes, esquemas, fórmulas, tablas e índice con enlaces. Los emojis no se incluyen.', md: 'Texto plano compatible con Obsidian, Notion y otras apps. Si hay imágenes o subpáginas se descarga un .zip con carpetas.' };
    [['pdf', 'PDF'], ['md', 'Markdown']].forEach(([v, l]) => { const b = h('button', { type: 'button', 'aria-pressed': String(fmt === v), text: l }); b.addEventListener('click', () => { fmt = v; seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); note.textContent = notes[v]; }); seg.append(b); });
    note.textContent = notes[fmt];
    const go = h('button', { type: 'button', class: 'btn btn-primary btn-block', html: Cu.icon('download', 'ic-sm') + 'Exportar' });
    const body = h('div', { class: 'ai-body' }, h('label', { class: 'label', for: 'xp-scope', text: 'Qué' }), sel, h('div', { class: 'label', text: 'Formato' }), seg, note, go);
    const api = L().panel({ title: 'Exportar', body, anchor: null });
    go.addEventListener('click', () => {
      const v = sel.value; const [t, id] = v.split(':');
      const sc = t === 'page' ? { type: 'page', id, sub: false } : t === 'pagesub' ? { type: 'page', id, sub: true } : t === 'subject' ? { type: 'subject', id } : { type: 'all' };
      api.close();
      (fmt === 'pdf' ? pdf : markdown)(sc);
    });
  }

  Cu.exporter = { dialog, markdown, pdf, backup, pagesOf, loadZip, safeName };
})();
