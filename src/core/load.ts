import { defaultLocales, knownLocales, loadTranslations } from './translations.ts';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, resolve } from 'node:path';
import { glob, type FileSystemAdapter } from 'tinyglobby';
import { sectionTitle } from '../i18n.ts';
import { VERSION } from '../version.ts';
import { CHANGELOG_DIR, loadChangelog } from './changelog.ts';
import { visibleChangelog } from './history.ts';
import {
  hasDollarValue,
  hasLegacyTokens,
  jsonPointer,
  normalizeTokens,
  type NormalizeOptions,
} from './normalize.ts';
import { loadBrand } from './brand.ts';
import { loadPages } from './pages.ts';
import {
  projectRoot,
  readProjectSnapshot,
  recoverImportedSources,
  recoverProject,
} from './project-lock.ts';
import { computeContrast, configTokenReference } from './contrast.ts';
import { formatTypographyFields, formatValue, strokeFields } from './format.ts';
import { loadRules } from './rules.ts';
import { allTokens, countTokens } from './tree.ts';
import {
  AUDIT_CHECKS,
  CONTEXT_FILES,
  CONTEXT_PARTS,
  MCP_TOOLS,
  mcpMode,
  SITE_BLOCKS,
  CARD_BLOCKS,
  flags,
} from './features.ts';
import { codeNames } from './usage.ts';
import type {
  GroupModel,
  Locale,
  ModeValue,
  ResolvedConfig,
  SectionModel,
  TokenbookConfig,
  TokenbookModel,
  TokenModel,
  ViewType,
} from './types.ts';

export type Json = Record<string, unknown>;

export interface RawToken {
  id: string;
  path: string[];
  root?: true;
  type?: string;
  value: unknown;
  description?: string;
  /** `$deprecated` токена или ближайшей группы: `true` или пояснение. */
  deprecated?: string | true;
}

export interface Resolved {
  value: unknown;
  type: string;
  aliases: string[];
  references: string[];
}

const DEFAULT_MODE = 'default';

/** Встроенные языки интерфейса; свои добавляет `translations` в конфиге (см. `knownLocales`). */
export const LOCALES: Locale[] = ['ru', 'en'];
export const ALIAS = /^\{([^{}]+)\}$/;

export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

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

type ResolveTokenFiles = (patterns: string[], rootDir: string) => Promise<string[]>;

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

export async function* tokenLayers(
  config: ResolvedConfig,
  readTokenFile?: (file: string) => Promise<string>,
  resolveFiles?: ResolveTokenFiles
) {
  const options = normalizing(config);
  const merge = (files: TokenFile[]) =>
    files.reduce<Json>((tree, { json }) => deepMerge(tree, json), {});
  const baseFiles = await readTokenSources(
    config.source,
    config.rootDir,
    options,
    readTokenFile,
    resolveFiles
  );
  const base = merge(baseFiles);
  const themes = Object.entries(config.themes ?? {});
  if (themes.length === 0) {
    yield { mode: DEFAULT_MODE, tree: base, base, theme: undefined, files: baseFiles };
  }
  for (const [mode, patterns] of themes) {
    const themeFiles = await readTokenSources(
      patterns,
      config.rootDir,
      options,
      readTokenFile,
      resolveFiles
    );
    const theme = merge(themeFiles);
    yield {
      mode,
      tree: deepMerge(structuredClone(base), theme),
      base,
      theme,
      files: [...baseFiles, ...themeFiles],
    };
  }
}

