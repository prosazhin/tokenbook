// Первый запуск (`tokenbook init`): человек проходит настройку в интерфейсе, по шагам.
// Здесь — то, что нужно этим шагам на сервере: метка «настройка не закончена», поиск токенов в проекте,
// выбор источника токенов, стартовый набор и токены, собранные из кода.

import { lstat, readFile, readdir, rmdir, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { glob, convertPathToPattern } from 'tinyglobby';
import { initFiles } from './init.ts';
import { formatJson } from './json-edit.ts';
import { isObject, type Json } from './json.ts';
import { buildModel } from './load.ts';
import { loadConfig, themeEntries } from './token-sources.ts';
import { colorFromHex, hasDollarValue, isLegacyToken } from './normalize.ts';
import {
  commitProjectFiles,
  projectTokenFiles,
  planProjectChange,
  snapshotProjectFile,
  verifyProjectFile,
  type ProjectFileSnapshot,
} from './project-files.ts';
import { withProjectLock } from './project-lock.ts';
import { outside } from './project-paths.ts';
import { fingerprint } from './project-recovery.ts';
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
  fingerprints?: Record<string, string>;
  /** Выбранные в мастере файлы тем, включая явный отказ от найденных тем. */
  themeFiles?: string[];
}

export async function readOnboarding(
  rootDir: string,
  includeFingerprints = false
): Promise<OnboardingState> {
  try {
    const json = JSON.parse(
      await readFile(join(rootDir, MARK), 'utf8')
    ) as Partial<OnboardingState>;
    // Пути из метки потом удаляются: берём только пути внутри папки проекта.
    const created = (Array.isArray(json.created) ? json.created : []).filter(
      (file) => typeof file === 'string' && !isAbsolute(file) && !file.split(/[\\/]/).includes('..')
    );
    return {
      pending: true,
      created,
      ...(Array.isArray(json.themeFiles) &&
      json.themeFiles.every((path) => typeof path === 'string')
        ? { themeFiles: json.themeFiles }
        : {}),
      ...(includeFingerprints ? { fingerprints: json.fingerprints } : {}),
    };
  } catch {
    return { pending: false, created: [] };
  }
}

export async function startOnboarding(
  rootDir: string,
  created: string[],
  generated?: Record<string, string>
): Promise<void> {
  await withProjectLock(rootDir, async () => {
    const fingerprints = Object.fromEntries(
      (
        await Promise.all(
          created
            .filter(
              (path) =>
                path.startsWith('tokens/') ||
                (path === 'rules/index.md' && generated?.[path] !== undefined)
            )
            .map(async (path) => {
              const change = await planProjectChange(
                join(rootDir, insideRoot(rootDir, path)),
                null
              );
              if (generated && change.before !== generated[path]) return [];
              return [[path, fingerprint(JSON.stringify([change.target, change.before]))] as const];
            })
        )
      ).flat()
    );
    await commitProjectFiles([
      await planProjectChange(
        join(rootDir, MARK),
        `${JSON.stringify({ created, fingerprints }, null, 2)}\n`
      ),
    ]);
  });
}

export async function finishOnboarding(rootDir: string): Promise<void> {
  await withProjectLock(rootDir, async () => {
    await commitProjectFiles([await planProjectChange(join(rootDir, MARK), null)]);
  });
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
  /** Файлы в соседней папке themes, отдельно от базовых токенов. */
  themes?: { name: string; file: string }[];
}

/** В произвольном JSON одного поля value недостаточно для распознавания Style Dictionary. */
function countLegacyTokens(group: Json, inheritedType = false): number {
  const typed = inheritedType || typeof (group.type ?? group.$type) === 'string';
  let count = 0;
  for (const [key, child] of Object.entries(group)) {
    if (key.startsWith('$') || !isObject(child)) continue;
    if (isLegacyToken(child)) {
      if (
        typed ||
        typeof (child.type ?? child.$type) === 'string' ||
        typeof child.comment === 'string'
      ) {
        count++;
      }
    } else {
      count += countLegacyTokens(child, typed);
    }
  }
  return count;
}

