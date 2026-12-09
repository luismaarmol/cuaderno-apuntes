/* App de Mac (fase 5): capacidad `desktop`.
   - En la app de Claude para Mac, Ajustes ofrece «Instalar en el Mac»: Cuaderno pasa a tener ventana e icono propios.
   - Dentro de esa ventana se pone el icono del Dock y un menú (Archivo, Edición, Ir, Ventana) con atajos.
   No pide ningún permiso especial (ni archivos ni terminal): los datos siguen en tu espacio privado de Claude,
   así que lo que hagas en el Mac aparece también en el iPhone. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  let api = null, tried = null;

  function get() {
    if (!tried) tried = (async () => { try { api = window.claude && window.claude.use ? await window.claude.use('desktop') : null; } catch (e) { api = null; } return api; })();
    return tried;
  }
  const inApp = () => !!(api && api.window && api.app);

  /** Icono: contorno blanco de un cuaderno sobre fondo negro (cuadrícula de iconos de macOS: 824/1024 con margen) */
  function drawIcon(size = 512, { fullBleed = false } = {}) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    const k = size / 1024; g.scale(k, k);
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    if (fullBleed) { g.translate(-100 * 1024 / 824 + 0, 0); g.setTransform(k * 1024 / 824, 0, 0, k * 1024 / 824, -100 * k * 1024 / 824, -100 * k * 1024 / 824); }
    // fondo negro
    const bg = g.createLinearGradient(0, 100, 0, 924); bg.addColorStop(0, '#1c1c1e'); bg.addColorStop(1, '#050505');
    if (fullBleed) { g.fillStyle = bg; g.fillRect(100, 100, 824, 824); }
    else {
      g.save(); g.shadowColor = 'rgba(0,0,0,.30)'; g.shadowBlur = 24; g.shadowOffsetY = 10;
      rr(100, 100, 824, 824, 185); g.fillStyle = bg; g.fill(); g.restore();
      rr(101.5, 101.5, 821, 821, 184); g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 3; g.stroke();
    }
    // cuaderno dibujado solo con su contorno blanco: tapa, lomo y dos renglones
    const X = 352, Y = 262, W = 320, H = 500;
    g.strokeStyle = '#f4f4f2'; g.lineWidth = 22; g.lineJoin = 'round'; g.lineCap = 'round';
    rr(X, Y, W, H, 34); g.stroke();
    g.beginPath(); g.moveTo(X + 74, Y); g.lineTo(X + 74, Y + H); g.stroke();
    g.beginPath(); g.moveTo(X + 136, Y + 150); g.lineTo(X + W - 62, Y + 150); g.stroke();
    g.beginPath(); g.moveTo(X + 136, Y + 220); g.lineTo(X + W - 110, Y + 220); g.stroke();
    return c;
  }
  const icon = () => drawIcon(512).toDataURL('image/png');

  async function init() {
    await get();
    if (!inApp()) return;
    document.documentElement.classList.add('is-desktop-app');
    api.app.dock.setIcon(icon()).catch(() => {});
    const nav = (h) => () => { api.window.show().catch(() => {}); Cu.layers.closeAll(); Cu.app.navigate(h); };
    const ro = () => Cu.store.state.readOnly;
    api.Menu.setApplicationMenu([
      { label: 'Archivo', submenu: [
        { label: 'Nueva página', accelerator: 'CmdOrCtrl+N', click: () => { if (!ro()) Cu.app.newPage({}); } },
        { type: 'separator' },
        { label: 'Exportar…', accelerator: 'CmdOrCtrl+Shift+E', click: () => Cu.exporter.dialog() },
        { label: 'Descargar copia completa', click: () => Cu.exporter.backup() },
        { label: 'Importar…', click: () => Cu.importer.pick() },
      ] },
      { role: 'editMenu' },
      { label: 'Ir', submenu: [
        { label: 'Buscar o ir a una página…', accelerator: 'CmdOrCtrl+K', click: () => { Cu.layers.closeAll(); Cu.views.palette(); } },
        { label: 'Inicio', click: nav('inicio') },
        { label: 'Chat con tus apuntes', click: nav('ia') },
        { label: 'Estudiar', click: nav('estudiar') },
        { label: 'Grafo', accelerator: 'CmdOrCtrl+Shift+G', click: nav('grafo') },
        { type: 'separator' },
        { label: 'Papelera', click: nav('papelera') },
        { label: 'Ajustes de Cuaderno', click: nav('ajustes') },
      ] },
      { role: 'windowMenu' },
    ]).catch(() => {});
  }

  /** 'in-app' | 'available' | 'installed' | 'unavailable' */
  async function state() {
    await get();
    if (inApp()) return 'in-app';
    try { return api && api.install ? await api.install.state() : 'unavailable'; } catch (e) { return 'unavailable'; }
  }
  async function install() {
    await get();
    try { return api && api.install ? await api.install.request() : 'unavailable'; } catch (e) { return 'failed'; }
  }

  Cu.desktopApp = { init, state, install, inApp, drawIcon };
})();
