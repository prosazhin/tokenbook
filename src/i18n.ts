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
    cardLoadError: 'Не удалось загрузить карточку.',
    cardRetry: 'Повторить',
    cardOutdated: 'Обновите страницу, чтобы загрузить карточку.',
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
      title: 'MCP-сервер',
      tabLabel: 'Разделы страницы',
      filesTab: 'Файлы',
      mcpTab: 'MCP-сервер',
      modeLabel: 'Режим сервера',
      connect: 'Подключение',
      howTitle: 'Как это работает',
      how: 'MCP-сервер даёт ИИ-агенту (Claude Code, Cursor, Codex) ваши токены, правила и аудит. Агент спрашивает сервер, а не угадывает.',
      runTitle: 'Где и как запустить',
      runLead:
        'MCP-сервер работает на вашем домене: сайт и сервер отдаёт одна команда. Нужен хостинг с Node (VPS, Docker, любой Node-хостинг).',
      runBuild: '1. Соберите сайт на своём компьютере или в CI:',
      runStart: '2. Запустите на сервере за вашим доменом (порт — по вашему выбору):',
      runUrl:
        'Сервер отвечает на адресе вашего домена: https://ваш-домен/mcp. Агенты подключаются к нему.',
      runOff:
        'Без MCP добавьте --no-mcp: команды dev, build и start принимают --mcp и --no-mcp. Флаг сильнее настройки в конфиге.',
      runTestTitle: 'Пробный запуск на своём компьютере',
      runTest:
        'Чтобы проверить сервер до выкладки, запустите его на localhost с любым свободным портом. Это только проба: боевой сервер — команда start.',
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
          hint: 'Блок в ~/.codex/config.toml:',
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
        get_rules: 'правила для токена',
        list_rules: 'все правила или правила раздела',
        get_audit: 'результаты аудита',
        check_contrast: 'контраст пары цветов по темам',
      },
    },
    agentsFiles: 'Файлы',
    agentsHowTo: 'Как подключить',
    agentsFilesIntro:
      'Файлы собираются из ваших токенов по готовому шаблону, нейросеть не нужна. Они пересобираются при каждой правке токенов и при сборке сайта.',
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
    changelog: 'Журнал изменений',
    changelogLead: 'Изменения токенов по дням. Правки из интерфейса попадают сюда автоматически.',
    changelogEmpty: 'Изменений нет',
    added: 'Добавлено',
    removed: 'Удалено',
    changed: 'Изменено',
    typeChanged: 'тип',
    descriptionChanged: 'Описание',
    definitionChanged: 'Изменилось исходное определение',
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
    cardLoadError: 'Could not load token details.',
    cardRetry: 'Retry',
    cardOutdated: 'Reload the page to load token details.',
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
      title: 'MCP server',
      tabLabel: 'Page sections',
      filesTab: 'Files',
      mcpTab: 'MCP server',
      modeLabel: 'Server mode',
      connect: 'Connect',
      howTitle: 'How it works',
      how: 'The MCP server gives an AI agent (Claude Code, Cursor, Codex) your tokens, rules and audit. The agent asks the server instead of guessing.',
      runTitle: 'Where and how to run it',
      runLead:
        'The MCP server runs on your domain: one command serves both the site and the server. You need a host with Node (a VPS, Docker, any Node host).',
      runBuild: '1. Build the site on your computer or in CI:',
      runStart: '2. Start it on the server behind your domain (pick any port):',
      runUrl: 'The server answers at your domain: https://your-domain/mcp. Agents connect to it.',
      runOff:
        'For no MCP, add --no-mcp: the dev, build and start commands take --mcp and --no-mcp. The flag wins over the config.',
      runTestTitle: 'Test run on your computer',
      runTest:
        'To check the server before you publish it, start it on localhost with any free port. This is a test only: the real server is the start command.',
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
          hint: 'A block in ~/.codex/config.toml:',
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
        get_rules: 'rules for a token',
        list_rules: 'all rules or the rules of a section',
        get_audit: 'audit results',
        check_contrast: 'contrast of a color pair per theme',
      },
    },
    agentsFiles: 'Files',
    agentsHowTo: 'How to use',
    agentsFilesIntro:
      'The files are built from your tokens by a fixed template, no AI model is needed. They are rebuilt on every token edit and on every site build.',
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
    changelog: 'Changelog',
    changelogLead: 'Token changes by day. Edits made in Tokenbook appear here automatically.',
    changelogEmpty: 'No changes',
    added: 'Added',
    removed: 'Removed',
    changed: 'Changed',
    typeChanged: 'type',
    descriptionChanged: 'Description',
    definitionChanged: 'Source definition changed',
    resolvedValueChanged: 'Resolved value changed',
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
  color: { ru: 'Цвета', en: 'Colors' },
  colors: { ru: 'Цвета', en: 'Colors' },
  font: { ru: 'Типографика', en: 'Typography' },
  typography: { ru: 'Типографика', en: 'Typography' },
  size: { ru: 'Размеры', en: 'Sizes' },
  spacing: { ru: 'Отступы', en: 'Spacing' },
  rounded: { ru: 'Скругления', en: 'Radius' },
  radius: { ru: 'Скругления', en: 'Radius' },
  stroke: { ru: 'Обводки', en: 'Strokes' },
  border: { ru: 'Обводки', en: 'Borders' },
  shadow: { ru: 'Тени', en: 'Shadows' },
  opacity: { ru: 'Прозрачность', en: 'Opacity' },
  screen: { ru: 'Брейкпоинты', en: 'Breakpoints' },
  breakpoint: { ru: 'Брейкпоинты', en: 'Breakpoints' },
  container: { ru: 'Контейнеры', en: 'Containers' },
  column: { ru: 'Колонки', en: 'Columns' },
  animation: { ru: 'Анимации', en: 'Animations' },
  keyframes: { ru: 'Кадры анимаций', en: 'Keyframes' },
  duration: { ru: 'Длительность', en: 'Duration' },
  motion: { ru: 'Анимация', en: 'Motion' },
  easing: { ru: 'Кривые анимации', en: 'Easing' },
  transition: { ru: 'Переходы', en: 'Transitions' },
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
