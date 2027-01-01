// Настройки проекта — человеческая форма поверх tokenbook.config.json (страница «Настройки» в `dev`).
// Форма знает основные ключи; остальные (source, rules, code, contrast, css…) остаются в файле как были.

import { dirname, isAbsolute, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { setMember, removeMember } from './json-edit.ts';
import {
  commitProjectFiles,
  projectTokenFiles,
  snapshotProjectFile,
  verifyProjectFile,
} from './project-files.ts';
import { withProjectLock } from './project-lock.ts';
import {
  AUDIT_CHECKS,
  BASE_PATH,
  CONTEXT_FILES,
  CONTEXT_PARTS,
  DEFAULT_GENERATE_FORMAT,
  GENERATE_FORMATS,
  MCP_TOOLS,
  mcpMode,
  SITE_BLOCKS,
  CARD_BLOCKS,
  flags,
  offFlags,
  type AuditCheckId,
  type ContextFile,
  type ContextPart,
  type McpToolId,
  type SiteBlock,
  type CardBlock,
} from './features.ts';
import { isObject, type Json } from './json.ts';
import { buildModel } from './load.ts';
import { loadConfig, themeEntries } from './token-sources.ts';
import { checkLocaleCode, defaultLocales, knownLocales } from './translations.ts';
import type {
  BrandConfig,
  GenerateConfig,
  LinkConfig,
  Locale,
  McpMode,
  PublishConfig,
  ResolvedConfig,
  TokenbookConfig,
  VersionConfig,
} from './types.ts';

export interface ThemeSetting {
  name: string;
  /** Глобы файлов темы. */
  files: string[];
  /** Фон для образцов цветов: ссылка на токен или CSS-цвет. Пусто — по умолчанию. */
  surface: string;
}

export interface Settings {
  title: string;
  description: string;
  /** Путь сайта на домене; пустая строка — корень. */
  basePath?: string;
  locale: Locale;
  /** Языки сайта; все — значит ключа `locales` в конфиге нет. */
  locales: Locale[];
  /** Свои языки: код → файл переводов рядом с конфигом. */
  translations: Record<string, string>;
  themes: ThemeSetting[];
  links: LinkConfig[];
  /** Версии сайта для переключателя под меню. */
  versions: VersionConfig[];
  /** Название и логотип над меню; пустые поля — по умолчанию. */
  brand: Required<BrandConfig>;
  /** Файлы стилей на странице «CSS»: формат и куда их сохранять. */
  generate: Required<GenerateConfig>[];
  /** Режим MCP-сервера. */
  mcp: McpMode;
  /** Какие инструменты MCP включены. */
  mcpTools: Record<McpToolId, boolean>;
  /** Какие проверки аудита включены. */
  audit: Record<AuditCheckId, boolean>;
  /** Какие файлы контекста для ИИ создаются и что в них входит. */
  context: { files: Record<ContextFile, boolean>; include: Record<ContextPart, boolean> };
  /** Папка копий файлов контекста на диске; пусто — папка `output`. */
  contextDir: string;
  /** Какие блоки сайта показаны. */
  site: Record<SiteBlock, boolean>;
  /** Какие блоки показывает карточка токена. */
  card: Record<CardBlock, boolean>;
  /** Глобы своих Markdown-страниц; пусто — ключа `pages` в конфиге нет (`pages/*.md`). */
  pages: string[];
  /** Папки и файлы кода для проверки «Использование в коде»; пусто — проверки нет. */
  usage: string[];
  /** id разделов, которые не публикуются. */
  hidden: string[];
  publish: Required<PublishConfig>;
}

export const configFile = (source: string | TokenbookConfig, cwd = process.cwd()) => {
  if (typeof source !== 'string')
    throw new Error('The config is not a file: settings are read-only');
  return isAbsolute(source) ? source : resolve(cwd, source);
};

export async function readSettings(
  source: string | TokenbookConfig,
  cwd?: string
): Promise<Settings> {
  return settingsFromConfig(await loadConfig(source, cwd));
}

export function settingsFromConfig(config: ResolvedConfig): Settings {
  return {
    title: config.title ?? '',
    description: config.description ?? '',
    basePath: config.basePath ?? '',
    locale: config.locale,
    locales: [...new Set([config.locale, ...(config.locales ?? defaultLocales(config))])].filter(
      (item) => knownLocales(config).includes(item)
    ),
    translations: config.translations ?? {},
    themes: themeEntries(config).map(([name, files]) => ({
      name,
      files,
      surface:
        config.themeSurface && Object.hasOwn(config.themeSurface, name)
          ? config.themeSurface[name]
          : '',
    })),
    links: config.links ?? [],
    versions: config.versions ?? [],
    brand: {
      name: config.brand?.name ?? '',
      logo: config.brand?.logo ?? '',
      logoDark: config.brand?.logoDark ?? '',
    },
    generate: config.generate?.length
      ? config.generate.map((item) => ({ format: item.format, path: item.path ?? '' }))
      : [{ format: DEFAULT_GENERATE_FORMAT, path: '' }],
    mcp: mcpMode(config.mcp),
    mcpTools: flags(MCP_TOOLS, config.mcpTools),
    audit: flags(AUDIT_CHECKS, config.audit),
    context: {
      files: flags(CONTEXT_FILES, config.context?.files),
      include: flags(CONTEXT_PARTS, config.context?.include),
    },
    contextDir: config.context?.dir ?? '',
    site: flags(SITE_BLOCKS, config.site),
    card: flags(CARD_BLOCKS, config.card),
    pages: config.pages ?? [],
    usage: config.usage ?? [],
    hidden: (config.sections ?? [])
      .filter((section) => section.hidden)
      .map((section) => section.id),
    publish: {
      rules: config.publish?.rules !== false,
      changelog: config.publish?.changelog !== false,
      agents: config.publish?.agents !== false,
      css: config.publish?.css !== false,
      audit: config.publish?.audit !== false,
    },
  };
}

const THEME_NAME = /^[\p{L}\p{N}_-]+$/u;
const MCP_MODES = ['off', 'public'];

/** Проверяет форму и переносит её в конфиг; ошибка — сообщение для автора. */
/**
 * Пишет форму в сырой конфиг. `sections` — разделы сайта сейчас по порядку, `auto` — id разделов,
 * которые сайт построил бы сам без `sections` в конфиге.
 */
function apply(
  raw: Json,
  input: Settings,
  sections: { id: string; tokens: string[] }[],
  auto: string[]
) {
  const set = (key: string, value: unknown) => {
    if (value === undefined || value === '') delete raw[key];
    else raw[key] = value;
  };
  set('title', input.title.trim());
  set('description', input.description.trim());
  if (input.basePath !== undefined) {
    const basePath = typeof input.basePath === 'string' ? input.basePath.trim() : null;
    if (basePath === null || (basePath && !BASE_PATH.test(basePath))) {
      throw new Error('Enter a site path using Latin letters, such as /docs/v1, or leave it empty');
    }
    set('basePath', basePath);
  }

  const translations: Record<string, string> = {};
  for (const [code, rawPath] of Object.entries(input.translations ?? {})) {
    const path = rawPath.trim();
    checkLocaleCode(code, Object.keys(translations));
    if (!path || isAbsolute(path) || path.split(/[\\/]/).includes('..')) {
      throw new Error(`The translation of "${code}" must be a file next to the config: ${path}`);
    }
    translations[code] = path;
  }
  set('translations', Object.keys(translations).length > 0 ? translations : undefined);

  const known = knownLocales({ translations });
  if (!known.includes(input.locale)) throw new Error(`Unknown language: ${input.locale}`);
  const locales = known.filter((item) => input.locales.includes(item));
  if (!locales.includes(input.locale)) throw new Error('The default language must be enabled');
  raw.locale = input.locale;
  const defaults = defaultLocales({ translations });
  const sameAsDefault =
    locales.length === defaults.length && defaults.every((l) => locales.includes(l));
  set('locales', sameAsDefault ? undefined : locales);

  const themes = new Map<string, string[]>();
  const surface = new Map<string, string>();
  for (const theme of input.themes) {
    const name = theme.name.trim();
    const files = theme.files.map((file) => file.trim()).filter(Boolean);
    if (!THEME_NAME.test(name))
      throw new Error(`Theme name must be letters, digits, - or _: "${name}"`);
    if (themes.has(name)) throw new Error(`Theme "${name}" is listed twice`);
    if (files.length === 0 && themes.size > 0)
      throw new Error(`Theme "${name}" needs at least one file`);
    themes.set(name, files);
    if (theme.surface.trim()) surface.set(name, theme.surface.trim());
  }
  if (
    !themes.size &&
    (!isObject(raw.themes) || !Object.keys(raw.themes).length) &&
    isObject(raw.themeSurface) &&
    typeof raw.themeSurface.default === 'string'
  )
    surface.set('default', raw.themeSurface.default);
  set('themes', themes.size > 0 ? Object.fromEntries(themes) : undefined);
  set('themeSurface', surface.size > 0 ? Object.fromEntries(surface) : undefined);

  const links = input.links
    .map((link) => ({
      title: link.title.trim(),
      url: link.url.trim(),
      ...(link.hidden ? { hidden: true } : {}),
    }))
    .filter((link) => link.title || link.url);
  for (const link of links) {
    if (!link.title || !link.url) throw new Error('A link needs both a title and an address');
  }
  set('links', links.length > 0 ? links : undefined);

  const versions = input.versions
    .map((version) => ({ name: version.name.trim(), url: version.url.trim() }))
    .filter((version) => version.name || version.url);
  const versionUrls = new Set<string>();
  for (const version of versions) {
    if (versionUrls.has(version.url)) throw new Error(`Duplicate version address: ${version.url}`);
    versionUrls.add(version.url);
    if (
      !version.name ||
      !(
        /^(https?:\/\/[^/?#\s\\]+|\/(?![\/\\]))\S*$/i.test(version.url) &&
        URL.canParse(version.url, 'https://localhost')
      )
    ) {
      throw new Error(
        `A version needs a name and an address: http(s) or a path starting with "/" ("${version.name}")`
      );
    }
  }
  set('versions', versions.length > 0 ? versions : undefined);

  const brand: BrandConfig = { ...(isObject(raw.brand) ? raw.brand : {}) };
  for (const key of ['name', 'logo', 'logoDark'] as const) {
    const value = input.brand[key].trim();
    if (value) brand[key] = value;
    else delete brand[key];
  }
  for (const key of ['logo', 'logoDark'] as const) {
    if (brand[key] && !/^(https?:\/\/|data:image\/)/.test(brand[key]!)) {
      if (isAbsolute(brand[key]!) || brand[key]!.split(/[\\/]/).includes('..')) {
        throw new Error(`The logo must be a file next to the config or an address: ${brand[key]}`);
      }
    }
  }
  set('brand', Object.keys(brand).length > 0 ? brand : undefined);

  const generate: GenerateConfig[] = [];
  for (const item of input.generate) {
    if (!(GENERATE_FORMATS as readonly string[]).includes(item.format))
      throw new Error(`Unknown format: ${item.format}`);
    const path = item.path.trim();
    if (generate.some((other) => other.format === item.format && (other.path ?? '') === path))
      continue;
    if (path && (isAbsolute(path) || path.split(/[\\/]/).includes('..'))) {
      throw new Error(`The path must be inside the config folder: ${path}`);
    }
    generate.push(path ? { format: item.format, path } : { format: item.format });
  }
  // Только css без пути — это умолчание, ключ в конфиге не нужен.
  const isDefault =
    generate.length === 1 && generate[0].format === DEFAULT_GENERATE_FORMAT && !generate[0].path;
  set('generate', generate.length > 0 && !isDefault ? generate : undefined);

  if (!MCP_MODES.includes(input.mcp)) throw new Error(`Unknown MCP mode: ${input.mcp}`);
  set('mcp', input.mcp === 'public' ? undefined : input.mcp);

  set('mcpTools', offFlags(flags(MCP_TOOLS, input.mcpTools)));
  set('audit', offFlags(flags(AUDIT_CHECKS, input.audit)));
  const contextFiles = offFlags(flags(CONTEXT_FILES, input.context?.files));
  const contextInclude = offFlags(flags(CONTEXT_PARTS, input.context?.include));
  const contextDir = (input.contextDir ?? '').trim();
  if (contextDir && (isAbsolute(contextDir) || contextDir.split(/[\\/]/).includes('..'))) {
    throw new Error(`The path must be inside the config folder: ${contextDir}`);
  }
  set(
    'context',
    contextFiles || contextInclude || contextDir
      ? {
          ...(contextFiles ? { files: contextFiles } : {}),
          ...(contextInclude ? { include: contextInclude } : {}),
          ...(contextDir ? { dir: contextDir } : {}),
        }
      : undefined
  );
  // Ключи ИИ-функций из прежних версий: их больше нет, при сохранении убираем.
  set('ai', undefined);
  set('aiProvider', undefined);
  set('aiModel', undefined);
  set('site', offFlags(flags(SITE_BLOCKS, input.site)));
  set('card', offFlags(flags(CARD_BLOCKS, input.card)));

  const list = (items: string[]) => items.map((item) => item.trim()).filter(Boolean);
  set(
    'pages',
    list(input.pages).length > 0 || (Array.isArray(raw.pages) && !raw.pages.length)
      ? list(input.pages)
      : undefined
  );
  set('usage', list(input.usage).length > 0 ? list(input.usage) : undefined);

  // Скрытые разделы: меняем флаг у явных. Явные разделы идут раньше автоматических, поэтому
  // для скрытого автоматического раздела дописываем и все автоматические перед ним — порядок не меняется.
  const explicit = Array.isArray(raw.sections) ? (raw.sections as Json[]) : [];
  const autos = sections.filter((section) => !explicit.some((item) => item.id === section.id));
  for (const entry of explicit) {
    if (input.hidden.includes(entry.id as string)) entry.hidden = true;
    else delete entry.hidden;
  }
  const last = autos.findLastIndex((section) => input.hidden.includes(section.id));
  for (const section of autos.slice(0, last + 1)) {
    explicit.push({
      id: section.id,
      tokens: section.tokens,
      automatic: true,
      ...(input.hidden.includes(section.id) ? { hidden: true } : {}),
    });
  }
  // Ничего не скрыто, а список повторяет то, что сайт построит сам и в том же порядке, — список не нужен.
  const automatic = (item: Json, index: number) =>
    Object.keys(item).every(
      (key) => key === 'id' || key === 'tokens' || (key === 'automatic' && item.automatic === true)
    ) &&
    Array.isArray(item.tokens) &&
    item.tokens.length === 1 &&
    item.id === String(item.tokens[0]).replaceAll('.', '-') &&
    auto[index] === item.id;
  set('sections', explicit.length > 0 && !explicit.every(automatic) ? explicit : undefined);

  const off = Object.entries(input.publish).filter(([, on]) => !on);
  set('publish', off.length > 0 ? Object.fromEntries(off.map(([key]) => [key, false])) : undefined);
}

export class SettingsRevisionError extends Error {
  constructor() {
    super('Settings changed after you opened the editor. Reload the page and try again.');
  }
}

/** Проверяет новую конфигурацию сборкой модели до записи на диск. */
export async function writeSettings(
  source: string | TokenbookConfig,
  input: Settings,
  cwd?: string
): Promise<void>;
export async function writeSettings(
  source: string | TokenbookConfig,
  input: Settings,
  cwd: string | undefined,
  expected: Settings
): Promise<Settings>;
export async function writeSettings(
  source: string | TokenbookConfig,
  input: Settings,
  cwd?: string,
  expected?: Settings
): Promise<void | Settings> {
  const file = configFile(source, cwd);
  const saved = await withProjectLock(dirname(file), async () => {
    const plan = await planSettings(file, input, expected, true);
    await commitProjectFiles([plan.change], plan);
    return settingsFromConfig(plan.next);
  });
  if (expected !== undefined) return saved;
}

/** Готовит конфиг для общей записи с файлами проекта под одной блокировкой. */
export async function planSettings(
  file: string,
  input: Partial<Settings>,
  expected?: Partial<Settings>,
  full = false
) {
  const snapshot = await snapshotProjectFile(file);
  const raw = JSON.parse(snapshot.before) as Json;
  const config = await loadConfig(file, undefined, async () => snapshot.before);
  const previous = settingsFromConfig(config);
  if (
    expected !== undefined &&
    (full
      ? !isDeepStrictEqual(previous, expected)
      : (Object.keys(expected) as (keyof Settings)[]).some(
          (key) => !isDeepStrictEqual(previous[key], expected[key])
        ))
  )
    throw new SettingsRevisionError();
  const settings = full ? (input as Settings) : { ...previous, ...input };
  const projected = await projectTokenFiles([]);
  const options = {
    preview: true,
    resolveTokenFiles: projected.resolveTokenFiles,
    readTokenFile: projected.readTokenFile,
  };
  const current = await buildModel(config, { ...options, skipChangelog: true });
  const auto = await buildModel(
    { ...config, sections: undefined },
    { ...options, skipChangelog: true }
  );
  apply(
    raw,
    settings,
    current.sections.map((section) => ({
      id: section.id,
      tokens: section.groups.map((group) => group.id),
    })),
    auto.sections.map((section) => section.id)
  );
  // Форма содержит значения по умолчанию и не знает о пользовательских полях.
  // Записываем только изменённые части поверх исходного текста конфига.
  const changed = new Set<string>(
    (Object.keys(previous) as (keyof Settings)[]).filter(
      (key) => !isDeepStrictEqual(previous[key], settings[key])
    )
  );
  if (full)
    for (const key of ['ai', 'aiProvider', 'aiModel'])
      if (Object.hasOwn(config, key)) changed.add(key);
  if (changed.delete('hidden')) changed.add('sections');
  if (changed.has('themes')) changed.add('themeSurface');
  if (changed.has('translations')) changed.add('locales');
  const dirChanged = changed.delete('contextDir');
  if (dirChanged || changed.has('context')) {
    const context: Json = { ...config.context };
    const updated = isObject(raw.context) ? raw.context : {};
    for (const key of ['dir', 'files', 'include']) {
      if (key === 'dir' ? !dirChanged : !changed.has('context')) continue;
      if (Object.hasOwn(updated, key)) context[key] = updated[key];
      else delete context[key];
    }
    if (Object.keys(context).length) raw.context = context;
    else delete raw.context;
    changed.add('context');
  }
  let after = snapshot.before;
  for (const key of changed) {
    after = Object.hasOwn(raw, key)
      ? setMember(after, [], key, raw[key])
      : removeMember(after, [], key, { unique: true });
  }
  const next = await loadConfig(file, undefined, async () => after);
  await buildModel(next, options);
  return {
    next,
    change: { ...snapshot, after },
    verifyBefore: async () => {
      await verifyProjectFile(snapshot);
      await projected.verify(next, false);
    },
    verifyAfter: async () => {
      await projected.verify(next, true);
      await verifyProjectFile(snapshot, after);
    },
  };
}

/** Меняет часть настроек, остальные оставляет как есть: для полей на самих страницах (пути, режим MCP, папка копий). */
export async function patchSettings(
  source: string | TokenbookConfig,
  patch: Partial<Settings>,
  cwd?: string,
  expected?: Partial<Settings>
): Promise<void> {
  const file = configFile(source, cwd);
  await withProjectLock(dirname(file), async () => {
    const plan = await planSettings(file, patch, expected);
    await commitProjectFiles([plan.change], plan);
  });
}
