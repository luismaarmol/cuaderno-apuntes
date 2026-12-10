# Cuaderno: documentación técnica

App de apuntes tipo Notion con IA integrada, publicada como **artefacto de Claude** (varios archivos).
Pensada para usarse en el Mac (app de escritorio), el iPhone y el iPad.

**Dentro de Claude, esta copia arranca vacía** (fuera de Claude se cargan solos los datos de ejemplo; ver «Versión web»). En Ajustes → Datos hay dos botones: «Cargar datos de ejemplo» (3 años de apuntes totalmente inventados, con la etiqueta «ejemplo») y «Borrar todos los datos» (pide confirmación).

**Coste cero:** no hay claves de API ni servicios externos. Se usa:
- la **base de datos** del artefacto (`db`) para los datos,
- el **almacenamiento de archivos** (`assets`) para las imágenes,
- **«preguntar a Claude»** (`sample`) para la IA, a partir de la fase 3.

> **Cómo seguir en otro chat:** pásale a Claude el enlace del artefacto y dile «lee docs/TECNICO.md de Cuaderno y continúa con la fase N».
> El código fuente son los archivos publicados del artefacto, sin paso de compilación. Se leen con `list_files` y `read_file`.

---

## Versión web (GitHub Pages, fuera de Claude)

La misma app funciona también en un navegador normal, como demo:
- **Cuándo se activa:** si no hay `window.claude` y la página se sirve desde `*.github.io`, `localhost`, `127.0.0.1` o `file:` (o con `?local` en la URL). La lista está en `js/core/env.js` (`LOCAL_HOSTS`): si usas un dominio propio, añádelo ahí. `?claude` fuerza el comportamiento de Claude, para comprobarlo en local.
- **Datos:** `js/data/localdb.js` imita las capacidades `db`, `user` y `assets` con la misma API y las mismas rutas (`data/users/local/ws_demo/…`), guardando todo en IndexedDB (`cuaderno-web`). El resto del código no cambia. Las pestañas abiertas a la vez se sincronizan con `BroadcastChannel`.
- **Primera visita:** se cargan solos los apuntes de ejemplo (marca `cuaderno-web.seeded` en localStorage; «Borrar todos los datos» deja la app vacía y no los vuelve a cargar).
- **Aviso de demo:** mientras haya páginas con la etiqueta «ejemplo», arriba aparece «Demo con datos ficticios» con el botón «Empezar de cero» (pide confirmación y borra todo). Cabe en una línea desde 320 px y respeta la muesca del iPhone.
- **IA, dictado y app de Mac:** ocultos, con el aviso «Las funciones de IA solo están disponibles en la versión dentro de Claude». Las descargas (PDF, Markdown, copia, PNG) usan `<a download>`.
- **Dentro de Claude no cambia nada:** todo lo anterior depende de `Cu.env.local`.
- **Publicar:** GitHub → Settings → Pages → rama `main`, carpeta `/` (no hay paso de compilación).

---

## Estado de las fases

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Sistema de diseño, navegación adaptativa, páginas, barra lateral, editor por bloques, imágenes y guardado automático | ✅ Aprobada |
| 2 | Enlaces `[[ ]]`, backlinks, búsqueda completa (contenido), plantillas, vista de papelera | ✅ Aprobada |
| 3 | IA: resumir, mejorar texto, esquemas con flechas (lienzo), foto de la pizarra → apuntes, dictado | ✅ Hecha |
| 4 | Chat con los apuntes (citando páginas), modo estudio (tests y tarjetas bajo petición, con repaso espaciado), sugerir conexiones | ✅ Aprobada |
| 5 | Vista de grafo, exportar a Markdown/PDF, copia completa en JSON e importación (también Markdown/Notion), instalación como app de Mac (`desktop`), copia de lectura sin conexión, pulido final | ✅ Publicada, pendiente del visto bueno |

