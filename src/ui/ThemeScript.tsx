'use client';

import { themeScript } from './theme-script.ts';

/**
 * Инлайн-скрипт темы: выполняется до отрисовки, чтобы сайт не мигал. Рисуется только на сервере:
 * при обновлении страницы React не создаёт скрипт заново и не жалуется, что на клиенте он не выполнится.
 */
const ThemeScript = () =>
  typeof window === 'undefined' ? (
    <script
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: themeScript }}
    />
  ) : null;

export default ThemeScript;
