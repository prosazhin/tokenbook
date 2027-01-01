import { impactMessages } from './i18n-impact.ts';
import type { Locale } from './core/types.ts';
import { message, pickMessages, type MessageLocale } from './i18n-custom.ts';

const dictionary = {
  ru: {
    overview: 'Обзор',
    sections: 'Разделы',
    skipToContent: 'К содержимому',
    tokens: 'токенов',
    tokensCount: message(
      ['count'],
      '{count, plural, one {# токен} few {# токена} many {# токенов} other {# токена}}',
      'ru'
    ),
    themes: 'Темы',
    semantic: 'Смысловые цвета',
    palette: 'Палитра',
    colorFormat: 'Запись цвета',
    themeBase: message(['theme'], '{theme} — основная', 'ru'),
    themeChanged: message(['theme'], '{theme} — переопределено', 'ru'),
    textStyles: 'Стили текста',
    name: 'Название',
    value: 'Значение',
    variable: 'CSS-переменная',
    copied: 'Скопировано',
    copyFailed: 'Не удалось скопировать. Повторите попытку или скопируйте вручную.',
    copy: 'Скопировать',
    copyLink: 'Скопировать ссылку',
    linkCopied: 'Ссылка скопирована',
    close: 'Закрыть',
    breadcrumbs: 'Вы здесь',
    theme: 'Тема',
    light: 'Светлая',
    dark: 'Тёмная',
    builtWith: 'Собрано с помощью',
    weight: 'Начертание',
    size: 'Размер',
    lineHeight: 'Интерлиньяж',
    sample: 'Съешь ещё этих булок',
    from: 'от',
    to: 'до',
    openToken: 'Открыть токен',
    cardLoading: 'Загружаем карточку…',
    cardUnavailable: 'Токен по этой ссылке недоступен.',
    cardLoadError: 'Не удалось загрузить карточку. Повторите попытку.',
    cardRetry: 'Повторить',
    cardOutdated: 'Обновите страницу, чтобы открыть карточку.',
    cardReload: 'Обновить страницу',
    goTo: 'Перейти',
    type: 'Тип',
    references: 'Ссылается на',
    referencedBy: 'На него ссылаются',
    inCode: 'В коде',
    usage: 'Использование',
    search: 'Поиск',
    searchPlaceholder: 'Имя, значение или CSS-переменная',
    searchEmpty: 'Ничего не найдено',
    searchLoadError: 'Не удалось загрузить данные для поиска.',
    searchNearest: 'Такого значения в токенах нет. Ближайшие:',
    prevToken: 'Предыдущий токен',
    nextToken: 'Следующий токен',
    history: 'История изменений',
    historyAdded: 'Добавлен',
    historyRenamed: 'Переименован',
    searchClear: 'Сбросить поиск',
    contrast: 'Контраст',
    contrastPair: 'Текст / фон',
    largeOnly: 'AA крупный',
    fail: 'Мало',
    colorsTab: 'Цвета',
    pageViews: 'Вид страницы',
    contrastLevels: {
      aaa: { title: 'AAA — любой текст', hint: 'от 7:1' },
      aa: { title: 'AA — основной текст', hint: 'от 4.5:1' },
      large: { title: 'Только крупный текст', hint: 'от 3:1' },
      fail: { title: 'Не проходят', hint: 'ниже 3:1' },
      unknown: { title: 'Не посчитано', hint: 'цвет не разобрать' },
    },
    forAgents: 'Контекст для ИИ',
    agentsMcp: {
      tasksTitle: 'Задачи для агента',
      tasks: {
        explain: {
          title: 'Объяснить изменения',
          prompt:
            'Сравни рабочую копию с HEAD через get_impact или tokenbook diff --git HEAD --impact --json. Прочитай все страницы одной версии. Покажи по темам изменённые значения и объясни цепочки ссылок. Отдельно укажи непроверенные места. Файлы не меняй.',
        },
        theme: {
          title: 'Подготовить тему',
          prompt:
            'По tokens.json и правилам предложи новую тему. Используй существующие семантические токены. Покажи JSON переопределений и пары для проверки контраста. Не записывай файлы. Укажи, какие значения требуют решения дизайнера.',
        },
        audit: {
          title: 'Разобрать нарушения',
          prompt:
            'Выполни tokenbook roles и tokenbook audit --json. Сравни с HEAD через diff --impact. Покажи новые проблемы отдельно от старых. Для каждой укажи тему, пару или роль и предложи исправление. Ничего не меняй.',
        },
        migration: {
          title: 'Спланировать миграцию',
          prompt:
            'Уточни id токена и новое имя. Выполни tokenbook migrate --from <id> --to <имя> без --apply. Перечисли ссылки, затронутые файлы, непроверенные места и риски. Покажи патч и версию для согласования. Ничего не записывай.',
        },
        value: {
          title: 'Предложить правку токена',
          prompt:
            'Уточни токен, файл и значение. Запусти tokenbook migrate --from <id> --source <файл> --value <значение> без --apply. Покажи патч, связанные изменения по темам, новые нарушения и версию для согласования. Ничего не записывай.',
        },
      },
      title: 'MCP-сервер',
      tabLabel: 'Разделы страницы',
      filesTab: 'Файлы',
      mcpTab: 'MCP-сервер',
      modeLabel: 'Режим сервера',
      connect: 'Подключение',
      howTitle: 'Как это работает',
      how: 'Через MCP помощник может найти токен по значению, прочитать правила и проверить контраст по темам.',
      runTitle: 'Как запустить сайт с MCP',
      runLead:
        'Для MCP нужен сервер с Node.js. Разместите на нём сборку сайта, конфиг и исходные файлы проекта.',
      runBuild: '1. Соберите сайт локально или в CI.',
      runStart: '2. На сервере запустите сайт и MCP на свободном порту.',
      runUrl:
        'В клиенте укажите адрес MCP, например https://example.com/mcp. Токены доступны всем, у кого есть доступ к этому адресу.',
      runOff:
        'Чтобы отключить MCP, добавьте --no-mcp к команде start. Флаги --mcp и --no-mcp имеют приоритет над конфигом.',
      runTestTitle: 'Пробный запуск на своём компьютере',
      runTest: 'Запустите MCP без сборки сайта. Скопируйте адрес из терминала в клиент.',
      hostTitle: 'Подключение к серверу',
      toolsTitle: 'Что умеет сервер',
      clients: {
        claude: { title: 'Claude Code', hint: 'Команда в терминале:' },
        cursor: {
          title: 'Cursor',
          hint: 'Добавьте в .cursor/mcp.json:',
        },
        codex: {
          title: 'Codex',
          hint: 'Команда в терминале:',
        },
      },
      groups: { overview: 'Обзор', details: 'Подробно', checks: 'Проверки' },
      examplesTitle: 'Что можно попросить',
      examples: {
        build: {
          title: 'Собрать компонент по токенам',
          prompt: 'Сделай карточку: цвета, отступы и скругления бери из токенов.',
        },
        review: {
          title: 'Проверить код',
          prompt: 'Найди в файле цвета и отступы без токенов и предложи замену.',
        },
        contrast: {
          title: 'Проверить контраст',
          prompt: 'Хватает ли контраста у text.secondary на bg.surface в тёмной теме?',
        },
        impact: {
          title: 'Проверить изменения перед коммитом',
          prompt:
            'Сравни рабочую копию с HEAD. Покажи по темам, какие значения изменились через ссылки. Проверь новые предупреждения и укажи, что не удалось проверить.',
        },
        audit: {
          title: 'Разобрать аудит',
          prompt: 'Что не так с цветами и что исправить первым?',
        },
      },
      tools: {
        list_sections: 'разделы и темы',
        list_tokens: 'список токенов по страницам',
        find_tokens: 'поиск по имени, переменной или значению',
        nearest_token: 'ближайший токен к цвету или размеру',
        get_token: 'токен целиком: значения, ссылки, имена в коде',
        resolve_reference: 'конечное значение ссылки',
        get_changelog: 'история токенов со значениями до и после',
        get_impact:
          'локально сравнивает токены с HEAD по темам и показывает зависимости и результаты проверок',
        get_rules: 'правила для токена',
        list_rules: 'все правила или правила раздела',
        get_audit: 'результаты аудита',
        check_contrast: 'контраст пары цветов по темам',
      },
    },
    agentsFiles: 'Файлы',
    agentsHowTo: 'Как подключить',
    agentsFilesIntro:
      'Выберите файл для чата или скрипта. Tokenbook собирает файлы из опубликованных токенов и правил.',
    agentsConnect: {
      link: {
        title: 'Дать ссылку',
        hint: 'Агент сам найдёт остальные файлы.',
      },
      repo: {
        title: 'Положить в репозиторий',
        hint: 'Сохраните tokens.md и добавьте в AGENTS.md или CLAUDE.md:',
        snippet:
          'Токены дизайн-системы — в tokens.md. Используй оттуда CSS-переменные, значения не придумывай.',
      },
      tools: {
        title: 'Для инструментов',
        hint: 'Плоский список токенов для скриптов.',
      },
    },
    openFile: 'Открыть файл',
    copyFile: 'Скопировать файл',
    fileCopied: 'Файл скопирован',
    copySnippet: 'Скопировать',
    snippetCopied: 'Скопировано',
    guidelines: 'Правила',
    language: 'Язык',
    version: 'Версия',
    links: 'Ссылки',
    rulesGeneral: 'Общие',
    rulesOpenTokens: message(['section'], 'Перейти к токенам раздела «{section}»', 'ru'),
    rulesMissing: 'Разделы без правил',
    statOf: message(['total'], 'из {total}', 'ru'),
    rulesCount: 'Токенов с правилами',
    rulesSections: 'Разделов с правилами',
    overviewLinks: 'Правила и код',
    overviewStats: {
      tokens: 'Токенов',
      withRules: 'Разделов с правилами',
    },
    notFoundTitle: 'Страница не найдена',
    notFoundHome: 'К обзору',
    deprecated: 'Устарел',
    impact: impactMessages.ru,
    changelog: 'Журнал изменений',
    changelogLead: 'Изменения токенов по дням. Правки из интерфейса попадают сюда автоматически.',
    changelogEmpty: 'Изменений нет',
    added: 'Добавлено',
    removed: 'Удалено',
    changed: 'Изменено',
    typeChanged: 'тип',
    descriptionChanged: 'Описание',
    definitionChanged: 'Изменилось определение токена',
    resolvedValueChanged: 'Изменилось значение по ссылке',
    before: 'Было',
    after: 'Стало',
    nowDeprecated: 'помечен устаревшим',
    noLongerDeprecated: 'больше не устарел',
    styles: 'Токены',
    cssPage: 'CSS',
    cssVariables: message(
      ['count'],
      '{count, plural, one {# переменная} few {# переменные} many {# переменных} other {# переменной}}',
      'ru'
    ),
    settings: 'Настройки',
    importTokens: 'Импорт',
    themeLight: 'Светлая',
    themeDark: 'Тёмная',
    themeSystem: 'Системная',
    unpublished: 'Не публикуется',
    ruleLabel: 'Правило',
  },
  en: {
    overview: 'Overview',
    sections: 'Sections',
    skipToContent: 'Skip to content',
    tokens: 'tokens',
    tokensCount: message<[number]>(['count'], '{count, plural, one {# token} other {# tokens}}'),
    themes: 'Themes',
    semantic: 'Semantic colors',
    palette: 'Palette',
    colorFormat: 'Color format',
    themeBase: message<[string]>(['theme'], '{theme} — main'),
    themeChanged: message<[string]>(['theme'], '{theme} — overridden'),
    textStyles: 'Text styles',
    name: 'Name',
    value: 'Value',
    variable: 'CSS variable',
    copied: 'Copied',
    copyFailed: 'Could not copy. Try again or copy manually.',
    copy: 'Copy',
    copyLink: 'Copy link',
    linkCopied: 'Link copied',
    close: 'Close',
    breadcrumbs: 'Breadcrumbs',
    theme: 'Theme',
    light: 'Light',
    dark: 'Dark',
    builtWith: 'Built with',
    weight: 'Weight',
    size: 'Size',
    lineHeight: 'Line height',
    sample: 'The quick brown fox',
    from: 'from',
    to: 'to',
    openToken: 'Open token',
    cardLoading: 'Loading token details…',
    cardUnavailable: 'The token at this link is unavailable.',
    cardLoadError: 'Could not load token details. Try again.',
    cardRetry: 'Retry',
    cardOutdated: 'Reload the page to view this token.',
    cardReload: 'Reload page',
    goTo: 'Go to',
    type: 'Type',
    references: 'References',
    referencedBy: 'Referenced by',
    inCode: 'In code',
    usage: 'Usage',
    search: 'Search',
    searchPlaceholder: 'Name, value or CSS variable',
    searchEmpty: 'Nothing found',
    searchLoadError: 'Could not load search data.',
    searchNearest: 'No token has this value. The closest:',
    prevToken: 'Previous token',
    nextToken: 'Next token',
    history: 'Change history',
    historyAdded: 'Added',
    historyRenamed: 'Renamed',
    searchClear: 'Clear search',
    contrast: 'Contrast',
    contrastPair: 'Text / background',
    largeOnly: 'AA large',
    fail: 'Fail',
    colorsTab: 'Colors',
    pageViews: 'Page view',
    contrastLevels: {
      aaa: { title: 'AAA — any text', hint: 'from 7:1' },
      aa: { title: 'AA — body text', hint: 'from 4.5:1' },
      large: { title: 'Large text only', hint: 'from 3:1' },
      fail: { title: 'Fail', hint: 'below 3:1' },
      unknown: { title: 'Not computed', hint: 'color not readable' },
    },
    forAgents: 'AI context',
    agentsMcp: {
      tasksTitle: 'Agent tasks',
      tasks: {
        explain: {
          title: 'Explain changes',
          prompt:
            'Compare the working tree with HEAD via get_impact or tokenbook diff --git HEAD --impact --json. Read all pages at one revision. Group changed values by theme and explain reference paths. List coverage gaps. Leave files unchanged.',
        },
        theme: {
          title: 'Draft a theme',
          prompt:
            'Use tokens.json and project rules to propose a theme based on existing semantic tokens. Return JSON overrides, contrast pairs to check and decisions for the designer. Leave files unchanged.',
        },
        audit: {
          title: 'Review violations',
          prompt:
            'Run tokenbook roles and tokenbook audit --json. Compare against HEAD with diff --impact. Separate new issues from existing ones. Give the theme, pair or role and a proposed fix for each. Leave files unchanged.',
        },
        migration: {
          title: 'Plan a migration',
          prompt:
            'Confirm the token id and new name. Run tokenbook migrate --from <id> --to <name> without --apply. List references, affected files, gaps and risks. Show the patch and revision for review. Leave files unchanged.',
        },
        value: {
          title: 'Propose a token edit',
          prompt:
            'Confirm the token, source file and value. Run tokenbook migrate --from <id> --source <file> --value <value> without --apply. Show the patch, affected references by theme, new violations and revision for approval. Leave files unchanged.',
        },
      },
      title: 'MCP server',
      tabLabel: 'Page sections',
      filesTab: 'Files',
      mcpTab: 'MCP server',
      modeLabel: 'Server mode',
      connect: 'Connect',
      howTitle: 'How it works',
      how: 'With MCP, your assistant can find a token by value, read guidelines, and check contrast across themes.',
      runTitle: 'Run the site with MCP',
      runLead:
        'MCP requires Node.js. Deploy the site build, configuration, and project source files to the server.',
      runBuild: '1. Build the site locally or in CI.',
      runStart: '2. Start the site and MCP on an available port on the server.',
      runUrl:
        'Enter the MCP URL in your client, for example https://example.com/mcp. Anyone with access to the endpoint can read the tokens.',
      runOff:
        'Add --no-mcp to start to disable MCP. The --mcp and --no-mcp flags override the configuration.',
      runTestTitle: 'Test run on your computer',
      runTest:
        'Run MCP locally without building the site. Copy the URL from the terminal into your client.',
      hostTitle: 'Connect to the server',
      toolsTitle: 'What the server can do',
      clients: {
        claude: { title: 'Claude Code', hint: 'A command in the terminal:' },
        cursor: {
          title: 'Cursor',
          hint: 'Add to .cursor/mcp.json:',
        },
        codex: {
          title: 'Codex',
          hint: 'A command in the terminal:',
        },
      },
      groups: { overview: 'Overview', details: 'Details', checks: 'Checks' },
      examplesTitle: 'What to ask',
      examples: {
        build: {
          title: 'Build a component from tokens',
          prompt: 'Make a card: take colors, spacing and radii from the tokens.',
        },
        review: {
          title: 'Review code',
          prompt:
            'Find colors and spacing in this file that are not tokens and suggest replacements.',
        },
        contrast: {
          title: 'Check contrast',
          prompt: 'Is text.secondary on bg.surface contrasty enough in the dark theme?',
        },
        impact: {
          title: 'Review changes before committing',
          prompt:
            'Compare the working tree with HEAD. Show which values changed through references by theme. Check for new warnings and explain any gaps in coverage.',
        },
        audit: {
          title: 'Go through the audit',
          prompt: 'What is wrong with the colors and what to fix first?',
        },
      },
      tools: {
        list_sections: 'sections and themes',
        list_tokens: 'tokens, page by page',
        find_tokens: 'search by name, variable or value',
        nearest_token: 'closest token to a color or a size',
        get_token: 'a whole token: values, references, names in code',
        resolve_reference: 'final value of a reference',
        get_changelog: 'token history with before and after values',
        get_impact:
          'locally compares tokens with HEAD by theme and lists dependencies and check results',
        get_rules: 'rules for a token',
        list_rules: 'all rules or the rules of a section',
        get_audit: 'audit results',
        check_contrast: 'contrast of a color pair per theme',
      },
    },
    agentsFiles: 'Files',
    agentsHowTo: 'How to use',
    agentsFilesIntro:
      'Choose a file for a chat or script. Tokenbook generates these files from published tokens and guidelines.',
    agentsConnect: {
      link: {
        title: 'Share the link',
        hint: 'The agent finds the other files itself.',
      },
      repo: {
        title: 'Put it in the repository',
        hint: 'Save tokens.md and add to AGENTS.md or CLAUDE.md:',
        snippet:
          'Design tokens are in tokens.md. Use the CSS variables from there and do not invent values.',
      },
      tools: {
        title: 'For tools',
        hint: 'A flat list of tokens for scripts.',
      },
    },
    openFile: 'Open file',
    copyFile: 'Copy file',
    fileCopied: 'File copied',
    copySnippet: 'Copy',
    snippetCopied: 'Copied',
    guidelines: 'Guidelines',
    language: 'Language',
    version: 'Version',
    links: 'Links',
    rulesGeneral: 'General',
    rulesOpenTokens: message<[string]>(['section'], 'View tokens in {section}'),
    rulesMissing: 'Sections without rules',
    statOf: message<[number]>(['total'], 'of {total}'),
    rulesCount: 'Tokens with rules',
    rulesSections: 'Sections with rules',
    overviewLinks: 'Guidelines and code',
    overviewStats: {
      tokens: 'Tokens',
      withRules: 'Sections with rules',
    },
    notFoundTitle: 'Page not found',
    notFoundHome: 'Back to overview',
    deprecated: 'Deprecated',
    impact: impactMessages.en,
    changelog: 'Changelog',
    changelogLead: 'Token changes by day. Edits made in Tokenbook appear here automatically.',
    changelogEmpty: 'No changes',
    added: 'Added',
    removed: 'Removed',
    changed: 'Changed',
    typeChanged: 'type',
    descriptionChanged: 'Description',
    definitionChanged: 'Token definition changed',
    resolvedValueChanged: 'Referenced value changed',
    before: 'Before',
    after: 'After',
    nowDeprecated: 'deprecated',
    noLongerDeprecated: 'no longer deprecated',
    styles: 'Tokens',
    cssPage: 'CSS',
    cssVariables: message<[number]>(
      ['count'],
      '{count, plural, one {# variable} other {# variables}}'
    ),
    settings: 'Settings',
    importTokens: 'Import',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeSystem: 'System',
    unpublished: 'Not published',
    ruleLabel: 'Rule',
  },
};