/** Число файлов и определений токенов по папкам, без раскрытия ссылок. */
export async function detectTokenFiles(rootDir: string): Promise<DetectedTokens[]> {
  // Стартовый набор, который создал `init`, — не «свои токены»: выбрав его, человек остался бы без токенов.
  const { fingerprints } = await readOnboarding(rootDir, true);
  const files = (await glob(['**/*.json'], { cwd: rootDir, ignore: IGNORE })).slice(
    0,
    MAX_JSON_FILES
  );
  const themes = new Map<string, NonNullable<DetectedTokens['themes']>>();
  const mixedThemeFolders = new Set<string>();
  const byFolder = new Map<string, { files: number; tokens: number }>();
  for (const file of files) {
    const path = resolve(rootDir, file);
    try {
      if ((await stat(path)).size > MAX_JSON_BYTES) continue;
      const text = await readFile(path, 'utf8');
      const known = fingerprints?.[file.split('\\').join('/')];
      if (known) {
        const { target, before } = await planProjectChange(path, null);
        if (before === text && known === fingerprint(JSON.stringify([target, text]))) continue;
      }
      const tree: unknown = JSON.parse(text);
      if (!isObject(tree)) continue;
      const count = hasDollarValue(tree) ? countTokens(tree) : countLegacyTokens(tree);
      const folder = dirname(file);
      const name = basename(file, '.json');
      if (
        basename(folder) === 'themes' &&
        (count || !Object.keys(tree).length) &&
        /^[\p{L}\p{N}_-]+$/u.test(name) &&
        name !== '__proto__'
      ) {
        const parent = dirname(folder);
        const list = themes.get(parent) ?? [];
        list.push({ name, file });
        themes.set(parent, list);
      } else if (count && basename(folder) === 'themes') {
        mixedThemeFolders.add(folder);
      }
      if (!count) continue;
      const entry = byFolder.get(folder) ?? { files: 0, tokens: 0 };
      byFolder.set(folder, { files: entry.files + 1, tokens: entry.tokens + count });
    } catch {
      // Не читается или не JSON: это не токены.
    }
  }
  for (const [folder, list] of themes) {
    if (!byFolder.has(folder)) continue;
    // Светлая тема идёт первой независимо от порядка обхода файлов.
    list.sort(
      (a, b) =>
        Number(b.name === 'light') - Number(a.name === 'light') || a.name.localeCompare(b.name)
    );
    const nested = folder === '.' ? 'themes' : folder + '/themes';
    if (!mixedThemeFolders.has(nested)) byFolder.delete(nested);
    // Порядок числовых имён должен совпадать с порядком после записи в конфиг.
    const entries = themeEntries({
      themes: Object.fromEntries(list.map(({ name, file }) => [name, [file]])),
    });
    themes.set(
      folder,
      entries.map(([name, [file]]) => ({ name, file }))
    );
  }
  return [...byFolder]
    .map(([folder, entry]) => ({
      pattern: folder === '.' ? '*.json' : `${folder}/*.json`,
      ...entry,
      ...(themes.has(folder) ? { themes: themes.get(folder) } : {}),
    }))
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 8);
}

// ─── Выбор источника ─────────────────────────────────────────────────────────

const insideRoot = (rootDir: string, pattern: string) => {
  const clean = pattern.trim();
  const rel = relative(rootDir, resolve(rootDir, clean));
  if (!clean || isAbsolute(clean) || outside(rel)) {
    throw new Error(`The path must be inside the project folder: ${pattern}`);
  }
  return clean;
};

/** Проверяет модель с будущими файлами и конфигом, затем сохраняет проверенное состояние. */
async function saveOnboardingFiles(
  snapshot: ProjectFileSnapshot,
  next: Json,
  plan: Map<string, string | null>,
  state: OnboardingState
) {
  const { file } = snapshot;
  const rootDir = dirname(file);
  const planned = await Promise.all(
    [...plan].map(([file, after]) => planProjectChange(file, after))
  );
  const fingerprints = { ...state.fingerprints };
  const created = new Set(state.created);
  const changes: typeof planned = [];
  for (const change of planned) {
    const { file, target, before, after } = change;
    const path = relative(rootDir, file).split('\\').join('/');
    const unchanged = fingerprints[path] === fingerprint(JSON.stringify([target, before]));
    if (before !== null && before !== after && !unchanged) {
      if (after !== null) {
        throw new Error(`${path} already exists and is not an unchanged starter file`);
      }
      // Когда файл изменили, он остаётся на диске и больше не считается стартовым.
    } else {
      changes.push(change);
    }
    if (after === null) {
      created.delete(path);
      delete fingerprints[path];
    } else if (before === null || unchanged) {
      created.add(path);
      fingerprints[path] = fingerprint(JSON.stringify([target, after]));
    }
  }
  if (state.pending) {
    changes.push(
      await planProjectChange(
        join(rootDir, MARK),
        `${JSON.stringify({ created: [...created], fingerprints, themeFiles: state.themeFiles }, null, 2)}\n`
      )
    );
  }
  const after = formatJson(next, { expand: true }) + '\n';
  const config = await loadConfig(file, dirname(file), async () => after);
  const projected = await projectTokenFiles(changes);
  const model = await buildModel(config, {
    preview: true,
    resolveTokenFiles: projected.resolveTokenFiles,
    readTokenFile: projected.readTokenFile,
  });
  if (model.count === 0) throw new Error('No tokens found at these paths');
  await commitProjectFiles([...changes, { ...snapshot, after }], {
    verifyBefore: async () => {
      await verifyProjectFile(snapshot);
      await projected.verify(config, false);
    },
    verifyAfter: async () => {
      await projected.verify(config, true);
      await verifyProjectFile(snapshot, after);
    },
  });
  return model.count;
}

