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
              'Если пакет ещё не установлен, запустите `npm install tokenbook next react react-dom`.',
              'В терминале из папки проекта запустите `npx tokenbook init`. В мастере задайте название и язык, затем выберите источник токенов.',
              'Для следующих запусков используйте `npx tokenbook dev`. Откройте адрес из терминала. По умолчанию это `http://localhost:3000`.',
            ],
          },
          {
            id: 'folders',
            title: 'Файлы проекта',
            list: [
              '`tokenbook.config.json` хранит настройки и пути к файлам.',
              '`tokens/` по умолчанию содержит JSON с токенами.',
              '`rules/` по умолчанию содержит правила в Markdown.',
            ],
          },
          {
            id: 'result',
            title: 'Документация проекта',
            text: [
              'Откройте «Токены» и выберите токен. В карточке есть значения по темам, имя для CSS и ссылки на связанные токены.',
            ],
          },
          {
            id: 'edit',
            title: 'Локальная правка',
            text: [
              'Чтобы изменить токены, правила или настройки, запустите `tokenbook dev`. В статической сборке доступны только опубликованные материалы.',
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
            title: 'Создание, правка и удаление',
            text: [
              'На странице «Токены» нажмите «Создать токен». Укажите путь, например `space.card.gap`, тип, файл и значение.',
              'Чтобы изменить или удалить токен, откройте его карточку и нажмите «Редактировать». Удаление убирает определения из базовых файлов и тем. Сначала замените ссылки на токен, в том числе в правилах и на страницах.',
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
            title: 'Подключение файлов',
            text: [
              'Положите базовый файл по пути из `source` в `tokenbook.config.json`. Стартовый конфиг ищет `tokens/*.json`. Если файл лежит в другом месте, добавьте его путь или шаблон в `source` и обновите страницу.',
            ],
          },
          {
            id: 'refs',
            title: 'Ссылки на токены',
            text: [
              'Чтобы взять значение другого токена, укажите его путь в фигурных скобках, например `{color.blue.600}`. Tokenbook разрешает ссылки отдельно для каждой темы. Унаследованное значение меняйте в исходной группе.',
            ],
          },
          {
            id: 'themes',
            title: 'Темы',
            text: [
              'Создайте файл темы с переопределениями. Используйте те же пути токенов, что в базовых файлах. Токены без переопределений сохраняют базовые значения.',
              'Подключите файл в «Настройки → Темы». Если тем несколько, в меню появится переключатель.',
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
            title: 'Импорт токенов',
            steps: [
              'Откройте «Настройки → Импорт». Выберите формат, загрузите файл или вставьте его содержимое и нажмите «Показать результат». Для подключённой Figma нажмите «Получить из Figma».',
              'Выберите папку. Чтобы новые файлы и темы появились на сайте, оставьте включённым «Подключить в конфиге».',
              'Проверьте список и нажмите «Записать файлы». Если файл с таким именем уже есть, Tokenbook его пропустит. Чтобы выгрузить новую копию отдельно от текущих токенов, выберите другую папку и выключите подключение.',
            ],
          },
          {
            id: 'check',
            title: 'Проверка токенов',
            text: [
              'Запустите `npx tokenbook check`, чтобы найти неверные типы, значения и ссылки. Используйте путь к файлу и имя токена из отчёта, чтобы найти ошибку.',
              'Добавьте `--strict`, если в CI нужно останавливать проверку и при предупреждениях.',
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
            title: 'Добавление правила',
            text: [
              'Нажмите «Добавить правило» на странице «Правила» или в нужном разделе страницы «Токены». Выберите, к чему относится правило, напишите текст и сохраните его.',
              'Если удобнее работать с файлами, добавьте Markdown в папку `rules/`.',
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
            title: 'Текст правила',
            text: [
              'Опишите действие и дайте пример. Используйте списки Markdown и ссылки вида `{color.fg.default}` для перехода к карточке токена.',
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
            title: 'Статусы проверок',
            list: [
              '«Нарушение» — пара цветов не проходит проверку контраста. Исправьте значение и проверьте снова.',
              '«Проверить» — найдена возможная проблема. Оцените её в интерфейсе.',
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
            title: 'APCA',
            text: [
              'APCA дополняет отчёт о контрасте текста. Раскройте «Для какого размера текста годится каждая пара», чтобы посмотреть ориентиры по размеру и насыщенности шрифта.',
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
            title: 'Использование в коде',
            text: [
              'Укажите папки с кодом в блоке «Использование в коде» или в одноимённом разделе настроек. В отчёте будут CSS-переменные токенов, цвета в коде и размеры, совпадающие с токенами.',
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
            title: 'Отключение проверки',
            text: [
              'Откройте «Настройки → Проверки аудита», выключите нужную проверку и сохраните настройки. Изменение действует и для `tokenbook audit`.',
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
            title: 'Обновление копий',
            text: [
              'На странице «Контекст для ИИ» нажмите «Обновить копии». Чтобы выгрузить файлы в отдельную папку из терминала, запустите `npx tokenbook context --out docs-context`.',
              'Для автообновления укажите вложенную папку, например `docs-context`. Включите «Обновлять копии после каждой правки» в «Настройки → Контекст для ИИ».',
              'Если появилось предупреждение, правки уже сохранены. Проверьте путь и права на запись, затем нажмите «Обновить копии» ещё раз.',
            ],
          },
          {
            id: 'mcp',
            title: 'Подключение по MCP',
            steps: [
              'Включите сервер в «Настройки → MCP-сервер». Для локальной проверки запустите `npx tokenbook mcp --port 3100`.',
              'Для публикации выполните `npx tokenbook build`, затем запустите `npx tokenbook start --port 8080` на хостинге с Node.js.',
              'Скопируйте адрес MCP из терминала или со страницы «Контекст для ИИ». Укажите публичный адрес сервера в клиенте с поддержкой MCP по HTTP.',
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
            title: 'Проект, языки и темы',
            text: [
              'В блоке «Проект» задайте название, описание, логотип и ссылки. В «Темах» подключите файлы с переопределениями. В «Файлах стилей» выберите форматы и пути для выгрузки.',
              'В «Языках» выберите язык по умолчанию и включите дополнительные. Для своего перевода скачайте шаблон, переведите текст и загрузите файл.',
              'Сохраните имена переменных и знак `#`. Укажите формы для своего языка, например `{count, plural, one {# токен} few {# токена} many {# токенов} other {# токена}}` для русского.',
            ],
          },
          {
            id: 'show',
            title: 'Видимость на сайте',
            text: [
              'Используйте блоки «Разделы токенов», «Страницы», «Карточка токена» и «Элементы сайта», чтобы настроить, что увидят посетители. Сохраните настройки и соберите сайт заново.',
            ],
          },
          {
            id: 'import',
            title: 'Импорт',
            text: [
              'Для импорта через API задайте `FIGMA_TOKEN` с правом `file_variables:read` в `.env.local` рядом с конфигом. Перезапустите `dev`. В блоке «Импорт» сохраните адрес или ключ файла и нажмите «Получить из Figma». Если API недоступен, импортируйте JSON переменных.',
            ],
          },
          {
            id: 'agents',
            title: 'Код и ИИ',
            text: [
              'В «Использовании в коде» укажите папки для аудита. В «Контексте для ИИ» выберите файлы и их содержимое. В «MCP-сервере» настройте доступные инструменты.',
            ],
          },
          {
            id: 'save',
            title: 'Сохранение правок',
            text: [
              'Нажмите «Сохранить». Если настройки не прошли проверку, исправьте причину из сообщения и попробуйте снова.',
              'Если токен, правило или настройки изменились, пока форма была открыта, сохранение отклонится. Скопируйте свои правки и откройте форму заново.',
            ],
          },
          {
            id: 'build',
            title: 'Сборка сайта',
            text: [
              'Запустите `npx tokenbook build` и загрузите папку сборки на статический хостинг. По умолчанию это `tokenbook-static/`. Другую папку задайте через `output` или `--out`. Для первой сборки нужна новая или пустая папка.',
              'При повторной сборке Tokenbook сохраняет ручные файлы, например `CNAME`. Если ручной файл занимает путь нового файла сборки, перенесите его и повторите сборку.',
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
              'Скрытые разделы токенов и отключённые встроенные страницы доступны в dev. Статическая сборка их исключает. Список Markdown-страниц задаётся отдельно в блоке «Страницы».',
            ],
          },
          {
            id: 'versions',
            title: 'Версии сайта и журнал изменений',
            text: [
              'Для каждой версии соберите сайт в свою папку. Например, `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Разместите сборку по этому адресу и добавьте ссылку в «Настройки → Версии сайта».',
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
              'If the package is missing, run `npm install tokenbook next react react-dom`.',
              'Run `npx tokenbook init` from your project folder. Enter a name, choose a language, and select a token source in the setup wizard.',
              'Use `npx tokenbook dev` for later runs. Open the address shown in the terminal. The default is `http://localhost:3000`.',
            ],
          },
          {
            id: 'folders',
            title: 'Project files',
            list: [
              '`tokenbook.config.json` stores settings and file paths.',
              '`tokens/` is the default folder for token JSON files.',
              '`rules/` is the default folder for Markdown rules.',
            ],
          },
          {
            id: 'result',
            title: 'Project documentation',
            text: [
              'Open Tokens and choose a token. Its card shows the value for each theme, the CSS name, and references to other tokens.',
            ],
          },
          {
            id: 'edit',
            title: 'Local editing',
            text: [
              'Run `tokenbook dev` to edit tokens, rules, or settings. The static build contains the published documentation.',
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
              'On the Tokens page, select Create token. Enter a path such as `space.card.gap`, then choose the type, file, and value.',
              'To change or delete a token, open its card and select Edit. Deletion removes definitions from base and theme files. Replace references to the token first, including those in rules and pages.',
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
            title: 'Connect token files',
            text: [
              'Put the base file at a path matched by `source` in `tokenbook.config.json`. The starter config scans `tokens/*.json`. If a file is elsewhere, add its path or pattern to `source` and refresh the page.',
            ],
          },
          {
            id: 'refs',
            title: 'Token references',
            text: [
              'To use another token’s value, put its path in braces, for example `{color.blue.600}`. Tokenbook resolves references for each theme. Edit an inherited value in its source group.',
            ],
          },
          {
            id: 'themes',
            title: 'Themes',
            text: [
              'Create a theme file with overrides. Use the same token paths as in the base files. Tokens without overrides keep their base values.',
              'Connect the file under Settings → Themes. When there is more than one theme, the site shows a switcher.',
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
              'Open Settings → Import. Choose a format, upload a file or paste its contents, and select Show the result. If Figma is connected, select Get from Figma.',
              'Choose a folder. To show the new files and themes on the site, leave Connect in the config enabled.',
              'Review the list and select Write files. Tokenbook skips files that already exist. To export a new copy separately from the current tokens, choose another folder and turn off Connect in the config.',
            ],
          },
          {
            id: 'check',
            title: 'Validate tokens',
            text: [
              'Run `npx tokenbook check` to find invalid types, values, and references. Use the file path and token name in the report to locate the issue.',
              'Add `--strict` to make warnings fail the check in CI.',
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
              'Select Add rule on the Guidelines page or in the relevant section of the Tokens page. Choose a target, write the rule, and save it.',
              'To work with files, add a Markdown file to `rules/`.',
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
            title: 'Rule text',
            text: [
              'Describe the action and give an example. Use Markdown lists and references such as `{color.fg.default}` to link to a token card.',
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
            title: 'Check statuses',
            list: [
              'Violation means a color pair failed a contrast check. Update the value and check again.',
              'Review means a possible issue. Check it in the interface.',
              'Fine means the check found no issues.',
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
            title: 'APCA',
            text: [
              'APCA adds guidance to the text contrast report. Open “Which text size each pair is good for” for guidance on font size and weight.',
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
            title: 'Usage in code',
            text: [
              'Set the code folders in the Usage in code block or in Settings → Usage in code. The report lists token CSS variables, hard-coded colors, and hard-coded sizes that match tokens.',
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
              'Open Settings → Audit checks, switch off the check, and save. This also applies to `tokenbook audit`.',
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
            title: 'Update context copies',
            text: [
              'On the AI context page, select Update copies. To export files to a separate folder from the terminal, run `npx tokenbook context --out docs-context`.',
              'To update copies automatically, set a subfolder such as `docs-context`. Turn on Update the copies after every edit in Settings → AI context.',
              'If you see a warning, your edits are saved. Check the folder path and write permissions, then select Update copies again.',
            ],
          },
          {
            id: 'mcp',
            title: 'Connect over MCP',
            steps: [
              'Enable the server in Settings → MCP server. To test it locally, run `npx tokenbook mcp --port 3100`.',
              'To publish it, run `npx tokenbook build`, then run `npx tokenbook start --port 8080` on a Node.js host.',
              'Get the MCP URL from the terminal or the AI context page. Enter the public server URL in a client that supports MCP over HTTP.',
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
            title: 'Project, languages, and themes',
            text: [
              'Set the name, description, logo, and links under Project. Connect override files under Themes. Select export formats and paths under Style files.',
              'Under Languages, choose the default language and enable others. To add a translation, download the template, translate the text, and upload the file.',
              'Keep variable names and the `#` sign. Supply the plural forms for your language, for example `{count, plural, one {# token} other {# tokens}}` for English.',
            ],
          },
          {
            id: 'show',
            title: 'Site visibility',
            text: [
              'Use Token sections, Pages, Token card, and Site elements to choose what visitors see. Save the settings and rebuild the site.',
            ],
          },
          {
            id: 'import',
            title: 'Import',
            text: [
              'To import over the API, set `FIGMA_TOKEN` with the `file_variables:read` scope in `.env.local` next to the config. Restart `dev`. Under Import, save the file URL or key and select Get from Figma. If the API is unavailable, import the variables JSON.',
            ],
          },
          {
            id: 'agents',
            title: 'Code and AI',
            text: [
              'Set the audit folders under Usage in code. Choose files and their contents under AI context. Select the available tools under MCP server.',
            ],
          },
          {
            id: 'save',
            title: 'Save changes',
            text: [
              'Select Save. If the settings fail validation, fix the issue in the message and try again.',
              'If someone changes the token, rule, or settings while the form is open, Tokenbook rejects the save. Copy your edits and reopen the form.',
            ],
          },
          {
            id: 'build',
            title: 'Build the site',
            text: [
              'Run `npx tokenbook build` and upload the build directory to a static host. The default is `tokenbook-static/`. Set a different directory with `output` or `--out`. Use a new or empty directory for the first build.',
              'Rebuilds preserve manually added files such as `CNAME`. If a manual file occupies a path the build needs, move it and run the build again.',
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
              'Hidden token sections and disabled built-in pages remain available in dev. The static build excludes them. Set the Markdown page files separately under Pages.',
            ],
          },
          {
            id: 'versions',
            title: 'Site versions and the changelog',
            text: [
              'Build each version into its own directory. For example, run `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Host the build at that path and add its URL under Settings → Site versions.',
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
