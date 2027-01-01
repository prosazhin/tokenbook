import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cache as cacheForRender } from 'react';
import { changelogFiles } from '../core/changelog.ts';
import { publishedModel } from '../core/context.ts';
import { buildModel } from '../core/load.ts';
import { pageFiles } from '../core/pages.ts';
import { ruleFiles } from '../core/rules.ts';
import { scanConfiguredUsage } from '../core/scan.ts';
import { loadConfig, readConfiguredProject, tokenSourceFiles } from '../core/token-sources.ts';
import type { Locale, TokenbookModel } from '../core/types.ts';
import type { CreateTokenbookOptions } from './index.tsx';

export function createModelReader(
  options: Pick<CreateTokenbookOptions, 'config' | 'cwd'>,
  { edit, development }: { edit: boolean; development: boolean }
) {
  const cache = new Map<string, Promise<TokenbookModel>>();
  const devCache = new Map<string, { revision: string; model: TokenbookModel }>();
  // Запросы dev читают и пишут модель по очереди, чтобы не увидеть часть многофайловой правки.
  let pendingEdit: Promise<unknown> = Promise.resolve();
  const inEditQueue = <T>(run: () => Promise<T>): Promise<T> => {
    const result = pendingEdit.then(run);
    pendingEdit = result.catch(() => undefined);
    return result;
  };

  /**
   * Модель на языке `locale` (по умолчанию — из конфига): от языка зависят названия разделов
   * по умолчанию и служебный текст. В dev проверяем набор файлов и их версии.
   */
  const readModel = (locale?: Locale) => {
    const key = locale ?? '';
    const load = () =>
      readConfiguredProject(options.config, options.cwd, async (config) => {
        const localized = locale ? { ...config, locale } : config;

        const revision = async () => {
          const { rootDir } = config;
          const files = await Promise.all([
            ...[config.source, ...Object.values(config.themes ?? {})].map((patterns) =>
              tokenSourceFiles(patterns, rootDir)
            ),
            pageFiles(config),
            edit || config.publish?.rules !== false
              ? ruleFiles(config).then((rules) => [...rules.values()])
              : [],
            edit || config.publish?.changelog !== false ? changelogFiles(config) : [],
            [config.brand?.logo?.trim(), config.brand?.logoDark?.trim()].flatMap((file) =>
              file && !/^(?:https?:\/\/|data:image\/)/.test(file) ? [resolve(rootDir, file)] : []
            ),
            Object.values(config.translations ?? {}).map((path) => resolve(rootDir, path)),
          ]);
          const versions = await Promise.all(
            [...new Set(files.flat())].sort().map(async (file) => {
              try {
                const info = await stat(file, { bigint: true });
                return [
                  file,
                  String(info.dev),
                  String(info.ino),
                  String(info.size),
                  String(info.mtimeNs),
                  String(info.ctimeNs),
                ];
              } catch (error) {
                return [file, (error as NodeJS.ErrnoException).code];
              }
            })
          );
          return createHash('sha256')
            .update(JSON.stringify([config, process.env.TOKENBOOK_MCP, versions]))
            .digest('hex');
        };
        const before = development ? await revision() : undefined;
        const saved = devCache.get(key);
        if (saved && saved.revision === before) return saved.model;
        const loaded = await buildModel(localized, { preview: edit, includeReferences: edit });
        // Убираем связи со скрытыми токенами до рендера страниц и сборки JSON карточек.
        const model = !edit && loaded.hiddenTokenGroups?.length ? publishedModel(loaded) : loaded;
        if (before && before === (await revision())) {
          if (edit) model.devRevision = before;
          devCache.set(key, { revision: before, model });
        }
        return model;
      });
    if (development) return load();
    const cached = cache.get(key);
    if (cached) return cached;
    const loading = load();
    cache.set(key, loading);
    void loading.catch(() => {
      if (cache.get(key) === loading) cache.delete(key);
    });
    return loading;
  };
  const getModel = cacheForRender((locale?: Locale) =>
    edit ? inEditQueue(() => readModel(locale)) : readModel(locale)
  );

  /** Отчёт сканера кода для проверки «Использование в коде»: только если в конфиге задан `usage`. */
  const getUsage = async (model: TokenbookModel) => {
    const config = await loadConfig(options.config, options.cwd);
    return scanConfiguredUsage(model, config).catch(() => null);
  };

  return {
    readModel,
    getModel,
    getUsage,
    inEditQueue,
    invalidate() {
      cache.clear();
      devCache.clear();
    },
  };
}
