// Файлы для мобильных платформ из токенов: SwiftUI (`Tokens.swift`) и ресурсы Android (`tokens.xml`).
// Значения — готовые числа и цвета, без CSS-переменных: на устройстве их нет.

import { parseSrgb as parseColor } from './contrast.ts';
import { isObject } from './json.ts';
import { toPixels } from './format.ts';
import { modelTokens } from './tree.ts';
import type { TokenbookModel, TokenModel } from './types.ts';

const css = (token: TokenModel, mode?: string) =>
  (mode ? token.modes[mode] : Object.values(token.modes)[0])?.css ?? '';

/** Путь без общего префикса типа: `color.primary.300` → `primary.300`. */
const shortPath = (token: TokenModel) =>
  token.path.length > 1 && /^colou?rs?$/i.test(token.path[0]) ? token.path.slice(1) : token.path;

const words = (token: TokenModel) =>
  shortPath(token)
    .join('-')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);

/** Длительность в миллисекундах: `200ms`, `0.2s`. */
const toMs = (value: string) => {
  const match = value.match(/^(-?(?:\d+\.?\d*|\.\d+))(ms|s)$/);
  if (!match) return null;
  return match[2] === 's' ? Number(match[1]) * 1000 : Number(match[1]);
};

const round = (value: number, digits = 3) => Number(value.toFixed(digits));

/** Токены по видам: цвета, размеры, длительности, числа, шрифты, стили текста. */
const groups = (model: TokenbookModel) => {
  const tokens = modelTokens(model).map(({ token }) => token);
  const main = tokens.filter((token) => Object.hasOwn(token.modes, model.modes[0]));
  const colors = tokens.filter((token) =>
    Object.values(token.modes).some((value) => (value.type ?? token.type) === 'color')
  );
  const convertible = new Set(
    colors.filter((token) => Object.values(token.modes).some((value) => parseColor(value.css)))
  );
  return {
    colors: [...convertible],
    skipped: colors.filter((token) => !convertible.has(token)),
    dimensions: main.filter((token) => token.type === 'dimension' && toPixels(css(token)) !== null),
    durations: main.filter((token) => token.type === 'duration' && toMs(css(token)) !== null),
    numbers: main.filter(
      (token) =>
        (token.type === 'number' || token.type === 'fontWeight') &&
        Number.isFinite(Number(css(token)))
    ),
    families: main.filter((token) => token.type === 'fontFamily'),
    styles: main.filter((token) => token.type === 'typography'),
  };
};

// Берём имя из исходного значения. В CSS запятые и кавычки могут быть частью имени.
const familyName = (value: unknown) =>
  typeof value === 'string'
    ? value
    : Array.isArray(value) && typeof value[0] === 'string'
      ? value[0]
      : '';

/** Уникальные имена: второй `primary` станет `primary2`. */
const uniqueNames = () => {
  const used = new Set<string>();
  return (name: string) => {
    let candidate = name;
    for (let index = 2; used.has(candidate); index += 1) candidate = `${name}${index}`;
    used.add(candidate);
    return candidate;
  };
};

// ─── SwiftUI ─────────────────────────────────────────────────────────────────

const SWIFT_KEYWORDS = new Set(
  (
    'Any Self Protocol Type as associatedtype break case catch class continue default defer deinit do ' +
    'else enum extension fallthrough false fileprivate for func guard if import in init inout internal ' +
    'is let nil open operator private protocol public repeat rethrows return self static struct subscript ' +
    'super switch throw throws true try typealias var where while'
  ).split(' ')
);
const swiftIdentifier = (name: string) => (SWIFT_KEYWORDS.has(name) ? `\`${name}\`` : name);

const swiftName = (token: TokenModel) => {
  const [first = 'token', ...rest] = words(token);
  const name = [
    first.toLowerCase(),
    ...rest.map((word) => word[0].toUpperCase() + word.slice(1)),
  ].join('');
  return /^\d/.test(name) ? `_${name}` : name;
};

const SWIFT_WEIGHTS: Record<number, string> = {
  100: 'ultraLight',
  200: 'thin',
  300: 'light',
  400: 'regular',
  500: 'medium',
  600: 'semibold',
  700: 'bold',
  800: 'heavy',
  900: 'black',
};
const swiftWeight = (value?: string) =>
  SWIFT_WEIGHTS[Math.max(100, Math.min(900, Math.round(Number(value) / 100) * 100))] ?? 'regular';

