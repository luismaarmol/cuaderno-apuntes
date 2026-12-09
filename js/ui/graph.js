/* Vista de grafo (fase 5): cada página es un punto y cada enlace [[ ]] una línea.
   Dibujado en <canvas> con una simulación de fuerzas sencilla (repulsión + muelles + atracción hacia su proyecto).
   Ratón: arrastrar el fondo mueve, arrastrar un punto lo coloca, rueda con ⌘/Ctrl o pellizco hace zoom, doble clic abre.
   Táctil: un dedo mueve, dos dedos hacen zoom, tocar selecciona, doble toque abre.
   Teclado: + / − zoom, 0 encajar, flechas mover, Esc quitar selección. Para lectores de pantalla hay una lista equivalente. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, $ } = Cu.util;
  const st = () => Cu.store;

  const G = { opts: { subject: 'all', tree: true, orphans: true }, pos: new Map(), focusNext: null };
  let cur = null; // estado de la vista abierta

  /* ---------- Colores del tema ---------- */
  function palette(host) {
    const probe = h('span', { style: { position: 'absolute', visibility: 'hidden' } }); host.append(probe);
    const col = (v) => { probe.style.color = v; return getComputedStyle(probe).color; };
    const P = { ink: col('var(--ink)'), ink2: col('var(--ink-2)'), ink3: col('var(--ink-3)'), line: col('var(--line)'), bg: col('var(--bg)'), accent: col('var(--accent)'), subj: {} };
    Cu.schema.COLORS.forEach((c) => { P.subj[c] = col(`var(--c-${c}-fg)`); });
    probe.remove(); return P;
  }

  /* ---------- Datos ---------- */
  function build() {
    const o = G.opts;
    let pages = st().livePages();
    if (o.subject !== 'all') pages = pages.filter((p) => (o.subject === 'none' ? !p.subjectId : p.subjectId === o.subject));
    const ids = new Set(pages.map((p) => p.id));
    const edges = []; const seen = new Set();
    const add = (a, b, kind) => { if (a === b || !ids.has(a) || !ids.has(b)) return; const k = a < b ? a + '|' + b : b + '|' + a; if (seen.has(k + kind)) return; seen.add(k + kind); edges.push({ a, b, kind }); };
    pages.forEach((p) => (p.links || []).forEach((t) => add(p.id, t, 'link')));
    if (o.tree) pages.forEach((p) => { if (p.parentId) add(p.parentId, p.id, 'tree'); });
    const deg = new Map(); edges.forEach((e) => { deg.set(e.a, (deg.get(e.a) || 0) + 1); deg.set(e.b, (deg.get(e.b) || 0) + 1); });
    if (!o.orphans) pages = pages.filter((p) => deg.get(p.id));
    const subjOrder = st().subjectsSorted().map((s) => s.id);
    const nodes = pages.map((p) => {
      const d = deg.get(p.id) || 0; const old = G.pos.get(p.id);
      const si = Math.max(0, subjOrder.indexOf(p.subjectId)); const ang = (si / Math.max(1, subjOrder.length)) * Math.PI * 2;
      return { id: p.id, page: p, deg: d, r: 5 + Math.min(12, Math.sqrt(d) * 2.6), x: old ? old.x : Math.cos(ang) * 220 + (Math.random() - 0.5) * 160, y: old ? old.y : Math.sin(ang) * 220 + (Math.random() - 0.5) * 160, vx: 0, vy: 0 };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const E = edges.filter((e) => byId.has(e.a) && byId.has(e.b)).map((e) => ({ ...e, A: byId.get(e.a), B: byId.get(e.b) }));
    const nb = new Map(nodes.map((n) => [n.id, new Set()])); E.forEach((e) => { nb.get(e.a).add(e.b); nb.get(e.b).add(e.a); });
    return { nodes, edges: E, byId, nb };
  }

  /* ---------- Simulación ---------- */
  function tick(D, alpha) {
    const N = D.nodes; const n = N.length;
    const cent = new Map();
    for (const a of N) { const k = a.page.subjectId || ''; const c = cent.get(k) || { x: 0, y: 0, n: 0 }; c.x += a.x; c.y += a.y; c.n++; cent.set(k, c); }
    for (let i = 0; i < n; i++) {
      const a = N[i];
      for (let j = i + 1; j < n; j++) {
        const b = N[j]; let dx = a.x - b.x, dy = a.y - b.y; let d2 = dx * dx + dy * dy;
        if (d2 > 250000) continue;
        if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
        const f = (1400 * alpha) / d2; const fx = dx * f, fy = dy * f;
        a.vx += fx; a.vy += fy; b.vx -= fx; b.vy -= fy;
      }
    }
    for (const e of D.edges) {
      const a = e.A, b = e.B; const dx = b.x - a.x, dy = b.y - a.y; const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const L = e.kind === 'tree' ? 60 : 85; const f = ((d - L) / d) * 0.06 * alpha;
      a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
    }
    for (const a of N) {
      const c = cent.get(a.page.subjectId || '');
      a.vx += (c.x / c.n - a.x) * 0.008 * alpha - a.x * 0.01 * alpha;
      a.vy += (c.y / c.n - a.y) * 0.008 * alpha - a.y * 0.01 * alpha;
      if (a.fixed) { a.vx = a.vy = 0; continue; }
      a.vx *= 0.62; a.vy *= 0.62; a.x += a.vx; a.y += a.vy;
    }
  }

  /* ---------- Vista ---------- */
  function render() {
    Cu.views.topbarSimple('Grafo');
    const view = $('#view'); view.classList.add('view-graph');
    if (cur) cur.destroy();
    const subjSel = h('select', { class: 'select', 'aria-label': 'Proyecto' }, h('option', { value: 'all', text: 'Todos los proyectos' }), ...st().subjectsSorted().map((s) => h('option', { value: s.id, text: s.name })), h('option', { value: 'none', text: 'Sin proyecto' }));
    subjSel.value = G.opts.subject;
    const tog = (key, label) => { const b = h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': String(!!G.opts[key]), text: label }); b.addEventListener('click', () => { G.opts[key] = !G.opts[key]; b.setAttribute('aria-pressed', String(G.opts[key])); reload(); }); return b; };
    const find = h('input', { class: 'input', type: 'search', placeholder: 'Buscar en el grafo', 'aria-label': 'Buscar una página en el grafo', enterkeyhint: 'search' });
    const bar = h('div', { class: 'graph-bar' }, subjSel, tog('tree', 'Subpáginas'), tog('orphans', 'Sueltas'), find);
    const canvas = h('canvas', { class: 'graph-cv', tabindex: '0', role: 'img' });
    const zin = Cu.ibtn('zoomIn', 'Acercar'), zout = Cu.ibtn('zoomOut', 'Alejar'), zfit = Cu.ibtn('fit', 'Encajar todo');
    const card = h('div', { class: 'graph-card', hidden: true, 'aria-live': 'polite' });
    const empty = h('div', { class: 'graph-empty', hidden: true });
    const srList = h('ul', { class: 'sr-only', 'aria-label': 'Páginas del grafo y sus conexiones' });
    const wrap = h('div', { class: 'graph-wrap' }, canvas, h('div', { class: 'graph-zoom' }, zin, zout, zfit), card, empty);
    view.replaceChildren(h('div', { class: 'graph-screen' }, bar, wrap, srList));

    const ctx = canvas.getContext('2d');
    let P = palette(wrap);
    let D = build();
    const T = { k: 1, x: 0, y: 0 };
    let W = 0, H = 0, dpr = 1, alpha = 1, raf = 0, sel = null, hover = null, dirty = true, alive = true, touched = false, settled = false;

    function resize() {
      const r = wrap.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; dirty = true;
    }
    const toWorld = (sx, sy) => ({ x: (sx - W / 2 - T.x) / T.k, y: (sy - H / 2 - T.y) / T.k });
    function fit(anim) {
      if (!D.nodes.length) return;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      D.nodes.forEach((n) => { x0 = Math.min(x0, n.x - n.r); y0 = Math.min(y0, n.y - n.r); x1 = Math.max(x1, n.x + n.r); y1 = Math.max(y1, n.y + n.r); });
      const k = Math.max(0.2, Math.min(2.2, Math.min((W - 60) / Math.max(1, x1 - x0), (H - 60) / Math.max(1, y1 - y0))));
      go({ k, x: -((x0 + x1) / 2) * k, y: -((y0 + y1) / 2) * k }, anim);
    }
    let anim = null;
    function go(to, animate = true) {
      if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(T, to); dirty = true; return; }
      const from = { ...T }; const t0 = performance.now();
      anim = (t) => { const p = Math.min(1, (t - t0) / 320); const e = 1 - Math.pow(1 - p, 3); T.k = from.k + (to.k - from.k) * e; T.x = from.x + (to.x - from.x) * e; T.y = from.y + (to.y - from.y) * e; dirty = true; if (p >= 1) anim = null; };
    }
    function centerOn(n, k) { const kk = k || Math.max(T.k, 1.2); go({ k: kk, x: -n.x * kk, y: -n.y * kk }); }
    function zoomAt(f, sx = W / 2, sy = H / 2) {
      const k = Math.max(0.15, Math.min(5, T.k * f)); const w = toWorld(sx, sy);
      T.x = sx - W / 2 - w.x * k; T.y = sy - H / 2 - w.y * k; T.k = k; dirty = true;
    }

    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      ctx.save(); ctx.translate(W / 2 + T.x, H / 2 + T.y); ctx.scale(T.k, T.k);
      const focus = sel || hover; const nbs = focus ? D.nb.get(focus.id) : null;
      for (const e of D.edges) {
        const hi = focus && (e.a === focus.id || e.b === focus.id);
        ctx.globalAlpha = focus && !hi ? 0.15 : e.kind === 'tree' ? 0.45 : 0.75;
        ctx.strokeStyle = hi ? P.accent : e.kind === 'tree' ? P.ink3 : P.ink2;
        ctx.lineWidth = (hi ? 1.8 : 1) / Math.sqrt(T.k);
        ctx.setLineDash(e.kind === 'tree' ? [4 / T.k, 4 / T.k] : []);
        ctx.beginPath(); ctx.moveTo(e.A.x, e.A.y); ctx.lineTo(e.B.x, e.B.y); ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const n of D.nodes) {
        const dim = focus && n !== focus && !nbs.has(n.id);
        const s = n.page.subjectId && st().subject(n.page.subjectId);
        ctx.globalAlpha = dim ? 0.25 : 1;
        ctx.fillStyle = s ? P.subj[s.color] || P.accent : P.ink3;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
        if (n === sel || n === hover) { ctx.lineWidth = 3 / T.k; ctx.strokeStyle = P.accent; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 3 / T.k, 0, Math.PI * 2); ctx.stroke(); }
      }
      // etiquetas
      ctx.font = `${12 / T.k}px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      for (const n of D.nodes) {
        const show = n === focus || (nbs && nbs.has(n.id)) || T.k > 1.25 || (T.k > 0.7 && n.deg >= 3) || D.nodes.length < 14;
        if (!show) continue;
        const dim = focus && n !== focus && !nbs.has(n.id);
        let t = (n.page.icon ? n.page.icon + ' ' : '') + (n.page.title || 'Sin título'); if (t.length > 34) t = t.slice(0, 32) + '…';
        ctx.globalAlpha = dim ? 0.3 : 1;
        ctx.lineWidth = 4 / T.k; ctx.strokeStyle = P.bg; ctx.strokeText(t, n.x, n.y + n.r + 4 / T.k);
        ctx.fillStyle = n === focus ? P.ink : P.ink2; ctx.fillText(t, n.x, n.y + n.r + 4 / T.k);
      }
      ctx.restore(); ctx.globalAlpha = 1;
    }
    function loop(t) {
      if (!alive) return;
      if (anim) anim(t);
      if (alpha > 0.02) { tick(D, alpha); alpha *= 0.982; dirty = true; }
      else if (!settled) { settled = true; if (!touched && !sel) fit(true); }
      if (dirty) { draw(); dirty = false; }
      raf = requestAnimationFrame(loop);
    }

    /* tarjeta de la página seleccionada */
    function select(n, { center = false } = {}) {
      sel = n; dirty = true;
      if (!n) { card.hidden = true; return; }
      const p = n.page; const s = p.subjectId && st().subject(p.subjectId);
      const links = D.nb.get(n.id).size;
      const open = h('button', { type: 'button', class: 'btn btn-primary btn-sm', text: 'Abrir' }); open.addEventListener('click', () => Cu.app.navigate('p-' + p.id));
      const cen = h('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Centrar' }); cen.addEventListener('click', () => centerOn(n));
      const x = Cu.ibtn('x', 'Quitar selección'); x.addEventListener('click', () => select(null));
      card.replaceChildren(h('div', { class: 'graph-card-h' }, h('b', { text: (p.icon ? p.icon + ' ' : '') + (p.title || 'Sin título') }), x),
        h('p', { class: 'muted', text: [s ? s.name : 'Sin proyecto', links === 1 ? '1 conexión' : links + ' conexiones'].join(' · ') }),
        h('div', { class: 'row' }, open, cen));
      card.hidden = false;
      canvas.setAttribute('aria-label', `Grafo: seleccionada «${p.title || 'Sin título'}», ${links} conexiones. Enter para abrir.`);
      if (center) centerOn(n);
    }
    function hit(sx, sy, touch) {
      const w = toWorld(sx, sy); let best = null, bd = Infinity;
      for (const n of D.nodes) { const d = Math.hypot(n.x - w.x, n.y - w.y); const tol = n.r + (touch ? 14 : 5) / T.k; if (d < tol && d < bd) { best = n; bd = d; } }
      return best;
    }
    function paintList() {
      srList.replaceChildren(...D.nodes.slice(0, 400).map((n) => h('li', {}, h('a', { href: '#p-' + n.id, text: n.page.title || 'Sin título' }), D.nb.get(n.id).size ? ': enlaza con ' + [...D.nb.get(n.id)].map((id) => D.byId.get(id).page.title || 'Sin título').slice(0, 12).join(', ') : ': sin conexiones')));
      const nl = D.edges.filter((e) => e.kind === 'link').length;
      canvas.setAttribute('aria-label', `Grafo con ${D.nodes.length} páginas y ${nl} enlaces. La lista de abajo tiene la misma información.`);
      empty.hidden = !!D.nodes.length && !!D.edges.length;
      empty.textContent = !D.nodes.length ? 'No hay páginas con estos filtros.' : 'Todavía no hay enlaces. Escribe [[ en una página para enlazar otra; aquí verás cómo se conectan.';
    }
    function reload() {
      D.nodes.forEach((n) => G.pos.set(n.id, { x: n.x, y: n.y }));
      D = build(); alpha = 0.8; select(null); paintList(); dirty = true; settled = false; touched = false;
    }

    /* ---------- Gestos ---------- */
    const ptrs = new Map(); let drag = null, pinch = null, lastTap = { t: 0, id: null };
    canvas.addEventListener('pointerdown', (e) => {
      touched = true;
      canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: T.k, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, tx: T.x, ty: T.y }; drag = null; return; }
      const n = hit(e.offsetX, e.offsetY, e.pointerType !== 'mouse');
      drag = { n, sx: e.offsetX, sy: e.offsetY, tx: T.x, ty: T.y, moved: false };
      if (n) { n.fixed = true; }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pinch && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
        const k = Math.max(0.15, Math.min(5, pinch.k * (d / pinch.d)));
        const w = { x: (pinch.cx - W / 2 - pinch.tx) / pinch.k, y: (pinch.cy - H / 2 - pinch.ty) / pinch.k };
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        T.k = k; T.x = cx - W / 2 - w.x * k; T.y = cy - H / 2 - w.y * k; dirty = true; return;
      }
      if (!drag) { if (e.pointerType === 'mouse') { const n = hit(e.offsetX, e.offsetY, false); if (n !== hover) { hover = n; canvas.style.cursor = n ? 'pointer' : 'grab'; dirty = true; } } return; }
      if (Math.hypot(e.offsetX - drag.sx, e.offsetY - drag.sy) > 5) drag.moved = true;
      if (!drag.moved) return;
      if (drag.n) { const w = toWorld(e.offsetX, e.offsetY); drag.n.x = w.x; drag.n.y = w.y; alpha = Math.max(alpha, 0.25); dirty = true; }
      else { T.x = drag.tx + (e.offsetX - drag.sx); T.y = drag.ty + (e.offsetY - drag.sy); dirty = true; canvas.style.cursor = 'grabbing'; }
    });
    const up = (e) => {
      ptrs.delete(e.pointerId);
      if (pinch) { if (ptrs.size < 2) pinch = null; drag = null; return; }
      if (!drag) return;
      const d = drag; drag = null; canvas.style.cursor = '';
      if (d.n) d.n.fixed = false;
      if (d.moved) { if (d.n) G.pos.set(d.n.id, { x: d.n.x, y: d.n.y }); return; }
      const now = Date.now();
      if (d.n && lastTap.id === d.n.id && now - lastTap.t < 350) { Cu.app.navigate('p-' + d.n.id); return; }
      lastTap = { t: now, id: d.n ? d.n.id : null };
      select(d.n && d.n !== sel ? d.n : d.n ? d.n : null);
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { if (hover) { hover = null; dirty = true; } });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault(); touched = true;
      if (e.ctrlKey || e.metaKey || e.deltaMode === 1) zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.01)), e.offsetX, e.offsetY);
      else { T.x -= e.deltaX; T.y -= e.deltaY; dirty = true; }
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      const step = 60;
      if (e.key === '+' || e.key === '=') zoomAt(1.25);
      else if (e.key === '-') zoomAt(0.8);
      else if (e.key === '0') fit(true);
      else if (e.key === 'ArrowLeft') { T.x += step; dirty = true; } else if (e.key === 'ArrowRight') { T.x -= step; dirty = true; }
      else if (e.key === 'ArrowUp') { T.y += step; dirty = true; } else if (e.key === 'ArrowDown') { T.y -= step; dirty = true; }
      else if (e.key === 'Escape' && sel) select(null);
      else if (e.key === 'Enter' && sel) Cu.app.navigate('p-' + sel.id);
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    zin.addEventListener('click', () => zoomAt(1.3)); zout.addEventListener('click', () => zoomAt(1 / 1.3)); zfit.addEventListener('click', () => fit(true));
    subjSel.addEventListener('change', () => { G.opts.subject = subjSel.value; reload(); });
    find.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return; e.preventDefault();
      const q = Cu.util.norm(find.value.trim()); if (!q) return;
      const n = D.nodes.find((x) => Cu.util.norm(x.page.title).startsWith(q)) || D.nodes.find((x) => Cu.util.norm(x.page.title).includes(q));
      if (n) select(n, { center: true }); else Cu.layers.toast('No está en el grafo con estos filtros.', { ms: 2500 });
    });

    const ro = new ResizeObserver(() => resize()); ro.observe(wrap);
    const mq = matchMedia('(prefers-color-scheme: dark)'); const onTheme = () => { P = palette(wrap); dirty = true; };
    mq.addEventListener('change', onTheme); const offMeta = Cu.util.bus.on('meta', onTheme);
    resize(); paintList();
    // asentar la simulación antes de mostrarla, para que no «explote» al abrir
    const pre = D.nodes.some((n) => !G.pos.has(n.id)) ? 140 : 20;
    for (let i = 0; i < pre; i++) { tick(D, alpha); alpha *= 0.982; }
    fit(false);
    const fn = G.focusNext && D.byId.get(G.focusNext); G.focusNext = null;
    if (fn) select(fn, { center: true });
    raf = requestAnimationFrame(loop);

    cur = {
      destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); mq.removeEventListener('change', onTheme); if (typeof offMeta === 'function') offMeta(); D.nodes.forEach((n) => G.pos.set(n.id, { x: n.x, y: n.y })); view.classList.remove('view-graph'); cur = null; },
    };
  }
  Cu.util.bus.on('route', (r) => { if (r.name !== 'grafo' && cur) cur.destroy(); });

  /** Abre el grafo centrado en una página */
  function focus(id) { G.focusNext = id; Cu.app.navigate('grafo'); }

  Cu.graph = { render, focus };
})();
