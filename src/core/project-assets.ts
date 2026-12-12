import { constants } from 'node:fs';
import { access, lstat } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  planSettings,
  configFile,
  settingsFromConfig,
  SettingsRevisionError,
  type Settings,
} from './settings.ts';
import { cleanTranslations } from '../i18n-custom.ts';
import { LOGO_MAX_BYTES, LOGO_TYPES } from './brand.ts';
import { contextFiles, enabledContextFiles, type ContextFile } from './context.ts';
import { generateFile, GENERATE_FILES } from './css.ts';
import { CONTEXT_FILES } from './features.ts';
import { fingerprint } from './project-recovery.ts';
import { buildModel } from './load.ts';
import { commitProjectFiles, physicalDirectory, planProjectChange } from './project-files.ts';
import { projectRoot, withProjectLock } from './project-lock.ts';
import { insideRoot, outside, relativePath } from './project-paths.ts';
import { loadConfig } from './token-sources.ts';
import { checkLocaleCode, coverage, localeTemplate, readTranslation } from './translations.ts';
import type { ResolvedConfig, TokenbookConfig } from './types.ts';

// ─── Файлы контекста ─────────────────────────────────────────────────────────

export interface ContextWrite {
  /** Папка относительно папки конфига. */
  dir: string;
  files: { file: ContextFile; bytes: number; changed: boolean }[];
}

/**
 * Пишет llms.txt, llms-full.txt, tokens.md и tokens.json на диск — как `tokenbook context`:
 * в `out`, в `context.dir` или в `output` конфига. Берётся то, что публикуется (`publish`, скрытые разделы).
 */
export async function writeContext(
  source: string | TokenbookConfig,
  {
    out,
    cwd,
    automatic,
    saveDir,
    expectedDir,
  }: {
    out?: string;
    cwd?: string;
    automatic?: boolean;
    saveDir?: string;
    expectedDir?: string;
  } = {}
): Promise<ContextWrite> {
  const initial = await loadConfig(source, cwd);
  // Папка копий из «Настроек» (`context.dir`) — только внутри проекта, как пути файлов стилей.
  // `out` (флаг CLI) и `output` (папка сборки) задаёт сам автор, их не ограничиваем.
  const output = async (config: ResolvedConfig) => {
    if (out) return resolve(out);
    const path = config.context?.dir?.trim();
    if (!path) return resolve(config.rootDir, config.output || 'tokenbook-static');
    const dir = insideRoot(config.rootDir, path);
    const [root, target] = await Promise.all([
      physicalDirectory(config.rootDir),
      physicalDirectory(dir),
    ]);
    if (outside(relative(root, target))) {
      throw new Error(`The path must be inside the config folder: ${path}`);
    }
    return dir;
  };
  const initialDir = saveDir === undefined ? await output(initial) : initial.rootDir;
  const owner = await access(join(initial.rootDir, '.tokenbook'), constants.W_OK)
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return access(initial.rootDir, constants.W_OK);
    })
    .then(
      () => initial.rootDir,
      (error: NodeJS.ErrnoException) => {
        if (!['EACCES', 'EPERM', 'EROFS'].includes(error.code ?? '')) throw error;
        return initialDir;
      }
    );
  return withProjectLock(owner, async () => {
    const plan =
      saveDir === undefined
        ? undefined
        : await planSettings(
            configFile(source, cwd),
            { contextDir: saveDir },
            expectedDir === undefined ? undefined : { contextDir: expectedDir }
          );
    const config = plan?.next ?? (await loadConfig(source, cwd));
    if (!plan && expectedDir !== undefined && (config.context?.dir ?? '') !== expectedDir)
      throw new SettingsRevisionError();
    const dir = await output(config);
    if (owner !== initial.rootDir && dir !== initialDir) {
      throw new Error('The output folder changed while saving. Try again.');
    }
    const model = await buildModel(config);
    const contents = contextFiles(model, { baseUrl: (config.basePath ?? '').replace(/\/+$/, '') });
    const enabled = enabledContextFiles(model);
    const within = !out && config.context?.dir?.trim() ? config.rootDir : undefined;
    const changes = await Promise.all(
      enabled.map((file) => planProjectChange(join(dir, file), contents[file], within))
    );
    // Сверяем копии с последней записью до обновления или удаления отключённых файлов.
    if (
      !out ||
      dir === resolve(config.rootDir, config.output || 'tokenbook-static') ||
      (config.context?.dir && dir === resolve(config.rootDir, config.context.dir))
    ) {
      const marker = await planProjectChange<string>(join(dir, '.tokenbook-context'), '', within);
      const prefix = 'tokenbook context\n';
      if (
        marker.before !== null &&
        (typeof marker.before !== 'string' || !marker.before.startsWith(prefix))
      ) {
        throw new Error(`Unexpected file: ${marker.file}`);
      }
      let previous: Record<string, string> = {};
      if (typeof marker.before === 'string') {
        try {
          previous = JSON.parse(marker.before.slice(prefix.length));
        } catch {
          throw new Error(`Unexpected file: ${marker.file}`);
        }
        if (
          !previous ||
          typeof previous !== 'object' ||
          Array.isArray(previous) ||
          Object.entries(previous).some(
            ([name, hash]) =>
              !CONTEXT_FILES.some((file) => file === name) ||
              typeof hash !== 'string' ||
              !/^[a-f0-9]{64}$/.test(hash)
          )
        ) {
          throw new Error(`Unexpected file: ${marker.file}`);
        }
      }
      for (const [index, change] of changes.entries()) {
        const name = enabled[index];
        if (
          automatic &&
          change.before !== null &&
          change.before !== change.after &&
          !(typeof change.before === 'string' && previous[name] === fingerprint(change.before))
        ) {
          throw new Error(
            `Cannot update ${change.file}. Choose another folder or regenerate the copies manually.`
          );
        }
      }
      for (const name of CONTEXT_FILES) {
        if (enabled.includes(name) || !previous[name]) continue;
        const change = await planProjectChange<string>(join(dir, name), null, within);
        if (typeof change.before === 'string' && fingerprint(change.before) === previous[name])
          changes.push(change);
      }
      marker.after =
        enabled.length ||
        (marker.before !== null &&
          (await lstat(join(dir, '.tokenbook-site')).catch(() => null))?.isFile())
          ? prefix +
            JSON.stringify(
              Object.fromEntries(enabled.map((name) => [name, fingerprint(contents[name])]))
            )
          : null;
      changes.push(marker);
    }
    await commitProjectFiles(changes, {
      verifyBefore: plan?.verifyBefore,
      verifyAfter: plan?.verifyAfter,
      protect: {
        configChange: plan?.change,
        config,
        configFile: typeof source === 'string' ? resolve(cwd ?? process.cwd(), source) : undefined,
      },
    });
    return {
      dir: relativePath(config.rootDir, dir) || '.',
      files: enabled.map((file, index) => ({
        file,
        bytes: Buffer.byteLength(contents[file]),
        changed: changes[index].before !== contents[file],
      })),
    };
  });
}

