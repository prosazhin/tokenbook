import { assistant } from '../core/assistant.ts';
import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { glob, convertPathToPattern } from 'tinyglobby';
import { USAGE_IGNORE, USAGE_EXTENSIONS } from '../core/scan.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { impactView } from '../core/impact-view.ts';
import {
  createToken,
  deleteToken,
  readRule,
  readToken,
  tokenCreateOptions,
  RuleRevisionError,
  MissingTokenError,
  TokenRevisionError,
  updateToken,
  writeRule,
} from '../core/edit.ts';
import { TokenInputError } from '../core/token-input.ts';
import { TokenReferenceError } from '../core/token-document.ts';
import {
  connectExistingTokens,
  createExtractedTokens,
  createStarterTokens,
  extractFromCode,
  finishOnboarding,
} from '../core/onboarding.ts';
import { figmaStatus, runImport, saveFigma, type ImportRequest } from '../core/import.ts';
import {
  readTranslationData,
  saveLogo,
  saveTranslation,
  writeContext,
  writeGenerated,
} from '../core/project-assets.ts';
import {
  patchSettings,
  SettingsRevisionError,
  writeSettings,
  type Settings,
} from '../core/settings.ts';
import { loadConfig } from '../core/token-sources.ts';
import { modelTokens } from '../core/tree.ts';
import type { CreateTokenbookOptions } from './index.tsx';
import type { createModelReader } from './model.ts';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Запрещает запросы редактора: не в режиме edit, не с localhost, с чужой страницы или без заголовка. */
function editGuard(request: Request, enabled: boolean, write = false) {
  if (!enabled) return Response.json({ error: 'Edit mode is off' }, { status: 404 });
  const host = (request.headers.get('host') ?? '').replace(/:\d+$/, '');
  const origin = request.headers.get('origin');
  const sameOrigin = !origin || origin.replace(/^[a-z]+:\/\//, '') === request.headers.get('host');
  const marked = !write || request.headers.get('x-tokenbook-edit') === '1';
  if (!LOCAL_HOSTS.has(host) || !sameOrigin || !marked) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }
  return null;
}

/** После этих правок обновляем копии файлов контекста на диске. */
const SYNC_ACTIONS = new Set([
  'ai-apply',
  'ai-undo',
  'rule',
  'token',
  'token-create',
  'token-delete',
  'settings',
  'settings-patch',
  'onboarding-source',
  'onboarding-starter',
  'onboarding-extract',
]);

