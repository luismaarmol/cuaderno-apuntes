/* Búsqueda global por título, etiquetas, proyecto y CONTENIDO.
   El contenido se carga una vez por sesión (por tandas) y se mantiene al día al guardar.
   También sabe qué imágenes usa cada página (para borrar con seguridad desde la papelera). */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { bus, norm } = Cu.util;
  const idx = new Map(); // pageId → { blocks: [{ id, t, n }], assets: Set }
  let loaded = false, loading = null;

  /* Normaliza carácter a carácter para que las posiciones coincidan con el texto original */
  const normChars = (s) => Array.from(s).map((ch) => { const n = norm(ch); return n.length === 1 ? n : (ch.toLowerCase()[0] || ' '); }).join('');

  function put(id, blocks) {
    const out = [], assets = new Set();
    const add = (bid, txt) => { txt = (txt || '').replace(/\s+/g, ' ').trim(); if (txt) out.push({ id: bid, t: txt, n: normChars(txt) }); };
    const walk = (arr) => (arr || []).forEach((b) => {
      if (b.text) add(b.id, Cu.rt.plain(b.text));
      if (b.props) {
        if (b.type === 'code') add(b.id, b.props.code);
        if (b.type === 'math') add(b.id, b.props.latex);
        if (b.type === 'table') add(b.id, b.props.rows.map((r) => r.map(Cu.rt.plain).join(' · ')).join(' · '));
        if (b.type === 'image') { add(b.id, Cu.rt.plain(b.props.caption)); if (b.props.assetId) assets.add(b.props.assetId); }
        if (b.type === 'diagram') add(b.id, [b.props.title, ...(b.props.nodes || []).map((n) => n.text), ...(b.props.edges || []).map((e) => e.label)].filter(Boolean).join(' · '));
      }
      walk(b.children);
    });
    walk(blocks);
    idx.set(id, { blocks: out, assets });
  }
  bus.on('content-saved', ({ id, blocks }) => put(id, blocks));

  /** Carga el contenido de todas las páginas (una vez) */
  function ensure() {
    if (loaded) return Promise.resolve();
    if (loading) return loading;
    loading = (async () => {
      let after = '';
      for (let i = 0; i < 200; i++) {
        const docs = await Cu.db.getAfter('contents', after, 200);
        bus.emit('contents-batch', docs.map((d) => ({ ...d.data(), id: d.id })));
        for (const d of docs) { const data = d.data(); if (!idx.has(d.id) || !Cu.store.state.contents.has(d.id)) put(d.id, data.blocks); }
        if (docs.length < 200) break;
        after = docs[docs.length - 1].id;
      }
      for (const [id, c] of Cu.store.state.contents) put(id, c.blocks); // lo más reciente en memoria gana
      loaded = true; bus.emit('search-ready');
    })().catch((e) => { loading = null; throw e; });
    return loading;
  }
  const ready = () => loaded;

  function snippet(t, n, word) {
    const i = n.indexOf(word); if (i < 0) return null;
    const chars = Array.from(t);
    const a = Math.max(0, i - 40), b = Math.min(chars.length, i + word.length + 90);
    return { pre: (a > 0 ? '…' : '') + chars.slice(a, i).join(''), hit: chars.slice(i, i + word.length).join(''), post: chars.slice(i + word.length, b).join('') + (b < chars.length ? '…' : '') };
  }

  /** Busca en las páginas vivas. Devuelve [{ page, where, blockId, snip }] ordenado por relevancia */
  function query(q, { limit = 40 } = {}) {
    const nq = normChars(q.trim()); if (!nq) return [];
    const words = nq.split(/\s+/).filter(Boolean);
    const res = [];
    for (const p of Cu.store.livePages()) {
      const title = normChars(p.title || 'sin titulo');
      const tags = p.tags.map(normChars).join(' ');
      const subj = p.subjectId && Cu.store.subject(p.subjectId);
      const proj = subj ? normChars(subj.name) : '';
      const entry = idx.get(p.id);
      const blocks = entry ? entry.blocks : [{ id: null, t: p.excerpt, n: normChars(p.excerpt || '') }];
      const hay = title + ' ' + tags + ' ' + proj + ' ' + blocks.map((b) => b.n).join(' ');
      if (!words.every((w) => hay.includes(w))) continue;
      let score = 0, where = 'content', blockId = null, snip = null;
      if (title.includes(nq)) { score = title.startsWith(nq) ? 100 : 90; where = 'title'; }
      else if (words.every((w) => title.includes(w))) { score = 80; where = 'title'; }
      else if (words.some((w) => tags.includes(w))) { score = 60; where = 'tag'; }
      // fragmento del contenido: primero la frase exacta, si no la primera palabra
      for (const w of [nq, ...words]) {
        const b = blocks.find((x) => x.n.includes(w));
        if (b) { snip = snippet(b.t, b.n, w); blockId = b.id; if (!score) score = 40 + (w === nq ? 10 : 0) + Math.max(0, 10 - blocks.indexOf(b)); break; }
      }
      if (!score) score = 20;
      res.push({ page: p, where, blockId, snip, score: score + Math.min(5, (Date.now() - p.updatedAt < 864e5 * 7) ? 5 : 0) });
    }
    return res.sort((a, b) => b.score - a.score || b.page.updatedAt - a.page.updatedAt).slice(0, limit);
  }

  /** Imágenes usadas por páginas que NO están en el conjunto dado (para no borrar nada compartido) */
  function assetsUsedOutside(excludeIds) {
    const used = new Set();
    for (const [id, e] of idx) if (!excludeIds.has(id)) e.assets.forEach((a) => used.add(a));
    for (const p of Cu.store.state.pages.values()) if (!excludeIds.has(p.id) && p.cover && p.cover.assetId) used.add(p.cover.assetId);
    return used;
  }
  const assetsOf = (id) => (idx.get(id) ? [...idx.get(id).assets] : []);
  const forget = (id) => idx.delete(id);

  /** Texto plano de una página (bloque a bloque), o null si aún no está en el índice */
  const textOf = (id) => (idx.get(id) ? idx.get(id).blocks.map((b) => b.t) : null);
  Cu.search = { ensure, ready, query, put, assetsUsedOutside, assetsOf, forget, textOf, normChars };
})();
