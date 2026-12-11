import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join, resolve as resolvePath } from 'node:path';
import '../tokenbook.css';

import { Container } from '@prosazhin/pbcomponents';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { cache as cacheForRender, type CSSProperties, type ReactNode } from 'react';
import {
  codeFolders,
  detectTokenFiles,
  extractFromCode,
  finishOnboarding,
  readOnboarding,
  connectExistingTokens,
  createExtractedTokens,
  createStarterTokens,
} from '../core/onboarding.ts';
import { contextFile, type ContextFile } from '../core/context.ts';
import { auditTokens, tokenFindings } from '../core/audit.ts';
import { changelogFiles } from '../core/changelog.ts';
import { AUDIT_CHECKS } from '../core/features.ts';
import { tokenHistory } from '../core/history.ts';
import { handleMcpHttp } from '../core/mcp.ts';
import {
  createToken,
  deleteToken,
  readRule,
  readToken,
  readTranslationData,
  saveLogo,
  saveTranslation,
  tokenCreateOptions,
  RuleRevisionError,
  TokenRevisionError,
  updateToken,
  writeContext,
  writeGenerated,
  writeRule,
} from '../core/edit.ts';
import { buildModel, loadConfig, tokenSourceFiles } from '../core/load.ts';
import { pageFiles } from '../core/pages.ts';
import { projectRoot, readProjectSnapshot } from '../core/project-lock.ts';
import { ruleFiles } from '../core/rules.ts';
import { scanUsage } from '../core/scan.ts';
import { searchIndex } from '../core/search.ts';
import { figmaStatus, runImport, saveFigma, type ImportRequest } from '../core/import.ts';
import {
  patchSettings,
  readSettings,
  SettingsRevisionError,
  writeSettings,
  type Settings,
} from '../core/settings.ts';
import { modelTokens } from '../core/tree.ts';
import type { Locale, TokenbookConfig, TokenbookModel, TokenModel } from '../core/types.ts';
import { translationsFor } from '../i18n-custom.ts';
import { getMessages, type Messages } from '../i18n.ts';
import { getAuditMessages } from '../i18n-audit.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { getHelpMessages } from '../i18n-help.ts';
import AgentsPage from '../ui/AgentsPage.tsx';
import AuditPage from '../ui/AuditPage.tsx';
import CssPage from '../ui/CssPage.tsx';
import ThemeGuard from '../ui/ThemeGuard.tsx';
import ThemeScript from '../ui/ThemeScript.tsx';
import { EditProvider } from '../ui/EditContext.tsx';
import ChangelogPage from '../ui/ChangelogPage.tsx';
import MarkdownPage from '../ui/MarkdownPage.tsx';
import RulesPage from '../ui/RulesPage.tsx';
import Footer from '../ui/Footer.tsx';
import Header from '../ui/Header.tsx';
import NotFoundPage from '../ui/NotFoundPage.tsx';
import { clientText } from '../ui/client-text.ts';
import { ClientTextProvider } from '../ui/ClientText.tsx';
import Overview from '../ui/Overview.tsx';
import TokensPage, { tokenCardData } from '../ui/TokensPage.tsx';
import Sidebar, {
  AGENTS,
  AUDIT,
  CHANGELOG,
  CSS,
  HELP,
  WELCOME,
  TOKENS,
  NOT_FOUND,
  RULES,
  SETTINGS,
} from '../ui/Sidebar.tsx';
import { SidebarFooter } from '../ui/SidebarChrome.tsx';
import { checkAnchor, href } from '../ui/utils.ts';

