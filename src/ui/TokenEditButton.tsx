'use client';

import { PencilIcon, PlusIcon } from '@heroicons/react/16/solid';
import { Button, Tooltip } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { usePathname, useRouter } from 'next/navigation';
import { getEditMessages } from '../i18n-edit.ts';
import { useEdit } from './EditContext.tsx';
import { loadTokenEdit } from './token-edit-data.ts';

interface TokenEditButtonProps {
  /** Адрес страницы раздела с `?edit=<id>`: окно правки открывается там (см. `editHref`). */
  href: string;
  /** Токен, который правится: его данные читаются заранее, пока рука тянется к кнопке. */
  id: string;
  className?: string;
  /** Цвет значка поверх цветного фона (образец цвета). */
  textClassName?: string;
  /** Растянуть на свою долю строки кнопок (низ плитки токена). */
  wide?: boolean;
}

/** «Править токен» — иконка рядом с «Копировать». Только `dev`: вне режима правки ничего не показывает. */
const TokenEditButton = ({
  href,
  id,
  className,
  textClassName,
  wide = false,
}: TokenEditButtonProps) => {
  const edit = useEdit();
  const router = useRouter();
  const pathname = usePathname();
  if (!edit || process.env.TOKENBOOK_BUILD === '1') return null;
  const label = getEditMessages(edit).edit.token;
  return (
    <Tooltip content={label}>
      <Button
        size='xs'
        color='secondary'
        theme='ghost'
        leftIcon={PencilIcon}
        aria-label={label}
        onPointerEnter={() => void loadTokenEdit(edit.endpoint, id).catch(() => {})}
        onFocus={() => void loadTokenEdit(edit.endpoint, id).catch(() => {})}
        onClick={() => {
          const current = new URL(window.location.href);
          const target = new URL(href, current);
          if (pathname.replace(/\/$/, '') === target.pathname.replace(/\/$/, '')) {
            current.searchParams.delete('new-token');
            current.searchParams.delete('token');
            for (const [name, value] of target.searchParams) current.searchParams.set(name, value);
            window.history.pushState(null, '', current);
          } else {
            router.push(`${target.pathname}${target.search}${current.hash}`, { scroll: false });
          }
        }}
        textClassName={textClassName}
        className={clsx(
          wide ? 'tb:w-full! tb:min-w-0 tb:flex-1' : 'tb:w-auto! tb:shrink-0',
          className
        )}
      />
    </Tooltip>
  );
};

export default TokenEditButton;

export const TokenCreateButton = () => {
  const edit = useEdit();
  if (!edit || process.env.TOKENBOOK_BUILD === '1') return null;
  return (
    <Button
      size='xs'
      color='primary'
      leftIcon={PlusIcon}
      className='tb:w-auto!'
      onClick={() => {
        const url = new URL(window.location.href);
        url.searchParams.set('new-token', '1');
        window.history.pushState(null, '', url);
      }}
    >
      {getEditMessages(edit).edit.tokenCreate}
    </Button>
  );
};
