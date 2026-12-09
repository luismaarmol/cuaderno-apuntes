/* Tipos de bloque: metadatos para menús y construcción del DOM de cada bloque.
   Los eventos se gestionan en editor.js (delegación), aquí solo se pinta. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h } = Cu.util;

  const TYPES = [
    { type: 'p', label: 'Texto', icon: 'text', desc: 'Párrafo normal', kw: 'texto parrafo text p' },
    { type: 'h1', label: 'Título 1', glyph: 'H1', desc: 'Título de sección grande', kw: 'titulo encabezado heading h1' },
    { type: 'h2', label: 'Título 2', glyph: 'H2', desc: 'Título mediano', kw: 'titulo encabezado heading h2 subtitulo' },
    { type: 'h3', label: 'Título 3', glyph: 'H3', desc: 'Título pequeño', kw: 'titulo encabezado heading h3' },
    { type: 'ul', label: 'Lista con viñetas', icon: 'list', desc: 'Lista sencilla', kw: 'lista vinetas bullet ul puntos' },
    { type: 'ol', label: 'Lista numerada', icon: 'listNum', desc: '1, 2, 3…', kw: 'lista numerada ordenada ol numeros' },
    { type: 'todo', label: 'Lista de tareas', icon: 'todo', desc: 'Casillas para marcar', kw: 'checklist tareas todo casillas check' },
    { type: 'toggle', label: 'Desplegable', icon: 'toggle', desc: 'Contenido que se pliega', kw: 'desplegable toggle plegable acordeon' },
    { type: 'callout', label: 'Aviso destacado', icon: 'callout', desc: 'Recuadro de color con icono', kw: 'callout aviso nota destacado importante recuadro' },
    { type: 'quote', label: 'Cita', icon: 'quote', desc: 'Texto citado', kw: 'cita quote' },
    { type: 'table', label: 'Tabla', icon: 'table', desc: 'Filas y columnas', kw: 'tabla table filas columnas' },
    { type: 'code', label: 'Código', icon: 'code', desc: 'Con resaltado de sintaxis', kw: 'codigo code programacion python sql r' },
    { type: 'math', label: 'Fórmula', icon: 'sigma', desc: 'Ecuación en LaTeX', kw: 'formula ecuacion latex matematicas math' },
    { type: 'image', label: 'Imagen', icon: 'image', desc: 'Subir, pegar o arrastrar', kw: 'imagen foto picture galeria' },
    { type: 'divider', label: 'Separador', icon: 'minus', desc: 'Línea horizontal', kw: 'separador linea divider' },
    { type: 'diagram', label: 'Esquema', icon: 'diagram', desc: 'Lienzo con nodos y flechas', kw: 'esquema mapa conceptual mental diagrama flujo flechas lienzo' },
  ];
  const byType = Object.fromEntries(TYPES.map((t) => [t.type, t]));
  const CONVERTIBLE = ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'toggle', 'callout', 'quote'];
  const LANGS = [['plaintext', 'Texto'], ['python', 'Python'], ['r', 'R'], ['sql', 'SQL'], ['javascript', 'JavaScript'], ['java', 'Java'], ['c', 'C'], ['cpp', 'C++'], ['bash', 'Terminal'], ['json', 'JSON'], ['markdown', 'Markdown'], ['xml', 'HTML/XML'], ['css', 'CSS'], ['latex', 'LaTeX']];
  const PH = { p: '', h1: 'Título 1', h2: 'Título 2', h3: 'Título 3', ul: 'Lista', ol: 'Lista', todo: 'Tarea', quote: 'Cita', callout: 'Escribe algo…', toggle: 'Desplegable' };

  function rt(b, cls = '', label) {
    const el = h('div', { class: 'rt ' + cls, contenteditable: 'true', 'data-f': 'text', 'data-bid': b.id, 'data-nav': '', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label || byType[b.type].label, spellcheck: 'true' });
    el.innerHTML = b.text || '';
    const ph = b.type === 'p' ? (Cu.util.isTouch() ? 'Escribe o pulsa + para insertar' : 'Escribe o pulsa «/» para insertar') : PH[b.type];
    if (ph) el.dataset.ph = ph;
    if (Cu.rt.isEmpty(el)) el.setAttribute('data-empty', '');
    return el;
  }

  /** Construye el elemento de un bloque (sin hijos; editor.js añade los hijos) */
  const label = (type) => (byType[type] ? byType[type].label : 'Bloque');
  function build(b, ctx = {}) {
    const blk = h('div', { class: 'blk', 'data-id': b.id, 'data-type': b.type, 'data-depth': ctx.depth || 0 });
    const gutter = h('div', { class: 'blk-gutter', 'aria-hidden': 'true' },
      Cu.ibtn('plus', 'Insertar bloque debajo', { class: 'add', tabindex: '-1', 'data-act': 'add' }),
      Cu.ibtn('grip', 'Mover o abrir opciones del bloque', { class: 'handle', tabindex: '-1', 'data-act': 'handle' }));
    const main = h('div', { class: 'blk-main' });
    const row = h('div', { class: 'blk-row' }, gutter);
    switch (b.type) {
      case 'h1': case 'h2': case 'h3': { const e = rt(b, b.type); e.setAttribute('role', 'heading'); e.setAttribute('aria-level', b.type[1]); main.append(e); row.append(main); break; }
      case 'ul': row.append(h('span', { class: 'mk bullet', 'aria-hidden': 'true' })); main.append(rt(b)); row.append(main); break;
      case 'ol': row.append(h('span', { class: 'mk num', 'aria-hidden': 'true', text: (ctx.number || 1) + '.' })); main.append(rt(b)); row.append(main); break;
      case 'todo': {
        const c = h('input', { type: 'checkbox', class: 'chk', 'aria-label': 'Marcar tarea como hecha', 'data-act': 'check' }); c.checked = !!b.props.checked;
        if (b.props.checked) blk.classList.add('done');
        row.append(h('label', { class: 'chk-hit' }, c)); main.append(rt(b)); row.append(main); break;
      }
      case 'toggle': {
        if (b.props.open) blk.classList.add('open');
        row.append(h('button', { type: 'button', class: 'tgl', 'aria-label': b.props.open ? 'Plegar' : 'Desplegar', 'aria-expanded': String(!!b.props.open), 'data-act': 'toggle', html: Cu.icon('tri') }));
        main.append(rt(b)); row.append(main); break;
      }
      case 'callout': {
        const box = h('div', { class: 'callout', 'data-c': b.props.color },
          h('button', { type: 'button', class: 'cico', 'aria-label': 'Cambiar icono y color del aviso', 'data-act': 'callout', text: b.props.icon || '💡' }), rt(b));
        main.append(box); row.append(main); break;
      }
      case 'quote': main.append(rt(b)); row.append(main); break;
      case 'divider': main.setAttribute('tabindex', '0'); main.setAttribute('data-nav', ''); main.setAttribute('aria-label', 'Separador'); main.append(h('hr')); row.append(main); break;
      case 'code': main.append(buildCode(b)); row.append(main); break;
      case 'math': main.append(buildMath(b)); row.append(main); break;
      case 'image': main.append(buildImage(b)); row.append(main); break;
      case 'table': main.append(buildTable(b)); row.append(main); break;
      case 'diagram': main.append(buildDiagram(b)); row.append(main); break;
      default:
        if (b.unknown) { main.setAttribute('tabindex', '0'); main.setAttribute('data-nav', ''); main.append(h('div', { class: 'unk', text: 'Este bloque se creó con una versión más nueva de Cuaderno. Recarga la app para verlo.' })); }
        else main.append(rt(b));
        row.append(main);
    }
    blk.append(row);
    if (b.children) blk.append(h('div', { class: 'blk-children', role: 'group' }));
    return blk;
  }

  /* ---------- Código ---------- */
  function buildCode(b) {
    const sel = h('select', { 'aria-label': 'Lenguaje del código', 'data-act': 'lang' }, LANGS.map(([v, l]) => h('option', { value: v, text: l, selected: v === b.props.lang })));
    const code = h('code', { contenteditable: 'true', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off', 'data-f': 'code', 'data-bid': b.id, 'data-nav': '', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Código' });
    const src = b.props.code || '';
    code.textContent = src + (src.endsWith('\n') ? '\n' : ''); // un salto final necesita otro para verse
    highlight(code, b.props.lang);
    return h('div', { class: 'code-blk' }, h('div', { class: 'code-head' }, sel, Cu.ibtn('copy', 'Copiar código', { 'data-act': 'copy-code' })), h('pre', null, code));
  }
  function highlight(codeEl, lang) {
    if (document.activeElement === codeEl) return;
    const txt = codeEl.textContent;
    const run = () => {
      if (document.activeElement === codeEl || !window.hljs) return;
      try {
        const l = lang && lang !== 'plaintext' && window.hljs.getLanguage(lang) ? lang : null;
        codeEl.innerHTML = l ? window.hljs.highlight(txt, { language: l, ignoreIllegals: true }).value : Cu.util.esc(txt);
      } catch (e) { codeEl.textContent = txt; }
    };
    if (window.hljs) run(); else Cu.util.loadScript('vendor/hljs/highlight.min.js').then(run).catch(() => {});
  }

  /* ---------- Fórmulas (KaTeX) ---------- */
  function loadKatex() { return Promise.all([Cu.util.loadCss('vendor/katex/katex.min.css'), Cu.util.loadScript('vendor/katex/katex.min.js')]); }
  function renderMath(el, latex) {
    el.classList.remove('err', 'empty');
    if (!latex.trim()) { el.classList.add('empty'); el.innerHTML = Cu.icon('sigma') + '<span>Toca para escribir una fórmula (LaTeX)</span>'; if (!Cu.util.isTouch()) el.lastChild.textContent = 'Haz clic para escribir una fórmula (LaTeX)'; return; }
    const go = () => { try { window.katex.render(latex, el, { displayMode: true, throwOnError: true, strict: 'ignore' }); } catch (e) { el.classList.add('err'); el.textContent = 'Error en la fórmula: ' + (e.message || '').replace(/^KaTeX parse error: /, ''); } };
    if (window.katex) go(); else { el.textContent = latex; loadKatex().then(go).catch(() => {}); }
  }
  function buildMath(b) {
    const v = h('div', { class: 'math-view', tabindex: '0', role: 'button', 'aria-label': 'Fórmula: pulsa para editar', 'data-nav': '', 'data-act': 'math-edit', 'data-bid': b.id });
    renderMath(v, b.props.latex || '');
    return h('div', { class: 'math-blk' }, v);
  }

  /* ---------- Imagen ---------- */
  function buildImage(b) {
    const p = b.props;
    const fig = h('figure', { class: 'img-blk', style: { '--w': (p.width || 100) + '%', margin: '8px 0' } });
    const frame = h('div', { class: 'img-frame', tabindex: '0', 'data-nav': '', role: 'img', 'aria-label': Cu.rt.plain(p.caption) || 'Imagen' });
    if (p.assetId || p._local) {
      const img = h('img', { alt: Cu.rt.plain(p.caption) || '', loading: 'lazy', decoding: 'async', src: p._local || Cu.images.url(p.assetId), draggable: 'false' });
      if (p.w && p.h) { img.width = p.w; img.height = p.h; }
      img.addEventListener('error', () => { if (!p._local) frame.replaceChildren(h('div', { class: 'img-ph', html: Cu.icon('alert') + '<span>No se puede mostrar esta imagen</span>' })); });
      frame.append(img, h('span', { class: 'img-h l', 'data-act': 'img-resize', 'data-side': 'l', 'aria-hidden': 'true' }), h('span', { class: 'img-h r', 'data-act': 'img-resize', 'data-side': 'r', 'aria-hidden': 'true' }));
      if (p._uploading) { frame.classList.add('loading'); frame.append(h('div', { class: 'img-state' }, h('span', { class: 'spin' }), 'Subiendo…')); }
      if (p._error) frame.append(h('div', { class: 'img-state' }, h('span', { text: p._error }), h('button', { type: 'button', class: 'btn', 'data-act': 'img-retry', text: 'Reintentar' })));
    } else {
      frame.append(h('button', { type: 'button', class: 'img-ph', style: { width: '100%' }, 'data-act': 'img-pick', html: Cu.icon('image') + '<span>Añadir una imagen: sube, pega o arrastra</span>' }));
    }
    const cap = h('figcaption', { class: 'rt', contenteditable: 'true', 'data-f': 'caption', 'data-bid': b.id, 'data-ph': 'Pie de foto…', 'aria-label': 'Pie de foto' });
    cap.innerHTML = p.caption || '';
    if (Cu.rt.isEmpty(cap)) cap.setAttribute('data-empty', '');
    fig.append(frame, cap);
    return fig;
  }

  /* ---------- Esquema ---------- */
  function buildDiagram(b) {
    const P = b.props;
    const fig = h('figure', { class: 'dg-blk', style: { margin: '8px 0' } });
    if (!P.nodes.length) { fig.append(h('button', { type: 'button', class: 'img-ph', style: { width: '100%' }, 'data-act': 'dg-edit', html: Cu.icon('diagram') + '<span>Esquema vacío: pulsa para editarlo</span>' })); return fig; }
    const frame = h('div', { class: 'dg-frame', tabindex: '0', 'data-nav': '', role: 'button', 'aria-label': 'Esquema' + (P.title ? ' «' + P.title + '»' : '') + ': pulsa para editar', 'data-act': 'dg-edit' });
    frame.innerHTML = Cu.diagram.preview(P);
    const acts = h('div', { class: 'dg-acts' },
      h('span', { class: 'dg-cap', text: (P.title ? P.title + ' · ' : '') + Cu.diagram.KIND_NAME[P.kind] }),
      h('button', { type: 'button', class: 'btn', 'data-act': 'dg-edit', html: Cu.icon('edit', 'ic-sm') + 'Editar' }),
      h('button', { type: 'button', class: 'btn', 'data-act': 'dg-png', html: Cu.icon('upload', 'ic-sm') + 'PNG' }));
    fig.append(frame, acts);
    return fig;
  }

  /* ---------- Tabla ---------- */
  function buildTable(b) {
    const t = h('table', { role: 'table' });
    b.props.rows.forEach((r, ri) => {
      const tr = h('tr', { class: ri === 0 && b.props.header ? 'hd' : '' });
      r.forEach((cell, ci) => {
        const c = h('div', { class: 'rt', contenteditable: 'true', 'data-f': 'cell', 'data-bid': b.id, 'data-r': ri, 'data-c': ci, role: 'textbox', 'aria-label': `Fila ${ri + 1}, columna ${ci + 1}` });
        if (ri === 0 && ci === 0) c.setAttribute('data-nav', '');
        c.innerHTML = cell || '';
        tr.append(h('td', null, c));
      });
      t.append(tr);
    });
    return h('div', { class: 'tbl-blk' }, h('div', { class: 'tbl-scroll' }, t),
      h('div', { class: 'tbl-acts' },
        h('button', { type: 'button', class: 'btn', 'data-act': 'tbl-row', html: Cu.icon('plus', 'ic-sm') + 'Fila' }),
        h('button', { type: 'button', class: 'btn', 'data-act': 'tbl-col', html: Cu.icon('plus', 'ic-sm') + 'Columna' }),
        h('button', { type: 'button', class: 'btn', 'data-act': 'tbl-menu', html: Cu.icon('more', 'ic-sm') + 'Tabla' })));
  }

  /** Pinta bloques en modo solo lectura (vistas previas de IA, respuestas del chat) */
  function readonly(blocks) {
    const wrap = h('div', { class: 'editor ai-mini' });
    const add = (arr, parent, depth) => { let n = 0; arr.forEach((b) => { n = b.type === 'ol' ? n + 1 : 0; const el = build(b, { depth, number: n }); const kids = el.querySelector(':scope > .blk-children'); if (kids && b.children) add(b.children, kids, depth + 1); parent.append(el); }); };
    add(blocks, wrap, 0);
    wrap.querySelectorAll('[contenteditable]').forEach((x) => x.removeAttribute('contenteditable'));
    wrap.querySelectorAll('.blk-gutter, .tbl-acts, .code-head .ibtn, .dg-acts').forEach((x) => x.remove());
    wrap.querySelectorAll('[data-empty]').forEach((x) => x.removeAttribute('data-empty'));
    wrap.querySelectorAll('[data-nav], [tabindex], [data-act]').forEach((x) => { x.removeAttribute('data-nav'); x.removeAttribute('tabindex'); x.removeAttribute('data-act'); });
    if (Cu.links) Cu.links.refresh(wrap);
    return wrap;
  }

  Cu.blocks = { TYPES, byType, label, CONVERTIBLE, LANGS, build, readonly, highlight, renderMath, loadKatex };
})();
