import type {
  AuditCheckId,
  CardBlock,
  ContextFile,
  ContextPart,
  McpToolId,
  SiteBlock,
} from './features.ts';
import type { TranslationStrings } from '../i18n-custom.ts';

/** Встроенные языки интерфейса; свои задаются файлами переводов (`translations` в конфиге). */
export type BuiltInLocale = 'ru' | 'en';

/** Код языка: встроенный или свой (`de`, `pt-BR`). */
export type Locale = string;

export type ViewType =
  | 'color'
  | 'typography'
  | 'scale'
  | 'radius'
  | 'stroke'
  | 'opacity'
  | 'shadow'
  | 'breakpoint'
  | 'column'
  | 'container'
  | 'motion'
  | 'table';

export interface SectionConfig {
  /** Адрес страницы: `/<id>`. */
  id: string;
  title?: string;
  description?: string;
  /** Верхнеуровневые группы токенов, которые попадают на страницу. */
  tokens: string[];
  view?: ViewType;
  /** Не публиковать раздел: в сборке и файлах контекста его нет, в `dev` он виден с пометкой. */
  hidden?: boolean;
  /** Настройки зафиксировали место раздела. Его содержимое по-прежнему определяется автоматически. */
  automatic?: true;
}

/** Что попадает в публичную сборку и файлы контекста; по умолчанию — всё. */
export interface PublishConfig {
  /** Правила `rules/*.md`: страница, шапки разделов, карточки и файлы для ИИ. */
  rules?: boolean;
  changelog?: boolean;
  /** Страница «Контекст для ИИ» и файлы llms.txt, tokens.md, tokens.json (CLI не создаёт их маршруты). */
  agents?: boolean;
  css?: boolean;
  /** Страница «Аудит»: проверки токенов по значениям и ссылкам. */
  audit?: boolean;
}

/** Версия документации: сайт этой версии собран отдельно и лежит по `url`. */
export interface VersionConfig {
  name: string;
  /** Путь на том же хосте (`/` — последняя версия, `/v1.2.0/`) или полный адрес. */
  url: string;
}

export interface LinkConfig {
  title: string;
  url: string;
  /** Ссылка остаётся в конфиге, но на сайте не показывается. */
  hidden?: boolean;
}

export interface ContrastConfig {
  /** Токен цвета текста: `color.text.primary` или `{color.text.primary}`. */
  text: string;
  /** Токен цвета фона. */
  background: string;
  /** Подпись пары вместо имён токенов. */
  label?: string;
}

export interface ContrastResult {
  text: string;
  background: string;
  /** Контраст 1–21; `null`, если цвет не в sRGB или фон прозрачный. */
  ratio: number | null;
  /** Фон прозрачный: контраст зависит от того, что под ним, поэтому не проверен. */
  translucent?: boolean;
  aa?: boolean;
  aaLarge?: boolean;
  aaa?: boolean;
  aaaLarge?: boolean;
}

export interface ContrastPair {
  text: string;
  background: string;
  label?: string;
  /** Ключ — тема. */
  results: Record<string, ContrastResult>;
}

/**
 * Имя токена в коде помимо CSS-переменной: SCSS, LESS, класс Tailwind. Для каждой подписи
 * берётся первый подходящий шаблон, поэтому частные (`color.text`) пишутся выше общих (`color`).
 */
export interface CodeNameConfig {
  /** Подпись: `SCSS`, `Tailwind`. */
  label: string;
  /**
   * Шаблон: `{path}` — путь через дефис (`color-primary-300`), `{name}` — то же без первой
   * группы (`primary-300`), `{id}` — id токена (`color.primary.300`). Пример: `bg-{name}`.
   */
  template: string;
  /** Для каких групп или токенов (id или префиксы id). По умолчанию — для всех. */
  tokens?: string[];
  /** Для каких `$type`. По умолчанию — для всех. */
  types?: string[];
}

/** Фирменный блок над меню: своё название и логотип вместо `title`. */
export interface BrandConfig {
  /** Название в меню; по умолчанию — `title`. */
  name?: string;
  /** Логотип: картинка рядом с конфигом (svg, png, jpg, webp) или полный адрес. */
  logo?: string;
  /** Логотип для тёмной темы; без него светлый показывается в обеих. */
  logoDark?: string;
}

/** Формат файла со стилями, который сайт собирает из токенов. */
export type GenerateFormat = 'css' | 'tailwind' | 'scss' | 'less' | 'swift' | 'android';

export interface GenerateConfig {
  format: GenerateFormat;
  /** Куда сохранять файл в режиме правки (от папки конфига): `src/styles/tokens.css`. Без пути файл только показывается на странице «CSS». */
  path?: string;
}