### Decisiones de diseño
- **«Proyectos», no «asignaturas»** (cambio pedido tras la fase 1): un proyecto puede ser un curso, una asignatura o cualquier otra cosa. En la interfaz pone siempre «Proyecto»; en el código y en los datos se sigue llamando `subject` / `subjectId` / colección `subjects`, para no renombrar campos guardados.
- Los proyectos son solo un nombre; no hay agrupación por curso ni cuatrimestre.
- Los datos van en el espacio privado de cada usuario `data/users/<id>/`.
- Nombre «Cuaderno», con acento azul tinta.
- iPhone: un acceso directo en la pantalla de inicio que abre Claude. No hay PWA porque el marco no lo permite.
- Extras aceptados: foto de la pizarra → apuntes (fase 3), dictado (fase 3), repaso espaciado (fase 4), copia de lectura sin conexión (fase 5) e importar desde otras apps (fase 5).

---

## Estructura de archivos

```
index.html                 Esqueleto de la interfaz y orden de carga de los scripts (sin módulos ES: scripts clásicos con espacio de nombres window.Cu)
README.md                  Presentación del proyecto (portfolio)
docs/TECNICO.md            Este archivo: documentación técnica
docs/*.png                 Capturas para el README
css/
  tokens.css               Sistema de diseño: colores (claro/oscuro con light-dark()), tipografía, espaciado, radios, sombras, medidas, movimiento
  base.css                 Reset, tipografía, botones, campos, foco visible, utilidades
  layout.css               Estructura MÓVIL PRIMERO (<640): barra superior, barra inferior, panel lateral deslizante, barra sobre el teclado
  tablet.css               ≥640 px: sin barra inferior, migas de pan completas
  desktop.css              ≥900 px: barra lateral fija/plegable/redimensionable; panel derecho (acoplado ≥1200, flotante 900–1199); ≥1440 más aire
  components.css           Árbol, inicio, tarjetas, cabecera de página, menús, hojas inferiores, diálogos, avisos, ajustes
  editor.css               Bloques, listas, tareas, avisos, desplegables, código (resaltado), fórmulas, imágenes, tablas, barra de formato
js/
  core/util.js             DOM (h), bus de eventos, fechas, texto, preferencias locales (solo comodidad), carga perezosa, pulsación larga
  core/env.js              Detecta si la app está dentro de Claude o en un navegador normal (versión web)
  core/icons.js            Iconos SVG (estilo Lucide, ISC) + Cu.ibtn() con aria-label obligatorio
  data/schema.js           MODELO DE DATOS: versión, normalizadores, tipos de bloque, migraciones
  data/localdb.js          Versión web: sustitutos de db, user y assets con la misma API, guardados en IndexedDB
  data/db.js               Acceso a la base de datos: rutas privadas, cola de escritura, reintentos, mensajes de error claros
  data/store.js            Estado en memoria + acciones (páginas, proyectos, árbol, favoritos, recientes, contenido, ajustes, migración con copia previa)
  data/images.js           Compresión (lado mayor 2000 px, WebP/JPEG) y subida a assets
  data/sample.js           Datos de ejemplo inventados (3 años; solo si se piden; etiqueta «ejemplo») y «Borrar todos los datos»
  data/templates.js        Plantillas: Apuntes de clase, Tema de examen, Resumen de lectura, Ejercicio resuelto
  data/markdown.js         Bloques ↔ Markdown (para enviar apuntes a Claude, leer sus respuestas, pegar y exportar)
  data/search.js           Índice de búsqueda del contenido (se carga por tandas de 200, una vez por sesión) + qué imágenes usa cada página
  editor/richtext.js       Limpieza de HTML, cursor, división, atajos Markdown, pegar HTML/Markdown → bloques
  editor/blocks.js         Tipos de bloque (metadatos para menús) y construcción del DOM de cada uno
  editor/history.js        Deshacer/rehacer por instantáneas
  editor/editor.js         Núcleo del editor: teclado, operaciones, pegar/soltar, imágenes, tablas, fórmulas, arrastrar, guardado
  editor/menus.js          Menú «/», botón «+», opciones de bloque, formato (barra flotante con ratón / barra sobre el teclado), reordenar en táctil
  editor/diagram.js        Esquemas: colocación automática (capas / árbol), dibujo SVG, lienzo editable (mover, textos, flechas, colores, formas, pellizcar, deshacer) y exportar PNG
  editor/links.js          Enlaces [[ ]]: autocompletado, crear página desde el enlace, títulos al día, enlaces rotos, extracción y panel de enlaces
  ui/layers.js             Menús emergentes ↔ hojas inferiores (automático según dispositivo), diálogos, avisos, gestión de foco
  ui/emoji.js              Selector de icono con búsqueda en español
  ui/shell.js              Armazón adaptativo, tema, panel derecho, gestos de borde, teclado del móvil (barra arriba si el marco no deja ver el teclado)
  ui/sidebar.js            Árbol con arrastrar y soltar (ratón inmediato; táctil tras mantener pulsado), menús contextuales, «Mover a…»
  ui/views.js              Pantallas: Inicio, Proyecto, Página, Buscar, IA, Ajustes, Papelera, plantillas, paleta ⌘K, panel derecho (índice/información/enlaces)
  ui/shortcuts.js          Atajos globales
  app.js                   Arranque, rutas (#inicio, #p-<id>, #s-<id>, #buscar, #ia, #estudiar, #grafo, #ajustes, #papelera) y acciones de alto nivel
  ai/prompts.js            TODAS las instrucciones que se envían a Claude (resumir, mejorar, esquema, foto, chat, tarjetas, test, conexiones)
  ai/ai.js                 Cliente: «preguntar a Claude» con streaming, validación de respuestas (JSON de esquemas, Markdown), mensajes de error claros, dictado y descargas
  ai/panel.js              Panel de IA (panel derecho / hoja): alcance, opciones, vista previa, insertar/reemplazar con deshacer
  ai/context.js            Arma el contexto para Claude: páginas etiquetadas [P1], [P2]…, con presupuesto de caracteres y prioridad a las más relevantes
  ai/chat.js               Chat con los apuntes: alcance (página/proyecto/todo), streaming, citas como botones, historial, «Añadir a la página»
  data/offline.js          Copia de lectura sin conexión en IndexedDB (fichas, contenido e imágenes hasta 60 MB) y aviso de conexión
  data/pdf.js              PDF con jsPDF: maquetación propia (texto real, imágenes, esquemas, tablas, fórmulas LaTeX→texto matemático, índice, marcadores, enlaces)
  data/exporter.js         Exportar Markdown (.md o .zip con carpetas e imágenes), PDF y copia completa (.zip con cuaderno.json + imagenes/)
  data/importer.js         Importar: restaurar copia (añade lo que falta), Markdown/Obsidian/Notion (.md, .zip, zip dentro de zip, CSV → tabla)
  ui/graph.js              Vista de grafo en canvas: fuerzas, zoom/pellizco, arrastrar, filtros, búsqueda, tarjeta de página, lista accesible
  ui/desktop.js            App de Mac: instalar (capacidad desktop), icono del Dock y menú con atajos
  ai/study.js              Modo estudio: mazos de tarjetas (repaso espaciado tipo SM-2) y tests (repite las falladas), pantalla Estudiar
vendor/
  katex/                   KaTeX 0.16.11 (MIT): js, css y fuentes woff2; se carga solo si la página tiene fórmulas
  hljs/                    highlight.js 11.10.0 (BSD-3): se carga solo si la página tiene código
  jspdf/                   jsPDF 2.5.2 (MIT): se carga solo al exportar a PDF
  jszip/                   JSZip 3.10.1 (MIT): se carga solo al exportar o importar .zip
  pdffonts/                DejaVu Sans y Sans Mono (licencia libre, ver LICENSE.txt), recortadas a latín, griego, flechas y símbolos matemáticos (~100 KB cada una)
```

