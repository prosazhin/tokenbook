// Первый запуск (`tokenbook init`): человек проходит настройку в интерфейсе, по шагам.
// Здесь — то, что нужно этим шагам на сервере: метка «настройка не закончена», поиск токенов в проекте,
// выбор источника токенов, стартовый набор и токены, собранные из кода.

import { mkdir, readFile, readdir, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { glob } from 'tinyglobby';
import { writeAtomic } from './edit.ts';
import { initFiles } from './init.ts';
import { formatJson } from './json-edit.ts';
import { buildModel, loadConfig, type Json } from './load.ts';
import { colorFromHex } from './normalize.ts';
import { NOT_A_COLOR } from './scan.ts';
import { countTokens } from './import.ts';
import { configFile } from './settings.ts';
import type { Locale, TokenbookConfig } from './types.ts';

const MARK = join('.tokenbook', 'onboarding.json');

export interface OnboardingState {
  /** Настройка начата и не закончена: сайт ведёт на страницу первого запуска. */
  pending: boolean;
  /** Файлы, которые создал `init` (стартовый набор): при выборе своих токенов они убираются. */
  created: string[];
}

export async function readOnboarding(rootDir: string): Promise<OnboardingState> {
  try {
    const json = JSON.parse(
      await readFile(join(rootDir, MARK), 'utf8')
    ) as Partial<OnboardingState>;
    // Пути из метки потом удаляются: берём только пути внутри папки проекта.
    const created = (Array.isArray(json.created) ? json.created : []).filter(
      (file) => typeof file === 'string' && !isAbsolute(file) && !file.split(/[\\/]/).includes('..')
    );
    return { pending: true, created };
  } catch {
    return { pending: false, created: [] };
  }
}

export async function startOnboarding(rootDir: string, created: string[]): Promise<void> {
  await mkdir(join(rootDir, '.tokenbook'), { recursive: true });
  await writeFile(join(rootDir, MARK), `${JSON.stringify({ created }, null, 2)}\n`);
}

export async function finishOnboarding(rootDir: string): Promise<void> {
  await rm(join(rootDir, MARK), { force: true });
}

// ─── Поиск токенов в проекте ────────────────────────────────────────────────

const IGNORE = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/build/**',
  '**/.next/**',
  '**/.tokenbook/**',
  '**/tokenbook-static*/**',
  '**/package.json',
  '**/package-lock.json',
  '**/tsconfig*.json',
  '**/tokenbook.config.json',
  '**/*.min.json',
];
const MAX_JSON_BYTES = 2_000_000;
const MAX_JSON_FILES = 400;

export interface DetectedTokens {
  /** Путь для `source`: `design/tokens/*.json`. */
  pattern: string;
  files: number;
  tokens: number;
}

/** Похоже ли на файл токенов: DTCG (`$value`) или Style Dictionary (`value` вместе с `type`/`comment`). */
const looksLikeTokens = (text: string) =>
  /"\$value"\s*:/.test(text) || /"value"\s*:[\s\S]{0,400}"(type|comment)"\s*:/.test(text);

/** JSON-файлы проекта, похожие на токены, по папкам. Токены считаются грубо — по `$value` и `value`. */
export async function detectTokenFiles(rootDir: string): Promise<DetectedTokens[]> {
  // Стартовый набор, который создал `init`, — не «свои токены»: выбрав его, человек остался бы без токенов.
  const starter = new Set((await readOnboarding(rootDir)).created);
  const files = (await glob(['**/*.json'], { cwd: rootDir, ignore: IGNORE }))
    .filter((file) => !starter.has(file.split('\\').join('/')))
    .slice(0, MAX_JSON_FILES);
  const byFolder = new Map<string, { files: number; tokens: number }>();
  for (const file of files) {
    const path = resolve(rootDir, file);
    try {
      if ((await stat(path)).size > MAX_JSON_BYTES) continue;
      const text = await readFile(path, 'utf8');
      if (!looksLikeTokens(text)) continue;
      const count = (text.match(/"\$?value"\s*:/g) ?? []).length;
      const folder = dirname(file);
      const entry = byFolder.get(folder) ?? { files: 0, tokens: 0 };
      byFolder.set(folder, { files: entry.files + 1, tokens: entry.tokens + count });
    } catch {
      // Не читается или не JSON: это не токены.
    }
  }
  return [...byFolder]
    .map(([folder, entry]) => ({
      pattern: folder === '.' ? '*.json' : `${folder}/*.json`,
      ...entry,
    }))
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 8);
}

