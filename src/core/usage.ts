// Как токен используется в CSS: общая логика для сайта и контекста для ИИ.

import type { CodeNameConfig, TokenModel } from './types.ts';

const kebab = (value: string) => value.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);

/** Поля составного typography-токена (`fontSize`, …): в CSS у каждого своя переменная. */
export const typographyFields = (token: TokenModel, mode?: string) => {
  const values = mode === undefined ? Object.values(token.modes) : [token.modes[mode]];
  return [
    ...new Set(
      values.flatMap((value) =>
        (value?.type ?? token.type) === 'typography' ? Object.keys(value?.fields ?? {}) : []
      )
    ),
  ];
};

/** Переменная поля составного токена: `--font-h64` + `fontSize` → `--font-h64-font-size`. */
export const fieldVar = (token: Pick<TokenModel, 'cssVar'>, field: string) =>
  `${token.cssVar}-${kebab(field)}`;

/**
 * Готовый CSS для токена. Составной typography раскладывается на переменные по полям
 * (`--font-h64-font-size` и т. д.), поэтому это объявления, а не `var(--font-h64)`.
 */
export const cssUsage = (token: TokenModel, mode?: string): string => {
  const fields =
    mode === undefined && token.type !== 'typography' ? [] : typographyFields(token, mode);
  if (fields.length === 0) return `var(${token.cssVar})`;
  return fields.map((field) => `${kebab(field)}: var(${fieldVar(token, field)});`).join('\n');
};

/** Имя переменной для подписи: у typography — маска полей. */
export const cssVarLabel = (token: TokenModel) =>
  token.type === 'typography' && typographyFields(token).length > 0
    ? `${token.cssVar}-*`
    : token.cssVar;

/** Подходит ли шаблон имени токену: по префиксам id и по типу. */
const codeMatches = (config: CodeNameConfig, id: string, type: string) =>
  (!config.tokens ||
    config.tokens.some((prefix) => id === prefix || id.startsWith(`${prefix}.`))) &&
  (!config.types || config.types.includes(type));

/**
 * Имена токена в коде по шаблонам конфига: `{path}` → `color-primary-300`,
 * `{name}` → `primary-300` (без первой группы), `{id}` → `color.primary.300`.
 * Для каждой подписи берётся первый подходящий шаблон — частные пишутся выше общих.
 */
export const codeNames = (
  token: { id: string; path: string[]; type: string },
  configs: CodeNameConfig[]
): { label: string; name: string }[] => {
  const names: { label: string; name: string }[] = [];
  for (const config of configs) {
    if (!codeMatches(config, token.id, token.type)) continue;
    if (names.some((item) => item.label === config.label)) continue;
    names.push({
      label: config.label,
      name: config.template
        .replaceAll('{path}', () => token.path.join('-'))
        .replaceAll('{name}', () =>
          (token.path.length > 1 ? token.path.slice(1) : token.path).join('-')
        )
        .replaceAll('{id}', () => token.id),
    });
  }
  return names;
};
