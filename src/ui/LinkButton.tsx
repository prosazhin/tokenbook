'use client';

import { ArrowRightIcon } from '@heroicons/react/16/solid';
import { Button, Tooltip } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';
import type { ComponentProps } from 'react';

/** Готовая кнопка pbcomponents как внутренняя ссылка: из серверных страниц передать `linkComponent` нельзя. */
const LinkButton = (props: Omit<ComponentProps<typeof Button>, 'linkComponent'>) => (
  <Button
    {...props}
    linkComponent={Link}
    className='tb:w-auto!'
  />
);

export default LinkButton;

export const SectionLinkButton = ({ href, label }: { href: string; label: string }) => (
  <Tooltip content={label}>
    <Button
      size='xs'
      color='secondary'
      theme='border'
      leftIcon={ArrowRightIcon}
      href={href}
      linkComponent={Link}
      aria-label={label}
      className='tb:w-auto!'
    />
  </Tooltip>
);
