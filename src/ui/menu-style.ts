import clsx from 'clsx';

/** Пункт меню. Активный залит тем же серым, что и при наведении, и выделен жирнее. */
export const itemClass = (active: boolean) =>
  clsx(
    'tb:text-t14 tb:text-text-primary tb:hover:bg-secondary-100 tb:flex tb:items-center tb:justify-between tb:gap-x-8 tb:rounded-8 tb:px-12 tb:py-8 tb:transition-colors tb:duration-150',
    active && 'tb:bg-secondary-100 tb:font-medium'
  );
