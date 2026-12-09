/* Plantillas de página. Cada una devuelve bloques nuevos (ids frescos) al aplicarse. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const B = (type, text, props, children) => { const b = Cu.schema.newBlock(type); if (text != null) b.text = text; if (props) b.props = { ...b.props, ...props }; if (children) b.children = children; return b; };
  const today = () => new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const LIST = [
    { id: 'clase', name: 'Apuntes de clase', icon: '🗒️', desc: 'Fecha, ideas clave, desarrollo y dudas', blocks: () => [
      B('callout', `<b>Clase del ${Cu.util.esc(today())}</b><br>Profesor/a: <br>Tema: `, { icon: '📅', color: 'gray' }),
      B('h2', 'Ideas clave'), B('ul', ''),
      B('h2', 'Desarrollo'), B('p', ''),
      B('h2', 'Dudas para preguntar'), B('todo', ''),
      B('h2', 'Resumen en tres líneas'), B('p', ''),
    ] },
    { id: 'examen', name: 'Tema de examen', icon: '🎯', desc: 'Qué entra, conceptos, fórmulas y preguntas típicas', blocks: () => [
      B('callout', '<b>Examen:</b> fecha · peso en la nota · tipo (test / desarrollo / práctico)', { icon: '🎯', color: 'blue' }),
      B('h2', 'Qué entra'), B('todo', ''), B('todo', ''),
      B('h2', 'Conceptos y definiciones'), B('toggle', 'Concepto', { open: true }, [B('p', '')]),
      B('h2', 'Fórmulas'), B('math', null, { latex: '' }),
      B('h2', 'Preguntas típicas'), B('toggle', 'Pregunta', { open: false }, [B('p', 'Respuesta…')]),
      B('h2', 'Errores que no debo cometer'), B('callout', '', { icon: '⚠️', color: 'red' }),
    ] },
    { id: 'lectura', name: 'Resumen de lectura', icon: '📖', desc: 'Ficha, idea principal, argumentos y citas', blocks: () => [
      B('callout', '<b>Autor:</b> <br><b>Título:</b> <br><b>Año · capítulos:</b> ', { icon: '📚', color: 'purple' }),
      B('h2', 'Idea principal'), B('quote', ''),
      B('h2', 'Argumentos'), B('ol', ''), B('ol', ''),
      B('h2', 'Citas importantes'), B('quote', ''),
      B('h2', 'Mi opinión y conexiones'), B('p', 'Relacionado con: escribe [[ para enlazar otra página'),
    ] },
    { id: 'ejercicio', name: 'Ejercicio resuelto', icon: '✍️', desc: 'Enunciado, datos, planteamiento y resolución', blocks: () => [
      B('h2', 'Enunciado'), B('p', ''),
      B('h2', 'Datos'), B('table', null, { header: true, rows: [['Dato', 'Valor'], ['', ''], ['', '']] }),
      B('h2', 'Planteamiento'), B('p', ''),
      B('h2', 'Resolución paso a paso'), B('ol', ''), B('ol', ''), B('math', null, { latex: '' }),
      B('h2', 'Resultado'), B('callout', '<b>Resultado final:</b> ', { icon: '✅', color: 'green' }),
      B('h2', 'Errores comunes'), B('ul', ''),
    ] },
  ];
  const get = (id) => LIST.find((t) => t.id === id);
  Cu.templates = { list: LIST, get };
})();
