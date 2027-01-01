'use client';

import { Badge, Tab, Tabs } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';
import { useEffect, useRef } from 'react';

export interface PillItem {
  label: string;
  /** Адрес: вкладка-ссылка на отдельную страницу (настройки). Без него — переключатель на месте. */
  href?: string;
  /** Плашка у названия: например, число. */
  badge?: { label: string; color: 'primary' | 'secondary' | 'success' | 'warning' | 'danger' };
}

interface PillsProps {
  items: PillItem[];
  index: number;
  /** Для переключателей на месте; у вкладок-ссылок не нужен. */
  onChange?: (index: number) => void;
  /** Подпись переключателя для `aria-label`. */
  label: string;
}

/** Переключатель страницы или блока пилюлями — единственный вид вкладок на сайте. */
const Pills = ({ items, index, onChange, label }: PillsProps) => {
  const ref = useRef<HTMLDivElement>(null);

  // Лента прокручивается и колесом мыши, а выбранная вкладка не прячется за краем.
  useEffect(() => {
    const list = ref.current?.querySelector<HTMLElement>('[role="tablist"]');
    if (!list) return;
    const wheel = (event: WheelEvent) => {
      if (list.scrollWidth <= list.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY))
        return;
      event.preventDefault();
      list.scrollLeft += event.deltaY;
    };
    list.addEventListener('wheel', wheel, { passive: false });
    // Только саму ленту, по горизонтали: `scrollIntoView` двигал бы и страницу — на общей странице
    // токенов это сбивало переход по якорю к разделу ниже.
    const observer = new ResizeObserver(() => {
      const selected = list.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!selected) return;
      const box = list.getBoundingClientRect();
      const rect = selected.getBoundingClientRect();
      const end = box.right - parseFloat(getComputedStyle(list).paddingRight);
      if (rect.left < box.left) list.scrollLeft -= box.left - rect.left;
      else if (rect.right > end) list.scrollLeft += rect.right - end;
    });
    observer.observe(list);
    return () => {
      observer.disconnect();
      list.removeEventListener('wheel', wheel);
    };
  }, [index]);

  return (
    <div
      ref={ref}
      className='tb-fade-end tb:max-w-full tb:min-w-0'
    >
      <Tabs
        theme='pill'
        index={index}
        onChange={onChange}
        aria-label={label}
      >
        {items.map((item) => (
          <Tab
            key={item.label}
            label={item.label}
            badge={
              item.badge && (
                <Badge
                  size='xs'
                  color={item.badge.color}
                  theme='light'
                >
                  {item.badge.label}
                </Badge>
              )
            }
            {...(item.href ? { href: item.href, linkComponent: Link } : {})}
          />
        ))}
      </Tabs>
    </div>
  );
};

export default Pills;
