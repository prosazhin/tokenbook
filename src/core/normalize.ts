// Приведение чужих файлов токенов к DTCG 2025.10 при чтении: библиотеки приходят в разных видах,
// а подгонять их под tokenbook человек не должен. Всё, что здесь делается, не теряет данных
// и не меняет файлы на диске: правка в `dev` пишет в исходный файл как был.
//
// 1. Формат Style Dictionary (`value`, `type`, `comment` вместо `$value`, `$type`, `$description`).
// 2. Строковые значения: `#rrggbb` для цвета, `16px` / `1rem` для размера и `200ms` / `0.2s` для длительности в объект DTCG 2025.10.
// 3. Имена с разделителем (`button-primary-hover`): ключ `nameSeparator` в конфиге делает из них вложенные группы.
//    Ссылки `{button-primary-hover}` переписываются так же.

import { isObject, type Json } from './json.ts';

export interface NormalizeOptions {
  /** Разделитель в плоских именах токенов: `-` превращает `a-b-c` в `a.b.c`. */
  nameSeparator?: string;
}

/** В дереве есть признак DTCG: формат Style Dictionary не ищем. */
export const hasDollarValue = (node: unknown, includeReferences = true): boolean =>
  isObject(node) &&
  ('$value' in node ||
    (includeReferences && ('$ref' in node || '$extends' in node)) ||
    (!isLegacyToken(node) &&
      Object.entries(node).some(
        ([key, child]) =>
          (!key.startsWith('$') || key === '$root') && hasDollarValue(child, includeReferences)
      )));

/** JSON Pointer во фрагменте URI. `null` — ссылка на другой документ или неверный синтаксис. */
export function jsonPointer(ref: unknown): string[] | null {
  if (typeof ref !== 'string' || !ref.startsWith('#')) return null;
  try {
    const path = decodeURIComponent(ref.slice(1));
    if (path === '') return [];
    if (path.startsWith('/') && !/~(?![01])/.test(path)) {
      return path
        .slice(1)
        .split('/')
        .map((key) => key.replace(/~1/g, '/').replace(/~0/g, '~'));
    }
  } catch {
    // Некорректное процентное кодирование.
  }
  return null;
}

export const pointerFromPath = (path: string[]) =>
  '#' +
  path
    .map(
      (key) =>
        '/' + encodeURIComponent(key.replace(/~/g, '~0').replace(/\//g, '~1')).replace(/%24/g, '$')
    )
    .join('');

/** Узел Style Dictionary: `value` есть, а вложенных токенов с `value` нет. */
export function isLegacyToken(node: Json): boolean {
  if (!Object.hasOwn(node, 'value')) return false;
  const value = node.value;
  // `value` может быть именем дочернего токена в группе. Объект размера в значении
  // тоже содержит вложенное `value`, но не объявляет тип токена внутри.
  if (
    isObject(value) &&
    (Object.hasOwn(value, '$value') ||
      (Object.hasOwn(value, 'value') && typeof (value.type ?? value.$type) === 'string') ||
      (typeof (node.type ?? node.$type) !== 'string' && hasDollarValue(value, false)))
  )
    return false;
  return !Object.entries(node).some(
    ([key, child]) => key !== 'value' && isObject(child) && ('value' in child || '$value' in child)
  );
}

/** В файле Style Dictionary формат задают определения токенов, а не строки в метаданных. */
export const hasLegacyTokens = (tree: Json): boolean =>
  Object.entries(tree).some(
    ([key, child]) =>
      !key.startsWith('$') && isObject(child) && (isLegacyToken(child) || hasLegacyTokens(child))
  );

/** Ссылки Style Dictionary заканчиваются на `.value`: `{color.brand.value}` → `{color.brand}`. */
function legacyRefs(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(/^\{([^{}]+)\.value\}$/, '{$1}');
  if (Array.isArray(value)) return value.map(legacyRefs);
  if (isObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, legacyRefs(v)]));
  }
  return value;
}

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const DIMENSION = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|rem)$/i;
const DURATION = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(ms|s)$/i;

