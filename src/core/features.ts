// Что в tokenbook можно включать и выключать: списки переключателей для конфига, модели и формы настроек.
// Только константы и типы, без зависимостей — файл импортируют и серверный код, и клиентская форма.
// По умолчанию включено всё; в конфиг пишется только `false`.

/** Адрес страницы со всеми токенами: разделы на ней — якоря (`/tokens/#colors`). */
export const TOKENS_PAGE = 'tokens';

/** Путь сайта из обычных ASCII-символов URL без кодирования, пустых сегментов и переходов `.` / `..`. */
export const BASE_PATH = /^\/(?:(?!\.{1,2}(?:\/|$))[A-Za-z0-9._~!$&'()*+,;=:@-]+(?:\/|$))*$/;

/** Проверки страницы «Аудит» и команды `tokenbook audit`; порядок — порядок на странице. */
export const AUDIT_CHECKS = [
  'text',
  'nonText',
  'apca',
  'graph',
  'cvd',
  'scale',
  'grid',
  'system',
  'usage',
] as const;
export type AuditCheckId = (typeof AUDIT_CHECKS)[number];

/** Форматы файлов стилей (`generate`): веб и мобильные платформы. */
export const GENERATE_FORMATS = ['css', 'tailwind', 'scss', 'less', 'swift', 'android'] as const;
export const DEFAULT_GENERATE_FORMAT = 'css';

/** Файлы контекста для ИИ. */
export const CONTEXT_FILES = [
  'llms.txt',
  'llms-full.txt',
  'tokens.md',
  'tokens.json',
  'DESIGN.md',
] as const;
export type ContextFile = (typeof CONTEXT_FILES)[number];

/** Что входит в файлы контекста помимо самих токенов. */
export const CONTEXT_PARTS = ['rules', 'changelog', 'code', 'links'] as const;
export type ContextPart = (typeof CONTEXT_PARTS)[number];

/** Блоки сайта, которые можно убрать. */
export const SITE_BLOCKS = ['search', 'theme'] as const;
export type SiteBlock = (typeof SITE_BLOCKS)[number];

/** Блоки карточки токена, которые можно выключить (`card` в конфиге). Значение показывается всегда. */
export const CARD_BLOCKS = ['code', 'rules', 'audit', 'history', 'references'] as const;
export type CardBlock = (typeof CARD_BLOCKS)[number];

/** Инструменты MCP-сервера. */
export const MCP_TOOLS = [
  'list_sections',
  'list_tokens',
  'find_tokens',
  'nearest_token',
  'get_token',
  'get_rules',
  'list_rules',
  'get_audit',
  'check_contrast',
  'resolve_reference',
  'get_changelog',
  'get_impact',
] as const;
export type McpToolId = (typeof MCP_TOOLS)[number];

/** Режим MCP из конфига: выключен только явным `off`; старое `local` теперь значит «включён». */
export const mcpMode = (value: string | undefined): 'off' | 'public' =>
  value === 'off' ? 'off' : 'public';

/** Список `false` в конфиге → полная карта «ключ → включено». */
export const flags = <K extends string>(
  keys: readonly K[],
  config: Partial<Record<K, boolean>> | undefined
): Record<K, boolean> =>
  Object.fromEntries(keys.map((key) => [key, config?.[key] !== false])) as Record<K, boolean>;

/** Полная карта → только выключенное (то, что нужно хранить в конфиге); пусто — ключа нет. */
export const offFlags = <K extends string>(map: Record<K, boolean>) => {
  const off = Object.entries(map).filter(([, on]) => !on);
  return off.length > 0 ? Object.fromEntries(off.map(([key]) => [key, false])) : undefined;
};

// Вопрос помощнику не должен раскрывать адрес пользовательской страницы.
export const assistantScreen = (page?: string) =>
  page &&
  ['overview', 'tokens', 'rules', 'audit', 'help', 'settings', 'css', 'ai', 'changelog'].includes(
    page
  )
    ? page
    : 'overview';
