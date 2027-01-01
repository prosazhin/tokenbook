import type { TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import Link from './Link.tsx';
import NotFoundHome from './NotFoundHome.tsx';
import { buildMenu, flatMenu } from './Sidebar.tsx';
import { href } from './utils.ts';

interface NotFoundPageProps {
  model: TokenbookModel;
  route: string;
  t: Messages;
  edit?: boolean;
}

const NotFoundPage = ({ model, route, t, edit = false }: NotFoundPageProps) => {
  const menu = buildMenu(model, edit, t, route);
  const items = flatMenu([...menu.styles, ...menu.bottom, ...menu.settings]).map((item) => ({
    key: item.href ?? item.id ?? item.title,
    title: item.title,
    href: item.href ?? href(route, item.id),
  }));
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-32'>
      <header className='tb:flex tb:flex-col tb:gap-y-12'>
        <p className='tb:text-tm16 tb:text-primary-400'>404</p>
        <h1 className='tb:text-h32 tb:text-text-primary tb:tracking-[-0.02em]'>
          {t.notFoundTitle}
        </h1>
        <div className='tb:pt-8'>
          <NotFoundHome href={href(route)}>{t.notFoundHome}</NotFoundHome>
        </div>
      </header>

      {items.length > 0 && (
        <ul className='tb:flex tb:flex-wrap tb:gap-8'>
          {items.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                className='tb:border-secondary-200 tb:hover:border-primary-300 tb:text-t14 tb:text-text-primary tb:block tb:rounded-12 tb:border tb:px-12 tb:py-8 tb:transition-colors tb:duration-150'
              >
                {item.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default NotFoundPage;
