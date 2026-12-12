import type { Locale } from './core/types.ts';

// Тексты раздела «Помощь» (только `tokenbook dev`): отдельно от i18n.ts и i18n-edit.ts, чтобы не попадать в статичный сайт
// и в шаблон перевода. Есть русский и английский; другие языки показывают английский.
// Писать в инфостиле (см. AGENTS.md): коротко, по делу, без технических подробностей.

/** Темы помощи: якоря на одной странице, `/help#<id>`. */
export const HELP_TOPICS = ['start', 'tokens', 'rules', 'audit', 'ai', 'settings'] as const;
export type HelpTopicId = (typeof HELP_TOPICS)[number];

export interface HelpBlock {
  /** Якорь: на блок можно сослаться из любого места, `/help#audit-cvd`. */
  id: string;
  title: string;
  /** Абзацы; `код` в обратных кавычках. */
  text?: string[];
  /** Шаги по порядку. */
  steps?: string[];
  /** Список без порядка. */
  list?: string[];
  /** Пример файла или команды. */
  code?: string;
}

export interface HelpTopic {
  title: string;
  lead: string;
  blocks: HelpBlock[];
}

const dictionary = {
  ru: {
    title: 'Помощь',
    breadcrumbs: 'Вы здесь',
    topicsLabel: 'Темы помощи',
    link: 'Справка',
    openFull: 'Открыть в разделе «Помощь»',
    onThisPage: 'На этой странице',
    topics: {
      start: {
        title: 'Начало',
        lead: 'Запустите Tokenbook в папке проекта и выберите источник токенов.',
        blocks: [
          {
            id: 'run',
            title: 'Первый запуск',
            steps: [
              'Установите пакет в папке проекта командой `npm install tokenbook next react@19 react-dom@19`.',
              'Если в проекте ещё нет `tokenbook.config.json`, запустите `npx tokenbook init`. Откройте адрес из терминала и выберите язык и источник токенов. Для настройки в терминале добавьте `--terminal`.',
              'Если конфиг уже есть, выполните `npx tokenbook dev`. Откройте адрес из терминала. По умолчанию это `http://localhost:3000`.',
            ],
          },
          {
            id: 'folders',
            title: 'Где хранятся данные',
            list: [
              '`tokenbook.config.json` задаёт настройки и пути. Указывайте пути от папки с этим файлом.',
              '`tokens/` содержит исходные токены. В стартовом проекте файлы тем лежат в `tokens/themes/`.',
              '`rules/` хранит правила, `pages/` — страницы в Markdown, `tokenbook-changes/` — историю изменений.',
            ],
          },
          {
            id: 'result',
            title: 'Как найти токен',
            text: [
              'Введите имя, CSS-переменную или значение в поиске. Для цвета или размера без точного совпадения посмотрите ближайшие варианты.',
              'Откройте карточку, сравните значения по темам и скопируйте код. Стрелки ← и → открывают соседние карточки.',
            ],
          },
          {
            id: 'edit',
            title: 'Как опубликовать правки',
            text: [
              'В режиме `dev` редактор сохраняет изменения в файлах проекта. Проверьте их в Git.',
              'Выполните `npx tokenbook build` и загрузите содержимое `tokenbook-static/` на хостинг. На опубликованном сайте редактор недоступен.',
            ],
          },
        ],
      },
      tokens: {
        title: 'Токены',
        lead: 'Добавляйте токены в редакторе, подключайте JSON-файлы или импортируйте исходники.',
        blocks: [
          {
            id: 'manage',
            title: 'Как создать, изменить или удалить токен',
            text: [
              'На странице «Токены» нажмите «Создать токен». Укажите путь, например `space.card.gap`, тип, файл и значение.',
              'Для правки откройте карточку и нажмите «Редактировать». Базовое значение действует во всех темах, где у токена нет своего значения.',
              'Перед удалением замените ссылки на токен в других токенах, правилах и на страницах. Кнопка «Удалить токен» удаляет его из базовых файлов и тем.',
            ],
          },
          {
            id: 'format',
            title: 'Формат токенов',
            text: [
              'Используйте JSON по DTCG 2025.10. Запишите значение в `$value`. Укажите `$type` у токена или один раз для всей группы.',
            ],
            code: `{
  "color": {
    "$type": "color",
    "blue": {
      "600": {
        "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] }
      }
    }
  }
}`,
          },
          {
            id: 'where',
            title: 'Как подключить JSON',
            text: [
              'Откройте `tokenbook.config.json` и добавьте путь к файлу в `source`. Шаблон `tokens/*.json` подключает все JSON-файлы в папке `tokens/`, кроме вложенных папок.',
              'Файлы с переопределениями подключайте отдельно в `themes`. Проверьте результат командой `npx tokenbook check`.',
            ],
          },
          {
            id: 'refs',
            title: 'Как сослаться на другой токен',
            text: [
              'Укажите в `$value` путь в фигурных скобках, например `{color.blue.600}`. Если цвет меняется в тёмной теме, токен по ссылке тоже меняется.',
              'Чтобы взять одно поле значения, используйте `$ref` с JSON Pointer. Чтобы унаследовать группу, используйте `$extends`. Унаследованные значения меняйте в исходной группе.',
            ],
          },
          {
            id: 'themes',
            title: 'Как добавить тему',
            text: [
              'Создайте файл с теми же путями токенов, что в базовом наборе. Укажите только значения, которые меняются в этой теме.',
              'Откройте «Настройки → Оформление → Темы». Нажмите «Добавить тему», укажите имя и путь к файлу. Сохраните настройки и сравните значения в карточке токена.',
            ],
          },
          {
            id: 'foreign',
            title: 'Совместимость форматов',
            text: [
              'Tokenbook читает файлы Style Dictionary с `value` и `type`, а также значения вроде `#2563eb` и `16px`. Команда `check` проверяет соответствие DTCG и может сообщить об этих записях.',
              'Для плоских ключей вроде `button-primary-hover` задайте в конфиге `"nameSeparator": "-"`. На сайте токен попадёт в группу, а его CSS-переменная сохранит имя.',
            ],
          },
          {
            id: 'import',
            title: 'Как импортировать токены',
            steps: [
              'В «Настройках» откройте «Импорт». Выберите формат, загрузите файл или вставьте его содержимое. Нажмите «Показать результат». Для прямого импорта нажмите «Получить из Figma».',
              'Выберите папку и проверьте список файлов. Оставьте «Подключить к проекту» включённым, чтобы добавить файлы и темы в конфиг.',
              'Нажмите «Записать файлы». Tokenbook пропустит существующие файлы. Чтобы получить новую копию, выберите другую папку и отключите подключение к проекту.',
            ],
          },
          {
            id: 'check',
            title: 'Как проверить изменения',
            text: [
              'Запустите `npx tokenbook check`. В отчёте найдите путь к файлу и имя токена. Исправьте тип, значение или ссылку и повторите проверку.',
              'Перед отправкой изменений выполните `npx tokenbook build --check`. Команда проверит токены и контраст, затем соберёт сайт во временной папке. Текущая сборка сохранится.',
              'Добавьте `--strict` к любой из этих команд, чтобы предупреждения о токенах тоже останавливали проверку.',
            ],
          },
        ],
      },
      rules: {
        title: 'Правила',
        lead: 'В правилах объясняйте, какие токены брать для конкретных задач.',
        blocks: [
          {
            id: 'add',
            title: 'Как добавить правило',
            text: [
              'Откройте «Правила» или нужный раздел на странице «Токены». Нажмите «Добавить правило», выберите раздел, группу или токен, напишите текст и сохраните.',
              'Чтобы добавить правило вручную, создайте Markdown-файл в `rules/`.',
            ],
          },
          {
            id: 'names',
            title: 'Имя файла',
            list: [
              '`index.md` для общих правил на обзоре.',
              '`colors.md` для раздела с ID `colors`.',
              '`color.text.md` для группы или токена с таким ID.',
            ],
          },
          {
            id: 'write',
            title: 'Что написать в правиле',
            text: [
              'Укажите, где применять токен и чем его можно заменить. Вставьте `{color.fg.default}` в текст Markdown, чтобы читатель мог открыть карточку. Внутри блока кода ссылка останется текстом.',
            ],
            code: `## Можно

- Используйте {color.bg.default} вместе с {color.fg.default}.

## Нельзя

- Не подставляйте цвет из палитры напрямую.`,
          },
        ],
      },
      audit: {
        title: 'Аудит',
        lead: 'Проверьте контраст, шкалы и использование токенов в коде.',
        blocks: [
          {
            id: 'read',
            title: 'Как читать отчёт',
            list: [
              '«Нарушение» — контраст ниже порога. Исправьте пару цветов и повторите проверку.',
              '«Проверить» — посмотрите, как токен используется в интерфейсе. Если выбор осознанный, оставьте значение.',
              '«В порядке» — проверка не нашла проблем.',
            ],
          },
          {
            id: 'text',
            title: 'Контраст текста',
            text: [
              'Для уровня WCAG AA ориентируйтесь на 4.5:1 для обычного текста и 3:1 для крупного. Проверьте пару во всех темах.',
              'Tokenbook подбирает пары по именам токенов. Чтобы задать свои пары текста и фона, используйте `contrast` в конфиге.',
            ],
          },
          {
            id: 'nonText',
            title: 'Контраст границ и иконок',
            text: [
              'Проверьте, что цвет значимой границы, иконки или фокуса отличается от соседнего цвета минимум на 3:1. Посмотрите находку в той теме, где она отмечена.',
            ],
          },
          {
            id: 'apca',
            title: 'Как сравнить APCA и WCAG',
            text: [
              'Найдите пару текста и фона. Сравните оценку APCA с результатом WCAG и проверьте, для каких размеров шрифта подходит пара. Если оценки расходятся, посмотрите текст в реальном интерфейсе.',
            ],
          },
          {
            id: 'graph',
            title: 'Связи с палитрой',
            text: [
              'Посмотрите, какие цвета палитры используются через ссылки. Перед удалением цвета без ссылок проверьте, не используется ли он напрямую в коде.',
            ],
          },
          {
            id: 'cvd',
            title: 'Цвета статусов',
            text: [
              'Сравните цвета успеха, ошибки и предупреждения в симуляции дальтонизма. Если их трудно различить, добавьте подпись или значок в интерфейс.',
            ],
          },
          {
            id: 'scale',
            title: 'Шкалы цветов',
            text: [
              'Проверьте ступени, которые выбиваются из порядка по светлоте. Сравните также ступени с одинаковым номером в разных цветовых шкалах.',
            ],
          },
          {
            id: 'grid',
            title: 'Сетка и шрифт',
            text: [
              'Аудит отмечает размеры отступов вне сетки 4 px и мелкие размеры шрифта ниже 12 px. Сверьте находки с правилами вашей системы.',
            ],
          },
          {
            id: 'system',
            title: 'Состояния и темы',
            text: [
              'Проверьте пропуски в состояниях и совпадения цветов и теней между темами. Аудит также отмечает рамки фокуса тоньше 2 px и отсутствие варианта для уменьшенного движения.',
            ],
          },
          {
            id: 'usage',
            title: 'Как найти токены в коде',
            text: [
              'В «Настройках» откройте «Аудит → Использование в коде». Укажите папки относительно конфига и сохраните настройки. Для разовой проверки запустите `npx tokenbook usage ./src`.',
              'Отчёт показывает ссылки на CSS-переменные, цвета в HEX и размеры в пикселях, совпадающие с токенами. Перед удалением токена проверьте, попали ли в поиск все нужные папки.',
            ],
          },
          {
            id: 'cli',
            title: 'Проверка из терминала',
            text: [
              'Запустите `npx tokenbook audit`. При нарушениях контраста команда возвращает код 1. Для отчёта в JSON добавьте `--json`.',
            ],
          },
          {
            id: 'off',
            title: 'Как отключить проверку',
            text: [
              'Откройте «Настройки → Аудит → Проверки аудита». Выключите проверку и сохраните настройки. Команда `npx tokenbook audit` тоже пропустит её.',
            ],
          },
        ],
      },
      ai: {
        title: 'Для ИИ',
        lead: 'Передайте помощнику ссылки на токены и правила или подключите его через MCP.',
        blocks: [
          {
            id: 'files',
            title: 'Файлы для ИИ',
            list: [
              '`llms.txt` — краткий обзор и ссылки.',
              '`llms-full.txt` — подробный контекст в одном файле.',
              '`tokens.md` — токены в Markdown. `tokens.json` — данные для программ.',
              '`DESIGN.md` — краткое описание дизайн-системы.',
            ],
          },
          {
            id: 'update',
            title: 'Как обновить копии файлов',
            text: [
              'Редактор обновляет копии после сохранения токенов, правил, настроек и импорта. По умолчанию они лежат в папке сборки. Измените путь на странице «Контекст для ИИ» или на вкладке «Для ИИ» в настройках.',
              'Если появилось предупреждение, правки уже сохранены. Проверьте путь и права на запись. Сохраните ручные правки отдельно, затем нажмите «Обновить копии». Кнопка перезаписывает выбранные файлы.',
              'Для разовой выгрузки в другую папку выполните `npx tokenbook context --out docs-context`.',
            ],
          },
          {
            id: 'mcp',
            title: 'Как подключить MCP',
            steps: [
              'Откройте «Настройки → Для ИИ → MCP-сервер». Включите сервер и выберите инструменты. Для локальной проверки запустите `npx tokenbook mcp --port 3100`.',
              'В клиенте с поддержкой MCP по HTTP укажите адрес из терминала. Попросите помощника найти токен по цвету или сравнить контраст в двух темах.',
              'Для публикации выполните `npx tokenbook build`, затем `npx tokenbook start --port 8080` на сервере с Node.js. Оставьте на сервере конфиг и исходники. Если данные закрытые, ограничьте доступ на хостинге.',
            ],
          },
        ],
      },
      settings: {
        title: 'Настройки и публикация',
        lead: 'Настройте документацию для команды и выберите, что опубликовать.',
        blocks: [
          {
            id: 'project',
            title: 'Название, языки и темы',
            text: [
              'На вкладке «Основное» укажите название, описание и ссылки. В разделе «Языки» выберите основной язык и включите дополнительные. На вкладке «Оформление» настройте темы.',
              'Для своего перевода скачайте шаблон, переведите значения и загрузите файл. Сохраните имена переменных и знак `#`. Для русского используйте формы `{count, plural, one {# токен} few {# токена} many {# токенов} other {# токена}}`.',
            ],
          },
          {
            id: 'generate',
            title: 'Как сохранить файлы стилей',
            steps: [
              'На странице «CSS» выберите форматы. На вкладках можно посмотреть содержимое файлов.',
              'Укажите путь от папки с `tokenbook.config.json`, например `styles/tokens.css`. Для просмотра без записи оставьте путь пустым.',
              'Нажмите «Сохранить» на странице «CSS», чтобы записать файлы. На вкладке «Публикация» в настройках сохраняются только форматы и пути.',
            ],
          },
          {
            id: 'show',
            title: 'Что увидят посетители',
            text: [
              'На вкладке «Публикация» выберите разделы токенов и страницы. На вкладке «Оформление» настройте меню и карточку токена. Сохраните настройки и соберите сайт заново.',
            ],
          },
          {
            id: 'import',
            title: 'Как получить переменные из Figma',
            text: [
              'Добавьте `FIGMA_TOKEN` с правом `file_variables:read` в `.env.local` рядом с `tokenbook.config.json`. Перезапустите `npx tokenbook dev`.',
              'На вкладке «Импорт» укажите адрес или ключ файла Figma. Сохраните настройки и нажмите «Получить из Figma». Если у вас нет доступа к API, загрузите JSON с переменными.',
            ],
          },
          {
            id: 'agents',
            title: 'Аудит и контекст для ИИ',
            text: [
              'На вкладке «Аудит» выберите проверки и укажите папки с кодом. На вкладке «Для ИИ» выберите файлы контекста, их содержимое и инструменты MCP.',
            ],
          },
          {
            id: 'save',
            title: 'Как сохранить изменения',
            text: [
              'Нажмите «Сохранить». Если проверка нашла ошибку, исправьте указанное поле и повторите попытку.',
              'Если файл изменился, пока вы его редактировали, Tokenbook отклонит сохранение. Скопируйте черновик, откройте форму заново и перенесите правки в актуальную версию.',
            ],
          },
          {
            id: 'build',
            title: 'Как собрать и запустить сайт',
            text: [
              'Запустите `npx tokenbook build`. Загрузите содержимое `tokenbook-static/` на статический хостинг. Для другой папки задайте `output` или передайте `--out`.',
              'Для первой сборки выберите пустую папку или папку с копиями контекста и файлом `.tokenbook-context`. При повторной сборке Tokenbook сохранит добавленные вручную файлы, например `CNAME`. Если пути совпали, перенесите свой файл и повторите сборку.',
              'Для локального просмотра запустите `npx tokenbook start --host 127.0.0.1 --no-mcp`. Если при сборке указали `--out` или `--base-path`, повторите их при запуске.',
            ],
          },
          {
            id: 'github',
            title: 'GitHub Pages',
            steps: [
              'При создании проекта запустите `npx tokenbook init --github`. Команда добавит workflow и задаст `basePath` по имени папки. Для проекта с готовым конфигом добавьте workflow вручную.',
              'Если имя папки отличается от имени репозитория, уточните `basePath`. На GitHub выберите Settings → Pages → Source → GitHub Actions.',
              'Workflow проверяет токены в pull request и публикует сайт при отправке изменений в `main`.',
            ],
          },
          {
            id: 'hidden',
            title: 'Скрытые материалы',
            text: [
              'В режиме `dev` видны скрытые разделы и отключённые встроенные страницы. В сборку они не попадут. Список Markdown-страниц задайте отдельно в разделе «Страницы». Ограничить доступ к сайту можно на хостинге.',
            ],
          },
          {
            id: 'versions',
            title: 'Версии сайта и журнал изменений',
            text: [
              'Для каждой версии соберите сайт в свою папку. Например, `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Разместите сборку по этому адресу и добавьте ссылку в «Настройки → Основное → Версии сайта».',
              'Правка токенов в редакторе и импорт, изменивший токены сайта, добавляют записи в `tokenbook-changes/`. Для ручных изменений запустите `npx tokenbook diff --git HEAD --record` до коммита. Чтобы назвать запись, добавьте `--name 1.2.0`.',
            ],
          },
        ],
      },
    } satisfies Record<HelpTopicId, HelpTopic>,
  },
  en: {
    title: 'Help',
    breadcrumbs: 'You are here',
    topicsLabel: 'Help topics',
    link: 'Help',
    openFull: 'Open in Help',
    onThisPage: 'On this page',
    topics: {
      start: {
        title: 'Start',
        lead: 'Run Tokenbook in your project folder and choose a token source.',
        blocks: [
          {
            id: 'run',
            title: 'First run',
            steps: [
              'Install the package in your project with `npm install tokenbook next react@19 react-dom@19`.',
              'If the project has no `tokenbook.config.json` yet, run `npx tokenbook init`. Open the URL printed in the terminal and choose a language and token source. Add `--terminal` to answer the questions in the terminal.',
              'If you already have a configuration, run `npx tokenbook dev`. Open the URL printed in the terminal. The default is `http://localhost:3000`.',
            ],
          },
          {
            id: 'folders',
            title: 'Project files',
            list: [
              '`tokenbook.config.json` stores the settings and file paths. Enter paths relative to its directory.',
              '`tokens/` contains the source tokens. The starter project puts theme files in `tokens/themes/`.',
              'Use `rules/` for guidelines, `pages/` for Markdown pages, and `tokenbook-changes/` for the changelog.',
            ],
          },
          {
            id: 'result',
            title: 'Find a token',
            text: [
              'Search for a name, CSS variable, or value. If a color or size has no exact match, check the closest results.',
              'Open a card to compare themes and copy code. Use ← and → to browse adjacent cards.',
            ],
          },
          {
            id: 'edit',
            title: 'Publish your changes',
            text: [
              'In `dev`, the editor saves changes to project files. Review them in Git.',
              'Run `npx tokenbook build` and upload the contents of `tokenbook-static/` to your host. The published site is read-only.',
            ],
          },
        ],
      },
      tokens: {
        title: 'Tokens',
        lead: 'Add tokens in the editor, connect JSON files, or import from another format.',
        blocks: [
          {
            id: 'manage',
            title: 'Create, edit, or delete a token',
            text: [
              'On the Tokens page, select Create token. Enter a path such as `space.card.gap`, then choose a type, file, and value.',
              'Open a card and select Edit. The base value applies to every theme without an override.',
              'Replace references in other tokens, guidelines, and pages before deleting a token. Delete token removes it from both base and theme files.',
            ],
          },
          {
            id: 'format',
            title: 'Token format',
            text: [
              'Use DTCG 2025.10 JSON. Put the value in `$value`. Set `$type` on a token or once for the whole group.',
            ],
            code: `{
  "color": {
    "$type": "color",
    "blue": {
      "600": {
        "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] }
      }
    }
  }
}`,
          },
          {
            id: 'where',
            title: 'Connect JSON files',
            text: [
              'Add the file path to `source` in `tokenbook.config.json`. The pattern `tokens/*.json` includes JSON files directly inside `tokens/` and skips subdirectories.',
              'Add overrides separately under `themes`. Run `npx tokenbook check` to validate the result.',
            ],
          },
          {
            id: 'refs',
            title: 'Reference another token',
            text: [
              'Set `$value` to a path in braces, such as `{color.blue.600}`. If the color changes in the dark theme, the referencing token changes too.',
              'Use `$ref` with a JSON Pointer to read a field within a value. Use `$extends` to inherit a group. Edit inherited values in the source group.',
            ],
          },
          {
            id: 'themes',
            title: 'Add a theme',
            text: [
              'Use the same token paths as in the base set. Include only values that change in this theme.',
              'Go to Settings → Appearance → Themes. Select Add theme, enter the name and file path, and save. Compare the values in a token card.',
            ],
          },
          {
            id: 'foreign',
            title: 'Format compatibility',
            text: [
              'Tokenbook reads Style Dictionary files with `value` and `type` and values such as `#2563eb` and `16px`. The `check` command validates against DTCG and can flag these entries.',
              'For flat keys such as `button-primary-hover`, set `"nameSeparator": "-"` in the config. The site groups the token and keeps its CSS variable name.',
            ],
          },
          {
            id: 'import',
            title: 'Import tokens',
            steps: [
              'Go to Settings → Import. Choose a format, upload a file or paste its contents, and select Preview import. To import directly from Figma, select Get from Figma.',
              'Choose a folder and review the file list. Leave Add to project on to include the new files and themes in the configuration.',
              'Select Write files. Tokenbook skips existing files. To export a separate copy, choose a different folder and turn off Add to project.',
            ],
          },
          {
            id: 'check',
            title: 'Validate changes',
            text: [
              'Run `npx tokenbook check`. Find the file and token in the report. Correct the type, value, or reference and run the check again.',
              'Before pushing, run `npx tokenbook build --check` to validate tokens, check contrast, and test the build in a temporary directory. The current build stays in place.',
              'Add `--strict` to either command to fail on token validation warnings too.',
            ],
          },
        ],
      },
      rules: {
        title: 'Rules',
        lead: 'Use rules to explain which tokens to use for specific tasks.',
        blocks: [
          {
            id: 'add',
            title: 'Add a rule',
            text: [
              'Open Guidelines or a section on the Tokens page. Select Add rule, choose a section, group, or token, write the rule, and save.',
              'To add a rule by hand, create a Markdown file in `rules/`.',
            ],
          },
          {
            id: 'names',
            title: 'File names',
            list: [
              '`index.md` for shared rules on the overview.',
              '`colors.md` for the section with ID `colors`.',
              '`color.text.md` for a group or token with that ID.',
            ],
          },
          {
            id: 'write',
            title: 'Write a rule',
            text: [
              'Explain when to use the token and what to use instead. Include `{color.fg.default}` in Markdown to link to the card. References inside code blocks remain plain text.',
            ],
            code: `## Do

- Use {color.bg.default} with {color.fg.default}.

## Don't

- Avoid using palette colors directly.`,
          },
        ],
      },
      audit: {
        title: 'Audit',
        lead: 'Check contrast, scales, and token usage in code.',
        blocks: [
          {
            id: 'read',
            title: 'Read the report',
            list: [
              'Violation means the contrast is below the threshold. Adjust the colors and run the check again.',
              'Review means you should check how the token is used in the interface. Keep the value if it serves its purpose.',
              'Passed means the check found no issues.',
            ],
          },
          {
            id: 'text',
            title: 'Text contrast',
            text: [
              'For WCAG AA, look for 4.5:1 for regular text and 3:1 for large text. Check the pair in each theme.',
              'Tokenbook finds pairs by token name. To choose your own text and background pairs, set `contrast` in the config.',
            ],
          },
          {
            id: 'nonText',
            title: 'Border and icon contrast',
            text: [
              'Check that an essential border, icon, or focus indicator has at least 3:1 contrast against the adjacent color. Review the finding in the theme where it was flagged.',
            ],
          },
          {
            id: 'apca',
            title: 'Compare APCA and WCAG',
            text: [
              'Find the text and background pair. Compare APCA with WCAG and check which font sizes suit the pair. If the results differ, inspect the text in the actual interface.',
            ],
          },
          {
            id: 'graph',
            title: 'Palette references',
            text: [
              'See which palette colors are referenced by other tokens. Before removing a color with no references, check whether code uses it directly.',
            ],
          },
          {
            id: 'cvd',
            title: 'Status colors',
            text: [
              'Compare success, error, and warning colors in the color vision simulations. If they are hard to tell apart, add a label or icon in the interface.',
            ],
          },
          {
            id: 'scale',
            title: 'Color scales',
            text: [
              'Review steps that break the lightness order. Also compare steps with the same number across color scales.',
            ],
          },
          {
            id: 'grid',
            title: 'Spacing and type',
            text: [
              'The audit flags spacing values off a 4 px grid and font sizes below 12 px. Compare the findings with your system’s rules.',
            ],
          },
          {
            id: 'system',
            title: 'States and themes',
            text: [
              'Review missing states and colors or shadows that stay the same across themes. The audit also flags focus rings under 2 px and missing reduced-motion variants.',
            ],
          },
          {
            id: 'usage',
            title: 'Find tokens in code',
            text: [
              'Go to Settings → Audit → Usage in code. Enter folders relative to the configuration file and save. For a one-time scan, run `npx tokenbook usage ./src`.',
              'The report shows CSS variable references, hex colors, and pixel sizes that match tokens. Before removing a token, check that the scan included all relevant folders.',
            ],
          },
          {
            id: 'cli',
            title: 'Run the audit from the terminal',
            text: [
              'Run `npx tokenbook audit`. The command exits with code 1 on contrast violations. Add `--json` for JSON output.',
            ],
          },
          {
            id: 'off',
            title: 'Turn off a check',
            text: [
              'Go to Settings → Audit → Audit checks. Turn off the check and save. The `npx tokenbook audit` command will skip it too.',
            ],
          },
        ],
      },
      ai: {
        title: 'For AI',
        lead: 'Give your assistant links to tokens and rules or connect it over MCP.',
        blocks: [
          {
            id: 'files',
            title: 'AI context files',
            list: [
              '`llms.txt` contains an overview and links.',
              '`llms-full.txt` puts detailed context in one file.',
              '`tokens.md` lists tokens in Markdown. `tokens.json` provides structured data.',
              '`DESIGN.md` summarizes the design system.',
            ],
          },
          {
            id: 'update',
            title: 'Update file copies',
            text: [
              'The editor updates copies when you save tokens, guidelines, settings, or an import. By default, copies go in the build directory. Change the path on the AI context page or in Settings → AI.',
              'If a warning appears, your edits are already saved. Check the path and write permissions. Back up any manual edits before selecting Update copies. This replaces the selected files.',
              'For a one-time export to another directory, run `npx tokenbook context --out docs-context`.',
            ],
          },
          {
            id: 'mcp',
            title: 'Connect an MCP client',
            steps: [
              'Go to Settings → AI → MCP server. Enable the server and choose the tools. Run `npx tokenbook mcp --port 3100` for a local test.',
              'Enter the URL from the terminal in a client that supports MCP over HTTP. Ask the assistant to find a token by color or compare contrast across themes.',
              'To publish, run `npx tokenbook build`, then `npx tokenbook start --port 8080` on a Node.js host. Keep the config and source files on the server. Restrict access on your host if the data is private.',
            ],
          },
        ],
      },
      settings: {
        title: 'Settings and publishing',
        lead: 'Configure the documentation for your team and choose what to publish.',
        blocks: [
          {
            id: 'project',
            title: 'Site name, languages, and themes',
            text: [
              'On the General tab, enter a name, description, and links. In Languages, choose the default language and enable additional languages. Set up themes on the Appearance tab.',
              'For a custom translation, download the template, translate the values, and upload the file. Keep variable names and `#` intact. For English, use `{count, plural, one {# token} other {# tokens}}`.',
            ],
          },
          {
            id: 'generate',
            title: 'Save style files',
            steps: [
              'Open CSS and select the formats you need. Use the tabs to preview each file.',
              'Enter a path relative to `tokenbook.config.json`, such as `styles/tokens.css`. Leave the path empty for preview only.',
              'Select Save on the CSS page to write the files. Settings → Publishing only saves the formats and paths.',
            ],
          },
          {
            id: 'show',
            title: 'Choose what visitors see',
            text: [
              'Choose token sections and pages on the Publishing tab. Configure the menu and token card on the Appearance tab. Save the settings and rebuild the site.',
            ],
          },
          {
            id: 'import',
            title: 'Import Figma variables',
            text: [
              'Set `FIGMA_TOKEN` with the `file_variables:read` scope in `.env.local` next to `tokenbook.config.json`. Restart `npx tokenbook dev`.',
              'On the Import tab, enter the Figma file URL or key. Save the settings and select Get from Figma. If you cannot access the API, upload a variables JSON file.',
            ],
          },
          {
            id: 'agents',
            title: 'Audit and AI context',
            text: [
              'On the Audit tab, choose checks and folders to scan. On the AI tab, choose context files, the data to include, and the MCP tools to enable.',
            ],
          },
          {
            id: 'save',
            title: 'Save changes',
            text: [
              'Select Save. If validation fails, correct the field named in the message and try again.',
              'If the file changed while you were editing, Tokenbook rejects the save. Copy your draft, reopen the form, and apply your changes to the latest version.',
            ],
          },
          {
            id: 'build',
            title: 'Build and serve the site',
            text: [
              'Run `npx tokenbook build`. Upload the contents of `tokenbook-static/` to a static host. To choose another directory, set `output` or pass `--out`.',
              'Start with an empty directory or one containing context copies and `.tokenbook-context`. Rebuilds preserve files you added, such as `CNAME`. If a path conflicts with the build, move your file and try again.',
              'To preview locally, run `npx tokenbook start --host 127.0.0.1 --no-mcp`. If you built with `--out` or `--base-path`, pass the same options when starting the server.',
            ],
          },
          {
            id: 'github',
            title: 'GitHub Pages',
            steps: [
              'For a new project, run `npx tokenbook init --github`. It adds a workflow and sets `basePath` to the folder name. If the project already has a config, add the workflow manually.',
              'If the folder name differs from the repository name, adjust `basePath`. On GitHub, choose Settings → Pages → Source → GitHub Actions.',
              'The workflow checks tokens on pull requests and publishes the site on pushes to `main`.',
            ],
          },
          {
            id: 'hidden',
            title: 'Hidden content',
            text: [
              'In `dev`, you can still see hidden sections and disabled built-in pages. The build excludes them. Choose Markdown pages separately under Pages. To limit who can visit the site, configure access on your host.',
            ],
          },
          {
            id: 'versions',
            title: 'Site versions and the changelog',
            text: [
              'Build each version into its own directory. For example, run `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Host the build at that path and add its URL under Settings → General → Site versions.',
              'Editor changes and imports that change site tokens add entries to `tokenbook-changes/`. For changes made by hand, run `npx tokenbook diff --git HEAD --record` before committing. Add `--name 1.2.0` to name the entry.',
            ],
          },
        ],
      },
    } satisfies Record<HelpTopicId, HelpTopic>,
  },
};

export type HelpMessages = (typeof dictionary)['en'];

/** Русский — для `ru`, английский — для остальных языков. */
export const getHelpMessages = (locale: Locale): HelpMessages =>
  (locale === 'ru' ? dictionary.ru : dictionary.en) as HelpMessages;

/** Якорь блока на общей странице помощи: тема и блок, `audit-cvd`. У разных тем бывают блоки с одним id. */
export const helpAnchor = (topic: HelpTopicId, block: string) => `${topic}-${block}`;

/** Адрес блока помощи: `helpPath('audit', 'cvd')` → `help#audit-cvd`, тема целиком — `help#audit`. */
export const helpPath = (topic?: HelpTopicId, block?: string) =>
  topic ? `help#${block ? helpAnchor(topic, block) : topic}` : 'help';
