// Редактирование файлов локально (`tokenbook dev`): правила, токены и файлы контекста.
// Писать можно только то, что известно конфигу; JSON правится точечно (см. json-edit.ts).

import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  access,
  chmod,
  lstat,
  readFile,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { glob } from 'tinyglobby';
import { contextFiles, enabledContextFiles, type ContextFile } from './context.ts';
import {
  findValue,
  removeMember,
  renameMember,
  replaceTokenReferences,
  replaceValue,
  setMember,
} from './json-edit.ts';
import { LOGO_MAX_BYTES, LOGO_TYPES } from './brand.ts';
import { CHANGELOG_DIR } from './changelog.ts';
import { DTCG_TYPES, validateValue } from './check.ts';
import { configTokenReference, isPair } from './contrast.ts';
import { generateFile, GENERATE_FILES } from './css.ts';
import { diffModels } from './diff.ts';
import {
  buildModel,
  ALIAS,
  createResolver,
  expandGroups,
  flatten,
  isObject,
  loadConfig,
  readProperty,
  tokenLayers,
  type Json,
  type RawToken,
  type TokenFile,
} from './load.ts';
import {
  hasDollarValue,
  hasLegacyTokens,
  isLegacyToken,
  jsonPointer,
  normalizeTokens,
  pointerFromPath,
} from './normalize.ts';
import { pageFiles } from './pages.ts';
import {
  commitProjectFiles,
  planProjectChange,
  projectTokenFiles,
  verifyProjectFile,
} from './project-files.ts';
import { projectRoot, readProjectSnapshot, withProjectLock } from './project-lock.ts';
import { DEFAULT_RULES, OVERVIEW_RULE, replaceReferences, ruleFiles } from './rules.ts';
import { cleanTranslations } from '../i18n-custom.ts';
import { checkLocaleCode, coverage, localeTemplate, readTranslation } from './translations.ts';
import { parseInput, valueInput, type ValueInput } from './token-input.ts';
import { modelTokens } from './tree.ts';
import type { ResolvedConfig, TokenbookConfig, TokenDiff } from './types.ts';

export type EditableKind = 'tokens' | 'themes' | 'rules' | 'config';

export interface EditableFile {
  /** Путь относительно папки конфига, с `/`. */
  path: string;
  kind: EditableKind;
}

interface Resolved {
  config: ResolvedConfig;
  configFile?: { file: string; target: string; text: string };
  rootDir: string;
  /** `nameSeparator` конфига: плоские имена `a-b-c` вместо вложенных групп. */
  separator?: string;
  /** Абсолютный путь → вид. */
  files: Map<string, EditableKind>;
  /** Абсолютный путь файла темы → имя темы. */
  modes: Map<string, string>;
}

/** Снимок конфига и список файлов, доступных для правки. */
async function resolveEditable(
  source: string | TokenbookConfig,
  cwd = process.cwd()
): Promise<Resolved> {
  let configFile: Resolved['configFile'];
  const config = await loadConfig(source, cwd, async (file) => {
    const target = await realpath(file);
    const text = await readFile(target, 'utf8');
    configFile = { file, target, text };
    return text;
  });
  const files = new Map<string, EditableKind>();
  const modes = new Map<string, string>();
  const add = async (patterns: string[], kind: EditableKind, mode?: string) => {
    const found = await glob(patterns, {
      cwd: config.rootDir,
      absolute: true,
      ignore: [`${CHANGELOG_DIR}/**`],
    });
    for (const file of found.sort()) {
      if (files.has(file)) continue;
      files.set(file, kind);
      if (mode) modes.set(file, mode);
    }
  };
  await add(config.source ?? [], 'tokens');
  for (const [mode, patterns] of Object.entries(config.themes ?? {})) {
    await add(patterns, 'themes', mode);
  }
  await add(config.rules ?? DEFAULT_RULES, 'rules');
  if (typeof source === 'string') {
    files.set(isAbsolute(source) ? source : resolve(cwd, source), 'config');
  }
  return {
    config,
    configFile,
    rootDir: config.rootDir,
    separator: config.nameSeparator,
    files,
    modes,
  };
}

const relativePath = (rootDir: string, file: string) =>
  relative(rootDir, file).split(sep).join('/');

export async function editableFiles(
  source: string | TokenbookConfig,
  cwd?: string
): Promise<EditableFile[]> {
  const { rootDir, files } = await resolveEditable(source, cwd);
  return [...files].map(([file, kind]) => ({ path: relativePath(rootDir, file), kind }));
}

/** Путь из запроса → абсолютный, только если файл в списке редактируемых (никаких `../`). */
async function lookup(source: string | TokenbookConfig, path: string, cwd?: string) {
  const { rootDir, files } = await resolveEditable(source, cwd);
  for (const [file] of files) {
    if (relativePath(rootDir, file) === path) return file;
  }
  throw new Error(`Not an editable file: ${path}`);
}

export async function readEditable(
  source: string | TokenbookConfig,
  path: string,
  cwd?: string
): Promise<string> {
  return readFile(await lookup(source, path, cwd), 'utf8');
}

/**
 * Запись через временный файл: при сбое на диске остаётся прежний текст. Файл-симлинк (токены из
 * общего пакета) пишется по месту, на которое он указывает, а не заменяется копией.
 */
