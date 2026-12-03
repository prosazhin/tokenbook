'use client';

import { Badge, Tag } from '@prosazhin/pbcomponents';
import Link from '../Link.tsx';

/**
 * id токена: ссылкой на карточку, а если токена нет на сайте — меткой без ссылки. `link` — обычная ссылка
 * сайта (`tb-link`) для таблиц и строк текста, как в таблицах токенов и правилах; без него — тег библиотеки
 * для списков тегов. Клиентский файл: `Link` нельзя передать из серверного.
 */
const TokenTag = ({ id, href, link = false }: { id: string; href?: string; link?: boolean }) =>
  href && link ? (
    <Link
      href={href}
      scroll={false}
      className='tb-link tb:text-tm14 tb:break-all'
    >
      {id}
    </Link>
  ) : href ? (
    <Tag
      size='s'
      href={href}
      linkComponent={Link}
      className='tb:max-w-full tb:min-w-0'
      textClassName='tb:truncate'
    >
      {id}
    </Tag>
  ) : (
    <Badge
      size='s'
      color='secondary'
      theme='light'
    >
      {id}
    </Badge>
  );

export default TokenTag;
