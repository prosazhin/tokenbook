'use client';

import { ChevronRightIcon } from '@heroicons/react/16/solid';
import clsx from 'clsx';
import { useState, type ReactNode } from 'react';
import Link from './Link.tsx';

interface NavGroupProps {
  title: string;
  /** Внутри группы текущая страница: группа раскрыта. */
  active: boolean;
  count?: number;
  /** Группа — одна страница с якорями: щелчок по заголовку открывает её, стрелка только раскрывает. */
  href?: string;
  children: ReactNode;
}

/** Пункт меню верхнего уровня, который раскрывает вложенные страницы. */
const NavGroup = ({ title, active, href, children }: NavGroupProps) => {
  const [open, setOpen] = useState(active);
  const [wasActive, setWasActive] = useState(active);

  // Перешли на страницу внутри группы другим путём (поиск, ссылка) — раскрываем.
  if (active !== wasActive) {
    setWasActive(active);
    if (active) setOpen(true);
  }

  const chevron = (
    <ChevronRightIcon
      className={clsx(
        'tb:text-text-secondary tb:size-16 tb:shrink-0 tb:transition-transform tb:duration-150',
        open && 'tb:rotate-90'
      )}
    />
  );

  return (
    <div>
      {href ? (
        <div className='tb:hover:bg-secondary-100 tb:flex tb:w-full tb:items-center tb:rounded-8 tb:transition-colors tb:duration-150'>
          <Link
            href={href}
            onClick={() => setOpen(true)}
            aria-current={active ? 'page' : undefined}
            className='tb:text-t14 tb:text-text-primary tb:flex-1 tb:py-8 tb:pl-12'
          >
            <span className={clsx(active && 'tb:font-medium')}>{title}</span>
          </Link>
          <button
            type='button'
            aria-expanded={open}
            aria-label={title}
            onClick={() => setOpen((value) => !value)}
            className='tb:flex tb:shrink-0 tb:items-center tb:self-stretch tb:pr-12 tb:pl-8'
          >
            {chevron}
          </button>
        </div>
      ) : (
        <button
          type='button'
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className='tb:text-t14 tb:text-text-primary tb:hover:bg-secondary-100 tb:flex tb:w-full tb:items-center tb:justify-between tb:gap-x-8 tb:rounded-8 tb:px-12 tb:py-8 tb:transition-colors tb:duration-150'
        >
          <span className={clsx(active && 'tb:font-medium')}>{title}</span>
          {chevron}
        </button>
      )}
      {open && (
        <div className='tb:border-secondary-200 tb:my-4 tb:ml-16 tb:flex tb:flex-col tb:gap-y-4 tb:border-l tb:pl-4'>
          {children}
        </div>
      )}
    </div>
  );
};

export default NavGroup;