export async function writeAtomic(
  file: string,
  content: string,
  { trailingNewline = true } = {}
): Promise<void> {
  const target = await realpath(file).catch(() => file);
  const temp = join(dirname(target), `.${randomUUID().slice(0, 8)}.tokenbook.tmp`);
  // Права прежнего файла: временный файл создаётся с правами по умолчанию, и без этого
  // файл только для чтения или исполняемый скрипт после правки стал бы обычным.
  const mode = await stat(target).then(
    (info) => info.mode & 0o7777,
    () => null
  );
  try {
    await writeFile(
      temp,
      trailingNewline && content !== '' && !content.endsWith('\n') ? `${content}\n` : content
    );
    if (mode !== null) await chmod(temp, mode);
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

export function changelogChange(rootDir: string, diff: TokenDiff) {
  if (diff.added.length + diff.removed.length + diff.changed.length === 0) return;
  const now = new Date();
  const offset = -now.getTimezoneOffset();
  const local = new Date(now.getTime() + offset * 60_000).toISOString().slice(0, -1);
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
  const minutes = String(Math.abs(offset) % 60).padStart(2, '0');
  const recordedAt = `${local}${offset < 0 ? '-' : '+'}${hours}:${minutes}`;
  const date = local.slice(0, 10);
  const file = join(rootDir, CHANGELOG_DIR, `${local.replace(/[:.]/g, '-')}-${randomUUID()}.json`);
  const after = JSON.stringify({ ...diff, date, recordedAt }, null, 2) + '\n';
  return { file, before: null, after };
}

/** Один файл на сохранение. Дата берётся в часовом поясе процесса Tokenbook. */
export async function writeChangelog(
  rootDir: string,
  diff: TokenDiff
): Promise<string | undefined> {
  const change = changelogChange(rootDir, diff);
  if (!change) return;
  await withProjectLock(rootDir, () => commitProjectFiles([change]));
  return change.file;
}

/** Пишет файл целиком; JSON перед записью проверяется, запись — через временный файл. */
export async function writeEditable(
  source: string | TokenbookConfig,
  path: string,
  content: string,
  cwd?: string
): Promise<void> {
  await withProjectLock(projectRoot(source, cwd), async () => {
    const file = await lookup(source, path, cwd);
    if (file.toLowerCase().endsWith('.json')) JSON.parse(content);
    const after = content && !content.endsWith('\n') ? `${content}\n` : content;
    await commitProjectFiles([await planProjectChange(file, after)]);
  });
}

// ─── Правила ─────────────────────────────────────────────────────────────────

/** Ключ правила — имя файла: `index`, `colors`, `color.text.primary`. */
const RULE_KEY = /^[\w$-]+(\.[\w$-]+)*$/;

export interface RuleData {
  /** Текст правила; пусто, если файла ещё нет. */
  content: string;
  exists: boolean;
  /** Путь файла относительно папки конфига. */
  file: string;
}

export class RuleRevisionError extends Error {
  constructor() {
    super('The rule changed after you opened the editor. Reopen it and try again.');
  }
}

/** Файл правила: существующий или тот, что будет создан рядом с остальными (`rules/<ключ>.md`). */
async function ruleTarget(source: string | TokenbookConfig, key: string, cwd?: string) {
  if (!RULE_KEY.test(key)) throw new Error(`Invalid rule key: ${key}`);
  const config = await loadConfig(source, cwd);
  const existing = (await ruleFiles(config)).get(key);
  if (existing) return { rootDir: config.rootDir, file: existing, exists: true };
  const [pattern = DEFAULT_RULES[0]] = config.rules ?? DEFAULT_RULES;
  const folder = /^((?:[^*?[\]{}!]+\/)?)\*\.md$/i.exec(pattern)?.[1];
  if (folder === undefined) {
    throw new Error(`Cannot create a rule file: pattern ${pattern} is not a plain folder/*.md`);
  }
  const file = resolve(config.rootDir, folder, `${key}.md`);
  if (outside(relative(config.rootDir, file))) throw new Error(`Invalid rule key: ${key}`);
  return { rootDir: config.rootDir, file, exists: false };
}

export async function readRule(
  source: string | TokenbookConfig,
  key: string,
  cwd?: string
): Promise<RuleData> {
  const { rootDir, file, exists } = await ruleTarget(source, key, cwd);
  return {
    content: exists ? await readFile(file, 'utf8') : '',
    exists,
    file: relativePath(rootDir, file),
  };
}

/** Сохраняет правило; нет файла — создаёт (и папку). Пустой текст у существующего правила очищает файл, нового файла не создаёт. */
export async function writeRule(
  source: string | TokenbookConfig,
  key: string,
  content: string,
  cwd?: string,
  expected?: RuleData
): Promise<{ file: string; created: boolean }> {
  return withProjectLock(projectRoot(source, cwd), async () => {
    const { rootDir, file } = await ruleTarget(source, key, cwd);
    const path = relativePath(rootDir, file);
    const after = content.trim() === '' ? '' : `${content.trimEnd()}\n`;
    const change = await planProjectChange(file, after);
    if (
      expected &&
      (expected.file !== path || change.before !== (expected.exists ? expected.content : null))
    ) {
      throw new RuleRevisionError();
    }
    if (after === '' && change.before === null) return { file: path, created: false };
    await commitProjectFiles([change]);
    return { file: path, created: change.before === null };
  });
}

// ─── Токены ──────────────────────────────────────────────────────────────────

export interface TokenSource {
  /** Файл относительно папки конфига. */
  path: string;
  kind: 'tokens' | 'themes';
  /** Тема, для которой файл — её переопределения; `null` — базовый файл. */
  mode: string | null;
  input: ValueInput;
}

export async function tokenCreateOptions(source: string | TokenbookConfig, cwd?: string) {
  const { rootDir, files, modes } = await resolveEditable(source, cwd);
  return {
    files: [...files].flatMap(([file, kind]) =>
      kind === 'tokens' || kind === 'themes'
        ? [{ path: relativePath(rootDir, file), mode: modes.get(file) ?? null }]
        : []
    ),
    types: DTCG_TYPES,
  };
}

export interface TokenEdit {
  id: string;
  type: string;
  revision: string;
  sources: TokenSource[];
  description: string;
  /** `''` — не устарел, `true` — устарел без пояснения, строка — пояснение. */
  deprecated: string | true;
}

interface Located {
  file: string;
  kind: 'tokens' | 'themes';
  mode: string | null;
  text: string;
  /** Узел токена в файле. */
  node: Json;
  /** Путь к узлу в JSON: id токена, плоский ключ (`nameSeparator`) или, у токена группы, id и `$root`. */
  at: string[];
  /** Файл в формате Style Dictionary: значение в `value`, описание в `comment`. */
  legacy: boolean;
  type?: string;
  declareType?: boolean;
  effectiveDeprecated?: string | true;
  modeTypes: Map<string, string>;
}

const TOKEN_NAME = /^[^\s.{}$][^\s.{}]*$/;

const isRefNode = (node: Json) =>
  '$ref' in node && !('$extends' in node) && Object.keys(node).every((key) => key.startsWith('$'));

/**
 * Узел токена в дереве файла. Ключ может объединять несколько частей id через `nameSeparator`
 * (`button-primary-hover`), токен группы лежит в `$root`, у Style Dictionary значение — `value`.
 */
function findTokens(tree: unknown, path: string[], separator: string | undefined, legacy: boolean) {
  const found: { node: Json; at: string[] }[] = [];
  const walk = (node: unknown, rest: string[], at: string[]) => {
    if (!isObject(node) || found.length > 1) return;
    if (rest.length === 0) {
      if ('$value' in node || (legacy && isLegacyToken(node))) {
        found.push({ node, at });
      } else if (isObject(node.$root) && ('$value' in node.$root || isRefNode(node.$root))) {
        found.push({ node: node.$root, at: [...at, '$root'] });
      } else if (isRefNode(node)) {
        found.push({ node, at });
      }
      return;
    }
    for (const key of separator ? Object.keys(node) : [rest[0]]) {
      if (key.startsWith('$') || !Object.hasOwn(node, key)) continue;
      const parts = separator ? key.split(separator).filter(Boolean) : [key];
      if (parts.every((part, index) => part === rest[index])) {
        walk(node[key], rest.slice(parts.length), [...at, key]);
      }
    }
  };
  walk(tree, path, []);
  return found;
}

const tokenRevision = (found: Located[], metadata?: RawToken) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        found.map(({ file, at, node, modeTypes, type, effectiveDeprecated }) => [
          file,
          at,
          node,
          type,
          [...modeTypes],
          effectiveDeprecated,
        ]),
        metadata?.description,
        metadata?.deprecated,
      ])
    )
    .digest('hex');

export class TokenRevisionError extends Error {
  constructor() {
    super('The token changed after you opened the editor. Reopen it and try again.');
  }
}

