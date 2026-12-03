'use client';

import { ComputerDesktopIcon, MoonIcon, SunIcon } from '@heroicons/react/24/outline';
import { Button, Tooltip } from '@prosazhin/pbcomponents';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { THEME_STORAGE_KEY } from './theme-script.ts';

/** Выбор темы сайта; `system` — без `data-theme`, цвета следуют `prefers-color-scheme`. */
export type Theme = 'light' | 'dark' | 'system';

const NEXT: Record<Theme, Theme> = { light: 'dark', dark: 'system', system: 'light' };

const getTheme = (): Theme => {
  const value = document.documentElement.dataset.theme;
  return value === 'light' || value === 'dark' ? value : 'system';
};

const subscribe = (callback: () => void) => {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
};

let switching: ReturnType<typeof setTimeout> | undefined;

/** На время смены темы все цвета меняются с одной скоростью (см. `data-tb-theme-switch` в стилях): иначе фон и текст расходятся. */
const animateSwitch = () => {
  const root = document.documentElement;
  root.dataset.tbThemeSwitch = '';
  clearTimeout(switching);
  switching = setTimeout(() => delete root.dataset.tbThemeSwitch, 240);
};

/** Выбранная тема сайта (`null` до гидрации) и переключение: выбор запоминается в localStorage. */
export const useTheme = () => {
  const theme = useSyncExternalStore<Theme | null>(subscribe, getTheme, () => null);
  // React 19 при гидрации снимает с <html> все атрибуты, в том числе `data-theme` из инлайн-скрипта, — возвращаем до отрисовки.
  useLayoutEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
    } catch {}
  }, []);
  const set = (next: Theme) => {
    animateSwitch();
    if (next === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    try {
      if (next === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {}
  };
  return { theme, set, toggle: () => set(NEXT[getTheme()]) };
};

const ThemeSwitch = ({ label }: { label: string }) => {
  const { theme, toggle } = useTheme();

  return (
    <Tooltip content={label}>
      <Button
        size='xs'
        color='secondary'
        theme='border'
        leftIcon={theme === 'dark' ? MoonIcon : theme === 'light' ? SunIcon : ComputerDesktopIcon}
        aria-label={label}
        onClick={toggle}
        // Button на узких экранах растягивается на всю ширину (max-xs:w-full) — кнопке-иконке не нужно.
        className='tb:w-auto! tb:shrink-0'
      />
    </Tooltip>
  );
};

export default ThemeSwitch;
