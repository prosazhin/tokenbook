'use client';

import { Button } from '@prosazhin/pbcomponents';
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