/** Где токен задан: файлы токенов и тем в порядке наложения. */
async function locateToken(
  source: string | TokenbookConfig,
  id: string,
  cwd?: string,
  {
    required = true,
    withTypes = false,
    readTokenFile = (file: string) => readFile(file, 'utf8'),
  } = {}
) {
  const editable = await resolveEditable(source, cwd);
  const { rootDir, separator, files, modes, config } = editable;
  const path = id.split('.');
  const found: Located[] = [];
  let documents:
    | {
        mode: string;
        tree: Json;
        expanded: Json;
        files: TokenFile[];
        tokens?: Map<string, RawToken>;
        resolve?: ReturnType<typeof createResolver>;
      }[]
    | undefined;
  for (const [file, kind] of files) {
    if (kind !== 'tokens' && kind !== 'themes') continue;
    const text = await readTokenFile(file);
    let tree: unknown;
    try {
      tree = JSON.parse(text);
    } catch {
      continue;
    }
    const legacy = !hasDollarValue(tree);
    const [token, duplicate] = findTokens(tree, path, separator, legacy);
    if (!token) continue;
    if (duplicate) {
      throw new Error(
        `${id} is defined more than once in ${relativePath(rootDir, file)}. Keep one definition (${pointerFromPath(token.at)}, ${pointerFromPath(duplicate.at)}).`
      );
    }
    findValue(text, token.at, { unique: true });
    const mode = modes.get(file) ?? null;
    const pointer = !('$value' in token.node) && isRefNode(token.node);
    const modeTypes = new Map<string, string>();
    let type: string | undefined;
    let declareType = false;
    let effectiveDeprecated: string | true | undefined;
    if (pointer || withTypes) {
      if (!documents) {
        documents = [];
        for await (const layer of tokenLayers(config, readTokenFile)) {
          const expanded = expandGroups(layer.tree);
          const tokens = withTypes ? flatten(expanded) : undefined;
          documents.push({
            mode: layer.mode,
            tree: layer.tree,
            expanded,
            files: layer.files,
            tokens,
            resolve: tokens && createResolver(tokens, expanded),
          });
        }
      }
      const normalized = normalizeTokens(tree as Json, { nameSeparator: separator });
      const at = token.at.at(-1) === '$root' ? [...path, '$root'] : path;
      const applicable = documents.filter(({ files }) =>
        files.some((entry) => entry.file === file)
      );
      const key = pointer ? '$ref' : '$value';
      const active = applicable.filter(({ tree, files }) => {
        const effective = at.reduce<unknown>(readProperty, tree);
        if (!isObject(effective) || !Object.hasOwn(effective, key)) return false;
        return (
          files.findLast(({ json }) => {
            const definition = at.reduce<unknown>(readProperty, json);
            return (
              isObject(definition) &&
              (Object.hasOwn(definition, '$value') || Object.hasOwn(definition, '$ref'))
            );
          })?.file === file
        );
      });
      const activeTokens = active.filter(({ expanded }) => {
        const definition = at.reduce<unknown>(readProperty, expanded);
        return isObject(definition) && Object.hasOwn(definition, '$value');
      });
      if (pointer) {
        // `$ref` может ссылаться на группу. Только ссылка на значение является токеном.
        const node = at.reduce<unknown>(readProperty, normalized);
        const target = isObject(node) ? jsonPointer(node.$ref) : null;
        if (!target || activeTokens.length !== active.length) continue;
        if (!active.length && !target.some((key) => key.startsWith('$') && key !== '$root')) {
          // Полностью переопределённый токен тоже можно убрать из исходного файла.
          const destinations = applicable
            .map(({ expanded }) => target.reduce<unknown>(readProperty, expanded))
            .filter(isObject);
          if (!destinations.length || destinations.some((value) => !Object.hasOwn(value, '$value')))
            continue;
        }
      }
      if (withTypes) {
        for (const { mode, resolve } of activeTokens) {
          if (resolve) modeTypes.set(mode, resolve(id).type);
        }
        const local = activeTokens.length === 0 ? flatten(normalized).get(id) : undefined;
        type = modeTypes.values().next().value ?? local?.type;
        effectiveDeprecated = (activeTokens[0]?.tokens?.get(id) ?? local)?.deprecated;
        declareType =
          DTCG_TYPES.some((known) => known === type) &&
          activeTokens.some(({ tokens }) => tokens?.get(id)?.type === undefined) &&
          [...modeTypes.values()].every((current) => current === type);
      }
    }
    found.push({
      file,
      kind,
      mode,
      text,
      legacy,
      type,
      declareType,
      modeTypes,
      effectiveDeprecated,
      ...token,
    });
  }
  if (required && found.length === 0)
    throw new Error(`No direct definition of ${id}. Edit its source group in the JSON file.`);
  const metadata = documents?.findLast(({ tokens }) => tokens?.has(id))?.tokens?.get(id);
  return { editable, path, found, metadata };
}

/** Данные для редактора токена: значение в каждом файле, где оно задано, описание и `$deprecated`. */
export async function readToken(
  source: string | TokenbookConfig,
  id: string,
  type: string,
  cwd?: string
): Promise<TokenEdit> {
  return readProjectSnapshot(projectRoot(source, cwd), async () => {
    const { editable, found, metadata } = await locateToken(source, id, cwd, { withTypes: true });
    return {
      id,
      type,
      revision: tokenRevision(found, metadata),
      sources: found.map(({ file, kind, mode, node, legacy, type: sourceType }) => ({
        path: relativePath(editable.rootDir, file),
        kind,
        mode,
        input: valueInput(
          sourceType ?? type,
          legacy ? node.value : '$value' in node ? node.$value : { $ref: node.$ref }
        ),
      })),
      description: metadata?.description ?? '',
      deprecated: metadata?.deprecated ?? '',
    };
  });
}

export interface TokenChange {
  /** Ревизия, которую получил редактор при открытии. */
  revision?: string;
  /** Новое имя токена (последняя часть id): ссылки в исходниках и документации обновляются. */
  name?: string;
  /** Файл → текст из поля ввода. */
  values?: Record<string, string>;
  /** `null` — убрать `$description`. */
  description?: string | null;
  /** `null` — убрать `$deprecated`, `false` — снять отметку независимо от группы. */
  deprecated?: string | boolean | null;
}

/**
 * Меняет токен в его файлах. Значение — только там, где оно уже задано; описание и `$deprecated` —
 * во всех его прямых определениях. Если после правки токены не собираются (битая ссылка, цикл), файлы
 * возвращаются как были и ошибка уходит автору.
 */
export async function updateToken(
  source: string | TokenbookConfig,
  id: string,
  type: string,
  change: TokenChange,
  cwd?: string
): Promise<{ id: string }> {
  return withProjectLock(projectRoot(source, cwd), () =>
    updateTokenFiles(source, id, type, change, cwd)
  );
}

