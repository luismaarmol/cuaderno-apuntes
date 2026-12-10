/* Cliente de IA: llama a Claude con la capacidad «preguntar a Claude» del artefacto (incluida en tu plan),
   valida las respuestas antes de usarlas y traduce cada error a un mensaje claro.
   Si la IA falla, el resto de la app sigue funcionando. También gestiona el dictado. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  let samplePromise = null, dictPromise = null, dlPromise = null;
  const use = (n) => (window.claude && window.claude.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
  const getSample = () => (samplePromise = samplePromise || use('sample'));
  const getDictation = () => (dictPromise = dictPromise || use('dictation'));
  const getDownloads = () => (dlPromise = dlPromise || use('downloads'));
  let disabled = null; // motivo si la IA queda desactivada en esta vista

  async function limits() { const s = await getSample(); if (!s) return null; try { return await s.limits(); } catch (e) { return null; } }

  const MSG = {
    not_granted: 'No has dado permiso a Cuaderno para usar Claude. Puedes activarlo en los permisos del artefacto.',
    sampling_disabled: 'La IA de Claude no está disponible para tu cuenta.',
    not_declared: 'Esta versión de la app no tiene la IA activada.',
    capability_disabled: 'La IA no está disponible en esta vista.',
    capability_removed: 'Actualiza la app de Claude para usar la IA aquí.',
    session_expired: 'Tu sesión de Claude ha caducado. Vuelve a iniciar sesión y reintenta.',
    prompt_too_large: 'Hay demasiado texto para una sola petición. Prueba con una sección o un bloque.',
    refused: 'Claude no ha podido responder a esta petición. Prueba con otro texto.',
    empty_completion: 'La IA no ha devuelto nada. Reintenta con menos texto.',
    invalid_json: 'La respuesta de la IA no tenía el formato esperado. Pulsa «Reintentar».',
    invalid_ai: 'La respuesta de la IA no era válida. Pulsa «Reintentar».',
    image_rejected: 'Esa imagen no se puede enviar. Prueba con otra foto (JPG o PNG, menos de 20 MB).',
    images_unavailable: 'Desde aquí no se pueden enviar imágenes a Claude.',
    upstream_error: 'No se ha podido conectar con Claude. Comprueba tu conexión y reintenta.',
    no_sample: 'La IA solo funciona con la app abierta dentro de Claude y con tu sesión iniciada.',
  };
  function explain(e) {
    const code = (e && e.code) || 'upstream_error';
    if (code === 'rate_limited') return e.reason === 'usage_limit' ? 'Has llegado al límite de uso de tu plan de Claude. Vuelve a intentarlo más tarde.' : 'Demasiadas peticiones seguidas. Espera unos segundos y reintenta.';
    if (!navigator.onLine) return 'Sin conexión: la IA necesita internet.';
    return MSG[code] || MSG.upstream_error;
  }
  const PERMANENT = new Set(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed']);

  /**
   * Ejecuta una petición preparada por Cu.prompts.
   * opts: { onText(text), signal, images, fresh } → texto (o JSON validado si p.json y opts.validate)
   */
  async function run(p, { onText, signal, images, fresh = false, validate } = {}) {
    const sample = await getSample();
    if (!sample) throw { code: 'no_sample', msg: MSG.no_sample };
    if (disabled) throw { code: disabled, msg: MSG[disabled] };
    const options = { modelTier: p.tier || 'default' };
    if (signal) options.signal = signal;
    if (images) options.images = images;
    if (fresh) options.cache = false;
    if (onText) options.onText = ({ text }) => onText(text);
    try {
      if (p.json) {
        const v = await sample.json(p.input, options);
        if (validate) { const ok = validate(v); if (!ok) throw { code: 'invalid_ai' }; return ok; }
        return v;
      }
      const r = await sample(p.input, options);
      return { text: r.text, truncated: r.truncated };
    } catch (e) {
      if (e && e.code === 'cancelled') throw { code: 'cancelled', partial: e.text };
      if (e && PERMANENT.has(e.code) && e.code !== 'not_granted') disabled = e.code;
      throw { code: (e && e.code) || 'upstream_error', msg: explain(e), partial: e && e.text };
    }
  }

  /** Convierte Markdown de la IA en bloques; error si no hay nada útil */
  function blocksFrom(md) {
    const blocks = Cu.md.toBlocks(String(md || '').replace(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/, '$1'));
    if (!blocks.length) throw { code: 'invalid_ai', msg: MSG.invalid_ai };
    return blocks;
  }

  /** Valida y limpia un esquema devuelto por la IA. Devuelve null si no sirve. */
  function validDiagram(v, kind) {
    if (!v || typeof v !== 'object' || !Array.isArray(v.nodes)) return null;
    const ids = new Set(); const nodes = [];
    for (const n of v.nodes.slice(0, 40)) {
      if (!n || typeof n !== 'object') continue;
      const id = String(n.id ?? '').trim().slice(0, 40); const text = String(n.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!id || !text || ids.has(id)) continue;
      ids.add(id); nodes.push({ id, text, shape: ['rect', 'pill', 'diamond'].includes(n.shape) ? n.shape : 'rect' });
    }
    if (nodes.length < 2) return null;
    const seen = new Set(); const edges = [];
    for (const e of Array.isArray(v.edges) ? v.edges.slice(0, 80) : []) {
      if (!e || typeof e !== 'object') continue;
      const from = String(e.from ?? ''), to = String(e.to ?? '');
      if (!ids.has(from) || !ids.has(to) || from === to || seen.has(from + '>' + to)) continue;
      seen.add(from + '>' + to);
      const label = kind === 'mind' ? '' : String(e.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      edges.push({ id: 'e' + edges.length, from, to, label });
    }
    return { title: String(v.title ?? '').trim().slice(0, 80), nodes, edges };
  }

  /* ---------- Dictado (solo donde la plataforma lo ofrece: Chrome y app de escritorio) ---------- */
  const dict = { cap: null, field: null, live: null, partialEl: null };
  async function dictationAvailable() { dict.cap = await getDictation(); Cu.ai.dictOK = !!dict.cap; return !!dict.cap; }
  function toggleDictation(field) {
    const d = dict.cap;
    if (!d) { Cu.layers.toast('El dictado no está disponible aquí. En el iPhone usa el micrófono del teclado.', { ms: 4500 }); return; }
    if (d.active()) { d.stop(); return; }
    dict.field = field;
    if (!dict.bound) {
      dict.bound = true;
      d.onFinal(({ text }) => {
        const f = dict.field; if (!f || !f.isConnected) return;
        if (document.activeElement !== f) { f.focus(); Cu.rt.setCaret(f, Infinity); }
        document.execCommand('insertText', false, Cu.rt.isEmpty(f) ? text.replace(/^\s+/, '') : text);
      });
      d.onPartial(({ text }) => { if (dict.partialEl) dict.partialEl.textContent = text ? '«' + text + '»' : 'Escuchando…'; });
      d.onState(({ state, reason }) => {
        document.querySelectorAll('[data-dictate]').forEach((b) => b.setAttribute('aria-pressed', String(state !== 'idle')));
        if (state === 'listening' && !dict.partialEl) { dict.partialEl = Cu.layers.toast('Escuchando…', { ms: 600000 }).querySelector('.msg'); }
        if (state === 'idle') {
          if (dict.partialEl) { dict.partialEl.closest('.toast')?.remove(); dict.partialEl = null; }
          const why = { not_granted: 'No has permitido el dictado.', unavailable: 'El dictado no está disponible para tu cuenta o idioma.', rate_limited: 'El micrófono está ocupado; prueba en un momento.', upstream_error: 'Ha fallado el dictado. Reintenta.' }[reason];
          if (why) Cu.layers.toast(why, { err: true });
        }
      });
    }
    d.start({ language: 'es' }).catch((e) => { if (e && e.code === 'unavailable') d.start().catch(() => {}); else if (e && e.code !== 'dismissed' && e.code !== 'stopped') Cu.layers.toast(e.code === 'not_granted' ? 'No has permitido el dictado.' : 'No se ha podido empezar a dictar.', { err: true }); });
  }

  /* ---------- Descargas (PNG de esquemas) ---------- */
  async function download(filename, data) {
    if (Cu.env && Cu.env.local) { // navegador normal: descarga clásica con <a download>
      try {
        const blob = data instanceof Blob ? data : new Blob([data], { type: /\.md$/i.test(filename) ? 'text/markdown;charset=utf-8' : 'application/octet-stream' });
        const u = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement('a'), { href: u, download: filename, rel: 'noopener' });
        a.style.display = 'none'; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 60000);
        return true;
      } catch (e) { Cu.layers.toast('No se ha podido guardar el archivo.', { err: true }); return false; }
    }
    const dl = await getDownloads();
    if (!dl) { Cu.layers.toast('Las descargas no están disponibles en esta vista.', { err: true }); return false; }
    try { await dl.save({ filename, data }); return true; }
    catch (e) { if (e && e.code !== 'declined') Cu.layers.toast('No se ha podido guardar el archivo.', { err: true }); return false; }
  }

  Cu.ai = { run, explain, blocksFrom, validDiagram, limits, available: async () => !!(await getSample()), dictationAvailable, toggleDictation, download };
})();
