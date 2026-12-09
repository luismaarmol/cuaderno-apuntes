/* Selector de icono (emoji) para páginas y proyectos, con búsqueda en español. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const { h, norm } = Cu.util;
  const E = [
    ['📘', 'libro azul asignatura proyecto'], ['📗', 'libro verde'], ['📙', 'libro naranja'], ['📕', 'libro rojo'], ['📓', 'cuaderno libreta'], ['📔', 'cuaderno'], ['📒', 'libreta'], ['📚', 'libros biblioteca estudio'],
    ['📝', 'apuntes nota escribir ejercicio'], ['✏️', 'lapiz escribir'], ['🖊️', 'boligrafo'], ['📄', 'pagina documento'], ['📑', 'pestañas documento'], ['🗂️', 'carpetas archivo'], ['📁', 'carpeta'], ['📂', 'carpeta abierta'],
    ['🎓', 'graduacion universidad grado'], ['🏫', 'universidad escuela clase'], ['🧠', 'cerebro pensar memoria'], ['💡', 'idea bombilla'], ['🎯', 'objetivo examen diana'], ['📌', 'chincheta importante'], ['📍', 'ubicacion'], ['🔖', 'marcador'],
    ['⭐', 'estrella favorito'], ['🔥', 'fuego importante'], ['✅', 'hecho check'], ['❗', 'importante exclamacion'], ['❓', 'pregunta duda'], ['⚠️', 'aviso cuidado'], ['🔑', 'clave llave'], ['🧩', 'puzzle pieza'],
    ['📊', 'grafico barras estadistica datos'], ['📈', 'grafico subida finanzas inversion'], ['📉', 'grafico bajada'], ['🧮', 'abaco calculo matematicas'], ['➗', 'division matematicas'], ['∑', 'suma sigma'], ['🔢', 'numeros'], ['🎲', 'dado probabilidad juego'],
    ['💶', 'euro dinero economia'], ['💰', 'dinero bolsa'], ['💳', 'tarjeta pago'], ['🏦', 'banco banca'], ['🧾', 'factura recibo contabilidad'], ['💼', 'maletin empresa negocio'], ['🏢', 'empresa oficina'], ['🏭', 'fabrica produccion costes'],
    ['📦', 'paquete logistica'], ['🛒', 'carrito compra marketing'], ['📣', 'megafono marketing'], ['🤝', 'acuerdo negociacion'], ['👥', 'personas equipo rrhh'], ['🧑‍💼', 'directivo'], ['📋', 'portapapeles lista'], ['🗓️', 'calendario fecha'],
    ['⚖️', 'balanza derecho justicia ley'], ['🏛️', 'edificio institucion derecho'], ['📜', 'pergamino ley historia'], ['🔏', 'candado contrato'], ['🛡️', 'escudo seguridad'], ['🧭', 'brujula etica'], ['🌍', 'mundo internacional'], ['🗳️', 'votar politica'],
    ['💻', 'ordenador programacion codigo'], ['⌨️', 'teclado'], ['🖥️', 'pantalla'], ['🐍', 'python serpiente'], ['🐼', 'pandas'], ['🗄️', 'base datos archivo sql'], ['🤖', 'robot ia inteligencia artificial'], ['⚙️', 'engranaje ajustes'],
    ['🔬', 'microscopio ciencia'], ['🧪', 'experimento laboratorio'], ['🔍', 'buscar lupa'], ['🧬', 'adn'], ['📐', 'escuadra geometria'], ['📏', 'regla'], ['🌐', 'web internet'], ['📡', 'antena'],
    ['🗣️', 'hablar idioma'], ['✍️', 'escribir redaccion'], ['🎤', 'presentacion oral'], ['🖼️', 'imagen cuadro'], ['🎨', 'arte diseño'], ['🎵', 'musica'], ['⚽', 'futbol deporte'], ['🏃', 'correr'],
    ['☕', 'cafe'], ['🌱', 'planta crecer'], ['🚀', 'cohete proyecto'], ['🏆', 'trofeo'], ['🧘', 'calma'], ['⏰', 'reloj alarma tiempo'], ['📅', 'calendario'], ['📆', 'calendario'],
  ];
  function pick(anchor, { current, onPick, title = 'Icono' }) {
    const input = h('input', { class: 'input', type: 'search', placeholder: 'Buscar icono…', 'aria-label': 'Buscar icono', autocomplete: 'off' });
    const grid = h('div', { class: 'emoji-grid', role: 'listbox', 'aria-label': 'Iconos' });
    let api;
    const draw = () => {
      const q = norm(input.value).trim();
      const list = q ? E.filter(([e, k]) => norm(k).includes(q) || e === q) : E;
      grid.replaceChildren(...list.map(([e, k]) => { const b = h('button', { type: 'button', text: e, 'aria-label': k.split(' ')[0], role: 'option', 'aria-selected': String(e === current) }); b.addEventListener('click', () => { api.close(); onPick(e); }); return b; }));
      if (!list.length) grid.append(h('div', { class: 'muted', style: { gridColumn: '1/-1', padding: '8px', fontSize: '14px' }, text: 'Sin resultados. Puedes escribir o pegar cualquier emoji:' }), useTyped());
    };
    const useTyped = () => { const b = h('button', { type: 'button', class: 'btn btn-outline', style: { gridColumn: '1/-1' }, text: 'Usar «' + input.value.trim().slice(0, 4) + '»' }); b.addEventListener('click', () => { api.close(); onPick(input.value.trim().slice(0, 4)); }); return b; };
    input.addEventListener('input', draw);
    const rm = h('button', { type: 'button', class: 'btn btn-danger', text: 'Quitar icono' });
    rm.addEventListener('click', () => { api.close(); onPick(''); });
    const body = h('div', { class: 'emoji-pick' }, h('div', { class: 'row' }, input, current ? rm : null), grid);
    draw();
    api = Cu.layers.panel({ title, body, anchor, cls: 'emoji-menu', tall: true });
    if (!Cu.util.isTouch()) setTimeout(() => input.focus(), 30);
    return api;
  }
  Cu.emoji = { pick, list: E };
})();