const swiftColor = (value: string) => {
  const [r, g, b, a] = parseColor(value)!;
  return `Color(red: ${round(r / 255)}, green: ${round(g / 255)}, blue: ${round(b / 255)}, opacity: ${round(a)})`;
};

const swiftEnum = (name: string, lines: string[], indent = '  ') =>
  lines.length > 0
    ? [
        `${indent}public enum ${name} {`,
        ...lines.map((line) => `${indent}  ${line}`),
        `${indent}}`,
        '',
      ]
    : [];

/** \`Tokens.swift\`: перечисления \`Tokens.Colors\`, \`Tokens.Sizes\`… Цвета других тем — во вложенных перечислениях. */
export function swiftFile(model: TokenbookModel): string {
  const { colors, skipped, dimensions, durations, numbers, families, styles } = groups(model);
  const [base, ...others] = model.modes;
  const names = new Map<TokenModel, string>();
  const named = (list: TokenModel[]) => {
    const unique = uniqueNames();
    for (const token of list) names.set(token, swiftIdentifier(unique(swiftName(token))));
  };
  [colors, dimensions, durations, numbers, families, styles].forEach(named);
  const family = families[0] ? familyName(families[0].modes[base].value) : '';

  const colorLines = (mode: string) =>
    colors
      .filter((token) => parseColor(css(token, mode)))
      .map((token) => `public static let ${names.get(token)} = ${swiftColor(css(token, mode))}`);
  const uniqueTheme = uniqueNames();
  const themes = others.flatMap((mode) => {
    const themed = colors.filter(
      (token) => css(token, mode) !== css(token, base) && parseColor(css(token, mode))
    );
    if (!themed.length) return [];
    const enumName = mode
      .split(/[^A-Za-z0-9]+/)
      .filter(Boolean)
      .map((word) => word[0].toUpperCase() + word.slice(1))
      .join('');
    return swiftEnum(
      swiftIdentifier(
        uniqueTheme(!enumName || /^\d/.test(enumName) ? `Theme${enumName}` : enumName)
      ),
      themed.map(
        (token) => `public static let ${names.get(token)} = ${swiftColor(css(token, mode))}`
      ),
      ''
    );
  });

  const colorBody = [...colorLines(base), ...(themes.length > 0 ? ['', ...themes] : [])];
  const lines = [
    `// Tokens from tokenbook: ${model.title.replace(/\s+/g, ' ')}. Generated file, do not edit.`,
    ...(model.modes.length > 1
      ? [
          `// Values of the ${base.replace(/\s+/g, ' ')} theme; other themes are nested enums in Tokens.Colors.`,
        ]
      : []),
    ...(skipped.length > 0
      ? [
          `// Not converted (not sRGB): ${skipped
            .map((token) => token.id)
            .join(', ')
            .replace(/\s+/g, ' ')}`,
        ]
      : []),
    'import SwiftUI',
    '',
    'public enum Tokens {',
    ...swiftEnum('Colors', colorBody),
    ...swiftEnum(
      'Sizes',
      dimensions.map(
        (token) =>
          `public static let ${names.get(token)}: CGFloat = ${round(toPixels(css(token))!, 2)}`
      )
    ),
    ...swiftEnum(
      'Durations',
      durations.map(
        (token) =>
          `public static let ${names.get(token)}: Double = ${round(toMs(css(token))! / 1000, 7)}`
      )
    ),
    ...swiftEnum(
      'Numbers',
      numbers.map(
        (token) => `public static let ${names.get(token)}: Double = ${Number(css(token))}`
      )
    ),
    ...swiftEnum(
      'FontFamilies',
      families.map(
        (token) =>
          `public static let ${names.get(token)} = ${JSON.stringify(familyName(token.modes[base].value))}`
      )
    ),
    ...swiftEnum(
      'Fonts',
      styles.map((token) => {
        const { value, fields = {} } = token.modes[base];
        const size = round(toPixels(fields.fontSize ?? '') ?? 16, 2);
        const name = familyName(isObject(value) ? value.fontFamily : undefined) || family;
        const font = name
          ? `Font.custom(${JSON.stringify(name)}, size: ${size})`
          : `Font.system(size: ${size})`;
        return `public static let ${names.get(token)} = ${font}.weight(.${swiftWeight(fields.fontWeight)})`;
      })
    ),
    '}',
    '',
  ];
  // Пустая строка перед закрывающей скобкой не нужна.
  return lines.join('\n').replace(/\n(\s*\n)+(\s*)\}/g, '\n$2}');
}