export function deepMerge(target: Json, source: Json, replaceTokens = false): Json {
  for (const [key, value] of Object.entries(source)) {
    const current = Object.hasOwn(target, key) ? target[key] : undefined;
    if (
      key !== '$value' &&
      isObject(current) &&
      isObject(value) &&
      ('$value' in current === '$value' in value ||
        ('$value' in current && '$ref' in value) ||
        ('$ref' in current && '$value' in value)) &&
      !(replaceTokens && ('$value' in current || '$value' in value))
    ) {
      if ('$value' in value && !('$ref' in value)) delete current.$ref;
      if ('$ref' in value && !('$value' in value)) delete current.$value;
      if ('$extends' in value) delete current.$ref;
      if ('$ref' in value) delete current.$extends;
      deepMerge(current, value, replaceTokens);
    } else {
      // JSON может содержать __proto__: это собственный ключ, а не сеттер прототипа.
      Object.defineProperty(target, key, {
        value: structuredClone(value),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }
  return target;
}

export class TokenDocumentError extends Error {
  readonly code: 'invalid-extends' | 'invalid-pointer';
  readonly id: string;

  constructor(code: 'invalid-extends' | 'invalid-pointer', id: string, message: string) {
    super(`[tokenbook] ${message} in ${id || 'the document root'}`);
    this.code = code;
    this.id = id;
  }
}

function pointerPath(ref: unknown, id: string): string[] {
  const path = jsonPointer(ref);
  if (path) return path;
  throw new TokenDocumentError(
    'invalid-pointer',
    id,
    `Invalid JSON Pointer ${JSON.stringify(ref)}`
  );
}

export function readProperty(node: unknown, key: string): unknown {
  if (Array.isArray(node)) {
    return /^(0|[1-9]\d*)$/.test(key) ? node[Number(key)] : undefined;
  }
  return isObject(node) && Object.hasOwn(node, key) ? node[key] : undefined;
}

/** Наследование раскрывается после слияния файлов, отдельно для каждой темы. */
export function expandGroups(tree: Json): Json {
  const shallow = new Map<string, Json>();
  const expanded = new Map<string, Json>();
  const expanding = new Set<string>();
  const inheriting = new Set<string>();

  const nodeAt = (path: string[]): unknown =>
    path.length === 0 ? tree : readProperty(groupAt(path.slice(0, -1)), path.at(-1)!);

  const groupReference = (
    node: Json,
    path: string[],
    seen = new Set<string>()
  ): string[] | null => {
    const id = path.join('.');
    if ('$value' in node || (!('$extends' in node) && !('$ref' in node))) return null;
    const ref = '$extends' in node ? node.$extends : node.$ref;
    const alias = typeof ref === 'string' && '$extends' in node ? ref.match(ALIAS) : null;
    const target = alias ? alias[1].split('.') : pointerPath(ref, id);
    if (target.some((key) => key.startsWith('$') && key !== '$root')) {
      if ('$extends' in node) {
        throw new TokenDocumentError(
          'invalid-extends',
          id,
          `$extends must reference a group, got ${ref}`
        );
      }
      return null;
    }
    const key = JSON.stringify(path);
    if (seen.has(key)) {
      throw new TokenDocumentError('invalid-pointer', id, 'Circular reference');
    }
    const destination = nodeAt(target);
    if (!isObject(destination)) {
      throw new TokenDocumentError(
        '$extends' in node ? 'invalid-extends' : 'invalid-pointer',
        id,
        `Unknown reference ${ref}`
      );
    }
    if (
      '$value' in destination ||
      (!('$extends' in destination) &&
        '$ref' in destination &&
        !groupReference(destination, target, new Set([...seen, key])))
    ) {
      if ('$extends' in node) {
        throw new TokenDocumentError(
          'invalid-extends',
          id,
          `$extends must reference a group, got ${ref}`
        );
      }
      return null;
    }
    return target;
  };

  const groupAt = (path: string[]): Json | undefined => {
    const key = JSON.stringify(path);
    if (shallow.has(key)) return shallow.get(key);
    if (inheriting.has(key)) {
      throw new TokenDocumentError('invalid-extends', path.join('.'), 'Circular group inheritance');
    }
    const node = nodeAt(path);
    if (!isObject(node) || '$value' in node) return undefined;
    if (!('$extends' in node) && !('$ref' in node)) {
      shallow.set(key, node);
      return node;
    }
    inheriting.add(key);
    const target = groupReference(node, path);
    if (!target) {
      inheriting.delete(key);
      return undefined;
    }

    const local = { ...node };
    delete local.$extends;
    delete local.$ref;
    const group = deepMerge(structuredClone(expand(target)), local, true);
    shallow.set(key, group);
    inheriting.delete(key);
    return group;
  };

  const expand = (path: string[]): Json => {
    const key = JSON.stringify(path);
    const cached = expanded.get(key);
    if (cached) return cached;
    if (expanding.has(key)) {
      throw new TokenDocumentError('invalid-extends', path.join('.'), 'Circular group inheritance');
    }
    expanding.add(key);
    const group = groupAt(path) ?? {};
    const result = Object.fromEntries(
      Object.entries(group).map(([name, node]) => {
        if (!isObject(node) || (name.startsWith('$') && name !== '$root') || '$value' in node) {
          return [name, node];
        }
        const child = [...path, name];
        if ('$ref' in node && !groupReference(node, child)) {
          if (Object.keys(node).some((member) => !member.startsWith('$'))) {
            throw new TokenDocumentError(
              'invalid-pointer',
              child.join('.'),
              '$ref to a token cannot contain child tokens'
            );
          }
          const { $ref, ...metadata } = node;
          return [name, { ...metadata, $value: { $ref } }];
        }
        return [name, expand(child)];
      })
    );
    expanding.delete(key);
    expanded.set(key, result);
    return result;
  };

  return expand([]);
}

/** `$deprecated` узла: `true`/пояснение, `false` — явно не устарел, `undefined` — как у группы. */
const deprecationOf = (node: Json): string | boolean | undefined => {
  const value = node.$deprecated;
  if (value === true || value === false) return value;
  if (typeof value === 'string') return value.trim() || true;
  return undefined;
};

export function flatten(
  tree: Json,
  path: string[] = [],
  inherited: { type?: string; deprecated?: string | true } = {},
  out = new Map<string, RawToken>()
) {
  const type = typeof tree.$type === 'string' ? tree.$type : inherited.type;
  const own = deprecationOf(tree);
  const deprecated = own === undefined ? inherited.deprecated : own || undefined;
  // `$root` (DTCG 2025.10): токен самой группы, например `color.text` рядом с `color.text.subtle`.
  for (const [key, node] of Object.entries(tree)) {
    if ((key.startsWith('$') && !(key === '$root' && path.length > 0)) || !isObject(node)) continue;
    const nodePath = key === '$root' ? path : [...path, key];
    if (
      '$value' in node ||
      ('$ref' in node && Object.keys(node).every((name) => name.startsWith('$')))
    ) {
      const id = nodePath.join('.');
      const tokenOwn = deprecationOf(node);
      const tokenDeprecated = tokenOwn === undefined ? deprecated : tokenOwn || undefined;
      out.set(id, {
        id,
        path: nodePath,
        ...(key === '$root' ? { root: true } : {}),
        type: typeof node.$type === 'string' ? node.$type : type,
        value: '$value' in node ? node.$value : { $ref: node.$ref },
        description: typeof node.$description === 'string' ? node.$description : undefined,
        ...(tokenDeprecated ? { deprecated: tokenDeprecated } : {}),
      });
    } else {
      flatten(node, nodePath, { type, deprecated }, out);
    }
  }
  return out;
}

function collectGroupDescriptions(
  tree: Json,
  path: string[] = [],
  out = new Map<string, string>()
) {
  for (const [key, node] of Object.entries(tree)) {
    if (key.startsWith('$') || !isObject(node) || '$value' in node) continue;
    const nodePath = [...path, key];
    if (typeof node.$description === 'string') out.set(nodePath.join('.'), node.$description);
    collectGroupDescriptions(node, nodePath, out);
  }
  return out;
}

// ─── Раскрытие ссылок ────────────────────────────────────────────────────────

/** Ошибка ссылки: `unknown` — нет такого токена, `circular` — цикл. */
export class TokenReferenceError extends Error {
  readonly kind: 'unknown' | 'circular';
  /** Токен, на который ссылаются. */
  readonly ref: string;
  /** Цепочка от исходного токена; последний элемент — тот, где стоит ссылка. */
  readonly chain: string[];

  constructor(kind: 'unknown' | 'circular', ref: string, chain: string[]) {
    super(
      kind === 'circular'
        ? `[tokenbook] Circular reference: ${[...chain, ref].join(' → ')}`
        : `[tokenbook] Unknown reference {${ref}} in ${chain.at(-1) ?? 'tokens'}`
    );
    this.kind = kind;
    this.ref = ref;
    this.chain = chain;
  }
}

export function createResolver(tokens: Map<string, RawToken>, tree: Json) {
  const cache = new Map<string, Resolved>();
  const aliasId = (ref: string) => {
    if (!ref.endsWith('.$root')) return ref;
    const group = ref.slice(0, -'.$root'.length);
    return tokens.get(group)?.root ? group : ref;
  };

  const pointerTarget = (ref: unknown, owner: string) => {
    const path = pointerPath(ref, owner);
    let node: unknown = tree;
    for (let index = 0; index <= path.length; index++) {
      if (isObject(node) && '$value' in node) {
        const valuePath = path[index] === '$value' ? path.slice(index + 1) : undefined;
        if (index === path.length || valuePath) {
          const id = path
            .slice(0, index)
            .filter((key) => key !== '$root')
            .join('.');
          return { id, path: valuePath ?? [], node: node.$value };
        }
      }
      if (index < path.length) node = readProperty(node, path[index]);
    }
    return { id: undefined, path: [], node };
  };

  const readPointer = (
    ref: unknown,
    stack: string[],
    references: Set<string>,
    active: Set<string>
  ): unknown => {
    const owner = stack.at(-1)!;
    const target = pointerTarget(ref, owner);
    if (target.id) references.add(target.id);
    if (target.id && target.path.length === 0) return resolveToken(target.id, stack).value;
    const key = JSON.stringify([target.id, ...target.path, target.id ? null : ref]);
    if (active.has(key)) {
      throw new TokenDocumentError(
        'invalid-pointer',
        owner,
        `Circular JSON Pointer reference ${ref}`
      );
    }
    active.add(key);
    try {
      let node = target.node;
      const targetStack = target.id && target.id !== owner ? [...stack, target.id] : stack;
      for (const part of target.path) {
        if ((typeof node === 'string' && ALIAS.test(node)) || (isObject(node) && '$ref' in node)) {
          node = resolveDeep(node, targetStack, new Set(), active);
        }
        node = readProperty(node, part);
      }
      if (node === undefined) {
        throw new TokenDocumentError('invalid-pointer', owner, `Unknown JSON Pointer ${ref}`);
      }
      return resolveDeep(node, targetStack, new Set(), active);
    } finally {
      active.delete(key);
    }
  };

  const resolveDeep = (
    value: unknown,
    stack: string[],
    references: Set<string>,
    active: Set<string>
  ): unknown => {
    if (typeof value === 'string') {
      const match = value.match(ALIAS);
      if (!match) return value;
      const id = aliasId(match[1]);
      references.add(id);
      return resolveToken(id, stack).value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => resolveDeep(item, stack, references, active));
    }
    if (isObject(value)) {
      if ('$ref' in value) return readPointer(value.$ref, stack, references, active);
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
          key,
          resolveDeep(item, stack, references, active),
        ])
      );
    }
    return value;
  };

  const resolveToken = (id: string, stack: string[] = []): Resolved => {
    const cached = cache.get(id);
    if (cached) return cached;
    if (stack.includes(id)) {
      throw new TokenReferenceError('circular', id, stack);
    }
    const token = tokens.get(id);
    if (!token) {
      throw new TokenReferenceError('unknown', id, stack);
    }

    let result: Resolved;
    const match = typeof token.value === 'string' ? token.value.match(ALIAS) : null;
    let alias = match ? aliasId(match[1]) : undefined;
    if (isObject(token.value) && '$ref' in token.value) {
      const target = pointerTarget(token.value.$ref, id);
      if (target.path.length === 0) alias = target.id;
    }
    if (alias) {
      const target = resolveToken(alias, [...stack, id]);
      result = {
        value: target.value,
        type: token.type ?? target.type,
        aliases: [alias, ...target.aliases],
        references: [alias],
      };
    } else {
      const references = new Set<string>();
      result = {
        value: resolveDeep(token.value, [...stack, id], references, new Set()),
        type: token.type ?? (typeof token.value === 'string' ? 'string' : 'unknown'),
        aliases: [],
        references: [...references],
      };
    }
    cache.set(id, result);
    return result;
  };

  return resolveToken;
}

