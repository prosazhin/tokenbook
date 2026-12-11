import { constants } from 'node:fs';
import { access, lstat } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { cleanTranslations } from '../i18n-custom.ts';
import { LOGO_MAX_BYTES, LOGO_TYPES } from './brand.ts';
import { contextFiles, enabledContextFiles, type ContextFile } from './context.ts';
import { generateFile, GENERATE_FILES } from './css.ts';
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
  { out, cwd }: { out?: string; cwd?: string } = {}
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
  const initialDir = await output(initial);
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
    const config = await loadConfig(source, cwd);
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
    await commitProjectFiles(changes, {
      protect: {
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
  { keepExisting = false }: { keepExisting?: boolean } = {}
): Promise<GenerateWrite> {
  return withProjectLock(projectRoot(source, cwd), async () => {
    const config = await loadConfig(source, cwd);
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
      protect: {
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
