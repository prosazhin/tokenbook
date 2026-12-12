// Импорт токенов из Figma Variables и Tokens Studio: общий для CLI (`tokenbook import`) и страницы «Импорт» в `dev`.
// Токен Figma, как и ключ ИИ, берётся только из переменной окружения и нигде не хранится; в файле — лишь ключ файла Figma.

import { access, lstat, readFile } from 'node:fs/promises';
import { constants, existsSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { environment } from './env.ts';
import { CHANGELOG_DIR } from './changelog.ts';
import { changelogChange } from './changelog-write.ts';
import { diffModels } from './diff.ts';
import { parse as parseYaml } from 'yaml';
import { fromFigmaVariables } from './figma-variables.ts';
import { fromCss } from './import-css.ts';
import { formatJson } from './json-edit.ts';
import { isObject, type Json } from './json.ts';
import { buildModel } from './load.ts';
import { loadConfig, tokenSourceFiles } from './token-sources.ts';
import {
  projectTokenFiles,
  physicalDirectory,
  commitProjectFiles,
  planProjectChange,
  snapshotProjectFile,
  verifyProjectFile,
  type ProjectFileSnapshot,
} from './project-files.ts';
import { insideRoot, outside } from './project-paths.ts';
import { recoverProject, withProjectLock } from './project-lock.ts';
import { configFile } from './settings.ts';
import { fromTokensStudio } from './tokens-studio.ts';
import type { ResolvedConfig, TokenbookConfig, TokenbookModel } from './types.ts';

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
      (key.startsWith('$') && key !== '$root') || !isObject(value)
        ? sum
        : sum + ('$value' in value ? 1 : countTokens(value)),
    0
  );

