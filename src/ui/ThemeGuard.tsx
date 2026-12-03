'use client';

import { useLayoutEffect } from 'react';
import { THEME_STORAGE_KEY } from './theme-script.ts';

/**
 * Хранит выбранную тему на `<html>`. При обновлении страницы после сохранения React пересобирает `<html>`
 * и снимает `data-theme`, который поставил инлайн-скрипт: сайт на миг переключался на системную тему.
 * Наблюдатель возвращает атрибут до отрисовки кадра.
 */
const ThemeGuard = () => {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const restore = () => {
      try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        if ((saved === 'light' || saved === 'dark') && root.dataset.theme !== saved) {
          root.dataset.theme = saved;
        }
      } catch {}
    };
    restore();
    const observer = new MutationObserver(restore);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return null;
};

export default ThemeGuard;
