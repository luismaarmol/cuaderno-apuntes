/* Atajos de teclado globales (los del editor están en editor.js). */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { mod } = Cu.util;
  const editable = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  document.addEventListener('keydown', (e) => {
    if (!Cu.store || !Cu.store.state.ready) return;
    const m = mod(e); const k = e.key; const kl = k.length === 1 ? k.toLowerCase() : k;
    if (m && kl === 'k' && !e.shiftKey && !e.altKey) { e.preventDefault(); Cu.layers.closeAll(); Cu.views.palette(); return; }
    if ((m && kl === 'n' && !e.shiftKey && !e.altKey) || (e.altKey && !m && e.code === 'KeyN')) { e.preventDefault(); Cu.app.newPage({}); return; }
    if (m && (e.code === 'Backslash' || k === '\\' || kl === 'ç')) { e.preventDefault(); e.shiftKey ? Cu.shell.togglePanel() : Cu.shell.toggleSidebar(); return; }
    if (m && e.shiftKey && !e.altKey && e.code === 'KeyG') { e.preventDefault(); Cu.layers.closeAll(); Cu.app.navigate('grafo'); return; }
    if (m && e.shiftKey && !e.altKey && e.code === 'KeyE' && !Cu.store.state.offline) { e.preventDefault(); Cu.layers.closeAll(); Cu.exporter.dialog(); return; }
    if (m && (k === '/' || e.code === 'Slash')) { e.preventDefault(); Cu.views.shortcutsDialog(); return; }
    if (!editable(e.target) && !m && k === '?') { e.preventDefault(); Cu.views.shortcutsDialog(); }
  });
})();
