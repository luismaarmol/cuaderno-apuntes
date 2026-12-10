# Cuaderno

Aplicación web de apuntes al estilo de Notion: páginas con bloques, fórmulas, esquemas con flechas, enlaces entre páginas y búsqueda en todo el contenido, pensada para estudiar en el ordenador, la tableta y el móvil.

**[▶ Ver demo](https://luismaarmol.github.io/cuaderno-apuntes/)**

> **Todos los datos son ficticios.** El estudiante, sus cursos, proyectos, apuntes, empresas y ejercicios de la demo son inventados.

## Capturas

| Inicio | Editor | Esquema |
|---|---|---|
| ![Inicio con favoritos, páginas recientes y el árbol de proyectos](docs/cuaderno-inicio.png) | ![Apunte «Valor actual neto» con etiquetas, lista y una fórmula](docs/cuaderno-editor.png) | ![Mapa conceptual de oferta y demanda en el editor de esquemas](docs/cuaderno-esquema.png) |

**En el móvil**

<img src="docs/cuaderno-movil-editor.png" alt="El mismo apunte en el móvil, con la barra inferior de navegación" width="300">

## Funciones principales

- **Editor por bloques**: texto, títulos, listas, tareas, desplegables, avisos, citas, tablas, código con resaltado de sintaxis, fórmulas en LaTeX, imágenes y separadores, con menú `/`, atajos de Markdown, arrastrar para reordenar y deshacer.
- **Esquemas**: mapas conceptuales, mapas mentales y diagramas de flujo con nodos y flechas, que se pueden exportar como imagen.
- **Proyectos y subpáginas**: árbol en la barra lateral, favoritos, recientes, etiquetas, iconos, portadas y plantillas (apuntes de clase, tema de examen, resumen de lectura y ejercicio resuelto).
- **Enlaces entre páginas** con `[[`, páginas que enlazan a cada una y **grafo** de todas las conexiones.
- **Búsqueda** en títulos, etiquetas y contenido, con `⌘K` en el escritorio.
- **Exportación** a PDF y Markdown, copia completa en `.zip` e importación desde Cuaderno, Obsidian o Notion.
- **Seguridad de los datos**: guardado automático, papelera con restauración y copia de lectura sin conexión.
- **Adaptada a cada pantalla**: móvil, tableta y escritorio, con modo oscuro y atajos de teclado.
- **Funciones con IA** (solo dentro de Claude): resumir y mejorar textos, crear esquemas, pasar a texto la foto de una pizarra, dictado, chat con tus apuntes citando las páginas y modo estudio con tests y tarjetas con repaso espaciado.

> **La IA solo funciona dentro de Claude.** Usa la capacidad «preguntar a Claude» del artefacto, sin claves de API. En la demo pública esas funciones están ocultas y se muestra el aviso «Las funciones de IA solo están disponibles en la versión dentro de Claude».

## Tecnologías

- HTML, CSS y JavaScript sin frameworks ni proceso de build, repartidos en módulos sencillos (`js/core`, `js/data`, `js/editor`, `js/ui`, `js/ai`).
- [KaTeX](https://katex.org/) para las fórmulas, [highlight.js](https://highlightjs.org/) para el código, [jsPDF](https://github.com/parallax/jsPDF) para PDF y [JSZip](https://stuk.github.io/jszip/) para las copias, todos incluidos en `vendor/`.
- IndexedDB para guardar apuntes e imágenes en el navegador; dentro de Claude, la base de datos y el almacenamiento de archivos del artefacto, y el modelo de IA.
- Adaptada a móvil, tableta y escritorio.
- Publicada con GitHub Pages.

## Cómo lo construí

**Desarrollo asistido por IA.** La app la construí con **Claude** y **Claude Code**: yo definía qué necesitaba para tomar y repasar apuntes y revisaba cada cambio; la IA proponía un plan, escribía el código y lo probaba. La app se hizo por fases (editor, enlaces y búsqueda, IA, chat y modo estudio, y exportación), y no pasaba a la siguiente hasta que yo había probado la anterior. La versión web para esta demo se hizo en su propia rama, para probarla antes de llevarla a `main`.

**Decisiones de diseño**
- **Sin dependencias de build**, para que cualquiera pueda abrirla, entenderla y publicarla en minutos.
- **Dos modos de almacenamiento con la misma interfaz**: dentro de Claude usa la base de datos del artefacto; fuera, IndexedDB del navegador, con la misma API y las mismas rutas. Así la misma app sirve como herramienta personal y como demo pública sin duplicar lógica.
- **La IA, donde aporta y sin coste extra**: dentro de Claude usa el modelo incluido en el plan; si la IA falla o no está disponible, el resto de la app sigue funcionando igual.
- **Demo que no caduca**: los apuntes de ejemplo se generan con una semilla fija (siempre los mismos) y con fechas relativas al día en que se abre, de modo que los «recientes» siempre parecen recientes.
- **Primero el móvil**: barra inferior, hojas deslizables y barra de formato sobre el teclado en el móvil; barra lateral y panel derecho en el escritorio.

**Qué aprendí**
- Escribir buenos requisitos y revisar planes antes de programar ahorra más tiempo que corregir después.
- Aislar lo que depende de la plataforma en una sola capa permite llevar la app a otro entorno sin tocar el resto del código.
- Probar con clics reales en varios navegadores (Chrome y Safari), también en tamaños de móvil, para encontrar problemas que no se ven en el código.

## Demo (detalles técnicos)

Fuera de Claude, si el navegador no tiene datos guardados, la app carga los apuntes de ejemplo de `js/data/sample.js` (unos 3 años de apuntes ficticios) y muestra el aviso «Demo con datos ficticios». El botón «Empezar de cero» lo borra todo tras pedir confirmación, y la demo no vuelve a cargarse. Todo se guarda en IndexedDB y no sale del navegador. Dentro de Claude la app no carga la demo y guarda en la base de datos del artefacto.

Para probarla en local, mejor con un servidor:

```sh
python3 -m http.server
# y abrir http://localhost:8000
```

La documentación técnica (estructura de archivos, modelo de datos, sistema de diseño y pruebas) está en [docs/TECNICO.md](docs/TECNICO.md).
