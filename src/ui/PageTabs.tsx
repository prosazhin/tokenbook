'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Pills, { type PillItem } from './Pills.tsx';

interface PageTabsProps {
  /** `hash` — адрес вкладки (`#contrast`); у первой не нужен. */
  tabs: {
    label: string;
    content: ReactNode;
    hash?: string;
    badge?: PillItem['badge'];
  }[];
  /** Подпись переключателя для `aria-label`. */
  label: string;
}

/**
 * Вкладки страницы. Все панели собраны на сервере, неактивные скрыты: поиск и якоря не ломаются.
 * Адрес вкладки — `#hash`; ссылка на якорь внутри скрытой вкладки открывает её.
 */
const PageTabs = ({ tabs, label }: PageTabsProps) => {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const open = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const byHash = tabs.findIndex((tab) => tab.hash === id);
      const panel = document.getElementById(id)?.closest<HTMLElement>('[data-page-tab]');
      const target = byHash >= 0 ? byHash : panel ? Number(panel.dataset.pageTab) : -1;
      if (target < 0) return;
      setIndex(target);
      // Якорь внутри вкладки доступен после перерисовки; сама вкладка не прокручивается.
      if (byHash < 0) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [tabs]);

  const select = (next: number) => {
    setIndex(next);
    const { pathname, search } = window.location;
    const hash = tabs[next].hash;
    window.history.replaceState(null, '', `${pathname}${search}${hash ? `#${hash}` : ''}`);
  };

  return (
    <div className='tb:flex tb:flex-col tb:gap-y-24'>
      <Pills
        items={tabs.map((tab) => ({ label: tab.label, badge: tab.badge }))}
        index={index}
        onChange={select}
        label={label}
      />
      {tabs.map((tab, position) => (
        <div
          key={tab.label}
          id={tab.hash}
          role='tabpanel'
          data-page-tab={position}
          hidden={position !== index}
          className='tb:scroll-mt-(--tb-top)'
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
};

export default PageTabs;
