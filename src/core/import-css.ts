// Токены из готового CSS: переменные `:root`, `@theme` Tailwind 4 и блоки тем
// (`[data-theme="dark"]`, `.dark`, `@media (prefers-color-scheme: dark)`). Имя `--color-primary-300`
// становится путём `color.primary.300`, `var(--x)` — ссылкой `{x}`, тип угадывается по значению.

import { angleInDegrees, parseSrgb } from './contrast.ts';

type Json = Record<string, unknown>;

export interface CssImport {
  /** Базовые токены отдельно для каждого входного файла. */
  bases: Json[];
  /** Тема → токены, которые в ней другие. */
  themes: Record<string, Json>;
  warnings: string[];
}

const LAYER = /^@layer(?:\s+[-\w.]+)?$/i;
const BASE =
  /^(?:(?::root|html|:host)(?:\s*,\s*\.[\w-]+)*|:where\(\s*(?::root|html|:host)\s*\)|\*|@theme(?:\s+(?:inline|static))?)$/i;

/** Тема по селектору: `[data-theme="dark"]`, `.dark`, `:root.dark`, `@media (prefers-color-scheme: dark)`. */
const themeOf = (selector: string): string | null => {
  const media = selector.match(/prefers-color-scheme\s*:\s*(dark|light)\b/i);
  if (media) return media[1].toLowerCase();
  selector = selector.replace(/^(?::root)?:where\(([^()]+)\)$/, '$1');
  const attribute = selector.match(
    /^(?::root|html|body|:host)?\[data-(?:theme|mode|color-scheme)\s*=\s*["']?([\w-]+)["']?\]$/i
  );
  if (attribute) return attribute[1];
  const className = selector.match(/^(?::root|html|body|:host)?\.([\w-]+)$/);
  const prefixedTheme = selector.match(/^\.[\w-]+-theme-([\w-]+)$/i);
  if (prefixedTheme) return prefixedTheme[1];
  if (className && /^(dark|light|theme-[\w-]+|[\w-]+-theme)$/i.test(className[1])) {
    return className[1].replace(/^theme-|-theme$/i, '');
  }
  return null;
};

/** Объявления `--name: value` по блокам, с селекторами всех уровней вложенности. */
function declarations(text: string) {
  const out: { selectors: string[]; name: string; value: string }[] = [];
  const stack: string[] = [];
  let buffer = '';
  let quote = '';
  let parentheses = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '\\') {
      buffer += text.slice(index, index + 2);
      index++;
    } else if (quote) {
      buffer += char;
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      buffer += char;
      quote = char;
    } else if (char === '/' && text[index + 1] === '*') {
      const end = text.indexOf('*/', index + 2);
      if (end === -1) break;
      index = end + 1;
    } else if (char === '(' || char === ')') {
      parentheses = Math.max(0, parentheses + (char === '(' ? 1 : -1));
      buffer += char;
    } else if (parentheses) {
      buffer += char;
    } else if (char === '{') {
      stack.push(buffer.trim());
      buffer = '';
    } else if (char === '}') {
      read(buffer);
      buffer = '';
      stack.pop();
    } else if (char === ';') {
      read(buffer);
      buffer = '';
    } else {
      buffer += char;
    }
  }
  function read(chunk: string) {
    const match = chunk.trim().match(/^--([\w-]+)\s*:\s*([\s\S]+)$/);
    if (match)
      out.push({
        selectors: stack.filter((selector) => !LAYER.test(selector)),
        name: match[1],
        value: match[2].trim(),
      });
  }
  return out;
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const DIMENSION = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|rem)$/i;
const DURATION = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(ms|s)$/i;
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTION = /^(rgba?|hsla?|oklch|oklab|lab|lch)\(\s*([^)]*)\)$/i;
const VAR = /^var\(\s*--([\w-]+)\s*\)$/;

