'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

interface NotFoundVariant {
  locale: string;
  /** Обзор этого языка: `/` или `/de`. */
  route: string;
  documentTitle: string;
  content: ReactNode;
}

/** Язык по адресу: самый длинный подходящий обзор, иначе язык по умолчанию (первый). */
const pick = (variants: NotFoundVariant[], path: string) => {
  const found = variants
    .filter(({ route }) => route !== '/' && (path === route || path.startsWith(`${route}/`)))
    .sort((a, b) => b.route.length - a.route.length)[0];
  return found ?? variants[0];
};

const noSubscribe = () => () => {};

/** Тело 404: сервер отдаёт язык по умолчанию, браузер переключает на язык адреса. */
const NotFoundView = ({ variants }: { variants: NotFoundVariant[] }) => {
  const pathname = usePathname() ?? '';
  // На сервере адреса нет — язык по умолчанию; в браузере — по адресу (после гидратации).
  const index = useSyncExternalStore(
    noSubscribe,
    () => variants.indexOf(pick(variants, pathname)),
    () => 0
  );
  const variant = variants[index] ?? variants[0];
  useEffect(() => {
    document.documentElement.lang = variant.locale;
  }, [variant.locale]);
  return (
    <>
      <title>{variant.documentTitle}</title>
      {variant.content}
    </>
  );
};

export default NotFoundView;
