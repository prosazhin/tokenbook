'use client';

import Link from './Link.tsx';
import { usePathname } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';
import NotFoundHome from './NotFoundHome.tsx';

export interface NotFoundVariant {
  locale: string;
  /** Обзор этого языка: `/` или `/de`. */
  route: string;
  title: string;
  home: string;
  documentTitle: string;
  items: { key: string; title: string; href: string }[];
}

/** Язык по адресу: самый длинный подходящий обзор, иначе язык по умолчанию (первый). */
const pick = (variants: NotFoundVariant[], path: string) => {
  const found = variants
    .filter(({ route }) => route !== '/' && (path === route || path.startsWith(`${route}/`)))
    .sort((a, b) => b.route.length - a.route.length)[0];
  return found ?? variants[0];
};

const noSubscribe = () => () => {};

/** Тело 404: сервер отдаёт язык по умолчанию, браузер переключает на язык адреса. */
const NotFoundView = ({ variants }: { variants: NotFoundVariant[] }) => {
  const pathname = usePathname() ?? '';
  // На сервере адреса нет — язык по умолчанию; в браузере — по адресу (после гидратации).
  const index = useSyncExternalStore(
    noSubscribe,
    () => variants.indexOf(pick(variants, pathname)),
    () => 0
  );
  const variant = variants[index] ?? variants[0];
  useEffect(() => {
    if (index > 0) document.documentElement.lang = variant.locale;
  }, [index, variant]);
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-32'>
      {/* Заголовок вкладки — здесь, а не в метаданных: он меняется вместе с языком. */}
      <title>{variant.documentTitle}</title>
      <header className='tb:flex tb:flex-col tb:gap-y-12'>
        <p className='tb:text-tm16 tb:text-primary-400'>404</p>
        <h1 className='tb:text-h32 tb:text-text-primary tb:tracking-[-0.02em]'>{variant.title}</h1>
        <div className='tb:pt-8'>
          <NotFoundHome href={variant.route}>{variant.home}</NotFoundHome>
        </div>
      </header>

      {variant.items.length > 0 && (
        <ul className='tb:flex tb:flex-wrap tb:gap-8'>
          {variant.items.map((item) => (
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

export default NotFoundView;
