'use client';

import { Button } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';

/** Кнопка «К обзору»: `linkComponent` нельзя передать из серверного компонента. */
const NotFoundHome = ({ href, children }: { href: string; children: string }) => (
  <Button
    size='m'
    color='primary'
    theme='filled'
    href={href}
    linkComponent={Link}
    className='tb:w-auto!'
  >
    {children}
  </Button>
);

export default NotFoundHome;
