/* Texto enriquecido: limpieza de HTML, posición del cursor, división de bloques,
   atajos Markdown en línea y conversión de HTML/Markdown pegado a bloques. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const ZW = /​/g;

  /* ---------- Limpieza: solo se guardan estas etiquetas ---------- */
  const MAP = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', CODE: 'code', A: 'a', MARK: 'mark', BR: 'br' };
  const safeHref = (h) => { h = String(h || '').trim(); return /^(https?:|mailto:|#p-)/i.test(h) ? h : ''; };
  function cleanNode(node, out) {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3) { out.append(document.createTextNode(n.data.replace(ZW, ''))); continue; }
      if (n.nodeType !== 1) continue;
      let tag = MAP[n.tagName];
      // estilos en línea que ponen algunos navegadores al aplicar formato
      if (!tag && n.tagName === 'SPAN') {
        const st = n.style || {};
        if (/bold|[6-9]00/.test(st.fontWeight)) tag = 'b'; else if (st.fontStyle === 'italic') tag = 'i';
        else if (/line-through/.test(st.textDecoration || st.textDecorationLine)) tag = 's'; else if (/underline/.test(st.textDecoration || st.textDecorationLine)) tag = 'u';
      }
      if (tag === 'br') { out.append(document.createElement('br')); continue; }
      if (!tag) {
        if (/^(DIV|P|LI|H[1-6])$/.test(n.tagName) && out.childNodes.length && out.lastChild.nodeName !== 'BR') out.append(document.createElement('br'));
        cleanNode(n, out); continue;
      }
      const el = document.createElement(tag);
      if (tag === 'a') { const h = safeHref(n.getAttribute('href')); if (!h) { cleanNode(n, out); continue; } el.setAttribute('href', h); }
      cleanNode(n, el);
      if (el.childNodes.length) out.append(el);
    }
    return out;
  }
  function sanitize(html) {
    if (!html) return '';
    const t = document.createElement('template'); t.innerHTML = html;
    const div = cleanNode(t.content, document.createElement('div'));
    div.normalize();
    while (div.lastChild && div.lastChild.nodeName === 'BR') div.lastChild.remove(); // <br> final sobrante
    return div.innerHTML;
  }
  function plain(html) { if (!html) return ''; const t = document.createElement('template'); t.innerHTML = String(html).replace(/<br\s*\/?>/gi, '\n'); return (t.content.textContent || '').replace(ZW, ''); }
  function plainOfBlocks(blocks) {
    const out = [];
    const walk = (bs) => bs.forEach((b) => {
      if (b.text) out.push(plain(b.text));
      if (b.type === 'code') out.push(b.props.code || '');
      if (b.type === 'table') b.props.rows.forEach((r) => out.push(r.map(plain).join(' ')));
      if (b.type === 'image' && b.props.caption) out.push(plain(b.props.caption));
      if (b.children) walk(b.children);
    });
    walk(blocks || []);
    return out.join(' ').replace(/\s+/g, ' ').trim();
  }
  const isEmpty = (el) => !(el.textContent || '').replace(ZW, '').length && !el.querySelector('img');

  /* ---------- Cursor: desplazamiento en caracteres (un <br> cuenta 1) ---------- */
  function offsetOf(root, node, off) {
    let n = 0, done = false;
    (function walk(x) {
      if (done) return;
      if (x === node && x.nodeType === 3) { n += off; done = true; return; }
      if (x === node) { for (let i = 0; i < off && i < x.childNodes.length; i++) walk2(x.childNodes[i]); done = true; return; }
      if (x.nodeType === 3) { n += x.data.length; return; }
      if (x.nodeName === 'BR') { n += 1; return; }
      for (const c of x.childNodes) { walk(c); if (done) return; }
    })(root);
    function walk2(x) { if (x.nodeType === 3) n += x.data.length; else if (x.nodeName === 'BR') n += 1; else x.childNodes.forEach(walk2); }
    return n;
  }
  function getCaret(root) {
    const s = window.getSelection(); if (!s || !s.rangeCount) return null;
    const r = s.getRangeAt(0); if (!root.contains(r.startContainer)) return null;
    return { start: offsetOf(root, r.startContainer, r.startOffset), end: offsetOf(root, r.endContainer, r.endOffset), collapsed: r.collapsed };
  }
  function textLen(root) { let n = 0; (function w(x) { if (x.nodeType === 3) n += x.data.length; else if (x.nodeName === 'BR') n += 1; else x.childNodes.forEach(w); })(root); return n; }
  function pointAt(root, target) {
    let n = 0, res = null;
    (function walk(x) {
      if (res) return;
      if (x.nodeType === 3) { if (n + x.data.length >= target) { res = [x, target - n]; return; } n += x.data.length; return; }
      if (x.nodeName === 'BR') { if (n + 1 > target) { res = ['before', x]; return; } n += 1; if (n === target && !x.nextSibling) { res = ['after', x]; } return; }
      for (const c of x.childNodes) { walk(c); if (res) return; }
    })(root);
    return res;
  }
  function setCaret(root, start = 0, end = start) {
    if (!root) return;
    const sel = window.getSelection(); const r = document.createRange();
    const place = (pos, setter) => {
      const p = pointAt(root, Math.max(0, pos));
      if (!p) { r[setter === 'start' ? 'setStart' : 'setEnd'](root, root.childNodes.length); return; }
      if (p[0] === 'before') r[setter === 'start' ? 'setStartBefore' : 'setEndBefore'](p[1]);
      else if (p[0] === 'after') r[setter === 'start' ? 'setStartAfter' : 'setEndAfter'](p[1]);
      else r[setter === 'start' ? 'setStart' : 'setEnd'](p[0], p[1]);
    };
    if (start === Infinity) { r.selectNodeContents(root); r.collapse(false); }
    else { place(start, 'start'); if (end !== start && end !== Infinity) place(end, 'end'); else if (end === Infinity) r.setEnd(root, root.childNodes.length); else r.collapse(true); }
    sel.removeAllRanges(); sel.addRange(r);
  }
  /** Parte el contenido en el cursor: devuelve [antes, después] en HTML limpio */
  function splitAtCaret(root) {
    const s = window.getSelection(); if (!s.rangeCount) return [root.innerHTML, ''];
    const r = s.getRangeAt(0); r.deleteContents();
    const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEnd(root, root.childNodes.length);
    const frag = tail.extractContents();
    const d = document.createElement('div'); d.append(frag);
    return [sanitize(root.innerHTML), sanitize(d.innerHTML)];
  }
  function caretRect() {
    const s = window.getSelection(); if (!s.rangeCount) return null;
    const r = s.getRangeAt(0).cloneRange(); r.collapse(false);
    let rect = r.getClientRects()[0];
    if (!rect || (!rect.width && !rect.height && !rect.top)) { const n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement; rect = n && n.getBoundingClientRect(); }
    return rect;
  }
  function onFirstLine(el) { const c = caretRect(); if (!c) return true; const lh = parseFloat(getComputedStyle(el).lineHeight) || 24; return c.top - el.getBoundingClientRect().top < lh * 0.9; }
  function onLastLine(el) { const c = caretRect(); if (!c) return true; const lh = parseFloat(getComputedStyle(el).lineHeight) || 24; return el.getBoundingClientRect().bottom - c.bottom < lh * 0.9; }

  /* ---------- Atajos Markdown en línea: **negrita**, *cursiva*, `código`, ~~tachado~~, ==resaltado== ---------- */
  const INLINE = [[/\*\*([^*\n]+)\*\*$/, 'b'], [/__([^_\n]+)__$/, 'b'], [/(?:^|[^*\w])\*([^*\s][^*\n]*)\*$/, 'i'], [/(?:^|[^_\w])_([^_\s][^_\n]*)_$/, 'i'], [/`([^`\n]+)`$/, 'code'], [/~~([^~\n]+)~~$/, 's'], [/==([^=\n]+)==$/, 'mark']];
  function inlineMarkdown() {
    const s = window.getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
    const node = s.anchorNode; if (!node || node.nodeType !== 3) return false;
    if (node.parentElement.closest('code')) return false;
    const before = node.data.slice(0, s.anchorOffset);
    for (const [re, tag] of INLINE) {
      const m = before.match(re); if (!m) continue;
      const inner = m[1];
      const markLen = re.source.startsWith('\\*\\*') || re.source.startsWith('__') || tag === 's' || tag === 'mark' ? 2 : 1;
      const start = s.anchorOffset - (inner.length + 2 * markLen);
      const r = document.createRange(); r.setStart(node, start); r.setEnd(node, s.anchorOffset);
      r.deleteContents();
      const el = document.createElement(tag); el.textContent = inner;
      const after = document.createTextNode('​');
      r.insertNode(after); r.insertNode(el);
      const nr = document.createRange(); nr.setStart(after, 1); nr.collapse(true); s.removeAllRanges(); s.addRange(nr);
      return true;
    }
    return false;
  }
  /* Atajos al inicio del bloque (se activan al escribir espacio) */
  const PREFIX = [[/^#$/, 'h1'], [/^##$/, 'h2'], [/^###$/, 'h3'], [/^[-*+•]$/, 'ul'], [/^1[.)]$/, 'ol'], [/^\[\s?\]$/, 'todo'], [/^\[x\]$/i, 'todo-x'], [/^>$/, 'quote'], [/^>>$/, 'toggle'], [/^!$/, 'callout'], [/^\$\$$/, 'math']];
  function blockPrefix(text) { text = text.replace(/ /g, ' ').replace(ZW, ''); for (const [re, t] of PREFIX) if (re.test(text)) return t; return null; }

  /* ---------- Pegar: HTML o Markdown → bloques ---------- */
  function mdLineToBlock(line) {
    const B = Cu.schema.newBlock; let m;
    const inl = (s) => sanitize(Cu.util.esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>'));
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) return B('h' + m[1].length, { text: inl(m[2]) });
    if ((m = line.match(/^\s*[-*+•]\s+\[( |x)\]\s+(.*)$/i))) return B('todo', { text: inl(m[2]), props: { checked: m[1].toLowerCase() === 'x' } });
    if ((m = line.match(/^\s*[-*+•]\s+(.*)$/))) return B('ul', { text: inl(m[1]) });
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) return B('ol', { text: inl(m[1]) });
    if ((m = line.match(/^>\s?(.*)$/))) return B('quote', { text: inl(m[1]) });
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) return B('divider');
    return B('p', { text: inl(line) });
  }
  function markdownToBlocks(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n'); const out = []; let code = null;
    for (const line of lines) {
      const f = line.match(/^```\s*(\w+)?/);
      if (f) { if (code) { out.push(Cu.schema.newBlock('code', { props: { lang: code.lang, code: code.lines.join('\n') } })); code = null; } else code = { lang: (f[1] || 'plaintext').toLowerCase(), lines: [] }; continue; }
      if (code) { code.lines.push(line); continue; }
      if (!line.trim()) continue;
      if (/^\$\$.*\$\$$/.test(line.trim())) { out.push(Cu.schema.newBlock('math', { props: { latex: line.trim().slice(2, -2) } })); continue; }
      out.push(mdLineToBlock(line));
    }
    if (code) out.push(Cu.schema.newBlock('code', { props: { lang: code.lang, code: code.lines.join('\n') } }));
    return out;
  }
  function htmlToBlocks(html) {
    const B = Cu.schema.newBlock; const t = document.createElement('template'); t.innerHTML = html;
    const out = [];
    const inlineHtml = (el) => sanitize(el.innerHTML).replace(/^(<br>)+|(<br>)+$/g, '');
    function walk(node) {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { if (n.data.trim()) out.push(B('p', { text: sanitize(Cu.util.esc(n.data.trim())) })); continue; }
        if (n.nodeType !== 1) continue;
        const tag = n.tagName;
        if (/^H[1-6]$/.test(tag)) out.push(B('h' + Math.min(3, +tag[1]), { text: inlineHtml(n) }));
        else if (tag === 'UL' || tag === 'OL') [...n.children].filter((li) => li.tagName === 'LI').forEach((li) => {
          const cb = li.querySelector('input[type=checkbox]');
          const sub = [...li.children].filter((c) => c.tagName === 'UL' || c.tagName === 'OL'); sub.forEach((s) => s.remove());
          out.push(cb ? B('todo', { text: inlineHtml(li), props: { checked: cb.checked } }) : B(tag === 'UL' ? 'ul' : 'ol', { text: inlineHtml(li) }));
          sub.forEach((s) => walk({ childNodes: [s] }));
        });
        else if (tag === 'BLOCKQUOTE') out.push(B('quote', { text: inlineHtml(n) }));
        else if (tag === 'PRE') out.push(B('code', { props: { lang: 'plaintext', code: n.textContent.replace(/\n$/, '') } }));
        else if (tag === 'HR') out.push(B('divider'));
        else if (tag === 'TABLE') {
          const rows = [...n.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => inlineHtml(td)));
          if (rows.length) out.push(B('table', { props: { rows, header: !!n.querySelector('th') } }));
        }
        else if (/^(P|DIV|SECTION|ARTICLE|MAIN|BODY|HEADER|FOOTER|LI|FIGURE|FIGCAPTION)$/.test(tag)) {
          if ([...n.children].some((c) => /^(P|DIV|H[1-6]|UL|OL|TABLE|PRE|BLOCKQUOTE|HR|SECTION)$/.test(c.tagName))) walk(n);
          else { const x = inlineHtml(n); if (plain(x).trim()) out.push(B('p', { text: x })); }
        }
        else if (/^(B|STRONG|I|EM|U|S|A|CODE|MARK|SPAN|FONT|SUB|SUP)$/.test(tag)) { const x = inlineHtml({ innerHTML: n.outerHTML }); if (plain(x).trim()) out.push(B('p', { text: x })); }
        else if (tag !== 'STYLE' && tag !== 'SCRIPT' && tag !== 'META' && tag !== 'IMG') walk(n);
      }
    }
    walk(t.content);
    return out;
  }

  Cu.rt = { sanitize, plain, plainOfBlocks, isEmpty, getCaret, setCaret, textLen, splitAtCaret, caretRect, onFirstLine, onLastLine, inlineMarkdown, blockPrefix, markdownToBlocks: (t) => (Cu.md ? Cu.md.toBlocks(t) : markdownToBlocks(t)), htmlToBlocks, safeHref };
})();