/**
 * MCP-сервер токенов: только публичный, по HTTP на вашем домене (`tokenbook start`, маршрут `/mcp`).
 * `public` — включён (по умолчанию), `off` — выключен. Локального режима нет: `tokenbook mcp` — только пробный запуск на localhost.
 */
export type McpMode = 'off' | 'public';

/** Файлы контекста для ИИ и то, что в них входит: `false` выключает. По умолчанию включено всё. */
export interface ContextConfig {
  /** Какие файлы создавать: `{ "llms-full.txt": false }`. */
  files?: Partial<Record<ContextFile, boolean>>;
  /** Что входит в файлы: правила, компоненты, журнал, имена в коде, ссылки (`rules: false` убирает правила только из файлов, не со страниц). */
  include?: Partial<Record<ContextPart, boolean>>;
  /**
   * Папка для копий файлов на диске (кнопка «Обновить копии» в `dev` и `tokenbook context`), относительно конфига.
   * Без ключа — папка `output`. Сайт копии не использует: он отдаёт файлы сам.
   */
  dir?: string;
  /** @deprecated В dev копии всегда обновляются после сохранения. Значение игнорируется. */
  sync?: boolean;
}

export interface TokenbookConfig {
  /** Только для dev. Каждый URL ведёт на явно выбранный локальный пример или маршрут. */
  playground?: { button?: boolean; pages?: { title: string; url: string }[] };
  roles?: { token: string; allowed: string[]; exception?: { owner: string; reason: string } }[];
  figmaIds?: Record<string, string>;
  title?: string;
  description?: string;
  /** Язык интерфейса по умолчанию и служебного текста контекста для ИИ. */
  locale?: Locale;
  /**
   * Языки интерфейса с переключателем: остальные собираются копией сайта с префиксом `/<язык>/`.
   * По умолчанию — все (`ru`, `en`), первым — `locale`. `["ru"]` — без переключателя.
   */
  locales?: Locale[];
  /**
   * Свои языки интерфейса: код → JSON-файл переводов рядом с конфигом (`{ "de": "locales/de.json" }`).
   * Файл — плоский список «ключ → текст»; шаблон скачивается в режиме правки. Непереведённое остаётся английским.
   */
  translations?: Record<string, string>;
  /** Глобы базовых файлов токенов (как в mixin-dictionary / tailwind-dictionary). */
  source: string[];
  /** Режимы: имя темы → файлы поверх базы. Пустой список у первой темы оставляет базу без изменений. */
  themes?: Record<string, string[]>;
  /** Фон, на котором показываются цвета темы: ссылка на токен (`color.basic.0`) или CSS-цвет. */
  themeSurface?: Record<string, string>;
  /** Явный список страниц. По умолчанию — страница на каждую верхнеуровневую группу. */
  sections?: SectionConfig[];
  /** Принудительный вид для верхнеуровневой группы: `{ "rounded": "radius" }`. */
  views?: Record<string, ViewType>;
  links?: LinkConfig[];
  /**
   * Пары «текст на фоне» для проверки контраста по WCAG. Без ключа — автоматически:
   * цвета из групп `text`/`fg` на фонах тем (`themeSurface`).
   */
  contrast?: ContrastConfig[];
  /**
   * Правила использования — Markdown-файлы (по умолчанию `rules/*.md`). Имя файла — к чему правило:
   * `index.md` — главная, `<id раздела>.md` — раздел, `<id группы или токена>.md` — группа или токен.
   */
  rules?: string[];
  /**
   * Разделитель в плоских именах токенов: `"-"` читает `button-primary-hover` как `button.primary.hover`.
   * Нужен библиотекам, где каждый токен лежит одним ключом (Carbon); CSS-переменная остаётся прежней.
   */
  nameSeparator?: string;
  /** Имена токенов в коде по шаблонам — показываются на карточке и уходят в контекст для ИИ. */
  code?: CodeNameConfig[];
  /** Название и логотип в меню. */
  brand?: BrandConfig;
  /**
   * Какие файлы стилей собирает страница «CSS» и куда их сохранять. По умолчанию — только `css`
   * (переменные `:root` и `[data-theme]`). `tailwind` — `@theme` для Tailwind v4, `scss` и `less` — переменные,
   * которые ссылаются на CSS-переменные.
   */
  generate?: GenerateConfig[];
  /** MCP-сервер: `public` (по умолчанию) или `off`. */
  mcp?: McpMode;
  /** Проверки аудита: `{ "apca": false }` выключает проверку на странице, в `tokenbook audit` и в MCP. По умолчанию включены все. */
  audit?: Partial<Record<AuditCheckId, boolean>>;
  /** Файлы контекста для ИИ: какие создавать и что в них входит. */
  context?: ContextConfig;
  /** DESIGN.md: id опубликованного токена основного цвета. */
  designMd?: { primary?: string };
  /** Ключи прежних ИИ-функций: читаются без ошибки, при сохранении настроек убираются. */
  ai?: boolean;
  aiProvider?: string;
  aiModel?: string;
  /** Блоки сайта: `{ "search": false }`. По умолчанию показаны все. */
  site?: Partial<Record<SiteBlock, boolean>>;
  /** Блоки карточки токена: `false` прячет блок (имена в коде, правила, аудит, история, ссылки). */
  card?: Partial<Record<CardBlock, boolean>>;
  /** Инструменты MCP-сервера: `{ "get_audit": false }`. По умолчанию включены все. */
  mcpTools?: Partial<Record<McpToolId, boolean>>;
  /** Что публиковать: `{ "rules": false }` оставляет правила только вам — в `dev` они есть, в сборке нет. */
  publish?: PublishConfig;
  /**
   * Версии документации для переключателя под меню: `[{ "name": "latest", "url": "/" }, { "name": "1.2.0", "url": "/v1.2.0/" }]`.
   * Каждая версия — отдельная сборка (`tokenbook build --base-path /v1.2.0/` на нужном теге).
   */
  versions?: VersionConfig[];
  /** Свои страницы — Markdown-файлы (по умолчанию `pages/*.md`): меню после «Обзора», порядок по имени файла. */
  pages?: string[];
  /** Папки и файлы кода, по которым аудит ищет использование токенов (относительно конфига): `["src"]`. Без ключа проверки «Использование в коде» нет. */
  usage?: string[];
  /** Дополнительные префиксы CSS-переменных приложения, например theme- для --theme-color-primary-300. */
  usagePrefixes?: string[];
  /** Дополнительные JSON-файлы журнала из `tokenbook diff --json`, помимо tokenbook-changes/*.json. */
  changelog?: string[];
  /** CLI: CSS-файлы (например, шрифты), которые подключаются в собранный сайт. */
  css?: string[];
  /** CLI: папка для статической сборки. */
  output?: string;
  /** CLI: basePath для хостинга не в корне домена (GitHub Pages). */
  basePath?: string;
}