/** Свой ключ объекта даже для `__proto__`: обычное присваивание сменило бы прототип и потеряло группу. */
const put = (target: Json, key: string, value: unknown) =>
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });

/** `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` → цвет DTCG; остальное без изменений. */
export function colorFromHex(value: string): Json | null {
  if (!HEX.test(value)) return null;
  let digits = value.slice(1).toLowerCase();
  if (digits.length <= 4) digits = [...digits].map((char) => char + char).join('');
  const bytes = [0, 2, 4, 6]
    .slice(0, digits.length / 2)
    .map((index) => parseInt(digits.slice(index, index + 2), 16));
  const [r, g, b, a] = bytes;
  const color: Json = {
    colorSpace: 'srgb',
    components: [r / 255, g / 255, b / 255].map((item) => Number(item.toFixed(4))),
    hex: `#${digits.slice(0, 6)}`,
  };
  if (a !== undefined && a !== 255) color.alpha = Number((a / 255).toFixed(3));
  return color;
}

/** `16px`, `1.5rem` → размер DTCG. */
export function dimensionFromString(value: string): Json | null {
  const match = DIMENSION.exec(value.trim());
  return match && Number.isFinite(Number(match[1]))
    ? { value: Number(match[1]), unit: match[2].toLowerCase() }
    : null;
}

/** Строка, которую можно прочитать как цвет или размер, → объект DTCG; тип берётся с токена или из вида строки. */
function normalizeValue(type: string | undefined, value: unknown) {
  if (typeof value !== 'string') return { type, value };
  if (type === 'color' || type === undefined) {
    const color = colorFromHex(value.trim());
    if (color) return { type: 'color', value: color };
  }
  if (type === 'dimension') {
    const dimension = dimensionFromString(value);
    if (dimension) return { type, value: dimension };
  }
  if (type === 'duration') {
    // `200ms`, `0.2s` из Style Dictionary и Tokens Studio.
    const match = DURATION.exec(value.trim());
    if (match && Number.isFinite(Number(match[1])))
      return { type, value: { value: Number(match[1]), unit: match[2].toLowerCase() } };
  }
  return { type, value };
}

function renameRefs(
  value: unknown,
  separator: string,
  groupTokens: Set<string>,
  member?: string
): unknown {
  if (member?.startsWith('$') && !['$value', '$ref', '$extends', '$root'].includes(member))
    return value;
  if (typeof value === 'string') {
    if (member === '$ref' || member === '$extends') {
      const path = jsonPointer(value);
      if (path) {
        const property = path.findIndex((key) => key.startsWith('$'));
        const end = property < 0 ? path.length : property;
        const source = path.slice(0, end);
        const names = source.flatMap((key) => key.split(separator).filter(Boolean));
        if (groupTokens.has(JSON.stringify(source))) names.push('$root');
        return pointerFromPath([...names, ...path.slice(end)]);
      }
    }
    return value.replace(
      /^\{([^{}]+)\}$/,
      (_, inner: string) =>
        `{${inner
          .split('.')
          .flatMap((key) => key.split(separator).filter(Boolean))
          .join('.')}}`
    );
  }
  if (Array.isArray(value)) return value.map((item) => renameRefs(item, separator, groupTokens));
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, renameRefs(v, separator, groupTokens, k)])
    );
  }
  return value;
}

function setPath(tree: Json, path: string[], node: unknown) {
  let current = tree;
  for (const key of path.slice(0, -1)) {
    const next = Object.hasOwn(current, key) ? current[key] : undefined;
    if (isObject(next) && !('$value' in next)) {
      current = next;
    } else {
      const created: Json = isObject(next) ? { $root: next } : {};
      put(current, key, created);
      current = created;
    }
  }
  const last = path.at(-1)!;
  const existing = Object.hasOwn(current, last) ? current[last] : undefined;
  if (isObject(node) && '$value' in node && isObject(existing) && !('$value' in existing)) {
    put(existing, '$root', node);
  } else {
    put(current, last, node);
  }
}

