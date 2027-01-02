import type { HelpMessages } from '../i18n-help.ts';
const es: HelpMessages = {
  title: 'Ayuda',
  breadcrumbs: 'Estás aquí',
  topicsLabel: 'Temas de ayuda',
  link: 'Ayuda',
  openFull: 'Abrir en Ayuda',
  onThisPage: 'En esta página',
  topics: {
    start: {
      title: 'Primeros pasos',
      lead: 'Inicia Tokenbook en la carpeta del proyecto y elige el origen de los tokens.',
      blocks: [
        {
          id: 'run',
          title: 'Primer inicio',
          steps: [
            'Ejecuta `npm install --prefix .tokenbook tokenbook` para mantener las dependencias de tu aplicación. En los comandos siguientes, sustituye `npx tokenbook` por `npx --prefix .tokenbook tokenbook`.',
            'Si aún no existe `tokenbook.config.json`, ejecuta `npx --prefix .tokenbook tokenbook init`. Abre la URL que aparece en el terminal y elige el idioma y el origen de los tokens. Añade `--terminal` para responder en el terminal.',
            'Si ya tienes una configuración, ejecuta `npx --prefix .tokenbook tokenbook dev` y abre la URL que muestra el terminal. La dirección predeterminada es `http://localhost:3000`.',
          ],
        },
        {
          id: 'sources',
          title: 'Elegir el origen de los tokens',
          list: [
            'En «Conjunto inicial», introduce un color hexadecimal y elige si quieres un tema oscuro. Si aparece «Crear conjunto», pulsa el botón.',
            'En «Archivos del proyecto», selecciona los archivos encontrados o escribe una ruta como `design/*.json`. Elige los temas de `design/themes/` que quieras incluir. Pulsa «Conectar». Tokenbook elimina los archivos del conjunto inicial que no hayas modificado.',
            'En «Figma o Tokens Studio», revisa la lista y pulsa «Escribir archivos». Si los guardaste por separado, conéctalos en «Archivos del proyecto».',
            'En «Estilos en el código», indica las carpetas y pulsa «Buscar valores». Revisa la lista y pulsa «Crear tokens» para guardar los valores en `tokens/extracted.json`.',
          ],
          related: {
            topic: 'tokens',
            block: 'import',
            label: 'Revisar y escribir archivos importados',
          },
        },
        {
          id: 'folders',
          title: 'Archivos del proyecto',
          list: [
            '`tokenbook.config.json` contiene los ajustes y las rutas de los archivos. Indica las rutas relativas a la carpeta de este archivo.',
            '`tokens/` contiene los tokens originales. El conjunto inicial guarda los archivos de los temas en `tokens/themes/`.',
            'Usa `rules/` para las guías, `pages/` para las páginas Markdown y `tokenbook-changes/` para el registro de cambios.',
          ],
        },
        {
          id: 'result',
          title: 'Buscar un token',
          text: [
            'Pulsa `/`, Ctrl+K o ⌘K. Introduce el nombre, la variable CSS o el valor. Para colores y tamaños revisa también los valores cercanos.',
            'Elige un resultado con las flechas y pulsa Intro. En el catálogo, pulsa un token para abrir su ficha.',
            'Compara los valores entre temas y copia el código de la ficha. Usa ← y → para pasar de una ficha a otra. Pulsa Esc para cerrar.',
          ],
        },
        {
          id: 'edit',
          title: 'Publicar los cambios',
          text: [
            'En `dev`, el editor guarda los cambios en los archivos del proyecto. Revísalos en Git.',
            'Ejecuta `npx tokenbook build` y sube el contenido de `tokenbook-static/` al servidor. El sitio publicado es de solo lectura.',
          ],
        },
      ],
    },
    tokens: {
      title: 'Tokens',
      lead: 'Crea tokens en el editor, conecta archivos JSON o importa tokens de otros formatos.',
      blocks: [
        {
          id: 'manage',
          title: 'Crear, editar o eliminar un token',
          text: [
            'En «Tokens», pulsa «Crear token». Introduce una ruta como `space.card.gap` y elige el tipo, el archivo y el valor.',
            'Abre la ficha y pulsa «Editar». El valor base se aplica a los temas que no definen uno propio.',
            'Al cambiar el nombre, Tokenbook actualiza las referencias en los tokens y las guías. Busca el nombre anterior en el código del proyecto.',
            'Revisa qué tokens hacen referencia al que vas a eliminar. Si `legacyFill` apunta a `fill`, cambia primero la referencia en `legacyFill`. Actualiza las guías y las páginas. «Eliminar token» lo borra de la base y de todos los temas.',
          ],
        },
        {
          id: 'format',
          title: 'Formato de token',
          text: [
            'Usa JSON según DTCG 2025.10. Escribe el valor en `$value`. Define `$type` en cada token o una vez para todo el grupo.',
          ],
          code: '{\n  "color": {\n    "$type": "color",\n    "blue": {\n      "600": {\n        "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] }\n      }\n    }\n  }\n}',
        },
        {
          id: 'where',
          title: 'Conectar archivos JSON',
          text: [
            'Añade la ruta del archivo a `source` en `tokenbook.config.json`. El patrón `tokens/*.json` solo incluye los archivos JSON de `tokens/`, sin subcarpetas.',
            'Define los valores específicos de cada tema en `themes`. Comprueba el resultado con `npx tokenbook check`.',
          ],
        },
        {
          id: 'refs',
          title: 'Referenciar otro token',
          text: [
            'Usa como `$value` una ruta entre llaves, por ejemplo `{color.blue.600}`. Si cambia el color en el tema oscuro, también cambia el valor del token que lo referencia.',
            'Usa `$ref` con un puntero JSON para leer un campo dentro de un valor. Usa `$extends` para heredar un grupo. Edita los valores heredados en el grupo de origen.',
          ],
        },
        {
          id: 'themes',
          title: 'Añadir un tema',
          text: [
            'Usa las mismas rutas que en el conjunto base. Incluye solo los valores que cambian en este tema.',
            'Abre Ajustes → Apariencia → Temas. Pulsa «Añadir tema», indica el nombre y la ruta del archivo y guarda. Compara los valores en la ficha del token.',
          ],
        },
        {
          id: 'foreign',
          title: 'Compatibilidad de formato',
          text: [
            'Tokenbook lee archivos de Style Dictionary con `value` y `type` y valores como `#2563eb` y `16px`. El comando `check` comprueba el formato DTCG y puede señalar estas entradas.',
            'Para claves sin jerarquía como `button-primary-hover`, añade `"nameSeparator": "-"` a la configuración. El sitio agrupa el token y conserva el nombre de la variable CSS.',
          ],
        },
        {
          id: 'import',
          title: 'Importar tokens',
          steps: [
            'Abre Ajustes → Importación. Elige un formato, sube un archivo o pega su contenido y pulsa «Vista previa de la importación». Para importar directamente desde Figma, pulsa «Obtener de Figma».',
            'Si cambias de carpeta, pulsa «Actualizar vista previa». Revisa qué archivos se crearán y cuáles se omitirán. Los existentes se conservan.',
            'Deja activado «Añadir al proyecto» para incluir los archivos y temas en la configuración. Para guardar una copia aparte, elige otra carpeta y desactiva la opción.',
            'Pulsa «Escribir archivos». Revisa el resultado y la carpeta de destino.',
          ],
        },
        {
          id: 'check',
          title: 'Validar cambios',
          text: [
            'Ejecuta `npx tokenbook check`. Localiza el archivo y el token en el informe. Corrige el tipo, el valor o la referencia y repite la comprobación.',
            'Antes de subir los cambios, ejecuta `npx tokenbook build --check`. El comando valida los tokens y el contraste y prueba la compilación en una carpeta temporal sin sustituir la actual.',
            'Añade `--strict` a cualquiera de los comandos para que también falle si hay advertencias de validación de tokens.',
          ],
        },
      ],
    },
    rules: {
      title: 'Reglas',
      lead: 'Explica en las reglas qué tokens usar en cada situación.',
      blocks: [
        {
          id: 'add',
          title: 'Añadir una regla',
          text: [
            'Abre «Guías» o una sección de «Tokens». Pulsa «Añadir regla», elige una sección, un grupo o un token, escribe la regla y guarda.',
            'Para añadir una regla manualmente, crea un archivo Markdown en `rules/`.',
          ],
        },
        {
          id: 'names',
          title: 'Nombres de archivo',
          list: [
            '`index.md` para las reglas generales del resumen.',
            '`colors.md` para la sección con ID `colors`.',
            '`color.text.md` para el grupo o token con ese identificador.',
          ],
        },
        {
          id: 'write',
          title: 'Redactar una regla',
          text: [
            'Explica cuándo usar el token y qué usar en su lugar. En Markdown, `{color.fg.default}` enlaza a su ficha. Dentro de un bloque de código, las referencias se muestran como texto.',
          ],
          code: '## Sí\n\n- Usa {color.bg.default} con {color.fg.default}.\n\n## No\n\n- Evita usar colores de la paleta directamente.',
        },
        {
          id: 'pages',
          title: 'Añadir una página al menú',
          steps: [
            'Crea `pages/usage.md` y empieza con `# Using tokens`. Este título aparecerá en el menú.',
            'Para enlazar la ficha, escribe el nombre del token entre llaves, por ejemplo `{color.text.primary}`.',
            'Abre Ajustes → Publicación → Páginas. Comprueba que `pages/*.md` incluya tu archivo. Guarda los cambios y prueba el enlace en la página.',
          ],
        },
      ],
    },
    audit: {
      title: 'Auditoría',
      lead: 'Comprueba el contraste, las escalas y el uso de tokens en el código.',
      blocks: [
        {
          id: 'read',
          title: 'Interpretar el informe',
          list: [
            '«Infracción» indica que el contraste no alcanza el mínimo. Ajusta los colores y repite la comprobación.',
            '«Revisar» indica que debes comprobar cómo se usa el token en la interfaz. Mantén el valor si cumple su función.',
            '«Correcto» indica que no se detectaron problemas.',
          ],
        },
        {
          id: 'text',
          title: 'Contraste del texto',
          text: [
            'WCAG AA exige al menos 4,5:1 para texto normal y 3:1 para texto grande. Revisa la combinación en cada tema.',
            'Tokenbook empareja los colores por el nombre del token. Define tus propias combinaciones de texto y fondo en `contrast`.',
          ],
        },
        {
          id: 'nonText',
          title: 'Contraste de bordes e iconos',
          text: [
            'En el tema afectado, comprueba que los bordes, iconos e indicadores de foco esenciales tengan un contraste mínimo de 3:1 con el color adyacente.',
          ],
        },
        {
          id: 'apca',
          title: 'Comparar APCA y WCAG',
          text: [
            'Compara los resultados de APCA y WCAG para la misma combinación de texto y fondo. Revisa qué tamaños de letra admite. Si los resultados difieren, comprueba el texto en la interfaz real.',
          ],
        },
        {
          id: 'graph',
          title: 'Referencias a la paleta',
          text: [
            'Revisa qué colores de la paleta usan otros tokens. Antes de quitar un color sin referencias, comprueba si el código lo usa directamente.',
          ],
        },
        {
          id: 'cvd',
          title: 'Colores de estado',
          text: [
            'Compara los colores de éxito, error y advertencia en las simulaciones de visión del color. Si cuesta distinguirlos, añade texto o un icono.',
          ],
        },
        {
          id: 'scale',
          title: 'Escalas de color',
          text: [
            'Revisa los pasos que rompen el orden de luminosidad. Compara también los pasos con el mismo número en distintas escalas.',
          ],
        },
        {
          id: 'grid',
          title: 'Espaciado y tipografía',
          text: [
            'La auditoría señala los espaciados que no son múltiplos de 4 px y los tamaños de letra inferiores a 12 px. Compáralos con las reglas de tu sistema.',
          ],
        },
        {
          id: 'system',
          title: 'Estados y temas',
          text: [
            'Revisa los estados que faltan y los colores o sombras que no cambian entre temas. La auditoría también señala los anillos de foco de menos de 2 px y la falta de variantes con movimiento reducido.',
          ],
        },
        {
          id: 'usage',
          title: 'Buscar tokens en el código',
          text: [
            'Abre Ajustes → Auditoría → Uso en el código. Introduce las rutas de las carpetas relativas al archivo de configuración y guarda. Para un análisis puntual, ejecuta `npx tokenbook usage ./src`.',
            'El informe muestra referencias a variables CSS, colores hexadecimales y tamaños en píxeles que coinciden con tokens. Antes de eliminar un token, comprueba que se hayan analizado todas las carpetas pertinentes.',
            'Si el informe propone `size.8` para `8px`, revisa la línea de código y abre la ficha del token. Comprueba que sea adecuado para esa propiedad en todos los temas.',
          ],
        },
        {
          id: 'cli',
          title: 'Ejecutar la auditoría desde el terminal',
          text: [
            'Ejecuta `npx tokenbook audit`. Si hay infracciones de contraste, el comando termina con el código 1. Añade `--json` para obtener el resultado en JSON.',
          ],
        },
        {
          id: 'off',
          title: 'Desactivar una comprobación',
          text: [
            'En Ajustes → Auditoría → Comprobaciones de auditoría, desactiva la comprobación y guarda. El comando `npx tokenbook audit` también la omitirá.',
          ],
        },
      ],
    },
    ai: {
      title: 'Para IA',
      lead: 'Elige un modelo en Ajustes o comparte archivos de contexto y acceso a MCP con un asistente externo.',
      blocks: [
        {
          id: 'assistant',
          title: 'Conectar el asistente de IA',
          steps: [
            'Abre Ajustes → IA. Pulsa Conectar IA y elige el proveedor.',
            'Si necesitas una clave, pulsa «Obtener una clave de API». Copia la plantilla en `.env.local` junto a `tokenbook.config.json` y pega la clave tras el signo igual. Excluye el archivo de Git. El ejemplo usa OpenAI.',
            'Para un servidor personalizado, define `AI_BASE_URL` y `AI_API_KEY`. Para uno local basta con `AI_BASE_URL=http://127.0.0.1:11434/v1`.',
            'Guarda el archivo y vuelve al diálogo. «Clave de API encontrada» indica que el editor ha leído la clave. La lista se carga automáticamente sin enviar datos del proyecto ni generar una respuesta.',
            'Elige un modelo. Si admite ajustes, usa el control deslizante para elegir el nivel de razonamiento. Auto lo adapta a la tarea.',
            'Selecciona «Sin razonamiento» para desactivarlo. Si no aparece, prueba otro modelo. El nivel «Bajo» mantiene el razonamiento activo.',
            'Pulsa Guardar. Tokenbook guarda la selección en `.tokenbook/ai.json`. Pulsa Configurar para cambiarla.',
            'Si la lista no está disponible, revisa el acceso y pulsa «Reintentar». El modelo guardado sigue visible. El acceso al catálogo no garantiza que el modelo responda.',
            'Usa el interruptor de la tarjeta para desactivar el asistente. Al desactivarlo o cambiar de proveedor se borran la conversación y el borrador. La clave permanece en el entorno. Al reactivarlo se recuperan el modelo y el nivel guardados.',
          ],
          code: 'OPENAI_API_KEY=your-openai-key',
        },
        {
          id: 'assistant-chat',
          title: 'Cambiar de modelo en el chat',
          text: [
            'Pulsa «Preguntar a la IA» abajo a la derecha del editor. Escribe una pregunta o elige un ejemplo de la página actual. Puedes editarlo antes de enviarlo.',
            'En la parte inferior del campo, elige otro modelo del mismo proveedor y el nivel de razonamiento si está disponible. Se aplica al siguiente mensaje solo en este chat.',
            'Si solo hay un nivel, es fijo. Con «Predeterminado del modelo» decide el proveedor. Si aparece «Confirmar» al cambiar de modelo, revisa el ajuste antes de enviar.',
            'Escribe hasta 4000 caracteres. Pulsa Intro para enviar o Mayús+Intro para insertar un salto de línea. Puedes redactar otra pregunta mientras esperas. Detener o reintentar no borra el borrador.',
            '«Nuevo chat» borra la conversación, el borrador y el tema adjunto y restablece los ajustes del proyecto. Ya no podrás deshacer los cambios del chat anterior.',
          ],
        },
        {
          id: 'assistant-data',
          title: 'Qué recibe el modelo',
          text: [
            'La solicitud incluye tu pregunta, el idioma y el tipo de página. Para preguntas sobre Tokenbook, el asistente añade un fragmento de la ayuda local y enlaza la sección bajo la respuesta. Si preguntas por un token, puede incluir sus valores.',
            'Para tareas del proyecto, el asistente puede incluir hasta ocho mensajes recientes de la revisión actual, una selección de tokens y reglas visibles, resultados de auditoría y cambios seleccionados. Se aplican los ajustes de publicación y contexto.',
            'Al generar textos se envía también el borrador sin guardar. Comprueba que puedes compartirlo. No pegues claves en el chat.',
          ],
        },
        {
          id: 'assistant-use',
          title: 'Revisar una sugerencia',
          steps: [
            'Pulsa «Preguntar a la IA» en una ficha, «Sugerir corrección» en la auditoría o «Explicar cambios» en el registro de cambios. Revisa la pregunta y envíala. La cruz junto al tema lo quita de la solicitud.',
            'Si el modelo propone un valor, pulsa «Revisar cambio». Compara los valores, los tokens afectados y los resultados previstos de la auditoría. El archivo aún no cambia.',
            '«Aplicar cambio» actualiza una definición. «Deshacer cambio» recupera el valor anterior en el mismo chat si el proyecto no ha cambiado desde entonces. Si hay un conflicto, vuelve a preguntar.',
            'Inserta las descripciones y reglas en el formulario, edítalas y guarda. Si modificas el texto mientras esperas, se cancela la solicitud.',
          ],
        },
        {
          id: 'files',
          title: 'Archivos de contexto para IA',
          list: [
            '`llms.txt` contiene una visión general y enlaces.',
            '`llms-full.txt` reúne todo el contexto detallado en un archivo.',
            '`tokens.md` enumera los tokens en Markdown. `tokens.json` contiene datos estructurados.',
            '`DESIGN.md` resume el sistema de diseño.',
          ],
        },
        {
          id: 'update',
          title: 'Actualizar las copias de los archivos',
          text: [
            'El editor actualiza las copias al guardar tokens, guías, ajustes o una importación. Por defecto se guardan en la carpeta de compilación. Cambia la ruta en «Contexto para IA» o en Ajustes → IA.',
            'Si editaste los originales fuera del editor, guarda antes una copia de los cambios manuales que hiciste en las copias. Pulsa «Actualizar copias». Tokenbook sobrescribe los archivos seleccionados e indica cuáles han cambiado.',
            'Si falla la actualización de las copias, tus cambios ya están guardados. Revisa la ruta y los permisos de escritura e inténtalo de nuevo.',
            'Para exportar una sola vez a otra carpeta, ejecuta `npx tokenbook context --out docs-context`.',
          ],
        },
        {
          id: 'mcp',
          title: 'Conectar un cliente MCP',
          steps: [
            'En Ajustes → IA → Servidor MCP, activa el servidor y elige las herramientas. Para probarlo en local, ejecuta `npx tokenbook mcp --port 3100`.',
            'Introduce la URL del terminal en un cliente compatible con MCP por HTTP. Abre Contexto para IA → Servidor MCP en el editor. Copia una pregunta de «Qué preguntar» en el cliente. Los ejemplos dependen de las herramientas activadas.',
            'Abre un escenario en «Tareas del agente». El agente necesita acceso al proyecto local para ejecutar comandos y comparar cambios con Git.',
            'Para publicar, ejecuta `npx tokenbook build` y después `npx tokenbook start --port 8080` en un servidor con Node.js. Conserva allí la configuración y los archivos originales. Restringe el acceso si los datos son privados.',
          ],
        },
      ],
    },
    settings: {
      title: 'Ajustes y publicación',
      lead: 'Configura la documentación de tu equipo y elige qué publicar.',
      blocks: [
        {
          id: 'project',
          title: 'Nombre del sitio, idiomas y temas',
          text: [
            'En «General», indica el nombre, la descripción y los enlaces. En «Idiomas», elige el idioma predeterminado y activa los demás. Configura los temas en «Apariencia».',
            'Para añadir una traducción, descarga la plantilla, traduce los valores y sube el archivo. Conserva los nombres de las variables y el signo `#`. Ejemplo en inglés: `{count, plural, one {# token} other {# tokens}}`.',
          ],
        },
        {
          id: 'assistant',
          title: 'Asistente de IA',
          text: [
            'En «IA», conecta un modelo o cambia sus ajustes. Abre el chat en la esquina inferior derecha del editor.',
          ],
          related: {
            topic: 'ai',
            block: 'assistant',
            label: 'Conectar y utilizar el asistente',
          },
        },
        {
          id: 'generate',
          title: 'Guardar archivos de estilo',
          steps: [
            'Abre CSS y elige los formatos. Usa las pestañas para ver la vista previa de cada archivo.',
            'Indica las rutas relativas a `tokenbook.config.json`, por ejemplo `src/styles/tokens.swift` para SwiftUI y `src/styles/tokens.xml` para Android. Si dejas un campo vacío, se omitirá el archivo aunque aparezca una ruta de ejemplo.',
            'Pulsa «Guardar» en la página CSS para escribir los archivos. En Ajustes → Publicación solo se guardan los formatos y las rutas.',
          ],
        },
        {
          id: 'show',
          title: 'Elegir qué ven los visitantes',
          text: [
            'Elige las secciones de tokens y las páginas en «Publicación». Configura el menú y la ficha del token en «Apariencia». Guarda los ajustes y vuelve a compilar el sitio.',
          ],
        },
        {
          id: 'import',
          title: 'Importar variables de Figma',
          text: [
            'Define `FIGMA_TOKEN` con el permiso `file_variables:read` en `.env.local` junto a `tokenbook.config.json`. Reinicia `npx tokenbook dev`.',
            'En «Importación», introduce la URL o la clave del archivo de Figma. Guarda los ajustes y pulsa «Obtener de Figma». Si no tienes acceso a la API, sube un archivo JSON con las variables.',
          ],
        },
        {
          id: 'agents',
          title: 'Auditoría y contexto de IA',
          text: [
            'En «Auditoría», elige las comprobaciones y las carpetas que se analizarán. En «IA», elige los archivos de contexto, los datos que incluirás y las herramientas MCP que activarás.',
          ],
        },
        {
          id: 'save',
          title: 'Guardar cambios',
          text: [
            'Pulsa «Guardar». Si la validación falla, corrige el campo indicado e inténtalo de nuevo.',
            'Si el archivo ha cambiado, despliega «Comparar con el archivo». Pulsa «Restablecer» para descartar el borrador y cargar los ajustes del disco.',
            'Pulsa «Continuar con mis cambios» para aplicarlos a la última versión. Revisa las listas. Cada lista editada sustituirá por completo a la del archivo. Nada se escribe hasta que pulses «Guardar».',
            'Si no puedes comparar las versiones, copia el borrador, vuelve a abrir el formulario y aplica los cambios de nuevo.',
          ],
        },
        {
          id: 'build',
          title: 'Compilar y servir el sitio',
          text: [
            'Ejecuta `npx tokenbook build`. Sube el contenido de `tokenbook-static/` a un alojamiento estático. Para usar otra carpeta, configura `output` o pasa `--out`.',
            'Empieza con una carpeta vacía o con una que contenga las copias de contexto y `.tokenbook-context`. Las siguientes compilaciones conservan los archivos añadidos, como `CNAME`. Si una ruta entra en conflicto, mueve tu archivo y vuelve a intentarlo.',
            'Para la vista previa local, ejecuta `npx tokenbook start --host 127.0.0.1 --no-mcp`. Si usaste `--out` o `--base-path` al compilar, pasa las mismas opciones al iniciar el servidor.',
          ],
        },
        {
          id: 'github',
          title: 'GitHub Pages',
          steps: [
            'En un proyecto nuevo, ejecuta `npx tokenbook init --github`. El comando añade un flujo de trabajo y asigna a `basePath` el nombre de la carpeta. Si el proyecto ya tiene configuración, añade el flujo manualmente.',
            'Si la carpeta y el repositorio tienen nombres distintos, ajusta `basePath`. En GitHub, selecciona Settings → Pages → Source → GitHub Actions.',
            'El flujo comprueba los tokens en cada pull request y publica el sitio al enviar cambios a `main`.',
          ],
        },
        {
          id: 'hidden',
          title: 'Contenido oculto',
          text: [
            'En `dev` siguen visibles las secciones ocultas y las páginas integradas desactivadas. La compilación las excluye. Selecciona las páginas Markdown por separado en «Páginas». Para restringir el acceso, configúralo en el servidor.',
          ],
        },
        {
          id: 'versions',
          title: 'Versiones del sitio y registro de cambios',
          text: [
            'Compila cada versión en su propia carpeta, por ejemplo con `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Publícala en esa ruta y añade la URL en Ajustes → General → Versiones del sitio.',
            'Abre Registro de cambios → Copia de trabajo y pulsa «Cambiar versión». Indica una rama, etiqueta o commit de Git y pulsa «Comparar». Filtra por tema para ver los valores modificados y las nuevas infracciones de contraste. «Historial» muestra las entradas guardadas.',
            'En el móvil, abre «Filtros». Elige «Por referencia» para ver los tokens que heredaron un valor nuevo. Si la lista está vacía, pulsa «Restablecer filtros».',
            'En «Comparar componentes», elige un ejemplo, un ancho y un estado. Configura `playground` para activar el panel. El enlace conserva la revisión de Git y los ajustes de vista previa. Ábrelo en el mismo proyecto con los mismos archivos para repetir la comparación.',
          ],
        },
        {
          id: 'snapshots',
          title: 'Capturar vistas previas de componentes',
          text: [
            'Instala Playwright y Chromium. Copia el enlace del ejemplo y sustituye `URL` en `npx tokenbook snapshots "URL" --out shots-01` por ese enlace. Usa una carpeta nueva.',
          ],
        },
        {
          id: 'history',
          title: 'Registrar cambios y verificar la compilación',
          text: [
            'Los cambios del editor y las importaciones que modifican tokens del sitio crean entradas en `tokenbook-changes/`. Si editas los archivos a mano, ejecuta `npx tokenbook diff --git HEAD --record` antes del commit. Añade `--name 1.2.0` para dar nombre a la entrada.',
            'En CI, descarga la rama de destino del pull request. Para `origin/main`, ejecuta `npx tokenbook diff --git origin/main --impact --fail-on-new-warnings`. Sustituye `origin/main` si la rama de destino es otra. Las advertencias nuevas hacen que falle la comprobación.',
          ],
          related: {
            topic: 'tokens',
            block: 'check',
            label: 'Comprobar la compilación antes de publicar',
          },
        },
      ],
    },
  },
};
export default es;