// ─── Модель ──────────────────────────────────────────────────────────────────

const toModeValue = ({ value, type, aliases }: Resolved, definition: unknown): ModeValue => ({
  value,
  type,
  aliases,
  definitionHash: createHash('sha256')
    .update(
      JSON.stringify(definition, (_, item: unknown) =>
        isObject(item)
          ? Object.fromEntries(
              Object.keys(item)
                .sort()
                .map((key) => [key, item[key]])
            )
          : item
      ) ?? ''
    )
    .digest('hex'),
  css: formatValue(type, value),
  fields: type === 'typography' ? formatTypographyFields(value) : strokeFields(type, value),
});

function buildGroup(
  path: string[],
  tokens: TokenModel[],
  descriptions: Map<string, string>
): GroupModel {
  const depth = path.length;
  const group: GroupModel = {
    id: path.join('.'),
    path,
    name: path.at(-1) ?? '',
    description: descriptions.get(path.join('.')),
    tokens: [],
    groups: [],
  };
  const children = new Map<string, TokenModel[]>();
  for (const token of tokens) {
    // `<= depth`: токен верхнего уровня без группы (`{ "x": { "$value": … } }`) — в свою же группу.
    if (token.path.length <= depth + 1) {
      group.tokens.push(token);
    } else {
      const key = token.path[depth];
      const list = children.get(key);
      if (list) list.push(token);
      else children.set(key, [token]);
    }
  }
  for (const [key, list] of children) {
    group.groups.push(buildGroup([...path, key], list, descriptions));
  }
  return group;
}

