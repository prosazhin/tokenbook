// Шапка и подвал сайта внутри левой колонки: логотип и «Собрано с помощью».

import clsx from 'clsx';
import Link from './Link.tsx';
import type { ReactNode } from 'react';
import type { TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import { TokenbookLogo } from './Logo.tsx';
import { href } from './utils.ts';

/** Что показывать в колонке вместо шапки и подвала. */
export interface SidebarChromeProps {
  locale: string;
  /** Язык → адрес текущей страницы на нём; меньше двух — без переключателя. */
  locales: { id: string; href: string }[];
  /** Адрес текущей версии из `model.versions`. */
  version?: string;
}

/** Название и логотип над меню: свои (`brand` в конфиге) или название проекта. */
export const Brand = ({ model, route }: { model: TokenbookModel; route: string }) => {
  const { name, logo, logoDark } = model.brand;
  return (
    <Link
      href={href(route)}
      className='tb:text-h20 tb:text-text-primary tb:flex tb:min-w-0 tb:items-center tb:gap-x-8'
    >
      {logo && (
        <>
          {/* Две картинки, одна скрыта: тема сайта меняется без перезагрузки (см. .tb-logo-* в стилях). */}
          <img
            src={logo}
            alt=''
            className={clsx('tb:h-24 tb:w-auto tb:shrink-0', logoDark && 'tb-logo-light')}
          />
          {logoDark && (
            <img
              src={logoDark}
              alt=''
              className='tb-logo-dark tb:h-24 tb:w-auto tb:shrink-0'
            />
          )}
        </>
      )}
      <span className='tb:truncate'>{name}</span>
    </Link>
  );
};

/** Блок после меню за чертой: `children` и «Собрано с помощью tokenbook». Ссылки из конфига — на странице обзора. */
export const SidebarFooter = ({
  t,
  className,
  children,
}: {
  t: Messages;
  className?: string;
  children?: ReactNode;
}) => (
  <div
    className={clsx(
      'tb:border-secondary-200 tb:flex tb:flex-col tb:gap-y-12 tb:border-t tb:pt-16',
      className
    )}
  >
    {children}
    <a
      href='https://github.com/prosazhin/tokenbook'
      target='_blank'
      rel='noreferrer'
      aria-label={`${t.builtWith} tokenbook`}
      className='tb:text-t12 tb:text-text-secondary tb:hover:bg-secondary-50 tb:flex tb:flex-col tb:gap-y-4 tb:rounded-8 tb:px-12 tb:py-8 tb:transition-colors tb:duration-150'
    >
      <span>{t.builtWith}</span>
      <TokenbookLogo />
    </a>
  </div>
);
