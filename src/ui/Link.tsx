import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/**
 * Ссылка сайта: `next/link` без предзагрузки. Предзагрузка тянула данные каждой страницы в меню
 * (страница токенов — полмегабайта) уже при открытии обзора и требовала второй копии данных
 * в сборке (`__PAGE__.txt` рядом с `index.txt`). Без неё переход загружает `index.txt` по щелчку.
 */
const Link = (props: ComponentProps<typeof NextLink>) => (
  <NextLink
    prefetch={false}
    {...props}
  />
);

export default Link;
