/* Esquemas: mapa conceptual, mapa mental y diagrama de flujo.
   - layout(): coloca los nodos automáticamente (por capas o en árbol radial-horizontal)
   - svg():    dibuja el esquema (vista previa en la página, lienzo y exportación PNG)
   - open():   lienzo a pantalla completa para mover nodos, editar textos y flechas, con zoom
               por pellizco/rueda, arrastrar para moverse y deshacer/rehacer. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, esc, clamp, isTouch, uid } = Cu.util;
  const FF = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const FONT = '500 13.5px ' + FF, FONT_ROOT = '650 15px ' + FF, FONT_LBL = '500 12px ' + FF, LH = 18;
  const KIND_NAME = { concept: 'Mapa conceptual', mind: 'Mapa mental', flow: 'Diagrama de flujo' };
  const BRANCH = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'red', 'brown'];

  /* ---------- Medidas de texto ---------- */
  let mctx;
  const measure = (t, font) => { mctx = mctx || document.createElement('canvas').getContext('2d'); mctx.font = font; return mctx.measureText(t).width; };
  function wrapText(text, maxW, font) {
    const words = String(text || ' ').split(/\s+/); const lines = []; let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (measure(t, font) <= maxW || !cur) { cur = t; } else { lines.push(cur); cur = w; }
      while (measure(cur, font) > maxW && cur.length > 1) { let i = cur.length - 1; while (i > 1 && measure(cur.slice(0, i), font) > maxW) i--; lines.push(cur.slice(0, i)); cur = cur.slice(i); }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, 5);
  }
  const isRoot = (P, n) => P.kind === 'mind' && rootOf(P) === n.id;
  function geom(P, n) {
    const root = isRoot(P, n); const font = root ? FONT_ROOT : FONT; const maxW = root ? 200 : 168;
    const lines = wrapText(n.text, maxW, font);
    const tw = Math.max(...lines.map((l) => measure(l, font)));
    let w = Math.max(tw + 30, 76), hh = lines.length * LH + 22;
    if (n.shape === 'diamond') { w = w * 1.45 + 12; hh = hh * 1.55 + 10; }
    if (n.shape === 'pill') w += 14;
    return { w: Math.round(w), h: Math.round(hh), lines, font };
  }
  function rootOf(P) {
    if (P.nodes.some((n) => n.id === 'root')) return 'root';
    const indeg = new Map(P.nodes.map((n) => [n.id, 0])); P.edges.forEach((e) => indeg.set(e.to, (indeg.get(e.to) || 0) + 1));
    const outdeg = new Map(); P.edges.forEach((e) => outdeg.set(e.from, (outdeg.get(e.from) || 0) + 1));
    return [...P.nodes].sort((a, b) => (indeg.get(a.id) - indeg.get(b.id)) || ((outdeg.get(b.id) || 0) - (outdeg.get(a.id) || 0)))[0]?.id;
  }

  /* ---------- Colocación automática ---------- */
  function layout(P) {
    if (!P.nodes.length) return P;
    const G = new Map(P.nodes.map((n) => [n.id, geom(P, n)]));
    if (P.kind === 'mind') mindLayout(P, G); else layered(P, G);
    return P;
  }
  function layered(P, G) {
    const ids = P.nodes.map((n) => n.id); const out = new Map(ids.map((i) => [i, []])); const inn = new Map(ids.map((i) => [i, []]));
    // quitar ciclos con DFS (las flechas de vuelta no cuentan para las capas)
    const state = new Map(); const dag = [];
    const adj = new Map(ids.map((i) => [i, []])); P.edges.forEach((e) => adj.get(e.from).push(e));
    const dfs = (u) => { state.set(u, 1); for (const e of adj.get(u)) { const s = state.get(e.to); if (s === 1) continue; dag.push(e); if (!s) dfs(e.to); } state.set(u, 2); };
    ids.forEach((i) => { if (!state.get(i)) dfs(i); });
    dag.forEach((e) => { out.get(e.from).push(e.to); inn.get(e.to).push(e.from); });
    const layer = new Map();
    const lp = (u, seen = new Set()) => { if (layer.has(u)) return layer.get(u); if (seen.has(u)) return 0; seen.add(u); const l = inn.get(u).length ? Math.max(...inn.get(u).map((p) => lp(p, seen) + 1)) : 0; layer.set(u, l); return l; };
    ids.forEach((i) => lp(i));
    const layers = []; ids.forEach((i) => { const l = layer.get(i); (layers[l] = layers[l] || []).push(i); });
    // ordenar dentro de cada capa por baricentro (varias pasadas)
    const pos = new Map(); layers.forEach((L) => L.forEach((id, k) => pos.set(id, k)));
    const bary = (L, nb) => L.map((id) => { const ns = nb.get(id); return [id, ns.length ? ns.reduce((s, x) => s + pos.get(x), 0) / ns.length : pos.get(id)]; }).sort((a, b) => a[1] - b[1]).map(([id]) => id);
    for (let it = 0; it < 6; it++) {
      for (let i = 1; i < layers.length; i++) { layers[i] = bary(layers[i], inn); layers[i].forEach((id, k) => pos.set(id, k)); }
      for (let i = layers.length - 2; i >= 0; i--) { layers[i] = bary(layers[i], out); layers[i].forEach((id, k) => pos.set(id, k)); }
    }
    const GAPX = P.kind === 'flow' ? 48 : 36, GAPY = P.kind === 'concept' ? 92 : 70;
    let y = 0; const byId = new Map(P.nodes.map((n) => [n.id, n]));
    layers.forEach((L) => {
      const H = Math.max(...L.map((id) => G.get(id).h)); const W = L.reduce((s, id) => s + G.get(id).w, 0) + GAPX * (L.length - 1);
      let x = -W / 2;
      L.forEach((id) => { const g = G.get(id); const n = byId.get(id); n.x = Math.round(x + g.w / 2); n.y = Math.round(y + H / 2); x += g.w + GAPX; });
      y += H + GAPY;
    });
  }
  function mindLayout(P, G) {
    const root = rootOf(P); const byId = new Map(P.nodes.map((n) => [n.id, n]));
    const nb = new Map(P.nodes.map((n) => [n.id, []])); P.edges.forEach((e) => { nb.get(e.from).push(e.to); nb.get(e.to).push(e.from); });
    const kids = new Map(); const seen = new Set([root]); const q = [root];
    while (q.length) { const u = q.shift(); kids.set(u, []); for (const v of nb.get(u)) if (!seen.has(v)) { seen.add(v); kids.get(u).push(v); q.push(v); } }
    const GAP = 14, HGAP = 64;
    const H = (u) => { const ks = kids.get(u) || []; const s = ks.reduce((a, k) => a + H(k), 0) + GAP * Math.max(0, ks.length - 1); return Math.max(G.get(u).h, s); };
    const place = (u, x, top, side) => {
      const hu = H(u); const n = byId.get(u); n.x = Math.round(x); n.y = Math.round(top + hu / 2);
      const ks = kids.get(u) || []; const total = ks.reduce((a, k) => a + H(k), 0) + GAP * Math.max(0, ks.length - 1);
      let t = top + (hu - total) / 2;
      ks.forEach((k) => { const cx = x + side * (G.get(u).w / 2 + HGAP + G.get(k).w / 2); place(k, cx, t, side); t += H(k) + GAP; });
    };
    const r = byId.get(root); r.x = 0; r.y = 0;
    const first = kids.get(root) || []; const right = first.slice(0, Math.ceil(first.length / 2)), left = first.slice(Math.ceil(first.length / 2));
    for (const [list, side] of [[right, 1], [left, -1]]) {
      const total = list.reduce((a, k) => a + H(k), 0) + GAP * 2 * Math.max(0, list.length - 1);
      let t = -total / 2;
      list.forEach((k) => { place(k, side * (G.get(root).w / 2 + HGAP + 10 + G.get(k).w / 2), t, side); t += H(k) + GAP * 2; });
    }
    // nodos sueltos (sin conexión): debajo
    const loose = P.nodes.filter((n) => !seen.has(n.id)); let x = -((loose.length - 1) * 110) / 2;
    const bottom = Math.max(0, ...P.nodes.filter((n) => seen.has(n.id)).map((n) => n.y + G.get(n.id).h / 2));
    loose.forEach((n) => { n.x = Math.round(x); n.y = Math.round(bottom + 80); x += 220; });
  }
  /** Colores por defecto según el tipo de esquema (solo para nodos sin color) */
  function assignColors(P) {
    const byId = new Map(P.nodes.map((n) => [n.id, n]));
    if (P.kind === 'mind') {
      const root = rootOf(P); const r = byId.get(root); if (r) { r.color = r.color && r.color !== 'gray' ? r.color : 'blue'; r.shape = 'pill'; }
      const kids = (u) => P.edges.filter((e) => e.from === u).map((e) => e.to);
      kids(root).forEach((k, i) => { const col = BRANCH[(i + 1) % BRANCH.length]; const paint = (u, seen = new Set()) => { if (seen.has(u)) return; seen.add(u); const n = byId.get(u); if (n && (!n.color || n.color === 'gray')) n.color = col; kids(u).forEach((c) => paint(c, seen)); }; paint(k); });
    } else if (P.kind === 'flow') {
      P.nodes.forEach((n) => { if (!n.color || n.color === 'gray') n.color = n.shape === 'pill' ? 'green' : n.shape === 'diamond' ? 'yellow' : 'gray'; });
    } else {
      const indeg = new Map(); P.edges.forEach((e) => indeg.set(e.to, 1));
      P.nodes.forEach((n) => { if (!n.color || n.color === 'gray') n.color = indeg.has(n.id) ? 'gray' : 'blue'; });
    }
    P.nodes.forEach((n) => { n.color = n.color || 'gray'; n.shape = n.shape || 'rect'; });
    return P;
  }

  /* ---------- Dibujo SVG ---------- */
  const cssColors = (c) => ({ bg: `var(--c-${c}-bg)`, fg: c === 'gray' ? 'var(--ink)' : `var(--c-${c}-fg)`, stroke: c === 'gray' ? 'var(--line-strong)' : `var(--c-${c}-fg)` });
  function clip(n, g, tx, ty) {
    const dx = tx - n.x, dy = ty - n.y; if (!dx && !dy) return [n.x, n.y];
    const hw = g.w / 2 + 3, hh = g.h / 2 + 3;
    const t = n.shape === 'diamond' ? 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh) : Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
    return [n.x + dx * Math.min(1, t), n.y + dy * Math.min(1, t)];
  }
  function bbox(P) {
    if (!P.nodes.length) return { x: -100, y: -60, w: 200, h: 120 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    P.nodes.forEach((n) => { const g = geom(P, n); x0 = Math.min(x0, n.x - g.w / 2); y0 = Math.min(y0, n.y - g.h / 2); x1 = Math.max(x1, n.x + g.w / 2); y1 = Math.max(y1, n.y + g.h / 2); });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  /** Devuelve el contenido SVG (sin la etiqueta <svg>). opts: { colors(c), sel, lineColor, labelBg, inkColor, font } */
  function draw(P, opts = {}) {
    const col = opts.colors || cssColors; const line = opts.lineColor || 'var(--muted)'; const lblBg = opts.labelBg || 'var(--bg)'; const ink = opts.inkColor || 'var(--ink-2)';
    const G = new Map(P.nodes.map((n) => [n.id, geom(P, n)])); const byId = new Map(P.nodes.map((n) => [n.id, n]));
    const mid = 'm' + (opts.mid || 'a');
    let s = `<defs><marker id="${mid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${line}"/></marker>` +
      `<marker id="${mid}s" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--accent)"/></marker></defs>`;
    for (const e of P.edges) {
      const a = byId.get(e.from), b = byId.get(e.to); if (!a || !b) continue;
      const ga = G.get(a.id), gb = G.get(b.id); const sel = opts.sel && opts.sel.type === 'edge' && opts.sel.id === e.id;
      let d, lx, ly;
      if (P.kind === 'mind') {
        const side = b.x >= a.x ? 1 : -1; const x1 = a.x + side * ga.w / 2, x2 = b.x - side * gb.w / 2; const mx = (x1 + x2) / 2;
        d = `M${x1},${a.y} C${mx},${a.y} ${mx},${b.y} ${x2},${b.y}`; lx = mx; ly = (a.y + b.y) / 2;
        const c = col(b.color || 'gray');
        s += `<path d="${d}" fill="none" stroke="${sel ? 'var(--accent)' : c.stroke}" stroke-width="${sel ? 3 : 2.2}" stroke-linecap="round" opacity="${sel ? 1 : 0.75}"/>`;
      } else {
        const [x1, y1] = clip(a, ga, b.x, b.y); const [x2, y2] = clip(b, gb, a.x, a.y);
        d = `M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)}`; lx = (x1 + x2) / 2; ly = (y1 + y2) / 2;
        s += `<path d="${d}" fill="none" stroke="${sel ? 'var(--accent)' : line}" stroke-width="${sel ? 2.6 : 1.6}" marker-end="url(#${mid}${sel ? 's' : ''})"/>`;
      }
      if (e.label) {
        const w = measure(e.label, FONT_LBL) + 12;
        s += `<rect x="${(lx - w / 2).toFixed(1)}" y="${(ly - 10).toFixed(1)}" width="${w.toFixed(1)}" height="20" rx="6" fill="${lblBg}"/><text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-family='${FF}' font-size="12" font-weight="500" fill="${ink}">${esc(e.label)}</text>`;
      }
      if (opts.hit) s += `<path d="${d}" fill="none" stroke="transparent" stroke-width="18" data-edge="${esc(e.id)}" style="cursor:pointer"/>`;
    }
    for (const n of P.nodes) {
      const g = G.get(n.id); const c = col(n.color || 'gray'); const sel = opts.sel && opts.sel.type === 'node' && opts.sel.id === n.id;
      const x = n.x - g.w / 2, y = n.y - g.h / 2; const st = `fill="${c.bg}" stroke="${sel ? 'var(--accent)' : c.stroke}" stroke-width="${sel ? 3 : 1.4}"`;
      let shape;
      if (n.shape === 'diamond') shape = `<polygon points="${n.x},${y} ${n.x + g.w / 2},${n.y} ${n.x},${y + g.h} ${x},${n.y}" ${st}/>`;
      else shape = `<rect x="${x}" y="${y}" width="${g.w}" height="${g.h}" rx="${n.shape === 'pill' ? g.h / 2 : 10}" ${st}/>`;
      const root = isRoot(P, n);
      const t0 = n.y - ((g.lines.length - 1) * LH) / 2 + 5;
      const txt = g.lines.map((l, i) => `<tspan x="${n.x}" y="${(t0 + i * LH).toFixed(1)}">${esc(l)}</tspan>`).join('');
      s += `<g data-node="${esc(n.id)}" style="cursor:${opts.hit ? 'grab' : 'default'}">${shape}<text text-anchor="middle" font-family='${FF}' font-size="${root ? 15 : 13.5}" font-weight="${root ? 650 : 500}" fill="${c.fg}">${txt}</text></g>`;
      if (sel && opts.handles) s += `<circle data-handle="${esc(n.id)}" cx="${n.x + g.w / 2 + 14}" cy="${n.y}" r="${isTouch() ? 13 : 9}" fill="var(--accent)" stroke="var(--bg)" stroke-width="3" style="cursor:crosshair"/><path d="M${n.x + g.w / 2 + 9},${n.y} h10 M${n.x + g.w / 2 + 15},${n.y - 4} l4,4 -4,4" stroke="var(--on-accent)" stroke-width="2" fill="none" pointer-events="none"/>`;
    }
    return s;
  }
  /** SVG completo para la vista previa dentro de la página */
  function preview(P) {
    const b = bbox(P); const pad = 24;
    const label = (P.title ? P.title + '. ' : '') + KIND_NAME[P.kind] + ' con ' + P.nodes.length + ' nodos: ' + P.nodes.slice(0, 12).map((n) => n.text).join(', ');
    return `<svg class="dg-svg" viewBox="${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(label)}" style="--nw:${Math.round(b.w + pad * 2)}">${draw(P, { mid: uid(5) })}</svg>`;
  }

  /* ---------- Exportar a PNG (colores claros y fuentes del sistema) ---------- */
  function resolver() {
    const probe = h('div', { style: { position: 'fixed', left: '-9999px', colorScheme: 'light' } }); document.body.append(probe);
    const get = (v) => { probe.style.color = v; return getComputedStyle(probe).color; };
    const cache = {};
    const colors = (c) => (cache[c] = cache[c] || { bg: get(`var(--c-${c}-bg)`), fg: c === 'gray' ? get('var(--ink)') : get(`var(--c-${c}-fg)`), stroke: c === 'gray' ? get('var(--line-strong)') : get(`var(--c-${c}-fg)`) });
    const out = { colors, line: get('var(--muted)'), ink: get('var(--ink-2)'), accent: get('var(--accent)'), done: () => probe.remove() };
    return out;
  }
  async function toPNG(P) {
    const R = resolver(); const b = bbox(P); const pad = 32; const scale = 2;
    const W = Math.ceil(b.w + pad * 2), H = Math.ceil(b.h + pad * 2 + (P.title ? 40 : 0));
    let inner = draw(P, { colors: R.colors, lineColor: R.line, labelBg: '#ffffff', inkColor: R.ink, mid: 'x' }).replace(/var\(--accent\)/g, R.accent).replace(/var\(--[a-z0-9-]+\)/g, R.line);
    R.done();
    const title = P.title ? `<text x="${b.x - pad + 4}" y="${b.y - pad - 12}" font-family='${FF}' font-size="20" font-weight="700" fill="#2b2a27">${esc(P.title)}</text>` : '';
    const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${H * scale}" viewBox="${b.x - pad} ${b.y - pad - (P.title ? 40 : 0)} ${W} ${H}"><rect x="${b.x - pad}" y="${b.y - pad - (P.title ? 40 : 0)}" width="${W}" height="${H}" fill="#ffffff"/>${title}${inner}</svg>`;
    const url = URL.createObjectURL(new Blob([svgStr], { type: 'image/svg+xml' }));
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
      c.getContext('2d').drawImage(img, 0, 0);
      return await new Promise((r) => c.toBlob(r, 'image/png'));
    } finally { URL.revokeObjectURL(url); }
  }
  async function exportPNG(P) {
    try {
      const blob = await toPNG(P);
      const name = (P.title || KIND_NAME[P.kind] || 'esquema').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'esquema';
      if (await Cu.ai.download(name + '.png', blob)) Cu.layers.toast('Esquema guardado como imagen', { ms: 2500 });
    } catch (e) { Cu.layers.toast('No se ha podido crear la imagen del esquema.', { err: true }); }
  }

  /* ---------- Lienzo editable ---------- */
  function open(P0, { onSave, onClose } = {}) {
    let P = Cu.util.clone(P0);
    if (!P.nodes.length) { P.nodes.push({ id: 'root', text: 'Idea central', x: 0, y: 0, shape: 'pill', color: 'blue' }); }
    const hist = [Cu.util.clone(P)]; let hi = 0, dirty = false;
    let sel = null, connect = false, vp = { tx: 0, ty: 0, k: 1 };
    const touch = isTouch();
    const B = (ic, label, fn, extra = {}) => { const b = Cu.ibtn(ic, label, extra); b.addEventListener('click', fn); return b; };
    const T = (ic, label, fn, extra = {}) => { const b = h('button', { type: 'button', class: 'dg-tool', 'aria-label': label, title: label, ...extra }, h('span', { html: Cu.icon(ic) }), h('span', { class: 'lbl', text: label })); b.addEventListener('click', fn); return b; };
    const titleIn = h('input', { class: 'dg-title', value: P.title || '', placeholder: KIND_NAME[P.kind] || 'Esquema', 'aria-label': 'Título del esquema' });
    const kindSel = h('select', { class: 'select dg-kind', 'aria-label': 'Tipo de esquema' }, Object.entries(KIND_NAME).map(([k, l]) => h('option', { value: k, text: l, selected: P.kind === k })));
    const undoB = B('undo', 'Deshacer', () => undo()), redoB = B('redo', 'Rehacer', () => redo());
    const doneB = h('button', { type: 'button', class: 'btn btn-primary', text: 'Hecho' });
    const closeB = B('x', 'Cerrar sin guardar', () => tryClose());
    kindSel.classList.add('not-phone'); redoB.classList.add('not-phone');
    const moreB = B('more', 'Más opciones', () => Cu.layers.menu([
      { header: 'Tipo de esquema' },
      ...Object.entries(KIND_NAME).map(([k, l]) => ({ label: l, icon: 'diagram', check: P.kind === k, onClick: () => { P.kind = k; kindSel.value = k; layout(P); commit(); fit(); } })),
      'sep',
      { label: 'Rehacer', icon: 'redo', disabled: hi >= hist.length - 1, onClick: () => redo() },
      { label: 'Ordenar automáticamente', icon: 'layers', onClick: () => { layout(P); commit(); fit(); } },
      { label: 'Exportar a PNG', icon: 'upload', onClick: () => exportPNG(P) },
    ], moreB, { title: 'Esquema' }), { class: 'only-phone' });
    const top = h('header', { class: 'dg-top' }, closeB, titleIn, kindSel, h('span', { class: 'grow' }), undoB, redoB,
      B('layers', 'Ordenar automáticamente', () => { layout(P); commit(); fit(); }, { class: 'not-phone' }), B('upload', 'Exportar a PNG', () => exportPNG(P), { class: 'not-phone' }), moreB, doneB);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'dg-canvas'); svg.setAttribute('role', 'application'); svg.setAttribute('aria-label', 'Lienzo del esquema');
    const stage = h('div', { class: 'dg-stage' }, svg);
    const hint = h('div', { class: 'dg-hint', role: 'status' });
    const tools = {
      add: T('plus', 'Nodo', () => addNode(false)), child: T('right', 'Hijo', () => addNode(true)), link: T('link', 'Flecha', () => toggleConnect()),
      text: T('edit', 'Texto', () => editSel()), color: T('smile', 'Color', (e) => colorMenu(e.currentTarget)), shape: T('layers', 'Forma', () => cycleShape()),
      flip: T('refresh', 'Invertir', () => flipEdge()), del: T('trash', 'Eliminar', () => delSel(), { class: 'dg-tool danger' }),
    };
    const zoomOut = B('minus', 'Alejar', () => zoomBy(1 / 1.25), { class: 'not-touch' }), zoomIn = B('plus', 'Acercar', () => zoomBy(1.25), { class: 'not-touch' });
    const zoomLbl = h('button', { type: 'button', class: 'btn dg-zl', 'aria-label': 'Ajustar a la pantalla', title: 'Ajustar a la pantalla', text: '100%' }); zoomLbl.addEventListener('click', () => fit());
    const bar = h('div', { class: 'dg-bar', role: 'toolbar', 'aria-label': 'Herramientas del esquema' }, ...Object.values(tools), h('span', { class: 'sep' }), zoomOut, zoomLbl, zoomIn);
    const edit = h('textarea', { class: 'dg-edit', hidden: true, 'aria-label': 'Texto del nodo', rows: '2', enterkeyhint: 'done' });
    stage.append(hint);
    const root = h('div', { class: 'dg-ed', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Editor de esquema' }, top, stage, bar, edit);
    document.body.append(root); document.body.classList.add('dg-open');
    const prevFocus = document.activeElement;

    /* --- historial --- */
    function commit() { dirty = true; hist.length = hi + 1; hist.push(Cu.util.clone(P)); if (hist.length > 120) hist.shift(); hi = hist.length - 1; paint(); }
    function undo() { if (hi > 0) { hi--; P = Cu.util.clone(hist[hi]); sel = null; paint(); } }
    function redo() { if (hi < hist.length - 1) { hi++; P = Cu.util.clone(hist[hi]); sel = null; paint(); } }

    /* --- pintar --- */
    let raf = 0;
    function paint() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        svg.innerHTML = `<g class="vp" transform="translate(${vp.tx.toFixed(1)},${vp.ty.toFixed(1)}) scale(${vp.k.toFixed(4)})">${draw(P, { sel, hit: true, handles: true, mid: 'ed' })}</g>`;
        zoomLbl.textContent = Math.round(vp.k * 100) + '%';
        undoB.disabled = hi === 0; redoB.disabled = hi >= hist.length - 1;
        const n = sel && sel.type === 'node', e = sel && sel.type === 'edge';
        tools.child.disabled = !n; tools.link.disabled = !n; tools.color.disabled = !n; tools.shape.disabled = !n; tools.text.disabled = !sel; tools.del.disabled = !sel;
        tools.flip.hidden = !e; tools.shape.hidden = !!e; tools.color.hidden = !!e; tools.child.hidden = !!e;
        tools.link.setAttribute('aria-pressed', String(connect));
        hint.textContent = connect ? (touch ? 'Toca el nodo de destino para crear la flecha' : 'Haz clic en el nodo de destino (Esc para cancelar)')
          : !P.edges.length && P.nodes.length < 3 ? (touch ? 'Dos toques en un nodo para escribir' : 'Doble clic para escribir o crear un nodo · arrastra el punto azul a otro nodo para unirlos') : '';
        hint.hidden = !hint.textContent;
      });
    }
    function fit() {
      const r = stage.getBoundingClientRect(); const b = bbox(P); const pad = 60;
      const k = clamp(Math.min((r.width - pad) / Math.max(b.w, 1), (r.height - pad) / Math.max(b.h, 1)), 0.3, 1.6);
      vp = { k, tx: r.width / 2 - (b.x + b.w / 2) * k, ty: r.height / 2 - (b.y + b.h / 2) * k }; paint();
    }
    const toWorld = (cx, cy) => { const r = svg.getBoundingClientRect(); return [(cx - r.left - vp.tx) / vp.k, (cy - r.top - vp.ty) / vp.k]; };
    function zoomBy(f, cx, cy) {
      const r = svg.getBoundingClientRect(); cx = cx ?? r.left + r.width / 2; cy = cy ?? r.top + r.height / 2;
      const k = clamp(vp.k * f, 0.25, 3); const [wx, wy] = toWorld(cx, cy);
      vp.k = k; vp.tx = cx - r.left - wx * k; vp.ty = cy - r.top - wy * k; paint();
    }

    /* --- acciones --- */
    const node = (id) => P.nodes.find((n) => n.id === id);
    function addNode(asChild, at) {
      const id = 'n' + uid(5); const parent = asChild && sel && sel.type === 'node' ? node(sel.id) : null;
      let x, y;
      if (at) [x, y] = at;
      else if (parent) { const g = geom(P, parent); const kids = P.edges.filter((e) => e.from === parent.id).length; x = parent.x + (P.kind === 'mind' ? (parent.x >= 0 ? 1 : -1) * (g.w / 2 + 140) : (kids - 0.5) * 150); y = parent.y + (P.kind === 'mind' ? (kids - 0.5) * 56 : g.h / 2 + 90); }
      else { const r = svg.getBoundingClientRect(); [x, y] = toWorld(r.left + r.width / 2, r.top + r.height / 2); x += (Math.random() - 0.5) * 40; }
      const n = { id, text: 'Nuevo', x: Math.round(x), y: Math.round(y), shape: 'rect', color: parent ? parent.color : 'gray' };
      P.nodes.push(n);
      if (parent) P.edges.push({ id: 'e' + uid(5), from: parent.id, to: id, label: '' });
      sel = { type: 'node', id }; commit(); setTimeout(() => editSel(true), 30);
    }
    function delSel() {
      if (!sel) return;
      if (sel.type === 'node') { P.nodes = P.nodes.filter((n) => n.id !== sel.id); P.edges = P.edges.filter((e) => e.from !== sel.id && e.to !== sel.id); }
      else P.edges = P.edges.filter((e) => e.id !== sel.id);
      sel = null; commit();
    }
    function toggleConnect() { if (!sel || sel.type !== 'node') return; connect = !connect; paint(); }
    function link(from, to) {
      if (from === to || P.edges.some((e) => e.from === from && e.to === to)) return;
      P.edges.push({ id: 'e' + uid(5), from, to, label: '' }); sel = { type: 'edge', id: P.edges[P.edges.length - 1].id }; commit();
    }
    function flipEdge() { const e = sel && sel.type === 'edge' && P.edges.find((x) => x.id === sel.id); if (e) { [e.from, e.to] = [e.to, e.from]; commit(); } }
    function cycleShape() { const n = sel && sel.type === 'node' && node(sel.id); if (!n) return; n.shape = { rect: 'pill', pill: 'diamond', diamond: 'rect' }[n.shape] || 'rect'; commit(); }
    function colorMenu(anchor) {
      const n = sel && sel.type === 'node' && node(sel.id); if (!n) return;
      const names = { gray: 'Gris', brown: 'Marrón', orange: 'Naranja', yellow: 'Amarillo', green: 'Verde', blue: 'Azul', purple: 'Morado', pink: 'Rosa', red: 'Rojo' };
      const sw = h('div', { class: 'swatches' }); let api;
      Cu.schema.COLORS.forEach((c) => { const b = h('button', { type: 'button', class: 'swatch', style: { background: `var(--c-${c}-bg)`, borderColor: `var(--c-${c}-fg)` }, 'aria-label': names[c], 'aria-pressed': String(n.color === c) }); b.addEventListener('click', () => { n.color = c; commit(); api.close(); }); sw.append(b); });
      api = Cu.layers.panel({ title: 'Color del nodo', body: sw, anchor });
    }
    async function editSel(selectAll) {
      if (!sel) return;
      if (sel.type === 'edge') { const e = P.edges.find((x) => x.id === sel.id); const v = await Cu.layers.prompt({ title: 'Texto de la flecha', label: 'Palabra de enlace (opcional)', value: e.label, placeholder: 'p. ej. incluye' }); if (v != null) { e.label = v.trim().slice(0, 40); commit(); } return; }
      const n = node(sel.id); const el = svg.querySelector(`[data-node="${CSS.escape(n.id)}"]`); if (!el) return;
      const r = el.getBoundingClientRect(); const rr = root.getBoundingClientRect();
      edit.hidden = false; edit.value = n.text;
      Object.assign(edit.style, { left: Math.max(8, r.left - rr.left - 10) + 'px', top: Math.max(8, r.top - rr.top - 6) + 'px', width: Math.max(170, r.width + 20) + 'px', minHeight: Math.max(48, r.height + 12) + 'px' });
      edit.focus(); if (selectAll) edit.select(); else edit.setSelectionRange(edit.value.length, edit.value.length);
      edit.dataset.id = n.id;
    }
    function commitEdit(cancel) {
      if (edit.hidden) return; const n = node(edit.dataset.id); edit.hidden = true;
      if (!touch) svg.focus({ preventScroll: true });
      if (!cancel && n) { const v = edit.value.replace(/\s+/g, ' ').trim().slice(0, 80); if (v && v !== n.text) { n.text = v; commit(); return; } }
      paint();
    }
    edit.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); commitEdit(); } else if (e.key === 'Escape') { e.preventDefault(); commitEdit(true); } });
    edit.addEventListener('blur', () => commitEdit());

    /* --- puntero: mover nodos, desplazar, pellizcar, unir con flechas --- */
    const pts = new Map(); let gest = null, lastTap = { id: null, t: 0 };
    svg.addEventListener('pointerdown', (e) => {
      if (!edit.hidden) commitEdit();
      svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { const [a, b] = [...pts.values()]; gest = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), k0: vp.k, mid: [(a.x + b.x) / 2, (a.y + b.y) / 2], w: toWorld((a.x + b.x) / 2, (a.y + b.y) / 2) }; return; }
      const t = e.target; const hd = t.closest && t.closest('[data-handle]'); const nd = t.closest && t.closest('[data-node]'); const ed = t.closest && t.closest('[data-edge]');
      if (hd) { gest = { type: 'link', from: hd.dataset.handle, x: e.clientX, y: e.clientY }; return; }
      if (nd) {
        const id = nd.dataset.node;
        if (connect && sel && sel.type === 'node' && sel.id !== id) { connect = false; link(sel.id, id); gest = null; return; }
        sel = { type: 'node', id }; const n = node(id); gest = { type: 'drag', id, x: e.clientX, y: e.clientY, nx: n.x, ny: n.y, moved: false }; paint(); return;
      }
      if (ed) { sel = { type: 'edge', id: ed.dataset.edge }; connect = false; gest = { type: 'tapEdge' }; paint(); return; }
      gest = { type: 'pan', x: e.clientX, y: e.clientY, tx: vp.tx, ty: vp.ty, moved: false };
    });
    let tmpLine = null;
    svg.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!gest) return;
      if (gest.type === 'pinch' && pts.size >= 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const r = svg.getBoundingClientRect();
        vp.k = clamp(gest.k0 * d / gest.d0, 0.25, 3); const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        vp.tx = mx - r.left - gest.w[0] * vp.k; vp.ty = my - r.top - gest.w[1] * vp.k; paint(); return;
      }
      if (gest.type === 'drag') { const dx = (e.clientX - gest.x) / vp.k, dy = (e.clientY - gest.y) / vp.k; if (!gest.moved && Math.hypot(dx * vp.k, dy * vp.k) < 4) return; gest.moved = true; const n = node(gest.id); n.x = Math.round(gest.nx + dx); n.y = Math.round(gest.ny + dy); paint(); return; }
      if (gest.type === 'pan') { const dx = e.clientX - gest.x, dy = e.clientY - gest.y; if (!gest.moved && Math.hypot(dx, dy) < 4) return; gest.moved = true; vp.tx = gest.tx + dx; vp.ty = gest.ty + dy; paint(); return; }
      if (gest.type === 'link') {
        const [x1, y1] = toWorld(gest.x, gest.y); const [x2, y2] = toWorld(e.clientX, e.clientY);
        requestAnimationFrame(() => { if (!tmpLine || !tmpLine.isConnected) { tmpLine = document.createElementNS('http://www.w3.org/2000/svg', 'line'); tmpLine.setAttribute('stroke', 'var(--accent)'); tmpLine.setAttribute('stroke-width', '2'); tmpLine.setAttribute('stroke-dasharray', '6 4'); svg.querySelector('.vp')?.append(tmpLine); } tmpLine.setAttribute('x1', x1); tmpLine.setAttribute('y1', y1); tmpLine.setAttribute('x2', x2); tmpLine.setAttribute('y2', y2); });
      }
    });
    const end = (e) => {
      pts.delete(e.pointerId);
      if (!gest) return;
      const g = gest;
      if (g.type === 'pinch') { if (pts.size < 2) gest = null; return; }
      gest = null;
      if (g.type === 'drag') {
        if (g.moved) commit();
        else { const now = Date.now(); if (lastTap.id === g.id && now - lastTap.t < 380) { editSel(); lastTap = { id: null, t: 0 }; } else lastTap = { id: g.id, t: now }; }
      } else if (g.type === 'pan' && !g.moved) { if (connect) connect = false; sel = null; paint(); }
      else if (g.type === 'link') {
        tmpLine && tmpLine.remove(); tmpLine = null;
        const el = document.elementFromPoint(e.clientX, e.clientY); const nd = el && el.closest && el.closest('[data-node]');
        if (nd && nd.dataset.node !== g.from) link(g.from, nd.dataset.node); else paint();
      }
    };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    svg.addEventListener('dblclick', (e) => {
      const nd = e.target.closest && e.target.closest('[data-node]');
      if (nd) { sel = { type: 'node', id: nd.dataset.node }; editSel(); }
      else if (!e.target.closest('[data-edge]')) { addNode(false, toWorld(e.clientX, e.clientY)); }
    });
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
      else { vp.tx -= e.deltaX; vp.ty -= e.deltaY; paint(); }
    }, { passive: false });
    // Safari (trackpad) usa eventos gesture para pellizcar
    let gs = 1; svg.addEventListener('gesturestart', (e) => { e.preventDefault(); gs = 1; }); svg.addEventListener('gesturechange', (e) => { e.preventDefault(); zoomBy(e.scale / gs, e.clientX, e.clientY); gs = e.scale; });

    /* --- teclado --- */
    root.addEventListener('keydown', (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { if (e.key === 'Escape' && e.target !== edit) { e.preventDefault(); e.target.blur(); } return; }
      const m = Cu.util.mod(e);
      if (m && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); delSel(); }
      else if (e.key === 'Enter' && sel) { e.preventDefault(); editSel(); }
      else if (e.key === 'Tab' && sel && sel.type === 'node') { e.preventDefault(); addNode(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (connect) { connect = false; paint(); } else if (sel) { sel = null; paint(); } else tryClose(); }
      else if (sel && sel.type === 'node' && e.key.startsWith('Arrow')) { e.preventDefault(); const n = node(sel.id); const d = e.shiftKey ? 24 : 6; if (e.key === 'ArrowLeft') n.x -= d; if (e.key === 'ArrowRight') n.x += d; if (e.key === 'ArrowUp') n.y -= d; if (e.key === 'ArrowDown') n.y += d; commit(); }
    }, true);
    titleIn.addEventListener('change', () => { P.title = titleIn.value.trim().slice(0, 80); commit(); });
    titleIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); titleIn.blur(); } });
    root.addEventListener('keydown', (e) => e.stopPropagation()); // los atajos globales no actúan mientras el lienzo está abierto
    kindSel.addEventListener('change', () => { P.kind = kindSel.value; layout(P); commit(); fit(); });

    /* --- cerrar --- */
    function close() { root.remove(); document.body.classList.remove('dg-open'); window.removeEventListener('resize', onResize); onClose && onClose(); if (prevFocus && prevFocus.focus && !touch) try { prevFocus.focus({ preventScroll: true }); } catch (e) {} }
    async function tryClose() { commitEdit(); if (dirty && !(await Cu.layers.confirm({ title: '¿Descartar los cambios del esquema?', msg: 'Si cierras sin pulsar «Hecho», los cambios no se guardan.', ok: 'Descartar', danger: true }))) return; close(); }
    doneB.addEventListener('click', () => { commitEdit(); P.title = titleIn.value.trim().slice(0, 80); onSave && onSave(Cu.util.clone(P)); close(); });
    const onResize = Cu.util.debounce(() => paint(), 100); window.addEventListener('resize', onResize);
    requestAnimationFrame(() => { fit(); if (!touch) svg.focus?.(); });
    svg.setAttribute('tabindex', '0');
    return { close };
  }

  /** Esquema nuevo vacío (mapa mental con un nodo central) */
  const blank = () => ({ kind: 'mind', title: '', nodes: [{ id: 'root', text: 'Idea central', x: 0, y: 0, shape: 'pill', color: 'blue' }], edges: [] });
  /** Prepara un esquema que viene de la IA: colores, formas y colocación */
  function fromAI(v, kind) { const P = { kind, title: v.title || '', nodes: v.nodes.map((n) => ({ ...n, x: 0, y: 0, color: 'gray' })), edges: v.edges }; assignColors(P); layout(P); return P; }

  Cu.diagram = { layout, preview, open, exportPNG, toPNG, blank, fromAI, assignColors, KIND_NAME };
})();
