// Импорт токенов из Figma Variables и Tokens Studio: общий для CLI (`tokenbook import`) и страницы «Импорт» в `dev`.
// Токен Figma, как и ключ ИИ, берётся только из переменной окружения и нигде не хранится; в файле — лишь ключ файла Figma.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { environment } from './env.ts';
import { CHANGELOG_DIR } from './changelog.ts';
import { writeAtomic, writeChangelog } from './edit.ts';
import { diffModels } from './diff.ts';
import { parse as parseYaml } from 'yaml';
import { fromFigmaVariables } from './figma-variables.ts';
import { fromCss } from './import-css.ts';
import { formatJson } from './json-edit.ts';
import { buildModel, isObject, loadConfig, type Json } from './load.ts';
import { configFile } from './settings.ts';
import { fromTokensStudio } from './tokens-studio.ts';
import type { TokenbookConfig } from './types.ts';

export const IMPORT_FORMATS = ['tokens-studio', 'figma-variables', 'css', 'yaml'] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

/** Часть входа: имя файла без `.json` (для Tokens Studio — имя набора) и его разобранное содержимое. */
export interface ImportPart {
  name: string;
  json: Json;
  /** Исходный текст: CSS и YAML разбираются из него, а не из `json`. */
  text?: string;
}

export interface ImportPlan {
  /** Путь относительно папки результата → дерево токенов. */
  outputs: Record<string, Json>;
  /** Темы, которые получились из режимов Figma (файлы в `themes/`). */
  themes: string[];
  warnings: string[];
}