export type Messages = (typeof dictionary)['en'];
export const siteEnglish = dictionary.en;

export const getMessages = (locale: MessageLocale): Messages =>
  pickMessages('site', dictionary as Record<string, Messages>, locale);

const SECTION_TITLES: Record<string, Record<Locale, string>> = {
  color: {
    ru: 'Цвета',
    en: 'Colors',
    de: 'Farben',
    es: 'Colores',
    fr: 'Couleurs',
    pt: 'Cores',
    zh: '颜色',
  },
  colors: {
    ru: 'Цвета',
    en: 'Colors',
    de: 'Farben',
    es: 'Colores',
    fr: 'Couleurs',
    pt: 'Cores',
    zh: '颜色',
  },
  font: {
    ru: 'Типографика',
    en: 'Typography',
    de: 'Typografie',
    es: 'Tipografía',
    fr: 'Typographie',
    pt: 'Tipografia',
    zh: '排版',
  },
  typography: {
    ru: 'Типографика',
    en: 'Typography',
    de: 'Typografie',
    es: 'Tipografía',
    fr: 'Typographie',
    pt: 'Tipografia',
    zh: '排版',
  },
  size: {
    ru: 'Размеры',
    en: 'Sizes',
    de: 'Größen',
    es: 'Tamaños',
    fr: 'Tailles',
    pt: 'Tamanhos',
    zh: '尺寸',
  },
  spacing: {
    ru: 'Отступы',
    en: 'Spacing',
    de: 'Abstände',
    es: 'Espaciado',
    fr: 'Espacement',
    pt: 'Espaçamento',
    zh: '间距',
  },
  rounded: {
    ru: 'Скругления',
    en: 'Radius',
    de: 'Radien',
    es: 'Radios',
    fr: 'Rayons',
    pt: 'Raios',
    zh: '圆角',
  },
  radius: {
    ru: 'Скругления',
    en: 'Radius',
    de: 'Radien',
    es: 'Radios',
    fr: 'Rayons',
    pt: 'Raios',
    zh: '圆角',
  },
  stroke: {
    ru: 'Обводки',
    en: 'Strokes',
    de: 'Konturen',
    es: 'Trazos',
    fr: 'Contours',
    pt: 'Traços',
    zh: '描边',
  },
  border: {
    ru: 'Обводки',
    en: 'Borders',
    de: 'Rahmen',
    es: 'Bordes',
    fr: 'Bordures',
    pt: 'Bordas',
    zh: '边框',
  },
  shadow: {
    ru: 'Тени',
    en: 'Shadows',
    de: 'Schatten',
    es: 'Sombras',
    fr: 'Ombres',
    pt: 'Sombras',
    zh: '阴影',
  },
  opacity: {
    ru: 'Прозрачность',
    en: 'Opacity',
    de: 'Deckkraft',
    es: 'Opacidad',
    fr: 'Opacité',
    pt: 'Opacidade',
    zh: '不透明度',
  },
  screen: {
    ru: 'Брейкпоинты',
    en: 'Breakpoints',
    de: 'Haltepunkte',
    es: 'Puntos de interrupción',
    fr: 'Points de rupture',
    pt: 'Pontos de quebra',
    zh: '断点',
  },
  breakpoint: {
    ru: 'Брейкпоинты',
    en: 'Breakpoints',
    de: 'Haltepunkte',
    es: 'Puntos de interrupción',
    fr: 'Points de rupture',
    pt: 'Pontos de quebra',
    zh: '断点',
  },
  container: {
    ru: 'Контейнеры',
    en: 'Containers',
    de: 'Container',
    es: 'Contenedores',
    fr: 'Conteneurs',
    pt: 'Contêineres',
    zh: '容器',
  },
  column: {
    ru: 'Колонки',
    en: 'Columns',
    de: 'Spalten',
    es: 'Columnas',
    fr: 'Colonnes',
    pt: 'Colunas',
    zh: '列',
  },
  animation: {
    ru: 'Анимации',
    en: 'Animations',
    de: 'Animationen',
    es: 'Animaciones',
    fr: 'Animations',
    pt: 'Animações',
    zh: '动画',
  },
  keyframes: {
    ru: 'Кадры анимаций',
    en: 'Keyframes',
    de: 'Schlüsselbilder',
    es: 'Fotogramas clave',
    fr: 'Images clés',
    pt: 'Quadros-chave',
    zh: '关键帧',
  },
  duration: {
    ru: 'Длительность',
    en: 'Duration',
    de: 'Dauer',
    es: 'Duración',
    fr: 'Durée',
    pt: 'Duração',
    zh: '持续时间',
  },
  motion: {
    ru: 'Анимация',
    en: 'Motion',
    de: 'Bewegung',
    es: 'Movimiento',
    fr: 'Mouvement',
    pt: 'Movimento',
    zh: '动效',
  },
  easing: {
    ru: 'Кривые анимации',
    en: 'Easing',
    de: 'Beschleunigungskurven',
    es: 'Curvas de aceleración',
    fr: 'Courbes de progression',
    pt: 'Curvas de aceleração',
    zh: '缓动',
  },
  transition: {
    ru: 'Переходы',
    en: 'Transitions',
    de: 'Übergänge',
    es: 'Transiciones',
    fr: 'Transitions',
    pt: 'Transições',
    zh: '过渡',
  },
};

