import { Button, Container } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';
import type { SearchSource } from '../core/search.ts';
import type { TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import { href } from './Sidebar.tsx';
import Search from './Search.tsx';
import { searchLabels } from './search-labels.ts';
import ThemeSwitch from './ThemeSwitch.tsx';

interface HeaderProps {
  model: TokenbookModel;
  route: string;
  /** Индекс поиска; без него поиска в шапке нет. */
  search?: SearchSource;
  t: Messages;
}

const Header = ({ model, route, search, t }: HeaderProps) => (
  <header className='tb:border-secondary-200 tb:bg-basic-0 tb:fixed tb:top-0 tb:z-40 tb:h-64 tb:w-full tb:border-b'>
    <Container
      size='m'
      className='tb:h-full'
    >
      <div className='tb:flex tb:h-64 tb:items-center tb:gap-x-16'>
        <Link
          href={href(route)}
          className='tb:text-h20 tb:text-text-primary tb:flex tb:flex-1 tb:items-center tb:gap-x-8'
        >
          {model.title}
          <span className='tb:text-t12 tb:text-text-secondary tb:font-regular'>tokens</span>
        </Link>
        <div className='tb:flex tb:items-center tb:gap-x-8'>
          {search && (
            <Search
              index={search}
              route={route}
              labels={searchLabels(t, model)}
              className='tb:sm-min:w-200 tb:w-112'
            />
          )}
          {/* Скрываем обёрткой: className кнопки pbcomponents перебивается её собственными стилями. */}
          <div className='tb:max-sm-min:hidden tb:flex tb:items-center tb:gap-x-8'>
            {model.links.map((link) => (
              <Button
                key={link.url}
                href={link.url}
                target='_blank'
                rel='noreferrer'
                size='xs'
                color='secondary'
                theme='ghost'
              >
                {link.title}
              </Button>
            ))}
          </div>
          {model.site.theme && model.modes.length > 1 && <ThemeSwitch label={t.theme} />}
        </div>
      </div>
    </Container>
  </header>
);

export default Header;