/** Имя файла результата: без разделителей путей и точки в начале. */
const fileName = (name: string) =>
  name.replace(/[\\/:*?"<>|]+/g, '-').replace(/^\.+/, '') || 'tokens';

/** Токенов в дереве: узлы со `$value`. */
export const countTokens = (tree: Json): number =>
  Object.entries(tree).reduce(
    (sum, [key, value]) =>
      key.startsWith('$') || !isObject(value)
        ? sum
        : sum + ('$value' in value ? 1 : countTokens(value)),
    0
  );

/** Переводит вход в файлы токенов; ничего не пишет. */
export function planImport(format: ImportFormat, parts: ImportPart[]): ImportPlan {
  const outputs: Record<string, Json> = {};
  const warnings: string[] = [];
  const themes: string[] = [];
  if (format === 'css') {
    const files = parts
      .map((part) => ({ path: `${fileName(part.name)}.json`, text: part.text ?? '' }))
      .sort((a, b) => (a.path === b.path ? 0 : a.path < b.path ? -1 : 1));
    const result = fromCss(files.map((file) => file.text));
    for (const [index, base] of result.bases.entries()) {
      if (countTokens(base) > 0) outputs[files[index].path] = base;
    }
    for (const [name, tree] of Object.entries(result.themes)) {
      outputs[`themes/${fileName(name)}.json`] = tree;
      if (!themes.includes(fileName(name))) themes.push(fileName(name));
    }
    warnings.push(...result.warnings);
  } else if (format === 'yaml') {
    for (const part of parts) {
      let tree: unknown;
      try {
        tree = parseYaml(part.text ?? '');
      } catch (error) {
        throw new Error(`Invalid YAML in ${part.name}: ${(error as Error).message}`);
      }
      if (!isObject(tree)) throw new Error(`No tokens in ${part.name}: the file is not a map`);
      outputs[`${fileName(part.name)}.json`] = tree;
    }
  } else if (format === 'figma-variables') {
    for (const part of parts) {
      const result = fromFigmaVariables(part.json);
      for (const [name, tree] of Object.entries(result.files)) {
        outputs[`${fileName(name)}.json`] = tree;
      }
      for (const [name, tree] of Object.entries(result.themes)) {
        outputs[`themes/${fileName(name)}.json`] = tree;
        themes.push(fileName(name));
      }
      warnings.push(...result.warnings);
    }
  } else {
    for (const part of parts) {
      // Служебные файлы формата «несколько файлов»: `$metadata.json` и `$themes.json`.
      if (part.name === '$metadata') continue;
      if (part.name === '$themes') {
        if (Array.isArray(part.json) && part.json.length > 0) {
          warnings.push(
            '$themes are not converted: assign the sets to `themes` in tokenbook.config.json'
          );
        }
        continue;
      }
      const result = fromTokensStudio(part.json, part.name);
      for (const [set, tree] of Object.entries(result.sets))
        outputs[`${fileName(set)}.json`] = tree;
      warnings.push(...result.warnings);
    }
  }
  return { outputs, themes, warnings: [...new Set(warnings)] };
}

/** Файлы плана с пометкой, есть ли они уже в папке результата. */
export const planFiles = (plan: ImportPlan, target: string) =>
  Object.entries(plan.outputs).map(([path, tree]) => ({
    path,
    tokens: countTokens(tree),
    exists: existsSync(join(target, path)),
  }));

/** Пишет файлы плана в `target`; существующие не трогает. */
export async function writeImport(plan: ImportPlan, target: string) {
  const written: string[] = [];
  const skipped: string[] = [];
  for (const [path, tree] of Object.entries(plan.outputs)) {
    const file = join(target, path);
    if (existsSync(file)) {
      skipped.push(file);
      continue;
    }
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify(tree, null, 2)}\n`);
    written.push(file);
  }
  return { written, skipped };
}

/**
 * Папка результата внутри папки конфига: относительный путь без `..`.
 * Страница правки не должна писать токены куда угодно на диске.
 */
export function importTarget(rootDir: string, out: string): string {
  const value = (out.trim() || 'tokens').replace(/\/+$/, '');
  const target = resolve(rootDir, value);
  const inside = relative(rootDir, target);
  if (isAbsolute(value) || inside.startsWith('..') || isAbsolute(inside) || inside === '') {
    throw new Error('The folder must be inside the project, e.g. tokens');
  }
  if (inside.split(/[\\/]/)[0] === CHANGELOG_DIR) {
    throw new Error(`Choose a different folder. ${CHANGELOG_DIR} stores the changelog`);
  }
  return target;
}

/**
 * Подключает результат к конфигу: добавляет `<папка>/*.json` в `source` и режимы Figma в `themes`.
 * Конфиг сначала проверяется сборкой модели — при ошибке файл остаётся как был.
 */
export async function connectImport(
  source: string | TokenbookConfig,
  plan: ImportPlan,
  out: string,
  cwd?: string
): Promise<{ source: boolean; themes: string[] }> {
  const file = configFile(source, cwd);
  const raw = JSON.parse(await readFile(file, 'utf8')) as Json;
  const folder = out.trim().replace(/\/+$/, '') || 'tokens';
  const pattern = `${folder}/*.json`;
  const sources = Array.isArray(raw.source) ? (raw.source as string[]) : [];
  const added = { source: false, themes: [] as string[] };
  if (!sources.includes(pattern)) {
    raw.source = [...sources, pattern];
    added.source = true;
  }
  const themes = isObject(raw.themes) ? (raw.themes as Record<string, string[]>) : {};
  for (const name of plan.themes) {
    if (name in themes) continue;
    themes[name] = [`${folder}/themes/${name}.json`];
    added.themes.push(name);
  }
  if (added.themes.length > 0) raw.themes = themes;
  if (!added.source && added.themes.length === 0) return added;
  await buildModel(await loadConfig(raw as unknown as TokenbookConfig, dirname(file)), {
    preview: true,
    skipChangelog: true,
  });
  await writeAtomic(file, formatJson(raw, { expand: true }));
  return added;
}

// ─── Figma API ───────────────────────────────────────────────────────────────

const FIGMA_API = 'https://api.figma.com/v1/files';
/** Переменная окружения с токеном; вторая — запасное имя. Токен нигде не хранится. */
export const FIGMA_TOKEN_ENV = 'FIGMA_TOKEN';
const TOKEN_ENV = [FIGMA_TOKEN_ENV, 'TOKENBOOK_FIGMA_TOKEN'];

export interface FigmaStatus {
  /** Токен найден в окружении или в `.env.local` / `.env` рядом с конфигом. */
  configured: boolean;
  /** Имя переменной, из которой нужно брать токен. */
  env: string;
  /** Последние 4 символа токена; сам токен наружу не отдаётся. */
  hint?: string;
  fileKey: string;
}

interface Stored {
  fileKey?: string;
}

const figmaFile = (rootDir: string) => join(rootDir, '.tokenbook', 'figma.json');

async function stored(rootDir: string): Promise<Stored> {
  try {
    return JSON.parse(await readFile(figmaFile(rootDir), 'utf8')) as Stored;
  } catch {
    return {};
  }
}

/** Ключ файла из адреса `figma.com/design/<ключ>/…` (или `file`, `make`, `board`) либо сам ключ. */
export function figmaFileKey(value: string): string {
  const text = value.trim();
  const fromUrl = text.match(/figma\.com\/(?:design|file|make|board|proto)\/([\w-]+)/)?.[1];
  const key = fromUrl ?? text;
  if (key && !/^[\w-]+$/.test(key)) throw new Error('This does not look like a Figma file key');
  return key;
}

const figmaToken = async (rootDir: string, env: Record<string, string | undefined>) => {
  const merged = await environment(rootDir, env);
  return TOKEN_ENV.map((name) => merged[name]).find(Boolean);
};

export async function figmaStatus(
  rootDir: string,
  env: Record<string, string | undefined> = process.env
): Promise<FigmaStatus> {
  const token = await figmaToken(rootDir, env);
  return {
    configured: Boolean(token),
    env: FIGMA_TOKEN_ENV,
    hint: token ? token.slice(-4) : undefined,
    fileKey: (await stored(rootDir)).fileKey ?? '',
  };
}

/** Сохраняет файл Figma в `<папка конфига>/.tokenbook/figma.json` (рядом `.gitignore` с `*`). Токен сюда не пишется. */
export async function saveFigma(rootDir: string, { fileKey }: { fileKey?: string }): Promise<void> {
  const next: Stored = { ...(await stored(rootDir)) };
  if (fileKey !== undefined) {
    const key = figmaFileKey(fileKey);
    if (key) next.fileKey = key;
    else delete next.fileKey;
  }
  const dir = dirname(figmaFile(rootDir));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, '.gitignore'), '*\n');
  await writeFile(figmaFile(rootDir), `${JSON.stringify(next, null, 2)}\n`);
}

/** Переменные файла через REST API: `GET /v1/files/:key/variables/local`, нужен scope `file_variables:read`. */
export async function fetchFigmaVariables(
  rootDir: string,
  env: Record<string, string | undefined> = process.env,
  request: typeof fetch = fetch
): Promise<Json> {
  const local = await stored(rootDir);
  const token = await figmaToken(rootDir, env);
  if (!token) throw new Error(`Set ${FIGMA_TOKEN_ENV} in the environment first`);
  if (!local.fileKey) throw new Error('Add a Figma file key or address first');
  const response = await request(`${FIGMA_API}/${local.fileKey}/variables/local`, {
    headers: { 'X-Figma-Token': token },
  }).catch((error: Error) => {
    throw new Error(`Cannot reach Figma: ${error.message}`);
  });
  if (response.status === 403) {
    throw new Error(
      'Figma refused the request. The Variables API needs a token with the file_variables:read scope and an Enterprise plan; otherwise export the variables to JSON and paste them below.'
    );
  }
  if (response.status === 404) throw new Error('Figma file not found: check the file key');
  if (!response.ok) throw new Error(`Figma answered ${response.status} ${response.statusText}`);
  return (await response.json()) as Json;
}

// ─── Запрос страницы «Импорт» ────────────────────────────────────────────────

export interface ImportRequest {
  format: ImportFormat;
  /** `figma` — переменные по API с сохранённым токеном; `files` — присланный JSON. */
  from: 'figma' | 'files';
  files?: { name: string; text: string }[];
  /** Папка результата относительно папки конфига; по умолчанию `tokens`. */
  out?: string;
  /** `false` — только показать, что получится. */
  write?: boolean;
  /** Добавить результат в `source` и `themes` конфига. */
  connect?: boolean;
}

export interface ImportResult {
  files: { path: string; tokens: number; exists: boolean }[];
  warnings: string[];
  themes: string[];
  /** Заполнено после записи. */
  written?: string[];
  skipped?: string[];
  connected?: { source: boolean; themes: string[] };
  /** Конфиг не изменён, хотя файлы записаны: сообщение об ошибке сборки. */
  connectError?: string;
  /** Файлы импорта сохранены, но запись журнала создать не удалось. */
  changelogError?: string;
}

export async function runImport(
  source: string | TokenbookConfig,
  request: ImportRequest,
  cwd?: string
): Promise<ImportResult> {
  if (!IMPORT_FORMATS.includes(request.format)) throw new Error('Unknown import format');
  const config = await loadConfig(source, cwd);
  const { rootDir } = config;
  const out = (request.out ?? '').trim() || 'tokens';
  const target = importTarget(rootDir, out);

  let parts: ImportPart[];
  if (request.from === 'figma') {
    if (request.format !== 'figma-variables')
      throw new Error('Only Figma Variables come from Figma');
    parts = [{ name: 'figma', json: await fetchFigmaVariables(rootDir) }];
  } else {
    const files = request.files ?? [];
    if (files.length === 0 || files.every((file) => !file.text.trim())) {
      throw new Error('Paste JSON or choose a file first');
    }
    const textual = request.format === 'css' || request.format === 'yaml';
    parts = files
      .filter((file) => file.text.trim())
      .map((file) => {
        if (textual) {
          return {
            name: file.name.replace(/\.(css|ya?ml)$/i, '') || 'tokens',
            json: {},
            text: file.text,
          };
        }
        try {
          const json = JSON.parse(file.text) as Json;
          if (!Array.isArray(json) && !isObject(json)) throw new Error('not an object');
          return { name: file.name.replace(/\.json$/i, '') || 'tokens', json };
        } catch (error) {
          throw new Error(
            `Invalid JSON in ${file.name || 'the pasted text'}: ${(error as Error).message}`
          );
        }
      });
  }

  const plan = planImport(request.format, parts);
  if (Object.keys(plan.outputs).length === 0) {
    throw new Error(
      plan.warnings.length > 0 ? plan.warnings.join('; ') : 'Nothing to import: no tokens found'
    );
  }
  const result: ImportResult = {
    files: planFiles(plan, target),
    warnings: plan.warnings,
    themes: plan.themes,
  };
  if (!request.write) return result;

  const modelOptions = { preview: true, skipChangelog: true };
  const before = await buildModel(config, modelOptions).catch((error: Error) => error);
  const { written, skipped } = await writeImport(plan, target);
  result.written = written.map((file) => relative(rootDir, file));
  result.skipped = skipped.map((file) => relative(rootDir, file));
  if (request.connect) {
    try {
      result.connected = await connectImport(source, plan, out, cwd);
    } catch (error) {
      result.connectError = (error as Error).message;
    }
  }
  if (written.length > 0 || result.connected?.source || result.connected?.themes.length) {
    try {
      if (before instanceof Error) throw before;
      const after = await buildModel(await loadConfig(source, cwd), modelOptions);
      await writeChangelog(rootDir, diffModels(before, after));
    } catch (error) {
      result.changelogError = (error as Error).message;
    }
  }
  return result;
}