Archivos **que no se publican** (solo para pruebas locales): `dev.html` y `dev/mock-claude.js`, que simulan `window.claude` (db, user, assets).

---

## Modelo de datos (versión del esquema: 2)

Todo vive bajo la ruta privada del usuario: `data/users/<uid>/ws_demo` (en este documento, `ws` abrevia esa ruta). Ni el propietario de otro artefacto ni otros visitantes pueden leerla.

| Documento | Ruta | Campos |
|---|---|---|
| Espacio (meta) | `data/users/<uid>/ws` | `schemaVersion`, `createdAt`, `updatedAt`, `settings{theme: system/light/dark, width: normal/wide, text: normal/large, lastBackup}`, `recent[{id, at}]` (máx. 20), `backups[{assetId | db+parts, at, fromVersion}]`, `dismissedLinks{pageId: [ids]}` (fase 4: sugerencias descartadas) |
| Proyecto (subject) | `…/ws/subjects/<id>` | `id`, `name`, `icon`, `color`, `order`, `createdAt`, `updatedAt`, `deletedAt` |
| Página (ficha ligera) | `…/ws/pages/<id>` | `id`, `title`, `icon`, `cover{type: image/gradient, assetId, pos, value}`, `subjectId`, `parentId`, `order`, `tags[]`, `favorite`, `favOrder`, `createdAt`, `updatedAt`, `deletedAt`, `trashRoot`, `excerpt` (220 caracteres), `words`, `links[]` (fase 2), `template` |
| Contenido | `…/ws/contents/<pageId>` | `id`, `blocks[]`, `updatedAt`, `rev`, `by` (dispositivo que escribió) |
| Conversación (fase 4) | `…/ws/chats/<id>` | `id`, `title`, `scope{type: page/subject/all, id}`, `messages[{role, content, refs{P1: pageId}, error}]` (últimos 40), `createdAt`, `updatedAt` |
| Mazo (fase 4) | `…/ws/decks/<id>` | `id`, `title`, `kind: cards/quiz`, `scope`, `items[]`, `stats{last, lastN, best, sessions}`, `createdAt`, `updatedAt`. Tarjeta: `{id, front, back, page, due, ivl, ease, reps, lapses}`. Pregunta: `{id, q, options[], answer, explanation, page, right, wrong, lastWrong}` |

