'use client';

import clsx from 'clsx';
import Link from './Link.tsx';
import { useEffect, useRef, useState } from 'react';

interface NavAnchorsProps {
  /** Группы текущей страницы: `id` — якорь заголовка на странице. */
  items: { id: string; title: string }[];
}

/** Подпункты раздела в меню: при прокрутке страницы подсвечивается группа, которую сейчас читают. */
const NavAnchors = ({ items }: NavAnchorsProps) => {
  const [active, setActive] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const key = items.map((item) => item.id).join('|');

  useEffect(() => {
    const ids = key.split('|');
    const update = () => {
      const atEnd =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let line: number | undefined;
      let current: string | null = null;
      let last: string | null = null;
      for (const id of ids) {
        const element = document.getElementById(id);
        // Заголовки скрытой вкладки (контраст рядом с цветами) не в счёт.
        if (!element || element.getClientRects().length === 0) continue;
        // Отступ перехода к якорю общий для заголовков, с допуском на округление пикселей.
        line ??= parseFloat(getComputedStyle(element).scrollMarginTop);
        const top = element.getBoundingClientRect().top;
        if (top <= line + 1) current = id;
        last = id;
        // У нижнего края несколько якорей могут приводить к одной позиции прокрутки.
        if (
          atEnd &&
          top >= line - 1 &&
          top < window.innerHeight &&
          window.location.hash === `#${encodeURIComponent(id)}`
        ) {
          setActive(id);
          return;
        }
      }
      setActive(atEnd && current ? last : current);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    window.addEventListener('hashchange', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('hashchange', update);
    };
  }, [key]);

  // Подсвеченный пункт не уходит за край прокручиваемого меню. Прокручиваем только меню:
  // `scrollIntoView` сдвинул бы и страницу, и переход по якорю (`/tokens#radius`) сбился бы.
  useEffect(() => {
    const item = list.current?.querySelector<HTMLElement>('[aria-current="location"]');
    const menu = item?.closest<HTMLElement>('.tb-scroll-y');
    if (!item || !menu) return;
    const box = menu.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    if (rect.top < box.top) menu.scrollTop -= box.top - rect.top;
    else if (rect.bottom > box.bottom) menu.scrollTop += rect.bottom - box.bottom;
  }, [active]);

  return (
    <ul
      ref={list}
      className='tb:border-secondary-200 tb:my-4 tb:ml-16 tb:flex tb:flex-col tb:border-l tb:pl-8'
    >
      {items.map(({ id, title }) => (
        <li key={id}>
          <Link
            href={`#${id}`}
            onNavigate={() => setActive(id)}
            aria-current={id === active ? 'location' : undefined}
            className={clsx(
              'tb:text-t12 tb:block tb:rounded-6 tb:px-10 tb:py-6 tb:transition-colors tb:duration-150',
              id === active
                ? 'tb:bg-secondary-100 tb:text-text-primary tb:font-medium'
                : 'tb:text-text-secondary tb:hover:bg-secondary-100 tb:hover:text-text-primary'
            )}
          >
            {title}
          </Link>
        </li>
      ))}
    </ul>
  );
};

export default NavAnchors;
