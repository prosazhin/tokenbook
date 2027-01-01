// Импорт токенов из Figma Variables и Tokens Studio: общий для CLI (`tokenbook import`) и страницы «Импорт» в `dev`.
// Токен Figma, как и ключ ИИ, берётся только из переменной окружения и нигде не хранится; в файле — лишь ключ файла Figma.

import { access, lstat, readFile } from 'node:fs/promises';
import { constants, existsSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { convertPathToPattern } from 'tinyglobby';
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
import { normalizeTokens } from './normalize.ts';
import { flatten } from './token-document.ts';
import {
  DEFAULT_MODE,
  loadConfig,
  tokenSourceFiles,
  type ResolveTokenFiles,
} from './token-sources.ts';
import {
  projectTokenFiles,
  physicalDirectory,
  commitProjectFiles,
  planProjectChange,
  snapshotProjectFile,
  verifyProjectFile,
  type ProjectFileChange,
  type ProjectFileSnapshot,
} from './project-files.ts';
import { insideRoot, outside } from './project-paths.ts';
import { fingerprint } from './project-recovery.ts';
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
  /** Темы, которые получились из режимов Figma и CSS (файлы в `themes/`). */
  themes: string[];
  /** В CSS есть базовые значения помимо файлов тем. */
  cssRoot?: boolean;
  warnings: string[];
}

