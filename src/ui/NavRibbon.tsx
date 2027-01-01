'use client';

import { useEffect, useRef, useState } from 'react';
import Link from './Link.tsx';
import { itemClass } from './menu-style.ts';

interface NavRibbonProps {
  label: string;
  items: { title: string; href: string; current: boolean; anchor?: string; groups?: string[] }[];
}

/** Лента меню на мобильных: текущая страница или выбранный раздел выезжает в центр. */
const NavRibbon = ({ label, items }: NavRibbonProps) => {
  const ref = useRef<HTMLElement>(null);
  const [hash, setHash] = useState('');
  const first = items.find((item) => item.anchor);

  useEffect(() => {
    if (!first) return;
    const update = () => {
      const id = window.location.hash.slice(1);
      try {
        setHash(decodeURIComponent(id));
      } catch {
        setHash(id);
      }
    };
    update();
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    // Link в десктопном меню меняет якорь без hashchange. При смене ширины сверяем его с URL.
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('popstate', update);
      window.removeEventListener('resize', update);
    };
  }, [first]);

  const active = first
    ? (items.find((item) => item.anchor === hash) ??
      items.find((item) => item.groups?.includes(hash)) ??
      first)
    : items.find((item) => item.current);

  useEffect(() => {
    const nav = ref.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current]');
    if (!nav || !current) return;
    const observer = new ResizeObserver(() => {
      if (!nav.clientWidth) return;
      nav.scrollLeft +=
        current.getBoundingClientRect().left -
        nav.getBoundingClientRect().left -
        (nav.clientWidth - current.offsetWidth) / 2;
      // После первого показа оставляем ручную прокрутку до смены пункта.
      observer.disconnect();
    });
    observer.observe(nav);
    observer.observe(current);
    return () => observer.disconnect();
  }, [active?.href]);

  return (
    <nav
      ref={ref}
      aria-label={label}
      className='tb-ribbon tb:desktop:hidden tb:-mx-16 tb:-mt-4 tb:mb-20 tb:overflow-x-auto tb:px-16 tb:py-4'
    >
      <ul className='tb:flex tb:w-max tb:gap-x-6 tb:pr-24'>
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              onNavigate={item.anchor ? () => setHash(item.anchor!) : undefined}
              className={itemClass(item === active)}
              aria-current={item === active ? (item.anchor ? 'location' : 'page') : undefined}
            >
              {item.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
};

export default NavRibbon;
