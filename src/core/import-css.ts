// Токены из готового CSS: переменные `:root`, `@theme` Tailwind 4 и блоки тем
// (`[data-theme="dark"]`, `.dark`, `@media (prefers-color-scheme: dark)`). Имя `--color-primary-300`
// становится путём `color.primary.300`, `var(--x)` — ссылкой `{x}`, тип угадывается по значению.

type Json = Record<string, unknown>;

export interface CssImport {
  /** Базовые токены отдельно для каждого входного файла. */
  bases: Json[];
  /** Тема → токены, которые в ней другие. */
  themes: Record<string, Json>;
  warnings: string[];
}

const BASE =
  /^(?:(?::root|html|:host)(?:\s*,\s*\.[\w-]+)*|:where\(\s*(?::root|html|:host)\s*\)|\*|@theme(?:\s+(?:inline|static))?)$/i;

/** Тема по селектору: `[data-theme="dark"]`, `.dark`, `:root.dark`, `@media (prefers-color-scheme: dark)`. */
const themeOf = (selector: string): string | null => {
  const media = selector.match(/prefers-color-scheme:\s*(dark|light)/i);
  if (media) return media[1].toLowerCase();
  const attribute = selector.match(
    /\[data-(?:theme|mode|color-scheme)\s*=\s*["']?([\w-]+)["']?\]/i
  );
  if (attribute) return attribute[1];
  const className = selector.match(/\.([\w-]+)/);
  const prefixedTheme = selector
    .replace(/^(?::root)?:where\(([^()]+)\)$/, '$1')
    .match(/^\.[\w-]+-theme-([\w-]+)$/i);
  if (prefixedTheme) return prefixedTheme[1];
  if (className && /^(dark|light|theme-[\w-]+|[\w-]+-theme)$/i.test(className[1])) {
    return className[1].replace(/^theme-|-theme$/i, '');
  }
  return null;
};

/** Объявления `--name: value` по блокам, с селекторами всех уровней вложенности. */
function declarations(text: string) {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: { selectors: string[]; name: string; value: string }[] = [];
  const stack: string[] = [];
  let buffer = '';
  for (const char of clean) {
    if (char === '{') {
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
    if (match) out.push({ selectors: [...stack], name: match[1], value: match[2].trim() });
  }
  return out;
}

const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)$/;
const DIMENSION = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem)$/;
const DURATION = /^(-?(?:\d+\.?\d*|\.\d+))(ms|s)$/;
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTION = /^(rgba?|hsla?|oklch|oklab|lab|lch)\(\s*([^)]*)\)$/i;
const VAR = /^var\(\s*--([\w-]+)\s*(?:,[^)]*)?\)$/;

const num = (part: string) => (part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part));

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
  const [channels, alphaPart] = match[2].split('/').map((part) => part.trim());
  const parts = channels.split(/[\s,]+/).filter(Boolean);
  const alphaText = alphaPart ?? (parts.length === 4 ? parts.pop() : undefined);
  if (parts.length !== 3) return null;
  const alpha = alphaText === undefined ? 1 : num(alphaText);
  const components =
    fn === 'rgb'
      ? parts.map((part) => (part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part) / 255))
      : fn === 'hsl'
        ? [parseFloat(parts[0]), parseFloat(parts[1]), parseFloat(parts[2])]
        : fn === 'oklch' || fn === 'oklab'
          ? [num(parts[0]), num(parts[1]), parseFloat(parts[2])]
          : parts.map((part) => parseFloat(part));
  if (components.some((part) => !Number.isFinite(part))) return null;
  return {
    colorSpace: fn === 'rgb' ? 'srgb' : fn,
    components: components.map((part) => Number(part.toFixed(4))),
    ...(alpha < 1 ? { alpha: Number(alpha.toFixed(4)) } : {}),
  };
}

/** Тип и значение DTCG по значению CSS и имени переменной; `null` — значение строкой без типа. */
function token(name: string, value: string): Json {
  const ref = value.match(VAR);
  if (ref) return { $value: `{${ref[1].split('-').filter(Boolean).join('.')}}` };
  const asColor = color(value);
  if (asColor) return { $type: 'color', $value: asColor };
  const dimension = value.match(DIMENSION);
  if (dimension)
    return { $type: 'dimension', $value: { value: Number(dimension[1]), unit: dimension[2] } };
  const duration = value.match(DURATION);
  if (duration)
    return { $type: 'duration', $value: { value: Number(duration[1]), unit: duration[2] } };
  const bezier = value.match(/^cubic-bezier\(([^)]*)\)$/i);
  if (bezier) {
    const points = bezier[1].split(',').map((part) => Number(part.trim()));
    if (points.length === 4 && points.every(Number.isFinite)) {
      return { $type: 'cubicBezier', $value: points };
    }
  }
  if (NUMBER.test(value)) {
    return /weight/i.test(name)
      ? { $type: 'fontWeight', $value: Number(value) }
      : { $type: 'number', $value: Number(value) };
  }
  if (/font|family/i.test(name) && !/size|weight|height|spacing/i.test(name)) {
    return {
      $type: 'fontFamily',
      $value: value
        .split(',')
        .map((part) => part.trim().replace(/^['"]|['"]$/g, ''))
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
  const bases = files.map((text) => {
    const base: Json = {};
    for (const { selectors, name, value } of declarations(text)) {
      const path = name.split('-').filter(Boolean);
      if (path.length === 0) continue;
      const theme = selectors
        .map((selector) => (BASE.test(selector) ? null : themeOf(selector)))
        .find(Boolean);
      if (theme) {
        let values = themeValues.get(theme);
        if (!values) {
          values = new Map();
          themeValues.set(theme, values);
        }
        values.set(name, value);
      } else if (selectors.length === 0 || selectors.every((selector) => BASE.test(selector))) {
        baseValues.set(name, value);
        put(base, path, token(name, value));
      } else {
        skipped.add(selectors.at(-1)!);
      }
    }
    return base;
  });
  // Сравниваем с итоговой базой, когда учтены все объявления из всех файлов.
  for (const [theme, values] of themeValues) {
    const overrides: Json = {};
    for (const [name, value] of values) {
      if (baseValues.get(name) !== value) {
        put(overrides, name.split('-').filter(Boolean), token(name, value));
      }
    }
    if (Object.keys(overrides).length > 0) themes.set(theme, overrides);
  }
  if (skipped.size > 0) {
    warnings.push(
      `Variables in other selectors were skipped: ${[...skipped].slice(0, 5).join(', ')}${skipped.size > 5 ? '…' : ''}`
    );
  }
  return { bases, themes: Object.fromEntries(themes), warnings };
}