/**
 * Свои токены из проекта: `source` конфига заменяется на выбранные пути. Сначала пути проверяются чтением
 * файлов и сборкой модели; при ошибке конфиг остаётся как был. Стартовый набор из `init` убирается.
 */
export async function connectExistingTokens(
  source: string | TokenbookConfig,
  patterns: string[],
  cwd?: string,
  themeFiles?: string[]
): Promise<{ tokens: number }> {
  const file = configFile(source, cwd);
  const rootDir = dirname(file);
  return withProjectLock(rootDir, async () => {
    const clean = patterns.map((pattern) => insideRoot(rootDir, pattern));
    if (clean.length === 0) throw new Error('Choose at least one path with tokens');
    const snapshot = await snapshotProjectFile(file);
    const raw = JSON.parse(snapshot.before) as Json;
    const state = await readOnboarding(rootDir, true);
    const starter = state.created.some((item) => item.startsWith('tokens/'));
    const next: Json = { ...raw, source: clean };
    if (starter || (themeFiles !== undefined && (themeFiles.length || state.themeFiles?.length))) {
      // Сверяем и имена, и группировку файлов до удаления стартовых настроек.
      const previous = starter
        ? state.created.filter((path) => path.startsWith('tokens/themes/'))
        : (state.themeFiles ?? []);
      const expected = Object.fromEntries(
        previous.map((path) => [basename(path, '.json'), [path]])
      );
      if (JSON.stringify(raw.themes ?? {}) !== JSON.stringify(expected))
        throw new Error('Themes are already configured. Review them in Settings.');
    }
    if (starter) {
      // Темы и пары контраста принадлежали стартовому набору: к чужим токенам они не подходят.
      delete next.themes;
      delete next.themeSurface;
      delete next.contrast;
    }
    if (themeFiles !== undefined) {
      const selected = new Set(themeFiles);
      const candidates =
        selected.size && clean.length === 1
          ? (await detectTokenFiles(rootDir)).find(({ pattern }) => pattern === clean[0])?.themes
          : [];
      const themes = candidates?.filter(({ file }) => selected.has(file)) ?? [];
      if (themes.length !== selected.size)
        throw new Error('Theme files changed. Check the selection.');
      if (themes.length || state.themeFiles?.length) {
        if (themes.length) {
          next.themes = Object.fromEntries(themes.map(({ name, file }) => [name, [file]]));
        } else delete next.themes;
      }
      state.themeFiles = themes.map(({ file }) => file);
    }
    const matches = await glob(clean, { cwd: rootDir });
    const disposable = await Promise.all(
      matches.map(async (file) => {
        const path = file.split('\\').join('/');
        const known = state.fingerprints?.[path];
        if (!known) return false;
        const { target, before } = await planProjectChange(join(rootDir, path), null);
        return known === fingerprint(JSON.stringify([target, before]));
      })
    );
    if (disposable.length > 0 && disposable.every(Boolean)) {
      throw new Error('No tokens of your own at these paths: only the starter set');
    }
    const plan = new Map(
      state.created
        .filter(
          (path) =>
            path === 'rules/index.md' || (path.startsWith('tokens/') && !clean.includes(path))
        )
        .map((path) => [join(rootDir, path), null])
    );
    return { tokens: await saveOnboardingFiles(snapshot, next, plan, state) };
  });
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
  return withProjectLock(rootDir, async () => {
    const files = initFiles({
      title: 'x',
      locale: options.locale,
      color: options.color,
      dark: options.dark,
      tokens: 'starter',
    });
    const config = JSON.parse(files['tokenbook.config.json']) as Json;
    const snapshot = await snapshotProjectFile(file);
    const raw = JSON.parse(snapshot.before) as Json;
    const next: Json = { ...raw, source: config.source };
    for (const key of ['themes', 'themeSurface', 'contrast']) {
      if (key in config) next[key] = config[key];
      else delete next[key];
    }
    // Поверх пишем только файлы, которые создал `init`: свой `tokens/base.json` стартовым набором не затираем.
    const state = await readOnboarding(rootDir, true);
    delete state.themeFiles;
    const paths = Object.keys(files).filter((path) => path.startsWith('tokens/'));
    for (const path of paths) {
      const exists = await lstat(join(rootDir, path)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (exists && !state.created.includes(path)) {
        throw new Error(
          `${path} already exists and is not a starter file: move or remove it first`
        );
      }
    }
    const plan = new Map<string, string | null>();
    if (!options.dark) {
      for (const path of state.created) {
        if (path.startsWith('tokens/themes/')) plan.set(join(rootDir, path), null);
      }
    }
    for (const path of paths) plan.set(join(rootDir, path), files[path]);
    const rule = join(rootDir, 'rules/index.md');
    if (
      state.pending &&
      !(await lstat(rule).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      }))
    )
      plan.set(rule, files['rules/index.md']);
    const tokens = await saveOnboardingFiles(snapshot, next, plan, state);
    if (!options.dark) await rmdir(join(rootDir, 'tokens', 'themes')).catch(() => {});
    return { tokens };
  });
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
  const patterns = await Promise.all(
    paths.map(async (path) => {
      const clean = insideRoot(rootDir, path).replace(/\/+$/, '');
      const info = await stat(resolve(rootDir, clean)).catch(() => null);
      if (!info) return extname(clean) ? clean : `${clean}/**/*.{${CODE_EXTENSIONS}}`;
      const literal = convertPathToPattern(clean);
      return info.isDirectory() ? `${literal}/**/*.{${CODE_EXTENSIONS}}` : literal;
    })
  );
  const files = await glob(patterns, {
    cwd: rootDir,
    ignore: IGNORE.filter((item) => !item.endsWith('.json')).concat('**/*.min.*'),
  });
  const colors = new Map<string, number>();
  const space = new Map<number, number>();
  const radius = new Map<number, number>();
  const fontSize = new Map<number, number>();
  const bump = <T>(map: Map<T, number>, key: T) => map.set(key, (map.get(key) ?? 0) + 1);

  let read = 0;
  for (const file of files.slice(0, 2000)) {
    let text: string;
    try {
      text = await readFile(join(rootDir, file), 'utf8');
      read++;
    } catch {
      continue;
    }
    for (const match of text.matchAll(
      /(?<![\w&/])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi
    )) {
      // Якорь ссылки (`href="#add"`) — не цвет.
      if (NOT_A_COLOR.test(text.slice(Math.max(0, match.index - 40), match.index))) continue;
      const color = colorFromHex(match[0]);
      if (color) {
        const alpha =
          typeof color.alpha === 'number'
            ? Math.round(color.alpha * 255)
                .toString(16)
                .padStart(2, '0')
            : '';
        bump(colors, String(color.hex) + alpha);
      }
    }
    for (const [, value] of text.matchAll(
      /\b(?:padding|margin|gap|row-gap|column-gap)[\w-]*\s*:\s*([^;{},\n]+)/g
    )) {
      for (const size of sizes(value)) if (size > 0 && size <= 128) bump(space, size);
    }
    for (const [, value] of text.matchAll(/\bborder[\w-]*radius\s*:\s*([^;{},\n]+)/gi)) {
      for (const size of sizes(value)) if (size > 0 && size < 100) bump(radius, size);
    }
    for (const [, value] of text.matchAll(/\bfont-?size\s*:\s*([^;{},\n]+)/gi)) {
      for (const size of sizes(value)) if (size >= 8 && size <= 96) bump(fontSize, size);
    }
  }
  // Единичные значения чаще всего случайность: берём от двух упоминаний; если таких нет, то что есть.
  const pick = <T extends string | number>(map: Map<T, number>, limit: number) => {
    const repeated = top(map, limit, 2);
    return repeated.length > 0 ? repeated : top(map, Math.min(limit, 6), 1);
  };
  return {
    files: read,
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
  return withProjectLock(rootDir, async () => {
    const state = await readOnboarding(rootDir, true);
    const snapshot = await snapshotProjectFile(file);
    const raw = JSON.parse(snapshot.before) as Json;
    const next: Json = { ...raw, source: ['tokens/*.json'] };
    for (const key of ['themes', 'themeSurface', 'contrast']) delete next[key];
    delete state.themeFiles;
    const plan = new Map<string, string | null>(
      state.created
        .filter((path) => path.startsWith('tokens/') || path === 'rules/index.md')
        .map((path) => [join(rootDir, path), null])
    );
    plan.set(join(rootDir, 'tokens', 'extracted.json'), formatJson(tree, { expand: true }) + '\n');
    return { tokens: await saveOnboardingFiles(snapshot, next, plan, state), found };
  });
}

/** Папки проекта, где вероятно лежит код. */
export async function codeFolders(rootDir: string): Promise<string[]> {
  const names = await readdir(rootDir).catch(() => [] as string[]);
  return ['src', 'app', 'components', 'lib', 'pages', 'styles'].filter((name) =>
    names.includes(name)
  );
}
