import type { ImpactView } from '../core/impact-view.ts';
import { existsSync } from 'node:fs';
import { join, resolve as resolvePath } from 'node:path';
import '../tokenbook.css';

import { Container } from '@prosazhin/pbcomponents';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import { codeFolders, detectTokenFiles, readOnboarding } from '../core/onboarding.ts';
import { modelTokens } from '../core/tree.ts';
import { AUDIT_CHECKS } from '../core/features.ts';
import { searchIndex } from '../core/search.ts';
import { figmaStatus } from '../core/import.ts';
import { readSettings } from '../core/settings.ts';
import { loadConfig } from '../core/token-sources.ts';
import type { Locale, TokenbookConfig, TokenbookModel } from '../core/types.ts';
import { createEditRoute } from './edit-route.ts';
import { createModelReader } from './model.ts';
import { createReadRoutes } from './read-routes.ts';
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
import NotFoundView from '../ui/NotFoundView.tsx';
import { clientText } from '../ui/client-text.ts';
import { ClientTextProvider } from '../ui/ClientText.tsx';
import Overview from '../ui/Overview.tsx';
import TokensPage from '../ui/TokensPage.tsx';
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
  /** Безопасная выборка для статического журнала, подготовленная CLI при build --impact. */
  impact?: Omit<ImpactView, 'usage' | 'sha'>;
}

/** Адрес route handler редактора (относительно basePath). */
export const EDIT_ENDPOINT = '/tokenbook-api/files';

type PageProps = { params: Promise<{ slug?: string[] }> };

export function createTokenbook(options: CreateTokenbookOptions) {
  const route = (options.route ?? '').replace(/\/+$/, '');
  const contextUrl = options.contextUrl?.replace(/\/+$/, '');
  const searchMode = options.search ?? 'sidebar';
  const searchUrl = options.searchUrl?.replace(/\/+$/, '');
  const cardUrl = options.cardUrl?.replace(/\/+$/, '');
  /** Откуда поиск берёт индекс: файл языка по адресу или сам индекс в странице. */
  const searchSource = (model: TokenbookModel) =>
    edit || searchUrl === undefined ? searchIndex(model) : `${searchUrl}/${model.locale}.json`;
  const edit = options.edit === true && process.env.NODE_ENV === 'development';
  const development = process.env.NODE_ENV === 'development';
  const chrome = options.chrome ?? 'sidebar';
  const top = options.top ?? (chrome === 'header' ? 96 : 32);
  const links = {
    basePath: (options.basePath ?? '').replace(/\/+$/, ''),
    trailingSlash: options.trailingSlash ?? false,
  };
  const siteUrl = `${links.basePath}${route}`;
  const reader = createModelReader(options, { edit, development });
  const { getModel, getUsage } = reader;
  const { cardRevision, contextRoute, searchRoute, cardRoute, mcpRoute } = createReadRoutes(
    getModel,
    {
      route,
      links,
      siteUrl,
      contextUrl,
      edit,
      localConfig:
        edit && typeof options.config === 'string'
          ? resolvePath(options.cwd ?? process.cwd(), options.config)
          : undefined,
    }
  );
  const editRoute = createEditRoute(options, edit, reader);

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
    const localized = prefixed ? await getModel(locale) : base;
    const model =
      options.impact && localized.publish.changelog ? { ...localized, hasImpact: true } : localized;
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
      return { auditMove: slug[1] };
    }
    if (slug.length > 1) notFound();
    const page = model.pages.find((item) => item.id === slug[0]);
    if (page) return { page };
    if (slug[0] === TOKENS && (edit || model.count > 0)) return { tokens: true };
    if (slug[0] === CHANGELOG && (edit || model.hasImpact || model.changelog.length > 0)) {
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
    const AssistantProvider =
      edit && process.env.TOKENBOOK_BUILD !== '1'
        ? (await import('../ui/Assistant.tsx')).AssistantProvider
        : ({ children }: { children: ReactNode }) => children;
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
                    revision: model.devRevision,
                    compare: active === CHANGELOG,
                    endpoint: `${links.basePath}${EDIT_ENDPOINT}${links.trailingSlash ? '/' : ''}`,
                    locale: model.locale,
                    strings: translationsFor(model.strings, ['site', 'edit']),
                    helpHref: href(route, HELP),
                    helpLabel: getHelpMessages(model.locale).link,
                  }
                : null
            }
          >
            <AssistantProvider>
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
            </AssistantProvider>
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
    const project = edit ? await loadConfig(options.config, options.cwd) : null;
    const rootDir = project?.rootDir ?? '';
    // Первый запуск не закончен: любая страница ведёт на настройку по шагам, пока её не пройдут.
    const onboarding = edit ? await readOnboarding(rootDir) : null;
    if (onboarding?.pending && !welcome) {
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
            connectedSource={
              onboarding?.created.includes('tokens/base.json') ? 'starter' : (project?.source ?? [])
            }
            connectedThemes={onboarding?.themeFiles}
            starterColor={
              modelTokens(model).find(({ token }) => token.id === 'color.palette.primary.600')
                ?.token.modes[model.modes[0]]?.css
            }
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
            impact={model.hasImpact ? options.impact : undefined}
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
   * `export default tokenbook.NotFound`. Язык каркаса и содержимого выбирается в браузере по адресу.
   */
  async function NotFound() {
    const base = await getModel();
    const languages = [base.locale, ...base.locales.filter((id) => id !== base.locale)];
    const variants = await Promise.all(
      languages.map(async (locale) => {
        const { model, pageRoute, locales } = await resolve(locale === base.locale ? [] : [locale]);
        const t = getMessages(model);
        return {
          locale,
          route: href(pageRoute),
          documentTitle: `${t.notFoundTitle} — ${model.title}`,
          content: (
            <Frame
              model={model}
              active={NOT_FOUND}
              route={pageRoute}
              locales={locales}
              t={t}
            >
              <NotFoundPage
                model={model}
                route={pageRoute}
                t={t}
                edit={edit}
              />
            </Frame>
          ),
        };
      })
    );
    return <NotFoundView variants={variants} />;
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
      ...(edit || model.count > 0 ? [[TOKENS]] : []),
      ...model.pages.map((page) => [page.id]),
      ...(edit || (options.impact && model.publish.changelog) || model.changelog.length > 0
        ? [[CHANGELOG]]
        : []),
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