// ─── Выбор источника ─────────────────────────────────────────────────────────

const insideRoot = (rootDir: string, pattern: string) => {
  const clean = pattern.trim();
  const rel = relative(rootDir, resolve(rootDir, clean));
  if (!clean || isAbsolute(clean) || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`The path must be inside the project folder: ${pattern}`);
  }
  return clean;
};

/** Убирает файлы стартового набора, которые создал `init`: человек выбрал свои токены. */
async function dropStarter(rootDir: string, created: string[], keep: string[]) {
  for (const file of created) {
    if (!file.startsWith('tokens/')) continue;
    if (keep.some((pattern) => pattern === file)) continue;
    await rm(join(rootDir, file), { force: true });
  }
}

/**
 * Свои токены из проекта: `source` конфига заменяется на выбранные пути. Сначала пути проверяются чтением
 * файлов и сборкой модели; при ошибке конфиг остаётся как был. Стартовый набор из `init` убирается.
 */
export async function connectExistingTokens(
  source: string | TokenbookConfig,
  patterns: string[],
  cwd?: string
): Promise<{ tokens: number }> {
  const file = configFile(source, cwd);
  const rootDir = dirname(file);
  const clean = patterns.map((pattern) => insideRoot(rootDir, pattern));
  if (clean.length === 0) throw new Error('Choose at least one path with tokens');
  const raw = JSON.parse(await readFile(file, 'utf8')) as Json;
  const state = await readOnboarding(rootDir);
  const starter = state.created.some((item) => item.startsWith('tokens/'));
  const next: Json = { ...raw, source: clean };
  if (starter) {
    // Темы и пары контраста принадлежали стартовому набору: к чужим токенам они не подходят.
    delete next.themes;
    delete next.themeSurface;
    delete next.contrast;
  }
  const model = await buildModel(await loadConfig(next as unknown as TokenbookConfig, rootDir), {
    preview: true,
  });
  if (model.count === 0) throw new Error('No tokens found at these paths');
  // По этим путям лежит только стартовый набор, а он сейчас будет убран: своих токенов там нет.
  const own = (await glob(clean, { cwd: rootDir })).filter(
    (item) => !state.created.includes(item.split('\\').join('/'))
  );
  if (own.length === 0)
    throw new Error('No tokens of your own at these paths: only the starter set');
  await writeAtomic(file, formatJson(next, { expand: true }));
  await dropStarter(rootDir, state.created, clean);
  return { tokens: model.count };
}

// ─── Стартовый набор ─────────────────────────────────────────────────────────

/**
 * Стартовые токены из основного цвета: файлы пишутся поверх файлов `init`. Тёмная тема добавляет
 * `themes` в конфиг. Конфиг, правило и workflow не трогаются, кроме `source`/`themes`/`contrast`.
 */