/**
 * Приводит дерево токенов к DTCG 2025.10. Возвращает то же дерево, если менять нечего.
 * Файл в DTCG остаётся как есть, кроме строковых цветов и размеров.
 */
export function normalizeTokens(tree: Json, options: NormalizeOptions = {}): Json {
  const legacy = !hasDollarValue(tree) && hasLegacyTokens(tree);
  const separator = options.nameSeparator;
  let changed = false;

  const walk = (node: Json, inherited: string | undefined): Json => {
    const groupType = node.$type ?? (legacy ? node.type : undefined);
    const type = typeof groupType === 'string' ? groupType : inherited;
    const out: Json = {};
    for (const [key, child] of Object.entries(node)) {
      if (!isObject(child)) {
        // `type` группы в старом формате — тип для всех токенов внутри.
        if (legacy && key === 'type' && typeof child === 'string' && !('$type' in node)) {
          put(out, '$type', child);
          changed = true;
        } else put(out, key, child);
        continue;
      }
      let token: Json = child;
      if (legacy && !key.startsWith('$') && isLegacyToken(child)) {
        token = { $value: legacyRefs(child.value) };
        const own = child.type ?? child.$type;
        if (typeof own === 'string') token.$type = own;
        const note = child.comment ?? child.description;
        if (typeof note === 'string') token.$description = note;
        if (typeof child.$deprecated === 'boolean' || typeof child.$deprecated === 'string') {
          token.$deprecated = child.$deprecated;
        }
        changed = true;
      }
      if ('$value' in token && (key === '$root' || !key.startsWith('$'))) {
        const own = typeof token.$type === 'string' ? token.$type : type;
        const next = normalizeValue(own, token.$value);
        if (next.value !== token.$value) {
          token = {
            ...token,
            $value: next.value,
            ...(own === undefined && next.type ? { $type: next.type } : {}),
          };
          changed = true;
        }
        put(out, key, token);
      } else if (key.startsWith('$')) {
        put(out, key, child);
      } else {
        put(out, key, walk(child, type));
      }
    }
    return out;
  };

  const walked = walk(tree, undefined);

  if (!separator) return changed ? walked : tree;

  // Плоские имена → вложенные группы: тип и описание групп не трогаем, токены переносим по пути.
  const nested: Json = {};
  const tokenPaths = new Map<string, string[]>();
  const names = new Set<string>();
  const spread = (node: Json, path: string[], source: string[]) => {
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('$')) {
        if (path.length === 0) setPath(nested, [key], child);
        continue;
      }
      if (!isObject(child)) continue;
      const here = [...path, ...key.split(separator).filter(Boolean)];
      const original = [...source, key];
      if (here.some((part) => part.startsWith('$')))
        throw new Error(`Reserved name after splitting ${original.join('.')}`);
      if (here.length === path.length)
        throw new Error(`Empty token name after splitting ${original.join('.')}`);
      if ('$value' in child) {
        const name = JSON.stringify(here);
        if (names.has(name)) throw new Error(`Duplicate token after splitting: ${here.join('.')}`);
        names.add(name);
        tokenPaths.set(JSON.stringify(original), here);
        setPath(nested, here, child);
      } else {
        spread(child, here, original);
        // Метаданные группы (`$type`, `$description`) лежат в самой группе.
        for (const [meta, value] of Object.entries(child)) {
          if (meta === '$root') {
            const name = JSON.stringify(here);
            if (names.has(name))
              throw new Error(`Duplicate token after splitting: ${here.join('.')}`);
            names.add(name);
          }
          if (meta.startsWith('$') && meta !== '$value') {
            setPath(nested, [...here, meta], value);
          }
        }
      }
    }
  };
  spread(walked, [], []);
  const groupTokens = new Set<string>();
  for (const [source, path] of tokenPaths) {
    const node = path.reduce<unknown>(
      (value, key) => (isObject(value) && Object.hasOwn(value, key) ? value[key] : undefined),
      nested
    );
    if (isObject(node) && '$root' in node && !('$value' in node)) groupTokens.add(source);
  }
  return renameRefs(nested, separator, groupTokens) as Json;
}