**Bloque:** `{ id, type, text?, props?, children? }`
- Tipos de texto (`text` = HTML limpio con `b, i, u, s, code, a, mark, br`): `p, h1, h2, h3, ul, ol, todo, quote, callout, toggle`.
- Pueden tener hijos (sangría): `p, ul, ol, todo, toggle, quote, callout`.
- `props` según el tipo:
  - `todo{checked}`
  - `callout{icon, color}`
  - `toggle{open}`
  - `code{lang, code}`
  - `math{latex}`
  - `image{assetId, width%, caption, w, h}`
  - `table{rows[[html]], header}`
  - `divider` no tiene props.
  - `diagram{kind: concept/mind/flow, title, nodes[{id, text, x, y, shape: rect/pill/diamond, color}], edges[{id, from, to, label}]}` (desde la v2).
- Un bloque de un tipo que la versión no conoce (creado por una versión futura) se conserva intacto y se muestra como «bloque no compatible»; nunca se convierte ni se borra.
- Las props que empiezan por `_` son temporales (por ejemplo, la vista previa de una subida) y nunca se guardan.
- **Enlace interno:** `<a href="#p-<id>">Título</a>` dentro del HTML de un bloque (texto, celda o pie de foto). Al pintar se pone el título actual de la página y se marcan los rotos con `data-broken`, que es solo visual y no se guarda. Si el href acaba en `-t` (`#p-<id>-t`), el enlace conserva su propio texto: lo usan las sugerencias de conexión, que enlazan una frase ya escrita.
- `page.links` (ids enlazados) se recalcula al guardar el contenido. Los **backlinks** son las páginas vivas cuyo `links` contiene el id; no se guardan, se calculan.