/** Переводит вход в файлы токенов; ничего не пишет. */
export function planImport(format: ImportFormat, parts: ImportPart[]): ImportPlan {
  const outputs: Record<string, Json> = {};
  const warnings: string[] = [];
  const themes: string[] = [];
  const addOutput = (path: string, tree: Json) => {
    if (Object.hasOwn(outputs, path)) {
      throw new Error(`Multiple inputs use the same output file: ${path}. Rename one and retry.`);
    }
    outputs[path] = tree;
  };
  if (format === 'css') {
    const files = parts
      .map((part) => ({ path: `${fileName(part.name)}.json`, text: part.text ?? '' }))
      .sort((a, b) => (a.path === b.path ? 0 : a.path < b.path ? -1 : 1));
    const result = fromCss(files.map((file) => file.text));
    for (const [index, base] of result.bases.entries()) {
      if (countTokens(base) > 0) addOutput(files[index].path, base);
    }
    for (const [name, tree] of Object.entries(result.themes)) {
      const theme = fileName(name);
      addOutput(`themes/${theme}.json`, tree);
      themes.push(theme);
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
      addOutput(`${fileName(part.name)}.json`, tree);
    }
  } else if (format === 'figma-variables') {
    for (const part of parts) {
      const result = fromFigmaVariables(part.json);
      for (const [name, tree] of Object.entries(result.files)) {
        addOutput(`${fileName(name)}.json`, tree);
      }
      for (const [name, tree] of Object.entries(result.themes)) {
        const theme = fileName(name);
        addOutput(`themes/${theme}.json`, tree);
        themes.push(theme);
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
        addOutput(`${fileName(set)}.json`, tree);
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
    exists: existsSync(insideRoot(resolve(target), path)),
  }));

interface ImportConfigFile extends ProjectFileSnapshot {
  after?: string;
}

async function loadImportConfig(source: string | TokenbookConfig, cwd?: string) {
  let snapshot: ImportConfigFile | undefined;
  const config = await loadConfig(source, cwd, async (file) => {
    snapshot = await snapshotProjectFile(file);
    return snapshot.before;
  });
  return { config, snapshot };
}

/** Пишет файлы плана в `target`; существующие не трогает. */
export async function writeImport(
  plan: ImportPlan,
  target: string,
  config?: string | ResolvedConfig
) {
  await recoverProject(resolve(target));
  if (config && typeof config !== 'string') await recoverProject(config.rootDir);
  const loadConfigForImport = async () =>
    typeof config === 'string' ? loadImportConfig(config) : { config, snapshot: undefined };
  const initial = await loadConfigForImport();
  const project = initial.config?.rootDir;
  // Даже независимая конвертация может стать источником проекта, пока идут записи.
  // В доступном на запись проекте журнал всегда лежит рядом с конфигом.
  const owner =
    project &&
    (await access(project, constants.W_OK).then(
      () => true,
      (error: NodeJS.ErrnoException) => {
        if (!['EACCES', 'EPERM', 'EROFS'].includes(error.code ?? '')) throw error;
        return false;
      }
    ))
      ? project
      : resolve(target);
  const { written, skipped } = await withProjectLock(owner, async () => {
    const current = owner === project ? await loadConfigForImport() : initial;
    return applyImport(plan, target, current.config, current.snapshot, {
      outputLocked: owner !== project,
    });
  });
  if (!isAbsolute(target)) {
    const cwd = process.cwd();
    return {
      written: written.map((file) => relative(cwd, file)),
      skipped: skipped.map((file) => relative(cwd, file)),
    };
  }
  return { written, skipped };
}

async function applyImport(
  plan: ImportPlan,
  target: string,
  config?: ResolvedConfig,
  snapshot?: ImportConfigFile,
  {
    outputLocked = false,
    before,
    checkedTarget,
  }: { outputLocked?: boolean; before?: TokenbookModel | Error | null; checkedTarget?: string } = {}
): Promise<{ written: string[]; skipped: string[]; changelogError?: string }> {
  const written: string[] = [];
  const skipped: string[] = [];
  const root = resolve(target);
  const physicalRoot = await physicalDirectory(root);
  if (checkedTarget !== undefined && checkedTarget !== physicalRoot) {
    throw new Error('The output folder changed during import. Try again.');
  }
  const pending = new Map<string, { target: string; after: string }>();
  for (const [path, tree] of Object.entries(plan.outputs)) {
    const file = insideRoot(root, path);
    const destination = join(await physicalDirectory(dirname(file)), basename(file));
    if (outside(relative(physicalRoot, destination))) {
      throw new Error(`The path must be inside the output folder: ${path}`);
    }
    if (
      await lstat(file).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      })
    ) {
      skipped.push(file);
      continue;
    }
    pending.set(file, { target: destination, after: `${JSON.stringify(tree, null, 2)}\n` });
  }

  let model: TokenbookModel | undefined;
  let verify: ((published: boolean) => Promise<void>) | undefined;
  const changes = [...pending].map(([file, entry]) => ({ file, before: null, ...entry }));
  const connection =
    snapshot?.after === undefined ? undefined : { ...snapshot, after: snapshot.after };
  if (!changes.length && !connection) return { written, skipped };
  if (config) {
    const projected = await projectTokenFiles(changes);
    const sources = await projected.sources(config);
    if (
      connection ||
      (await Promise.all(sources.flat().map(projected.futureContents))).some(
        (text) => text !== undefined
      )
    ) {
      if (outputLocked)
        throw new Error(
          'The output matches a configured source. The project must be writable to import into it.'
        );
      model = await buildModel(config, {
        preview: true,
        skipChangelog: true,
        resolveTokenFiles: projected.resolveTokenFiles,
        readTokenFile: projected.readTokenFile,
      });
      verify = (published) => projected.verify(config, published);
    }
  }

  const batch: Parameters<typeof commitProjectFiles>[0] = changes.map((change) => ({
    ...change,
    skipExisting: !connection && !model,
  }));
  if (connection) batch.push(connection);
  if (config && model && before && !(before instanceof Error)) {
    const journal = changelogChange(config.rootDir, diffModels(before, model));
    if (journal) batch.push(journal);
  }
  const committed = await commitProjectFiles(batch, {
    importOrigin: outputLocked ? config?.rootDir : undefined,
    verifyBefore: async () => {
      if (snapshot && (changes.length || connection))
        await verifyImportConfig(snapshot, snapshot.before);
      await verify?.(false);
    },
    verifyAfter: async () => {
      await verify?.(true);
      if (snapshot && (changes.length || connection))
        await verifyImportConfig(snapshot, snapshot.after ?? snapshot.before);
    },
  });
  written.push(...committed.written.filter((file) => pending.has(file)));
  skipped.push(...committed.skipped);
  return {
    written,
    skipped,
    ...(model && before instanceof Error ? { changelogError: before.message } : {}),
  };
}

async function verifyImportConfig(snapshot: ImportConfigFile, expected: string) {
  try {
    await verifyProjectFile(snapshot, expected);
  } catch (error) {
    throw new Error('The configuration changed during import. Try again.', { cause: error });
  }
}

/**
 * Папка результата внутри папки конфига: относительный путь без `..`.
 * Страница правки не должна писать токены куда угодно на диске.
 */