// ─── Android ─────────────────────────────────────────────────────────────────

const androidName = (token: TokenModel) => {
  const name = words(token).join('_').toLowerCase() || 'token';
  return /^\d/.test(name) ? `_${name}` : name;
};

/** Цвет Android: `#AARRGGBB`. */
const androidColor = (value: string) => {
  const [r, g, b, a] = parseColor(value)!;
  const hex = (number: number) => Math.round(number).toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(a * 255)}${hex(r)}${hex(g)}${hex(b)}`;
};

const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const xmlComment = (value: string) => value.replace(/-(?=-)/g, '- ');

/** Размер шрифта — в `sp`, остальное — в `dp` (1px CSS = 1dp). */
const isFontSize = (token: TokenModel) =>
  token.path.some((part) => /^font[-_]?size(?:s|[-_].*)?$/i.test(part)) ||
  (token.path.some((part) => /^(font|text|type|typography)$/i.test(part)) &&
    token.path.some((part) => /size/i.test(part)));

/**
 * \`tokens.xml\` для \`res/values\`: цвета, размеры, длительности, числа и шрифты основной темы.
 * Цвета других тем — с суффиксом темы (\`primary_300_dark\`): их переносят в \`values-night\` или берут как есть.
 */
export function androidFile(model: TokenbookModel): string {
  const { colors, skipped, dimensions, durations, numbers, families } = groups(model);
  const [base, ...others] = model.modes;
  const unique = uniqueNames();
  const name = new Map<TokenModel, string>();
  for (const token of [...colors, ...dimensions, ...durations, ...numbers, ...families]) {
    name.set(token, unique(androidName(token)));
  }
  const modeSuffix = (mode: string) => mode.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<!-- Tokens from tokenbook: ${xmlComment(model.title)}. Generated file, do not edit. -->`,
    ...(others.length > 0
      ? [
          `<!-- Values of the ${xmlComment(base)} theme; colors of other themes end with the theme name. -->`,
        ]
      : []),
    ...(skipped.length > 0
      ? [
          `<!-- Not converted (not sRGB): ${xmlComment(skipped.map((token) => token.id).join(', '))} -->`,
        ]
      : []),
    '<resources>',
    ...colors
      .filter((token) => parseColor(css(token, base)))
      .map(
        (token) => `  <color name="${name.get(token)}">${androidColor(css(token, base))}</color>`
      ),
    ...others.flatMap((mode) =>
      colors
        .filter((token) => parseColor(css(token, mode)) && css(token, mode) !== css(token, base))
        .map(
          (token) =>
            `  <color name="${unique(`${name.get(token)}_${modeSuffix(mode)}`)}">${androidColor(css(token, mode))}</color>`
        )
    ),
    ...dimensions.map(
      (token) =>
        `  <dimen name="${name.get(token)}">${round(toPixels(css(token))!, 2)}${isFontSize(token) ? 'sp' : 'dp'}</dimen>`
    ),
    ...durations.map(
      (token) => `  <integer name="${name.get(token)}">${Math.round(toMs(css(token))!)}</integer>`
    ),
    ...numbers.map((token) =>
      Number.isInteger(Number(css(token)))
        ? `  <integer name="${name.get(token)}">${Number(css(token))}</integer>`
        : `  <item name="${name.get(token)}" format="float" type="dimen">${Number(css(token))}</item>`
    ),
    ...families.map(
      (token) =>
        `  <string name="${name.get(token)}">${escapeXml(familyName(token.modes[base].value).replace(/['"\\]|^[@?]/g, '\\$&'))}</string>`
    ),
    '</resources>',
    '',
  ];
  return lines.join('\n');
}