async function updateTokenFiles(
  source: string | TokenbookConfig,
  id: string,
  type: string,
  change: TokenChange,
  cwd?: string
): Promise<{ id: string }> {
  const { name, values = {}, description, deprecated, revision } = change;
  if (name !== undefined && (typeof name !== 'string' || !TOKEN_NAME.test(name))) {
    throw new Error('Name must be text without spaces, dots and braces');
  }
  if (!isObject(values) || Object.values(values).some((value) => typeof value !== 'string')) {
    throw new Error('Values must be text');
  }
  if (description != null && typeof description !== 'string') {
    throw new Error('Description must be text');
  }
  if (deprecated != null && typeof deprecated !== 'boolean' && typeof deprecated !== 'string') {
    throw new Error('Deprecated must be a boolean or text');
  }
  const { editable, path, found, metadata } = await locateToken(source, id, cwd, {
    withTypes: revision !== undefined || Object.keys(values).length > 0,
    required: revision === undefined,
  });
  const { rootDir, separator, config, configFile, files } = editable;
  if (revision !== undefined && (!found.length || tokenRevision(found, metadata) !== revision)) {
    throw new TokenRevisionError();
  }
  if (name !== undefined && separator && name.includes(separator)) {
    throw new Error(`The token name cannot contain the configured separator ${separator}`);
  }
  const next = new Map(found.map((item) => [item.file, item.text]));
  const original = new Map(next);
  const edit = (file: string, apply: (text: string) => string) =>
    next.set(file, apply(next.get(file)!));
  const updatedPointers = new Set<string>();
  const updatedTypes = new Map<string, string>();

  for (const [name, text] of Object.entries(values)) {
    const item = found.find((candidate) => relativePath(rootDir, candidate.file) === name);
    if (!item) throw new Error(`Token ${id} is not defined in ${name}`);
    const key = item.legacy ? 'value' : '$value';
    const value = parseInput(item.type ?? type, text, item.node[key]);
    const pointer = isObject(value) && Object.hasOwn(value, '$ref');
    if (key === '$value' && !('$value' in item.node)) {
      if (pointer) {
        updatedPointers.add(item.file);
        edit(item.file, (current) => replaceValue(current, [...item.at, '$ref'], value.$ref));
      } else {
        edit(item.file, (current) =>
          replaceValue(
            renameMember(current, [...item.at, '$ref'], '$value'),
            [...item.at, '$value'],
            value
          )
        );
      }
    } else {
      edit(item.file, (current) => replaceValue(current, [...item.at, key], value));
    }
    if (next.get(item.file) !== item.text) {
      if (item.declareType && !pointer && !(typeof value === 'string' && ALIAS.test(value))) {
        edit(item.file, (current) =>
          setMember(current, item.at, item.legacy ? 'type' : '$type', item.type)
        );
      }
      for (const [mode, type] of item.modeTypes) updatedTypes.set(mode, type);
    }
  }
  if (description !== undefined || deprecated !== undefined) {
    for (const item of found) {
      for (const [members, value] of [
        [
          item.legacy
            ? item.node.comment == null && Object.hasOwn(item.node, 'description')
              ? ['description', 'comment']
              : ['comment', 'description']
            : ['$description'],
          description,
        ],
        [['$deprecated'], deprecated],
      ] as const) {
        if (value === undefined) continue;
        edit(item.file, (current) =>
          value === null || value === ''
            ? members.reduce(
                (text, member) => removeMember(text, item.at, member, { unique: true }),
                current
              )
            : setMember(current, item.at, members[0], value)
        );
      }
    }
  }

  // Переименование: ключ меняется в каждом файле токена, а ссылки `{id}` — во всех файлах проекта.
  let ruleFile: string | undefined;
  const renamed = name !== undefined && name !== path.at(-1) ? [...path.slice(0, -1), name] : null;
  const renamedByMode = new Map<string, Set<string>>();
  if (renamed && found.some((item) => item.at.at(-1) === '$root')) {
    throw new Error('A group token has the name of its group. Rename the group in the file.');
  }
  if (renamed) {
    const taken = await Promise.all(
      found.map(async (item) => findValue(item.text, renamed) !== null)
    );
    if (taken.some(Boolean) || (await tokenExists(config, renamed.join('.'), rootDir))) {
      throw new Error(`Token already exists: ${renamed.join('.')}`);
    }
    // Плоский ключ (`button-primary-hover`): меняется только его последняя часть.
    const locations = new Map<string[], string>();
    for (const item of found) {
      const key = item.at.at(-1)!;
      const parts = separator && key !== path.at(-1) ? key.split(separator) : [key];
      parts[parts.findLastIndex(Boolean)] = name!;
      const renamedKey = parts.join(separator ?? '.');
      if (findValue(item.text, [...item.at.slice(0, -1), renamedKey])) {
        throw new Error(`Token already exists: ${renamed.join('.')}`);
      }
      locations.set(item.at, renamedKey);
      edit(item.file, (current) => renameMember(current, item.at, renamedKey));
    }
    ruleFile = (await ruleFiles(config)).get(id);
    const target = renamed.join('.');
    const tokenIds = new Map<string, number>();
    const inheritedIds = new Map<string, number>();
    // Метка остаётся в копиях определения при раскрытии групп. На диск дерево не записывается.
    const mark = `$${randomUUID()}`;
    for await (const { mode, tree } of tokenLayers(config)) {
      const movedIds = new Set([id]);
      renamedByMode.set(mode, movedIds);
      const node = path.reduce<unknown>(readProperty, tree);
      if (isObject(node)) node[mark] = true;
      const document = expandGroups(tree);
      for (const raw of flatten(document).values()) {
        tokenIds.set(raw.id, (tokenIds.get(raw.id) ?? 0) + 1);
        const value = (raw.root ? [...raw.path, '$root'] : raw.path).reduce<unknown>(
          readProperty,
          document
        );
        if (raw.id !== id && isObject(value) && value[mark] === true) {
          inheritedIds.set(raw.id, (inheritedIds.get(raw.id) ?? 0) + 1);
          movedIds.add(raw.id);
        }
      }
    }
    if (
      ruleFile &&
      basename(ruleFile) === `${id}.md` &&
      ([...tokenIds.keys()].some(
        (token) => token.startsWith(`${id}.`) || token.startsWith(`${target}.`)
      ) ||
        config.sections?.some((section) => section?.id === id || section?.id === target))
    ) {
      throw new Error(
        `Renaming ${id} would change which tokens use ${relativePath(rootDir, ruleFile)}. Move or split the rule first.`
      );
    }
    const renamedIds = new Map([[id, target]]);
    for (const [inherited, count] of inheritedIds) {
      const next = [...inherited.split('.').slice(0, -1), name].join('.');
      // Локальное переопределение в другой теме или токен с новым именем могут менять смысл ссылки.
      if (tokenIds.get(inherited) === count && !tokenIds.has(next)) renamedIds.set(inherited, next);
    }
    const replaceAlias = (reference: string) => {
      const segments = reference
        .split('.')
        .map((part) => (separator ? part.split(separator) : [part]));
      if (!renamedIds.has(segments.flat().filter(Boolean).join('.'))) return null;
      const last = segments.findLast((parts) => parts.some(Boolean))!;
      last[last.findLastIndex(Boolean)] = name!;
      return `{${segments.map((segment) => segment.join(separator ?? '.')).join('.')}}`;
    };
    const refs = [
      ['designMd', 'primary'],
      ...Object.keys(config.themeSurface ?? {}).map((mode) => ['themeSurface', mode]),
      ...(Array.isArray(config.contrast) ? config.contrast : []).flatMap((_, index) =>
        ['text', 'background'].map((key) => ['contrast', String(index), key])
      ),
      ...(Array.isArray(config.code) ? config.code : []).flatMap((item, index) =>
        Array.isArray(item?.tokens)
          ? item.tokens.map((_, key) => ['code', String(index), 'tokens', String(key)])
          : []
      ),
      ...(Array.isArray(config.sections) ? config.sections : []).flatMap((item, index) =>
        Array.isArray(item?.tokens)
          ? item.tokens.map((_, key) => ['sections', String(index), 'tokens', String(key)])
          : []
      ),
    ].flatMap((path) => {
      const ref = path.reduce<unknown>(readProperty, config);
      if (typeof ref !== 'string') return [];
      const colorReference = path[0] === 'contrast' || path[0] === 'themeSurface';
      const alias = (colorReference ? ref.trim() : ref).match(ALIAS);
      const current = colorReference ? configTokenReference(ref) : (alias?.[1] ?? ref);
      const updated = renamedIds.get(current);
      if (!updated && inheritedIds.has(current)) {
        throw new Error(
          `${path.join('.')} references ${current}. The inherited reference cannot be renamed safely across all themes.`
        );
      }
      if (updated && (path[0] === 'code' || path[0] === 'sections')) {
        for (const token of tokenIds.keys()) {
          const before = token === current || token.startsWith(`${current}.`);
          const next = renamedIds.get(token) ?? token;
          const after = next === updated || next.startsWith(`${updated}.`);
          if (before !== after) {
            throw new Error(
              `Renaming ${current} would change which tokens match ${path.join('.')}. Update the selector in the config first.`
            );
          }
        }
      }
      return updated ? [{ path, value: alias ? `{${updated}}` : updated }] : [];
    });
    if (refs.length) {
      if (!configFile) {
        throw new Error(
          `${id} is referenced by ${refs.map(({ path }) => path.join('.')).join(', ')} in the inline config. Rename the token and update the config in code.`
        );
      }
      let updated = configFile.text;
      for (const { path, value } of refs) {
        updated = replaceValue(updated, path, value);
      }
      original.set(configFile.file, configFile.text);
      next.set(configFile.file, updated);
    }
    for (const [file, kind] of files) {
      if (kind === 'config') continue;
      const text = next.get(file) ?? (await readFile(file, 'utf8'));
      original.set(file, original.get(file) ?? text);
      const replaced =
        kind === 'rules'
          ? replaceReferences(text, replaceAlias)
          : replaceTokenReferences(
              text,
              (value, legacy) => {
                const ref = value.match(ALIAS);
                if (!ref) return value;
                if (legacy && ref[1].endsWith('.value')) {
                  const alias = replaceAlias(ref[1].slice(0, -'.value'.length));
                  return alias ? `${alias.slice(0, -1)}.value}` : value;
                }
                return replaceAlias(ref[1]) ?? value;
              },
              (value) => {
                const pointer = jsonPointer(value);
                if (!pointer) return undefined;
                for (const [at, key] of locations) {
                  if (
                    (at.length === pointer.length || pointer[at.length]?.startsWith('$')) &&
                    at.every((part, index) => part === pointer[index])
                  ) {
                    pointer[at.length - 1] = key;
                    return pointerFromPath(pointer);
                  }
                }
                // Ссылка может использовать как плоские ключи файла, так и уже разделённый путь.
                const names: string[] = [];
                for (const [index, key] of pointer.entries()) {
                  if (key.startsWith('$')) break;
                  const parts = separator ? key.split(separator) : [key];
                  names.push(...parts.filter(Boolean));
                  if (
                    (index === pointer.length - 1 || pointer[index + 1].startsWith('$')) &&
                    renamedIds.has(names.join('.'))
                  ) {
                    parts[parts.findLastIndex(Boolean)] = name!;
                    pointer[index] = parts.join(separator ?? '.');
                    return pointerFromPath(pointer);
                  }
                }
                return undefined;
              },
              !hasDollarValue(JSON.parse(text))
            );
      if (replaced !== text) next.set(file, replaced);
    }
    for (const file of await pageFiles(config)) {
      if (files.has(file)) continue;
      const text = await readFile(file, 'utf8');
      original.set(file, text);
      const replaced = replaceReferences(text, (id) => {
        const updated = renamedIds.get(id);
        return updated === undefined ? null : `{${updated}}`;
      });
      if (replaced !== text) next.set(file, replaced);
    }
  }

  // Файл правила токена называется по его id — переименовываем вместе с токеном.
  const moved =
    renamed && ruleFile && basename(ruleFile) === `${id}.md`
      ? join(dirname(ruleFile), `${renamed.join('.')}.md`)
      : null;
  const target = renamed?.join('.');
  await saveTokenFiles(
    editable,
    original,
    next,
    async (diff, after, config, readTokenFile, before) => {
      if (updatedPointers.size) {
        const { found } = await locateToken(config, target ?? id, config.rootDir, {
          required: false,
          readTokenFile,
        });
        if ([...updatedPointers].some((file) => !found.some((item) => item.file === file))) {
          throw new Error('Choose a JSON Pointer to a token or a value, not a group.');
        }
      }
      if (target) {
        const nextValues = new Map(modelTokens(after).map(({ token }) => [token.id, token.modes]));
        for (const { token } of modelTokens(before)) {
          for (const mode of Object.keys(token.modes)) {
            if (Object.hasOwn(nextValues.get(token.id) ?? {}, mode)) continue;
            if (renamedByMode.get(mode)?.has(token.id)) {
              const moved = token.id === id ? target : [...token.path.slice(0, -1), name].join('.');
              if (Object.hasOwn(nextValues.get(moved) ?? {}, mode)) continue;
            }
            throw new Error(`Renaming ${id} to ${target} would remove ${token.id} from ${mode}.`);
          }
        }
        const added = diff.added.find((token) => token.id === target);
        if (!added)
          throw new Error(
            `Cannot rename ${id} to ${target}. Choose a name without an existing token.`
          );
        if (diff.removed.some((token) => token.id === id)) added.replaces = id;
      }
      if (updatedTypes.size || description !== undefined || deprecated !== undefined) {
        const entries = modelTokens(after);
        const changed = entries.find(({ token }) => token.id === (target ?? id))?.token;
        if (
          (description !== undefined && (changed?.description ?? '') !== (description ?? '')) ||
          (deprecated != null &&
            deprecated !== '' &&
            (changed?.deprecated ?? false) !==
              (typeof deprecated === 'string' ? deprecated.trim() || true : deprecated))
        ) {
          throw new Error(
            `${target ?? id} inherits its metadata in the displayed theme. Edit its source token first.`
          );
        }
        for (const [mode, previousType] of updatedTypes) {
          const value = changed?.modes[mode];
          if (!value) throw new Error(`The edit would remove ${target ?? id} from ${mode}.`);
          if (!value.type) continue;
          const type = DTCG_TYPES.some((known) => known === previousType)
            ? previousType
            : value.type;
          const ref = value.aliases[0];
          const refType =
            ref && entries.find(({ token }) => token.id === ref)?.token.modes[mode]?.type;
          if (refType && refType !== type && DTCG_TYPES.some((known) => known === refType)) {
            throw new Error(`${ref} has type ${refType} in ${mode}. Choose a ${type} token.`);
          }
          if (type !== value.type) {
            throw new Error(
              `The edit would change the type of ${target ?? id} in ${mode}. Set its type in the source file first.`
            );
          }
          const { errors } = validateValue(type, value.value);
          if (errors.length) throw new Error(errors[0]);
        }
      }
    },
    moved && ruleFile ? { from: ruleFile, to: moved } : undefined
  );
  return { id: target ?? id };
}