// ─── Файлы стилей и логотип ──────────────────────────────────────────────────

export interface GenerateWrite {
  files: { format: string; path: string; bytes: number; changed: boolean }[];
  /** Файлы, которые уже были и остались как есть (`keepExisting`). */
  kept: string[];
}

/**
 * Пишет на диск файлы стилей, у которых в настройках задан путь (`generate[].path`).
 * `keepExisting` — для первого запуска: файл, который уже есть в проекте, не перезаписывается.
 */
export async function writeGenerated(
  source: string | TokenbookConfig,
  cwd?: string,
  {
    keepExisting = false,
    saveItems,
    expectedItems,
  }: {
    keepExisting?: boolean;
    saveItems?: Settings['generate'];
    expectedItems?: Settings['generate'];
  } = {}
): Promise<GenerateWrite> {
  return withProjectLock(projectRoot(source, cwd), async () => {
    const plan =
      saveItems === undefined
        ? undefined
        : await planSettings(
            configFile(source, cwd),
            { generate: saveItems },
            expectedItems === undefined ? undefined : { generate: expectedItems }
          );
    const config = plan?.next ?? (await loadConfig(source, cwd));
    if (
      !plan &&
      expectedItems !== undefined &&
      !isDeepStrictEqual(settingsFromConfig(config).generate, expectedItems)
    )
      throw new SettingsRevisionError();
    const model = await buildModel(config);
    const files: GenerateWrite['files'] = [];
    const kept: string[] = [];
    const changes: Awaited<ReturnType<typeof planProjectChange>>[] = [];
    for (const item of model.generate) {
      if (!item.path?.trim()) continue;
      const path = item.path.trim();
      // Папка вместо файла (`src/styles/`) — имя файла по умолчанию для формата.
      const target = insideRoot(
        config.rootDir,
        /[\\/]$/.test(path) ? join(path, GENERATE_FILES[item.format]) : path
      );
      const outputPath = relativePath(config.rootDir, target);
      if (
        keepExisting &&
        (await lstat(target).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
        }))
      ) {
        kept.push(outputPath);
        continue;
      }
      const content = generateFile(model, item.format);
      const change = await planProjectChange(target, content, config.rootDir);
      if (keepExisting && change.before !== null) {
        kept.push(outputPath);
        continue;
      }
      change.skipExisting = keepExisting;
      changes.push(change);
      files.push({
        format: item.format,
        path: outputPath,
        bytes: Buffer.byteLength(content),
        changed: change.before !== content,
      });
    }
    if (files.length === 0 && kept.length === 0) {
      throw new Error('No file has a path: set it in Settings → Pages');
    }
    const result = await commitProjectFiles(changes, {
      verifyBefore: plan?.verifyBefore,
      verifyAfter: plan?.verifyAfter,
      protect: {
        configChange: plan?.change,
        config,
        configFile: typeof source === 'string' ? resolve(cwd ?? process.cwd(), source) : undefined,
      },
    });
    const skipped = new Set(result.skipped.map((file) => relativePath(config.rootDir, file)));
    kept.push(...skipped);
    return { files: files.filter(({ path }) => !skipped.has(path)), kept };
  });
}