export function createEditRoute(
  options: Pick<CreateTokenbookOptions, 'config' | 'cwd'>,
  edit: boolean,
  { readModel, inEditQueue, invalidate }: ReturnType<typeof createModelReader>
) {
  /**
   * Route handler режима правки (`app/tokenbook-api/files/route.js`). Работает только в dev,
   * только с localhost и только с тем, что известно конфигу (токены, темы, правила, конфиг).
   * GET: `?rule=` — правило, `?token=` — значения токена для редактора.
   * POST: `{ action, … }`: `rule`, `token`, `settings`, `context` и другие.
   */
  const text = (value: unknown, name: string) => {
    if (typeof value !== 'string') throw new Error(`${name} is required`);
    return value;
  };
  /** Тип токена из модели: от него зависит, как значение читается из поля ввода. */
  const typeOf = async (id: string, updating = false) => {
    const found = modelTokens(await readModel()).find(({ token }) => token.id === id);
    if (!found) {
      if (updating) throw new TokenRevisionError();
      throw new MissingTokenError(`Unknown token: ${id}`);
    }
    return found.token.type;
  };
  const rootDirOf = async () => (await loadConfig(options.config, options.cwd)).rootDir;

  return {
    async GET(request: Request) {
      const denied = editGuard(request, edit);
      if (denied) return denied;
      const params = new URL(request.url).searchParams;
      return inEditQueue(async () => {
        try {
          let ref = params.has('revision') ? params.get('base') : params.get('impact');
          if (
            ref !== null &&
            (!/^[\p{L}\p{N}_][\p{L}\p{N}_.\/~^@-]{0,199}$/u.test(ref) || ref.includes('..'))
          ) {
            if (!params.has('revision')) return Response.json({ error: 'base' }, { status: 400 });
            ref = null;
          }
          if (params.has('revision')) {
            if (request.headers.get('x-tokenbook-edit') !== '1')
              return Response.json({ error: 'Forbidden' }, { status: 403 });
            try {
              const model = await readModel();
              if (!model.devRevision) return Response.json({ pending: true });
              // Код влияет только на локальный отчёт. Не пересобираем каталог при правке CSS.
              let usageRevision: string | undefined;
              if (params.has('git')) {
                const config = await loadConfig(options.config, options.cwd);
                if (config.usage?.length) {
                  const hash = createHash('sha256');
                  for (const path of config.usage) {
                    const info = await stat(resolve(config.rootDir, path)).catch(() => null);
                    if (!info) {
                      hash.update(JSON.stringify([path, null]));
                      continue;
                    }
                    const files = info.isDirectory()
                      ? await glob(
                          convertPathToPattern(path).replace(/\/+$/, '') +
                            '/**/*.{' +
                            USAGE_EXTENSIONS +
                            '}',
                          {
                            cwd: config.rootDir,
                            absolute: true,
                            ignore: USAGE_IGNORE,
                            followSymbolicLinks: false,
                          }
                        )
                      : [resolve(config.rootDir, path)];
                    files.sort();
                    for (let i = 0; i < files.length; i += 64) {
                      const versions = await Promise.all(
                        files.slice(i, i + 64).map(async (file) => {
                          const meta = await stat(file, { bigint: true }).catch(() => null);
                          return [
                            file,
                            String(meta?.mtimeNs),
                            String(meta?.ctimeNs),
                            String(meta?.size),
                          ];
                        })
                      );
                      hash.update(JSON.stringify(versions));
                    }
                  }
                  usageRevision = hash.digest('hex');
                }
              }
              const head = params.has('git')
                ? await promisify(execFile)(
                    'git',
                    ref && ref !== 'HEAD'
                      ? ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}']
                      : ['rev-parse', 'HEAD', '--symbolic-full-name', 'HEAD'],
                    { cwd: await rootDirOf() }
                  ).then(
                    (r) => r.stdout.trim(),
                    () => null
                  )
                : undefined;
              return Response.json(
                { revision: model.devRevision, head, usageRevision },
                { headers: { 'cache-control': 'no-store' } }
              );
            } catch {
              return Response.json({ pending: true }, { headers: { 'cache-control': 'no-store' } });
            }
          }
          if (ref !== null) {
            if (request.headers.get('x-tokenbook-edit') !== '1')
              return Response.json({ error: 'Forbidden' }, { status: 403 });
            if (typeof options.config !== 'string')
              return Response.json({ error: 'config' }, { status: 400 });
            try {
              const model = await readModel();
              const result = await impactView(
                resolve(options.cwd ?? process.cwd(), options.config),
                ref,
                true,
                model
              );
              return Response.json(result, {
                headers: {
                  'Cache-Control': 'no-store',
                  'x-tokenbook-revision': model.devRevision ?? '',
                },
              });
            } catch (error) {
              const message = (error as Error).message;
              return Response.json(
                {
                  error: message.startsWith('Not a git')
                    ? 'git'
                    : message.startsWith('git archive') || message.includes('does not exist at')
                      ? 'base'
                      : 'compare',
                },
                { status: 400 }
              );
            }
          }
          if (params.has('token-create')) {
            return Response.json(await tokenCreateOptions(options.config, options.cwd));
          }
          if (params.has('rule')) {
            return Response.json(await readRule(options.config, params.get('rule')!, options.cwd));
          }
          if (params.has('translation')) {
            return Response.json(
              await readTranslationData(options.config, params.get('translation')!, options.cwd)
            );
          }
          if (params.has('token')) {
            const id = params.get('token')!;
            return Response.json(
              await readToken(options.config, id, await typeOf(id), options.cwd)
            );
          }
          return Response.json({ error: 'Unknown request' }, { status: 400 });
        } catch (error) {
          return Response.json(
            { error: (error as Error).message },
            { status: params.has('token') && !(error instanceof MissingTokenError) ? 503 : 404 }
          );
        }
      });
    },
    async POST(request: Request) {
      const denied = editGuard(request, edit, true);
      if (denied) return denied;
      try {
        const body = (await request.json()) as Record<string, unknown>;
        const runAI = async (network: boolean) => {
          try {
            return await assistant(
              await rootDirOf(),
              typeof options.config === 'string'
                ? resolve(options.cwd ?? process.cwd(), options.config)
                : undefined,
              body,
              network ? () => inEditQueue(() => readModel()) : () => readModel(),
              request.signal
            );
          } catch {
            return Response.json(
              {
                error: network
                  ? 'provider'
                  : body.action === 'ai-apply' || body.action === 'ai-undo'
                    ? 'changed'
                    : 'invalid',
              },
              { status: 400 }
            );
          }
        };
        // Не задерживаем сохранение и слежение за файлами, пока отвечает провайдер.
        if (body.action === 'ai-models' || body.action === 'ai-chat') return runAI(true);
        if (['ai-status', 'ai-select', 'ai-review'].includes(String(body.action)))
          return inEditQueue(() => runAI(false));
        return await inEditQueue(async () => {
          let sync = SYNC_ACTIONS.has(String(body.action));
          const result = await (async () => {
            switch (body.action) {
              case 'ai-apply':
              case 'ai-undo':
                return runAI(false);
              case 'rule': {
                const expected = body.expected;
                if (
                  !expected ||
                  typeof expected !== 'object' ||
                  !('exists' in expected) ||
                  typeof expected.exists !== 'boolean'
                ) {
                  return Response.json({ error: 'The original rule is required' }, { status: 400 });
                }
                return Response.json({
                  ok: true,
                  ...(await writeRule(
                    options.config,
                    text(body.key, 'key'),
                    text(body.content, 'content'),
                    options.cwd,
                    {
                      exists: expected.exists,
                      file: text('file' in expected ? expected.file : undefined, 'file'),
                      content: text(
                        'content' in expected ? expected.content : undefined,
                        'content'
                      ),
                    }
                  )),
                });
              }
              case 'token': {
                const id = text(body.id, 'id');
                const revision = text(body.revision, 'revision');
                const saved = await updateToken(
                  options.config,
                  id,
                  await typeOf(id, true),
                  {
                    revision,
                    name: body.name as string | undefined,
                    values: body.values as Record<string, string> | undefined,
                    description: body.description as string | null | undefined,
                    deprecated: body.deprecated as string | boolean | null | undefined,
                  },
                  options.cwd
                );
                return Response.json({ ok: true, id: saved.id });
              }
              case 'token-create':
                return Response.json({
                  ok: true,
                  ...(await createToken(
                    options.config,
                    {
                      id: text(body.id, 'id'),
                      type: text(body.type, 'type'),
                      file: text(body.file, 'file'),
                      value: text(body.value, 'value'),
                      description:
                        body.description === undefined
                          ? undefined
                          : text(body.description, 'description'),
                    },
                    options.cwd
                  )),
                });
              case 'token-delete':
                await deleteToken(
                  options.config,
                  text(body.id, 'id'),
                  options.cwd,
                  text(body.revision, 'revision')
                );
                return Response.json({ ok: true });
              case 'settings': {
                if (!body.expected || typeof body.expected !== 'object') {
                  return Response.json(
                    { error: 'The original settings are required' },
                    { status: 400 }
                  );
                }
                const settings = await writeSettings(
                  options.config,
                  body.settings as Settings,
                  options.cwd,
                  body.expected as Settings
                );
                return Response.json({ ok: true, settings });
              }
              case 'settings-patch':
                // Часть настроек прямо со страницы (пути, режим MCP, папка копий): остальные не трогаем.
                await patchSettings(
                  options.config,
                  body.patch as Partial<Settings>,
                  options.cwd,
                  body.expected as Partial<Settings> | undefined
                );
                return Response.json({ ok: true });
              case 'translation':
                return Response.json({
                  ok: true,
                  ...(await saveTranslation(
                    options.config,
                    { code: text(body.code, 'code'), strings: body.strings },
                    options.cwd
                  )),
                });
              case 'figma':
                await saveFigma(await rootDirOf(), {
                  fileKey: body.fileKey as string | undefined,
                });
                return Response.json({ ok: true, ...(await figmaStatus(await rootDirOf())) });
              case 'import': {
                const imported = await runImport(
                  options.config,
                  body as unknown as ImportRequest,
                  options.cwd
                );
                sync = body.write === true && !imported.connectError;
                return Response.json({
                  ok: true,
                  ...imported,
                });
              }
              case 'logo':
                return Response.json({
                  ok: true,
                  ...(await saveLogo(
                    options.config,
                    {
                      variant: body.variant === 'dark' ? 'dark' : 'light',
                      name: text(body.name, 'name'),
                      data: text(body.data, 'data'),
                    },
                    options.cwd
                  )),
                });
              case 'onboarding-source':
                return Response.json({
                  ok: true,
                  ...(await connectExistingTokens(
                    options.config,
                    Array.isArray(body.source) ? (body.source as string[]) : [],
                    options.cwd,
                    Array.isArray(body.themeFiles)
                      ? body.themeFiles.map((file) => text(file, 'themeFiles'))
                      : undefined
                  )),
                });
              case 'onboarding-starter': {
                const config = await loadConfig(options.config, options.cwd);
                return Response.json({
                  ok: true,
                  ...(await createStarterTokens(
                    options.config,
                    {
                      color: text(body.color, 'color'),
                      dark: body.dark === true,
                      locale: config.locale,
                    },
                    options.cwd
                  )),
                });
              }
              case 'onboarding-scan':
                return Response.json({
                  ok: true,
                  found: await extractFromCode(
                    await rootDirOf(),
                    Array.isArray(body.paths) ? (body.paths as string[]) : []
                  ),
                });
              case 'onboarding-extract':
                return Response.json({
                  ok: true,
                  ...(await createExtractedTokens(
                    options.config,
                    Array.isArray(body.paths) ? (body.paths as string[]) : [],
                    options.cwd
                  )),
                });
              case 'onboarding-done':
                await finishOnboarding(await rootDirOf());
                return Response.json({ ok: true });
              case 'generate':
                if (body.items !== undefined && !Array.isArray(body.items))
                  return Response.json({ error: 'Expected a list of formats' }, { status: 400 });
                return Response.json({
                  ok: true,
                  ...(await writeGenerated(options.config, options.cwd, {
                    saveItems: body.items as Settings['generate'] | undefined,
                    expectedItems: body.expectedItems as Settings['generate'] | undefined,
                  })),
                });
              case 'context':
                return Response.json({
                  ok: true,
                  contextSyncWarning: null,
                  ...(await writeContext(options.config, {
                    cwd: options.cwd,
                    saveDir: typeof body.dir === 'string' ? body.dir : undefined,
                    expectedDir:
                      typeof body.expectedDir === 'string' ? body.expectedDir : undefined,
                  })),
                });
              default:
                return Response.json({ error: 'Unknown action' }, { status: 400 });
            }
          })();
          if (!result.ok) return result;
          invalidate();
          if (!sync) return result;

          let contextSyncWarning: string | null = null;
          try {
            await writeContext(options.config, { cwd: options.cwd, automatic: true });
          } catch (error) {
            contextSyncWarning = (error as Error).message;
          }
          // Основная правка уже сохранена. Результат обновления копий приходит отдельно.
          return Response.json({ ...(await result.json()), contextSyncWarning });
        });
      } catch (error) {
        return Response.json(
          {
            error: (error as Error).message,
            ...(error instanceof TokenInputError ? { code: error.code } : {}),
            ...(error instanceof TokenReferenceError && error.kind === 'unknown'
              ? { code: 'unknown-reference', ref: error.ref }
              : {}),
          },
          {
            status:
              error instanceof TokenRevisionError ||
              error instanceof RuleRevisionError ||
              error instanceof SettingsRevisionError
                ? 409
                : 400,
          }
        );
      }
    },
  };
}