const editModelOptions = { preview: true, skipChangelog: true };

/** Проверяет подготовленные файлы перед записью и восстанавливает их при ошибке записи. */
async function saveTokenFiles(
  { config, configFile, files, modes }: Resolved,
  original: Map<string, string>,
  next: Map<string, string>,
  validate: (
    diff: TokenDiff,
    after: Awaited<ReturnType<typeof buildModel>>,
    config: ResolvedConfig,
    readTokenFile: (file: string) => Promise<string>,
    before: Awaited<ReturnType<typeof buildModel>>
  ) => void | Promise<void>,
  rule?: { from: string; to: string }
) {
  const changed = [...next.keys()].filter((file) => next.get(file) !== original.get(file));
  if (changed.length === 0) return;
  for (const file of changed) if (file.toLowerCase().endsWith('.json')) JSON.parse(next.get(file)!);
  const snapshot = new Map<string, Promise<{ target: string; text: string }>>();
  const readSnapshot = (file: string) => {
    if (!snapshot.has(file)) {
      snapshot.set(
        file,
        realpath(file).then(async (target) => ({ target, text: await readFile(target, 'utf8') }))
      );
    }
    return snapshot.get(file)!;
  };
  const conflict = (file: string) =>
    new Error(`The file changed while saving: ${file}. Reopen the editor and try again.`);
  if (configFile) {
    const { target, text } = await readSnapshot(configFile.file);
    if (target !== configFile.target || text !== configFile.text) throw conflict(configFile.file);
  }
  const before = await buildModel(config, {
    ...editModelOptions,
    readTokenFile: async (file) => (await readSnapshot(file)).text,
  });
  for (const [file, text] of original) {
    if ((await readSnapshot(file)).text !== text) throw conflict(file);
  }
  const writes = new Map<string, { before: string; after: string }>();
  for (const file of changed) {
    const { target } = await readSnapshot(file);
    const text = next.get(file)!;
    const contents = {
      before: original.get(file)!,
      after: text && !text.endsWith('\n') ? `${text}\n` : text,
    };
    const existing = writes.get(target);
    if (existing && !isDeepStrictEqual(existing, contents)) {
      throw new Error(`The same file is connected through different paths: ${file}`);
    }
    writes.set(target, contents);
  }
  let afterConfig = config;
  if (configFile) {
    const pending = writes.get(configFile.target);
    if (pending) {
      afterConfig = await loadConfig(configFile.file, config.rootDir, async () => pending.after);
    }
  }
  const changes = [...writes].map(([file, contents]) => ({ file, target: file, ...contents }));
  const projected = await projectTokenFiles(changes, readSnapshot);
  const { readTokenFile, resolveTokenFiles } = projected;
  const after = await buildModel(afterConfig, {
    ...editModelOptions,
    readTokenFile,
    resolveTokenFiles,
  });
  const diff = diffModels(before, after);
  await validate(diff, after, afterConfig, readTokenFile, before);

  const previous = new Map(modelTokens(before).map(({ token }) => [token.id, token]));
  const renamed = new Map(diff.added.map(({ id, replaces }) => [id, replaces]));
  for (const { token } of modelTokens(after)) {
    for (const [mode, value] of Object.entries(token.modes)) {
      const old = previous.get(renamed.get(token.id) ?? token.id)?.modes[mode];
      if (
        !old ||
        !value.type ||
        (old.type === value.type && isDeepStrictEqual(old.value, value.value))
      )
        continue;
      const missing = new Map<string, string>();
      const { errors } = validateValue(value.type, value.value, missing);
      if (errors.length || missing.size) {
        const missingBefore = new Map<string, string>();
        const prior = validateValue(old.type ?? value.type, old.value, missingBefore);
        const introduced =
          errors.find((error) => !prior.errors.includes(error)) ??
          [...missing].find(([part]) => !missingBefore.has(part))?.[1];
        if (introduced) throw new Error(`${token.id} in ${mode}: ${introduced}`);
      }
    }
  }

  const ruleConflict = rule
    ? `A rule already exists at ${relativePath(config.rootDir, rule.to)}`
    : '';
  const connected = await resolveEditable(config, config.rootDir);
  const tokenFiles = (list: Resolved['files']) =>
    [...list].filter(([, kind]) => kind === 'tokens' || kind === 'themes');
  if (
    !isDeepStrictEqual(tokenFiles(files), tokenFiles(connected.files)) ||
    !isDeepStrictEqual(modes, connected.modes)
  ) {
    throw new Error(
      'The list of token files changed while saving. Reopen the editor and try again.'
    );
  }
  const batch: Parameters<typeof commitProjectFiles>[0] = [...changes];
  if (rule) {
    await lstat(rule.to).then(
      () => {
        throw new Error(ruleConflict);
      },
      (error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      }
    );
    const target = await realpath(rule.from);
    const info = await lstat(rule.from);
    const before = info.isSymbolicLink()
      ? { link: await readlink(rule.from) }
      : await readFile(target);
    const pending = info.isSymbolicLink() ? undefined : writes.get(target);
    if (pending)
      batch.splice(
        batch.findIndex(({ file }) => file === target),
        1
      );
    const parent = await realpath(dirname(rule.from));
    batch.push(
      {
        file: rule.to,
        target: join(parent, basename(rule.to)),
        before: null,
        after: pending?.after ?? before,
        mode: info.mode,
      },
      { file: rule.from, target: join(parent, basename(rule.from)), before, after: null }
    );
  }
  const journal = changelogChange(config.rootDir, diff);
  if (journal) batch.push(journal);

  await commitProjectFiles(batch, {
    verifyBefore: async () => {
      await Promise.all(
        [...snapshot].map(async ([file, initial]) => {
          const { target, text } = await initial;
          const unchanged = await realpath(file)
            .then(
              async (current) => current === target && (await readFile(current, 'utf8')) === text
            )
            .catch(() => false);
          if (!unchanged) throw conflict(file);
        })
      );
      await projected.verify(afterConfig, false);
    },
    verifyAfter: async () => {
      await projected.verify(afterConfig, true);
      if (configFile) {
        const { file, target, text } = configFile;
        await verifyProjectFile({ file, target, before: text }, writes.get(target)?.after ?? text);
      }
    },
  });
}