export function importTarget(rootDir: string, out: string): string {
  const value = (out.trim() || 'tokens').replace(/\/+$/, '');
  const target = resolve(rootDir, value);
  const inside = relative(rootDir, target);
  if (isAbsolute(value) || outside(inside) || inside === '') {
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
  return withProjectLock(dirname(file), async () => {
    const snapshot = await snapshotProjectFile(file);
    const raw = JSON.parse(snapshot.before) as Json;
    const added = connectImportConfig(raw, plan, out);
    if (!added.source && added.themes.length === 0) return added;
    const after = formatJson(raw, { expand: true }) + '\n';
    const config = await loadConfig(file, cwd, async () => after);
    const projected = await projectTokenFiles([]);
    await buildModel(config, {
      preview: true,
      skipChangelog: true,
      resolveTokenFiles: projected.resolveTokenFiles,
      readTokenFile: projected.readTokenFile,
    });
    await commitProjectFiles([{ ...snapshot, after }], {
      verifyBefore: async () => {
        await verifyImportConfig(snapshot, snapshot.before);
        await projected.verify(config, false);
      },
      verifyAfter: async () => {
        await projected.verify(config, true);
        await verifyImportConfig(snapshot, after);
      },
    });
    return added;
  });
}

function connectImportConfig(raw: Json, plan: ImportPlan, out: string) {
  const folder = out.trim().replace(/\/+$/, '') || 'tokens';
  const pattern = `${folder}/*.json`;
  const sources = Array.isArray(raw.source) ? (raw.source as string[]) : [];
  const added = { source: false, themes: [] as string[] };
  if (!sources.includes(pattern)) {
    raw.source = [...sources, pattern];
    added.source = true;
  }
  const themes = isObject(raw.themes) ? (raw.themes as Record<string, string[]>) : {};
  added.themes = [...new Set(plan.themes)].filter((name) => !Object.hasOwn(themes, name));
  if (added.themes.length > 0) {
    raw.themes = {
      ...themes,
      ...Object.fromEntries(added.themes.map((name) => [name, [`${folder}/themes/${name}.json`]])),
    };
  }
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
    const data: unknown = JSON.parse(await readFile(figmaFile(rootDir), 'utf8'));
    return isObject(data) && typeof data.fileKey === 'string'
      ? { fileKey: figmaFileKey(data.fileKey) }
      : {};
  } catch {
    return {};
  }
}

/** Ключ файла из адреса `figma.com/design/<ключ>/…` (или `file`, `make`, `board`) либо сам ключ. */
export function figmaFileKey(value: string): string {
  const text = value.trim();
  const fromUrl = text.match(
    /^(?:https?:\/\/)?(?:www\.)?figma\.com\/(?:design|file|make|board|proto)\/([\w-]+)(?=[/?#]|$)/i
  )?.[1];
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
  const key = fileKey === undefined ? undefined : figmaFileKey(fileKey);
  await withProjectLock(rootDir, async () => {
    const file = figmaFile(rootDir);
    const change = await planProjectChange(file, null);
    let next: unknown = {};
    if (change.before !== null) {
      try {
        next = typeof change.before === 'string' ? JSON.parse(change.before) : undefined;
      } catch (error) {
        throw new Error(`Invalid Figma settings: ${file}`, { cause: error });
      }
    }
    if (!isObject(next)) throw new Error(`Invalid Figma settings: ${file}`);
    if (key) next.fileKey = key;
    else if (key === '') delete next.fileKey;
    await commitProjectFiles([
      { file: join(dirname(file), '.gitignore'), before: null, after: '*\n', skipExisting: true },
      { ...change, after: `${JSON.stringify(next, null, 2)}\n` },
    ]);
  });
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
  /** Ошибка подключения: импорт не сохранён. */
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
  const { rootDir } = await loadConfig(source, cwd);
  const out = (request.out ?? '').trim() || 'tokens';
  const target = importTarget(rootDir, out);
  const [project, checkedTarget] = await Promise.all([
    physicalDirectory(rootDir),
    physicalDirectory(target),
  ]);
  if (project === checkedTarget || outside(relative(project, checkedTarget))) {
    throw new Error('The folder must be inside the project, e.g. tokens');
  }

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

  return withProjectLock(rootDir, async () => {
    const { config, snapshot } = await loadImportConfig(source, cwd);
    result.files = planFiles(plan, target);
    const modelOptions = { preview: true, skipChangelog: true };
    const before = await tokenSourceFiles(config.source, config.rootDir)
      .then((files) => (files.length > 0 ? buildModel(config, modelOptions) : null))
      .catch((error: Error) => error);
    let applied: Awaited<ReturnType<typeof applyImport>>;
    if (request.connect) {
      try {
        if (!snapshot) throw new Error('The config is not a file: settings are read-only');
        const raw = JSON.parse(snapshot.before) as Json;
        const added = connectImportConfig(raw, plan, out);
        const after =
          added.source || added.themes.length > 0
            ? `${formatJson(raw, { expand: true })}\n`
            : undefined;
        const next = await loadConfig(raw as unknown as TokenbookConfig, config.rootDir);
        applied = await applyImport(
          plan,
          target,
          next,
          { ...snapshot, after },
          { before, checkedTarget }
        );
        result.connected = added;
      } catch (error) {
        return { ...result, written: [], skipped: [], connectError: (error as Error).message };
      }
    } else {
      applied = await applyImport(plan, target, config, snapshot, { before, checkedTarget });
    }
    const { written, skipped, changelogError } = applied;
    result.written = written.map((file) => relative(rootDir, file));
    result.skipped = skipped.map((file) => relative(rootDir, file));
    if (changelogError !== undefined) result.changelogError = changelogError;
    return result;
  });
}