/**
 * Разделы для группы верхнего уровня, которой нет в `sections` конфига. Обычно это один раздел на группу.
 * Но у библиотек часто есть «обёртка» (`core`, `global`, `semantic`) без своих токенов, внутри которой лежат
 * цвета, отступы и шрифты вперемешку: такая группа делится на разделы по вложенным группам, иначе всё
 * окажется в одной таблице.
 */
function autoSections(group: GroupModel, depth = 0): { id: string; tokens: string[] }[] {
  const families = new Set(
    group.groups.flatMap(allTokens).map((token) => TYPE_FAMILY[token.type] ?? token.type)
  );
  // Группа с говорящим именем (`radius`, `font`, `motion`…) — уже готовый раздел, даже если внутри разные типы.
  const named = SPECIFIC_NAME.test(group.name);
  const wrapper =
    !named && group.tokens.length === 0 && group.groups.length >= 2 && families.size > 1;
  if (!wrapper || depth >= 2) return [{ id: group.id.replaceAll('.', '-'), tokens: [group.id] }];
  return group.groups.flatMap((child) => autoSections(child, depth + 1));
}

/** Типы DTCG по смыслу: «обёртка» — это группа, где смешаны разные семейства. */
const TYPE_FAMILY: Record<string, string> = {
  color: 'color',
  gradient: 'color',
  dimension: 'size',
  number: 'size',
  fontFamily: 'type',
  fontWeight: 'type',
  typography: 'type',
  duration: 'motion',
  cubicBezier: 'motion',
  transition: 'motion',
};
/** Имена групп, по которым вид раздела определяется сразу (см. `detectView`). */
const SPECIFIC_NAME =
  /animation|motion|screen|breakpoint|media|round|radius|corner|stroke|border|outline|opacity|alpha|container|wrapper|column|grid|font|typo|type|text|shadow|elevation|space|spacing|size/i;

