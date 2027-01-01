'use client';

import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/16/solid';
import { Button, Dialog, Tooltip } from '@prosazhin/pbcomponents';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { TokenModel } from '../core/types.ts';
import { useClientText } from './ClientText.tsx';
import { RuleDialogVisible, useEdit } from './EditContext.tsx';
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

type CardDetails = Pick<CardContext, 'findings' | 'history' | 'info' | 'rules'>;

export interface TokenCardData {
  tokens: Record<string, TokenModel>;
  context: CardDetails;
}

interface TokenDialogProps {
  tokens?: TokenCardData['tokens'];
  source?: { url: string; revision: string; sections: string[] };
  context: Omit<CardContext, keyof CardDetails> &
    Partial<CardDetails> & {
      /** basePath сайта: ссылки в правилах — обычные `<a>` с ним. */
      basePath: string;
    };
}

/**
 * Карточка токена в диалоге по адресу `?token=<id>`: ссылкой можно поделиться, «назад» работает.
 * Ссылки на токены в правилах (`.tb-prose a`) открываются здесь же, без перезагрузки страницы.
 */
const TokenDialog = ({ tokens, source, context }: TokenDialogProps) => {
  // Dialog pbcomponents выбирает начальные стили по window.innerWidth.
  // До гидрации ширина неизвестна: сервер и первый клиентский рендер без диалога.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const router = useRouter();
  const searchParams = useSearchParams();
  const ruleVisible = useContext(RuleDialogVisible);
  const edit = useEdit();
  const [dismissed, setDismissed] = useState<string>();
  const requested = searchParams.get('token');
  if (dismissed && !edit?.refreshing && requested !== dismissed) setDismissed(undefined);
  const id = requested === dismissed ? null : requested;
  const editId = searchParams.get('edit');
  const index = tokens ?? context.sectionOf;
  const active = id && Object.hasOwn(index, id) ? id : null;
  // Пока диалог закрывается с анимацией, показываем последний токен.
  const [shown, setShown] = useState(active);
  if (id !== null && active !== shown) setShown(active);
  const section = source && shown ? source.sections.indexOf(context.sectionOf[shown]) : -1;
  const url =
    source && section >= 0 ? `${source.url}/${section}-${source.revision}.json` : undefined;
  const [cards, setCards] = useState(() => new Map<string, TokenCardData>());
  const [failure, setFailure] = useState<{ url: string; missing?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const data = url ? cards.get(url) : undefined;
  const missing = failure?.url === url && failure?.missing;
  const card = shown ? (tokens ?? data?.tokens)?.[shown] : undefined;
  const open = active !== null;
  useEffect(() => {
    if (!open || !url || data) return;
    const request = new AbortController();
    void fetch(url, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) {
          if (!request.signal.aborted) setFailure({ url, missing: response.status === 404 });
          return;
        }
        const cards = (await response.json()) as TokenCardData;
        if (!request.signal.aborted) setCards((current) => new Map(current).set(url, cards));
      })
      .catch(() => {
        if (!request.signal.aborted) setFailure({ url });
      });
    return () => request.abort();
  }, [open, url, data, attempt]);
  const t = useClientText().site;
  const canEdit = process.env.TOKENBOOK_BUILD !== '1' && Boolean(edit);
  // Токен, который правится (`?edit=<id>`, кнопку ставят рядом с «Копировать»): окно правки поверх страницы.
  // При удалении токена с диска оставляем открытым редактор с черновиком.
  const editing = canEdit ? editId : null;
  const creating = canEdit && searchParams.has('new-token');
  const [created, setCreated] = useState<string>();
  const waiting = created === id && !active && !editing;
  if (created && !creating && !waiting) setCreated(undefined);
  // Сначала Next должен принять новый URL, иначе refresh может отменить смену параметров.
  const refresh = edit?.refresh;
  useEffect(() => {
    if (waiting && !creating) refresh?.();
  }, [waiting, creating, refresh]);
  const unavailable = id !== null && !active && !editing && !creating && !waiting;

  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(active);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = active;
    const title = heading.current;
    if (!from || !active || from === active || !title) return;
    // Прокрутка принадлежит внутренней обёртке Dialog. Страницу под ним не трогаем.
    for (let el = title.parentElement; el && el.tagName !== 'DIALOG'; el = el.parentElement) {
      el.scrollTop = 0;
    }
    // При возврате по истории браузер сбрасывает фокус после popstate.
    const frame = requestAnimationFrame(() => {
      if (!title.closest('dialog')?.querySelector('button:enabled:focus')) {
        title.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  const go = (
    changes: { token?: string | null; edit?: string | null; 'new-token'?: null },
    state: unknown = null
  ) => {
    const params = new URLSearchParams(window.location.search);
    for (const [name, value] of Object.entries(changes)) {
      if (value) params.set(name, value);
      else params.delete(name);
    }
    // Без перехода роутера: карточка — та же страница, а переход заново скачал бы её данные (index.txt).
    // Next следит за history и обновляет useSearchParams сам.
    window.history.replaceState(
      state,
      '',
      `${window.location.pathname}${params.size ? `?${params}` : ''}${window.location.hash}`
    );
  };

  // Синхронизируем параметры Next после применения данных, не прерывая refresh.
  useLayoutEffect(() => {
    if (dismissed && requested === dismissed && !edit?.refreshing) go({ token: null });
  });

  // Соседние токены раздела: листаются кнопками и стрелками ← →, без возврата к списку.
  const ids = Object.keys(index);
  const position = active ? ids.indexOf(active) : -1;
  const prevId = position > 0 ? ids[position - 1] : undefined;
  const nextId = position >= 0 ? ids[position + 1] : undefined;

  useLayoutEffect(() => {
    if (position < 0 || editing || creating || ruleVisible) return;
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

  return mounted && !ruleVisible ? (
    <>
      <Dialog
        id='tb-token'
        open={open || unavailable}
        onOpenChange={(open) => {
          if (!open) go({ token: null });
        }}
      >
        <Dialog.Header className='tb-root tb:flex tb:flex-col tb:gap-y-8'>
          {shown ? (
            <>
              <div className='tb:flex tb:items-start tb:justify-between tb:gap-x-8'>
                <h2
                  ref={heading}
                  tabIndex={-1}
                  className='tb:text-h24 tb:desktop:text-h32 tb:text-text-primary tb:tracking-[-0.02em] tb:break-all'
                >
                  {shown}
                </h2>
                {canEdit && context.local && (
                  <TokenEditButton
                    id={shown}
                    href={`${editHref(context.route, context.sectionOf[shown], shown)}&token=${encodeURIComponent(shown)}`}
                  />
                )}
              </div>
              {card && (
                <DeprecatedBadge
                  token={card}
                  label={t.deprecated}
                />
              )}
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
          ) : (
            <h2 className='tb:text-h24 tb:text-text-primary'>{t.cardUnavailable}</h2>
          )}
        </Dialog.Header>
        <Dialog.Body className='tb-root'>
          {card ? (
            <TokenCard
              token={card}
              context={{ info: {}, rules: {}, ...context, ...data?.context }}
            />
          ) : url && (failure?.url === url || data) ? (
            <div className='tb:flex tb:flex-col tb:items-start tb:gap-y-12'>
              <p role='status'>{missing ? t.cardOutdated : t.cardLoadError}</p>
              <Button
                size='s'
                theme='border'
                onClick={() => {
                  if (missing) {
                    window.location.reload();
                    return;
                  }
                  setFailure(undefined);
                  setCards((current) => {
                    const next = new Map(current);
                    next.delete(url);
                    return next;
                  });
                  setAttempt((current) => current + 1);
                }}
              >
                {missing ? t.cardReload : t.cardRetry}
              </Button>
            </div>
          ) : url ? (
            <p role='status'>{t.cardLoading}</p>
          ) : null}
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
            open={creating || waiting}
            onClose={(saved) => {
              const params = new URLSearchParams(window.location.search);
              if (params.has('new-token')) {
                setCreated(saved);
                go({ 'new-token': null, ...(saved ? { token: saved } : {}) });
              } else if (created && params.get('token') === created && !saved) {
                setDismissed(created);
                // До конца обновления меняем только адрес текущей записи истории.
                go({ token: null }, window.history.state);
              }
            }}
          />
        </>
      )}
    </>
  ) : null;
};

export default TokenDialog;
