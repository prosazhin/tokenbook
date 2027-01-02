import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { glob, type FileSystemAdapter } from 'tinyglobby';
import { CHANGELOG_DIR } from './changelog.ts';
import { isObject, type Json } from './json.ts';
import {
  hasDollarValue,
  hasLegacyTokens,
  normalizeTokens,
  type NormalizeOptions,
} from './normalize.ts';
import {
  projectRoot,
  readProjectSnapshot,
  recoverImportedSources,
  recoverProject,
} from './project-lock.ts';
import { deepMerge } from './token-document.ts';
import type { ResolvedConfig, TokenbookConfig } from './types.ts';

export const DEFAULT_MODE = 'default';

// ─── Конфиг ──────────────────────────────────────────────────────────────────

export async function loadConfig(
  config: string | TokenbookConfig,
  cwd = process.cwd(),
  readConfigFile = (file: string) => readFile(file, 'utf8')
): Promise<ResolvedConfig> {
  if (typeof config === 'string') {
    const file = isAbsolute(config) ? config : resolve(cwd, config);
    await recoverProject(dirname(file));
    const text = await readConfigFile(file);
    let json: TokenbookConfig;
    try {
      json = JSON.parse(text) as TokenbookConfig;
    } catch (error) {
      throw new Error(`[tokenbook] Invalid JSON in ${file}: ${(error as Error).message}`);
    }
    if (!isObject(json)) throw new Error(`[tokenbook] ${file} must be a JSON object`);
    return { ...json, rootDir: dirname(file), locale: json.locale ?? 'en' };
  }
  await recoverProject(cwd);
  return { ...config, rootDir: cwd, locale: config.locale ?? 'en' };
}

export function readConfiguredProject<T>(
  source: string | TokenbookConfig,
  cwd: string | undefined,
  read: (config: ResolvedConfig) => Promise<T>
): Promise<T> {
  return readProjectSnapshot(projectRoot(source, cwd), async () =>
    read(await loadConfig(source, cwd))
  );
}

// ─── Чтение и слияние файлов ─────────────────────────────────────────────────

/** Как читать чужие файлы токенов (см. `normalize.ts`). */
export const normalizing = (config: TokenbookConfig): NormalizeOptions => ({
  nameSeparator: config.nameSeparator,
});

export interface TokenFile {
  /** Абсолютный путь. */
  file: string;
  json: Json;
  /** Файл в формате Style Dictionary: `value` и `type` без знака доллара. */
  legacy?: boolean;
}

export async function tokenSourceFiles(
  patterns: string[],
  rootDir: string,
  fs?: FileSystemAdapter
) {
  const options = { cwd: rootDir, absolute: true, ignore: [`${CHANGELOG_DIR}/**`], fs };
  const files = await glob(patterns, options);
  return !fs && (await recoverImportedSources(rootDir, files)) ? glob(patterns, options) : files;
}

export type ResolveTokenFiles = (patterns: string[], rootDir: string) => Promise<string[]>;

/** Читает файлы по глобам в стабильном порядке; ошибки JSON — с путём к файлу. */
export async function readTokenSources(
  patterns: string[],
  rootDir: string,
  options: NormalizeOptions = {},
  readTokenFile = (file: string) => readFile(file, 'utf8'),
  resolveFiles: ResolveTokenFiles = tokenSourceFiles
): Promise<TokenFile[]> {
  const files = (await resolveFiles(patterns, rootDir)).toSorted();
  if (files.length === 0) {
    throw new Error(`[tokenbook] No token files match ${JSON.stringify(patterns)} in ${rootDir}`);
  }
  return Promise.all(
    files.map(async (file) => {
      const text = await readTokenFile(file);
      try {
        const json: unknown = JSON.parse(text);
        if (!isObject(json)) throw new Error('expected a JSON object with tokens or groups');
        const legacy = !hasDollarValue(json) && hasLegacyTokens(json);
        return { file, json: normalizeTokens(json, options), ...(legacy ? { legacy } : {}) };
      } catch (error) {
        throw new Error(`[tokenbook] Invalid JSON in ${file}: ${(error as Error).message}`);
      }
    })
  );
}

export function themeEntries(config: Pick<ResolvedConfig, 'themes'>) {
  const entries = Object.entries(config.themes ?? {});
  // JS перечисляет индексные ключи раньше строковых, даже если база записана первой.
  let base = entries.findIndex(([, files]) => files.length === 0);
  // Мастер ставит light первой, если отдельной базовой темы нет.
  if (base === -1) base = entries.findIndex(([name]) => name === 'light');
  if (
    base > 0 &&
    entries
      .slice(0, base)
      .every(([name]) => /^(0|[1-9]\d*)$/.test(name) && Number(name) < 2 ** 32 - 1)
  ) {
    entries.unshift(...entries.splice(base, 1));
  }
  return entries;
}

export async function* tokenLayers(
  config: ResolvedConfig,
  readTokenFile?: (file: string) => Promise<string>,
  resolveFiles?: ResolveTokenFiles
) {
  const options = normalizing(config);
  const baseFiles = await readTokenSources(
    config.source,
    config.rootDir,
    options,
    readTokenFile,
    resolveFiles
  );
  const base = mergeTokenFiles(baseFiles);
  const themes = themeEntries(config);
  if (!themes.length) themes.push([DEFAULT_MODE, []]);
  for (const [mode, patterns] of themes) {
    if (mode === themes[0][0] && patterns.length === 0) {
      yield { mode, tree: base, base, theme: undefined, files: baseFiles };
      continue;
    }
    const themeFiles = await readTokenSources(
      patterns,
      config.rootDir,
      options,
      readTokenFile,
      resolveFiles
    );
    const theme = mergeTokenFiles(themeFiles);
    yield {
      mode,
      tree: deepMerge(structuredClone(base), theme),
      base,
      theme,
      files: [...baseFiles, ...themeFiles],
    };
  }
}

export function mergeTokenFiles(files: readonly TokenFile[], target: Json = {}): Json {
  return files.reduce((tree, { json }) => deepMerge(tree, json), target);
}