export interface CreateTokenbookOptions {
  /** Путь к tokenbook.config.json (относительно `cwd`) или сам конфиг. */
  config: string | TokenbookConfig;
  /** Папка, относительно которой ищется конфиг и токены. По умолчанию — `process.cwd()`. */
  cwd?: string;
  /** Путь, на который смонтирована документация в приложении: `/docs/tokens`. */
  route?: string;
  /**
   * Отступ сверху для липкой навигации и якорей (высота шапки сайта + зазор), px.
   * По умолчанию 32, с `chrome: 'header'` — 96.
   */
  top?: number;
  /**
   * Где логотип, тема, язык, ссылки и «Собрано с помощью»:
   * `sidebar` (по умолчанию, так делает CLI) — в левой колонке, без шапки и подвала;
   * `header` — шапка и подвал в `Layout`, как раньше;
   * `false` — нигде: документация встроена в сайт со своими шапкой и темой.
   */
  chrome?: 'sidebar' | 'header' | false;
  /**
   * Где отдаются llms.txt, tokens.md и tokens.json (см. `contextRoute`), например `/tokens`.
   * Если задан — на странице «Контекст для ИИ» (`/ai`) есть ссылки «открыть файл».
   * Ссылки на файлы строятся от этого адреса. Ссылки на страницы берут basePath и route.
   */
  contextUrl?: string;
  /**
   * Где отдаётся индекс поиска (см. `searchRoute`), например `/tokenbook-search`: тогда индекс — отдельный
   * файл на язык и читается при первом открытии поиска. Без адреса индекс лежит в каждой странице.
   */
  searchUrl?: string;
  /** Папка JSON с данными карточек. См. `cardRoute`; без адреса карточки включаются в страницу. */
  cardUrl?: string;
  /**
   * Где строка поиска: `sidebar` (по умолчанию, над меню слева; так делает CLI),
   * `header` — в шапке `Layout`, `false` — без поиска.
   */
  search?: 'sidebar' | 'header' | false;
  /**
   * `basePath` и `trailingSlash` из next.config — для обычных ссылок (на карточки токенов
   * из правил `rules/*.md`): Next добавляет их только к `next/link`. CLI передаёт сам.
   */
  basePath?: string;
  trailingSlash?: boolean;
  /**
   * Режим редактирования: правка токенов и правил прямо на страницах, страница «Настройки»
   * и route handler `editRoute`. Только для локального dev — CLI включает его в `tokenbook dev` всегда.
   * В этом режиме сайт показывает и то, что не публикуется (скрытые разделы, `publish: false`).
   */
  edit?: boolean;
}

/** Адрес route handler редактора (относительно basePath). */
export const EDIT_ENDPOINT = '/tokenbook-api/files';

const CONTENT_TYPES: Record<ContextFile, string> = {
  'llms.txt': 'text/plain; charset=utf-8',
  'llms-full.txt': 'text/plain; charset=utf-8',
  'tokens.md': 'text/markdown; charset=utf-8',
  'tokens.json': 'application/json; charset=utf-8',
  'DESIGN.md': 'text/markdown; charset=utf-8',
};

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

type PageProps = { params: Promise<{ slug?: string[] }> };