export interface TokenCreate {
  id: string;
  type: string;
  file: string;
  value: string;
  description?: string;
}

/** Добавляет токен в подключённый файл, сохраняя его формат. */
export async function createToken(
  source: string | TokenbookConfig,
  input: TokenCreate,
  cwd?: string
): Promise<{ id: string }> {
  return withProjectLock(projectRoot(source, cwd), () => createTokenFile(source, input, cwd));
}

async function createTokenFile(
  source: string | TokenbookConfig,
  { id, type, file: path, value, description }: TokenCreate,
  cwd?: string
): Promise<{ id: string }> {
  const editable = await resolveEditable(source, cwd);
  const { config, rootDir, separator, files } = editable;
  const parts = id.split('.');
  if (parts.some((part) => !TOKEN_NAME.test(part) || (separator && part.includes(separator)))) {
    throw new Error('Use dots between groups and the token name, with no spaces or braces');
  }
  if (!DTCG_TYPES.some((known) => known === type)) throw new Error(`Unknown token type: ${type}`);
  const file = [...files].find(
    ([file, kind]) =>
      (kind === 'tokens' || kind === 'themes') && relativePath(rootDir, file) === path
  )?.[0];
  if (!file) throw new Error(`Not a connected token file: ${path}`);
  const before = await buildModel(config, editModelOptions);
  if (
    modelTokens(before).some(({ token }) => token.id === id) ||
    (await tokenExists(config, id, rootDir))
  ) {
    throw new Error(`Token already exists: ${id}`);
  }

  const text = await readFile(file, 'utf8');
  const tree: unknown = JSON.parse(text);
  if (!isObject(tree)) throw new Error(`Expected a JSON object in ${path}`);
  const legacy = !hasDollarValue(tree) && hasLegacyTokens(tree);
  const parsed = parseInput(type, value, undefined);
  const note = description?.trim();
  let node: Json = legacy
    ? { type, value: parsed, ...(note ? { comment: note } : {}) }
    : { $type: type, $value: parsed, ...(note ? { $description: note } : {}) };
  const keys = separator ? [parts.join(separator)] : parts;
  let index = 0;
  let parent = tree;
  while (Object.hasOwn(parent, keys[index])) {
    const child = parent[keys[index]];
    if (!isObject(child) || '$value' in child || (legacy && isLegacyToken(child))) {
      throw new Error(`A token or property already occupies ${keys.slice(0, index + 1).join('.')}`);
    }
    index++;
    parent = child;
    if (index === keys.length) {
      if (legacy || Object.hasOwn(parent, '$root')) {
        throw new Error(`A group already occupies ${id}`);
      }
      keys.push('$root');
      break;
    }
  }
  for (const key of keys.slice(index + 1).reverse()) node = { [key]: node };
  const next = setMember(text, keys.slice(0, index), keys[index], node);
  await saveTokenFiles(
    editable,
    new Map([[file, text]]),
    new Map([[file, next]]),
    (diff, after) => {
      if (
        diff.added.length !== 1 ||
        diff.added[0].id !== id ||
        diff.removed.length ||
        diff.changed.length
      ) {
        throw new Error(`Cannot add ${id} here. Choose another path or file.`);
      }
      const entries = modelTokens(after);
      const created = entries.find(({ token }) => token.id === id)!.token;
      for (const [mode, value] of Object.entries(created.modes)) {
        const ref = value.aliases[0];
        const target = ref && entries.find(({ token }) => token.id === ref)?.token;
        const targetType = target ? target.modes[mode]?.type : undefined;
        if (targetType && DTCG_TYPES.some((known) => known === targetType) && targetType !== type) {
          throw new Error(
            `${ref} has type ${targetType} in ${mode}. Choose a ${type} token or change the type.`
          );
        }
        const { errors, warnings } = validateValue(type, value.value);
        const issue = errors[0] ?? warnings[0];
        if (issue) throw new Error(issue);
      }
    }
  );
  return { id };
}

