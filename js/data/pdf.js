/* Exportar a PDF (fase 5) con jsPDF (vendor/jspdf, MIT) y la fuente DejaVu Sans (vendor/pdffonts, licencia libre).
   El PDF es de texto real (se puede buscar y copiar), con imágenes, esquemas, tablas, índice y marcadores.
   No se usa la impresión del navegador porque el marco de Claude no la permite.
   Las fórmulas se pasan de LaTeX a texto matemático (fracciones con barra, subíndices, letras griegas). Los emojis no se dibujan. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const st = () => Cu.store;

  const PW = 595.28, PH = 841.89, M = 56, CW = PW - M * 2, TOP = 60, BOTTOM = PH - 58;
  const INK = [43, 42, 39], INK2 = [110, 108, 102], ACC = [35, 80, 194], RULE = [220, 218, 212];
  const BG = { gray: '#f1f1ef', brown: '#f4eeee', orange: '#fbecdd', yellow: '#fbf3db', green: '#edf3ec', blue: '#e7f0fb', purple: '#f2edfa', pink: '#faeef4', red: '#fbe9e7' };
  const CODE_BG = '#f3f2ef', MARK_BG = '#fbf0b5';
  const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const clean = (t) => String(t || '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}]/gu, '').replace(/[︎️​-‍⁠]/g, '').replace(/\t/g, '    ');

  /* ---------- Carga perezosa de la librería y las fuentes ---------- */
  let ready = null;
  function b64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
  function load() {
    if (ready) return ready;
    ready = (async () => {
      await Cu.util.loadScript('vendor/jspdf/jspdf.umd.min.js');
      const files = { 'DejaVuSans.ttf': ['DV', 'normal'], 'DejaVuSans-Bold.ttf': ['DV', 'bold'], 'DejaVuSans-Oblique.ttf': ['DV', 'italic'], 'DejaVuSans-BoldOblique.ttf': ['DV', 'bolditalic'], 'DejaVuSansMono.ttf': ['DVM', 'normal'] };
      const fonts = await Promise.all(Object.keys(files).map(async (f) => { const r = await fetch('vendor/pdffonts/' + f); if (!r.ok) throw new Error('font'); return [f, b64(await r.arrayBuffer())]; }));
      return { fonts, files };
    })();
    ready.catch(() => { ready = null; });
    return ready;
  }

  /* ---------- Texto en línea → trozos con estilo ---------- */
  function runs(html) {
    const t = document.createElement('template'); t.innerHTML = html || '';
    const out = [];
    const walk = (n, s) => {
      for (const x of n.childNodes) {
        if (x.nodeType === 3) { if (x.data) out.push({ ...s, t: x.data }); continue; }
        if (x.nodeType !== 1) continue;
        const tg = x.tagName; const ns = { ...s };
        if (tg === 'B' || tg === 'STRONG') ns.b = true;
        else if (tg === 'I' || tg === 'EM') ns.i = true;
        else if (tg === 'CODE') ns.code = true;
        else if (tg === 'S' || tg === 'DEL') ns.s = true;
        else if (tg === 'MARK') ns.mark = true;
        else if (tg === 'U') ns.u = true;
        else if (tg === 'BR') { out.push({ ...s, t: '\n' }); continue; }
        else if (tg === 'A') {
          const href = x.getAttribute('href') || '';
          const pid = Cu.links.idOf(href);
          if (pid) { const p = st().page(pid); ns.page = pid; if (p && !href.endsWith('-t')) { out.push({ ...ns, t: p.title || 'Sin título' }); continue; } }
          else if (/^https?:\/\//.test(href)) ns.href = href;
        }
        walk(x, ns);
      }
    };
    walk(t.content, {});
    return out.map((r) => ({ ...r, t: clean(r.t) })).filter((r) => r.t);
  }

  /* ---------- LaTeX → texto legible (fracciones con barra, subíndices y superíndices de verdad, símbolos) ---------- */
  const SYM = { times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', sim: '∼', equiv: '≡', propto: '∝', infty: '∞',
    sum: 'Σ', prod: 'Π', int: '∫', partial: '∂', nabla: '∇', to: '→', rightarrow: '→', Rightarrow: '⇒', leftarrow: '←', Leftarrow: '⇐', leftrightarrow: '↔', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔',
    in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', forall: '∀', exists: '∃', emptyset: '∅', neg: '¬', land: '∧', lor: '∨', ldots: '…', cdots: '⋯', dots: '…', prime: '′', degree: '°', circ: '∘', perp: '⊥', angle: '∠', '%': '%', '$': '$', '&': '&', '#': '#', '{': '{', '}': '}', _: '_',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', log: 'log', ln: 'ln', exp: 'exp', sin: 'sin', cos: 'cos', tan: 'tan', max: 'max', min: 'min', lim: 'lim', det: 'det', quad: '  ', qquad: '    ', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ' };
  function tex(src) {
    const out = []; let i = 0; const s = String(src || '');
    const push = (t, st) => { if (!t) return; const last = out[out.length - 1]; if (last && last.sub === st.sub && last.sup === st.sup && last.b === st.b && last.i === st.i) last.t += t; else out.push({ ...st, t }); };
    const group = () => { while (s[i] === ' ') i++; if (s[i] === '{') { let d = 0, j = i; for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) break; } const g = s.slice(i + 1, j); i = j + 1; return g; } if (s[i] === '\\') { const m = s.slice(i).match(/^\\([a-zA-Z]+|.)/); i += m[0].length; return m[0]; } return s[i++] || ''; };
    const sub = (str, st) => tex(str).forEach((x) => push(x.t, { ...st, b: st.b || x.b, sub: st.sub || x.sub, sup: st.sup || x.sup }));
    const complex = (g) => /[+\-=\s]/.test(g.replace(/\\[a-zA-Z]+/g, 'x').trim());
    const st0 = {};
    while (i < s.length) {
      const c = s[i];
      if (c === '\\') {
        const m = s.slice(i).match(/^\\([a-zA-Z]+|.)/); i += m[0].length; const name = m[1];
        if (/^(text|mathrm|textrm|operatorname|mathit|textit|mbox)$/.test(name)) sub(group().replace(/ /g, '\\ '), st0);
        else if (/^(textbf|mathbf|boldsymbol)$/.test(name)) sub(group(), { b: true });
        else if (/^(frac|dfrac|tfrac|cfrac)$/.test(name)) { const a = group(), b = group(); const pa = complex(a), pb = complex(b); if (pa) push('(', st0); sub(a, st0); if (pa) push(')', st0); push(' / ', st0); if (pb) push('(', st0); sub(b, st0); if (pb) push(')', st0); }
        else if (name === 'sqrt') { let n = ''; if (s[i] === '[') { const j = s.indexOf(']', i); n = s.slice(i + 1, j); i = j + 1; } if (n) push(n, { sup: true }); push('√(', st0); sub(group(), st0); push(')', st0); }
        else if (name === 'left' || name === 'right' || name === 'big' || name === 'Big' || name === 'bigg') { const d = s[i] === '\\' ? (s.slice(i).match(/^\\([a-zA-Z]+|.)/) || [''])[0] : s[i]; i += d.length; push(d === '.' ? '' : d.replace(/^\\/, '').replace('lbrace', '{').replace('rbrace', '}').replace('vert', '|').replace('langle', '⟨').replace('rangle', '⟩'), st0); }
        else if (/^(hat|bar|vec|tilde|overline|underline|dot|ddot|widehat|mathcal|mathbb)$/.test(name)) sub(group(), st0);
        else if (name === '\\') push('\n', st0);
        else if (SYM[name] != null) push(SYM[name], st0);
        else push(name, st0);
        continue;
      }
      if (c === '^' || c === '_') { i++; const g = group(); sub(g, c === '^' ? { sup: true } : { sub: true }); continue; }
      if (c === '{' || c === '}') { i++; continue; }
      if (c === '&') { i++; push(' ', st0); continue; }
      if (c === '~') { i++; push(' ', st0); continue; }
      push(c, st0); i++;
    }
    return out.map((r) => ({ ...r, t: r.t.replace(/ {2,}/g, (m) => m.length > 3 ? '    ' : ' ') }));
  }

  /* ---------- Motor de maquetación ---------- */
  function make(J, fontsData, title) {
    const doc = new J.jsPDF({ unit: 'pt', format: 'a4', compress: true });
    fontsData.fonts.forEach(([f, data]) => { doc.addFileToVFS(f, data); const [fam, style] = fontsData.files[f]; doc.addFont(f, fam, style); });
    doc.setProperties({ title, creator: 'Cuaderno', subject: 'Apuntes' });
    const S = { doc, y: TOP, links: [], starts: {}, pageTitle: title };
    S.font = (r, size) => { doc.setFont(r.code ? 'DVM' : 'DV', r.code ? 'normal' : r.b && r.i ? 'bolditalic' : r.b ? 'bold' : r.i ? 'italic' : 'normal'); doc.setFontSize((r.code ? size * 0.9 : size) * (r.sub || r.sup ? 0.72 : 1)); };
    S.page = () => doc.getCurrentPageInfo().pageNumber;
    S.newPage = () => { doc.addPage(); S.y = TOP; };
    S.ensure = (h) => { if (S.y + h > BOTTOM && S.y > TOP + 1) S.newPage(); };
    S.fill = (c, x, y, w, h, r) => { doc.setFillColor(...hex(c)); if (r) doc.roundedRect(x, y, w, h, r, r, 'F'); else doc.rect(x, y, w, h, 'F'); };
    return S;
  }

  /** Reparte los trozos en líneas de ancho `width` */
  function layout(S, rs, width, size) {
    const doc = S.doc; const lines = []; let cur = { items: [], w: 0 }; let space = null;
    const push = () => { lines.push(cur); cur = { items: [], w: 0 }; space = null; };
    for (const r of rs) {
      const parts = r.t.split(/(\n|[  ]+)/);
      for (const p of parts) {
        if (!p) continue;
        if (p === '\n') { push(); continue; }
        S.font(r, size);
        if (/^[  ]+$/.test(p)) { if (cur.items.length) space = { r, w: doc.getTextWidth(' ') }; continue; }
        let w = doc.getTextWidth(p);
        if (cur.items.length && cur.w + (space ? space.w : 0) + w > width) push();
        if (w > width) { // palabra larguísima (p. ej. una URL): se corta por caracteres
          let chunk = '';
          for (const ch of p) { if (doc.getTextWidth(chunk + ch) > width - cur.w && chunk) { cur.items.push({ r, t: chunk, x: cur.w, w: doc.getTextWidth(chunk) }); cur.w += doc.getTextWidth(chunk); push(); chunk = ''; } chunk += ch; }
          if (chunk) { w = doc.getTextWidth(chunk); cur.items.push({ r, t: chunk, x: cur.w, w }); cur.w += w; }
          continue;
        }
        if (space && cur.items.length) cur.w += space.w;
        cur.items.push({ r, t: p, x: cur.w, w }); cur.w += w; space = null;
      }
    }
    if (cur.items.length || !lines.length) lines.push(cur);
    return lines;
  }

  /** Dibuja texto con estilo; `bg` pinta un fondo por línea (avisos, citas) */
  function paragraph(S, rs, { x = M, width = CW, size = 10.5, lh = 1.5, color = INK, bg = null, bgX = x, bgW = width, padTop = 0, padBottom = 0, bar = null, align = 'left' } = {}) {
    const doc = S.doc; const lines = layout(S, rs, width, size); const L = size * lh;
    if (bg && padTop) { S.ensure(padTop + L); S.fill(bg, bgX, S.y, bgW, padTop); S.y += padTop; }
    for (const ln of lines) {
      S.ensure(L);
      if (bg) S.fill(bg, bgX, S.y, bgW, L);
      if (bar) { doc.setFillColor(...bar); doc.rect(bgX, S.y, 2.5, L, 'F'); }
      const off = align === 'center' ? (width - ln.w) / 2 : 0;
      const ty0 = S.y + (L - size) / 2;
      for (const it of ln.items) {
        const r = it.r; const ix = x + off + it.x;
        const ty = ty0 + (r.sub ? size * 0.42 : r.sup ? -size * 0.12 : 0);
        S.font(r, size);
        if (r.code) S.fill(CODE_BG, ix - 1.5, ty - 1, it.w + 3, size + 3, 2);
        if (r.mark) S.fill(MARK_BG, ix, ty - 1, it.w, size + 3);
        const col = r.href || r.page ? ACC : color;
        doc.setTextColor(...col);
        doc.text(it.t, ix, ty, { baseline: 'top' });
        if (r.s || r.u || r.href) { doc.setDrawColor(...col); doc.setLineWidth(0.6); const ly = r.s ? ty + size * 0.5 : ty + size * 1.02; doc.line(ix, ly, ix + it.w, ly); }
        if (r.href) doc.link(ix, ty, it.w, size, { url: r.href });
        if (r.page) S.links.push({ page: S.page(), x: ix, y: ty, w: it.w, h: size, target: r.page });
      }
      S.y += L;
    }
    if (bg && padBottom) { S.ensure(padBottom); S.fill(bg, bgX, S.y, bgW, padBottom); S.y += padBottom; }
  }

  /* ---------- Imágenes ---------- */
  async function imgData(src, maxSide = 1600) {
    const r = await fetch(src); if (!r.ok) throw new Error('img');
    const bmp = await createImageBitmap(await r.blob());
    const sc = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    return { url: c.toDataURL('image/jpeg', 0.86), w: c.width, h: c.height };
  }
  async function assetData(assetId) { // con la copia sin conexión como respaldo
    try { return await imgData(Cu.images.url(assetId)); }
    catch (e) { const u = Cu.offline && (await Cu.offline.imageUrl(assetId)); if (u) return imgData(u); throw e; }
  }
  function placeImage(S, d, { x = M, width = CW, pct = 100 } = {}) {
    let w = Math.min(width, (CW * pct) / 100); let h = (d.h / d.w) * w;
    const maxH = BOTTOM - TOP - 30; if (h > maxH) { w *= maxH / h; h = maxH; }
    S.ensure(h + 4);
    const ix = x + (width - w) / 2;
    S.doc.addImage(d.url, 'JPEG', ix, S.y, w, h, undefined, 'FAST');
    S.y += h + 6;
  }

  /* ---------- Bloques ---------- */
  async function blocks(S, list, indent = 0, onProgress) {
    let n = 0;
    for (const b of list || []) {
      n = b.type === 'ol' ? n + 1 : 0;
      const x = M + indent, w = CW - indent;
      const P = b.props || {};
      const txt = runs(b.text);
      switch (b.type) {
        case 'h1': S.y += 14; S.ensure(40); paragraph(S, txt.map((r) => ({ ...r, b: true })), { x, width: w, size: 17, lh: 1.3 }); S.y += 4; break;
        case 'h2': S.y += 11; S.ensure(34); paragraph(S, txt.map((r) => ({ ...r, b: true })), { x, width: w, size: 14, lh: 1.3 }); S.y += 3; break;
        case 'h3': S.y += 8; S.ensure(30); paragraph(S, txt.map((r) => ({ ...r, b: true })), { x, width: w, size: 12, lh: 1.35 }); S.y += 2; break;
        case 'ul': case 'ol': case 'todo': case 'toggle': {
          const mark = b.type === 'ul' ? ['•', '•', '◦'][Math.floor(indent / 16) % 3] : b.type === 'ol' ? n + '.' : b.type === 'todo' ? (P.checked ? '☑' : '☐') : '▸';
          S.ensure(16); const y0 = S.y;
          S.doc.setFont('DV', 'normal'); S.doc.setFontSize(10.5); S.doc.setTextColor(...(b.type === 'todo' || b.type === 'toggle' ? INK2 : INK));
          S.doc.text(mark, x + (b.type === 'ol' ? 0 : 2), y0 + 2.6, { baseline: 'top' });
          paragraph(S, b.type === 'todo' && P.checked ? txt.map((r) => ({ ...r, s: true })) : txt, { x: x + 16, width: w - 16, color: b.type === 'todo' && P.checked ? INK2 : INK });
          S.y += 1.5; break;
        }
        case 'quote': S.y += 2; paragraph(S, txt.map((r) => ({ ...r, i: true })), { x: x + 12, width: w - 12, color: INK2, bar: RULE, bgX: x }); S.y += 4; break;
        case 'callout': S.y += 3; paragraph(S, txt, { x: x + 12, width: w - 24, bg: BG[P.color] || BG.gray, bgX: x, bgW: w, padTop: 8, padBottom: 8 }); S.y += 5; break;
        case 'code': {
          S.y += 3; const lines = (P.code || '').replace(/\t/g, '    ').split('\n');
          paragraph(S, [{ code: true, t: clean(lines.join('\n')) }], { x: x + 10, width: w - 20, size: 9.6, lh: 1.45, bg: CODE_BG, bgX: x, bgW: w, padTop: 7, padBottom: 7 });
          S.y += 5; break;
        }
        case 'math': { if (!P.latex) break; S.y += 4; let r; try { r = tex(P.latex).map((x) => ({ ...x, t: clean(x.t) })); } catch (e) { r = [{ code: true, t: clean(P.latex) }]; } paragraph(S, r, { x: x + 10, width: w - 20, size: 11.5, lh: 1.7, align: 'center' }); S.y += 5; break; }
        case 'divider': S.y += 6; S.ensure(8); S.doc.setDrawColor(...RULE); S.doc.setLineWidth(0.8); S.doc.line(x, S.y, x + w, S.y); S.y += 8; break;
        case 'image': {
          if (!P.assetId && !P._local) break;
          try { const d = P._local ? await imgData(P._local) : await assetData(P.assetId); S.y += 4; placeImage(S, d, { x, width: w, pct: P.width || 100 }); }
          catch (e) { paragraph(S, [{ i: true, t: '[Imagen no disponible]' }], { x, width: w, color: INK2, size: 9 }); }
          if (Cu.rt.plain(P.caption)) paragraph(S, runs(P.caption), { x, width: w, size: 8.8, color: INK2, align: 'center' });
          S.y += 4; break;
        }
        case 'diagram': {
          try {
            const blob = await Cu.diagram.toPNG(P);
            const u = URL.createObjectURL(blob);
            try { const d = await imgData(u, 2400); S.y += 4; placeImage(S, d, { x, width: w }); } finally { URL.revokeObjectURL(u); }
          } catch (e) { paragraph(S, [{ i: true, t: '[Esquema]' }], { x, width: w, color: INK2 }); }
          S.y += 4; break;
        }
        case 'table': await table(S, P, x, w); break;
        default: if (b.text != null) { paragraph(S, txt, { x, width: w }); S.y += 4; }
      }
      if (b.children && b.children.length) await blocks(S, b.children, indent + 16, onProgress);
    }
  }
  async function table(S, P, x, w) {
    const rows = P.rows || []; if (!rows.length) return;
    const cols = Math.max(...rows.map((r) => r.length)); const cw = w / cols; const pad = 5; const size = 9;
    const doc = S.doc;
    const measure = (row, head) => row.map((c) => layout(S, head ? runs(c).map((r) => ({ ...r, b: true })) : runs(c), cw - pad * 2, size));
    const drawRow = (row, head) => {
      const ls = measure(row, head); const L = size * 1.4;
      const h = Math.max(...ls.map((l) => l.length)) * L + pad * 2;
      if (S.y + h > BOTTOM) { S.newPage(); if (P.header && !head && rows.length > 1) drawRow(rows[0], true); }
      if (head) S.fill('#f1f1ef', x, S.y, w, h);
      doc.setDrawColor(...RULE); doc.setLineWidth(0.6);
      for (let i = 0; i < cols; i++) {
        doc.rect(x + i * cw, S.y, cw, h);
        const saveY = S.y; S.y = S.y + pad;
        paragraph(S, head ? runs(row[i] || '').map((r) => ({ ...r, b: true })) : runs(row[i] || ''), { x: x + i * cw + pad, width: cw - pad * 2, size, lh: 1.4 });
        S.y = saveY;
      }
      S.y += h;
    };
    S.y += 4;
    rows.forEach((r, i) => drawRow(r, P.header && i === 0));
    S.y += 8;
  }

  /* ---------- Cabecera de cada página de apuntes ---------- */
  function pageHeader(S, p) {
    const doc = S.doc;
    paragraph(S, [{ b: true, t: clean(p.title) || 'Sin título' }], { size: 22, lh: 1.25 });
    const s = p.subjectId && st().subject(p.subjectId);
    const meta = [s ? clean(s.name).trim() : null, 'Actualizada el ' + Cu.util.fmtDate(p.updatedAt), (p.tags || []).length ? p.tags.map((t) => '#' + t).join(' ') : null].filter(Boolean).join('  ·  ');
    S.y += 2; paragraph(S, [{ t: meta }], { size: 8.8, color: INK2 });
    S.y += 6; doc.setDrawColor(...RULE); doc.setLineWidth(0.8); doc.line(M, S.y, M + CW, S.y); S.y += 12;
  }

  /**
   * Crea un PDF con varias páginas de apuntes.
   * items: [{ page, blocks, depth }] en orden; title: título del documento.
   */
  async function build(items, title, { onProgress } = {}) {
    const fontsData = await load();
    const J = window.jspdf;
    const S = make(J, fontsData, title);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (i > 0) S.newPage();
      S.starts[it.page.id] = S.page();
      pageHeader(S, it.page);
      await blocks(S, it.blocks);
      if (onProgress) onProgress(i + 1, items.length);
    }
    const doc = S.doc;
    // Índice (si hay varias páginas)
    let off = 0;
    if (items.length > 1) {
      const per = 34; off = Math.ceil((items.length + 2) / per);
      for (let k = 0; k < off; k++) doc.insertPage(1);
      doc.setPage(1); S.y = TOP;
      paragraph(S, [{ b: true, t: clean(title) }], { size: 22, lh: 1.25 });
      paragraph(S, [{ t: items.length + ' páginas · exportado el ' + Cu.util.fmtDate(Date.now()) }], { size: 9, color: INK2 }); S.y += 14;
      let pg = 1;
      items.forEach((it) => {
        if (S.y + 18 > BOTTOM) { pg++; doc.setPage(pg); S.y = TOP; }
        const target = S.starts[it.page.id] + off;
        const indent = Math.min(it.depth || 0, 4) * 14;
        const t = clean(it.page.title) || 'Sin título';
        doc.setFont('DV', it.depth ? 'normal' : 'bold'); doc.setFontSize(10.5); doc.setTextColor(...INK);
        const num = String(target); const nw = doc.getTextWidth(num);
        let shown = t; while (doc.getTextWidth(shown) > CW - indent - nw - 24 && shown.length > 4) shown = shown.slice(0, -2);
        if (shown !== t) shown = shown.trimEnd() + '…';
        doc.text(shown, M + indent, S.y, { baseline: 'top' });
        doc.setTextColor(...INK2); doc.text(num, M + CW - nw, S.y, { baseline: 'top' });
        doc.setDrawColor(...RULE); doc.setLineDashPattern([1, 2.5], 0); doc.line(M + indent + doc.getTextWidth(shown) + 6, S.y + 9, M + CW - nw - 6, S.y + 9); doc.setLineDashPattern([], 0);
        doc.link(M, S.y - 2, CW, 16, { pageNumber: target });
        S.y += 18;
      });
    }
    // Enlaces internos entre páginas exportadas
    for (const l of S.links) { if (S.starts[l.target] == null) continue; doc.setPage(l.page + off); doc.link(l.x, l.y, l.w, l.h, { pageNumber: S.starts[l.target] + off }); }
    // Marcadores (panel lateral del lector de PDF)
    try { items.forEach((it) => doc.outline.add(null, clean(it.page.title) || 'Sin título', { pageNumber: S.starts[it.page.id] + off })); } catch (e) { /* lector sin marcadores */ }
    // Pie: título y número de página
    const N = doc.getNumberOfPages();
    for (let i = 1; i <= N; i++) {
      doc.setPage(i); doc.setFont('DV', 'normal'); doc.setFontSize(8); doc.setTextColor(...INK2);
      let tt = 'Cuaderno · ' + clean(title); while (doc.getTextWidth(tt) > CW - 60 && tt.length > 10) tt = tt.slice(0, -2);
      doc.text(tt, M, PH - 34, { baseline: 'top' });
      const pn = i + ' / ' + N; doc.text(pn, M + CW - doc.getTextWidth(pn), PH - 34, { baseline: 'top' });
    }
    return doc.output('blob');
  }

  Cu.pdf = { build, load };
})();