export async function createStarterTokens(
  source: string | TokenbookConfig,
  options: { color: string; dark: boolean; locale: Locale },
  cwd?: string
): Promise<{ tokens: number }> {
  const file = configFile(source, cwd);
  const rootDir = dirname(file);
  const files = initFiles({
    title: 'x',
    locale: options.locale,
    color: options.color,
    dark: options.dark,
    tokens: 'starter',
  });
  const config = JSON.parse(files['tokenbook.config.json']) as Json;
  const raw = JSON.parse(await readFile(file, 'utf8')) as Json;
  const next: Json = { ...raw, source: config.source };
  for (const key of ['themes', 'themeSurface', 'contrast']) {
    if (key in config) next[key] = config[key];
    else delete next[key];
  }
  // Поверх пишем только файлы, которые создал `init`: свой `tokens/base.json` стартовым набором не затираем.
  const state = await readOnboarding(rootDir);
  const paths = Object.keys(files).filter((path) => path.startsWith('tokens/'));
  for (const path of paths) {
    const exists = await stat(join(rootDir, path)).then(
      () => true,
      () => false
    );
    if (exists && !state.created.includes(path)) {
      throw new Error(`${path} already exists and is not a starter file: move or remove it first`);
    }
  }
  // Файлы тем прошлого набора не нужны, если тёмной темы больше нет; чужие файлы в папке остаются.
  if (!options.dark) {
    for (const path of state.created) {
      if (path.startsWith('tokens/themes/')) await rm(join(rootDir, path), { force: true });
    }
    await rmdir(join(rootDir, 'tokens', 'themes')).catch(() => {});
  }
  for (const [path, content] of Object.entries(files)) {
    if (!path.startsWith('tokens/')) continue;
    await mkdir(dirname(join(rootDir, path)), { recursive: true });
    await writeFile(join(rootDir, path), content);
  }
  const model = await buildModel(await loadConfig(next as unknown as TokenbookConfig, rootDir), {
    preview: true,
  });
  await writeAtomic(file, formatJson(next, { expand: true }));
  if (state.pending) await startOnboarding(rootDir, [...new Set([...state.created, ...paths])]);
  return { tokens: model.count };
}

// ─── Токены из кода ──────────────────────────────────────────────────────────

const CODE_EXTENSIONS = 'css,scss,less,html,js,jsx,mjs,ts,tsx,vue,svelte,mdx';

export interface ExtractedTokens {
  /** Файлов прочитано. */
  files: number;
  colors: { value: string; count: number }[];
  space: { value: number; count: number }[];
  radius: { value: number; count: number }[];
  fontSize: { value: number; count: number }[];
}

const top = <T extends string | number>(counts: Map<T, number>, limit: number, min: number) =>
  [...counts]
    .filter(([, count]) => count >= min)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value, count]) => ({ value, count }));

/** Значения px из строки CSS: `12px 16px` → 12, 16. rem считаем как 16px. */
const sizes = (text: string) =>
  [...text.matchAll(/(-?\d*\.?\d+)(px|rem)\b/g)].map(([, number, unit]) =>
    Math.round(Number(number) * (unit === 'rem' ? 16 : 1))
  );

/**
 * Читает код проекта и собирает значения, которые встречаются чаще всего: цвета, отступы, скругления, размеры шрифта.
 * Это не нейросеть: подсчёт по CSS и стилям в коде. Из частых значений получается первая версия токенов.
 */
