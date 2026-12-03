import type { TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import NotFoundView, { type NotFoundVariant } from './NotFoundView.tsx';
import { buildMenu, flatMenu } from './Sidebar.tsx';
import { href } from './utils.ts';

interface NotFoundPageProps {
  /** Варианты по языкам: первый — язык по умолчанию. */
  variants: { model: TokenbookModel; route: string; t: Messages }[];
  edit?: boolean;
}

/** Текст 404 и разделы меню на одном языке. */
export const notFoundVariant = (
  model: TokenbookModel,
  route: string,
  t: Messages,
  edit = false
): NotFoundVariant => {
  const menu = buildMenu(model, edit, t, route);
  return {
    locale: model.locale,
    route: href(route),
    title: t.notFoundTitle,
    home: t.notFoundHome,
    documentTitle: `${t.notFoundTitle} — ${model.title}`,
    items: flatMenu([...menu.styles, ...menu.bottom, ...menu.settings]).map((item) => ({
      key: item.href ?? item.id ?? item.title,
      title: item.title,
      href: item.href ?? href(route, item.id),
    })),
  };
};

/**
 * 404 внутри каркаса документации: что случилось, кнопка на обзор и те же разделы, что в меню.
 * У страницы 404 нет своего адреса, поэтому язык выбирается в браузере по началу адреса (`/de/…`).
 */
const NotFoundPage = ({ variants, edit = false }: NotFoundPageProps) => (
  <NotFoundView
    variants={variants.map(({ model, route, t }) => notFoundVariant(model, route, t, edit))}
  />
);

export default NotFoundPage;
