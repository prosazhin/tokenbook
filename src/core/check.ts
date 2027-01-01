import { isLocalPreview } from './project-paths.ts';
// Проверка токенов: ссылки, типы, форма значений по DTCG 2025.10, темы, дубли.

import { existsSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { changelogFiles, readChangelogFile } from './changelog.ts';
import { configTokenReference, isPair } from './contrast.ts';
import { TailwindConflictError, tailwindVar } from './css.ts';
import { pageFiles, pageId } from './pages.ts';
import { isObject, type Json } from './json.ts';
import {
  ALIAS,
  flatten,
  resolveDocument,
  TokenDocumentError,
  TokenReferenceError,
} from './token-document.ts';
import {
  DEFAULT_MODE,
  mergeTokenFiles,
  normalizing,
  readTokenSources,
  themeEntries,
  type TokenFile,
} from './token-sources.ts';
import { OVERVIEW_RULE, ruleFiles } from './rules.ts';
import { jsonPointer } from './normalize.ts';
import { readProjectSnapshot } from './project-lock.ts';
import { checkLocaleCode, knownLocales, localeTemplate, readTranslation } from './translations.ts';
import { fieldVar } from './usage.ts';
import type { ResolvedConfig } from './types.ts';

export type CheckLevel = 'error' | 'warning';

export interface CheckIssue {
  level: CheckLevel;
  /** Машинный код: `unknown-reference`, `invalid-value` и т. д. */
  code: string;
  message: string;
  /** id токена или группы. */
  token?: string;
  /** Абсолютный путь к файлу, где определён токен. */
  file?: string;
  /** Темы, в которых проявляется проблема (если не во всех). */
  modes?: string[];
}

export interface CheckReport {
  errors: CheckIssue[];
  warnings: CheckIssue[];
  files: number;
  tokens: number;
}

// ─── Форма значений по типам ─────────────────────────────────────────────────

export const DTCG_TYPES = [
  'color',
  'dimension',
  'fontFamily',
  'fontWeight',
  'duration',
  'cubicBezier',
  'number',
  'strokeStyle',
  'border',
  'transition',
  'shadow',
  'gradient',
  'typography',
] as const;

const KNOWN_TYPES = new Set<string>(DTCG_TYPES);

const COLOR_SPACES = new Set([
  'srgb',
  'srgb-linear',
  'hsl',
  'hwb',
  'lab',
  'lch',
  'oklab',
  'oklch',
  'display-p3',
  'a98-rgb',
  'prophoto-rgb',
  'rec2020',
  'xyz-d65',
  'xyz-d50',
]);

const FONT_WEIGHTS = new Set([
  'thin',
  'hairline',
  'extra-light',
  'ultra-light',
  'light',
  'normal',
  'regular',
  'book',
  'medium',
  'semi-bold',
  'demi-bold',
  'bold',
  'extra-bold',
  'ultra-bold',
  'black',
  'heavy',
  'extra-black',
  'ultra-black',
]);

const STROKE_STYLES = new Set([
  'solid',
  'dashed',
  'dotted',
  'double',
  'groove',
  'ridge',
  'outset',
  'inset',
]);

interface Problems {
  errors: string[];
  warnings: string[];
  missing?: Map<string, string>;
}

const isAlias = (value: unknown) =>
  (typeof value === 'string' && ALIAS.test(value)) ||
  (isObject(value) && jsonPointer(value.$ref) !== null);
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const show = (value: unknown) => JSON.stringify(value);

type Validator = (value: unknown, at: string, problems: Problems) => void;

const unitValue =
  (units: string[], nonnegative = false): Validator =>
  (value, at, problems) => {
    if (
      !isObject(value) ||
      !isNumber(value.value) ||
      typeof value.unit !== 'string' ||
      !units.includes(value.unit)
    ) {
      problems.errors.push(
        `${at}expected { value: number, unit: ${units.join(' | ')} }, got ${show(value)}`
      );
    } else if (nonnegative && value.value < 0)
      problems.errors.push(`${at}expected a non-negative value, got ${show(value)}`);
  };

const composite =
  (
    fields: Record<string, () => Validator>,
    optional: Record<string, () => Validator> = {}
  ): Validator =>
  (value, at, problems) => {
    if (!isObject(value)) {
      problems.errors.push(`${at}expected an object, got ${show(value)}`);
      return;
    }
    const missing = Object.keys(fields).filter((key) => !(key in value));
    if (missing.length > 0) {
      const message = `${at}missing ${missing.join(', ')} (required by DTCG)`;
      problems.warnings.push(message);
      for (const key of missing) problems.missing?.set(`${at}${key}`, message);
    }
    for (const [key, validator] of Object.entries({ ...fields, ...optional })) {
      if (key in value) check(validator(), value[key], `${at}${key}: `, problems);
    }
  };

/** Ссылка `{…}` допустима на месте любого значения и любого поля составного. */
const check = (validator: Validator, value: unknown, at: string, problems: Problems) => {
  if (!isAlias(value)) validator(value, at, problems);
};

const VALIDATORS: Record<string, Validator> = {
  color: (value, at, problems) => {
    if (!isObject(value)) {
      problems.errors.push(`${at}expected { colorSpace, components }, got ${show(value)}`);
      return;
    }
    if (typeof value.colorSpace !== 'string' || !COLOR_SPACES.has(value.colorSpace)) {
      problems.errors.push(`${at}unknown colorSpace ${show(value.colorSpace)}`);
    }
    const components = value.components;
    if (
      !Array.isArray(components) ||
      components.length !== 3 ||
      !components.every((item) => isNumber(item) || item === 'none')
    ) {
      problems.errors.push(`${at}components must be 3 numbers or "none", got ${show(components)}`);
    }
    if ('alpha' in value && (!isNumber(value.alpha) || value.alpha < 0 || value.alpha > 1)) {
      problems.errors.push(`${at}alpha must be a number from 0 to 1, got ${show(value.alpha)}`);
    }
    if ('hex' in value && (typeof value.hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(value.hex))) {
      problems.errors.push(`${at}hex must be #rrggbb, got ${show(value.hex)}`);
    }
  },
  dimension: unitValue(['px', 'rem']),
  duration: unitValue(['ms', 's']),
  number: (value, at, problems) => {
    if (!isNumber(value)) problems.errors.push(`${at}expected a number, got ${show(value)}`);
  },
  fontFamily: (value, at, problems) => {
    const ok =
      (typeof value === 'string' && value.trim().length > 0) ||
      (Array.isArray(value) &&
        value.length > 0 &&
        value.every((item) => typeof item === 'string' && item.trim().length > 0));
    if (!ok)
      problems.errors.push(`${at}expected a string or an array of strings, got ${show(value)}`);
  },
  fontWeight: (value, at, problems) => {
    const ok = isNumber(value)
      ? value >= 1 && value <= 1000
      : typeof value === 'string' && FONT_WEIGHTS.has(value);
    if (!ok) {
      problems.errors.push(`${at}expected a number 1–1000 or a weight name, got ${show(value)}`);
    }
  },
  cubicBezier: (value, at, problems) => {
    const ok =
      Array.isArray(value) &&
      value.length === 4 &&
      value.every(isNumber) &&
      [value[0], value[2]].every((x) => x >= 0 && x <= 1);
    if (!ok)
      problems.errors.push(`${at}expected [x1, y1, x2, y2] with x in 0–1, got ${show(value)}`);
  },
  strokeStyle: (value, at, problems) => {
    if (typeof value === 'string') {
      if (!STROKE_STYLES.has(value))
        problems.errors.push(`${at}unknown stroke style ${show(value)}`);
      return;
    }
    composite({
      dashArray: () => (items, path, list) => {
        if (!Array.isArray(items)) list.errors.push(`${path}expected an array, got ${show(items)}`);
        else
          items.forEach((item, i) =>
            check(unitValue(['px', 'rem'], true), item, `${path}[${i}] `, list)
          );
      },
      lineCap: () => (cap, path, list) => {
        if (typeof cap !== 'string' || !['round', 'butt', 'square'].includes(cap)) {
          list.errors.push(`${path}expected round | butt | square, got ${show(cap)}`);
        }
      },
    })(value, at, problems);
  },
  border: composite({
    color: () => VALIDATORS.color,
    width: () => unitValue(['px', 'rem'], true),
    style: () => VALIDATORS.strokeStyle,
  }),
  transition: composite({
    duration: () => unitValue(['ms', 's'], true),
    delay: () => VALIDATORS.duration,
    timingFunction: () => VALIDATORS.cubicBezier,
  }),
  shadow: (value, at, problems) => {
    const layer = composite(
      {
        color: () => VALIDATORS.color,
        offsetX: () => VALIDATORS.dimension,
        offsetY: () => VALIDATORS.dimension,
        blur: () => unitValue(['px', 'rem'], true),
        spread: () => VALIDATORS.dimension,
      },
      {
        inset: () => (inset, path, list) => {
          if (typeof inset !== 'boolean') list.errors.push(`${path}expected a boolean`);
        },
      }
    );
    if (Array.isArray(value)) {
      if (!value.length) problems.errors.push(`${at}expected at least one shadow layer`);
      value.forEach((item, i) => check(layer, item, `${at}[${i}] `, problems));
    } else layer(value, at, problems);
  },
  gradient: (value, at, problems) => {
    if (!Array.isArray(value)) {
      problems.errors.push(`${at}expected an array of stops, got ${show(value)}`);
      return;
    }
    if (!value.length) problems.errors.push(`${at}expected at least one gradient stop`);
    const stop = composite({
      color: () => VALIDATORS.color,
      position: () => (position, path, list) => {
        if (!isNumber(position) || position < 0 || position > 1) {
          list.errors.push(`${path}expected a number from 0 to 1, got ${show(position)}`);
        }
      },
    });
    value.forEach((item, i) => check(stop, item, `${at}[${i}] `, problems));
  },
  typography: composite({
    fontFamily: () => VALIDATORS.fontFamily,
    fontSize: () => unitValue(['px', 'rem'], true),
    fontWeight: () => VALIDATORS.fontWeight,
    letterSpacing: () => VALIDATORS.dimension,
    lineHeight: () => (value, at, problems) => {
      VALIDATORS.number(value, at, problems);
      if (isNumber(value) && value < 0)
        problems.errors.push(`${at}expected a non-negative line height`);
    },
  }),
};

/** Ошибки и предупреждения формы `$value` для известного типа. */
export function validateValue(type: string, value: unknown, missing?: Map<string, string>) {
  const problems: Problems = { errors: [], warnings: [], missing };
  const validator = Object.hasOwn(VALIDATORS, type) && VALIDATORS[type];
  if (validator) check(validator, value, '', problems);
  return { errors: problems.errors, warnings: problems.warnings };
}

// ─── Обход файлов ────────────────────────────────────────────────────────────

/** Типы Style Dictionary и их пары в DTCG: подсказка в ошибке `unknown-type`. */
const LEGACY_TYPES: Record<string, string> = {
  size: 'dimension',
  time: 'duration',
  fontSize: 'dimension',
  font: 'fontFamily',
  lineHeight: 'number',
  letterSpacing: 'dimension',
  opacity: 'number',
};

/** Структурные проблемы файла: имена, неизвестные `$type`, токены с вложенными токенами. */
function walkFile(
  tree: Json,
  file: string,
  report: (issue: CheckIssue) => void,
  path: string[] = []
) {
  const id = path.join('.');
  if (typeof tree.$type === 'string' && !KNOWN_TYPES.has(tree.$type)) {
    report({
      level: 'error',
      code: 'unknown-type',
      message: Object.hasOwn(LEGACY_TYPES, tree.$type)
        ? `Unknown $type ${show(tree.$type)}: in DTCG it is "${LEGACY_TYPES[tree.$type]}"`
        : `Unknown $type ${show(tree.$type)}`,
      token: id || undefined,
      file,
    });
  }
  if ('$deprecated' in tree && !['boolean', 'string'].includes(typeof tree.$deprecated)) {
    report({
      level: 'error',
      code: 'invalid-deprecated',
      message: `$deprecated must be a boolean or a string, got ${show(tree.$deprecated)}`,
      token: id || undefined,
      file,
    });
  }
  const isToken = '$value' in tree;
  for (const [key, node] of Object.entries(tree)) {
    if (key === '$root') {
      if (!id || isToken || !isObject(node) || !('$value' in node || '$ref' in node)) {
        report({
          level: 'error',
          code: 'invalid-root',
          message: 'A group’s $root must be a token with $value or $ref',
          token: id || undefined,
          file,
        });
      } else {
        walkFile(node, file, report, path);
      }
      continue;
    }
    if (key.startsWith('$')) continue;
    const nodeId = [...path, key].join('.');
    if (/[{}.]/.test(key)) {
      report({
        level: 'error',
        code: 'invalid-name',
        message: `Name ${show(key)} must not contain "{", "}" or "."`,
        token: nodeId,
        file,
      });
    }
    if (!isObject(node)) {
      if (!isToken) {
        report({
          level: 'error',
          code: 'invalid-node',
          message: `Expected a token or a group, got ${show(node)}`,
          token: nodeId,
          file,
        });
      }
      continue;
    }
    if (isToken) {
      report({
        level: 'error',
        code: 'token-has-children',
        message: `Token ${id} contains ${show(key)}; tokens cannot contain groups or tokens`,
        token: id,
        file,
      });
      continue;
    }
    walkFile(node, file, report, [...path, key]);
  }
}

/** Где определён каждый id: файлы в порядке наложения. */
function definitions(files: readonly TokenFile[]) {
  const map = new Map<string, string[]>();
  for (const { file, json } of files) {
    for (const id of flatten(json).keys()) map.set(id, [...(map.get(id) ?? []), file]);
  }
  return map;
}

// ─── Проверка ────────────────────────────────────────────────────────────────

export async function checkTokens(config: ResolvedConfig): Promise<CheckReport> {
  return readProjectSnapshot(config.rootDir, () => checkTokenFiles(config));
}

async function checkTokenFiles(config: ResolvedConfig): Promise<CheckReport> {
  const issues = new Map<string, CheckIssue>();
  const add = (issue: CheckIssue, key = `${issue.code}|${issue.token}|${issue.message}`) => {
    const existing = issues.get(key);
    if (existing?.modes && issue.modes) {
      existing.modes = [...new Set([...existing.modes, ...issue.modes])];
    } else if (!existing) {
      issues.set(key, issue);
    }
  };

  const fail = (error: unknown): CheckReport => ({
    errors: [
      {
        level: 'error',
        code: 'read',
        message: (error as Error).message.replace(/^\[tokenbook\] /, ''),
      },
    ],
    warnings: [],
    files: 0,
    tokens: 0,
  });

  let base: TokenFile[];
  const themes: [string, TokenFile[]][] = [];
  try {
    base = await readTokenSources(config.source, config.rootDir, normalizing(config));
    for (const [mode, patterns] of themeEntries(config)) {
      themes.push([
        mode,
        !themes.length && !patterns.length
          ? []
          : await readTokenSources(patterns, config.rootDir, normalizing(config)),
      ]);
    }
  } catch (error) {
    return fail(error);
  }

  const allFiles = [...base, ...themes.flatMap(([, files]) => files)];
  for (const { file, json } of allFiles) walkFile(json, file, (issue) => add(issue));

  // Файлы Style Dictionary (value и type без знака доллара): сайт их читает, но типы и значения — не DTCG.
  // Одна подсказка на файл, а не сотни ошибок без объяснения.
  // Файл, который стоит и в базе, и в теме, считается один раз.
  const legacy = [...new Set(allFiles.filter((item) => item.legacy).map((item) => item.file))];
  if (legacy.length > 0) {
    add({
      level: 'warning',
      code: 'style-dictionary',
      message: `Style Dictionary format in ${legacy.length} ${legacy.length === 1 ? 'file' : 'files'} (value and type without $). The site reads it, but check expects DTCG 2025.10: rename value to $value and type to $type, use DTCG types (size → dimension, time → duration) and give sizes a unit (16px).`,
      file: legacy[0],
    });
  }

  // Дубли внутри одного набора файлов (база или одна тема): побеждает последний.
  const baseDefs = definitions(base);
  const sets: [string | undefined, Map<string, string[]>][] = [
    [undefined, baseDefs],
    ...themes.map(([mode, files]) => [mode, definitions(files)] as [string, Map<string, string[]>]),
  ];
  for (const [mode, defs] of sets) {
    for (const [id, files] of defs) {
      if (files.length < 2) continue;
      add({
        level: 'warning',
        code: 'duplicate',
        message: `Defined in ${files.length} files, the last one wins: ${files.map((file) => relative(config.rootDir, file)).join(', ')}`,
        token: id,
        file: files.at(-1),
        modes: mode ? [mode] : undefined,
      });
    }
  }

  const baseTree = mergeTokenFiles(base);
  const modes: {
    mode: string;
    tokens: ReturnType<typeof flatten>;
    themeDefs: Map<string, string[]>;
    resolveToken: ReturnType<typeof resolveDocument>['resolveToken'];
  }[] = [];
  const fileOf = (id: string, themeDefs: Map<string, string[]>) =>
    themeDefs.get(id)?.at(-1) ?? baseDefs.get(id)?.at(-1);
  const modeList = (mode: string) => (mode === DEFAULT_MODE ? undefined : [mode]);
  for (const [mode, files] of themes.length ? themes : ([[DEFAULT_MODE, []]] as const)) {
    try {
      const { tokens, resolveToken } = resolveDocument(
        mergeTokenFiles(files, structuredClone(baseTree))
      );
      modes.push({ mode, tokens, themeDefs: definitions(files), resolveToken });
    } catch (error) {
      if (!(error instanceof TokenDocumentError)) throw error;
      add({
        level: 'error',
        code: error.code,
        message: error.message.replace(/^\[tokenbook\] /, ''),
        token: error.id,
        file: [...files, ...base].find(({ json }) =>
          isObject(
            error.id
              .split('.')
              .reduce<unknown>((node, key) => (isObject(node) ? node[key] : undefined), json)
          )
        )?.file,
        modes: modeList(mode),
      });
    }
  }

  if (config.designMd?.primary !== undefined && modes.length > 0) {
    const { primary } = config.designMd;
    const { mode, tokens, resolveToken } = modes[0];
    const type =
      typeof primary === 'string' && tokens.has(primary)
        ? (() => {
            try {
              return resolveToken(primary).type;
            } catch {
              return undefined;
            }
          })()
        : undefined;
    if (type !== 'color') {
      add({
        level: 'warning',
        code: 'design-md-primary',
        message: `Set designMd.primary to the id of a color token defined in the first theme (${mode})`,
        token: typeof primary === 'string' ? primary : undefined,
      });
    }
  }

  const ids = new Set<string>();
  const vars = new Map<string, Set<string>>();
  const tailwind =
    Array.isArray(config.generate) && config.generate.some((item) => item?.format === 'tailwind')
      ? new Map<string, string>()
      : null;
  for (const { mode, tokens, themeDefs, resolveToken: resolve } of modes) {
    for (const raw of tokens.values()) {
      ids.add(raw.id);
      const file = fileOf(raw.id, themeDefs);

      // Ссылки.
      let resolved: ReturnType<typeof resolve> | undefined;
      try {
        resolved = resolve(raw.id);
      } catch (error) {
        if (error instanceof TokenDocumentError) {
          add({
            level: 'error',
            code: error.code,
            message: error.message.replace(/^\[tokenbook\] /, ''),
            token: error.id,
            file: fileOf(error.id, themeDefs),
            modes: modeList(mode),
          });
        } else if (!(error instanceof TokenReferenceError)) {
          throw error;
        } else if (error.kind === 'unknown') {
          const owner = error.chain.at(-1) ?? raw.id;
          add({
            level: 'error',
            code: 'unknown-reference',
            message: `Unknown reference {${error.ref}}`,
            token: owner,
            file: fileOf(owner, themeDefs),
            modes: modeList(mode),
          });
        } else {
          const cycle = [...error.chain.slice(error.chain.indexOf(error.ref)), error.ref];
          const owner = cycle[0];
          add(
            {
              level: 'error',
              code: 'circular-reference',
              message: `Circular reference: ${cycle.join(' → ')}`,
              token: owner,
              file: fileOf(owner, themeDefs),
              modes: modeList(mode),
            },
            `circular|${[...new Set(cycle)].sort().join('|')}`
          );
        }
      }

      const cssVar = `--${raw.path.join('-')}`;
      const fields =
        resolved?.type === 'typography' && isObject(resolved.value)
          ? Object.keys(resolved.value)
          : [];
      const names = fields.length ? fields.map((field) => fieldVar({ cssVar }, field)) : [cssVar];
      if (new Set(names).size !== names.length) {
        const duplicate = names.find((name, i) => names.indexOf(name) !== i);
        add({
          level: 'error',
          code: 'duplicate-css-var',
          message: `Fields of ${raw.id} share the CSS variable ${duplicate}`,
          token: raw.id,
          file,
          modes: modeList(mode),
        });
      }
      for (const name of names) {
        if (!vars.has(name)) vars.set(name, new Set());
        vars.get(name)!.add(raw.id);
      }

      // Оба блока Tailwind используют имена и значения первой темы.
      if (tailwind && mode === modes[0].mode && resolved?.type) {
        const name = tailwindVar({ path: raw.path, type: resolved.type });
        const matches = (config.sections ?? []).flatMap((section) =>
          Array.isArray(section?.tokens)
            ? section.tokens
                .filter((group) => raw.id === group || raw.id.startsWith(`${group}.`))
                .map((group) => ({ section, group }))
            : []
        );
        // Как в buildModel, автоматический раздел пропускает группы других разделов.
        const visible = matches.some(
          ({ section, group }) =>
            !section.hidden &&
            (!section.automatic || matches.every((other) => other.group === group))
        );
        if (name && (!matches.length || visible)) {
          const owner = tailwind.get(name);
          if (owner === undefined) tailwind.set(name, raw.id);
          else {
            add({
              level: 'error',
              code: 'duplicate-tailwind-var',
              message: new TailwindConflictError(name, owner, raw.id, config.locale).message,
              token: raw.id,
              file,
            });
          }
        }
      }

      // Ссылка на устаревший токен из неустаревшего.
      if (!raw.deprecated) {
        for (const ref of resolved?.references ?? []) {
          if (ref === raw.id) continue;
          const target = tokens.get(ref);
          if (!target?.deprecated) continue;
          add({
            level: 'warning',
            code: 'deprecated-reference',
            message: `References deprecated {${ref}}${typeof target.deprecated === 'string' ? `: ${target.deprecated}` : ''}`,
            token: raw.id,
            file,
            modes: modeList(mode),
          });
        }
      }

      // Тип и форма значения.
      const alias =
        resolved?.aliases[0] ??
        (typeof raw.value === 'string' ? raw.value.match(ALIAS)?.[1] : undefined);
      if (alias) {
        // Тип цели — без учёта `$type` самого токена (resolve отдаёт собственный тип токена).
        const targetType = resolved ? resolve(alias).type : undefined;
        if (raw.type && targetType && KNOWN_TYPES.has(targetType) && raw.type !== targetType) {
          add({
            level: 'error',
            code: 'type-mismatch',
            message: `$type is ${raw.type}, but {${alias}} is ${targetType}`,
            token: raw.id,
            file,
            modes: modeList(mode),
          });
        }
        continue;
      }
      if (!resolved && isObject(raw.value) && '$ref' in raw.value) continue;
      if (!raw.type) {
        add({
          level: 'warning',
          code: 'missing-type',
          message: `No $type (on the token or its groups); shown as ${typeof raw.value === 'string' ? 'string' : 'unknown'}`,
          token: raw.id,
          file,
        });
        continue;
      }
      // Проверяем и раскрытые поля: ссылка может существовать, но вести к неверному типу.
      const problems = validateValue(raw.type, resolved ? resolved.value : raw.value);
      for (const message of problems.errors) {
        add({
          level: 'error',
          code: 'invalid-value',
          message: `${raw.type}: ${message}`,
          token: raw.id,
          file,
          modes: modeList(mode),
        });
      }
      for (const message of problems.warnings) {
        add({
          level: 'warning',
          code: 'incomplete-value',
          message: `${raw.type}: ${message}`,
          token: raw.id,
          file,
          modes: modeList(mode),
        });
      }
    }
  }

  // Токены, которые есть не во всех темах.
  if (themes.length > 0) {
    for (const id of ids) {
      const missing = modes.filter(({ tokens }) => !tokens.has(id)).map(({ mode }) => mode);
      if (missing.length === 0) continue;
      const { themeDefs } = modes.find(({ tokens }) => tokens.has(id))!;
      add({
        level: 'warning',
        code: 'missing-in-theme',
        message: `Missing in theme ${missing.join(', ')}`,
        token: id,
        file: fileOf(id, themeDefs),
        modes: missing,
      });
    }
  }

  // Пары контраста и фоны тем из конфига ссылаются на существующие токены.
  // Форма конфига: раздел без `id` или `tokens` и пара контраста без текста или фона сайт не показывает.
  for (const [index, section] of (config.sections ?? []).entries()) {
    const valid =
      isObject(section) &&
      typeof section.id === 'string' &&
      section.id.trim() !== '' &&
      Array.isArray(section.tokens) &&
      section.tokens.length > 0 &&
      section.tokens.every((item) => typeof item === 'string');
    if (valid) continue;
    add({
      level: 'error',
      code: 'invalid-section',
      message: `sections[${index}] needs an "id" and a non-empty "tokens" list of group ids, got ${show(section)}`,
    });
  }
  const nonEmpty = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
  const { playground, roles, usagePrefixes, figmaIds } = config;
  if (
    playground !== undefined &&
    (!isObject(playground) ||
      (playground.button !== undefined && typeof playground.button !== 'boolean') ||
      (playground.pages !== undefined &&
        (!Array.isArray(playground.pages) || !playground.pages.every(isLocalPreview))))
  )
    add({
      level: 'error',
      code: 'invalid-playground',
      message:
        'Use a boolean for playground.button and give each page a title and a local HTTP or HTTPS URL without credentials.',
    });
  if (
    roles !== undefined &&
    (!Array.isArray(roles) ||
      !roles.every(
        (rule) =>
          nonEmpty(rule?.token) &&
          Array.isArray(rule.allowed) &&
          rule.allowed.length > 0 &&
          rule.allowed.every(nonEmpty) &&
          (rule.exception === undefined ||
            (nonEmpty(rule.exception?.owner) && nonEmpty(rule.exception?.reason)))
      ))
  )
    add({
      level: 'error',
      code: 'invalid-roles',
      message:
        'Each entry in roles needs a token and a non-empty allowed list. Include owner and reason for exceptions.',
    });
  if (
    usagePrefixes !== undefined &&
    (!Array.isArray(usagePrefixes) || !usagePrefixes.every(nonEmpty))
  )
    add({
      level: 'error',
      code: 'invalid-usage-prefixes',
      message: 'Set usagePrefixes to a list of non-empty strings.',
    });
  if (
    figmaIds !== undefined &&
    (!isObject(figmaIds) ||
      !Object.entries(figmaIds).every(([key, value]) => nonEmpty(key) && nonEmpty(value)))
  )
    add({
      level: 'error',
      code: 'invalid-figma-ids',
      message: 'Map each variable ID in figmaIds to a non-empty token ID.',
    });
  for (const [index, pair] of (config.contrast ?? []).entries()) {
    if (isPair(pair)) continue;
    add({
      level: 'error',
      code: 'invalid-contrast',
      message: `contrast[${index}] needs "text" and "background" (token ids), got ${show(pair)}`,
    });
  }
  const refs = [
    ...(config.contrast ?? []).filter(isPair).flatMap((pair) => [pair.text, pair.background]),
    ...Object.values(config.themeSurface ?? {}).filter(
      (ref) => typeof ref === 'string' && !/^(#|rgb|hsl|color\()/i.test(ref)
    ),
  ];
  for (const ref of new Set(refs.map(configTokenReference))) {
    if (ids.has(ref)) continue;
    add({
      level: 'error',
      code: 'unknown-config-token',
      message: `Config refers to unknown token ${ref} (contrast or themeSurface)`,
      token: ref,
    });
  }

  // Шаблоны имён в коде: группы и токены из `code` существуют.
  const prefixes = new Set(
    [...ids].flatMap((id) =>
      id.split('.').map((_, index, path) => path.slice(0, index + 1).join('.'))
    )
  );
  for (const entry of config.code ?? []) {
    for (const ref of entry.tokens ?? []) {
      if (prefixes.has(ref)) continue;
      add({
        level: 'error',
        code: 'unknown-config-token',
        message: `Config refers to unknown token or group ${ref} (code: ${entry.label})`,
        token: ref,
      });
    }
    if (!/\{(path|name|id)\}/.test(entry.template)) {
      add({
        level: 'warning',
        code: 'static-code-template',
        message: `Code template ${show(entry.template)} (${entry.label}) has no {path}, {name} or {id}: every token gets the same name`,
      });
    }
  }

  // Правила: имя файла — главная, раздел, группа или токен.
  const sectionIds = new Set([
    ...(config.sections ?? []).flatMap((section) =>
      isObject(section) && typeof section.id === 'string' ? [section.id] : []
    ),
    ...[...ids].map((id) => id.split('.')[0]),
  ]);
  const rules = await ruleFiles(config);
  if (config.rules && rules.size === 0) {
    add({
      level: 'warning',
      code: 'no-rules',
      message: `No rule files match ${show(config.rules)}`,
    });
  }
  for (const [key, file] of rules) {
    if (key === OVERVIEW_RULE || sectionIds.has(key) || prefixes.has(key)) continue;
    add({
      level: 'warning',
      code: 'unknown-rule-target',
      message: `Rule file name ${show(key)} is not "${OVERVIEW_RULE}", a section, a group or a token — it is not shown`,
      file,
    });
  }

  // Журнал изменений: записи Tokenbook и дополнительные файлы из конфига.
  {
    const files = await changelogFiles(config);
    if (config.changelog && (await changelogFiles(config, false)).length === 0) {
      add({
        level: 'warning',
        code: 'no-changelog',
        message: `No changelog files match ${show(config.changelog)}`,
      });
    }
    for (const file of files) {
      try {
        await readChangelogFile(file);
      } catch (error) {
        add({
          level: 'error',
          code: 'invalid-changelog',
          message: (error as Error).message.replace(/^\[tokenbook\] /, '').replace(`${file} `, ''),
          file,
        });
      }
    }
  }

  // Служебные страницы и префиксы языков: /tokens, /changelog, /ai, /rules, /css, /audit, /settings, /ru, /en — такие id разделов заняты.
  const pages: Record<string, string> = {
    tokens: 'all tokens',
    changelog: 'changelog',
    ai: 'AI context',
    rules: 'guidelines',
    css: 'CSS',
    audit: 'audit',
    settings: 'settings',
    ...Object.fromEntries(knownLocales(config).map((locale) => [locale, `${locale} interface`])),
  };
  for (const reserved of Object.keys(pages)) {
    if (!sectionIds.has(reserved)) continue;
    add({
      level: 'error',
      code: 'reserved-section-id',
      message: `Section id "${reserved}" is taken by the ${pages[reserved]} page`,
      token: reserved,
    });
  }

  const versionUrls = new Set<string>();
  for (const [index, version] of (config.versions ?? []).entries()) {
    const valid =
      typeof version?.name === 'string' &&
      version.name.trim() !== '' &&
      typeof version.url === 'string' &&
      /^(https?:\/\/[^/?#\s\\]+|\/(?![\/\\]))\S*$/i.test(version.url) &&
      URL.canParse(version.url, 'https://localhost');
    const problem = !valid
      ? `versions[${index}] needs a "name" and a "url": an http(s) address or a path starting with "/"`
      : versionUrls.has(version.url)
        ? `versions[${index}] repeats the address ${show(version.url)}`
        : '';
    if (problem) add({ level: 'error', code: 'invalid-version', message: problem });
    else versionUrls.add(version.url);
  }

  // Свои страницы: адрес из имени файла не должен совпадать со служебной страницей, разделом или другой страницей.
  const pageFileList = await pageFiles(config);
  if (config.pages?.length && pageFileList.length === 0) {
    add({
      level: 'warning',
      code: 'no-pages',
      message: `No page files match ${show(config.pages)}`,
    });
  }
  // Код для проверки «Использование в коде»: пути должны существовать.
  for (const path of config.usage ?? []) {
    if (typeof path !== 'string' || !existsSync(resolve(config.rootDir, path))) {
      add({
        level: 'warning',
        code: 'invalid-usage',
        message: `usage path ${show(path)} does not exist`,
      });
    }
  }
  const pageIds = new Map<string, string>();
  for (const file of pageFileList) {
    const id = pageId(file);
    const taken = Object.hasOwn(pages, id)
      ? `the ${pages[id]} page`
      : sectionIds.has(id)
        ? `the section "${id}"`
        : pageIds.has(id)
          ? `the page file ${pageIds.get(id)}`
          : '';
    if (!id || taken) {
      add({
        level: 'error',
        code: 'invalid-page-id',
        message: id
          ? `Page address "${id}" is taken by ${taken}`
          : 'Page file name has no letters or digits for the address',
        file,
      });
    } else {
      pageIds.set(id, file);
    }
  }

  const locales = knownLocales(config);
  for (const locale of new Set([config.locale, ...(config.locales ?? [])])) {
    if (locales.includes(locale)) continue;
    add({
      level: 'error',
      code: 'unknown-locale',
      message: `Unknown locale ${show(locale)}: expected ${locales.join(', ')}`,
    });
  }
  const template = localeTemplate();
  for (const [code, path] of Object.entries(config.translations ?? {})) {
    try {
      checkLocaleCode(code);
    } catch (error) {
      add({ level: 'error', code: 'translation-code', message: (error as Error).message });
      continue;
    }
    try {
      const done = Object.keys(
        await readTranslation(isAbsolute(path) ? path : resolve(config.rootDir, path), template)
      ).length;
      if (done === 0) {
        add({
          level: 'warning',
          code: 'translation-empty',
          message: `Translation ${show(code)} has no strings from the template: ${path}`,
          file: path,
        });
      }
    } catch (error) {
      add({
        level: 'error',
        code: 'translation-file',
        message: (error as Error).message,
        file: path,
      });
    }
  }

  // Разные id с одной CSS-переменной: `a.b-c` и `a-b.c` → `--a-b-c`.
  for (const [name, owners] of vars) {
    const list = [...owners];
    if (list.length < 2) continue;
    add({
      level: 'error',
      code: 'duplicate-css-var',
      message: `Tokens ${list.join(', ')} share the CSS variable ${name}`,
      token: list[0],
      file: sets.map(([, defs]) => defs.get(list[0])?.at(-1)).find(Boolean),
    });
  }

  const all = [...issues.values()];
  return {
    errors: all.filter((issue) => issue.level === 'error'),
    warnings: all.filter((issue) => issue.level === 'warning'),
    files: allFiles.length,
    tokens: ids.size,
  };
}

/** Текстовый отчёт: проблемы сгруппированы по файлам, ошибки перед предупреждениями. */
export function formatCheckReport(report: CheckReport, cwd = process.cwd()): string {
  const lines: string[] = [];
  const byFile = new Map<string, CheckIssue[]>();
  for (const issue of [...report.errors, ...report.warnings]) {
    // Далеко за пределами cwd относительный путь нечитаем — тогда абсолютный.
    const rel = issue.file ? relative(cwd, issue.file) : '';
    const key = rel.startsWith(`..${sep}..${sep}`) ? issue.file! : rel;
    byFile.set(key, [...(byFile.get(key) ?? []), issue]);
  }
  for (const [file, list] of byFile) {
    lines.push(file || '(config)');
    // Одинаковые проблемы у разных токенов файла — одной строкой.
    const same = new Map<string, CheckIssue[]>();
    for (const issue of list) {
      const key = `${issue.level}|${issue.message}|${issue.modes?.join(',') ?? ''}`;
      same.set(key, [...(same.get(key) ?? []), issue]);
    }
    for (const group of same.values()) {
      const [{ level, message, modes }] = group;
      const mark = level === 'error' ? '✖' : '⚠';
      const names = group.map((issue) => issue.token).filter(Boolean);
      const shown =
        names.length > 4
          ? `${names.slice(0, 3).join(', ')} +${names.length - 3}`
          : names.join(', ');
      const scope = modes ? ` [${modes.join(', ')}]` : '';
      lines.push(`  ${mark} ${shown}${shown ? '  ' : ''}${message}${scope}`);
    }
    lines.push('');
  }
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  lines.push(
    `${count(report.errors.length, 'error')}, ${count(report.warnings.length, 'warning')}, ${count(report.tokens, 'token')} in ${count(report.files, 'file')}`
  );
  return lines.join('\n');
}