**Reglas de evolución:**
- Nunca se borra ni se renombra un campo.
- Los normalizadores (`schema.norm*`) rellenan los valores por defecto al leer.
- Para cambiar el modelo: subir `SCHEMA_VERSION` y añadir `migrations[n]` en `schema.js`.
- Al abrir la app con datos antiguos, `store.migrate()` hace primero una **copia JSON completa en assets**, luego migra y por último registra la copia en `meta.backups`.
- Si los datos son de una versión **más nueva** que la app (por ejemplo, otro dispositivo ya actualizado), la app entra en solo lectura y avisa.

**Historial de versiones del esquema:**
- v1 (fase 1): modelo inicial.
- v2 (fase 3): añade el bloque `diagram`. La migración no cambia datos existentes; solo sube `schemaVersion`, y así los dispositivos con la app antigua pasan a solo lectura en vez de estropear los esquemas.
- **Copias previas:** solo se hacen cuando una migración va a modificar documentos. Primero se intenta como archivo JSON en assets y, si falla, por trozos en la colección `ws/backups` de la base de datos. Si ninguna de las dos funciona, no se migra nada.
- **Incidencia conocida:** en el visor real, la subida de la copia a assets falló y la actualización a v2 se detuvo (sin tocar datos). Se corrigió con la regla anterior. Si alguna subida de imagen falla, el aviso muestra el código de error.

**IA (fase 3):**
- Capacidades declaradas: `sample` (con imágenes), `dictation` y `downloads`, además de `db`, `user` y `assets`.
- Cada acción hace una llamada a Claude con el uso de tu plan. La primera vez, Claude pide permiso.
- Respuestas: Markdown para resúmenes, mejoras y fotos (se convierte en bloques con `Cu.md.toBlocks`), y JSON para los esquemas (se valida con `Cu.ai.validDiagram`: ids únicos, flechas a nodos existentes y máximo 40 nodos).
- Todo se previsualiza antes de insertarse y se inserta con un único paso de deshacer.
- El dictado solo existe donde la plataforma lo ofrece (Chrome y la ventana principal de la app de escritorio). En el iPhone se usa el micrófono del teclado de iOS.

**IA (fase 4):**
- **Chat:** en la pantalla IA (móvil: botón IA; escritorio: «Chat con tus apuntes») y en la pestaña Chat del panel derecho. Responde solo con tus apuntes y cita [P1]… que se convierten en botones a la página. Si el contexto no cabe, se priorizan las páginas que contienen las palabras de la pregunta y se avisa de las omitidas.
- **Estudiar:** tarjetas o test de una página, un proyecto o todo. También se piden desde el chat («hazme un test»). Las respuestas JSON se validan y se descartan las tarjetas/preguntas mal formadas. Repaso espaciado: Otra vez / Difícil / Bien / Fácil, con el intervalo visible. Los tests guardan aciertos y fallos y permiten «Repetir falladas»; al generar más, se piden preguntas distintas de las ya hechas.
- **Sugerencias de conexión:** pestaña Enlaces → «Sugerir páginas relacionadas». Claude propone páginas con el motivo y, si encuentra una frase concreta, la enlaza ahí; si no, añade una línea «Relacionado:». Se puede deshacer. «Descartar» la recuerda para no volver a proponerla.

