// ─── Импорт из Tokens Studio ─────────────────────────────────────────────────
// Формат плагина Tokens Studio for Figma → токены DTCG. Наборы (sets) становятся отдельными файлами.
// Не переносится то, чему нет точного соответствия в DTCG: об этом сообщают предупреждения.

import { validateValue } from './check.ts';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const ALIAS = /^\{[^{}]+\}$/;

const DIMENSIONS = new Set([
  'spacing',
  'sizing',
  'borderRadius',
  'borderWidth',
  'fontSizes',
  'letterSpacing',
  'paragraphSpacing',
  'paragraphIndent',
  'dimension',
]);

/** `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(a)(…)` → цвет DTCG; иначе `null`. */
function color(value: unknown) {
  if (typeof value !== 'string') return null;
  let channels: number[] | null = null;
  let alpha = 1;
  const hex = value.trim().match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((char) => char + char).join('') : hex;
    channels = [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16));
    if (full.length === 8) alpha = parseInt(full.slice(6, 8), 16) / 255;
  } else {
    const rgb = value
      .trim()
      .match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[/,]\s*([\d.]+%?))?\s*\)$/i);
    if (rgb) {
      channels = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
      if (rgb[4] !== undefined) {
        alpha = rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : Number(rgb[4]);
      }
    }
  }
  if (!channels || channels.some((channel) => channel > 255) || alpha < 0 || alpha > 1) return null;
  return {
    colorSpace: 'srgb',
    components: channels.map((channel) => Number((channel / 255).toFixed(4))),
    ...(alpha < 1 ? { alpha: Number(alpha.toFixed(4)) } : {}),
    hex: `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`,
  };
}

/** `16`, `"16"`, `"16px"`, `"1rem"` → размер DTCG; число без единицы — px. */
function dimension(value: unknown) {
  const match = String(value)
    .trim()
    .match(/^(-?\d*\.?\d+)\s*(px|rem)?$/);
  return match ? { value: Number(match[1]), unit: match[2] ?? 'px' } : null;
}

const PERCENT = /^(-?\d*\.?\d+)\s*%$/;

/** Значение одного токена по типу Tokens Studio: `{ type, value }` или `undefined` с причиной. */
function convert(
  type: string,
  value: unknown,
  siblings: Json = {}
): { type: string; value: unknown } | string {
  if (typeof value === 'string' && ALIAS.test(value.trim())) {
    // Ссылка подходит под любой тип; тип DTCG берётся по таблице ниже.
    const known: Record<string, string> = {
      color: 'color',
      opacity: 'number',
      number: 'number',
      fontFamilies: 'fontFamily',
      fontWeights: 'fontWeight',
      lineHeights: 'number',
      boxShadow: 'shadow',
      typography: 'typography',
      border: 'border',
    };
    const result = DIMENSIONS.has(type) ? 'dimension' : known[type];
    return result ? { type: result, value: value.trim() } : `type "${type}" is not supported`;
  }
  if (typeof value === 'string' && value.includes('{')) {
    return 'math or modifiers on references are not supported';
  }

  if (type === 'color') {
    const converted = color(value);
    return converted
      ? { type: 'color', value: converted }
      : `cannot read colour ${JSON.stringify(value)}`;
  }
  if (DIMENSIONS.has(type)) {
    const converted = dimension(value);
    return converted
      ? { type: 'dimension', value: converted }
      : `cannot read size ${JSON.stringify(value)}`;
  }
  if (type === 'opacity' || type === 'number') {
    const percent = String(value).match(PERCENT);
    const number = percent ? Number(percent[1]) / 100 : Number(value);
    return Number.isFinite(number) && String(value).trim() !== ''
      ? { type: 'number', value: type === 'opacity' || percent ? number : Number(value) }
      : `cannot read number ${JSON.stringify(value)}`;
  }
  if (type === 'fontFamilies' && typeof value === 'string') {
    return { type: 'fontFamily', value };
  }
  if (type === 'fontWeights') {
    // «Bold» и «Semi Bold» из Figma → имена DTCG; числа остаются числами.
    const number = Number(value);
    const weight =
      Number.isFinite(number) && value !== ''
        ? number
        : String(value).toLowerCase().replace(/\s+/g, '-');
    return validateValue('fontWeight', weight).errors.length === 0
      ? { type: 'fontWeight', value: weight }
      : `font weight ${JSON.stringify(value)} is not a number or a DTCG weight name`;
  }
  if (type === 'lineHeights') {
    const percent = String(value).match(PERCENT);
    if (percent) return { type: 'number', value: Number(percent[1]) / 100 };
    const number = Number(value);
    if (Number.isFinite(number) && number > 0 && number <= 4)
      return { type: 'number', value: number };
    const size = dimension(siblings.fontSize);
    const px = dimension(value);
    if (size && px && size.unit === px.unit) {
      return { type: 'number', value: Number((px.value / size.value).toFixed(4)) };
    }
    return `line height ${JSON.stringify(value)} is not a ratio or a percent`;
  }
  if (type === 'boxShadow') {
    const layers = (Array.isArray(value) ? value : [value]).map((layer) => {
      if (!isObject(layer)) return null;
      const [offsetX, offsetY, blur, spread] = [layer.x, layer.y, layer.blur, layer.spread].map(
        (item) => (item === undefined ? { value: 0, unit: 'px' } : dimension(item))
      );
      const shadowColor = color(layer.color);
      if (!offsetX || !offsetY || !blur || !spread || !shadowColor) return null;
      return {
        color: shadowColor,
        offsetX,
        offsetY,
        blur,
        spread,
        ...(layer.type === 'innerShadow' ? { inset: true } : {}),
      };
    });
    return layers.every(Boolean)
      ? { type: 'shadow', value: layers.length === 1 ? layers[0] : layers }
      : 'cannot read shadow';
  }
  if (type === 'border' && isObject(value)) {
    const width = dimension(value.width);
    const borderColor = color(value.color);
    return width && borderColor
      ? { type: 'border', value: { color: borderColor, width, style: value.style ?? 'solid' } }
      : 'cannot read border';
  }
  if (type === 'typography' && isObject(value)) {
    const fields: Json = {};
    const problems: string[] = [];
    for (const [key, item] of Object.entries(value)) {
      const kind =
        { fontFamily: 'fontFamilies', fontWeight: 'fontWeights', fontSize: 'fontSizes' }[key] ??
        key;
      if (
        !['fontFamilies', 'fontWeights', 'fontSizes', 'lineHeight', 'letterSpacing'].includes(kind)
      )
        continue;
      const converted = convert(kind === 'lineHeight' ? 'lineHeights' : kind, item, value);
      if (typeof converted === 'string') problems.push(`${key}: ${converted}`);
      else fields[key] = converted.value;
    }
    return problems.length > 0 ? problems.join('; ') : { type: 'typography', value: fields };
  }
  return `type "${type}" is not supported`;
}

