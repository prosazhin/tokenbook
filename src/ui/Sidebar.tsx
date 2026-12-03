import { Badge } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';
import type { ReactNode } from 'react';
import { auditCheckIds } from '../core/audit.ts';
import type { SearchSource } from '../core/search.ts';
import type { TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import { getAuditMessages } from '../i18n-audit.ts';
import { getEditMessages } from '../i18n-edit.ts';
import { getHelpMessages, HELP_TOPICS } from '../i18n-help.ts';
import { languageName } from '../i18n-custom.ts';
import { getUiMessages } from '../i18n-ui.ts';
import Search from './Search.tsx';
import { searchLabels } from './search-labels.ts';
import AnchorMenu from './AnchorMenu.tsx';
import { itemClass } from './menu-style.ts';
import NavAnchors from './NavAnchors.tsx';
import NavGroup from './NavGroup.tsx';
import NavRibbon from './NavRibbon.tsx';
import SettingsSelects from './SettingsSelects.tsx';
import UnpublishedMark from './UnpublishedMark.tsx';
import { Brand, SidebarFooter, type SidebarChromeProps } from './SidebarChrome.tsx';
import { TOKENS_PAGE } from '../core/features.ts';
import { anchor, checkAnchor, href, navBlocks, sectionHref } from './utils.ts';

interface SidebarProps {
  model: TokenbookModel;
  active?: string;
  /** Индекс поиска: строка поиска над навигацией. */
  search?: SearchSource;
  route: string;
  /** Логотип, тема, язык, ссылки и «Собрано с помощью» — когда у сайта нет своей шапки. */
  chrome?: SidebarChromeProps;
  /** Режим редактирования (`tokenbook dev`): пункт «Настройки». */
  edit?: boolean;
  t: Messages;
}

export { href };

/** Адреса служебных страниц: журнал и файлы для ИИ (такие id разделов запрещены проверкой). */
export const CHANGELOG = 'changelog';
export const AGENTS = 'ai';
export const RULES = 'rules';
export const CSS = 'css';
export const AUDIT = 'audit';
export const SETTINGS = 'settings';
/** Помощь (только `tokenbook dev`): одна страница, темы — якоря `/help#<тема>`. */
export const HELP = 'help';
/** Первый запуск (`tokenbook init`): настройка проекта по шагам. Только в `dev`. */
export const WELCOME = 'welcome';
/** Все токены на одной странице: разделы — якоря. */
export const TOKENS = TOKENS_PAGE;
/** Блоки страницы настроек: якорь `/settings#<id>`. Языки и темы — в «Общем», разделы и страницы — вместе в «Страницах», импорт — в «Импорте». */
import { SETTINGS_TABS } from './settings-tabs.ts';
export { SETTINGS_TABS, type SettingsTab } from './settings-tabs.ts';
/** Активного пункта нет: 404 (не id раздела, чтобы «Обзор» не подсвечивался). */
export const NOT_FOUND = '#not-found';

interface MenuItem {
  id?: string;
  title: string;
  /** Адрес, если это не страница `id`: якорь на общей странице (`/tokens#colors`). */
  href?: string;
  /** Подпункты-якоря внутри блока: группы раздела. */
  sub?: { id: string; title: string }[];
  /** Группа, чьи пункты — якоря одной страницы (`settings`, `help`). */
  page?: string;
  count?: number;
  /** Режим правки: страница или раздел в сборку не попадёт. */
  unpublished?: boolean;
  /** Подпункты: пункт раскрывается, а сам страницей не является (настройки, аудит). */
  children?: MenuItem[];
}

/** Страницы меню без групп: подпункты вместо самой группы. */
export const flatMenu = (items: MenuItem[]): MenuItem[] =>
  items.flatMap((item) => (item.children ? flatMenu(item.children) : [item]));

/**
 * Меню: обзор, свои страницы (`pages/*.md`), все страницы токенов в раскрывающейся группе «Токены», затем компоненты, CSS,
 * правила, для ИИ и журнал; настройки — отдельно (`settings`). Разделы строятся из токенов,
 * поэтому пустых пунктов в меню нет.
 */
export const buildMenu = (model: TokenbookModel, edit: boolean, t: Messages, route = '') => {
  const top: MenuItem[] = [
    { title: t.overview },
    ...model.pages.map((page) => ({ id: page.id, title: page.title })),
  ];
  const styles: MenuItem[] = model.sections.map((section) => ({
    id: section.id,
    title: section.title,
    href: sectionHref(route, section.id),
    count: section.count,
    unpublished: section.hidden,
    sub: navBlocks(section)
      .filter((block) => block.title)
      .map(({ group, title }) => ({ id: anchor(group), title })),
  }));
  // В режиме правки видно всё, а то, что не публикуется, помечено.
  const bottom: MenuItem[] = [
    ...(model.count > 0 && (model.publish.css || edit)
      ? [{ id: CSS, title: t.cssPage, unpublished: !model.publish.css }]
      : []),
    ...(Object.keys(model.rules).length > 0 || edit
      ? [{ id: RULES, title: t.guidelines, unpublished: !model.publish.rules }]
      : []),
    ...(model.count > 0 && (model.publish.audit || edit)
      ? [
          {
            id: AUDIT,
            title: getAuditMessages(model).title,
            unpublished: !model.publish.audit,
          },
        ]
      : []),
    ...(model.publish.agents || edit
      ? [{ id: AGENTS, title: t.forAgents, unpublished: !model.publish.agents }]
      : []),
    ...(model.changelog.length > 0
      ? [{ id: CHANGELOG, title: t.changelog, unpublished: !model.publish.changelog }]
      : []),
  ];
  // Настройки — отдельный блок под чертой, после основного меню.
  const settings: MenuItem[] = edit
    ? [
        {
          title: t.settings,
          page: SETTINGS,
          children: SETTINGS_TABS.map((tab) => ({
            id: tab,
            href: `${href(route, SETTINGS)}#${tab}`,
            title: getEditMessages(model).settingsTabs[tab],
          })),
        },
        {
          title: getHelpMessages(model.locale).title,
          page: HELP,
          children: HELP_TOPICS.map((topic) => ({
            id: topic,
            href: `${href(route, HELP)}#${topic}`,
            title: getHelpMessages(model.locale).topics[topic].title,
          })),
        },
      ]
    : [];
  return { top, styles, bottom, settings };
};

/** Навигация: поиск и меню — колонкой на десктопе, лентой на мобильных. */
const Sidebar = ({ model, active, search, route, chrome, edit = false, t }: SidebarProps) => {
  const menu = buildMenu(model, edit, t, route);
  // Подпункты страницы аудита — его проверки.
  const audit = getAuditMessages(model);
  const subItems =
    active === AUDIT
      ? auditCheckIds(model)
          .filter((id) => id !== 'usage')
          .map((id) => ({ id: checkAnchor(id), title: audit.checks[id].nav }))
      : [];
  /** Пункты-якоря одной страницы: разделы токенов, блоки настроек, темы помощи. */
  const anchorMenu = (list: MenuItem[], page: string) => (
    <AnchorMenu
      items={list.map((item) => ({
        id: item.id!,
        title: item.title,
        href: item.href!,
        count: item.count,
        unpublished: item.unpublished,
        sub: item.sub,
      }))}
      onPage={active === page}
      unpublishedLabel={t.unpublished}
    />
  );

  const items = flatMenu([...menu.top, ...menu.styles, ...menu.bottom, ...menu.settings]);
  const searchBox = search && (
    <Search
      index={search}
      route={route}
      labels={searchLabels(t, model)}
    />
  );

  // Язык, версия и тема — выбор в меню под настройками.
  const settings = chrome && (
    <SettingsSelects
      locale={chrome.locale}
      locales={chrome.locales}
      versions={model.versions}
      version={chrome.version}
      showTheme={model.site.theme && model.modes.length > 1}
      labels={{
        language: t.language,
        version: t.version,
        theme: t.theme,
        themeLight: t.themeLight,
        themeDark: t.themeDark,
        themeSystem: t.themeSystem,
        languageNames: Object.fromEntries(
          model.locales.map((code) => [
            code,
            languageName(code, getUiMessages(model).languageNames, code),
          ])
        ),
      }}
    />
  );

  const renderItem = (item: MenuItem): ReactNode => {
    if (!item.children) return renderLeaf(item);
    const { page } = item;
    return (
      <NavGroup
        key={item.title}
        title={item.title}
        active={page ? active === page : item.children.some((child) => child.id === active)}
        href={page ? href(route, page) : undefined}
      >
        {page ? anchorMenu(item.children, page) : item.children.map(renderItem)}
      </NavGroup>
    );
  };

  const renderLeaf = (item: MenuItem) => (
    <div key={item.id ?? 'overview'}>
      <Link
        href={href(route, item.id)}
        className={itemClass(item.id === active)}
        aria-current={item.id === active ? 'page' : undefined}
      >
        <span className='tb:flex tb:items-center tb:gap-x-6'>
          {item.title}
          {item.unpublished && <UnpublishedMark label={t.unpublished} />}
        </span>
        {item.count !== undefined && (
          <Badge
            size='xs'
            color='secondary'
            theme='border'
            // У текста Badge min-w-16: «8» и «45» выходили одной ширины — нужна по содержимому.
            className='tb:*:min-w-0!'
          >
            {item.count}
          </Badge>
        )}
      </Link>
      {item.id !== undefined && item.id === active && subItems.length > 1 && (
        // Подпункты появляются плавно: высота растёт от нуля (см. .tb-nav-expand).
        <div className='tb-nav-expand'>
          <NavAnchors items={subItems} />
        </div>
      )}
    </div>
  );

  return (
    <>
      {chrome && (
        <div className='tb:desktop:hidden tb:mb-16 tb:flex tb:items-center tb:justify-between tb:gap-x-12'>
          <Brand
            model={model}
            route={route}
          />
        </div>
      )}
      {searchBox && <div className='tb:desktop:hidden tb:mb-12'>{searchBox}</div>}
      <NavRibbon label={t.sections}>
        <ul className='tb:flex tb:w-max tb:gap-x-6 tb:pr-24'>
          {items.map((item) => (
            <li key={item.href ?? item.id ?? 'overview'}>
              <Link
                href={item.href ?? href(route, item.id)}
                className={itemClass(item.id === active)}
                aria-current={item.id === active ? 'page' : undefined}
              >
                {item.title}
              </Link>
            </li>
          ))}
        </ul>
      </NavRibbon>
      {settings && (
        <div className='tb:desktop:hidden tb:border-secondary-200 tb:-mt-4 tb:mb-20 tb:border-t tb:pt-12'>
          {settings}
        </div>
      )}

      {/* Колонка на всю высоту окна: логотип и поиск сверху, ниже прокручивается меню, за ним язык, тема и ссылки. */}
      <nav
        aria-label={t.sections}
        className='tb:desktop:flex tb:sticky tb:top-(--tb-top) tb:hidden tb:h-[calc(100vh-var(--tb-top))] tb:flex-col'
      >
        {chrome && (
          <div className='tb:mb-28 tb:shrink-0 tb:px-12'>
            <Brand
              model={model}
              route={route}
            />
          </div>
        )}
        {searchBox && <div className='tb:mb-24 tb:shrink-0'>{searchBox}</div>}
        <div className='tb-scroll-y tb:-mx-4 tb:-mt-4 tb:min-h-0 tb:flex-1 tb:overflow-y-auto tb:overscroll-contain tb:px-4 tb:pt-4'>
          <div className='tb:flex tb:flex-col tb:gap-y-4 tb:pb-24'>
            {menu.top.map(renderItem)}
            <NavGroup
              title={t.styles}
              active={active === TOKENS}
              href={href(route, TOKENS)}
            >
              {anchorMenu(menu.styles, TOKENS)}
            </NavGroup>
            {menu.bottom.map(renderItem)}
            {(menu.settings.length > 0 || settings) && (
              <div className='tb:border-secondary-200 tb:mt-12 tb:flex tb:flex-col tb:gap-y-4 tb:border-t tb:pt-16'>
                {menu.settings.map(renderItem)}
                {settings}
              </div>
            )}
            {chrome && (
              <SidebarFooter
                t={t}
                className='tb:mt-12'
              />
            )}
          </div>
        </div>
      </nav>
    </>
  );
};

export default Sidebar;