**Fase 5:**
- **Exportar** (Ajustes, menú ⋯ de una página, botón del proyecto, ⌘K o ⌘⇧E):
  - PDF: maquetado en el propio navegador con jsPDF, porque el marco de Claude no permite imprimir. Texto seleccionable, imágenes, esquemas (como imagen), tablas con cabecera repetida, fórmulas convertidas de LaTeX a texto matemático (fracciones, subíndices, griegas), índice con enlaces y marcadores si hay varias páginas. Los emojis no se dibujan.
  - Markdown: con encabezado YAML (`titulo`, `proyecto`, `etiquetas`, `creada`, `actualizada`, `icono`). Los enlaces internos pasan a rutas relativas y las imágenes y esquemas van en `imagenes/`. Una sola página sin imágenes se descarga como `.md`; si hay más, como `.zip` con carpetas.
- **Copia completa:** un `.zip` con `cuaderno.json` (meta, proyectos, páginas, contenidos, mazos, chats y `images{assetId: ruta}`) y `imagenes/`. La fecha queda en `settings.lastBackup`.
- **Importar** (Ajustes o ⌘K):
  - Copia de Cuaderno: aplica migraciones si es antigua, añade lo que falta y opcionalmente sustituye páginas existentes. Vuelve a subir las imágenes que ya no existan y cambia sus ids.
  - Markdown/Obsidian/Notion: las carpetas pasan a ser subpáginas; las carpetas de primer nivel pueden pasar a ser proyectos. También convierte enlaces relativos, `[[wikilinks]]`, imágenes, `<aside>` de Notion → aviso y CSV → tabla (usa `_all.csv`, máximo 300 filas). Las notas de más de unos 200 KB se parten en subpáginas «(continuación)».
- **Grafo** (`#grafo`): enlaces `[[ ]]` (línea continua) y subpáginas (discontinua), con color por proyecto. Las posiciones se recuerdan durante la sesión. Desde una página: ⋯ → «Ver en el grafo», o pestaña Enlaces.
- **Sin conexión:** copia por dispositivo en IndexedDB (`cuaderno-demo-offline`), activable en Ajustes. Si la base de datos no responde al abrir, se ofrece «Leer la copia sin conexión»: modo solo lectura que oculta edición e IA, con banner y botón «Reconectar». Las imágenes que no cargan se buscan en la copia. Límite: abrir el artefacto exige internet porque lo sirve Claude; la copia sirve cuando la conexión falla con la app ya abierta o cuando la base de datos no responde.
- **App de Mac:** capacidad `desktop` sin permisos especiales (no lee el disco ni ejecuta nada). Ajustes → «Instalar» (solo desde la app de Claude para Mac). Dentro de la app se usa un icono propio en el Dock y un menú Archivo/Edición/Ir/Ventana con ⌘N, ⌘K, ⌘⇧E y ⌘⇧G.

**Papelera:**
- Al borrar, una página y sus subpáginas reciben `deletedAt` y `trashRoot = <id de la raíz>`. Un proyecto recibe `deletedAt`, y sus páginas `trashRoot = 'subj:<id>'`.
- Restaurar devuelve cada página a su sitio. Si su página madre o su proyecto ya no existen, va a la raíz o a «Sin proyecto».
- Eliminar para siempre borra los documentos de página y contenido. Las imágenes solo se borran si **ninguna otra página** las usa (se comprueba con el índice de búsqueda).

**Guardado:**
- Debounce de unos 700 ms y una escritura a la vez por documento.
- Reintentos si falla la conexión.
- El contenido pendiente se copia en `localStorage` (`cg.draft.<id>`) como red de seguridad y se vuelve a subir al abrir la app.
- Sincronización en vivo entre dispositivos con `onSnapshot`. Si la página cambia en otro dispositivo mientras escribes, sale un aviso con «Cargar».

**Límites de la plataforma que hay que tener en cuenta:**
- 25.000 documentos por artefacto (cada página usa 2).
- 256 KiB por documento: el contenido de una página.
- 20 MiB por imagen.

---

## Sistema de diseño

