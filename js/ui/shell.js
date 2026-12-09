/* Armazón adaptativo: barra lateral (fija, plegable, redimensionable o deslizante), panel derecho,
   barra inferior, tema, teclado del móvil (barra de formato encima) y gestos de borde. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { $, ls, isTouch, layout, bus, clamp } = Cu.util;
  let app, view, sidebar, kbbar;

  function init() {
    app = $('#app'); view = $('#view'); sidebar = $('#sidebar'); kbbar = $('#kbbar');
    applyLocalPrefs();
    // Barra lateral
    $('#scrim').addEventListener('click', () => { closeDrawer(); setPanel(false); });
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-shell]'); if (!b) return;
      const a = b.dataset.shell;
      if (a === 'menu') toggleSidebar();
      else if (a === 'collapse') toggleSidebar();
      else if (a === 'panel') togglePanel();
    });
    initResizer(); initEdgeSwipe(); initDrawerSwipe();
    // Sombra de la barra superior al desplazar
    view.addEventListener('scroll', () => $('#topbar').classList.toggle('scrolled', view.scrollTop > 4), { passive: true });
    // Cambios de tamaño / orientación
    let lastLayout = layout();
    window.addEventListener('resize', () => { const l = layout(); if (l !== lastLayout) { lastLayout = l; closeDrawer(); app.classList.toggle('app-phone', l === 'phone'); bus.emit('layout', l); } });
    app.classList.toggle('app-phone', layout() === 'phone');
    initKeyboard();
    Cu.menus.initKbbar(kbbar);
    bus.on('save-status', paintSave);
  }

  /* ---------- Preferencias de este dispositivo ---------- */
  function applyLocalPrefs() {
    const w = ls.get('sbW', null); if (w) document.documentElement.style.setProperty('--sb-w', w + 'px');
    if (ls.get('sbCollapsed', false)) app.classList.add('sb-collapsed');
    const rp = ls.get('rpOpen', null); if (rp === true || (rp === null && innerWidth >= 1440)) app.classList.add('rp-open');
    applySettings(ls.get('settings', {}));
  }
  function applySettings(s = {}) {
    const r = document.documentElement;
    if (s.theme === 'light' || s.theme === 'dark') r.setAttribute('data-cu-theme', s.theme); else r.removeAttribute('data-cu-theme');
    if (s.width === 'wide') r.setAttribute('data-width', 'wide'); else r.removeAttribute('data-width');
    if (s.text === 'large') r.setAttribute('data-text', 'large'); else r.removeAttribute('data-text');
    const dark = s.theme === 'dark' || (s.theme !== 'light' && (r.getAttribute('data-theme') === 'dark' || (!r.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches)));
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = dark ? '#191919' : '#ffffff';
    ls.set('settings', s);
  }

  /* ---------- Barra lateral ---------- */
  const isDrawer = () => layout() !== 'desktop';
  function toggleSidebar() {
    if (isDrawer()) app.classList.contains('sb-open') ? closeDrawer() : openDrawer();
    else { const c = !app.classList.contains('sb-collapsed'); app.classList.toggle('sb-collapsed', c); ls.set('sbCollapsed', c); }
  }
  function openDrawer() { app.classList.add('sb-open'); sidebar.setAttribute('aria-hidden', 'false'); setTimeout(() => { if (!isTouch()) sidebar.querySelector('.srow, .tr')?.focus?.(); }, 50); }
  function closeDrawer() { if (!app.classList.contains('sb-open')) return; app.classList.remove('sb-open'); sidebar.style.transform = ''; }
  function afterNavigate() { if (isDrawer()) closeDrawer(); if (layout() === 'desktop' && innerWidth < 1200) setPanel(false); }

  function initResizer() {
    const rz = $('#sb-resizer'); if (!rz) return;
    rz.addEventListener('pointerdown', (e) => {
      e.preventDefault(); rz.setPointerCapture(e.pointerId); app.classList.add('sb-resizing');
      const mv = (ev) => { const w = clamp(ev.clientX, 200, 440); document.documentElement.style.setProperty('--sb-w', w + 'px'); };
      const up = (ev) => { rz.removeEventListener('pointermove', mv); rz.removeEventListener('pointerup', up); app.classList.remove('sb-resizing'); ls.set('sbW', clamp(ev.clientX, 200, 440)); };
      rz.addEventListener('pointermove', mv); rz.addEventListener('pointerup', up);
    });
    rz.addEventListener('dblclick', () => { document.documentElement.style.removeProperty('--sb-w'); ls.del('sbW'); });
  }
  /* Deslizar desde el borde izquierdo para abrir (táctil) */
  function initEdgeSwipe() {
    const edge = $('#edge-swipe');
    let x0 = null, y0 = 0, w = 0, dx = 0, active = false;
    edge.addEventListener('pointerdown', (e) => { if (!isDrawer() || e.pointerType === 'mouse') return; x0 = e.clientX; y0 = e.clientY; dx = 0; active = false; w = sidebar.offsetWidth; edge.setPointerCapture(e.pointerId); });
    edge.addEventListener('pointermove', (e) => {
      if (x0 == null) return; dx = e.clientX - x0;
      if (!active && Math.abs(e.clientY - y0) > Math.abs(dx)) { x0 = null; return; }
      if (dx > 6) { active = true; app.classList.add('sb-dragging'); sidebar.style.transform = `translateX(${Math.min(0, -w + dx)}px)`; $('#scrim').style.opacity = String(Math.min(1, dx / w)); }
    });
    const end = () => { if (x0 == null) return; x0 = null; app.classList.remove('sb-dragging'); sidebar.style.transform = ''; $('#scrim').style.opacity = ''; if (active && dx > 70) openDrawer(); };
    edge.addEventListener('pointerup', end); edge.addEventListener('pointercancel', end);
  }
  /* Deslizar la barra hacia la izquierda para cerrarla */
  function initDrawerSwipe() {
    let x0 = null, y0 = 0, dx = 0, locked = null;
    sidebar.addEventListener('touchstart', (e) => { if (!isDrawer() || !app.classList.contains('sb-open') || document.body.classList.contains('dragging-tree')) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; locked = null; }, { passive: true });
    sidebar.addEventListener('touchmove', (e) => {
      if (x0 == null) return; if (document.body.classList.contains('dragging-tree')) { x0 = null; app.classList.remove('sb-dragging'); sidebar.style.transform = ''; return; }
      const t = e.touches[0]; dx = Math.min(0, t.clientX - x0);
      if (locked == null) locked = Math.abs(t.clientX - x0) > Math.abs(t.clientY - y0) + 4 ? 'x' : Math.abs(t.clientY - y0) > 6 ? 'y' : null;
      if (locked === 'x') { app.classList.add('sb-dragging'); sidebar.style.transform = `translateX(${dx}px)`; }
    }, { passive: true });
    sidebar.addEventListener('touchend', () => { if (x0 == null) return; x0 = null; app.classList.remove('sb-dragging'); sidebar.style.transform = ''; if (locked === 'x' && dx < -70) closeDrawer(); });
  }

  /* ---------- Panel derecho ---------- */
  function setPanel(open) { app.classList.toggle('rp-open', open); if (layout() === 'desktop' && innerWidth >= 1200) ls.set('rpOpen', open); bus.emit('panel', open); }
  function togglePanel() {
    if (layout() !== 'desktop') { bus.emit('panel-sheet'); return; }
    setPanel(!app.classList.contains('rp-open'));
  }

  /* ---------- Teclado en táctil ---------- */
  function initKeyboard() {
    const vv = window.visualViewport;
    let editing = false, typing = false, baseH = vv ? vv.height : innerHeight, blurT = 0;
    const isField = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && !(el.type === 'checkbox' || el.type === 'file');
    document.addEventListener('focusin', (e) => {
      if (!isTouch()) return;
      clearTimeout(blurT);
      typing = isField(e.target); app.classList.toggle('typing', typing);
      editing = !!e.target.closest('#editor') && isField(e.target) && !e.target.closest('.math-edit');
      app.classList.toggle('kb-open', editing); kbbar.hidden = !editing;
      setTimeout(updateKb, 350);
    });
    document.addEventListener('focusout', () => {
      if (!isTouch()) return;
      blurT = setTimeout(() => { if (isField(document.activeElement)) return; typing = editing = false; app.classList.remove('typing', 'kb-open', 'kb-top'); kbbar.hidden = true; }, 120);
    });
    function updateKb() {
      if (!vv) { kbbar.classList.add('top'); return; }
      const inset = Math.max(0, innerHeight - vv.height - vv.offsetTop);
      if (!editing) return;
      let top = false;
      if (inset > 80) app.style.setProperty('--kb-offset', inset + 'px');
      else if (baseH - vv.height > 80) app.style.setProperty('--kb-offset', '0px');
      else { top = true; app.style.setProperty('--kb-offset', '0px'); } // dentro de un marco donde no se ve el teclado: barra arriba
      kbbar.classList.toggle('top', top); app.classList.toggle('kb-top', top);
      revealCaret();
    }
    if (vv) { vv.addEventListener('resize', updateKb); vv.addEventListener('scroll', updateKb); }
    window.addEventListener('orientationchange', () => { setTimeout(() => { baseH = vv ? vv.height : innerHeight; }, 500); });
    document.addEventListener('selectionchange', () => { if (editing) requestAnimationFrame(revealCaret); });
  }
  /** Mantiene visible el cursor y el bloque que editas (por encima del teclado y la barra) */
  function revealCaret(el) {
    const r0 = Cu.rt.caretRect(); const rect = r0 && r0.height ? r0 : el && el.getBoundingClientRect ? el.getBoundingClientRect() : null; if (!rect) return;
    const vr = view.getBoundingClientRect(); const vv = window.visualViewport;
    const kbOn = app.classList.contains('kb-open'); const kbTop = kbbar.classList.contains('top');
    const top = vr.top + (kbOn && kbTop ? kbbar.offsetHeight : 0) + 12;
    let bottom = Math.min(vr.bottom, vv ? vv.offsetTop + vv.height : innerHeight) - 16;
    if (kbOn && !kbTop) bottom -= kbbar.offsetHeight;
    if (rect.bottom > bottom) view.scrollTop += rect.bottom - bottom + 24;
    else if (rect.top < top) view.scrollTop -= top - rect.top + 24;
  }

  /* ---------- Estado de guardado ---------- */
  function paintSave({ state, error }) {
    const txt = { saving: 'Guardando…', saved: 'Guardado', offline: 'Sin conexión', error: 'No guardado' }[state];
    document.querySelectorAll('.save-state').forEach((el) => {
      el.dataset.s = state; el.title = error ? error.msg : txt;
      el.querySelector('.txt').textContent = txt; el.setAttribute('aria-label', 'Estado: ' + txt);
    });
  }

  Cu.shell = { init, applySettings, toggleSidebar, openDrawer, closeDrawer, afterNavigate, setPanel, togglePanel, revealCaret, isDrawer };
})();