/** Сохраняет загруженный логотип рядом с конфигом; путь вернётся в форму, а в конфиг попадёт при «Сохранить». */
export async function saveLogo(
  source: string | TokenbookConfig,
  input: { variant: 'light' | 'dark'; name: string; data: string },
  cwd?: string
): Promise<{ path: string }> {
  const ext = extname(input.name).toLowerCase();
  if (!LOGO_TYPES[ext]) throw new Error('Logo must be svg, png, jpg, webp or gif');
  const bytes = Buffer.from(input.data, 'base64');
  if (bytes.length === 0) throw new Error('The file is empty');
  if (bytes.length > LOGO_MAX_BYTES) {
    throw new Error(`The logo is larger than ${LOGO_MAX_BYTES / 1024} KB`);
  }
  const path = `tokenbook-logo${input.variant === 'dark' ? '-dark' : ''}${ext}`;
  return withProjectLock(projectRoot(source, cwd), async () => {
    const config = await loadConfig(source, cwd);
    const file = insideRoot(config.rootDir, path);
    const change = await planProjectChange(file, bytes, config.rootDir);
    await commitProjectFiles([change], {
      protect: {
        config: { ...config, brand: undefined },
        configFile: typeof source === 'string' ? resolve(cwd ?? process.cwd(), source) : undefined,
      },
    });
    return { path };
  });
}

// ─── Свои языки ──────────────────────────────────────────────────────────────

export interface TranslationData {
  /** Все строки английского интерфейса: ключ → текст. */
  template: Record<string, string>;
  /** Что уже переведено для языка `code`; пусто, если языка ещё нет. */
  translation: Record<string, string>;
}

/** Шаблон перевода и текущий файл языка (если он подключён) — для скачивания и дополнения. */
export async function readTranslationData(
  source: string | TokenbookConfig,
  code: string,
  cwd?: string
): Promise<TranslationData> {
  const config = await loadConfig(source, cwd);
  const template = localeTemplate();
  const path = config.translations?.[code];
  const translation: Record<string, string> = path
    ? await readTranslation(insideRoot(config.rootDir, path), template).catch(() => ({}))
    : {};
  return { template, translation };
}

/**
 * Сохраняет перевод языка `code` в `locales/<code>.json` рядом с конфигом. Переданные строки
 * добавляются к уже переведённым; лишние ключи отбрасываются. В конфиг путь попадёт при «Сохранить».
 */
export async function saveTranslation(
  source: string | TokenbookConfig,
  input: { code: string; strings: unknown },
  cwd?: string
): Promise<{ path: string; done: number; total: number }> {
  checkLocaleCode(input.code);
  const template = localeTemplate();
  const fresh = cleanTranslations(input.strings, template);
  if (Object.keys(fresh).length === 0) {
    throw new Error('The file has no strings from the template: use the downloaded file as a base');
  }
  return withProjectLock(projectRoot(source, cwd), async () => {
    const config = await loadConfig(source, cwd);
    const { [input.code]: configured, ...translations } = config.translations ?? {};
    const path = configured ?? `locales/${input.code}.json`;
    const file = insideRoot(config.rootDir, path);
    const change = await planProjectChange(file, '', config.rootDir);
    if (change.before !== null && typeof change.before !== 'string') {
      throw new Error(`Cannot read the translation ${file}: the file link has no target`);
    }
    const before =
      change.before === null ? {} : await readTranslation(file, template, change.before);
    const merged = Object.fromEntries(
      Object.keys(template)
        .filter((key) => key in before || key in fresh)
        .map((key) => [key, fresh[key] ?? before[key]])
    );
    await commitProjectFiles([{ ...change, after: `${JSON.stringify(merged, null, 2)}\n` }], {
      protect: {
        config: { ...config, translations },
        configFile: typeof source === 'string' ? resolve(cwd ?? process.cwd(), source) : undefined,
      },
    });
    return { path, ...coverage(merged, template) };
  });
}
