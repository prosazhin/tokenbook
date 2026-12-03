'use client';

import { Badge } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';
import { useEffect, useState } from 'react';
import { itemClass } from './menu-style.ts';
import NavAnchors from './NavAnchors.tsx';
import UnpublishedMark from './UnpublishedMark.tsx';

export interface AnchorMenuItem {
  /** Якорь блока на странице. */
  id: string;
  title: string;
  /** Адрес пункта: страница и якорь (`/tokens#colors`). */
  href: string;
  count?: number;
  unpublished?: boolean;
  /** Подпункты: якоря внутри блока (группы раздела). */
  sub?: { id: string; title: string }[];
}

interface AnchorMenuProps {
  items: AnchorMenuItem[];
  /** Пункты ведут на текущую страницу: подсвечивается блок, который сейчас читают. */
  onPage: boolean;
  unpublishedLabel: string;
}

/** Доля высоты окна от верха: заголовок выше этой линии — читаем его блок. */
const LINE = 0.3;

/**
 * Пункты меню, которые ведут к блокам одной страницы (разделы токенов, вкладки настроек, темы помощи).
 * На этой странице подсвечен блок, который сейчас читают, и раскрыты его подпункты.
 */
const AnchorMenu = ({ items, onPage, unpublishedLabel }: AnchorMenuProps) => {
  const [active, setActive] = useState<string | null>(null);
  const key = items.map((item) => item.id).join('|');

  useEffect(() => {
    if (!onPage) return;
    const ids = key.split('|');
    const update = () => {
      const line = window.innerHeight * LINE;
      let current: string | null = ids[0] ?? null;
      for (const id of ids) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= line) current = id;
      }
      setActive(current);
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
  }, [key, onPage]);

  return (
    <>
      {items.map((item) => {
        const current = onPage && item.id === active;
        return (
          <div key={item.id}>
            <Link
              href={item.href}
              className={itemClass(current)}
              aria-current={current ? 'location' : undefined}
            >
              <span className='tb:flex tb:items-center tb:gap-x-6'>
                {item.title}
                {item.unpublished && <UnpublishedMark label={unpublishedLabel} />}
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
            {current && item.sub && item.sub.length > 1 && (
              // Подпункты появляются плавно: высота растёт от нуля (см. .tb-nav-expand).
              <div className='tb-nav-expand'>
                <NavAnchors items={item.sub} />
              </div>
            )}
          </div>
        );
      })}
    </>
  );
};

export default AnchorMenu;