/** Удаляет все определения токена, включая переопределения в темах. */
export async function deleteToken(
  source: string | TokenbookConfig,
  id: string,
  cwd?: string,
  revision?: string
): Promise<void> {
  return withProjectLock(projectRoot(source, cwd), () =>
    deleteTokenFiles(source, id, cwd, revision)
  );
}

async function deleteTokenFiles(
  source: string | TokenbookConfig,
  id: string,
  cwd?: string,
  revision?: string
): Promise<void> {
  const { editable, found, metadata } = await locateToken(source, id, cwd, {
    withTypes: revision !== undefined,
    required: revision === undefined,
  });
  if (revision !== undefined && (!found.length || tokenRevision(found, metadata) !== revision)) {
    throw new TokenRevisionError();
  }
  const original = new Map(found.map(({ file, text }) => [file, text]));
  const next = new Map(
    found.map(({ file, text, at }) => [file, removeMember(text, at.slice(0, -1), at.at(-1)!)])
  );
  await saveTokenFiles(editable, original, next, async (diff, after, config, readFile) => {
    const usesId = (ref: unknown) => typeof ref === 'string' && configTokenReference(ref) === id;
    if (Object.values(config.themeSurface ?? {}).some(usesId)) {
      throw new Error(
        `${id} is a theme background. Choose a different background in Settings first.`
      );
    }
    if (
      Array.isArray(config.contrast) &&
      config.contrast.some((pair) => isPair(pair) && (usesId(pair.text) || usesId(pair.background)))
    ) {
      throw new Error(
        `${id} is used in a contrast pair. Update contrast in tokenbook.config.json first.`
      );
    }
    if (config.designMd?.primary === id) {
      throw new Error(
        `${id} is the primary color in DESIGN.md. Update designMd.primary in tokenbook.config.json first.`
      );
    }
    if (
      diff.removed.length !== 1 ||
      diff.removed[0].id !== id ||
      diff.added.length ||
      diff.changed.length
    ) {
      throw new Error(
        `Cannot remove only ${id}. Check inherited tokens and references in the source files.`
      );
    }
    const remaining = modelTokens(after);
    for (const entry of config.code ?? []) {
      for (const ref of entry.tokens ?? []) {
        if (
          (id === ref || id.startsWith(`${ref}.`)) &&
          !remaining.some(({ token }) => token.id === ref || token.id.startsWith(`${ref}.`))
        ) {
          throw new Error(
            `${id} is the last token matching ${ref} in code (${entry.label}). Update code in tokenbook.config.json first.`
          );
        }
      }
    }
    const rules = await ruleFiles(config);
    for (const [key, file] of rules) {
      if (
        key !== OVERVIEW_RULE &&
        (id === key || id.startsWith(`${key}.`)) &&
        !after.sections.some((section) => section.id === key) &&
        !remaining.some(({ token }) => token.id === key || token.id.startsWith(`${key}.`)) &&
        !(config.sections ?? []).some((section) => section?.id === key)
      ) {
        throw new Error(
          `${id} is the last token covered by ${relativePath(config.rootDir, file)}. Move or remove the rule first.`
        );
      }
    }
    for (const file of new Set([...rules.values(), ...(await pageFiles(config))])) {
      replaceReferences(await readFile(file), (reference) => {
        if (reference === id) {
          throw new Error(
            `${id} is referenced in ${relativePath(config.rootDir, file)}. Replace the link first.`
          );
        }
        return null;
      });
    }
  });
}

/** Есть ли токен с таким id в файлах (для проверки имени при переименовании). */
async function tokenExists(source: string | TokenbookConfig, id: string, cwd?: string) {
  return (await locateToken(source, id, cwd, { required: false })).found.length > 0;
}

// ─── Файлы контекста ─────────────────────────────────────────────────────────

export interface ContextWrite {
  /** Папка относительно папки конфига. */
  dir: string;
  files: { file: ContextFile; bytes: number; changed: boolean }[];
}

/**
 * Пишет llms.txt, llms-full.txt, tokens.md и tokens.json на диск — как `tokenbook context`:
 * в `out`, в `context.dir` или в `output` конфига. Берётся то, что публикуется (`publish`, скрытые разделы).
 */
export async function writeContext(
  source: string | TokenbookConfig,
  { out, cwd }: { out?: string; cwd?: string } = {}
): Promise<ContextWrite> {
  const initial = await loadConfig(source, cwd);
  // Папка копий из «Настроек» (`context.dir`) — только внутри проекта, как пути файлов стилей.
  // `out` (флаг CLI) и `output` (папка сборки) задаёт сам автор, их не ограничиваем.
  const output = (config: ResolvedConfig) =>
    out
      ? resolve(out)
      : config.context?.dir?.trim()
        ? insideRoot(config.rootDir, config.context.dir.trim())
        : resolve(config.rootDir, config.output || 'tokenbook-static');
  const initialDir = output(initial);
  const owner = await access(join(initial.rootDir, '.tokenbook'), constants.W_OK)
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return access(initial.rootDir, constants.W_OK);
    })
    .then(
      () => initial.rootDir,
      (error: NodeJS.ErrnoException) => {
        if (!['EACCES', 'EPERM', 'EROFS'].includes(error.code ?? '')) throw error;
        return initialDir;
      }
    );
  return withProjectLock(owner, async () => {
    const config = await loadConfig(source, cwd);
    const dir = output(config);
    if (owner !== initial.rootDir && dir !== initialDir) {
      throw new Error('The output folder changed while saving. Try again.');
    }
    const model = await buildModel(config);
    const contents = contextFiles(model, { baseUrl: (config.basePath ?? '').replace(/\/+$/, '') });
    const enabled = enabledContextFiles(model);
    const changes = await Promise.all(
      enabled.map((file) => planProjectChange(join(dir, file), contents[file]))
    );
    await commitProjectFiles(changes, {
      protect: {
        config,
        configFile: typeof source === 'string' ? resolve(cwd ?? process.cwd(), source) : undefined,
      },
    });
    return {
      dir: relativePath(config.rootDir, dir) || '.',
      files: enabled.map((file, index) => ({
        file,
        bytes: Buffer.byteLength(contents[file]),
        changed: changes[index].before !== contents[file],
      })),
    };
  });
}