/** Цвет DTCG 2025.10 из CSS: hex, rgb, hsl, oklch, oklab, lab, lch. */
function color(value: string): Json | null {
  const hex = value.match(HEX)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((char) => char + char).join('') : hex;
    const channels = [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16) / 255);
    const alpha = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
    return {
      colorSpace: 'srgb',
      components: channels.map((channel) => Number(channel.toFixed(4))),
      ...(alpha < 1 ? { alpha: Number(alpha.toFixed(4)) } : {}),
      hex: `#${full.slice(0, 6).toLowerCase()}`,
    };
  }
  const match = value.match(FUNCTION);
  if (!match) return null;
  const fn = match[1].toLowerCase().replace(/a$/, '');
  if (fn === 'rgb') {
    const rgba = parseSrgb(value);
    if (!rgba) return null;
    return {
      colorSpace: 'srgb',
      components: rgba.slice(0, 3).map((channel) => Number((channel / 255).toFixed(4))),
      ...(rgba[3] < 1 ? { alpha: rgba[3] } : {}),
    };
  }
  const [channels, alphaPart, extra] = match[2]
    .toLowerCase()
    .split('/')
    .map((part) => part.trim());
  if (extra !== undefined) return null;
  const parts = channels.split(/[\s,]+/).filter(Boolean);
  const alphaText =
    alphaPart ??
    (fn === 'hsl' && channels.includes(',') && parts.length === 4 ? parts.pop() : undefined);
  if (parts.length !== 3) return null;
  const alpha =
    alphaText === undefined
      ? 1
      : alphaText.endsWith('%')
        ? Number(alphaText.slice(0, -1)) / 100
        : Number(alphaText);
  if (!Number.isFinite(alpha) || alphaText === '') return null;
  const components = parts.map((part, index) => {
    if ((fn === 'hsl' && index === 0) || (fn.endsWith('lch') && index === 2))
      return angleInDegrees(part);
    if (!part.endsWith('%')) return NUMBER.test(part) ? Number(part) : NaN;
    const scale = fn.startsWith('ok')
      ? index === 0
        ? 1
        : 0.4
      : index === 0 || fn === 'hsl'
        ? 100
        : fn === 'lab'
          ? 125
          : 150;
    return (Number(part.slice(0, -1)) * scale) / 100;
  });
  if (components.some((part) => !Number.isFinite(part))) return null;
  return {
    colorSpace: fn,
    components: components.map((part) => Number(part.toFixed(4))),
    ...(alpha < 1 ? { alpha: Math.max(0, Number(alpha.toFixed(4))) } : {}),
  };
}

