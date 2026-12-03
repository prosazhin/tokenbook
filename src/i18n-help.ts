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
        lead: 'Положите токены в папку и откройте сайт. Дальше всё правится прямо на страницах.',
        blocks: [
          {
            id: 'run',
            title: 'Как начать',
            text: [
              'Tokenbook собирает сайт-документацию из ваших дизайн-токенов. Вам не нужно писать страницы: достаточно файлов с токенами.',
            ],
            steps: [
              'Откройте терминал в папке проекта и запустите `npx tokenbook init`. Откроется сайт с мастером: он спросит название, язык и откуда взять токены.',
              'Закончите мастер. Tokenbook создаст папки и стартовые токены.',
              'В следующий раз запускайте `npx tokenbook dev`. Сайт откроется на `localhost:3000`.',
              'Правьте токены и правила прямо на страницах. Файлы сохранятся сами.',
            ],
          },
          {
            id: 'folders',
            title: 'Что лежит в проекте',
            list: [
              '`tokens/` — токены, файлы JSON. Можно один файл или много.',
              '`rules/` — правила, файлы Markdown. Каждое правило — отдельный файл.',
              '`tokenbook.config.json` — настройки сайта. Их удобнее менять в «Настройках», а не руками.',
            ],
          },
          {
            id: 'result',
            title: 'Что получится',
            text: [
              'Сайт с цветами, шрифтами, размерами и другими токенами. У каждого токена своя карточка: значение, где он используется, как записать его в CSS.',
              'Рядом — правила, аудит и файлы для ИИ. Страницы появляются сами, когда для них есть данные.',
            ],
          },
          {
            id: 'edit',
            title: 'Что можно только здесь',
            text: [
              'Правка, «Настройки» и «Помощь» работают только в `tokenbook dev`. В собранный сайт они не попадают, поэтому посетители ничего не изменят.',
            ],
          },
        ],
      },
      tokens: {
        title: 'Токены',
        lead: 'Токен — это имя и значение: цвет, размер, шрифт. Здесь про формат, ссылки, темы и импорт.',
        blocks: [
          {
            id: 'manage',
            title: 'Как создать, изменить и удалить токен',
            text: [
              'На странице «Токены» нажмите «Создать токен». Укажите путь, тип, файл и значение.',
              'Откройте редактор токена, чтобы изменить или удалить его. Удаление убирает все определения, включая файлы тем. Сначала замените ссылки на токен в других токенах, правилах и на страницах.',
            ],
          },
          {
            id: 'format',
            title: 'В каком формате',
            text: [
              'Файлы JSON по стандарту DTCG. У токена есть `$value` — значение, и `$type` — тип. Тип можно задать один раз для всей группы.',
            ],
            code: `{
  "color": {
    "$type": "color",
    "blue": {
      "600": { "$value": "#2563eb" }
    }
  }
}`,
          },
          {
            id: 'where',
            title: 'Куда класть файлы',
            text: [
              'В папку `tokens/`. Новый файл появится на сайте сразу, перезапускать ничего не нужно. Если файлы лежат в другом месте, укажите путь в `source` файла `tokenbook.config.json`.',
            ],
          },
          {
            id: 'refs',
            title: 'Ссылки на другие токены',
            text: [
              'Значение токена может быть ссылкой: `{color.blue.600}`. Так смысловые цвета берут значения из палитры. Поменяете цвет в палитре — он поменяется везде, где на него ссылаются.',
            ],
          },
          {
            id: 'themes',
            title: 'Темы',
            text: [
              'Тёмная тема — отдельный файл. В нём только те значения, которые отличаются от светлой. Подключите файл в «Настройки → Темы». Переключатель появится в меню сайта.',
            ],
          },
          {
            id: 'foreign',
            title: 'Токены из других библиотек',
            text: [
              'Файлы не нужно подгонять. Tokenbook читает формат Style Dictionary (`value`, `type`), цвета `#2563eb` и размеры `16px` строкой, токен группы `$root`.',
              'Если каждый токен лежит одним ключом, как `button-primary-hover`, добавьте в `tokenbook.config.json` строку `"nameSeparator": "-"`. Имена разобьются на группы, CSS-переменные не изменятся.',
              'Группы-обёртки вроде `core` или `semantic` делятся на разделы сами.',
            ],
          },
          {
            id: 'import',
            title: 'Токены из Figma или Tokens Studio',
            text: [
              'Откройте «Настройки → Импорт». Загрузите файл или получите переменные из Figma. Tokenbook сам создаст файлы токенов в папке `tokens/`.',
              'Повторный импорт обновит те же файлы. Свои правила и описания токенов он не затрагивает.',
            ],
          },
          {
            id: 'check',
            title: 'Как проверить',
            text: [
              'Запустите `npx tokenbook check`. Он найдёт битые ссылки, неверные значения и пропуски в темах. Для каждой ошибки команда назовёт файл и токен.',
              'Для проверки доступности и порядка в шкалах есть раздел «Аудит».',
            ],
          },
        ],
      },
      rules: {
        title: 'Правила',
        lead: 'Правило — короткий совет, как применять токены.',
        blocks: [
          {
            id: 'add',
            title: 'Как добавить правило',
            text: [
              'Нажмите «Добавить правило» рядом с заголовком раздела на странице «Токены» или на странице «Правила». Выберите, к чему относится правило, и напишите текст. Или положите файл Markdown в папку `rules/`.',
              'Правило видно рядом с токенами и попадает в файлы для ИИ.',
            ],
          },
          {
            id: 'names',
            title: 'К чему относится правило',
            text: ['Это зависит от имени файла.'],
            list: [
              '`index.md` — главная страница.',
              '`colors.md` — раздел «Цвета».',
              '`color.text.md` — группа или токен с таким id.',
            ],
          },
          {
            id: 'write',
            title: 'Как писать',
            text: [
              'Пишите коротко и по делу. Заголовки «Можно» и «Нельзя» покрасятся в зелёный и красный. Ссылка `{color.text.primary}` откроет карточку токена.',
              'Поддерживается Markdown: списки, жирный текст, код, ссылки.',
            ],
            code: `## Можно

- Берите фон вместе с цветом текста: {color.bg.default} и {color.fg.default}.

## Нельзя

- Брать цвета из палитры напрямую.`,
          },
        ],
      },
      audit: {
        title: 'Аудит',
        lead: 'Аудит находит слабые места в токенах: слабый контраст, лишние токены, странные шкалы.',
        blocks: [
          {
            id: 'read',
            title: 'Как читать результат',
            text: ['У каждой проверки есть итог и список находок. Находки бывают трёх видов.'],
            list: [
              '«Нарушение» — исправьте. Так не проходит стандарт доступности.',
              '«Проверить» — решите сами. Это совет, а не запрет.',
              '«В порядке» — ничего делать не нужно.',
            ],
          },
          {
            id: 'text',
            title: 'Текст',
            text: [
              'Текст на фоне должен читаться. Нужен контраст от 4.5:1, для крупного текста — от 3:1. Пары «текст на фоне» берутся из смысловых токенов.',
            ],
          },
          {
            id: 'nonText',
            title: 'Границы',
            text: [
              'Границы полей, значки и фокус заметны рядом с соседним цветом: от 3:1. Иначе поле сливается с фоном.',
            ],
          },
          {
            id: 'apca',
            title: 'APCA',
            text: [
              'Второй способ считать контраст, он точнее учитывает размер и вес шрифта. Это не отдельная проверка, а справка в «Контрасте текста»: раскройте «Для какого размера текста годится каждая пара».',
            ],
          },
          {
            id: 'graph',
            title: 'Слои',
            text: [
              'Смысловые токены ссылаются на палитру. Ступени палитры, на которые никто не ссылается, лишние: уберите их или начните использовать. Одинаковые и почти одинаковые цвета лучше объединить.',
            ],
          },
          {
            id: 'cvd',
            title: 'Дальтонизм',
            text: [
              'Цвета статусов — успех, ошибка, предупреждение — должны отличаться и для людей с дальтонизмом. Проверка показывает, как цвета выглядят при каждом виде.',
            ],
          },
          {
            id: 'scale',
            title: 'Шкалы',
            text: [
              'Светлота ступеней идёт в одну сторону: 100 светлее 200. Ступени с одним номером у разных цветов близки по светлоте.',
            ],
          },
          {
            id: 'grid',
            title: 'Сетка',
            text: ['Размеры кратны 4px, шрифты идут по шкале, текст не мельче 12px.'],
          },
          {
            id: 'system',
            title: 'Полнота',
            text: [
              'У элементов с наведением есть нажатие и отключённый вид. Цвета текста и фона меняются вместе с темой. Рамка фокуса — от 2px (WCAG 2.4.13). Для движения есть вариант «уменьшить движение». Тени в тёмной теме свои.',
            ],
          },
          {
            id: 'usage',
            title: 'В коде',
            text: [
              'Какие токены есть в коде, а какие нет. Где цвета записаны вручную. Укажите папки с кодом прямо в блоке проверки или в «Настройки → Использование в коде».',
            ],
          },
          {
            id: 'cli',
            title: 'Из терминала',
            text: [
              '`npx tokenbook audit` выдаёт тот же отчёт. Если есть нарушения, команда завершится с ошибкой. Удобно для проверки перед выкладкой.',
            ],
          },
          {
            id: 'off',
            title: 'Как отключить проверку',
            text: ['«Настройки → Проверки аудита». Выключенная проверка пропадёт с сайта.'],
          },
        ],
      },
      ai: {
        title: 'Для ИИ',
        lead: 'ИИ-помощник знает ваши токены и правила. Тогда он пишет код с правильными значениями.',
        blocks: [
          {
            id: 'files',
            title: 'Файлы для ИИ',
            text: [
              'Сайт отдаёт четыре файла: `llms.txt` — короткий обзор, `llms-full.txt` — всё в одном, `tokens.md` — токены для чтения и `tokens.json` — токены для программ.',
              'Дайте ссылку на них помощнику или положите файлы в проект. В файлах есть и правила.',
            ],
          },
          {
            id: 'update',
            title: 'Как обновить файлы',
            text: [
              'На странице «Контекст для ИИ» нажмите «Обновить копии». Или запустите `npx tokenbook context`. Файлы не пишутся ИИ: их собирает шаблон, поэтому результат всегда одинаковый.',
            ],
          },
          {
            id: 'mcp',
            title: 'Подключить помощника',
            text: [
              'MCP — способ, которым помощник сам спрашивает токены, пока пишет код. Сервер работает на вашем домене: соберите сайт (`npx tokenbook build`) и запустите `npx tokenbook start --port 8080` на хостинге с Node. Адрес сервера — https://ваш-домен/mcp.',
              'Включить или выключить сервер можно в «Настройки → MCP-сервер». Проверить до выкладки можно на своём компьютере: `npx tokenbook mcp --port 3100`.',
            ],
          },
        ],
      },
      settings: {
        title: 'Настройки и публикация',
        lead: 'Всё, что можно изменить, в одной форме. Конфиг при этом править не нужно. Ниже — как выложить сайт.',
        blocks: [
          {
            id: 'project',
            title: 'Проект, языки и темы',
            text: [
              'Название, описание, логотип, ссылки, языки, темы и файлы стилей. Файлы стилей — это CSS, Tailwind, SCSS, Less, SwiftUI и ресурсы Android, собранные из токенов.',
              'Язык по умолчанию выбирается списком. Остальные языки включаются переключателями. Если нужного языка нет, добавьте свой: скачайте шаблон, переведите и загрузите.',
              'В строках с числами переводите только текст, а слова в фигурных скобках оставьте как есть. Формы слова после числа задаются так: `{count, plural, one {# токен} few {# токена} many {# токенов} other {# токена}}`. Какие формы есть в вашем языке, смотрите в правилах CLDR. Строку, которая не разбирается, сайт покажет по-английски.',
            ],
          },
          {
            id: 'show',
            title: 'Что показывать',
            text: [
              'Разделы токенов, страницы, блоки карточки токена, элементы сайта и проверки аудита. Каждый пункт — карточка с переключателем.',
            ],
          },
          {
            id: 'import',
            title: 'Импорт',
            text: [
              'Загрузка токенов из файла и из Figma. Файл выбирается так же, как логотип. Подробности — на странице «Токены».',
            ],
          },
          {
            id: 'agents',
            title: 'Код и ИИ',
            text: ['Папки с кодом для аудита, файлы для ИИ и MCP-сервер.'],
          },
          {
            id: 'save',
            title: 'Как сохраняется',
            text: [
              'Перед записью Tokenbook проверяет, что сайт соберётся. Если нет, файл остаётся как был, а причину вы увидите рядом с полем.',
            ],
          },
          {
            id: 'build',
            title: 'Как собрать сайт',
            text: [
              'Запустите `npx tokenbook build`. Готовый сайт появится в папке `tokenbook-static/`. Это обычные файлы: их можно выложить на любой хостинг.',
            ],
          },
          {
            id: 'github',
            title: 'GitHub Pages',
            text: [
              'Запустите `npx tokenbook init --github`. Проект получит файл, который сам собирает и выкладывает сайт при каждом изменении. Включите Pages: «Settings → Pages → Source: GitHub Actions».',
            ],
          },
          {
            id: 'hidden',
            title: 'Что не попадёт на сайт',
            list: [
              'Правка, «Настройки» и «Помощь».',
              'Разделы и страницы, которые вы отключили в «Настройки → Разделы токенов» и «Настройки → Страницы».',
            ],
          },
          {
            id: 'versions',
            title: 'Версии сайта и журнал изменений',
            text: [
              'Версии сайта — архив документации. Каждая версия — отдельная сборка: `npx tokenbook build --base-path /v1.2.0`. Список версий добавьте в «Настройки → Версии сайта».',
              'Журнал показывает правки токенов по дням. Сохранение токена и импорт, изменивший токены сайта, добавляют записи в `tokenbook-changes/` рядом с конфигом.',
              'Если правили файлы вручную, добавьте запись командой `npx tokenbook diff --git HEAD --record` до коммита. Вместо `HEAD` можно указать другой коммит или тег. Добавьте `--name 1.2.0`, чтобы назвать запись релизом.',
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
        lead: 'Put your tokens in a folder and open the site. Then edit everything right on the pages.',
        blocks: [
          {
            id: 'run',
            title: 'How to start',
            text: [
              'Tokenbook builds a documentation site from your design tokens. You do not write pages: token files are enough.',
            ],
            steps: [
              'Open a terminal in the project folder and run `npx tokenbook init`. The site opens with a wizard: it asks for the name, the language and where to get the tokens.',
              'Finish the wizard. Tokenbook creates the folders and starter tokens.',
              'Next time, run `npx tokenbook dev`. The site opens at `localhost:3000`.',
              'Edit tokens and rules right on the pages. Files save on their own.',
            ],
          },
          {
            id: 'folders',
            title: 'What is in the project',
            list: [
              '`tokens/` — tokens, JSON files. One file or many.',
              '`rules/` — rules, Markdown files. Each rule is a separate file.',
              '`tokenbook.config.json` — site settings. It is easier to change them in Settings than by hand.',
            ],
          },
          {
            id: 'result',
            title: 'What you get',
            text: [
              'A site with colors, fonts, sizes and other tokens. Every token has its own card: the value, where it is used, how to write it in CSS.',
              'Next to them: rules, audit and files for AI. Pages appear on their own when there is data for them.',
            ],
          },
          {
            id: 'edit',
            title: 'What works only here',
            text: [
              'Editing, Settings and Help work only in `tokenbook dev`. They are not in the built site, so visitors cannot change anything.',
            ],
          },
        ],
      },
      tokens: {
        title: 'Tokens',
        lead: 'A token is a name and a value: a color, a size, a font. This page covers the format, references, themes and import.',
        blocks: [
          {
            id: 'manage',
            title: 'How to create, edit and delete a token',
            text: [
              'On the Tokens page, select Create token. Enter the path, type, file and value.',
              'Open the token editor to change or delete a token. Deleting a token removes all its definitions, including theme overrides. Replace references to the token in other tokens, rules and pages first.',
            ],
          },
          {
            id: 'format',
            title: 'What format',
            text: [
              'JSON files in the DTCG standard. A token has `$value` — the value, and `$type` — the type. You can set the type once for a whole group.',
            ],
            code: `{
  "color": {
    "$type": "color",
    "blue": {
      "600": { "$value": "#2563eb" }
    }
  }
}`,
          },
          {
            id: 'where',
            title: 'Where to put the files',
            text: [
              'In the `tokens/` folder. A new file appears on the site at once, no restart needed. If the files are somewhere else, set the path in `source` of `tokenbook.config.json`.',
            ],
          },
          {
            id: 'refs',
            title: 'References to other tokens',
            text: [
              'A token value can be a reference: `{color.blue.600}`. This is how semantic colors take values from the palette. Change a color in the palette and it changes everywhere it is referenced.',
            ],
          },
          {
            id: 'themes',
            title: 'Themes',
            text: [
              'A dark theme is a separate file. It holds only the values that differ from the light one. Connect the file in Settings → Themes. A switcher appears in the site menu.',
            ],
          },
          {
            id: 'foreign',
            title: 'Tokens from other libraries',
            text: [
              'You do not need to adjust the files. Tokenbook reads the Style Dictionary format (`value`, `type`), colors like `#2563eb` and sizes like `16px` as strings, and the `$root` group token.',
              'If every token is one key, like `button-primary-hover`, add the line `"nameSeparator": "-"` to `tokenbook.config.json`. The names split into groups, CSS variables stay the same.',
              'Wrapper groups like `core` or `semantic` become sections on their own.',
            ],
          },
          {
            id: 'import',
            title: 'Tokens from Figma or Tokens Studio',
            text: [
              'Open Settings → Import. Upload a file or get variables from Figma. Tokenbook creates the token files in `tokens/` itself.',
              'Importing again updates the same files. Your rules and token descriptions stay as they are.',
            ],
          },
          {
            id: 'check',
            title: 'How to check',
            text: [
              'Run `npx tokenbook check`. It finds broken references, wrong values and gaps in themes. For each error the command names the file and the token.',
              'For accessibility and scale order, use the Audit section.',
            ],
          },
        ],
      },
      rules: {
        title: 'Rules',
        lead: 'A rule is a short tip on how to use tokens.',
        blocks: [
          {
            id: 'add',
            title: 'How to add a rule',
            text: [
              'Click “Add rule” next to a section title on the Tokens page or on the Guidelines page. Pick what the rule is about and write the text. Or put a Markdown file in the `rules/` folder.',
              'The rule shows next to the tokens and goes into the files for AI.',
            ],
          },
          {
            id: 'names',
            title: 'What a rule is about',
            text: ['It depends on the file name.'],
            list: [
              '`index.md` — the home page.',
              '`colors.md` — the Colors section.',
              '`color.text.md` — the group or token with that id.',
            ],
          },
          {
            id: 'write',
            title: 'How to write',
            text: [
              'Keep it short and to the point. The “Do” and “Don’t” headings turn green and red. A link like `{color.text.primary}` opens the token card.',
              'Markdown is supported: lists, bold text, code, links.',
            ],
            code: `## Do

- Take the background together with the text color: {color.bg.default} and {color.fg.default}.

## Don't

- Take colors from the palette directly.`,
          },
        ],
      },
      audit: {
        title: 'Audit',
        lead: 'The audit finds weak spots in tokens: low contrast, extra tokens, odd scales.',
        blocks: [
          {
            id: 'read',
            title: 'How to read the result',
            text: [
              'Each check has a summary and a list of findings. Findings come in three kinds.',
            ],
            list: [
              '“Violation” — fix it. It fails the accessibility standard.',
              '“Review” — decide yourself. It is advice, not a ban.',
              '“OK” — nothing to do.',
            ],
          },
          {
            id: 'text',
            title: 'Text',
            text: [
              'Text on a background must be readable. The contrast must be at least 4.5:1, for large text at least 3:1. The “text on background” pairs come from semantic tokens.',
            ],
          },
          {
            id: 'nonText',
            title: 'Borders',
            text: [
              'Field borders, icons and focus stand out next to the neighbor color: at least 3:1. Otherwise the field blends into the background.',
            ],
          },
          {
            id: 'apca',
            title: 'APCA',
            text: [
              'A second way to compute contrast. It accounts for font size and weight more precisely. It is not a separate check but a note in Text contrast: open “Which text size each pair is good for”.',
            ],
          },
          {
            id: 'graph',
            title: 'Layers',
            text: [
              'Semantic tokens refer to the palette. Palette steps nobody references are extra: remove them or start using them. Identical and almost identical colors are better merged.',
            ],
          },
          {
            id: 'cvd',
            title: 'Color blindness',
            text: [
              'Status colors — success, error, warning — must differ for people with color blindness too. The check shows how the colors look for each type.',
            ],
          },
          {
            id: 'scale',
            title: 'Scales',
            text: [
              'Lightness of the steps goes one way: 100 is lighter than 200. Steps with the same number in different colors are close in lightness.',
            ],
          },
          {
            id: 'grid',
            title: 'Grid',
            text: [
              'Sizes are multiples of 4px, fonts follow a scale, text is not smaller than 12px.',
            ],
          },
          {
            id: 'system',
            title: 'Completeness',
            text: [
              'Elements with hover also have pressed and disabled states. Text and background colors change with the theme. The focus ring is at least 2px (WCAG 2.4.13). Motion has a reduced motion option. The dark theme has its own shadows.',
            ],
          },
          {
            id: 'usage',
            title: 'In code',
            text: [
              'Which tokens are in the code and which are not. Where colors are written by hand. Set the code folders right in the check block or in Settings → Usage in code.',
            ],
          },
          {
            id: 'cli',
            title: 'From the terminal',
            text: [
              '`npx tokenbook audit` prints the same report. If there are violations, the command exits with an error. Handy as a check before publishing.',
            ],
          },
          {
            id: 'off',
            title: 'How to turn a check off',
            text: ['Settings → Audit checks. A check you turn off disappears from the site.'],
          },
        ],
      },
      ai: {
        title: 'For AI',
        lead: 'An AI assistant that knows your tokens and rules writes code with the right values.',
        blocks: [
          {
            id: 'files',
            title: 'Files for AI',
            text: [
              'The site serves four files: `llms.txt` — a short overview, `llms-full.txt` — everything in one, `tokens.md` — tokens to read and `tokens.json` — tokens for programs.',
              'Give the assistant a link to them or put the files in the project. The files include the rules.',
            ],
          },
          {
            id: 'update',
            title: 'How to update the files',
            text: [
              'On the AI context page click “Update copies”. Or run `npx tokenbook context`. AI does not write the files: a template builds them, so the result is always the same.',
            ],
          },
          {
            id: 'mcp',
            title: 'Connect an assistant',
            text: [
              'MCP is how an assistant asks for tokens itself while it writes code. The server runs on your domain: build the site (`npx tokenbook build`) and run `npx tokenbook start --port 8080` on a Node host. The server address is https://your-domain/mcp.',
              'Turn the server on or off in Settings → MCP server. To check it before you publish, run it on your computer: `npx tokenbook mcp --port 3100`.',
            ],
          },
        ],
      },
      settings: {
        title: 'Settings and publishing',
        lead: 'Everything you can change is in one form. You do not need to edit the config. Below: how to publish the site.',
        blocks: [
          {
            id: 'project',
            title: 'Project, languages and themes',
            text: [
              'Name, description, logo, links, languages, themes and style files. Style files are CSS, Tailwind, SCSS, Less, SwiftUI and Android resources built from your tokens.',
              'The default language is picked from a list. Other languages are turned on with switches. If your language is missing, add it: download the template, translate it and upload.',
              'In strings with numbers, translate only the text and keep the words in curly braces as they are. The word forms after a number look like this: `{count, plural, one {# token} other {# tokens}}`. Check the CLDR rules for the forms your language has. A string that cannot be read is shown in English.',
            ],
          },
          {
            id: 'show',
            title: 'What to show',
            text: [
              'Token sections, pages, token card blocks, site elements and audit checks. Each item is a card with a switch.',
            ],
          },
          {
            id: 'import',
            title: 'Import',
            text: [
              'Uploading tokens from a file and from Figma. You pick the file the same way as the logo. Details are on the Tokens page.',
            ],
          },
          {
            id: 'agents',
            title: 'Code and AI',
            text: ['Code folders for the audit, files for AI and the MCP server.'],
          },
          {
            id: 'save',
            title: 'How saving works',
            text: [
              'Before writing, Tokenbook checks that the site will build. If not, the file stays as it was and you see the reason next to the field.',
            ],
          },
          {
            id: 'build',
            title: 'How to build the site',
            text: [
              'Run `npx tokenbook build`. The finished site appears in `tokenbook-static/`. These are plain files: put them on any hosting.',
            ],
          },
          {
            id: 'github',
            title: 'GitHub Pages',
            text: [
              'Run `npx tokenbook init --github`. The project gets a file that builds and publishes the site on every change. Turn on Pages: Settings → Pages → Source: GitHub Actions.',
            ],
          },
          {
            id: 'hidden',
            title: 'What stays off the site',
            list: [
              'Editing, Settings and Help.',
              'Sections and pages you turned off in Settings → Token sections and Settings → Pages.',
            ],
          },
          {
            id: 'versions',
            title: 'Site versions and the changelog',
            text: [
              'Site versions are an archive of the documentation. Each version is a separate build: `npx tokenbook build --base-path /v1.2.0`. Add the list of versions in Settings → Site versions.',
              'The changelog shows token changes by day. Saving a token or importing changes to the site’s tokens adds an entry to `tokenbook-changes/` next to the config.',
              'If you edited files by hand, run `npx tokenbook diff --git HEAD --record` before committing. You can use a different commit or tag in place of `HEAD`. Add `--name 1.2.0` to name a release entry.',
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