export function createTokenbook(options: CreateTokenbookOptions) {
  const route = (options.route ?? '').replace(/\/+$/, '');
  const contextUrl = options.contextUrl?.replace(/\/+$/, '');
  const searchMode = options.search ?? 'sidebar';
  const searchUrl = options.searchUrl?.replace(/\/+$/, '');
  const cardUrl = options.cardUrl?.replace(/\/+$/, '');
  /** Откуда поиск берёт индекс: файл языка по адресу или сам индекс в странице. */
  const searchSource = (model: TokenbookModel) =>
    searchUrl === undefined ? searchIndex(model) : `${searchUrl}/${model.locale}.json`;
  const edit = options.edit === true && process.env.NODE_ENV === 'development';
  const development = process.env.NODE_ENV === 'development';
  const chrome = options.chrome ?? 'sidebar';
  const top = options.top ?? (chrome === 'header' ? 96 : 32);
  const links = {
    basePath: (options.basePath ?? '').replace(/\/+$/, ''),
    trailingSlash: options.trailingSlash ?? false,
  };
  const siteUrl = `${links.basePath}${route}`;
  const cache = new Map<string, Promise<TokenbookModel>>();
  const devCache = new Map<string, { revision: string; model: TokenbookModel }>();
  const cardRevisions = new WeakMap<TokenbookModel, string>();
  const cardRevision = (model: TokenbookModel) => {
    let revision = cardRevisions.get(model);
    if (!revision) {
      revision = createHash('sha256')
        .update(JSON.stringify([model, route, links]))
        .digest('hex')
        .slice(0, 20);
      cardRevisions.set(model, revision);
    }
    return revision;
  };
  // Запросы dev читают и пишут модель по очереди, чтобы не увидеть часть многофайловой правки.
  let pendingEdit: Promise<unknown> = Promise.resolve();
  const inEditQueue = <T,>(run: () => Promise<T>): Promise<T> => {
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
      readProjectSnapshot(projectRoot(options.config, options.cwd), async () => {
        const config = await loadConfig(options.config, options.cwd);
        const localized = locale ? { ...config, locale } : config;
        if (!development) return buildModel(localized, { preview: edit });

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
              file && !/^(?:https?:\/\/|data:image\/)/.test(file)
                ? [resolvePath(rootDir, file)]
                : []
            ),
            config.translations?.[localized.locale] === undefined
              ? []
              : [resolvePath(rootDir, config.translations[localized.locale])],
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
          return JSON.stringify([config, process.env.TOKENBOOK_MCP, versions]);
        };
        const before = await revision();
        const saved = devCache.get(key);
        if (saved?.revision === before) return saved.model;
        const model = await buildModel(localized, { preview: edit });
        if (before === (await revision())) devCache.set(key, { revision: before, model });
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
    if (!config.usage?.length || !model.audit.usage) return null;
    return scanUsage(model, { cwd: config.rootDir, paths: config.usage }).catch(() => null);
  };

  /**
   * Язык по адресу: `/en/colors` — копия на другом языке, без префикса — язык по умолчанию.
   * Возвращает модель, страницу без префикса, её маршрут и адреса той же страницы на всех языках.
   */
  const resolve = async (slug: string[] = []) => {
    const base = await getModel();
    const prefixed =
      slug.length > 0 && slug[0] !== base.locale && base.locales.includes(slug[0] as Locale);
    const locale = prefixed ? (slug[0] as Locale) : base.locale;
    const rest = prefixed ? slug.slice(1) : slug;
    const model = prefixed ? await getModel(locale) : base;
    const routeOf = (id: Locale) => (id === base.locale ? route : `${route}/${id}`);
    return {
      base,
      model,
      rest,
      pageRoute: routeOf(locale),
      locales: base.locales.map((id) => {
        const path = [routeOf(id), ...rest].join('/');
        return { id, href: path ? `${path}/` : '/' };
      }),
    };
  };

  /**
   * Страница по адресу: обзор, все токены, журнал и другие. Карточка токена — не страница,
   * а диалог на странице токенов (`/tokens/?token=color.blue.600`).
   */
  const findPage = (model: TokenbookModel, slug: string[] = []) => {
    if (slug.length === 0) return {};
    // Настройки и помощь — по одной странице, блоки на них — якоря. Только в dev.
    if (slug[0] === SETTINGS && edit && slug.length === 1) return { settings: true };
    if (slug[0] === HELP && edit && slug.length === 1) return { help: true };
    if (slug[0] === WELCOME && edit && slug.length === 1) return { welcome: true };
    // Старые адреса проверок `/audit/<id>`: теперь это блоки одной страницы.
    if (
      slug.length === 2 &&
      slug[0] === AUDIT &&
      model.count > 0 &&
      (model.publish.audit || edit) &&
      (AUDIT_CHECKS as readonly string[]).includes(slug[1])
    ) {
      return { auditMove: slug[1] === 'apca' ? 'text' : slug[1] };
    }
    if (slug.length > 1) notFound();
    const page = model.pages.find((item) => item.id === slug[0]);
    if (page) return { page };
    if (slug[0] === TOKENS && model.count > 0) return { tokens: true };
    if (slug[0] === CHANGELOG && model.changelog.length > 0) {
      return { changelog: true };
    }
    if (slug[0] === AGENTS && (model.publish.agents || edit)) {
      return { agents: true };
    }
    if (slug[0] === CSS && model.count > 0 && (model.publish.css || edit)) {
      return { css: true };
    }
    if (slug[0] === AUDIT && model.count > 0 && (model.publish.audit || edit)) {
      return { audit: true };
    }
    if (slug[0] === RULES && (Object.keys(model.rules).length > 0 || edit)) {
      return { rules: true };
    }
    notFound();
  };

  /**
   * Каркас страницы: боковая навигация и область содержимого. Общий для страниц и 404,
   * поэтому ошибка выглядит как часть документации, а не как чужая страница Next.
   */
  async function Frame({
    model,
    active,
    route,
    locales,
    t,
    bare = false,
    children,
  }: {
    model: TokenbookModel;
    active?: string;
    /** Без меню и колонок: первая настройка занимает весь экран, уйти из неё некуда. */
    bare?: boolean;
    route: string;
    locales: { id: Locale; href: string }[];
    t: Messages;
    children: ReactNode;
  }) {
    // Окно правки правила — только в `dev`: в статичный сайт его код не попадает.
    const RuleEditorProvider =
      edit && process.env.TOKENBOOK_BUILD !== '1'
        ? (await import('../ui/RuleEdit.tsx')).RuleEditorProvider
        : ({ children }: { children: ReactNode }) => children;
    return (
      <div
        className='tb-root'
        style={{ '--tb-top': `${top}px` } as CSSProperties}
      >
        <ClientTextProvider data={clientText(model)}>
          <EditProvider
            value={
              edit
                ? {
                    endpoint: `${links.basePath}${EDIT_ENDPOINT}${links.trailingSlash ? '/' : ''}`,
                    locale: model.locale,
                    strings: translationsFor(model.strings, ['site', 'edit']),
                    helpHref: href(route, HELP),
                    helpLabel: getHelpMessages(model.locale).link,
                  }
                : null
            }
          >
            <RuleEditorProvider>
              {bare ? (
                <main id='tb-main'>{children}</main>
              ) : (
                <Container size='m'>
                  <div className='tb:desktop:grid tb:desktop:grid-cols-[200px_minmax(0,1fr)] tb:desktop:gap-x-56'>
                    <a
                      href='#tb-main'
                      className='tb-skip'
                    >
                      {t.skipToContent}
                    </a>
                    <aside>
                      <Sidebar
                        model={model}
                        active={active}
                        search={
                          searchMode === 'sidebar' && model.site.search
                            ? searchSource(model)
                            : undefined
                        }
                        route={route}
                        chrome={
                          chrome === 'sidebar'
                            ? {
                                locale: model.locale,
                                locales,
                                // Текущая версия — та, чей адрес совпадает с basePath этой сборки.
                                version: model.versions.find(
                                  (item) => item.url.replace(/\/+$/, '') === links.basePath
                                )?.url,
                              }
                            : undefined
                        }
                        edit={edit}
                        t={t}
                      />
                    </aside>
                    <main
                      id='tb-main'
                      className='tb:min-w-0'
                    >
                      <div className='tb:pb-128'>{children}</div>
                      {chrome === 'sidebar' && (
                        <SidebarFooter
                          t={t}
                          className='tb:desktop:hidden tb:mt-48'
                        />
                      )}
                    </main>
                  </div>
                </Container>
              )}
            </RuleEditorProvider>
          </EditProvider>
        </ClientTextProvider>
      </div>
    );
  }

  /** Страница документации для маршрута `[[...slug]]`. */
  async function Page({ params }: PageProps) {
    const { slug } = await params;
    const { base, model, rest, pageRoute: route, locales } = await resolve(slug);
    const {
      tokens,
      page,
      changelog,
      agents,
      rules,
      css,
      audit,
      settings,
      help,
      welcome,
      auditMove,
    } = findPage(model, rest);
    // В статичной сборке Next делает из этого страницу с мгновенным переходом.
    if (auditMove) redirect(`${href(route, AUDIT)}#${checkAnchor(auditMove)}`);
    const t = getMessages(model);
    const rootDir = edit ? (await loadConfig(options.config, options.cwd)).rootDir : '';
    // Первый запуск не закончен: любая страница ведёт на настройку по шагам, пока её не пройдут.
    if (edit && !welcome && (await readOnboarding(rootDir)).pending) {
      redirect(`${href(route, WELCOME)}`);
    }
    const usage = audit ? await getUsage(model) : null;
    // Папки проекта, где вероятно лежит код: подсказка для проверки «Использование в коде» в `dev`.
    const usageHints =
      audit && edit && !usage
        ? {
            paths: (await loadConfig(options.config, options.cwd)).usage ?? [],
            suggest: ['src', 'app', 'components', 'lib', 'pages'].filter((name) =>
              existsSync(join(rootDir, name))
            ),
          }
        : undefined;
    const SettingsPage =
      process.env.TOKENBOOK_BUILD === '1' ? null : (await import('../ui/SettingsPage.tsx')).default;
    const HelpPage =
      process.env.TOKENBOOK_BUILD === '1' ? null : (await import('../ui/HelpPage.tsx')).default;
    const OnboardingPage =
      process.env.TOKENBOOK_BUILD === '1' ? null : (await import('../ui/Onboarding.tsx')).default;

    return (
      <Frame
        model={model}
        active={
          changelog
            ? CHANGELOG
            : agents
              ? AGENTS
              : rules
                ? RULES
                : css
                  ? CSS
                  : audit
                    ? AUDIT
                    : settings
                      ? SETTINGS
                      : help
                        ? HELP
                        : welcome
                          ? WELCOME
                          : tokens
                            ? TOKENS
                            : page?.id
        }
        route={route}
        locales={locales}
        t={t}
        bare={Boolean(OnboardingPage && welcome)}
      >
        {OnboardingPage && welcome ? (
          <OnboardingPage
            settings={await readSettings(options.config, options.cwd)}
            figma={await figmaStatus(rootDir)}
            detected={await detectTokenFiles(rootDir)}
            codeFolders={await codeFolders(rootDir)}
            count={model.count}
            homeHref={href(route)}
          />
        ) : HelpPage && help ? (
          <HelpPage
            model={model}
            t={t}
          />
        ) : SettingsPage && settings ? (
          <SettingsPage
            model={model}
            settings={await readSettings(options.config, options.cwd)}
            figma={await figmaStatus(rootDir)}
            t={t}
          />
        ) : page ? (
          <MarkdownPage
            page={page}
            model={model}
            route={route}
            links={links}
            t={t}
          />
        ) : audit ? (
          <AuditPage
            model={model}
            usage={usage}
            usagePaths={usageHints?.paths}
            usageSuggest={usageHints?.suggest}
            route={route}
            t={t}
          />
        ) : css ? (
          <CssPage
            model={model}
            route={route}
            t={t}
          />
        ) : rules ? (
          <RulesPage
            model={model}
            route={route}
            links={links}
            t={t}
          />
        ) : agents ? (
          <AgentsPage
            model={model}
            contextModel={base}
            route={route}
            contextUrl={contextUrl}
            siteUrl={siteUrl}
            outputDir={(await loadConfig(options.config, options.cwd)).output ?? 'tokenbook-static'}
            t={t}
          />
        ) : changelog ? (
          <ChangelogPage
            model={model}
            route={route}
            t={t}
          />
        ) : tokens ? (
          <TokensPage
            model={model}
            route={route}
            links={links}
            cardSource={
              cardUrl
                ? { url: `${cardUrl}/${model.locale}`, revision: cardRevision(model) }
                : undefined
            }
            t={t}
          />
        ) : (
          <Overview
            model={model}
            route={route}
            locales={locales}
            t={t}
          />
        )}
      </Frame>
    );
  }

  /**
   * 404 в каркасе документации (с боковой навигацией): `app/not-found.jsx` →
   * `export default tokenbook.NotFound`. У not-found нет адреса: страница несёт тексты всех языков сайта,
   * а нужный выбирается в браузере по адресу. Меню слева — на языке по умолчанию.
   */
  async function NotFound() {
    const { model, pageRoute, locales } = await resolve();
    return (
      <Frame
        model={model}
        active={NOT_FOUND}
        route={pageRoute}
        locales={locales}
        t={getMessages(model)}
      >
        <NotFoundPage
          edit={edit}
          variants={[
            { model, route: pageRoute, t: getMessages(model) },
            ...(await Promise.all(
              model.locales
                .filter((id) => id !== model.locale)
                .map(async (id) => {
                  const localized = await getModel(id);
                  return { model: localized, route: `${route}/${id}`, t: getMessages(localized) };
                })
            )),
          ]}
        />
      </Frame>
    );
  }

  /** Запрет индексации 404. Заголовок вкладки ставит сама страница: он зависит от языка адреса. */
  async function notFoundMetadata(): Promise<Metadata> {
    return { robots: { index: false } };
  }

  /**
   * Корневой layout для отдельного сайта: тема без мигания; с `chrome: 'header'` — шапка и подвал.
   * Без шапки логотип, тема, язык и ссылки — в левой колонке (`Page`).
   */
  async function Layout({ children }: { children: ReactNode }) {
    const model = await getModel();
    const t = getMessages(model);
    return (
      <html
        lang={model.locale}
        suppressHydrationWarning
      >
        <head>
          {/* Значок вкладки — знак tokenbook (пиксельная книга) белым на синем квадрате. Без него браузер просит /favicon.ico и получает 404. */}
          <link
            rel='icon'
            href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 23 23' shape-rendering='crispEdges'%3E%3Crect width='23' height='23' rx='5' fill='%232563eb'/%3E%3Cpath fill='white' d='M5 7h6v1h-6zM12 7h6v1h-6zM4 8h1v1h-1zM11 8h1v1h-1zM18 8h1v1h-1zM4 9h1v1h-1zM6 9h4v1h-4zM11 9h1v1h-1zM13 9h4v1h-4zM18 9h1v1h-1zM4 10h1v1h-1zM11 10h1v1h-1zM18 10h1v1h-1zM4 11h1v1h-1zM6 11h4v1h-4zM11 11h1v1h-1zM13 11h4v1h-4zM18 11h1v1h-1zM4 12h1v1h-1zM11 12h1v1h-1zM18 12h1v1h-1zM4 13h1v1h-1zM6 13h4v1h-4zM11 13h1v1h-1zM13 13h4v1h-4zM18 13h1v1h-1zM4 14h1v1h-1zM11 14h1v1h-1zM18 14h1v1h-1zM5 15h6v1h-6zM12 15h6v1h-6z'/%3E%3C/svg%3E"
          />
        </head>
        <body className='tb-root'>
          <ThemeScript />
          <ThemeGuard />
          {chrome === 'header' ? (
            <>
              <Header
                model={model}
                route={route}
                search={
                  searchMode === 'header' && model.site.search ? searchSource(model) : undefined
                }
                t={t}
              />
              <div className='tb:pt-96'>{children}</div>
              <Footer
                model={model}
                t={t}
              />
            </>
          ) : (
            <div className='tb:py-32'>{children}</div>
          )}
        </body>
      </html>
    );
  }

  async function generateStaticParams() {
    const model = await getModel();
    const pages = [
      [],
      ...(model.count > 0 ? [[TOKENS]] : []),
      ...model.pages.map((page) => [page.id]),
      ...(model.changelog.length > 0 ? [[CHANGELOG]] : []),
      ...(model.publish.agents || edit ? [[AGENTS]] : []),
      ...(model.count > 0 && (model.publish.css || edit) ? [[CSS]] : []),
      ...(model.count > 0 && (model.publish.audit || edit)
        ? [[AUDIT], ...AUDIT_CHECKS.map((id) => [AUDIT, id])]
        : []),
      ...(edit ? [[SETTINGS], [HELP]] : []),
      ...(edit ? [[WELCOME]] : []),
      ...(Object.keys(model.rules).length > 0 || edit ? [[RULES]] : []),
    ];
    // Язык по умолчанию — без префикса, остальные — копией под `/<язык>/`.
    return model.locales.flatMap((locale) =>
      pages.map((page) => ({ slug: locale === model.locale ? page : [locale, ...page] }))
    );
  }

  async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const { model, rest } = await resolve(slug);
    const { tokens, page, changelog, agents, rules, css, audit, settings, help, welcome } =
      findPage(model, rest);
    if (page) return { title: `${page.title} — ${model.title}` };
    if (tokens || changelog || agents || rules || css || audit || settings || help || welcome) {
      const t = getMessages(model);
      const title = tokens
        ? t.styles
        : changelog
          ? t.changelog
          : agents
            ? t.forAgents
            : css
              ? t.cssPage
              : audit
                ? getAuditMessages(model).title
                : settings
                  ? t.settings
                  : help
                    ? getHelpMessages(model.locale).title
                    : welcome
                      ? getEditMessages(model).onboarding.title
                      : t.guidelines;
      return { title: `${title} — ${model.title}` };
    }
    return { title: model.title, description: model.description };
  }

  /**
   * Route handler публичного MCP-сервера (`app/mcp/route.ts` → `export const POST = tokenbook.mcpRoute.POST`).
   * Отвечает, только если в конфиге `"mcp": "public"`; нужен сервер на Node, статичная сборка его не отдаёт.
   */
  const mcpCors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, mcp-protocol-version, mcp-session-id',
  };
  const mcpRoute = {
    async POST(request: Request) {
      const model = await getModel();
      if (model.mcp !== 'public') return new Response(null, { status: 404 });
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json(
          { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
          { status: 400, headers: mcpCors }
        );
      }
      const result = await handleMcpHttp(async () => model, body);
      return result.body === undefined
        ? new Response(null, { status: result.status, headers: mcpCors })
        : Response.json(result.body, { status: result.status, headers: mcpCors });
    },
    OPTIONS() {
      return new Response(null, { status: 204, headers: mcpCors });
    },
  };

  /**
   * Индекс поиска отдельным файлом на язык: `app/tokenbook-search/[file]/route.ts` →
   * `export const GET = tokenbook.searchRoute.GET` и `generateStaticParams` оттуда же. Адрес папки — `searchUrl`.
   */
  const searchRoute = {
    async generateStaticParams() {
      return (await getModel()).locales.map((locale) => ({ file: `${locale}.json` }));
    },
    async GET(_request: Request, context: { params: Promise<{ file: string }> }) {
      const base = await getModel();
      const locale = (await context.params).file.replace(/\.json$/, '') as Locale;
      if (!base.locales.includes(locale)) return new Response(null, { status: 404 });
      const model = locale === base.locale ? base : await getModel(locale);
      return Response.json(searchIndex(model));
    },
  };

  const cardIndexes = new WeakMap<
    TokenbookModel,
    {
      byId: Map<string, TokenModel>;
      bySection: Map<string, TokenModel[]>;
      findings: ReturnType<typeof tokenFindings>;
      history: ReturnType<typeof tokenHistory>;
    }
  >();

  /** GET и generateStaticParams для `[locale]/[file]/route.ts` в папке `cardUrl`. */
  const cardRoute = {
    async generateStaticParams() {
      const base = await getModel();
      return (
        await Promise.all(
          base.locales.map(async (locale) => {
            const model = locale === base.locale ? base : await getModel(locale);
            const revision = cardRevision(model);
            return model.sections.map((_, index) => ({
              locale,
              file: `${index}-${revision}.json`,
            }));
          })
        )
      ).flat();
    },
    async GET(_request: Request, context: { params: Promise<{ locale: string; file: string }> }) {
      const { locale, file } = await context.params;
      const base = await getModel();
      const match = /^(0|[1-9]\d*)-([a-f0-9]{20})\.json$/.exec(file);
      if (!base.locales.includes(locale as Locale) || !match) {
        return new Response(null, { status: 404 });
      }
      const model = locale === base.locale ? base : await getModel(locale as Locale);
      const section = model.sections[Number(match[1])];
      if (!section || match[2] !== cardRevision(model)) return new Response(null, { status: 404 });
      let index = cardIndexes.get(model);
      if (!index) {
        const byId = new Map<string, TokenModel>();
        const bySection = new Map<string, TokenModel[]>();
        for (const { token, section } of modelTokens(model)) {
          byId.set(token.id, token);
          const tokens = bySection.get(section.id);
          if (tokens) tokens.push(token);
          else bySection.set(section.id, [token]);
        }
        index = {
          byId,
          bySection,
          findings: tokenFindings(auditTokens(model), model),
          history: model.publish.changelog || model.preview ? tokenHistory(model.changelog) : {},
        };
        cardIndexes.set(model, index);
      }
      return Response.json(
        tokenCardData(
          model,
          locale === base.locale ? route : `${route}/${locale}`,
          links,
          index.bySection.get(section.id) ?? [],
          index.findings,
          index
        )
      );
    },
  };

  /**
   * GET-обработчик для route handler: `app/tokens/llms.txt/route.ts` →
   * `export const GET = tokenbook.contextRoute('llms.txt')`.
   */
  function contextRoute(file: ContextFile) {
    return async function GET() {
      const model = await getModel();
      if (model.context.files[file] === false || (!model.publish.agents && !edit)) {
        return new Response(null, { status: 404 });
      }
      const body = contextFile(model, file, { baseUrl: contextUrl ?? siteUrl, siteUrl });
      return new Response(body, { headers: { 'content-type': CONTENT_TYPES[file] } });
    };
  }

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
      throw new Error(`Unknown token: ${id}`);
    }
    return found.token.type;
  };
  const rootDirOf = async () => (await loadConfig(options.config, options.cwd)).rootDir;

  /** Правки, после которых файлы контекста меняются: копии на диске обновляются, если включено `context.sync`. */
  const SYNC_ACTIONS = new Set([
    'rule',
    'token',
    'token-create',
    'token-delete',
    'settings',
    'settings-patch',
    'import',
    'onboarding-source',
    'onboarding-starter',
    'onboarding-extract',
  ]);
  const syncContext = async () => {
    const config = await loadConfig(options.config, options.cwd);
    if (!config.context?.sync) return false;
    await writeContext(options.config, { cwd: options.cwd });
    return true;
  };

  const editRoute = {
    async GET(request: Request) {
      const denied = editGuard(request, edit);
      if (denied) return denied;
      const params = new URL(request.url).searchParams;
      return inEditQueue(async () => {
        try {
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
          return Response.json({ error: (error as Error).message }, { status: 404 });
        }
      });
    },
    async POST(request: Request) {
      const denied = editGuard(request, edit, true);
      if (denied) return denied;
      try {
        const body = (await request.json()) as Record<string, unknown>;
        return await inEditQueue(async () => {
          let sync = SYNC_ACTIONS.has(String(body.action));
          const result = await (async () => {
            switch (body.action) {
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
                await patchSettings(options.config, body.patch as Partial<Settings>, options.cwd);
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
                    options.cwd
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
                return Response.json({
                  ok: true,
                  ...(await writeGenerated(options.config, options.cwd)),
                });
              case 'context':
                return Response.json({
                  ok: true,
                  contextSyncWarning: null,
                  ...(await writeContext(options.config, { cwd: options.cwd })),
                });
              default:
                return Response.json({ error: 'Unknown action' }, { status: 400 });
            }
          })();
          if (result.ok) {
            cache.clear();
            devCache.clear();
            if (sync) {
              let warning: string | null = null;
              try {
                if (!(await syncContext())) return result;
              } catch (error) {
                warning = (error as Error).message;
              }
              // Основная правка уже сохранена. Результат обновления копий приходит отдельно.
              return Response.json({ ...(await result.json()), contextSyncWarning: warning });
            }
          }
          return result;
        });
      } catch (error) {
        return Response.json(
          { error: (error as Error).message },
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

  return {
    Page,
    NotFound,
    notFoundMetadata,
    Layout,
    generateStaticParams,
    generateMetadata,
    getModel,
    contextRoute,
    searchRoute,
    cardRoute,
    mcpRoute,
    editRoute,
  };
}

export type Tokenbook = ReturnType<typeof createTokenbook>;