function detectView(key: string, groups: GroupModel[]): ViewType {
  const tokens = groups.flatMap(allTokens);
  const types = new Set(tokens.map((token) => token.type));
  const name = key.toLowerCase();

  const motion = ['duration', 'cubicBezier', 'transition'];
  if (types.has('color') && types.size === 1) return 'color';
  if (types.size > 0 && [...types].every((type) => motion.includes(type))) return 'motion';
  if (/animation|motion/.test(name) && !types.has('dimension')) return 'motion';
  if (types.has('typography') || types.has('fontFamily')) return 'typography';
  if (types.has('shadow')) return 'shadow';
  if (/screen|breakpoint|media/.test(name)) return 'breakpoint';
  if (/round|radius|corner/.test(name)) return 'radius';
  if (/stroke|border|outline/.test(name)) return 'stroke';
  if (/opacity|alpha/.test(name)) return 'opacity';
  if (/container|wrapper/.test(name) && types.has('dimension')) return 'container';
  if (/column|grid/.test(name) && types.size === 1 && types.has('number')) return 'column';
  if (types.has('dimension')) return 'scale';
  return 'table';
}

export interface BuildOptions {
  /** Режим правки: не прятать скрытые разделы и то, что выключено в `publish` (см. `TokenbookModel.preview`). */
  preview?: boolean;
  /** При сравнении токенов журнал не нужен. */
  skipChangelog?: boolean;
  /** В редакторе позволяет проверить подготовленный JSON перед записью. */
  readTokenFile?: (file: string) => Promise<string>;
  /** Позволяет собрать модель из уже зафиксированного списка файлов. */
  resolveTokenFiles?: ResolveTokenFiles;
}

export async function buildModel(
  config: ResolvedConfig,
  options?: BuildOptions
): Promise<TokenbookModel> {
  return readProjectSnapshot(config.rootDir, () => buildModelFromFiles(config, options));
}

