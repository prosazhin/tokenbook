// Превращает значения DTCG 2025.10 в CSS-строки.

import { parseColor, relativeLuminance } from './contrast.ts';

type DtcgDimension = { value: number; unit: string };
type DtcgColor = {
  colorSpace?: string;
  components?: (number | 'none')[];
  alpha?: number;
  hex?: string;
};

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
]);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const round = (value: number, digits = 4) => Number(value.toFixed(digits));

const toHexByte = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255)
    .toString(16)
    .padStart(2, '0');

export const formatDimension = (value: unknown): string => {
  if (isObject(value) && typeof value.value === 'number') {
    const { value: number, unit } = value as DtcgDimension;
    return `${round(number)}${unit ?? ''}`;
  }
  return String(value);
};

/** Пространства со своей функцией CSS → номера компонентов в процентах (DTCG: 0–100). */
const POLAR_PERCENTS: Record<string, number[]> = {
  hsl: [1, 2],
  hwb: [1, 2],
  lab: [],
  lch: [],
  oklab: [],
  oklch: [],
};

export const formatColor = (value: unknown): string => {
  if (!isObject(value)) return String(value);
  const color = value as DtcgColor;
  const alpha = typeof color.alpha === 'number' ? color.alpha : 1;
  if (
    !Array.isArray(color.components) ||
    !color.components.every((item) => item === 'none' || Number.isFinite(item)) ||
    (color.colorSpace !== undefined && typeof color.colorSpace !== 'string')
  )
    return JSON.stringify(value);
  const components = color.components.map((item) => (item === 'none' ? 0 : item));
  const space = color.colorSpace ?? 'srgb';

  if (space === 'srgb' && components.length === 3) {
    const hex =
      typeof color.hex === 'string' ? color.hex : `#${components.map(toHexByte).join('')}`;
    if (alpha >= 1) return hex.toLowerCase();
    const [r, g, b] = components.map((item) => Math.round(item * 255));
    return `rgb(${r} ${g} ${b} / ${round(alpha, 3)})`;
  }

  const alphaPart = alpha < 1 ? ` / ${round(alpha, 3)}` : '';
  // hsl/hwb/lab/lch/oklab/oklch — свои функции CSS: `color(oklch …)` невалиден.
  const percents = Object.hasOwn(POLAR_PERCENTS, space) ? POLAR_PERCENTS[space] : undefined;
  if (percents) {
    const parts = components.map((item, index) =>
      percents.includes(index) ? `${round(item)}%` : `${round(item)}`
    );
    return `${space}(${parts.join(' ')}${alphaPart})`;
  }
  return `color(${space} ${components.map((item) => round(item)).join(' ')}${alphaPart})`;
};

export const formatFontFamily = (value: unknown): string => {
  const list = Array.isArray(value) ? value : [value];
  return list
    .map((item) => String(item))
    .map((item) =>
      GENERIC_FAMILIES.has(item.toLowerCase())
        ? item
        : `'${item.replace(/['\\]/g, '\\$&').replace(/[\r\n\f]/g, (char) => '\\' + char.charCodeAt(0).toString(16) + ' ')}'`
    )
    .join(', ');
};

/** Поле составного значения, если оно задано: пропущенное поле в CSS не пишется. */
const present = (value: unknown, format: (value: unknown) => string) =>
  value === undefined ? [] : [format(value)];

const formatShadowLayer = (layer: unknown): string => {
  if (!isObject(layer)) return String(layer);
  // Неполный слой (нет `spread` или цвета) — без слова `undefined` в CSS: размеры по умолчанию 0.
  const parts = [layer.offsetX, layer.offsetY, layer.blur, layer.spread].map((part) =>
    part === undefined ? '0px' : formatDimension(part)
  );
  const inset = layer.inset === true ? 'inset ' : '';
  return [`${inset}${parts.join(' ')}`, ...present(layer.color, formatColor)].join(' ');
};

export const formatShadow = (value: unknown): string =>
  (Array.isArray(value) ? value : [value]).map(formatShadowLayer).join(', ');

export const formatDuration = (value: unknown): string => formatDimension(value);

export const formatCubicBezier = (value: unknown): string =>
  Array.isArray(value) ? `cubic-bezier(${value.join(', ')})` : String(value);

/** Имена начертаний DTCG → числа CSS. */
const FONT_WEIGHTS: Record<string, number> = {
  thin: 100,
  hairline: 100,
  'extra-light': 200,
  'ultra-light': 200,
  light: 300,
  normal: 400,
  regular: 400,
  book: 400,
  medium: 500,
  'semi-bold': 600,
  'demi-bold': 600,
  bold: 700,
  'extra-bold': 800,
  'ultra-bold': 800,
  black: 900,
  heavy: 900,
  'extra-black': 950,
  'ultra-black': 950,
};

export const formatFontWeight = (value: unknown): string =>
  String(typeof value === 'string' ? (FONT_WEIGHTS[value] ?? value) : value);

/**
 * Строка стиля как есть. Объект `{ dashArray, lineCap }` в CSS не выражается: ближайший стиль —
 * `dotted` для точек (короткий штрих со скруглением), иначе `dashed`. Точный рисунок — в `strokeFields`.
 */
