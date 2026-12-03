'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** Лента меню на мобильных: при открытии страницы текущий пункт выезжает в центр. */
const NavRibbon = ({ label, children }: { label: string; children: ReactNode }) => {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = ref.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && current) {
      nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
    }
  }, []);

  return (
    <nav
      ref={ref}
      aria-label={label}
      className='tb-ribbon tb:desktop:hidden tb:-mx-16 tb:-mt-4 tb:mb-20 tb:overflow-x-auto tb:px-16 tb:py-4'
    >
      {children}
    </nav>
  );
};

export default NavRibbon;
