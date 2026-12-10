/* Imágenes: compresión automática (manteniendo legible el texto de pizarras y diapositivas)
   y subida al almacenamiento de archivos del artefacto. En la base de datos solo se guarda el id. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const MAX_SIDE = 2000;       // px del lado mayor: suficiente para leer apuntes fotografiados
  const MAX_INPUT = 40 * 1048576;
  const MAX_OUTPUT = 19 * 1048576;

  const LOCAL = !!(Cu.env && Cu.env.local);
  // En modo local la imagen está en IndexedDB (localdb.js); si no existe, una URL blob: que falla al cargarla
  const url = (assetId) => (window.__mockBlobs && window.__mockBlobs[assetId]) ||
    (LOCAL ? (Cu.localCaps && Cu.localCaps.assets.urlOf(assetId)) || 'blob:' + location.origin + '/sin-imagen-' + assetId : '/_blob/' + assetId);

  async function decode(file) {
    if ('createImageBitmap' in window) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* sigue con <img> */ }
    }
    return new Promise((res, rej) => {
      const i = new Image(); const u = URL.createObjectURL(file);
      i.onload = () => { res(i); setTimeout(() => URL.revokeObjectURL(u), 1000); };
      i.onerror = () => { URL.revokeObjectURL(u); rej({ code: 'decode' }); };
      i.src = u;
    });
  }
  const toBlob = (canvas, type, q) => new Promise((r) => canvas.toBlob(r, type, q));

  /** Devuelve { blob, w, h } listo para subir */
  async function compress(file) {
    if (!file || !/^image\//.test(file.type || 'image/')) throw { code: 'type', msg: 'Ese archivo no es una imagen.' };
    if (file.size > MAX_INPUT) throw { code: 'too_large', msg: 'La imagen es demasiado grande (máx. 40 MB). Prueba con una captura o una foto más pequeña.' };
    if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
      if (file.size > (file.type === 'image/svg+xml' ? 2 : 15) * 1048576) throw { code: 'too_large', msg: 'Esa imagen es demasiado grande para guardarla.' };
      const img = await decode(file).catch(() => null);
      return { blob: file, w: img ? img.width : 0, h: img ? img.height : 0 };
    }
    let img;
    try { img = await decode(file); } catch (e) { throw { code: 'decode', msg: 'No se ha podido leer la imagen. Si es HEIC, haz una captura o compártela como JPEG.' }; }
    const w0 = img.width, h0 = img.height;
    const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    const w = Math.round(w0 * scale), h = Math.round(h0 * scale);
    // PNG pequeños (capturas con texto) se quedan tal cual: ya son nítidos y ligeros
    if (file.type === 'image/png' && scale === 1 && file.size < 600 * 1024) return { blob: file, w, h };
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
    if (file.type !== 'image/png') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(img, 0, 0, w, h);
    if (img.close) img.close();
    let out = await toBlob(c, 'image/webp', 0.84);
    if (!out || out.type !== 'image/webp') out = await toBlob(c, 'image/jpeg', 0.86);
    if (!out) throw { code: 'encode', msg: 'No se ha podido comprimir la imagen.' };
    if (out.size > file.size && file.type !== 'image/heic') out = file; // nunca empeorar
    if (out.size > MAX_OUTPUT) throw { code: 'too_large', msg: 'La imagen sigue siendo demasiado grande tras comprimirla.' };
    return { blob: out, w, h };
  }

  function uploadErr(e) {
    const c = e && e.code;
    if (c === 'too_large') return 'La imagen es demasiado grande para guardarla.';
    if (c === 'quota_or_state') return 'No queda espacio para más imágenes. Borra algunas que no uses.';
    if (c === 'rate_limited') return 'Demasiadas subidas seguidas. Espera unos segundos y reintenta.';
    if (c === 'unsupported_type') return 'Ese formato de imagen no se admite. Usa JPG, PNG o WebP.';
    if (!LOCAL && !navigator.onLine) return 'Sin conexión: la imagen se subirá cuando reintentes con internet.';
    return 'No se ha podido subir la imagen. Reintenta.' + (c ? ' (' + c + ')' : '');
  }

  async function upload(blob) {
    const a = Cu.db.assets;
    if (!a) throw { msg: 'No tienes permiso para subir imágenes en esta app.' };
    let lastErr;
    for (let i = 0; i < 2; i++) {
      try { const r = await a.upload(blob, blob.type && /^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(blob.type) ? {} : { type: 'image/jpeg' }); return r; }
      catch (e) { lastErr = e; if (e && e.code !== 'store_unavailable') break; await Cu.util.sleep(1200); }
    }
    throw { code: lastErr && lastErr.code, msg: uploadErr(lastErr) };
  }

  async function usage() { try { const r = await Cu.db.assets.list(); return r.usage; } catch (e) { return null; } }

  Cu.images = { url, compress, upload, usage };
})();
