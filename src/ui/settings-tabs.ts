/** Блоки страницы «Настройки» по порядку: id — якорь блока и пункт меню. */
export const SETTINGS_TABS = [
  'project',
  'languages',
  'themes',
  'generate',
  'sections',
  'pages',
  'card',
  'site',
  'audit',
  'versions',
  'import',
  'usage',
  'context',
  'mcp',
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];