async function buildModelFromFiles(
  config: ResolvedConfig,
  { preview = false, skipChangelog = false, readTokenFile, resolveTokenFiles }: BuildOptions = {}
): Promise<TokenbookModel> {
  const modes: string[] = [];
  const themedIds = new Set<string>();
  const resolvers = new Map<string, ReturnType<typeof createResolver>>();
  const flats = new Map<string, Map<string, RawToken>>();
  const descriptions = new Map<string, string>();
  let orderTree: Json | undefined;

  for await (const { mode, tree, base, theme } of tokenLayers(
    config,
    readTokenFile,
    resolveTokenFiles
  )) {
    modes.push(mode);
    orderTree ??= structuredClone(base);
    if (theme) {
      for (const id of flatten(theme).keys()) themedIds.add(id);
      orderTree = deepMerge(orderTree, theme);
    }
    const document = expandGroups(tree);
    collectGroupDescriptions(document, [], descriptions);
    const flat = flatten(document);
    flats.set(mode, flat);
    resolvers.set(mode, createResolver(flat, document));
  }

  // Прямые определения сохраняют порядок файлов. Унаследованные токены добавляются из тем.
  const order = new Map<string, RawToken | undefined>(
    [...flatten(orderTree ?? {}).keys()].map((id) => [id, undefined])
  );
  for (const flat of flats.values()) {
    for (const [id, raw] of flat) order.set(id, raw);
  }
  const tokens: TokenModel[] = [];
  for (const raw of order.values()) {
    if (!raw) continue;
    const modeValues: Record<string, ModeValue> = {};
    const references = new Set<string>();
    let type = raw.type ?? 'unknown';
    for (const mode of modes) {
      const resolver = resolvers.get(mode)!;
      try {
        const resolved = resolver(raw.id);
        Object.defineProperty(modeValues, mode, {
          value: toModeValue(resolved, flats.get(mode)?.get(raw.id)?.value),
          enumerable: true,
          configurable: true,
          writable: true,
        });
        type = resolved.type;
        for (const ref of resolved.references) if (ref !== raw.id) references.add(ref);
      } catch (error) {
        // Токен есть не во всех темах — пропускаем только «нет такого токена» про сам токен.
        const missing = error instanceof TokenReferenceError && error.chain.length === 0;
        if (!missing) throw error;
      }
    }
    const cssValues = new Set(Object.values(modeValues).map((item) => item.css));
    tokens.push({
      id: raw.id,
      path: raw.path,
      name: raw.path.at(-1)!,
      type,
      description: raw.description,
      ...(raw.deprecated ? { deprecated: raw.deprecated } : {}),
      cssVar: `--${raw.path.join('-')}`,
      code: codeNames({ id: raw.id, path: raw.path, type }, config.code ?? []),
      themed: modes.length > 1 && (themedIds.has(raw.id) || cssValues.size > 1),
      modes: modeValues,
      references: [...references],
      referencedBy: [],
    });
  }

  const byId = new Map(tokens.map((token) => [token.id, token]));
  for (const token of tokens) {
    for (const ref of token.references) byId.get(ref)?.referencedBy.push(token.id);
  }

  const topLevel = new Map<string, TokenModel[]>();
  for (const token of tokens) {
    const key = token.path[0];
    const list = topLevel.get(key);
    if (list) list.push(token);
    else topLevel.set(key, [token]);
  }
  const groups = new Map(
    [...topLevel].map(([key, list]) => [key, buildGroup([key], list, descriptions)])
  );

  // Группы по id (`core.color`): раздел можно собрать и из вложенной группы, не только из верхней.
  const groupsById = new Map<string, GroupModel>();
  const indexGroups = (group: GroupModel) => {
    groupsById.set(group.id, group);
    group.groups.forEach(indexGroups);
  };
  groups.forEach(indexGroups);

  // Раздел без списка `tokens` (опечатка в конфиге) сайт не роняет: о нём скажет `tokenbook check`.
  const sectionConfigs = (config.sections ?? []).filter(
    (section) =>
      isObject(section) &&
      typeof section.id === 'string' &&
      Array.isArray(section.tokens) &&
      section.tokens.length > 0 &&
      section.tokens.every((item) => typeof item === 'string')
  );
  const covered = new Set(sectionConfigs.flatMap((section) => section.tokens));
  for (const group of groups.values()) {
    if (covered.has(group.id)) continue;
    // Часть «обёртки» уже в конфиге (например, скрыта в настройках): второй раз её не добавляем.
    sectionConfigs.push(
      ...autoSections(group).filter((section) => !section.tokens.some((id) => covered.has(id)))
    );
  }

  const sections: SectionModel[] = sectionConfigs
    .map((section) => {
      const sectionGroups = section.tokens
        .map((key) => groupsById.get(key))
        .filter((group): group is GroupModel => Boolean(group));
      // Имя и вид определяет последний сегмент пути: `core.radius` — это «radius».
      const firstKey = section.tokens[0].split('.').at(-1)!;
      return {
        id: section.id,
        title: section.title ?? sectionTitle(firstKey, config.locale),
        description: section.description ?? sectionGroups[0]?.description,
        view: section.view ?? config.views?.[firstKey] ?? detectView(firstKey, sectionGroups),
        groups: sectionGroups,
        count: sectionGroups.reduce((sum, group) => sum + countTokens(group), 0),
        ...(section.hidden ? { hidden: true } : {}),
      };
    })
    .filter((section) => section.count > 0 && (preview || !section.hidden));

  const surfaces: Record<string, string> = {};
  for (const [mode, ref] of Object.entries(config.themeSurface ?? {})) {
    if (typeof ref !== 'string') continue;
    const id = configTokenReference(ref);
    const token = tokens.find((item) => item.id === id);
    surfaces[mode] = token?.modes[mode]?.css ?? ref;
  }

  const publish = {
    rules: config.publish?.rules !== false,
    changelog: config.publish?.changelog !== false,
    agents: config.publish?.agents !== false,
    css: config.publish?.css !== false,
    audit: config.publish?.audit !== false,
  };
  const unpublished = (on: boolean) => !on && !preview;
  const visible = new Set(
    sections.flatMap((section) => section.groups.flatMap(allTokens)).map((token) => token.id)
  );
  const hiddenTokenGroups = sectionConfigs
    .filter((section) => section.hidden)
    .flatMap((section) => section.tokens);
  const changelog =
    skipChangelog || unpublished(publish.changelog) ? [] : await loadChangelog(config);

  return {
    ...(hiddenTokenGroups.length > 0 ? { hiddenTokenGroups } : {}),
    ...(config.designMd ? { designMd: config.designMd } : {}),
    title: config.title ?? 'Tokenbook',
    brand: await loadBrand(config),
    generate: config.generate?.length ? config.generate : [{ format: 'css' }],
    // TOKENBOOK_MCP=off|on — переопределение флагом `--mcp` / `--no-mcp` команд dev, build, start.
    mcp:
      process.env.TOKENBOOK_MCP === 'off'
        ? 'off'
        : process.env.TOKENBOOK_MCP === 'on'
          ? 'public'
          : mcpMode(config.mcp),
    mcpTools: flags(MCP_TOOLS, config.mcpTools),
    audit: flags(AUDIT_CHECKS, config.audit),
    usageScan: (config.usage?.length ?? 0) > 0,
    context: {
      files: flags(CONTEXT_FILES, config.context?.files),
      include: flags(CONTEXT_PARTS, config.context?.include),
      dir: config.context?.dir ?? '',
      sync: config.context?.sync === true,
    },
    site: flags(SITE_BLOCKS, config.site),
    card: flags(CARD_BLOCKS, config.card),
    description: config.description,
    locale: config.locale,
    strings: await loadTranslations(config),
    locales: [
      ...new Set([
        config.locale,
        ...(config.locales ?? defaultLocales(config)).filter((item) =>
          knownLocales(config).includes(item)
        ),
      ]),
    ],
    modes,
    surfaces,
    sections,
    links: (config.links ?? []).filter((link) => !link.hidden),
    versions: config.versions ?? [],
    contrast: computeContrast(tokens, modes, surfaces, config),
    rules: unpublished(publish.rules) ? {} : await loadRules(config),
    code: config.code ?? [],
    pages: await loadPages(config),
    changelog: preview ? changelog : visibleChangelog(changelog, hiddenTokenGroups, visible),
    count: visible.size,
    version: VERSION,
    publish,
    preview,
  };
}

export async function loadTokenbook(config: string | TokenbookConfig, cwd?: string) {
  return readProjectSnapshot(projectRoot(config, cwd), async () =>
    buildModelFromFiles(await loadConfig(config, cwd))
  );
}
