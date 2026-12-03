'use client';

import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/16/solid';
import { Button, Dialog, Tooltip } from '@prosazhin/pbcomponents';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { TokenModel } from '../core/types.ts';
import { useClientText } from './ClientText.tsx';
import { useEdit } from './EditContext.tsx';
import { DeprecatedBadge } from './parts.tsx';
import TokenCard, { type CardContext } from './TokenCard.tsx';
import TokenEditButton from './TokenEditButton.tsx';
import { editHref } from './utils.ts';
import dynamic from 'next/dynamic';

// Правка токена — только в dev: в сборке её кода (и словаря правки) в браузере нет.
const TokenEdit =
  process.env.TOKENBOOK_BUILD === '1' ? () => null : dynamic(() => import('./TokenEdit.tsx'));
const TokenCreate =
  process.env.TOKENBOOK_BUILD === '1' ? () => null : dynamic(() => import('./TokenCreate.tsx'));

interface TokenDialogProps {
  /** Токены раздела: id → токен. */
  tokens: Record<string, TokenModel>;
  context: CardContext & {
    /** basePath сайта: ссылки в правилах — обычные `<a>` с ним. */
    basePath: string;
  };
}

/**
 * Карточка токена в диалоге по адресу `?token=<id>`: ссылкой можно поделиться, «назад» работает.
 * Ссылки на токены в правилах (`.tb-prose a`) открываются здесь же, без перезагрузки страницы.
 */
const TokenDialog = ({ tokens, context }: TokenDialogProps) => {
  // Dialog pbcomponents выбирает начальные стили по window.innerWidth.
  // До гидрации ширина неизвестна: сервер и первый клиентский рендер без диалога.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get('token');
  const editId = searchParams.get('edit');
  const token = id && Object.hasOwn(tokens, id) ? tokens[id] : undefined;
  // Пока диалог закрывается с анимацией, показываем последний токен.
  const [shown, setShown] = useState(token);
  if (token && token !== shown) setShown(token);
  const t = useClientText().site;
  const edit = useEdit();
  const canEdit = process.env.TOKENBOOK_BUILD !== '1' && Boolean(edit);
  // Токен, который правится (`?edit=<id>`, кнопку ставят рядом с «Копировать»): окно правки поверх страницы.
  const editing = canEdit && editId && Object.hasOwn(tokens, editId) ? editId : null;
  const creating = canEdit && searchParams.has('new-token');

  const go = (changes: { token?: string | null; edit?: string | null; 'new-token'?: null }) => {
    const params = new URLSearchParams(window.location.search);
    for (const [name, value] of Object.entries(changes)) {
      if (value) params.set(name, value);
      else params.delete(name);
    }
    // Без перехода роутера: карточка — та же страница, а переход заново скачал бы её данные (index.txt).
    // Next следит за history и обновляет useSearchParams сам.
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${params.size ? `?${params}` : ''}${window.location.hash}`
    );
  };

  // Соседние токены раздела: листаются кнопками и стрелками ← →, без возврата к списку.
  const ids = Object.keys(tokens);
  const position = token ? ids.indexOf(token.id) : -1;
  const prevId = position > 0 ? ids[position - 1] : undefined;
  const nextId = position >= 0 ? ids[position + 1] : undefined;

  useEffect(() => {
    if (position < 0 || editing || creating) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      )
        return;
      const to =
        event.key === 'ArrowLeft' ? prevId : event.key === 'ArrowRight' ? nextId : undefined;
      if (!to) return;
      event.preventDefault();
      go({ token: to });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor = (event.target as Element | null)?.closest?.('a');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if ((anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href);
      if (url.origin !== window.location.origin || !url.searchParams.has('token')) return;
      // Ссылка на карточку этой же страницы (плитка токена или ссылка в правиле): открываем на месте,
      // без перехода. Ссылка на другую страницу — обычный переход.
      const here = context.local || url.pathname === window.location.pathname;
      if (!here) {
        if (!anchor.closest('.tb-prose')) return;
        event.preventDefault();
        const path = url.pathname.startsWith(context.basePath)
          ? url.pathname.slice(context.basePath.length) || '/'
          : url.pathname;
        router.push(`${path}${url.search}`, { scroll: false });
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const current = new URL(window.location.href);
      current.searchParams.delete('edit');
      current.searchParams.delete('new-token');
      for (const [name, value] of url.searchParams) current.searchParams.set(name, value);
      window.history.pushState(null, '', current);
    };
    // До обработчика ссылки Next: иначе он начнёт переход раньше.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [router, context.basePath, context.local]);

  return mounted ? (
    <>
      <Dialog
        id='tb-token'
        open={Boolean(token)}
        onOpenChange={(open) => {
          if (!open) go({ token: null });
        }}
      >
        <Dialog.Header className='tb-root tb:flex tb:flex-col tb:gap-y-8'>
          {shown && (
            <>
              <div className='tb:flex tb:items-start tb:justify-between tb:gap-x-8'>
                <h2 className='tb:text-h24 tb:desktop:text-h32 tb:text-text-primary tb:tracking-[-0.02em] tb:break-all'>
                  {shown.id}
                </h2>
                {canEdit && context.local && (
                  <TokenEditButton
                    id={shown.id}
                    href={`${editHref(context.route, context.sectionOf[shown.id], shown.id)}&token=${encodeURIComponent(shown.id)}`}
                  />
                )}
              </div>
              <DeprecatedBadge
                token={shown}
                label={t.deprecated}
              />
              {ids.length > 1 && position >= 0 && (
                <div className='tb:flex tb:items-center tb:gap-x-4'>
                  <Tooltip content={`${t.prevToken} (←)`}>
                    <Button
                      size='xs'
                      color='secondary'
                      theme='border'
                      leftIcon={ChevronLeftIcon}
                      aria-label={t.prevToken}
                      disabled={!prevId}
                      onClick={() => go({ token: prevId })}
                      className='tb:w-auto! tb:shrink-0'
                    />
                  </Tooltip>
                  <Tooltip content={`${t.nextToken} (→)`}>
                    <Button
                      size='xs'
                      color='secondary'
                      theme='border'
                      leftIcon={ChevronRightIcon}
                      aria-label={t.nextToken}
                      disabled={!nextId}
                      onClick={() => go({ token: nextId })}
                      className='tb:w-auto! tb:shrink-0'
                    />
                  </Tooltip>
                  <span className='tb:text-t12 tb:text-text-secondary tb:ml-4 tb:tabular-nums'>
                    {position + 1} / {ids.length}
                  </span>
                </div>
              )}
            </>
          )}
        </Dialog.Header>
        <Dialog.Body className='tb-root'>
          {shown && (
            <TokenCard
              token={shown}
              context={context}
            />
          )}
        </Dialog.Body>
        <Dialog.Close aria-label={t.close} />
      </Dialog>
      {canEdit && (
        <>
          <TokenEdit
            id={editing}
            onClose={(nextId) => {
              const params = new URLSearchParams(window.location.search);
              if (params.get('edit') !== editing) return;
              go({
                edit: null,
                ...(nextId !== undefined && params.get('token') === editing
                  ? { token: nextId }
                  : {}),
              });
            }}
          />
          <TokenCreate
            open={creating}
            onClose={(created) => {
              if (!new URLSearchParams(window.location.search).has('new-token')) return;
              go({ 'new-token': null, ...(created ? { token: created } : {}) });
            }}
          />
        </>
      )}
    </>
  ) : null;
};

export default TokenDialog;