// ─── Файлы стилей и логотип ──────────────────────────────────────────────────

/** Путь выходит выше папки: `..`, `../x` — но не папка `..ai` внутри. */
const outside = (rel: string) => rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);

/** Путь из настроек → файл внутри папки конфига; выше неё и абсолютные пути не пишем. */
const insideRoot = (rootDir: string, path: string) => {
  const file = resolve(rootDir, path);
  const rel = relative(rootDir, file);
  if (isAbsolute(path) || rel === '' || outside(rel)) {
    throw new Error(`The path must be inside the config folder: ${path}`);
  }
  return file;
};

export interface GenerateWrite {
  files: { format: string; path: string; bytes: number; changed: boolean }[];
  /** Файлы, которые уже были и остались как есть (`keepExisting`). */
  kept: string[];
}

/**
 * Пишет на диск файлы стилей, у которых в настройках задан путь (`generate[].path`).
 * `keepExisting` — для первого запуска: файл, который уже есть в проекте, не перезаписывается.
 */
export async function writeGenerated(
  source: string | TokenbookConfig,
  cwd?: string,
  { keepExisting = false }: { keepExisting?: boolean } = {}
): Promise<GenerateWrite> {
  return withProjectLock(projectRoot(source, cwd), async () => {
    const config = await loadConfig(source, cwd);
    const model = await buildModel(config);
    const files: GenerateWrite['files'] = [];
    const kept: string[] = [];
    const changes: Awaited<ReturnType<typeof planProjectChange>>[] = [];
    for (const item of model.generate) {
      if (!item.path?.trim()) continue;
      const path = item.path.trim();
      // Папка вместо файла (`src/styles/`) — имя файла по умолчанию для формата.
      const target = insideRoot(
        config.rootDir,
        /[\\/]$/.test(path) ? join(path, GENERATE_FILES[item.format]) : path
      );
      const content = generateFile(model, item.format);
      const change = await planProjectChange(target, content);
      const outputPath = relativePath(config.rootDir, target);
      if (keepExisting && change.before !== null) {
        kept.push(outputPath);
        continue;
      }
      change.skipExisting = keepExisting;
      changes.push(change);
      files.push({
        format: item.format,
        path: outputPath,
        bytes: Buffer.byteLength(content),
        changed: change.before !== content,
      });
    }
    if (files.length === 0 && kept.length === 0) {
      throw new Error('No file has a path: set it in Settings → Pages');
    }
    const result = await commitProjectFiles(changes, {
      protect: {
        config,
        configFile: typeof source === 'string' ? resolve(cwd ?? process.cwd(), source) : undefined,
      },
    });
    const skipped = new Set(result.skipped.map((file) => relativePath(config.rootDir, file)));
    kept.push(...skipped);
    return { files: files.filter(({ path }) => !skipped.has(path)), kept };
  });
}

/** Сохраняет загруженный логотип рядом с конфигом; путь вернётся в форму, а в конфиг попадёт при «Сохранить». */
export async function saveLogo(
  source: string | TokenbookConfig,
  input: { variant: 'light' | 'dark'; name: string; data: string },
  cwd?: string
): Promise<{ path: string }> {
  const ext = extname(input.name).toLowerCase();
  if (!LOGO_TYPES[ext]) throw new Error('Logo must be svg, png, jpg, webp or gif');
  const bytes = Buffer.from(input.data, 'base64');
  if (bytes.length === 0) throw new Error('The file is empty');
  if (bytes.length > LOGO_MAX_BYTES) {
    throw new Error(`The logo is larger than ${LOGO_MAX_BYTES / 1024} KB`);
  }
  const path = `tokenbook-logo${input.variant === 'dark' ? '-dark' : ''}${ext}`;
  return withProjectLock(projectRoot(source, cwd), async () => {
    const config = await loadConfig(source, cwd);
    const file = insideRoot(config.rootDir, path);
    const change = await planProjectChange(file, bytes);
    await commitProjectFiles([change], {
      protect: {
        config: { ...config, brand: undefined },
        configFile: typeof source === 'string' ? resolve(cwd ?? process.cwd(), source) : undefined,
      },
    });
    return { path };
  });
}

// ─── Свои языки ──────────────────────────────────────────────────────────────

export interface TranslationData {
  /** Все строки английского интерфейса: ключ → текст. */
  template: Record<string, string>;
  /** Что уже переведено для языка `code`; пусто, если языка ещё нет. */
  translation: Record<string, string>;
}

/** Шаблон перевода и текущий файл языка (если он подключён) — для скачивания и дополнения. */
export async function readTranslationData(
  source: string | TokenbookConfig,
  code: string,
  cwd?: string
): Promise<TranslationData> {
  const config = await loadConfig(source, cwd);
  const template = localeTemplate();
  const path = config.translations?.[code];
  const translation: Record<string, string> = path
    ? await readTranslation(insideRoot(config.rootDir, path), template).catch(() => ({}))
    : {};
  return { template, translation };
}

/**
 * Сохраняет перевод языка `code` в `locales/<code>.json` рядом с конфигом. Переданные строки
 * добавляются к уже переведённым; лишние ключи отбрасываются. В конфиг путь попадёт при «Сохранить».
 */
export async function saveTranslation(
  source: string | TokenbookConfig,
  input: { code: string; strings: unknown },
  cwd?: string
): Promise<{ path: string; done: number; total: number }> {
  checkLocaleCode(input.code);
  const template = localeTemplate();
  const fresh = cleanTranslations(input.strings, template);
  if (Object.keys(fresh).length === 0) {
    throw new Error('The file has no strings from the template: use the downloaded file as a base');
  }
  return withProjectLock(projectRoot(source, cwd), async () => {
    const config = await loadConfig(source, cwd);
    const { [input.code]: configured, ...translations } = config.translations ?? {};
    const path = configured ?? `locales/${input.code}.json`;
    const file = insideRoot(config.rootDir, path);
    const change = await planProjectChange(file, '');
    if (change.before !== null && typeof change.before !== 'string') {
      throw new Error(`Cannot read the translation ${file}: the file link has no target`);
    }
    const before =
      change.before === null ? {} : await readTranslation(file, template, change.before);
    const merged = Object.fromEntries(
      Object.keys(template)
        .filter((key) => key in before || key in fresh)
        .map((key) => [key, fresh[key] ?? before[key]])
    );
    await commitProjectFiles([{ ...change, after: `${JSON.stringify(merged, null, 2)}\n` }], {
      protect: {
        config: { ...config, translations },
        configFile: typeof source === 'string' ? resolve(cwd ?? process.cwd(), source) : undefined,
      },
    });
    return { path, ...coverage(merged, template) };
  });
}
