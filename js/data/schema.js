/* Modelo de datos con número de versión y migraciones.
   REGLA: nunca se borra ni se renombra un campo existente. Las migraciones solo añaden
   o transforman, y antes de migrar se guarda una copia completa (ver store.migrate). */
(function () {
  const Cu = (window.Cu = window.Cu || {});

  const SCHEMA_VERSION = 2; // v2: bloque «diagram» (esquemas) y bloques desconocidos se conservan

  const BLOCK_TYPES = ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'quote', 'callout', 'toggle', 'code', 'math', 'divider', 'image', 'table', 'diagram'];
  const TEXT_TYPES = new Set(['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'quote', 'callout', 'toggle']);
  const NESTABLE = new Set(['p', 'ul', 'ol', 'todo', 'toggle', 'quote', 'callout']); // pueden tener hijos (sangría)
  const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
  const COVERS = ['cv-g1', 'cv-g2', 'cv-g3', 'cv-g4', 'cv-g5', 'cv-g6', 'cv-g7', 'cv-g8'];

  const now = () => Date.now();
  const str = (v, d = '') => (typeof v === 'string' ? v : d);
  const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);

  /* ---------- Documentos ---------- */
  function newMeta() {
    return { schemaVersion: SCHEMA_VERSION, createdAt: now(), updatedAt: now(), settings: { theme: 'system', width: 'normal', text: 'normal' }, recent: [], backups: [] };
  }
  function normMeta(m) {
    m = m || {};
    return {
      ...m,
      schemaVersion: num(m.schemaVersion, 0),
      createdAt: num(m.createdAt, now()), updatedAt: num(m.updatedAt, now()),
      settings: { theme: 'system', width: 'normal', text: 'normal', ...(m.settings || {}) },
      recent: Array.isArray(m.recent) ? m.recent.filter((r) => r && typeof r.id === 'string').slice(0, 30) : [],
      backups: Array.isArray(m.backups) ? m.backups : [],
    };
  }
  function normSubject(s, id) {
    s = s || {};
    return { ...s, id: str(s.id, id), name: str(s.name, 'Proyecto'), icon: str(s.icon, '📘'), color: COLORS.includes(s.color) ? s.color : 'blue',
      order: num(s.order, 0), createdAt: num(s.createdAt, now()), updatedAt: num(s.updatedAt, now()), deletedAt: s.deletedAt || null };
  }
  function normPage(p, id) {
    p = p || {};
    let cover = null;
    if (p.cover && p.cover.type === 'image' && typeof p.cover.assetId === 'string') cover = { type: 'image', assetId: p.cover.assetId, pos: num(p.cover.pos, 50) };
    else if (p.cover && p.cover.type === 'gradient' && COVERS.includes(p.cover.value)) cover = { type: 'gradient', value: p.cover.value };
    return {
      ...p,
      id: str(p.id, id), title: str(p.title), icon: str(p.icon), cover,
      subjectId: p.subjectId || null, parentId: p.parentId || null, order: num(p.order, 0),
      tags: Array.isArray(p.tags) ? p.tags.filter((t) => typeof t === 'string').slice(0, 30) : [],
      favorite: !!p.favorite, favOrder: num(p.favOrder, 0),
      createdAt: num(p.createdAt, now()), updatedAt: num(p.updatedAt, now()),
      deletedAt: p.deletedAt || null, trashRoot: p.trashRoot || null,
      excerpt: str(p.excerpt), words: num(p.words, 0), links: Array.isArray(p.links) ? p.links : [], template: p.template || null,
    };
  }

  /* ---------- Bloques ---------- */
  function newBlock(type = 'p', extra = {}) {
    const b = { id: Cu.util.uid(8), type };
    if (TEXT_TYPES.has(type)) b.text = '';
    const props = defaultProps(type);
    if (props) b.props = props;
    if (NESTABLE.has(type)) b.children = [];
    return Object.assign(b, extra, extra.props ? { props: { ...props, ...extra.props } } : {});
  }
  function defaultProps(type) {
    switch (type) {
      case 'todo': return { checked: false };
      case 'callout': return { icon: '💡', color: 'yellow' };
      case 'toggle': return { open: true };
      case 'code': return { lang: 'python', code: '' };
      case 'math': return { latex: '' };
      case 'image': return { assetId: null, width: 100, caption: '', w: 0, h: 0 };
      case 'table': return { rows: [['', '', ''], ['', '', ''], ['', '', '']], header: true };
      case 'diagram': return { kind: 'concept', title: '', nodes: [], edges: [] };
      default: return null;
    }
  }
  function normBlock(b) {
    if (!b || typeof b !== 'object') return null;
    // Un tipo que esta versión no conoce (de una versión futura) se conserva tal cual, sin tocarlo
    if (typeof b.type === 'string' && b.type && !BLOCK_TYPES.includes(b.type)) return { ...b, id: str(b.id) || Cu.util.uid(8), unknown: true };
    const type = BLOCK_TYPES.includes(b.type) ? b.type : 'p';
    const out = { ...b, id: str(b.id) || Cu.util.uid(8), type };
    if (TEXT_TYPES.has(type)) out.text = str(b.text);
    const dp = defaultProps(type);
    if (dp) out.props = { ...dp, ...(b.props || {}) };
    if (type === 'diagram') {
      const P = out.props;
      P.kind = ['concept', 'mind', 'flow'].includes(P.kind) ? P.kind : 'concept';
      P.title = str(P.title);
      P.nodes = (Array.isArray(P.nodes) ? P.nodes : []).filter((n) => n && typeof n.id === 'string').map((n) => ({ id: n.id, text: str(n.text), x: num(n.x), y: num(n.y), shape: ['rect', 'pill', 'diamond'].includes(n.shape) ? n.shape : 'rect', color: COLORS.includes(n.color) ? n.color : 'gray' }));
      const ids = new Set(P.nodes.map((n) => n.id));
      P.edges = (Array.isArray(P.edges) ? P.edges : []).filter((e) => e && ids.has(e.from) && ids.has(e.to)).map((e, i) => ({ id: str(e.id) || 'e' + i, from: e.from, to: e.to, label: str(e.label) }));
    }
    if (type === 'table') {
      let rows = Array.isArray(out.props.rows) ? out.props.rows.filter(Array.isArray) : [];
      if (!rows.length) rows = [['']];
      const cols = Math.max(1, ...rows.map((r) => r.length));
      out.props.rows = rows.map((r) => Array.from({ length: cols }, (_, i) => str(r[i])));
    }
    if (NESTABLE.has(type)) out.children = Array.isArray(b.children) ? b.children.map(normBlock).filter(Boolean) : [];
    else delete out.children;
    return out;
  }
  function normContent(c, id) {
    c = c || {};
    const blocks = Array.isArray(c.blocks) ? c.blocks.map(normBlock).filter(Boolean) : [];
    return { ...c, id: str(c.id, id), blocks: blocks.length ? blocks : [newBlock('p')], updatedAt: num(c.updatedAt, 0), rev: str(c.rev), by: str(c.by) };
  }

  /* ---------- Migraciones ----------
     migrations[n] convierte datos de la versión n-1 a la n. Reciben { meta, subjects, pages, contents }
     (arrays de objetos planos) y devuelven el mismo objeto modificado. Ejemplo futuro:
       migrations[2] = (d) => { d.pages.forEach(p => { p.nuevoCampo ??= valor }); return d; }  */
  const migrations = {
    1: (d) => d, // versión inicial
    2: (d) => d, // v2 solo añade un tipo de bloque: no cambia datos existentes
  };

  Cu.schema = { SCHEMA_VERSION, BLOCK_TYPES, TEXT_TYPES, NESTABLE, COLORS, COVERS, newMeta, normMeta, normSubject, normPage, newBlock, normBlock, normContent, defaultProps, migrations };
})();