export interface ResolvedConfig extends TokenbookConfig {
  /** Папка, относительно которой ищутся файлы токенов. */
  rootDir: string;
  locale: Locale;
}

export interface ModeValue {
  /** Тип значения в этой теме. */
  type?: string;
  /** Отпечаток определения до раскрытия ссылок. */
  definitionHash?: string;
  /** Значение после раскрытия ссылок (DTCG-форма). */
  value: unknown;
  /** Готовое CSS-значение. */
  css: string;
  /** Цепочка ссылок: `['color.blue.600']`. */
  aliases: string[];
  references?: string[];
  /** Для составных значений (typography): поле → CSS. */
  fields?: Record<string, string>;
}

export interface TokenModel {
  id: string;
  path: string[];
  name: string;
  type: string;
  description?: string;
  cssVar: string;
  /** Меняется ли значение между темами. */
  themed: boolean;
  /** Ключ — имя темы, либо `default`, если тем нет. */
  modes: Record<string, ModeValue>;
  /** `$deprecated`: `true` или пояснение, чем заменить. */
  deprecated?: string | true;
  /** Имена в коде по шаблонам `code` из конфига. */
  code: { label: string; name: string }[];
  /** На какие токены ссылается напрямую (в любой теме, включая поля составных значений). */
  references: string[];
  /** Какие токены ссылаются на этот напрямую. */
  referencedBy: string[];
}

export interface GroupModel {
  id: string;
  path: string[];
  name: string;
  description?: string;
  tokens: TokenModel[];
  groups: GroupModel[];
}

export interface SectionModel {
  id: string;
  title: string;
  description?: string;
  view: ViewType;
  /** Группы верхнего уровня, попавшие на страницу. */
  groups: GroupModel[];
  count: number;
  /** Только в режиме правки: раздел не публикуется (`hidden` в конфиге). */
  hidden?: boolean;
}

export interface PageModel {
  /** Адрес: `/<id>/`. Из имени файла без номера и расширения. */
  id: string;
  title: string;
  /** Текст без первого заголовка `# …`. */
  markdown: string;
}

/** Фирменный блок после загрузки: картинки уже в виде data-URI (или адреса). */
export interface BrandModel {
  name: string;
  logo?: string;
  logoDark?: string;
}

