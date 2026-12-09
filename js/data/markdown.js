/* Conversión bloques ↔ Markdown. Se usa para enviar apuntes a Claude, para leer sus respuestas,
   al pegar texto y (fase 5) para exportar. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { esc } = Cu.util;
  const S = () => Cu.schema;

  /* ---------- HTML en línea → Markdown ---------- */
  function inlineToMd(html, opts = {}) {
    if (!html) return '';
    const t = document.createElement('template'); t.innerHTML = html;
    const walk = (n) => [...n.childNodes].map((x) => {
      if (x.nodeType === 3) return x.data.replace(/​/g, '');
      if (x.nodeType !== 1) return '';
      const inner = walk(x);
      switch (x.tagName) {
        case 'B': case 'STRONG': return inner.trim() ? `**${inner}**` : inner;
        case 'I': case 'EM': return inner.trim() ? `*${inner}*` : inner;
        case 'S': case 'DEL': return `~~${inner}~~`;
        case 'CODE': return '`' + inner + '`';
        case 'MARK': return `==${inner}==`;
        case 'BR': return '\n';
        case 'A': {
          const href = x.getAttribute('href') || '';
          if (href.startsWith('#p-')) {
            const pid = Cu.links.idOf(href); const p = Cu.store && Cu.store.page(pid);
            const text = p && !href.endsWith('-t') ? p.title || 'Sin título' : inner;
            const r = opts.link && opts.link(pid, text); if (r) return r;
            return `[[${p ? p.title || 'Sin título' : inner}]]`;
          }
          return `[${inner}](${href})`;
        }
        default: return inner;
      }
    }).join('');
    return walk(t.content);
  }

  /* ---------- Bloques → Markdown ---------- */
  function fromBlocks(blocks, depth = 0, opts = {}) {
    const pad = '  '.repeat(depth); const out = []; let n = 0; let prev = null;
    const LIST = new Set(['ul', 'ol', 'todo', 'toggle']);
    for (const b of blocks || []) {
      if (opts.pretty && depth === 0 && prev && !(LIST.has(b.type) && LIST.has(prev.type) && b.type === prev.type)) out.push('\u0001'); // línea en blanco entre bloques
      prev = b;
      n = b.type === 'ol' ? n + 1 : 0;
      const txt = (s) => inlineToMd(s, opts).replace(/\n/g, '\n' + pad + '  ');
      switch (b.type) {
        case 'h1': out.push(pad + '# ' + txt(b.text)); break;
        case 'h2': out.push(pad + '## ' + txt(b.text)); break;
        case 'h3': out.push(pad + '### ' + txt(b.text)); break;
        case 'ul': out.push(pad + '- ' + txt(b.text)); break;
        case 'ol': out.push(pad + n + '. ' + txt(b.text)); break;
        case 'todo': out.push(pad + '- [' + (b.props.checked ? 'x' : ' ') + '] ' + txt(b.text)); break;
        case 'quote': out.push(pad + '> ' + txt(b.text)); break;
        case 'callout': out.push(pad + '> ' + (b.props.icon || '💡') + ' ' + txt(b.text)); break;
        case 'toggle': out.push(pad + '- ▸ ' + txt(b.text)); break;
        case 'code': out.push(pad + '```' + (b.props.lang && b.props.lang !== 'plaintext' ? b.props.lang : ''), ...(b.props.code || '').split('\n').map((l) => pad + l), pad + '```'); break;
        case 'math': if (b.props.latex) out.push(pad + '$$' + b.props.latex + '$$'); break;
        case 'divider': out.push(pad + '---'); break;
        case 'image': out.push(pad + '![' + (Cu.rt.plain(b.props.caption) || 'imagen').replace(/[\[\]]/g, '') + '](' + ((opts.image && opts.image(b)) || 'imagen') + ')'); break;
        case 'table': {
          const rows = b.props.rows.map((r) => '| ' + r.map((c) => inlineToMd(c, opts).replace(/\n/g, ' ').replace(/\|/g, '\\|')).join(' | ') + ' |');
          if (rows.length) { rows.splice(1, 0, '| ' + b.props.rows[0].map(() => '---').join(' | ') + ' |'); out.push(...rows.map((r) => pad + r)); }
          break;
        }
        case 'diagram': {
          const P = b.props; const img = opts.diagram && opts.diagram(b);
          out.push(pad + (img ? `![Esquema${P.title ? ': ' + P.title.replace(/[\[\]]/g, '') : ''}](${img})` : `[Esquema${P.title ? ': ' + P.title : ''}]`));
          const name = Object.fromEntries((P.nodes || []).map((x) => [x.id, x.text]));
          (P.edges || []).forEach((e) => out.push(pad + `- ${name[e.from] || '?'} → ${e.label ? '(' + e.label + ') ' : ''}${name[e.to] || '?'}`));
          if (!(P.edges || []).length) (P.nodes || []).forEach((x) => out.push(pad + '- ' + x.text));
          break;
        }
        default: if (b.text != null) out.push(pad + txt(b.text));
      }
      if (b.children && b.children.length) out.push(fromBlocks(b.children, depth + 1, opts));
    }
    return out.filter((l) => l !== '').join('\n').replace(/\u0001/g, '');
  }

  /* ---------- Markdown en línea → HTML limpio ---------- */
  function findPageByTitle(t) { const n = Cu.util.norm(t).trim(); return Cu.store && Cu.store.state.ready ? Cu.store.livePages().find((p) => Cu.util.norm(p.title).trim() === n) : null; }
  function inline(s) {
    let h = esc(s);
    const codes = [];
    h = h.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; }); // proteger código
    h = h.replace(/\[\[([^\]]{1,120})\]\]/g, (m, t) => {
      const raw = t.replace(/&amp;/g, '&'); const label = t.includes('|') ? t.split('|')[1] : t;
      const w = CUR.wiki && CUR.wiki(raw); if (w) return `<a href="${w}">${label}</a>`;
      const p = findPageByTitle(raw.split('|')[0]); return p ? `<a href="#p-${p.id}">${label}</a>` : label;
    });
    h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
    if (CUR.link) h = h.replace(/\[([^\]]+)\]\(([^)\s]+?)(?:\s+&quot;[^)]*&quot;)?\)/g, (m, t, href) => { if (/^https?:/.test(href)) return m; const r = CUR.link(href.replace(/&amp;/g, '&'), t); return r ? `<a href="${r}">${t}</a>` : t; });
    h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<b>$1</b>');
    h = h.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<i>$2</i>').replace(/(^|[^_\w])_([^_\s][^_]*?)_(?!\w)/g, '$1<i>$2</i>');
    h = h.replace(/~~([^~]+)~~/g, '<s>$1</s>').replace(/==([^=]+)==/g, '<mark>$1</mark>');
    h = h.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[+i]}</code>`);
    return Cu.rt.sanitize(h);
  }

  /* ---------- Markdown → bloques (con listas anidadas, tablas, código y fórmulas) ---------- */
  let CUR = {};
  function toBlocks(text, opts = {}) { CUR = opts || {}; try { return toBlocksInner(text); } finally { CUR = {}; } }
  function toBlocksInner(text) {
    const B = S().newBlock;
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const out = []; const stack = []; // [{indent, block}]
    let code = null, math = null, table = null, aside = null;
    const indentOf = (l) => { const m = l.match(/^[ \t]*/)[0]; return m.replace(/\t/g, '    ').length; };
    const place = (b, indent) => {
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      const parent = stack.length ? stack[stack.length - 1].block : null;
      if (parent && S().NESTABLE.has(parent.type)) parent.children.push(b); else { out.push(b); stack.length = 0; }
      if (S().NESTABLE.has(b.type)) stack.push({ indent, block: b });
    };
    const flushTable = () => {
      if (!table) return;
      const rows = table.rows.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c.trim())));
      if (rows.length) { const cols = Math.max(...rows.map((r) => r.length)); place(B('table', { props: { header: true, rows: rows.map((r) => Array.from({ length: cols }, (_, i) => inline((r[i] || '').trim()))) } }), table.indent); }
      table = null;
    };
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');
      // bloques de código
      const fence = line.trim().match(/^```\s*([\w+#-]*)/);
      if (code) { if (fence && line.trim() === '```') { place(B('code', { props: { lang: normLang(code.lang), code: code.lines.join('\n') } }), code.indent); code = null; } else code.lines.push(raw.slice(Math.min(code.indent, indentOf(raw)))); continue; }
      if (fence) { flushTable(); code = { lang: fence[1], lines: [], indent: indentOf(line) }; continue; }
      // fórmulas en varias líneas
      if (math) { if (line.trim() === '$$' || line.trim().endsWith('$$')) { const last = line.trim().replace(/\$\$$/, ''); if (last) math.lines.push(last); place(B('math', { props: { latex: math.lines.join('\n').trim() } }), math.indent); math = null; } else math.lines.push(line.trim()); continue; }
      const t = line.trim();
      if (t === '$$' || (t.startsWith('$$') && !t.endsWith('$$')) || (t.startsWith('\\[') && !t.endsWith('\\]'))) { flushTable(); math = { lines: t.length > 2 && t !== '\\[' ? [t.replace(/^(\$\$|\\\[)/, '')] : [], indent: indentOf(line) }; continue; }
      // tablas
      if (/^\|.*\|$/.test(t)) { const cells = t.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|')); if (!table) table = { rows: [], indent: indentOf(line) }; table.rows.push(cells); continue; }
      flushTable();
      // avisos exportados por Notion: <aside> … </aside>
      if (aside) { if (/^<\/aside>$/i.test(t)) { const tx = aside.lines.join('\n').trim(); const cm = tx.match(/^(\p{Extended_Pictographic}️?)\s*([\s\S]*)$/u); place(B('callout', { text: aside.lines.length ? inline(cm ? cm[2] : tx).replace(/\n/g, '<br>') : '', props: { icon: cm ? cm[1] : '💡', color: 'gray' } }), aside.indent); aside = null; } else if (t) aside.lines.push(t.replace(/<[^>]+>/g, '')); continue; }
      if (/^<aside>$/i.test(t)) { aside = { lines: [], indent: indentOf(line) }; continue; }
      if (!t) continue;
      const ind = indentOf(line); let m;
      if (CUR.image && (m = t.match(/^!\[([^\]]*)\]\((.+?)(?:\s+"[^"]*")?\)$/))) { const b = CUR.image(m[2], m[1]); if (b) { place(b, ind); continue; } }
      if (/^<\/?(p|div|span|br|details|summary)\b[^>]*>$/i.test(t)) continue;
      if (/^(\$\$.+\$\$|\\\[.+\\\])$/.test(t)) { place(B('math', { props: { latex: t.replace(/^(\$\$|\\\[)|(\$\$|\\\])$/g, '').trim() } }), ind); continue; }
      if ((m = t.match(/^(#{1,6})\s+(.*)$/))) { place(B('h' + Math.min(3, m[1].length), { text: inline(m[2].replace(/\s*#+$/, '')) }), ind); stack.length = 0; continue; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { place(B('divider'), ind); continue; }
      if ((m = t.match(/^[-*+•]\s+\[( |x|X)\]\s+(.*)$/))) { place(B('todo', { text: inline(m[2]), props: { checked: m[1].toLowerCase() === 'x' } }), ind); continue; }
      if ((m = t.match(/^[-*+•]\s+▸\s+(.*)$/))) { place(B('toggle', { text: inline(m[1]), props: { open: true } }), ind); continue; }
      if ((m = t.match(/^[-*+•]\s+(.*)$/))) { place(B('ul', { text: inline(m[1]) }), ind); continue; }
      if ((m = t.match(/^\d+[.)]\s+(.*)$/))) { place(B('ol', { text: inline(m[1]) }), ind); continue; }
      if ((m = t.match(/^>\s?(.*)$/))) {
        const prev = out[out.length - 1];
        const cm = m[1].match(/^(\p{Extended_Pictographic}️?)\s+(.*)$/u);
        if (cm) { place(B('callout', { text: inline(cm[2]), props: { icon: cm[1], color: 'blue' } }), ind); continue; }
        if (prev && prev.type === 'quote' && !stack.length && ind === 0) { prev.text += '<br>' + inline(m[1]); continue; }
        place(B('quote', { text: inline(m[1]) }), ind); continue;
      }
      place(B('p', { text: inline(t) }), ind);
    }
    if (code) place(B('code', { props: { lang: normLang(code.lang), code: code.lines.join('\n') } }), code.indent);
    if (math) place(B('math', { props: { latex: math.lines.join('\n').trim() } }), math.indent);
    flushTable();
    return out;
  }
  const LANG_ALIAS = { py: 'python', js: 'javascript', sh: 'bash', shell: 'bash', html: 'xml', tex: 'latex', '': 'plaintext', text: 'plaintext', txt: 'plaintext' };
  function normLang(l) { l = (l || '').toLowerCase(); l = LANG_ALIAS[l] ?? l; return Cu.blocks.LANGS.some(([v]) => v === l) ? l : 'plaintext'; }

  Cu.md = { fromBlocks, toBlocks, inline, inlineToMd };
})();