/** Группа Tokens Studio → группа DTCG; токены, которые не удалось перевести, пропускаются. */
function walk(tree: Json, path: string[], warnings: string[]): Json {
  const out: Json = {};
  // Свой ключ даже для `__proto__`: обычное присваивание сменило бы прототип и потеряло группу.
  const put = (key: string, value: unknown) =>
    Object.defineProperty(out, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  for (const [key, node] of Object.entries(tree)) {
    if (key.startsWith('$') || !isObject(node)) continue;
    const name = key.replace(/[{}.]/g, '-');
    const id = [...path, key].join('.');
    const rawValue = '$value' in node ? node.$value : node.value;
    const rawType = String(node.$type ?? node.type ?? '');
    if (rawValue === undefined) {
      const group = walk(node, [...path, key], warnings);
      if (Object.keys(group).length > 0) put(name, group);
      continue;
    }
    const converted = convert(rawType, rawValue);
    if (typeof converted === 'string') {
      warnings.push(`${id}: ${converted}, skipped`);
      continue;
    }
    const description = node.$description ?? node.description;
    put(name, {
      $type: converted.type,
      $value: converted.value,
      ...(typeof description === 'string' && description !== ''
        ? { $description: description }
        : {}),
    });
  }
  return out;
}

/**
 * Переводит экспорт Tokens Studio. Файл с `$themes` или `$metadata` — набор наборов
 * (`{ "global": {…}, "dark": {…} }`); иначе весь объект — один набор с именем `fallback`.
 */
export function fromTokensStudio(
  input: Json,
  fallback = 'tokens'
): { sets: Record<string, Json>; warnings: string[] } {
  const warnings: string[] = [];
  const multi = '$themes' in input || '$metadata' in input;
  const raw: Record<string, Json> = multi
    ? (Object.fromEntries(
        Object.entries(input).filter(([key, value]) => !key.startsWith('$') && isObject(value))
      ) as Record<string, Json>)
    : { [fallback]: input };
  if (multi && Array.isArray(input.$themes) && input.$themes.length > 0) {
    warnings.push(
      '$themes are not converted: assign the sets to `themes` in tokenbook.config.json'
    );
  }
  const sets = Object.fromEntries(
    Object.entries(raw).map(([name, tree]) => [name, walk(tree, [], warnings)])
  );
  return { sets, warnings };
}