export const sectionTitle = (key: string, locale: Locale): string =>
  SECTION_TITLES[key]?.[locale] ?? key.charAt(0).toUpperCase() + key.slice(1);

export const modeTitle = (mode: string, locale: MessageLocale): string => {
  const messages = getMessages(locale);
  if (mode === 'light') return messages.light;
  if (mode === 'dark') return messages.dark;
  return mode;
};

function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

// ─── Контекст для ИИ: llms.txt и tokens.md ───────────────────────────────────

const contextDictionary = {
  en: {
    tokens: (count: number) => `${count} ${count === 1 ? 'token' : 'tokens'}`,
    sections: (count: number) => `${count} ${count === 1 ? 'section' : 'sections'}`,
    themes: 'themes',
    defaultDescription: (title: string) => `Design tokens of ${title}.`,
    summary: (tokens: string, sections: string, themes: string) =>
      `Design tokens in DTCG format: ${tokens} in ${sections}${themes}. ` +
      'Each token is a CSS custom property; use `var(--…)` instead of hardcoded values.',
    tokensHeading: 'Tokens',
    sectionsHeading: 'Sections',
    tokensMd: (guidelines: boolean) =>
      `compact reference for coding agents — every token with its CSS variable and values per theme, plus usage rules${guidelines ? ' and design guidelines' : ''}`,
    llmsFull: 'everything in one file: the tokens.md reference, the changelog and links',
    designMd: 'tokens and guidelines in the DESIGN.md format (Google Labs) for AI agents',
    tokensJson: (format: number) => `the same as a flat JSON list (format ${format}) for tools`,
    added: 'Added',
    removed: 'Removed',
    changed: 'Changed',
    changelog: 'Changelog',
    changelogHint: 'what changed in the tokens',
    title: (title: string) => `${title} — design tokens`,
    generated: (version: string, json?: string) =>
      `Generated by tokenbook ${version} from DTCG tokens.${json ? ` [Machine-readable tokens](${json}).` : ''}`,
    rulesHeading: 'Rules',
    ruleVariables: (example: string) =>
      `Style only with these CSS variables: \`${example}\`. Never hardcode a value from the tables (no hex colors, px sizes or font names copied from here).`,
    ruleClosest:
      'If no token fits, use the closest one and say so. Do not invent variables that are not listed.',
    ruleThemed: (modes: string) =>
      `Themed tokens have one variable whose value switches with the theme (${modes}). Use the variable, not the value of one theme.`,
    ruleReferences:
      '`←` shows what a token references. Use the semantic token, not the palette token it references.',
    ruleComposite:
      'Composite text styles are split into one variable per property: use all the declarations listed for the style.',
    ruleDeprecated:
      'Tokens marked *deprecated* still work, but do not use them in new code. The note says what to use instead.',
    ruleCode: 'Names in code (SCSS, LESS, Tailwind and so on) follow the templates below.',
    guidelinesHeading: 'Guidelines',
    guidelinesFor: (id: string) => `Guidelines: \`${id}\``,
    codeHeading: 'Names in code',
    codeLine: (label: string, template: string, example: string, scope: string) =>
      `- ${label}: \`${template}\`, e.g. \`${example}\`${scope ? ` — for ${scope}` : ''}`,
    token: 'Token',
    variable: 'CSS variable',
    value: 'Value',
    references: 'References',
    deprecated: 'deprecated',
    textStyles: 'Text styles — apply all declarations of a style together:',
    contrastHeading: 'Contrast (WCAG 2.x)',
    contrastHint: 'Checked text/background pairs. Use pairs marked AA or AAA for body text.',
    text: 'Text',
    background: 'Background',
    largeOnly: 'AA large text only',
    fail: 'fail',
  },
  ru: {
    tokens: (count: number) => `${count} ${plural(count, 'токен', 'токена', 'токенов')}`,
    sections: (count: number) => `${count} ${plural(count, 'раздел', 'раздела', 'разделов')}`,
    themes: 'темы',
    defaultDescription: (title: string) => `Дизайн-токены ${title}.`,
    summary: (tokens: string, sections: string, themes: string) =>
      `Дизайн-токены в формате DTCG: ${tokens}, ${sections}${themes}. ` +
      'Каждый токен — CSS-переменная; используйте `var(--…)` вместо значений.',
    tokensHeading: 'Токены',
    sectionsHeading: 'Разделы',
    tokensMd: (guidelines: boolean) =>
      `короткий справочник для ИИ-агентов: все токены с CSS-переменными и значениями по темам, правила использования${guidelines ? ' и правила проекта' : ''}`,
    llmsFull: 'всё одним файлом: справочник tokens.md, журнал изменений и ссылки',
    designMd: 'токены и правила в формате DESIGN.md (Google Labs) для ИИ-агентов',
    tokensJson: (format: number) =>
      `то же плоским списком JSON (формат ${format}) для инструментов`,
    added: 'Добавлено',
    removed: 'Удалено',
    changed: 'Изменено',
    changelog: 'Журнал изменений',
    changelogHint: 'что поменялось в токенах',
    title: (title: string) => `${title} — дизайн-токены`,
    generated: (version: string, json?: string) =>
      `Собрано tokenbook ${version} из токенов DTCG.${json ? ` [Токены в JSON](${json}).` : ''}`,
    rulesHeading: 'Правила',
    ruleVariables: (example: string) =>
      `Стилизуйте только этими CSS-переменными: \`${example}\`. Не вписывайте значения из таблиц (никаких hex-цветов, px-размеров и названий шрифтов отсюда).`,
    ruleClosest:
      'Если подходящего токена нет, возьмите ближайший и скажите об этом. Не придумывайте переменные, которых нет в списке.',
    ruleThemed: (modes: string) =>
      `У токена с темами одна переменная, значение которой меняется с темой (${modes}). Используйте переменную, а не значение одной темы.`,
    ruleReferences:
      '`←` — на что ссылается токен. Берите смысловой токен, а не токен палитры, на который он ссылается.',
    ruleComposite:
      'Составные стили текста разложены на переменные по свойствам: используйте все объявления стиля.',
    ruleDeprecated:
      'Токены с пометкой *устарел* ещё работают, но в новом коде их не используйте. В пояснении сказано, чем заменить.',
    ruleCode: 'Имена в коде (SCSS, LESS, Tailwind и другие) — по шаблонам ниже.',
    guidelinesHeading: 'Правила проекта',
    guidelinesFor: (id: string) => `Правила проекта: \`${id}\``,
    codeHeading: 'Имена в коде',
    codeLine: (label: string, template: string, example: string, scope: string) =>
      `- ${label}: \`${template}\`, например \`${example}\`${scope ? ` — для ${scope}` : ''}`,
    token: 'Токен',
    variable: 'CSS-переменная',
    value: 'Значение',
    references: 'Ссылки',
    deprecated: 'устарел',
    textStyles: 'Стили текста — применяйте все объявления стиля вместе:',
    contrastHeading: 'Контраст (WCAG 2.x)',
    contrastHint: 'Проверенные пары «текст на фоне». Для основного текста — пары с AA или AAA.',
    text: 'Текст',
    background: 'Фон',
    largeOnly: 'AA, только крупный текст',
    fail: 'мало',
  },
};

export type ContextMessages = (typeof contextDictionary)['en'];
export const contextEnglish = contextDictionary.en;

/** Служебный текст llms.txt и tokens.md на языке документации. */
export const getContextMessages = (locale: MessageLocale): ContextMessages =>
  pickMessages('context', contextDictionary as Record<string, ContextMessages>, locale);