export async function extractFromCode(rootDir: string, paths: string[]): Promise<ExtractedTokens> {
  const patterns = paths.map((path) => {
    const clean = insideRoot(rootDir, path).replace(/\/+$/, '');
    return extname(clean) ? clean : `${clean}/**/*.{${CODE_EXTENSIONS}}`;
  });
  const files = await glob(patterns, {
    cwd: rootDir,
    ignore: IGNORE.filter((item) => !item.endsWith('.json')).concat('**/*.min.*'),
  });
  const colors = new Map<string, number>();
  const space = new Map<number, number>();
  const radius = new Map<number, number>();
  const fontSize = new Map<number, number>();
  const bump = <T>(map: Map<T, number>, key: T) => map.set(key, (map.get(key) ?? 0) + 1);

  for (const file of files.slice(0, 2000)) {
    let text: string;
    try {
      text = await readFile(join(rootDir, file), 'utf8');
    } catch {
      continue;
    }
    for (const match of text.matchAll(/(?<![\w&/])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
      // Якорь ссылки (`href="#add"`) — не цвет.
      if (NOT_A_COLOR.test(text.slice(Math.max(0, match.index - 40), match.index))) continue;
      const color = colorFromHex(match[0]);
      if (color) bump(colors, String(color.hex));
    }
    for (const [, value] of text.matchAll(
      /\b(?:padding|margin|gap|row-gap|column-gap)[\w-]*\s*:\s*([^;{}\n]+)/g
    )) {
      for (const size of sizes(value)) if (size > 0 && size <= 128) bump(space, size);
    }
    for (const [, value] of text.matchAll(/\bborder[\w-]*radius\s*:\s*([^;{}\n]+)/g)) {
      for (const size of sizes(value)) if (size > 0 && size < 100) bump(radius, size);
    }
    for (const [, value] of text.matchAll(/\bfont-size\s*:\s*([^;{}\n]+)/g)) {
      for (const size of sizes(value)) if (size >= 8 && size <= 96) bump(fontSize, size);
    }
  }
  // Единичные значения чаще всего случайность: берём от двух упоминаний; если таких нет, то что есть.
  const pick = <T extends string | number>(map: Map<T, number>, limit: number) => {
    const repeated = top(map, limit, 2);
    return repeated.length > 0 ? repeated : top(map, Math.min(limit, 6), 1);
  };
  return {
    files: files.length,
    colors: pick(colors, 24),
    space: pick(space, 10).sort((a, b) => a.value - b.value),
    radius: pick(radius, 6).sort((a, b) => a.value - b.value),
    fontSize: pick(fontSize, 10).sort((a, b) => a.value - b.value),
  };
}

const dimension = (value: number) => ({ $value: { value, unit: 'px' } });

/** Найденные значения как файл токенов DTCG: `color.palette`, `space`, `radius`, `font.size`. */
export function extractedTree(found: ExtractedTokens): Json {
  const tree: Json = {};
  if (found.colors.length > 0) {
    tree.color = {
      $type: 'color',
      palette: Object.fromEntries(
        found.colors.map(({ value }) => [value.slice(1), { $value: colorFromHex(value) }])
      ),
    };
  }
  const scale = (list: { value: number }[]) =>
    Object.fromEntries(list.map(({ value }) => [String(value), dimension(value)]));
  if (found.space.length > 0) tree.space = { $type: 'dimension', ...scale(found.space) };
  if (found.radius.length > 0) tree.radius = { $type: 'dimension', ...scale(found.radius) };
  if (found.fontSize.length > 0) {
    tree.font = { size: { $type: 'dimension', ...scale(found.fontSize) } };
  }
  return tree;
}

/**
 * Записывает найденные значения в `tokens/extracted.json` и подключает папку к конфигу, если её там ещё нет.
 * Стартовый набор из `init` убирается: токены теперь свои.
 */
export async function createExtractedTokens(
  source: string | TokenbookConfig,
  paths: string[],
  cwd?: string
): Promise<{ tokens: number; found: ExtractedTokens }> {
  const file = configFile(source, cwd);
  const rootDir = dirname(file);
  const found = await extractFromCode(rootDir, paths);
  const tree = extractedTree(found);
  if (countTokens(tree) === 0)
    throw new Error('No colors, spacing or radii found in the code at these paths');
  const state = await readOnboarding(rootDir);
  await dropStarter(rootDir, state.created, []);
  await mkdir(join(rootDir, 'tokens'), { recursive: true });
  await writeFile(join(rootDir, 'tokens', 'extracted.json'), formatJson(tree, { expand: true }));
  const raw = JSON.parse(await readFile(file, 'utf8')) as Json;
  const next: Json = { ...raw, source: ['tokens/*.json'] };
  for (const key of ['themes', 'themeSurface', 'contrast']) delete next[key];
  const model = await buildModel(await loadConfig(next as unknown as TokenbookConfig, rootDir), {
    preview: true,
  });
  await writeAtomic(file, formatJson(next, { expand: true }));
  return { tokens: model.count, found };
}

/** Папки проекта, где вероятно лежит код. */
export async function codeFolders(rootDir: string): Promise<string[]> {
  const names = await readdir(rootDir).catch(() => [] as string[]);
  return ['src', 'app', 'components', 'lib', 'pages', 'styles'].filter((name) =>
    names.includes(name)
  );
}