/** Имя файла результата: без разделителей путей и точки в начале. */
const fileName = (name: string) =>
  name.replace(/[\\/:*?"<>|]+/g, '-').replace(/^\.+/, '') || 'tokens';

/** Определения одного файла до раскрытия наследования и ссылок. */
export const countTokens = (tree: Json): number => flatten(normalizeTokens(tree)).size;

/** Переводит вход в файлы токенов; ничего не пишет. */
export function planImport(format: ImportFormat, parts: ImportPart[]): ImportPlan {
  const outputs: Record<string, Json> = {};
  const warnings: string[] = [];
  const themes: string[] = [];
  let cssRoot = false;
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
    cssRoot = Object.keys(outputs).length > 0;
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
  return {
    outputs,
    themes,
    warnings: [...new Set(warnings)],
    ...(cssRoot && themes.length ? { cssRoot } : {}),
  };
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

/** Мастер проверяет импорт до создания проекта. Повторный init возможен после ошибки. */
export async function initImport(file: string, text: string, plan: ImportPlan) {
  if (!Object.values(plan.outputs).some((tree) => countTokens(tree) > 0))
    throw new Error(
      plan.warnings.join('; ') || 'No tokens found. Check the export and run init again.'
    );
  const root = dirname(file);
  return withProjectLock(root, async () => {
    const target = join(root, 'tokens');
    const checkedTarget = await physicalDirectory(target);
    const path = relative(await physicalDirectory(root), checkedTarget);
    if (!path || outside(path)) throw new Error('The tokens folder must be inside the project');
    const config = await loadConfig(file, root, async () => text);
    return applyImport(plan, target, config, undefined, {
      record: true,
      checkedTarget,
      initial: { file, text },
    });
  });
}

async function applyImport(
  plan: ImportPlan,
  target: string,
  config?: ResolvedConfig,
  snapshot?: ImportConfigFile,
  {
    initial,
    outputLocked = false,
    record = false,
    checkedTarget,
    connect,
  }: {
    initial?: { file: string; text: string };
    outputLocked?: boolean;
    record?: boolean;
    checkedTarget?: string;
    connect?: string;
  } = {}
) {
  let before: TokenbookModel | Error | null = null;
  if (record && config) {
    const previous = config;
    const modelOptions = { preview: true, skipChangelog: true };
    before = await tokenSourceFiles(previous.source, previous.rootDir)
      .then((files) => (files.length > 0 ? buildModel(previous, modelOptions) : null))
      .catch((error: Error) => error);
  }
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
  let connected: ImportResult['connected'];
  const projected = await projectTokenFiles(changes);
  let connection: ProjectFileChange | undefined;
  if (initial) {
    if (skipped.length)
      throw new Error(
        `The import would overwrite ${skipped[0]}. Rename the input or choose another folder.`
      );
    const rootDir = dirname(initial.file);
    const raw = JSON.parse(initial.text) as Json;
    await connectImportConfig(raw, plan, 'tokens', rootDir, projected.resolveTokenFiles);
    const after = formatJson(raw, { expand: true }) + '\n';
    config = await loadConfig(initial.file, rootDir, async () => after);
    connection = {
      file: initial.file,
      target: join(await physicalDirectory(rootDir), basename(initial.file)),
      after,
      before: null,
    };
  } else if (connect !== undefined) {
    if (!snapshot) throw new Error('The config is not a file: settings are read-only');
    const raw = JSON.parse(snapshot.before) as Json;
    const rootDir = dirname(snapshot.file);
    connected = await connectImportConfig(raw, plan, connect, rootDir, projected.resolveTokenFiles);
    if (connected.source || connected.themes.length) {
      const after = `${formatJson(raw, { expand: true })}\n`;
      snapshot = { ...snapshot, after };
      config = await loadConfig(snapshot.file, rootDir, async () => after);
    }
  }
  if (snapshot?.after !== undefined) connection = { ...snapshot, after: snapshot.after };
  if (!changes.length && !connection) return { written, skipped, connected };
  if (config) {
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
    connected,
    ...(model ? { catalogCount: model.count } : {}),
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
 * Подключает результат к конфигу: добавляет `<папка>/*.json` в `source` и файлы тем в `themes`.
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
    const projected = await projectTokenFiles([]);
    const added = await connectImportConfig(
      raw,
      plan,
      out,
      dirname(file),
      projected.resolveTokenFiles
    );
    if (!added.source && added.themes.length === 0) return added;
    const after = formatJson(raw, { expand: true }) + '\n';
    const config = await loadConfig(file, cwd, async () => after);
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

async function connectImportConfig(
  raw: Json,
  plan: ImportPlan,
  out: string,
  rootDir: string,
  resolveFiles: ResolveTokenFiles
) {
  const folder = out.trim().replace(/\/+$/, '') || 'tokens';
  const pattern = `${convertPathToPattern(folder)}/*.json`;
  const sources = Array.isArray(raw.source) ? (raw.source as string[]) : [];
  const added = { source: false, themes: [] as string[] };
  const base = Object.keys(plan.outputs)
    .filter((path) => !path.startsWith('themes/'))
    .map((path) => resolve(rootDir, folder, path));
  const current = await resolveFiles(sources, rootDir);
  const missing = base.filter((file) => !current.includes(file));
  if (!sources.includes(pattern) && (!base.length || missing.length)) {
    raw.source = [...sources, pattern];
    added.source = true;
  }
  if (missing.length) {
    const connected = await resolveFiles(raw.source as string[], rootDir);
    // connectImport также позволяет подключить пустую папку до первой записи.
    const available = await resolveFiles([pattern], rootDir);
    const excluded = missing.find((file) => available.includes(file) && !connected.includes(file));
    if (excluded) {
      throw new Error(
        raw.locale === 'ru'
          ? `Не удалось подключить ${relative(rootDir, excluded)}. Проверьте исключения в source.`
          : `Cannot connect ${relative(rootDir, excluded)}. Check the exclusions in source.`
      );
    }
  }
  const themes = isObject(raw.themes) ? (raw.themes as Record<string, string[]>) : {};
  if (!plan.themes.length) return added;
  const additions: [string, string[]][] = [];
  // Первая тема задаёт :root. Оставляем её без переопределений.
  if (plan.cssRoot && !Object.keys(themes).length) {
    let name = DEFAULT_MODE;
    while (plan.themes.includes(name)) name += '-base';
    additions.push([name, []]);
    added.themes.push(name);
  }
  const overrides = new Map<string, string>();
  for (const name of new Set(plan.themes)) {
    const path = `${folder}/themes/${name}.json`;
    const file = resolve(rootDir, path);
    overrides.set(file, name);
    const patterns = Object.hasOwn(themes, name) ? themes[name] : [];
    if (!Array.isArray(patterns)) throw new Error(`Expected a list of files in themes.${name}`);
    if ((await resolveFiles(patterns, rootDir)).includes(file)) continue;
    const next = [...patterns, convertPathToPattern(path)];
    if (!(await resolveFiles(next, rootDir)).includes(file)) {
      throw new Error(
        raw.locale === 'ru'
          ? `Не удалось подключить ${path}. Проверьте файл и исключения в themes.${name}.`
          : `Cannot connect ${path}. Check the file and exclusions in themes.${name}.`
      );
    }
    additions.push([name, next]);
    added.themes.push(name);
  }
  if (additions.length) raw.themes = { ...themes, ...Object.fromEntries(additions) };

  // Широкий шаблон может применить файл темы к базе или к другой теме.
  for (const [mode, patterns] of [
    [null, raw.source as string[]] as const,
    ...Object.entries(themes),
  ]) {
    for (const file of await resolveFiles(patterns, rootDir)) {
      const owner = overrides.get(file);
      if (owner === undefined || mode === owner) continue;
      const scope = mode === null ? 'source' : `themes.${mode}`;
      const path = relative(rootDir, file);
      throw new Error(
        raw.locale === 'ru'
          ? `Файл ${path} относится к теме ${owner}. Исключите его из ${scope} и повторите импорт.`
          : `The file ${path} belongs to the ${owner} theme. Exclude it from ${scope} and import again.`
      );
    }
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
  /** Отпечаток источника, папки и содержимого запланированных файлов. */
  planId?: string;
  files: { path: string; tokens: number; exists: boolean }[];
  warnings: string[];
  themes: string[];
  /** Заполнено после записи. */
  written?: string[];
  skipped?: string[];
  connected?: { source: boolean; themes: string[] };
  /** Размер каталога после записи в источники проекта. Для отдельной папки отсутствует. */
  catalogCount?: number;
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
    planId: fingerprint(JSON.stringify([request.from, request.format, out, plan.outputs])),
    files: planFiles(plan, target),
    warnings: plan.warnings,
    themes: plan.themes,
  };
  if (!request.write) return result;

  return withProjectLock(rootDir, async () => {
    const { config, snapshot } = await loadImportConfig(source, cwd);
    result.files = planFiles(plan, target);
    let applied: Awaited<ReturnType<typeof applyImport>>;
    if (request.connect) {
      try {
        applied = await applyImport(plan, target, config, snapshot, {
          record: true,
          checkedTarget,
          connect: out,
        });
        result.connected = applied.connected;
      } catch (error) {
        return { ...result, written: [], skipped: [], connectError: (error as Error).message };
      }
    } else {
      applied = await applyImport(plan, target, config, snapshot, { record: true, checkedTarget });
    }
    const { written, skipped, changelogError } = applied;
    result.written = written.map((file) => relative(rootDir, file));
    result.skipped = skipped.map((file) => relative(rootDir, file));
    if (applied.catalogCount !== undefined) result.catalogCount = applied.catalogCount;
    if (changelogError !== undefined) result.changelogError = changelogError;
    return result;
  });
}
