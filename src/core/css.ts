// Готовый CSS из токенов: переменные `:root` для основной темы и переопределения для остальных.

import { androidFile, swiftFile } from './native.ts';
import { modelTokens } from './tree.ts';
import type { GenerateFormat, TokenbookModel, TokenModel } from './types.ts';
import { fieldVar, typographyFields } from './usage.ts';

export interface CssBlock {
  /** Тема токенов; `default` — без тем. */
  mode: string;
  /** Селектор: `:root` для первой темы, `[data-theme="dark"]` для остальных. */
  selector: string;
  /** Сколько переменных в блоке. */
  count: number;
  css: string;
}

/** Объявления токена в теме: составной typography раскладывается на переменные по полям. */
const declarations = (token: TokenModel, mode: string): string[] => {
  if (!Object.hasOwn(token.modes, mode)) return [];
  const value = token.modes[mode];
  const fields = typographyFields(token, mode);
  if (fields.length === 0) return [`${token.cssVar}: ${value.css};`];
  return fields.flatMap((field) =>
    value.fields?.[field] === undefined
      ? []
      : [`${fieldVar(token, field)}: ${value.fields[field]};`]
  );
};

/**
 * Блоки CSS по темам. Первая тема содержит все токены, остальные — только те, что от неё
 * отличаются (`themed`), поэтому подключаются поверх через `[data-theme]`.
 */
export const cssBlocks = (model: TokenbookModel): CssBlock[] => {
  const tokens = modelTokens(model).map(({ token }) => token);
  const modes = model.modes.length > 0 ? model.modes : ['default'];
  return modes.map((mode, index) => {
    const lines = tokens
      .filter((token) => index === 0 || token.themed)
      .flatMap((token) => declarations(token, mode));
    const name = mode
      .replace(/["\\]/g, '\\$&')
      .replace(/[\n\r\f]/g, (char) => `\\${char.charCodeAt(0).toString(16)} `);
    const selector = index === 0 ? ':root' : `[data-theme="${name}"]`;
    return {
      mode,
      selector,
      count: lines.length,
      css: `${selector} {\n${lines.map((line) => `  ${line}`).join('\n')}\n}\n`,
    };
  });
};

/** Весь CSS одним файлом. */
export const cssFile = (model: TokenbookModel) =>
  cssBlocks(model)
    .map((block) => block.css)
    .join('\n');

// ─── Другие форматы: Tailwind, SCSS, Less ────────────────────────────────────

/** Файл по умолчанию для формата: имя на странице и подсказка пути в настройках. */
export const GENERATE_FILES: Record<GenerateFormat, string> = {
  css: 'tokens.css',
  tailwind: 'theme.css',
  scss: '_tokens.scss',
  less: 'tokens.less',
  swift: 'Tokens.swift',
  android: 'tokens.xml',
};

/** Переменная темы Tailwind v4 для токена или `null`, если у токена нет своего пространства имён (`--color-*`, `--radius-*`…). */
export const tailwindVar = (token: Pick<TokenModel, 'path' | 'type'>) => {
  const top = token.path[0].toLowerCase();
  const rest = (token.path.length > 1 ? token.path.slice(1) : token.path).join('-');
  switch (token.type) {
    case 'color':
      return `--color-${rest}`;
    case 'shadow':
      return `--shadow-${rest}`;
    case 'fontFamily':
      return `--font-${rest}`;
    case 'dimension':
      if (/^(rounded|radius|border-?radius)/.test(top)) return `--radius-${rest}`;
      if (/^(screen|breakpoint)/.test(top)) return `--breakpoint-${rest}`;
      if (/^(font|text|type)/.test(top)) return `--text-${rest}`;
      if (/^(size|spacing|space)/.test(top)) return `--spacing-${rest}`;
      return null;
    default:
      return null;
  }
};

export class TailwindConflictError extends Error {
  constructor(variable: string, first: string, second: string, locale: string) {
    super(
      locale === 'ru'
        ? `Токены ${first} и ${second} задают одну переменную Tailwind ${variable}. Переименуйте один из токенов.`
        : `Tokens ${first} and ${second} share the Tailwind variable ${variable}. Rename one of the tokens.`
    );
  }
}

/**
 * Тема Tailwind v4: `@theme` со значениями основной темы. Если имя в Tailwind совпадает
 * с CSS-переменной токена (`color.primary.300` → `--color-primary-300`), остальные темы переопределяют
 * её в `tokens.css` через `[data-theme]`. Если не совпадает (`palette.blue.500` → `--color-blue-500`
 * при `--palette-blue-500`), при нескольких темах переменная берётся из токена в `@theme inline`:
 * утилита получает `var(--palette-blue-500)` и тоже следует теме.
 */
const tailwindTheme = (model: TokenbookModel) => {
  // В редакторе модель содержит и скрытые разделы, которых нет в файле на диске.
  const tokens = modelTokens({
    ...model,
    sections: model.sections.filter((section) => !section.hidden),
  });
  const mode = model.modes[0] ?? 'default';
  const themed = model.modes.length > 1;
  const own: string[] = [];
  const linked: string[] = [];
  const owners = new Map<string, string>();
  for (const { token } of tokens) {
    const name = tailwindVar(token);
    const value = token.modes[mode]?.css;
    if (!name || !value) continue;
    const owner = owners.get(name);
    if (owner !== undefined) throw new TailwindConflictError(name, owner, token.id, model.locale);
    owners.set(name, token.id);
    if (themed && name !== token.cssVar) linked.push(`  ${name}: var(${token.cssVar});`);
    else own.push(`  ${name}: ${value};`);
  }
  return [
    '/* Tailwind v4 theme from tokens. Values of the main theme; other themes are in tokens.css. */',
    ...(own.length > 0 ? [`@theme {\n${own.join('\n')}\n}`] : []),
    ...(linked.length > 0
      ? [
          '/* Tailwind names that differ from the token variables: values come from tokens.css. */',
          `@theme inline {\n${linked.join('\n')}\n}`,
        ]
      : []),
    '',
  ].join('\n');
};

/** Переменные препроцессора: имя токена → `var(--css-переменная)`, поэтому темы работают без пересборки. */
const preprocessor = (model: TokenbookModel, prefix: '$' | '@') => {
  const tokens = modelTokens(model).map(({ token }) => token);
  const lines = tokens.flatMap((token) => {
    const fields = typographyFields(token);
    const names = fields.map((field) => fieldVar(token, field));
    if (Object.keys(token.modes).some((mode) => !typographyFields(token, mode).length))
      names.unshift(token.cssVar);
    return names.map((name) => `${prefix}${name.slice(2)}: var(${name});`);
  });
  return [
    `// Variables from tokens. Values come from CSS variables, so include tokens.css.`,
    ...lines,
    '',
  ].join('\n');
};

/** Содержимое файла нужного формата. */
export const generateFile = (model: TokenbookModel, format: GenerateFormat): string => {
  switch (format) {
    case 'css':
      return cssFile(model);
    case 'tailwind':
      return tailwindTheme(model);
    case 'scss':
      return preprocessor(model, '$');
    case 'less':
      return preprocessor(model, '@');
    case 'swift':
      return swiftFile(model);
    case 'android':
      return androidFile(model);
  }
};