/** Тип и значение DTCG по значению CSS и имени переменной; `null` — значение строкой без типа. */
function token(name: string, value: string): Json {
  const ref = value.match(VAR);
  if (ref) return { $value: `{${ref[1].split('-').filter(Boolean).join('.')}}` };
  if (/^var\(/i.test(value)) return { $value: value };
  const asColor = color(value);
  if (asColor) return { $type: 'color', $value: asColor };
  const dimension = value.match(DIMENSION);
  if (dimension && Number.isFinite(Number(dimension[1])))
    return {
      $type: 'dimension',
      $value: { value: Number(dimension[1]), unit: dimension[2].toLowerCase() },
    };
  const duration = value.match(DURATION);
  if (duration && Number.isFinite(Number(duration[1])))
    return {
      $type: 'duration',
      $value: { value: Number(duration[1]), unit: duration[2].toLowerCase() },
    };
  const bezier = value.match(/^cubic-bezier\(([^)]*)\)$/i);
  if (bezier) {
    const points = bezier[1]
      .split(',')
      .map((part) => (NUMBER.test(part.trim()) ? Number(part) : NaN));
    if (
      points.length === 4 &&
      points.every(Number.isFinite) &&
      [points[0], points[2]].every((x) => x >= 0 && x <= 1)
    ) {
      return { $type: 'cubicBezier', $value: points };
    }
  }
  if (NUMBER.test(value) && Number.isFinite(Number(value))) {
    return /weight/i.test(name)
      ? { $type: 'fontWeight', $value: Number(value) }
      : { $type: 'number', $value: Number(value) };
  }
  if (
    /font|family/i.test(name) &&
    !/size|weight|height|spacing|(?:^|-)(?:style|stretch|feature|variation|variant|display|kerning)(?:-|$)/i.test(
      name
    )
  ) {
    return {
      $type: 'fontFamily',
      $value: (value.match(/(?:[^,'"\\]|\\.|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')+/g) ?? [])
        .map((part) =>
          part
            .trim()
            .replace(/^['"]|['"]$/g, '')
            .replace(/\\(['"\\])/g, '$1')
        )
        .filter(Boolean),
    };
  }
  return { $value: value };
}

/** Кладёт токен по пути. Если путь уже занят группой или токеном — токен группы уходит в `$root`. */
function put(tree: Json, path: string[], value: Json) {
  let node = tree;
  for (const [index, key] of path.entries()) {
    const last = index === path.length - 1;
    if (!Object.hasOwn(node, key)) {
      Object.defineProperty(node, key, {
        value: last ? value : {},
        enumerable: true,
        configurable: true,
        writable: true,
      });
      if (last) return;
    }
    const current = node[key];
    if (last) {
      if (current && typeof current === 'object' && !('$value' in (current as Json))) {
        (current as Json).$root = value;
      } else {
        node[key] = value;
      }
      return;
    }
    if (current && typeof current === 'object' && '$value' in (current as Json)) {
      node[key] = { $root: current };
    } else if (!current || typeof current !== 'object') {
      node[key] = {};
    }
    node = node[key] as Json;
  }
}

export function fromCss(files: string[]): CssImport {
  const themes = new Map<string, Json>();
  const warnings: string[] = [];
  const skipped = new Set<string>();
  const baseValues = new Map<string, string>();
  const themeValues = new Map<string, Map<string, string>>();
  const groups = new Set<string>();
  const names = new Map<string, string>();
  const priority = new Set<string>();
  const baseByFile = files.map((text) => {
    const base = new Map<string, string>();
    for (const { selectors, name, value: raw } of declarations(text)) {
      const path = name.split('-').filter(Boolean);
      if (path.length === 0) continue;
      const scopes = selectors.filter((selector) => !BASE.test(selector)).map(themeOf);
      if (scopes.includes(null)) {
        skipped.add(selectors.at(-1)!);
        continue;
      }
      const theme = scopes.find(Boolean);
      const prior = names.get(path.join('.'));
      if (prior && prior !== name)
        throw new Error(`CSS variables --${prior} and --${name} map to the same token`);
      names.set(path.join('.'), name);
      const key = `${theme ?? ''}:${name}`;
      const value = raw.replace(/\s*!\s*important\s*$/i, '');
      if (value !== raw) priority.add(key);
      else if (priority.has(key)) continue;
      if (theme) {
        let values = themeValues.get(theme);
        if (!values) {
          values = new Map();
          themeValues.set(theme, values);
        }
        values.set(name, value);
      } else {
        baseValues.set(name, value);
        base.set(name, value);
      }
      for (let size = 1; size < path.length; size++) groups.add(path.slice(0, size).join('.'));
    }
    return base;
  });
  // Токен группы записывается в $root во всех файлах, иначе при слиянии он заменит дочерние.
  const tree = (values: Map<string, string>, override = false) => {
    const result: Json = {};
    for (const [name, value] of values) {
      if (override && baseValues.get(name) === value) continue;
      const path = name.split('-').filter(Boolean);
      if (groups.has(path.join('.'))) path.push('$root');
      put(result, path, token(name, value));
    }
    return result;
  };
  const bases = baseByFile.map((values) => tree(values));
  // Сравниваем с итоговой базой, когда учтены все объявления из всех файлов.
  for (const [theme, values] of themeValues) {
    const overrides = tree(values, true);
    if (Object.keys(overrides).length > 0) themes.set(theme, overrides);
  }
  if (skipped.size > 0) {
    warnings.push(
      `Variables in other selectors were skipped: ${[...skipped].slice(0, 5).join(', ')}${skipped.size > 5 ? '…' : ''}`
    );
  }
  return { bases, themes: Object.fromEntries(themes), warnings };
}
