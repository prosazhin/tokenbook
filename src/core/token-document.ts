import { isObject, type Json } from './json.ts';
import { jsonPointer } from './normalize.ts';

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

export const ALIAS = /^\{([^{}]+)\}$/;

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

function createResolver(tokens: Map<string, RawToken>, tree: Json) {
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

export function resolveDocument(tree: Json) {
  const document = expandGroups(tree);
  const tokens = flatten(document);
  return { document, tokens, resolveToken: createResolver(tokens, document) };
}