export interface TokenbookModel {
  /** Версия файлов, проверенных перед показом локальной страницы. */
  devRevision?: string;
  designMd?: TokenbookConfig['designMd'];
  /** Пути групп, скрытых настройками разделов. Нужны и для уже удалённых токенов в журнале. */
  hiddenTokenGroups?: string[];
  title: string;
  /** Название и логотип над меню. */
  brand: BrandModel;
  /** Какие файлы стилей собирает страница «CSS». */
  generate: GenerateConfig[];
  /** Режим MCP-сервера (см. `McpMode`). */
  mcp: McpMode;
  /** Какие инструменты MCP включены. */
  mcpTools: Record<McpToolId, boolean>;
  /** Какие проверки аудита включены. */
  audit: Record<AuditCheckId, boolean>;
  /** В конфиге задан ключ `usage`: сканер кода работает, и проверка «Использование в коде» возможна. */
  usageScan: boolean;
  /** Какие файлы контекста создаются и что в них входит. */
  context: {
    files: Record<ContextFile, boolean>;
    include: Record<ContextPart, boolean>;
    /** Папка копий на диске; пусто — папка `output`. */
    dir: string;
    /** @deprecated В dev копии всегда обновляются после сохранения. */
    sync: boolean;
  };
  /** Какие блоки сайта показаны. */
  site: Record<SiteBlock, boolean>;
  /** Какие блоки показывает карточка токена. */
  card: Record<CardBlock, boolean>;
  description?: string;
  locale: Locale;
  /** Строки выбранного языка для этого проекта. */
  strings?: TranslationStrings;
  /** Языки интерфейса, первый — по умолчанию (без префикса в адресе). */
  locales: Locale[];
  modes: string[];
  surfaces: Record<string, string>;
  sections: SectionModel[];
  links: LinkConfig[];
  versions: VersionConfig[];
  /** Контраст пар «текст на фоне» по темам. */
  contrast: ContrastPair[];
  /** Правила: ключ — `index`, id раздела, группы или токена; значение — Markdown. */
  rules: Record<string, string>;
  /** Шаблоны имён в коде из конфига. */
  code: CodeNameConfig[];
  /** Свои страницы из `pages`. */
  pages: PageModel[];
  /** Журнал изменений, новые версии первыми. */
  changelog: ChangelogEntry[];
  hasImpact?: boolean;
  count: number;
  version: string;
  /** Что публикуется — по `publish` конфига. */
  publish: Required<PublishConfig>;
  /**
   * Режим правки (`dev`): в модели есть и то, что не публикуется (скрытые разделы,
   * правила и журнал при `publish: false`); сайт помечает такое. Без него — только публикуемое.
   */
  preview: boolean;
}

/** Значение токена в журнале изменений. */
export interface DiffValue {
  css: string;
  /** Первая ссылка: `color.blue.600`. */
  ref?: string;
}

export interface DiffToken {
  id: string;
  type: string;
  cssVar: string;
  /** Ключ — тема. */
  values: Record<string, DiffValue>;
  deprecated?: string | true;
  /** Прежний id при переименовании через интерфейс. */
  replaces?: string;
}

export interface DiffChange {
  /** Тема; `default` — без тем. */
  mode: string;
  before?: DiffValue;
  after?: DiffValue;
  /** Тип изменился в этой теме независимо от общего типа токена. */
  type?: { before: string; after: string };
  /** Исходное значение изменилось при одинаковом отображаемом значении. */
  definitionChanged?: true;
  /** Раскрытое значение изменилось при той же записи в CSS. */
  resolvedValueChanged?: true;
}

export interface ChangedToken {
  id: string;
  cssVar: string;
  /** Тип до и после, если поменялся. */
  type?: { before: string; after: string };
  /** `$deprecated` до и после, если поменялся (`false` — не устарел). */
  deprecated?: { before: string | boolean; after: string | boolean };
  /** Описание до и после. null означает, что описания нет. */
  description?: { before: string | null; after: string | null };
  changes: DiffChange[];
}

export interface TokenDiff {
  format: 1;
  /** Название записи: например, `1.4.0` (`tokenbook diff --name`). */
  name?: string;
  /** Дата сравнения, `YYYY-MM-DD`. */
  date?: string;
  /** Время записи с часовым поясом проекта. */
  recordedAt?: string;
  /** `label` — что сравнивали: путь, git-ref. */
  from: { title: string; label?: string; count: number };
  to: { title: string; label?: string; count: number };
  added: DiffToken[];
  removed: DiffToken[];
  changed: ChangedToken[];
}

/** Запись журнала на сайте: сравнение и id для якоря. */
export interface ChangelogEntry extends TokenDiff {
  id: string;
}