- **Color:** papel blanco / grafito; acento azul tinta (`#2350c2` claro, `#86a8ff` oscuro). Hay 9 colores para avisos y etiquetas. Todo el texto cumple un contraste ≥ 4.5:1, revisado en claro y oscuro.
- **Tema:** el sistema o Claude (`data-theme`) marcan el tema por defecto, y el ajuste manual (`data-cu-theme`) tiene prioridad.
- **Tipografía:** fuente del sistema (SF en Apple, para que se sienta nativa) y monoespaciada para código. Tamaños fluidos con `clamp()`; el cuerpo mide 16–17 px.
- **Espaciado:** ritmo de 4 px (`--s1`…`--s8`); margen de página `clamp(20px, 5.5vw, 96px)`; ancho de lectura 720 px (760 en ≥1440; ajuste «Ancho»: 960/1040).
- **Entrada:** con `pointer: coarse` todo pasa a 44 px (`--row`, `--ctl`) y los campos a 16 px (iOS no hace zoom). Los estados hover solo existen con `hover: hover` y `pointer: fine`.
- **Movimiento:** 120/200/300 ms; con «reducir movimiento» se anulan.
- **Zonas seguras:** `env(safe-area-inset-*)` en las barras, el panel lateral y las hojas; altura `100dvh`.

## Navegación por dispositivo
- **Móvil (<640):**
  - Barra inferior con Inicio · Buscar · ＋ · IA · Ajustes.
  - Barra lateral como panel deslizante: se abre con el botón ☰ o deslizando desde el borde, y se cierra deslizándola.
  - Los menús son hojas inferiores.
  - Al escribir, se oculta la barra inferior y aparece la barra de formato encima del teclado. Si el marco de Claude no deja ver el teclado, la barra se coloca arriba.
  - En las listas de notas se desliza a la derecha para favorito y a la izquierda para papelera.
  - Los bloques se mueven con «Reordenar bloques…» (mantener y arrastrar el asa) o con Mover arriba/abajo.
- **Tablet (640–899):** barra lateral desplegable, migas de pan completas y hojas inferiores.
- **Desde 900 px (iPad en horizontal, portátil):**
  - Barra lateral fija, plegable con ⌘\ (en teclado español, ⌘ç) y redimensionable (doble clic para restablecer).
  - Asa de bloque (＋ / ⋮⋮) al pasar el ratón, con arrastrar y soltar.
  - Barra de formato flotante al seleccionar texto y menús contextuales con clic derecho.
- **Panel derecho:** acoplado desde 1200 px y flotante entre 900 y 1199. Pestañas: Índice, Info, Enlaces, IA y Chat. En las pantallas que no son una página se oculta.

---

## Pruebas realizadas (fase 5)

Se usó la IA y la base de datos simuladas. Pruebas:
- Grafo, Ajustes, Estudiar e IA en los 9 tamaños, en claro y oscuro, sin errores ni scroll horizontal. Regresión del editor bien.
- PDF de una página, de una página con subpáginas y de todo: se revisó cada página renderizada (índice, tablas, fórmulas, tareas, imagen con pie).
- Markdown de todo (.zip con carpetas y enlaces relativos) y de un proyecto con imagen.
- Copia completa con imagen. Restaurar tras borrar una página: la página vuelve con su imagen.
- Importar la exportación de Cuaderno en modo «carpetas → proyectos» (reutiliza proyectos con el mismo nombre).
- Importar un zip simulado de Notion (zip dentro de zip, ids de 32 caracteres, enlaces .md y .csv, `<aside>`, imagen, `[[wikilink]]`, CSV con comillas).
- Arranque sin base de datos → «Leer la copia sin conexión» en el iPhone, en solo lectura.
- Grafo: buscar, seleccionar, abrir y «Ver en el grafo» desde una página.
- No se pudo probar aquí: instalar en el Mac y el menú de la app (necesitan la app de Claude para Mac).

## Pruebas realizadas (fase 4)

