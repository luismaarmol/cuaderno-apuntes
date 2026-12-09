/* Utilidades compartidas: DOM, eventos, fechas, texto, almacenamiento local de preferencias. */
(function () {
  const Cu = (window.Cu = window.Cu || {});

  const ID_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';
  function uid(n = 10) {
    const a = new Uint8Array(n); crypto.getRandomValues(a);
    let s = ''; for (let i = 0; i < n; i++) s += ID_CHARS[a[i] % ID_CHARS.length];
    return s;
  }

  /** Crea un elemento. attrs: class, text, html (solo texto fijo de la app), on*, data-*, aria-*, style… */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') { for (const s in v) { if (s.startsWith('--')) el.style.setProperty(s, v[s]); else el.style[s] = v[s]; } }
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function debounce(fn, ms) { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.cancel = () => clearTimeout(t); d.flush = (...a) => { clearTimeout(t); fn(...a); }; return d; }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

  /* Bus de eventos sencillo */
  const handlers = {};
  const bus = {
    on(ev, fn) { (handlers[ev] = handlers[ev] || new Set()).add(fn); return () => handlers[ev].delete(fn); },
    emit(ev, data) { (handlers[ev] || []).forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } }); },
  };

  /* Texto: normalizar para buscar sin tildes ni mayúsculas */
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  /* Fechas en español */
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
  function fmtRel(ts) {
    if (!ts) return '';
    const d = Date.now() - ts, m = 60e3, hr = 60 * m, day = 24 * hr;
    if (d < m) return 'ahora mismo';
    if (d < hr) return `hace ${Math.floor(d / m)} min`;
    if (d < day && new Date(ts).getDate() === new Date().getDate()) return `hoy, ${fmtTime(ts)}`;
    if (d < 2 * day) return `ayer, ${fmtTime(ts)}`;
    return fmtDate(ts);
  }
  function fmtDate(ts) { const x = new Date(ts); const y = x.getFullYear() !== new Date().getFullYear() ? ` ${x.getFullYear()}` : ''; return `${x.getDate()} ${MESES[x.getMonth()]}${y}`; }
  function fmtTime(ts) { const x = new Date(ts); return `${x.getHours()}:${String(x.getMinutes()).padStart(2, '0')}`; }
  function fmtFull(ts) { return ts ? `${fmtDate(ts)} · ${fmtTime(ts)}` : '—'; }
  function fmtBytes(b) { if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(0) + ' KB'; if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB'; return (b / 1073741824).toFixed(2) + ' GB'; }

  /* Dispositivo y tipo de entrada */
  const mq = (q) => window.matchMedia(q).matches;
  const isTouch = () => mq('(pointer: coarse)');
  const layout = () => (mq('(min-width: 900px)') ? 'desktop' : mq('(min-width: 640px)') ? 'tablet' : 'phone');
  const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
  const mod = (e) => (isMac ? e.metaKey : e.ctrlKey);
  const modName = isMac ? '⌘' : 'Ctrl';

  /* Preferencias de este dispositivo (solo comodidad: ancho de la barra, etc.). Nunca datos. */
  const ls = {
    get(k, d) { try { const v = localStorage.getItem('cg.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('cg.' + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem('cg.' + k); } catch (e) {} },
  };

  /* Carga perezosa de librerías (KaTeX, highlight.js) */
  const loaded = {};
  function loadScript(src) {
    if (!loaded[src]) loaded[src] = new Promise((res, rej) => { const s = h('script', { src }); s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('No se pudo cargar ' + src)); }; document.head.append(s); });
    return loaded[src];
  }
  function loadCss(href) {
    if (!loaded[href]) loaded[href] = new Promise((res) => { const l = h('link', { rel: 'stylesheet', href }); l.onload = res; l.onerror = res; document.head.append(l); });
    return loaded[href];
  }

  /* Pulsación larga (táctil) que no bloquea el scroll si el dedo se mueve */
  function longPress(el, cb, { ms = 420, tol = 8 } = {}) {
    let t = null, sx = 0, sy = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      sx = e.clientX; sy = e.clientY; clearTimeout(t);
      t = setTimeout(() => { t = null; if (navigator.vibrate) navigator.vibrate(8); cb(e); }, ms);
    });
    const cancel = () => { clearTimeout(t); t = null; };
    el.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - sx, e.clientY - sy) > tol) cancel(); });
    el.addEventListener('pointerup', cancel); el.addEventListener('pointercancel', cancel);
    el.addEventListener('contextmenu', (e) => { if (isTouch()) e.preventDefault(); });
  }

  Cu.util = { uid, h, $, $$, esc, debounce, sleep, clamp, clone, bus, norm, fmtRel, fmtDate, fmtTime, fmtFull, fmtBytes, isTouch, layout, isMac, mod, modName, ls, loadScript, loadCss, longPress, mq };
})();
