/* Importar (fase 5).
   - Copia completa de Cuaderno (.zip con cuaderno.json, o el .json suelto): añade lo que falta y no toca lo que ya tienes
     (opcionalmente sustituye las páginas que ya existen). Las imágenes que ya no existan se vuelven a subir desde la copia.
   - Markdown: archivos .md sueltos o un .zip (exportación de Cuaderno, Obsidian o Notion «Markdown & CSV»).
     Respeta carpetas (subpáginas), enlaces entre archivos, imágenes, avisos <aside> de Notion y tablas CSV de Notion. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, uid } = Cu.util;
  const st = () => Cu.store;
  const L = () => Cu.layers;

  const MD = /\.(md|markdown|txt)$/i, IMG = /\.(png|jpe?g|gif|webp|svg|heic)$/i;
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', heic: 'image/heic' };
  const NOTION_ID = /\s+[0-9a-f]{32}$/i;
  const dec = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const normPath = (p) => { const out = []; for (const part of p.replace(/\\/g, '/').split('/')) { if (!part || part === '.') continue; if (part === '..') out.pop(); else out.push(part); } return out.join('/'); };
  const dirOf = (p) => p.split('/').slice(0, -1).join('/');
  const baseOf = (p) => p.split('/').pop();
  const cleanName = (n) => dec(n).replace(/\.(md|markdown|txt|csv)$/i, '').replace(/_all$/i, '').replace(NOTION_ID, '').trim() || 'Sin título';
  const keyOf = (p) => normPath(dec(p)).replace(/\.(md|markdown|txt|csv)$/i, '').replace(/_all$/i, '').toLowerCase();

  /* ---------- Elegir archivos ---------- */
  function pick() {
    if (st().state.readOnly) { L().toast('Modo solo lectura: no se puede importar ahora.', { err: true }); return; }
    const inp = h('input', { type: 'file', multiple: true, accept: '.zip,.json,.md,.markdown,.txt,.csv,application/zip,application/json,text/markdown,text/plain', style: { display: 'none' } });
    inp.addEventListener('change', () => { const fs = [...inp.files]; inp.remove(); if (fs.length) handle(fs); });
    document.body.append(inp); inp.click();
  }

  async function handle(files) {
    let entries = [];
    try {
      for (const f of files) {
        if (/\.zip$/i.test(f.name) || f.type === 'application/zip') entries = entries.concat(await unzip(f, ''));
        else entries.push({ path: f.name, blob: f });
      }
    } catch (e) { console.error(e); L().toast('No se ha podido abrir el archivo. ¿Es un .zip válido?', { err: true }); return; }
    // ¿Copia de Cuaderno?
    const json = entries.find((e) => /(^|\/)cuaderno\.json$/i.test(e.path)) || (entries.length === 1 && /\.json$/i.test(entries[0].path) ? entries[0] : null);
    if (json) {
      let data;
      try { data = JSON.parse(await json.blob.text()); } catch (e) { L().toast('El archivo .json no se puede leer.', { err: true }); return; }
      if (!data || data.app !== 'Cuaderno' || !Array.isArray(data.pages)) { L().toast('Ese .json no es una copia de Cuaderno.', { err: true }); return; }
      return restoreDialog(data, entries);
    }
    const mds = entries.filter((e) => MD.test(e.path) || /\.csv$/i.test(e.path));
    if (!mds.length) { L().toast('No he encontrado notas (.md) ni una copia de Cuaderno en lo que has elegido.', { err: true }); return; }
    let name = files.length === 1 ? cleanName(files[0].name.replace(/\.zip$/i, '')) : 'Importado';
    const rootMd = mds.filter((e) => MD.test(e.path) && !normPath(e.path).includes('/'));
    if (rootMd.length === 1) name = cleanName(baseOf(rootMd[0].path));
    else if (/^export[-_ ]|^[0-9a-f-]{20,}$/i.test(name)) name = 'Importado de Notion';
    mdDialog(entries, name);
  }
  async function unzip(file, prefix, depth = 0) {
    const JSZip = await Cu.exporter.loadZip();
    const z = await JSZip.loadAsync(file);
    const out = [];
    for (const [name, f] of Object.entries(z.files)) {
      if (f.dir || /(^|\/)(__MACOSX|\.DS_Store)/.test(name)) continue;
      const blob = await f.async('blob');
      if (/\.zip$/i.test(name) && depth < 1) out.push(...(await unzip(blob, prefix, depth + 1))); // Notion a veces mete un zip dentro de otro
      else out.push({ path: prefix + name, blob });
    }
    return out;
  }

  /* ---------- Progreso ---------- */
  function progress(title) {
    const txt = h('span', { text: 'Preparando…' }); const bar = h('i', { style: { width: '0%' } });
    const d = L().dialog({ title, body: h('div', { class: 'xp-prog' }, h('div', { class: 'ai-status' }, h('span', { class: 'spin' }), txt), h('div', { class: 'meter' }, bar)) });
    return { set(t, f) { txt.textContent = t; if (f != null) bar.style.width = Math.round(f * 100) + '%'; }, close() { d.close(); } };
  }
  const walkBlocks = (bs, fn) => (bs || []).forEach((b) => { fn(b); walkBlocks(b.children, fn); });

  /* =========================================================
     Restaurar una copia completa
     ========================================================= */
  function restoreDialog(data, entries) {
    const S = Cu.schema;
    if ((data.schemaVersion || 1) > S.SCHEMA_VERSION) { L().toast('Esa copia es de una versión más nueva de Cuaderno. Recarga la app y vuelve a probar.', { err: true }); return; }
    const has = (map, id) => map.has(id);
    const newPages = data.pages.filter((p) => !has(st().state.pages, p.id));
    const newSubj = (data.subjects || []).filter((s) => !has(st().state.subjects, s.id));
    const same = data.pages.length - newPages.length;
    const chk = h('input', { type: 'checkbox', id: 'imp-replace' });
    const body = h('div', { class: 'imp-sum' },
      h('p', { text: `Copia del ${Cu.util.fmtFull(data.exportedAt)}: ${data.pages.filter((p) => !p.deletedAt).length} páginas, ${(data.subjects || []).filter((s) => !s.deletedAt).length} proyectos, ${(data.decks || []).length} mazos de estudio y ${Object.keys(data.images || {}).length} imágenes.` }),
      h('p', { text: newPages.length || newSubj.length ? `Se añadirán ${newPages.length} páginas y ${newSubj.length} proyectos que ahora no tienes.` : 'Ya tienes todas las páginas de esta copia.' }),
      same ? h('label', { class: 'ai-check', for: 'imp-replace' }, chk, h('span', { text: `Sustituir también las ${same} páginas que ya tengo por la versión de la copia` })) : null,
      h('p', { class: 'ai-note', text: 'No se borra nada. Si sustituyes páginas, la versión actual se pierde; haz antes una copia si no estás seguro.' }));
    L().dialog({ title: 'Restaurar copia', body, actions: [{ label: 'Cancelar' }, { label: 'Restaurar', primary: true, onClick: () => { restore(data, entries, { replace: chk.checked }); } }] });
  }

  async function restore(data, entries, { replace }) {
    const S = Cu.schema; const D = Cu.db;
    const pr = progress('Restaurando copia');
    try {
      for (let v = (data.schemaVersion || 1) + 1; v <= S.SCHEMA_VERSION; v++) if (S.migrations[v]) data = S.migrations[v](data);
      const want = (map, x) => replace || !map.has(x.id);
      const subjects = (data.subjects || []).filter((s) => !st().state.subjects.has(s.id));
      const pages = data.pages.filter((p) => want(st().state.pages, p));
      const pageIds = new Set(pages.map((p) => p.id));
      const contents = (data.contents || []).filter((c) => pageIds.has(c.id));
      // imágenes que hacen falta
      const need = new Set();
      pages.forEach((p) => { if (p.cover && p.cover.type === 'image' && p.cover.assetId) need.add(p.cover.assetId); });
      contents.forEach((c) => walkBlocks(c.blocks, (b) => { if (b.type === 'image' && b.props && b.props.assetId) need.add(b.props.assetId); }));
      const byPath = new Map(entries.map((e) => [normPath(e.path).replace(/^.*?(imagenes\/)/, '$1'), e.blob]));
      const remap = {}; let k = 0, lost = 0;
      for (const id of need) {
        pr.set(`Comprobando imágenes (${++k} de ${need.size})`, (k / Math.max(1, need.size)) * 0.5);
        let ok = false;
        try { const r = await fetch(Cu.images.url(id), { method: 'HEAD' }); ok = r.ok; } catch (e) { try { const r = await fetch(Cu.images.url(id)); ok = r.ok; } catch (e2) { ok = false; } }
        if (ok) continue;
        const path = data.images && data.images[id]; const blob = path && byPath.get(path);
        if (!blob) { lost++; continue; }
        const ext = (path.split('.').pop() || 'jpg').toLowerCase();
        try { const up = await Cu.images.upload(new Blob([blob], { type: MIME[ext] || 'image/jpeg' })); remap[id] = up.id; } catch (e) { lost++; }
      }
      if (Object.keys(remap).length) {
        pages.forEach((p) => { if (p.cover && remap[p.cover.assetId]) p.cover.assetId = remap[p.cover.assetId]; });
        contents.forEach((c) => walkBlocks(c.blocks, (b) => { if (b.type === 'image' && b.props && remap[b.props.assetId]) b.props.assetId = remap[b.props.assetId]; }));
      }
      // escribir
      const total = subjects.length + pages.length + contents.length; let n = 0;
      const step = () => pr.set(`Guardando (${++n} de ${total})`, 0.5 + (n / Math.max(1, total)) * 0.45);
      for (const s of subjects) { await D.write('subjects', s.id, 'set', S.normSubject(s, s.id)); step(); }
      for (const p of pages) { await D.write('pages', p.id, 'set', S.normPage(p, p.id)); step(); }
      for (const c of contents) {
        const nc = S.normContent(c, c.id); nc.updatedAt = Date.now();
        await D.write('contents', c.id, 'set', nc); st().state.contents.delete(c.id); Cu.search.put(c.id, nc.blocks); step();
      }
      // mazos y chats que falten
      for (const [col, list] of [['decks', data.decks || []], ['chats', data.chats || []]]) {
        for (const x of list) { try { const s = await D.get(col, x.id); if (!s.exists) await D.write(col, x.id, 'set', x); } catch (e) { /* no crítico */ } }
      }
      pr.close();
      L().toast(`Copia restaurada: ${pages.length} páginas${subjects.length ? ' y ' + subjects.length + ' proyectos' : ''}.${lost ? ` ${lost} imágenes no estaban en la copia.` : ''}`, { ms: 6000 });
      if (Cu.app.route.name === 'page') Cu.app.navigate('p-' + Cu.app.route.page);
    } catch (e) { pr.close(); console.error(e); L().toast('No se ha podido restaurar la copia.' + (e && e.code ? ' (' + e.code + ')' : ''), { err: true }); }
  }

  /* =========================================================
     Markdown / Notion / Obsidian
     ========================================================= */
  function frontMatter(text) {
    const m = text.match(/^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (!m) return { fm: {}, body: text.replace(/^﻿/, '') };
    const fm = {};
    m[1].split(/\r?\n/).forEach((l) => {
      const x = l.match(/^([\wáéíóúñ-]+):\s*(.*)$/i); if (!x) return;
      let v = x[2].trim();
      if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      else v = v.replace(/^["']|["']$/g, '').replace(/\\"/g, '"');
      fm[x[1].toLowerCase()] = v;
    });
    return { fm, body: text.slice(m[0].length) };
  }
  function parseCSV(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim()));
  }

  function mdDialog(entries, zipName) {
    const files = entries.filter((e) => MD.test(e.path) || /\.csv$/i.test(e.path));
    // ¿la exportación trae proyectos? (carpetas de primer nivel sin nota propia, o «proyecto:» en el encabezado)
    const keys = new Set(files.map((f) => keyOf(f.path)));
    const tops = [...new Set(files.map((f) => normPath(dec(f.path)).split('/')).filter((p) => p.length > 1).map((p) => p[0]))].filter((t) => !keys.has(t.toLowerCase()));
    const opts = [['new', `Proyecto nuevo: «${zipName}»`]];
    if (tops.length > 1) opts.unshift(['folders', `Cada carpeta principal como proyecto (${tops.length})`]);
    st().subjectsSorted().forEach((s) => opts.push(['s:' + s.id, 'Proyecto: ' + s.name]));
    opts.push(['none', 'Sin proyecto']);
    const sel = h('select', { class: 'select', id: 'imp-dest', 'aria-label': 'Dónde importar' }, opts.map(([v, l]) => h('option', { value: v, text: l })));
    const nMd = files.filter((f) => MD.test(f.path)).length, nCsv = files.length - nMd, nImg = entries.filter((e) => IMG.test(e.path)).length;
    const body = h('div', { class: 'ai-body' },
      h('p', { text: `${nMd} ${nMd === 1 ? 'nota' : 'notas'}${nCsv ? `, ${nCsv} ${nCsv === 1 ? 'tabla' : 'tablas'}` : ''}${nImg ? ` y ${nImg} ${nImg === 1 ? 'imagen' : 'imágenes'}` : ''}.` }),
      h('label', { class: 'label', for: 'imp-dest', text: 'Dónde ponerlas' }), sel,
      h('p', { class: 'ai-note', text: 'Las carpetas se convierten en subpáginas y los enlaces entre notas siguen funcionando. Funciona con exportaciones de Cuaderno, Obsidian y Notion («Markdown y CSV»).' }));
    L().dialog({ title: 'Importar notas', body, actions: [{ label: 'Cancelar' }, { label: 'Importar', primary: true, onClick: () => { importMd(entries, sel.value, zipName); } }] });
  }

  async function importMd(entries, dest, zipName) {
    const pr = progress('Importando notas');
    try {
      const files = entries.filter((e) => MD.test(e.path) || /\.csv$/i.test(e.path));
      // Notion exporta «Tabla.csv» y «Tabla_all.csv»: se usa la completa
      const allCsv = new Set(files.filter((f) => /_all\.csv$/i.test(f.path)).map((f) => keyOf(f.path)));
      const use = files.filter((f) => !(/\.csv$/i.test(f.path) && !/_all\.csv$/i.test(f.path) && allCsv.has(keyOf(f.path))));
      const imgs = new Map(entries.filter((e) => IMG.test(e.path)).map((e) => [normPath(dec(e.path)).toLowerCase(), e]));
      const folderMode = dest === 'folders';
      // 1) nodos
      const nodes = new Map(); // key → node
      for (const f of use) {
        const path = normPath(dec(f.path)); const key = keyOf(f.path);
        nodes.set(key, { key, path, dir: dirOf(path), file: f, id: uid(10), title: cleanName(baseOf(path)), csv: /\.csv$/i.test(path), kids: [] });
      }
      // carpetas sin nota propia → página contenedora (o proyecto, en el modo «carpetas»)
      const projects = new Map(); // nombre carpeta → subjectId
      const ensureFolder = (dirPath) => {
        if (!dirPath) return null;
        const k = dirPath.toLowerCase();
        if (nodes.has(k)) return nodes.get(k);
        if (folderMode && !dirPath.includes('/')) return null; // primer nivel = proyecto
        const n = { key: k, path: dirPath, dir: dirOf(dirPath), id: uid(10), title: cleanName(baseOf(dirPath)), folder: true, kids: [] };
        nodes.set(k, n); return n;
      };
      for (const n of [...nodes.values()]) { let d = n.dir; while (d) { ensureFolder(d); d = dirOf(d); } }
      const roots = [];
      for (const n of nodes.values()) { const parent = n.dir && nodes.get(n.dir.toLowerCase()); if (parent && parent !== n) parent.kids.push(n); else roots.push(n); }
      // 2) destino
      let baseSubject = null;
      if (dest === 'new') baseSubject = st().createSubject(zipName).id;
      else if (dest.startsWith('s:')) baseSubject = dest.slice(2);
      const subjectFor = (n) => {
        if (!folderMode) return baseSubject;
        const top = n.path.split('/')[0];
        if (!n.path.includes('/') ) return null;
        if (!projects.has(top)) { const name = cleanName(top); const ex = st().subjectsSorted().find((s) => Cu.util.norm(s.name) === Cu.util.norm(name)); projects.set(top, ex ? ex.id : st().createSubject(name).id); }
        return projects.get(top);
      };
      // 3) convertir cada nota
      const byPath = new Map([...nodes.values()].filter((n) => !n.folder).map((n) => [n.path.toLowerCase().replace(/\.(md|markdown|txt|csv)$/i, '').replace(/_all$/i, ''), n]));
      const titles = new Map([...nodes.values()].map((x) => [Cu.util.norm(x.title), x]));
      const pendingImgs = new Map(); // ruta → [bloques]
      let i = 0; const total = nodes.size;
      for (const n of nodes.values()) {
        pr.set(`Leyendo ${++i} de ${total}`, (i / total) * 0.35);
        if (n.folder) { n.blocks = [Cu.schema.newBlock('p')]; continue; }
        const text = await n.file.blob.text();
        if (n.csv) { const rows = parseCSV(text).slice(0, 300); n.blocks = rows.length ? [Cu.schema.newBlock('table', { props: { header: true, rows: rows.map((r) => r.map((c) => Cu.util.esc(c))) } })] : [Cu.schema.newBlock('p')]; continue; }
        const { fm, body } = frontMatter(text);
        let md = body;
        const h1 = md.match(/^\s*#\s+(.+)\s*(\r?\n|$)/);
        if (fm.titulo || fm.title) n.title = String(fm.titulo || fm.title);
        else if (h1) n.title = h1[1].trim();
        if (h1 && Cu.util.norm(h1[1].trim()) === Cu.util.norm(n.title)) md = md.slice(h1[0].length);
        const tags = fm.etiquetas || fm.tags; n.tags = Array.isArray(tags) ? tags.map(String).slice(0, 20) : typeof tags === 'string' && tags ? tags.split(/[,\s]+/).filter(Boolean).slice(0, 20) : [];
        n.icon = typeof fm.icono === 'string' ? fm.icono : '';
        const ts = (v) => { const t = Date.parse(v); return isNaN(t) ? null : t; };
        n.createdAt = ts(fm.creada || fm.created); n.updatedAt = ts(fm.actualizada || fm.updated);
        const resolve = (href) => normPath((n.dir ? n.dir + '/' : '') + dec(href.split('#')[0]));
        n.blocks = Cu.md.toBlocks(md, {
          link: (href) => {
            if (/^[a-z]+:/i.test(href)) return null;
            const t = byPath.get(resolve(href).toLowerCase().replace(/\.(md|markdown|txt|csv)$/i, '').replace(/_all$/i, ''));
            return t ? '#p-' + t.id : null;
          },
          wiki: (t) => { const x = titles.get(Cu.util.norm(t.split('|')[0].trim())); return x ? '#p-' + x.id : null; },
          image: (src, alt) => {
            if (/^https?:/i.test(src)) return Cu.schema.newBlock('p', { text: `<a href="${Cu.util.esc(src)}">${Cu.util.esc(alt || 'Imagen')}</a>` });
            const p = resolve(src).toLowerCase(); const e = imgs.get(p);
            if (!e) return Cu.schema.newBlock('p', { text: '<i>[Imagen no incluida: ' + Cu.util.esc(alt || baseOf(src)) + ']</i>' });
            const b = Cu.schema.newBlock('image', { props: { caption: alt && !/^(imagen|image|untitled)/i.test(alt) && !IMG.test(alt) ? Cu.util.esc(alt) : '', width: 100 } });
            if (!pendingImgs.has(p)) pendingImgs.set(p, []); pendingImgs.get(p).push(b);
            return b;
          },
        });
        if (!n.blocks.length) n.blocks = [Cu.schema.newBlock('p')];
      }
      // 4) subir imágenes
      let k = 0;
      for (const [p, blocks] of pendingImgs) {
        pr.set(`Subiendo imagen ${++k} de ${pendingImgs.size}`, 0.35 + (k / pendingImgs.size) * 0.4);
        const e = imgs.get(p); const ext = (p.split('.').pop() || '').toLowerCase();
        try {
          const c = await Cu.images.compress(new File([e.blob], baseOf(p), { type: MIME[ext] || 'image/jpeg' }));
          const up = await Cu.images.upload(c.blob);
          blocks.forEach((b) => Object.assign(b.props, { assetId: up.id, w: c.w, h: c.h }));
        } catch (err) { blocks.forEach((b) => { b.type = 'p'; b.text = '<i>[No se pudo subir la imagen ' + Cu.util.esc(baseOf(p)) + (err && err.code ? ' (' + err.code + ')' : '') + ']</i>'; b.props = {}; }); }
      }
      // 5) crear páginas (padres antes que hijos), en orden natural de nombre
      const cmp = (a, b) => a.title.localeCompare(b.title, 'es', { numeric: true, sensitivity: 'base' });
      let made = 0; const first = [];
      const create = (n, parentId) => {
        pr.set(`Creando páginas (${++made} de ${total})`, 0.75 + (made / total) * 0.25);
        const chunks = split(n.blocks);
        const p = st().createPage({ id: n.id, parentId, subjectId: parentId ? undefined : subjectFor(n), title: n.title, icon: n.icon || (n.folder ? '📁' : n.csv ? '📊' : ''), tags: n.tags || [], blocks: chunks[0], createdAt: n.createdAt, updatedAt: n.updatedAt });
        if (!p) return;
        if (!parentId) first.push(p);
        chunks.slice(1).forEach((c, j) => st().createPage({ parentId: p.id, title: n.title + ' (continuación ' + (j + 2) + ')', blocks: c }));
        n.kids.sort(cmp).forEach((kid) => create(kid, p.id));
      };
      roots.sort(cmp).forEach((r) => create(r, null));
      pr.close();
      Cu.sidebar.render();
      L().toast(`${made} páginas importadas${pendingImgs.size ? ` con ${pendingImgs.size} imágenes` : ''}.`, { ms: 4000 });
      if (baseSubject) Cu.app.navigate('s-' + baseSubject); else if (first[0]) Cu.app.navigate('p-' + first[0].id);
    } catch (e) { pr.close(); console.error(e); L().toast('No se ha podido importar.' + (e && e.code ? ' (' + e.code + ')' : ''), { err: true }); }
  }
  // Un documento de contenido no puede pasar de 256 KiB: las notas enormes se parten en subpáginas
  function split(blocks) {
    const out = []; let cur = [], size = 0;
    for (const b of blocks) { const s = JSON.stringify(b).length; if (cur.length && size + s > 200000) { out.push(cur); cur = []; size = 0; } cur.push(b); size += s; }
    out.push(cur.length ? cur : [Cu.schema.newBlock('p')]);
    return out;
  }

  Cu.importer = { pick, handle };
})();