Con la IA simulada; 9 tamaños en claro y oscuro sin errores ni scroll horizontal, y la prueba de edición sigue bien. Flujos probados:
- Chat en el panel y en pantalla completa (escritorio, tablet e iPhone), con citas a una y dos páginas.
- Crear tarjetas (una inválida descartada → 4) y test (una pregunta inválida descartada → 3); repasar, puntuar, hacer el test y repetir falladas; «Repasar igual» con todo al día.
- Sugerencias: aceptar dos seguidas (frase enlazada + línea «Relacionado:»), descartar, y que la lista sobreviva a que el panel se vuelva a pintar al guardar.

## Pruebas realizadas (fase 3)

Se usó una IA simulada en local. Los 9 tamaños siguen sin errores ni scroll horizontal. Flujos probados:
- Migración v1 → v2 con copia previa.
- Resumen de página insertado como desplegable, y deshacer.
- Mejorar un bloque con «Reemplazar».
- Esquema de flujo, mental y conceptual. El conceptual se probó con una respuesta envuelta en ```json y una flecha a un nodo inexistente, que se descarta.
- Lienzo: añadir un hijo, escribir texto, unir con flecha, eliminar, deshacer, cerrar con confirmación y exportar PNG (unos 136 KB).
- Foto → apuntes con inserción de la foto.
- Mensaje de «límite de uso alcanzado».
- Hoja de IA y lienzo en el iPhone, y modo oscuro.

## Pruebas realizadas (fase 2)

Se repitieron los 9 tamaños en claro y oscuro, sin errores ni scroll horizontal. Flujos nuevos probados:
- `[[` con autocompletado, desde el teclado y desde el botón de la barra del móvil.
- Navegar desde un enlace.
- «N páginas enlazan aquí» en las propiedades.
- Panel y hoja «Enlaces» con la frase de contexto.
- Búsqueda en el contenido («homocedasticidad»), con fragmento resaltado y salto al bloque.
- Plantillas desde una página vacía y desde ⌘K.
- Papelera: borrar una página y un proyecto, restaurar, y eliminar para siempre (con sus subpáginas).

## Pruebas realizadas (fase 1)

Las pruebas se hicieron con Chrome sin interfaz y un simulador de la base de datos.

**Tamaños:**
- iPhone: 375, 390 y 430.
- iPad: 768 y 1024 en vertical, y 1024 en horizontal.
- Portátil: 1280 y 1440.
- Escritorio: 1920.

**En cada tamaño, en claro y oscuro:**
- Sin errores en la consola.
- Sin scroll horizontal.

**Flujos probados:**
- Crear una página con atajo.
- Atajos Markdown de bloque y en línea.
- Listas con sangría y salida de la lista.
- Tareas.
- Tabla con Tab.
- Bloque de código.
- Fórmula.
- Deshacer.
- Recargar y comprobar que todo persiste.
- Menú «/».
- Subida y compresión de imagen (2400×1600 → 2000×1333 WebP).
- Arrastrar bloques.
- Arrastrar en el árbol.
- Pegar Markdown.
- Paleta ⌘K.
- Menú contextual.
- En móvil: barra de formato, hoja «Insertar bloque», hoja de opciones de bloque y panel lateral.

**Pendiente de comprobar en dispositivos reales:**
- El teclado de iOS dentro de la app de Claude.
- Las zonas seguras del iPhone.
- Los gestos de borde.

## Limitaciones conocidas
- No se puede seleccionar texto de varios bloques a la vez para darle formato; se hace bloque a bloque.
- La primera búsqueda de cada sesión carga el contenido de todas las páginas. Mientras tanto ya busca por título, y en cuanto termina (unos segundos con cientos de páginas) también dentro de las páginas.
- La papelera no se vacía sola: lo borrado se queda ahí hasta que lo restaures o lo elimines.
- Sin conexión no se puede editar con garantías. Es una limitación del marco: no admite service workers.
