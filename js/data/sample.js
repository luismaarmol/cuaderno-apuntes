/* Datos de ejemplo (para probar la app). Todo es INVENTADO: un estudiante ficticio con tres cursos de apuntes.
   Se crean solo si los pides en Ajustes o en el inicio, llevan la etiqueta "ejemplo" y se pueden borrar
   como cualquier página. Cu.sample.wipe() borra TODOS los datos de la app (con confirmación previa en la interfaz). */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const B = (type, text, props, children) => { const b = Cu.schema.newBlock(type); if (text != null) b.text = text; if (props) b.props = { ...b.props, ...props }; if (children) b.children = children; return b; };
  const DAY = 864e5;

  /* Generador pseudoaleatorio con semilla: los datos de ejemplo salen siempre iguales */
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ---------- Contenido inventado: 3 cursos, 9 proyectos ----------
     Cada tema: [título, icono, introducción, [ideas clave], extra opcional, etiquetas extra] */
  const YEARS = [
    { subjects: [
      { name: 'Microeconomía', topics: [
        ['Oferta y demanda', '⚖️', 'El precio de equilibrio es aquel en el que la cantidad ofrecida coincide con la demandada.', ['Un aumento de la renta desplaza la demanda de bienes normales a la derecha.', 'Los impuestos crean una cuña entre el precio que paga el comprador y el que recibe el vendedor.', 'Los precios máximos por debajo del equilibrio generan escasez.'], { math: 'Q_d(p^*) = Q_s(p^*)' }, ['examen']],
        ['Elasticidad', '📐', 'Mide cuánto responde la cantidad demandada a un cambio en el precio.', ['Elástica si |E| > 1; inelástica si |E| < 1.', 'Los bienes con muchos sustitutos suelen ser más elásticos.', 'Con demanda inelástica, subir el precio aumenta el ingreso total.'], { math: 'E_p = \\dfrac{\\Delta Q / Q}{\\Delta P / P}' }],
        ['Teoría del consumidor', '🛒', 'El consumidor elige la cesta que maximiza su utilidad dada su restricción presupuestaria.', ['La relación marginal de sustitución es la pendiente de la curva de indiferencia.', 'En el óptimo, RMS = cociente de precios.', 'Efecto sustitución y efecto renta explican la respuesta a un cambio de precio.'], { math: 'RMS = \\dfrac{UMg_x}{UMg_y} = \\dfrac{p_x}{p_y}' }],
        ['Costes de producción', '🏭', 'A corto plazo hay costes fijos; a largo plazo todos son variables.', ['Coste marginal: lo que cuesta producir una unidad más.', 'El coste medio mínimo coincide con el corte del coste marginal.', 'Economías de escala: el coste medio baja al crecer la producción.'], { table: [['Q', 'CT', 'CMg'], ['10', '500 €', '—'], ['11', '540 €', '40 €'], ['12', '590 €', '50 €']] }, ['examen']],
        ['Competencia perfecta y monopolio', '🏛️', 'Comparación de las dos estructuras de mercado extremas.', ['En competencia perfecta P = CMg.', 'El monopolista produce donde IMg = CMg y fija un precio mayor.', 'El monopolio genera una pérdida de eficiencia (triángulo de Harberger).'], null, ['examen']],
      ] },
      { name: 'Matemáticas I', topics: [
        ['Límites y continuidad', '♾️', 'Una función es continua en un punto si existe el límite y coincide con el valor de la función.', ['Indeterminaciones típicas: 0/0, ∞/∞, ∞ − ∞.', 'La regla de L\'Hôpital resuelve 0/0 e ∞/∞.', 'Teorema de Bolzano: cambio de signo ⇒ existe una raíz.'], { math: '\\lim_{x\\to 0} \\dfrac{\\sin x}{x} = 1' }],
        ['Derivadas', '📈', 'La derivada es la pendiente de la recta tangente.', ['Regla de la cadena para funciones compuestas.', 'Máximos y mínimos donde f\'(x) = 0 y cambia el signo.', 'La segunda derivada indica concavidad.'], { math: '(f\\circ g)\'(x) = f\'(g(x))\\,g\'(x)' }, ['examen']],
        ['Integrales', '∫', 'La integral definida calcula el área bajo la curva.', ['Integración por partes: ∫u dv = uv − ∫v du.', 'Cambio de variable para simplificar.', 'Regla de Barrow para la integral definida.'], { math: '\\int_a^b f(x)\\,dx = F(b) - F(a)' }],
        ['Matrices y sistemas', '🔢', 'Los sistemas lineales se resuelven por Gauss o con la matriz inversa.', ['Rouché-Frobenius: compatible si rango(A) = rango(A*).', 'Una matriz es invertible si su determinante no es cero.', 'Gauss: hacer ceros por debajo de la diagonal.'], null, ['práctica']],
      ] },
      { name: 'Historia económica', topics: [
        ['La Revolución Industrial', '🚂', 'Transformación económica iniciada en Gran Bretaña a finales del siglo XVIII.', ['Máquina de vapor y sector textil como motores.', 'Paso del taller artesanal a la fábrica.', 'Crecimiento de las ciudades y del trabajo asalariado.'], null, ['resumen']],
        ['El crac de 1929', '📉', 'Hundimiento bursátil que abrió la Gran Depresión.', ['Burbuja especulativa y compras a crédito.', 'Quiebras bancarias en cadena.', 'Respuesta: New Deal y mayor papel del Estado.'], null, ['examen']],
        ['Bretton Woods', '🌐', 'Acuerdos de 1944 que ordenaron el sistema monetario de posguerra.', ['Tipos de cambio fijos frente al dólar.', 'Creación del FMI y del Banco Mundial.', 'Fin del sistema en 1971.'], null, ['resumen']],
      ] },
    ] },
    { subjects: [
      { name: 'Macroeconomía', topics: [
        ['PIB y contabilidad nacional', '🧮', 'El PIB mide el valor de los bienes y servicios finales producidos en un periodo.', ['Tres enfoques: gasto, renta y producción.', 'PIB nominal frente a PIB real (deflactor).', 'No recoge la economía sumergida ni el trabajo doméstico.'], { math: 'PIB = C + I + G + (X - M)' }, ['examen']],
        ['Modelo IS-LM', '📊', 'Equilibrio simultáneo del mercado de bienes y del mercado de dinero.', ['IS: combinaciones de renta y tipo de interés que equilibran el mercado de bienes.', 'LM: equilibrio en el mercado monetario.', 'Política fiscal desplaza la IS; la monetaria, la LM.'], null, ['examen']],
        ['Inflación', '🎈', 'Aumento generalizado y sostenido de los precios.', ['Se mide con el IPC.', 'Causas: demanda, costes o expectativas.', 'Curva de Phillips: relación a corto plazo entre inflación y paro.'], { math: '\\pi_t = \\dfrac{IPC_t - IPC_{t-1}}{IPC_{t-1}}' }],
        ['Política monetaria', '🏦', 'El banco central actúa sobre los tipos de interés y la liquidez.', ['Instrumento principal: tipo de interés oficial.', 'Operaciones de mercado abierto.', 'Objetivo de estabilidad de precios a medio plazo.'], null],
        ['Mercado de trabajo', '👷', 'Población activa, ocupados y parados.', ['Tasa de paro = parados / población activa.', 'Paro friccional, estructural y cíclico.', 'Salario mínimo y rigideces.'], { table: [['Indicador', 'País A', 'País B'], ['Tasa de actividad', '58 %', '62 %'], ['Tasa de paro', '11 %', '6 %']] }],
      ] },
      { name: 'Marketing', topics: [
        ['Las 4P', '🧩', 'Producto, precio, distribución (place) y promoción.', ['El producto incluye marca, envase y servicio posventa.', 'El precio comunica posicionamiento.', 'La distribución decide dónde y cómo se compra.'], null, ['resumen']],
        ['Segmentación y posicionamiento', '🎯', 'Dividir el mercado en grupos homogéneos y elegir a quién dirigirse.', ['Criterios: geográficos, demográficos, psicográficos y de comportamiento.', 'Un segmento debe ser medible, accesible y rentable.', 'El mapa de posicionamiento compara marcas en dos ejes.'], null, ['examen']],
        ['Caso práctico · Cafetería La Taza Azul', '☕', 'Caso inventado para clase: una cafetería de barrio quiere atraer a estudiantes.', ['Propuesta: descuento con carné de estudiante por las mañanas.', 'Red social principal: la que más usa el público de 18–24 años.', 'Medir: tickets por franja horaria antes y después.'], { callout: 'Entrega en grupo: presentación de 10 minutos.' }, ['práctica']],
        ['Investigación de mercados', '🔍', 'Proceso para obtener información útil para decidir.', ['Fuentes primarias (encuestas, entrevistas) y secundarias.', 'Muestreo aleatorio frente a por cuotas.', 'Cuidado con las preguntas que sugieren la respuesta.'], null],
      ] },
      { name: 'Bases de datos', topics: [
        ['Modelo entidad-relación', '🗂️', 'Representa entidades, atributos y relaciones antes de crear las tablas.', ['Cardinalidad 1:1, 1:N y N:M.', 'Una relación N:M se convierte en una tabla intermedia.', 'Clave primaria: identifica cada fila.'], null, ['examen']],
        ['SQL básico', '💾', 'Consultas para leer y resumir datos.', ['SELECT … FROM … WHERE filtra filas.', 'GROUP BY agrupa y HAVING filtra grupos.', 'JOIN combina tablas por una clave.'], { code: ['sql', 'SELECT categoria, COUNT(*) AS productos, AVG(precio) AS precio_medio\nFROM productos\nWHERE activo = 1\nGROUP BY categoria\nHAVING COUNT(*) > 5\nORDER BY precio_medio DESC;'] }, ['práctica']],
        ['Normalización', '🧹', 'Organizar las tablas para evitar redundancias y anomalías.', ['1FN: valores atómicos.', '2FN: sin dependencias parciales de la clave.', '3FN: sin dependencias transitivas.'], null, ['examen']],
      ] },
    ] },
    { subjects: [
      { name: 'Finanzas corporativas', topics: [
        ['Valor actual neto', '💶', 'El VAN descuenta los flujos de caja futuros al momento actual.', ['Si VAN > 0, el proyecto crea valor.', 'La tasa de descuento refleja el riesgo.', 'La TIR es la tasa que hace VAN = 0.'], { math: 'VAN = -I_0 + \\sum_{t=1}^{n} \\dfrac{FC_t}{(1+k)^t}' }, ['examen']],
        ['Ejercicio · Proyecto de la empresa ficticia Norte S.A.', '📝', 'Inversión inicial de 100.000 € con flujos de 30.000 € durante 5 años y k = 8 %.', ['Factor de anuidad: 3,9927.', 'VA de los flujos ≈ 119.781 €.', 'VAN ≈ 19.781 € → se acepta.'], { math: 'VAN = -100.000 + 30.000 \\times 3{,}9927 \\approx 19.781\\ €' }, ['práctica']],
        ['Coste de capital (WACC)', '⚖️', 'Media ponderada del coste de la deuda y de los fondos propios.', ['La deuda se ajusta por el ahorro fiscal.', 'El coste de los fondos propios se estima con el CAPM.', 'Se usa como tasa de descuento de proyectos de riesgo medio.'], { math: 'WACC = \\dfrac{E}{V}k_e + \\dfrac{D}{V}k_d(1-t)' }, ['examen']],
        ['Ratios financieros', '📋', 'Indicadores para analizar liquidez, solvencia y rentabilidad.', ['Liquidez = activo corriente / pasivo corriente.', 'Endeudamiento = pasivo / patrimonio neto.', 'ROE = beneficio neto / patrimonio neto.'], { table: [['Ratio', 'Año 1', 'Año 2'], ['Liquidez', '1,4', '1,6'], ['Endeudamiento', '1,8', '1,5'], ['ROE', '9 %', '11 %']] }],
      ] },
      { name: 'Inglés para los negocios', topics: [
        ['Writing formal emails', '✉️', 'Structure: greeting, purpose, details, call to action and closing.', ['Use "Dear Mr/Ms + surname" when you know the name.', 'Avoid contractions in formal writing.', 'Close with "Kind regards" or "Best regards".'], null, ['práctica']],
        ['Vocabulary · Finance', '📚', 'Key terms for reports and meetings.', ['Revenue: ingresos.', 'Cash flow: flujo de caja.', 'Shareholder: accionista.'], null],
        ['Presentations', '🎤', 'Signposting language to guide the audience.', ['"Let me start by…"', '"Moving on to…"', '"To sum up…"'], null, ['examen']],
      ] },
      { name: 'Trabajo de fin de grado', topics: [
        ['Ideas de tema', '💡', 'Lluvia de ideas inicial (todo inventado para el ejemplo).', ['Impacto del comercio electrónico en el pequeño comercio.', 'Predicción de demanda con series temporales.', 'Hábitos de ahorro de los jóvenes.'], { callout: 'Elegir tema antes de la reunión con el tutor.' }],
        ['Planificación', '🗓️', 'Calendario orientativo por meses.', ['Mes 1–2: revisión de la literatura.', 'Mes 3–4: recogida y análisis de datos.', 'Mes 5: redacción y defensa.'], { table: [['Fase', 'Entrega'], ['Marco teórico', 'Borrador 1'], ['Metodología', 'Borrador 2'], ['Resultados', 'Versión final']] }],
        ['Metodología', '🔬', 'Diseño del estudio y fuentes de datos.', ['Datos públicos y una encuesta propia.', 'Análisis descriptivo y regresión.', 'Limitaciones: tamaño de la muestra.'], { code: ['python', 'import pandas as pd\n\ndf = pd.read_csv("encuesta.csv")\nprint(df.groupby("edad")["ahorro_mensual"].mean())'] }],
      ] },
    ] },
  ];

  const CARDS = [
    ['¿Qué es la elasticidad precio de la demanda?', 'La variación porcentual de la cantidad demandada ante una variación porcentual del precio.'],
    ['¿Dónde produce un monopolista?', 'Donde el ingreso marginal es igual al coste marginal.'],
    ['¿Qué indica una RMS?', 'A cuánto de un bien renuncia el consumidor por una unidad más del otro manteniendo la utilidad.'],
    ['¿Qué son las economías de escala?', 'La reducción del coste medio cuando aumenta la producción.'],
    ['Condición de equilibrio en competencia perfecta', 'P = CMg.'],
    ['¿Qué genera un precio máximo por debajo del equilibrio?', 'Escasez (exceso de demanda).'],
  ];
  const QUIZ = [
    ['Si el VAN de un proyecto es positivo…', ['El proyecto destruye valor', 'El proyecto crea valor', 'La TIR es cero', 'No se puede saber'], 1, 'Un VAN positivo significa que los flujos descontados superan la inversión.'],
    ['¿Qué mide el ROE?', ['La liquidez', 'El endeudamiento', 'La rentabilidad de los fondos propios', 'La rotación de activos'], 2, 'ROE = beneficio neto / patrimonio neto.'],
    ['En el WACC, el coste de la deuda se multiplica por…', ['(1 − t)', '(1 + t)', 't', 'E/V'], 0, 'Los intereses son deducibles, por eso se ajusta por el ahorro fiscal.'],
    ['La TIR es la tasa que…', ['Maximiza el VAN', 'Hace el VAN igual a cero', 'Iguala ingresos y gastos contables', 'Coincide con el WACC'], 1, 'Por definición, la TIR anula el VAN.'],
  ];

  function pageBlocks(t, r) {
    const [, , intro, points, extra] = t;
    const out = [B('p', intro), B('h2', 'Ideas clave')];
    points.forEach((x) => out.push(B('ul', x)));
    if (extra && extra.math) out.push(B('math', null, { latex: extra.math }));
    if (extra && extra.table) out.push(B('table', null, { header: true, rows: extra.table }));
    if (extra && extra.code) out.push(B('code', null, { lang: extra.code[0], code: extra.code[1] }));
    if (extra && extra.callout) out.push(B('callout', extra.callout, { icon: '📌', color: 'blue' }));
    out.push(B('h3', 'Para repasar'));
    out.push(B('todo', 'Hacer un esquema del tema', { checked: r() < 0.7 }));
    out.push(B('todo', 'Resolver los ejercicios del final', { checked: r() < 0.5 }));
    return out;
  }

  /** Crea 3 años de datos inventados. Devuelve el id de una página para abrirla. */
  function create() {
    const st = Cu.store;
    const r = rng(20240917);
    const now = Date.now();
    const start = now - 3 * 365 * DAY;
    let first = null, finanzasId = null, microId = null;
    const pageOf = {};
    YEARS.forEach((y, yi) => {
      const y0 = start + yi * 365 * DAY, y1 = Math.min(now - DAY, y0 + 300 * DAY);
      y.subjects.forEach((s) => {
        const subj = st.createSubject(s.name);
        if (yi === 0 && !microId) microId = subj.id;
        if (s.name === 'Finanzas corporativas') finanzasId = subj.id;
        let parent = null;
        s.topics.forEach((t, ti) => {
          const created = Math.round(y0 + (ti / s.topics.length) * (y1 - y0) + r() * 10 * DAY);
          const updated = Math.min(now, Math.round(created + r() * 40 * DAY));
          const isExercise = /^Ejercicio|^Caso práctico/.test(t[0]);
          const p = st.createPage({ subjectId: subj.id, parentId: isExercise && parent ? parent.id : null, title: t[0], icon: t[1], tags: ['ejemplo', ...(t[5] || [])], blocks: pageBlocks(t, r), createdAt: created, updatedAt: updated });
          if (!p) return;
          pageOf[t[0]] = p.id;
          if (!isExercise) parent = p;
          if (!first) first = p.id;
        });
      });
    });
    ['Oferta y demanda', 'SQL básico', 'Valor actual neto'].forEach((k) => pageOf[k] && st.toggleFavorite(pageOf[k]));
    ['Valor actual neto', 'Modelo IS-LM', 'Ideas de tema'].forEach((k) => pageOf[k] && st.touchRecent(pageOf[k]));

    /* Un mazo de tarjetas y un test (modo Estudiar) */
    const uid = Cu.util.uid;
    if (microId) {
      const cards = CARDS.map(([front, back], i) => ({ id: uid(8), front, back, page: pageOf['Oferta y demanda'] || null, due: now + (i - 2) * DAY, ivl: i < 2 ? 0 : i, ease: 2.5, reps: i < 2 ? 0 : 2, lapses: i === 3 ? 1 : 0 }));
      const d = { id: uid(10), title: 'Tarjetas · Microeconomía', kind: 'cards', scope: { type: 'subject', id: microId }, items: cards, stats: { sessions: 4, last: now - 5 * DAY }, createdAt: start + 60 * DAY, updatedAt: now - 5 * DAY };
      Cu.db.write('decks', d.id, 'set', d).catch(() => {});
    }
    if (finanzasId) {
      const qs = QUIZ.map(([q, options, answer, explanation]) => ({ id: uid(8), q, options, answer, explanation, page: pageOf['Valor actual neto'] || null, right: Math.round(r() * 3), wrong: Math.round(r() * 2), lastWrong: false }));
      const d = { id: uid(10), title: 'Test · Finanzas corporativas', kind: 'quiz', scope: { type: 'subject', id: finanzasId }, items: qs, stats: { sessions: 2, best: 3, last: now - 12 * DAY, lastN: 4 }, createdAt: now - 40 * DAY, updatedAt: now - 12 * DAY };
      Cu.db.write('decks', d.id, 'set', d).catch(() => {});
    }
    return pageOf['Valor actual neto'] || first;
  }

  /** Borra TODOS los datos de la app: proyectos, páginas, contenido, chats, mazos, copias, imágenes,
      ajustes, borradores locales y la copia sin conexión. Después recarga la app vacía. */
  async function wipe() {
    const D = Cu.db;
    const assets = new Set();
    try { await Cu.search.ensure(); } catch (e) {}
    for (const p of Cu.store.state.pages.values()) {
      try { Cu.search.assetsOf(p.id).forEach((a) => assets.add(a)); } catch (e) {}
      if (p.cover && p.cover.assetId) assets.add(p.cover.assetId);
    }
    const meta = Cu.store.state.meta || {};
    (meta.backups || []).forEach((b) => b && b.assetId && assets.add(b.assetId));
    for (const name of ['contents', 'pages', 'subjects', 'chats', 'decks', 'backups']) {
      for (let i = 0; i < 200; i++) {
        let docs = [];
        try { docs = await D.getAfter(name, '', 200); } catch (e) { break; }
        if (!docs.length) break;
        await Promise.all(docs.map((d) => D.write(name, d.id, 'delete').catch(() => {})));
        if (docs.length < 200) break;
      }
    }
    if (D.assets) {
      try { const r = await D.assets.list(); const list = (r && (r.assets || r.items || r.files)) || []; list.forEach((a) => { const id = a && (a.id || a.opaque_id); if (id) assets.add(id); }); } catch (e) {}
      for (const a of assets) { try { await D.assets.delete(a); } catch (e) {} }
    }
    await D.write('ws', 'ws', 'set', Cu.schema.newMeta()).catch(() => {});
    await D.flush();
    try { if (Cu.offline) await Cu.offline.clear(); } catch (e) {}
    try { const ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('cg.')) ks.push(k); } ks.forEach((k) => localStorage.removeItem(k)); } catch (e) {}
    location.reload();
  }

  Cu.sample = { create, wipe };
})();