export const formatStrokeStyle = (value: unknown): string => {
  if (!isObject(value)) return String(value);
  if (Array.isArray(value.dashArray) && value.dashArray.length === 0) return 'solid';
  const [first] = Array.isArray(value.dashArray) ? value.dashArray : [];
  const dash = isObject(first) && typeof first.value === 'number' ? first.value : null;
  return dash !== null && (dash <= 1 || (value.lineCap === 'round' && dash <= 2))
    ? 'dotted'
    : 'dashed';
};

/**
 * Поля рисунка штриха для образца (SVG `stroke-dasharray`): у `strokeStyle`-объекта и у `border` с ним.
 * `undefined` — сплошная или CSS-строка, образцу хватает CSS.
 */
export const strokeFields = (type: string, value: unknown): Record<string, string> | undefined => {
  const style =
    type === 'strokeStyle' ? value : type === 'border' && isObject(value) ? value.style : null;
  if (!isObject(style) || !Array.isArray(style.dashArray)) return undefined;
  return {
    dashArray: style.dashArray.map(formatDimension).join(' '),
    ...(typeof style.lineCap === 'string' ? { lineCap: style.lineCap } : {}),
    ...(type === 'border' && isObject(value) && value.width
      ? { width: formatDimension(value.width) }
      : {}),
    ...(type === 'border' && isObject(value) && value.color
      ? { color: formatColor(value.color) }
      : {}),
  };
};

export const formatBorder = (value: unknown): string => {
  if (!isObject(value)) return String(value);
  return [
    ...present(value.width, formatDimension),
    ...present(value.style, formatStrokeStyle),
    ...present(value.color, formatColor),
  ].join(' ');
};

export const formatTransition = (value: unknown): string => {
  if (!isObject(value)) return String(value);
  return [
    ...(value.duration === undefined && value.delay !== undefined
      ? ['0ms']
      : present(value.duration, formatDuration)),
    ...present(value.timingFunction, formatCubicBezier),
    ...present(value.delay, formatDuration),
  ].join(' ');
};

/** Направление в DTCG не задаётся — для показа берём `90deg`. */
export const formatGradient = (value: unknown): string => {
  if (!Array.isArray(value)) return String(value);
  const stops = value.map((stop) =>
    isObject(stop)
      ? [
          formatColor(stop.color),
          // Без позиции остановка распределяется браузером, `NaN%` ломает весь градиент.
          ...(Number.isFinite(Number(stop.position)) && stop.position !== null
            ? [`${round(Number(stop.position) * 100, 2)}%`]
            : []),
        ].join(' ')
      : String(stop)
  );
  return `linear-gradient(90deg, ${stops.join(', ')})`;
};

const TYPOGRAPHY_FIELDS: Record<string, (value: unknown) => string> = {
  fontFamily: formatFontFamily,
  fontSize: formatDimension,
  fontWeight: formatFontWeight,
  lineHeight: (value) => (isObject(value) ? formatDimension(value) : String(value)),
  letterSpacing: formatDimension,
};

export const formatTypographyFields = (value: unknown): Record<string, string> => {
  if (!isObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      Object.hasOwn(TYPOGRAPHY_FIELDS, key) ? TYPOGRAPHY_FIELDS[key](item) : String(item),
    ])
  );
};

export const formatTypography = (value: unknown): string => {
  const fields = formatTypographyFields(value);
  const size =
    fields.fontSize && fields.lineHeight
      ? `${fields.fontSize}/${fields.lineHeight}`
      : fields.fontSize;
  return [fields.fontWeight, size, fields.fontFamily].filter(Boolean).join(' ');
};

export const formatValue = (type: string, value: unknown): string => {
  switch (type) {
    case 'color':
      return formatColor(value);
    case 'dimension':
      return formatDimension(value);
    case 'duration':
      return formatDuration(value);
    case 'fontFamily':
      return formatFontFamily(value);
    case 'shadow':
      return formatShadow(value);
    case 'cubicBezier':
      return formatCubicBezier(value);
    case 'typography':
      return formatTypography(value);
    case 'fontWeight':
      return formatFontWeight(value);
    case 'strokeStyle':
      return formatStrokeStyle(value);
    case 'border':
      return formatBorder(value);
    case 'transition':
      return formatTransition(value);
    case 'gradient':
      return formatGradient(value);
    case 'number':
    case 'string':
      return String(value);
    default:
      if (isObject(value) && 'value' in value && 'unit' in value) return formatDimension(value);
      return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
};

/** Относительная яркость по WCAG — для выбора цвета подписи на образце. */
export const luminance = (css: string): number | null => {
  // Любая запись sRGB (`#rgb`, `#rrggbbaa`, `rgb()`); альфа не учитывается — фон под образцом неизвестен.
  const color = parseColor(css);
  return color ? relativeLuminance(color) : null;
};

export const colorAlpha = (css: string): number => {
  const parsed = parseColor(css);
  if (parsed) return parsed[3];
  const match = css.trim().match(/\/\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)(%)?\s*\)$/i);
  return match ? Math.max(0, Math.min(1, Number(match[1]) / (match[2] ? 100 : 1))) : 1;
};

/** Число в пикселях для визуальных шкал; `null`, если значение не в px/rem. */
export const toPixels = (css: string): number | null => {
  const match = css.match(/^(-?(?:\d+\.?\d*|\.\d+))(px|rem)?$/);
  if (!match) return null;
  const number = Number(match[1]);
  return match[2] === 'rem' ? number * 16 : number;
};
