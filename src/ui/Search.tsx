'use client';

import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/20/solid';
import { Button, Dialog, Input } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { TOKENS_PAGE } from '../core/features.ts';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import {
  nearTokens,
  searchTokens,
  type NearToken,
  type SearchIndex,
  type SearchResult,
  type SearchSource,
} from '../core/search.ts';

interface SearchProps {
  /** Индекс или адрес файла с ним (читается, когда человек тянется к поиску). */
  index: SearchSource;
  route: string;
  labels: {
    search: string;
    placeholder: string;
    empty: string;
    loadError: string;
    retry: string;
    nearest: string;
    start: string;
    close: string;
    clear: string;
  };
  className?: string;
}

const EMPTY: SearchIndex = { sections: [], tokens: [] };

/** Файлы индекса по адресу: один запрос на вкладку, сколько бы полей поиска ни было на странице. */
const loading = new Map<string, Promise<SearchIndex>>();
const loadIndex = (url: string) => {
  let request = loading.get(url);
  if (!request) {
    request = fetch(url).then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<SearchIndex>;
    });
    // Не получилось — следующая попытка запросит файл заново.
    request.catch(() => loading.delete(url));
    loading.set(url, request);
  }
  return request;
};

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/** Карточка токена — диалог на странице раздела. */
const resultHref = (route: string, result: SearchResult) =>
  `${route}/${TOKENS_PAGE}?token=${encodeURIComponent(result.id)}`;

/**
 * Поиск по имени, значению и CSS-переменной. В меню — поле-кнопка, поиск открывается окном по центру
 * (Dialog pbcomponents): кнопкой, `/` или Cmd/Ctrl+K.
 */
const Search = ({ index: source, route, labels, className }: SearchProps) => {
  const [loaded, setLoaded] = useState<SearchIndex | 'error' | null>(null);
  const index =
    typeof source !== 'string' ? source : loaded === 'error' ? EMPTY : (loaded ?? EMPTY);
  const failed = typeof source === 'string' && loaded === 'error';
  const prepare = () => {
    if (typeof source !== 'string' || (loaded && loaded !== 'error')) return;
    setLoaded(null);
    void loadIndex(source).then(setLoaded, () => setLoaded('error'));
  };
  const router = useRouter();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const found = useMemo(() => searchTokens(index, query), [index, query]);
  // Ввели цвет или размер, а такого значения нет: показываем ближайшие токены.
  const near = useMemo(
    () => (found.length === 0 ? nearTokens(index, query) : null),
    [index, query, found]
  );
  const results: (SearchResult & Partial<NearToken>)[] =
    found.length > 0 ? found : (near?.items ?? []);
  // Dialog pbcomponents выбирает начальные стили по window.innerWidth: до гидрации окна нет.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const open = () => {
    prepare();
    setQuery('');
    setActive(0);
    setOpened(true);
  };

  // Окно смонтировано заранее, поэтому `autoFocus` срабатывает только при первой отрисовке:
  // при каждом открытии фокус ставим в поле сами, иначе первые буквы уходят мимо.
  useEffect(() => {
    if (!opened) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [opened]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      // Компонент может стоять в двух местах (мобильная и десктопная навигация) — реагирует видимый.
      if (!trigger.current?.offsetParent) return;
      const hotkey =
        (event.key === 'k' && (event.metaKey || event.ctrlKey)) ||
        (event.key === '/' && !isTyping(event.target));
      if (!hotkey) return;
      event.preventDefault();
      prepare();
      setQuery('');
      setActive(0);
      setOpened(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const go = (result?: SearchResult) => {
    if (!result) return;
    if (!window.dispatchEvent(new Event('tokenbook:before-navigate', { cancelable: true }))) return;
    setOpened(false);
    // На странице токенов — только открыть диалог, без прокрутки наверх.
    const here = window.location.pathname.replace(/\/$/, '').endsWith(`/${TOKENS_PAGE}`);
    router.push(resultHref(route, result), { scroll: !here });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = (active + step + results.length) % Math.max(results.length, 1);
      setActive(next);
      document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (failed) prepare();
      else go(results[active]);
    }
  };

  const typed = query.trim().length > 0;

  return (
    <>
      <button
        ref={trigger}
        type='button'
        onClick={open}
        onPointerEnter={prepare}
        onFocus={prepare}
        aria-haspopup='dialog'
        className={clsx(
          'tb:border-secondary-200 tb:text-t14 tb:text-text-secondary tb:hover:border-primary-300 tb:flex tb:h-32 tb:w-full tb:items-center tb:gap-x-8 tb:rounded-8 tb:border tb:px-10 tb:transition-colors tb:duration-150',
          className
        )}
      >
        <MagnifyingGlassIcon className='tb:size-16 tb:shrink-0' />
        <span className='tb:flex-1 tb:truncate tb:text-left'>{labels.search}</span>
        <kbd className='tb:text-t12 tb:border-secondary-200 tb:rounded-4 tb:border tb:px-4 tb:font-sans'>
          /
        </kbd>
      </button>

      {mounted && (
        <Dialog
          id={`tb-search-${id}`}
          open={opened}
          onOpenChange={setOpened}
          aria-label={labels.search}
        >
          <Dialog.Content>
            <Dialog.Header className='tb-root'>
              <div className='tb:relative'>
                <Input size='m'>
                  <Input.Control
                    ref={input}
                    autoFocus
                    onKeyDown={onKeyDown}
                    value={query}
                    onChange={(value) => {
                      setQuery(value);
                      setActive(0);
                    }}
                    placeholder={labels.placeholder}
                    leftIcon={MagnifyingGlassIcon}
                    role='combobox'
                    aria-expanded={results.length > 0}
                    aria-label={labels.search}
                    aria-controls={`${id}-results`}
                    aria-activedescendant={results.length > 0 ? `${id}-${active}` : undefined}
                  />
                </Input>
                {typed && (
                  <button
                    type='button'
                    aria-label={labels.clear}
                    onClick={() => {
                      setQuery('');
                      setActive(0);
                      input.current?.focus();
                    }}
                    className='tb:text-text-secondary tb:hover:text-text-primary tb:absolute tb:top-1/2 tb:right-8 tb:-translate-y-1/2 tb:rounded-6 tb:p-4 tb:transition-colors tb:duration-150'
                  >
                    <XMarkIcon className='tb:size-16' />
                  </button>
                )}
              </div>
            </Dialog.Header>
            <Dialog.Body className='tb-root'>
              {/* Высота области постоянная: список прокручивается внутри, окно не прыгает. */}
              <div className='tb-scroll tb:h-[min(420px,60vh)] tb:overflow-y-auto'>
                {failed && (
                  <div className='tb:flex tb:h-full tb:flex-col tb:items-center tb:justify-center tb:gap-y-12 tb:text-center'>
                    <p
                      role='alert'
                      className='tb:text-t14 tb:text-text-secondary'
                    >
                      {labels.loadError}
                    </p>
                    <Button
                      size='s'
                      color='secondary'
                      onClick={() => {
                        prepare();
                        input.current?.focus();
                      }}
                    >
                      {labels.retry}
                    </Button>
                  </div>
                )}
                {!typed && !failed && (
                  <div className='tb:flex tb:h-full tb:flex-col tb:items-center tb:justify-center tb:gap-y-8 tb:text-center'>
                    <MagnifyingGlassIcon className='tb:text-text-secondary tb:size-32' />
                    <p className='tb:text-t14 tb:text-text-secondary'>{labels.start}</p>
                  </div>
                )}
                {typed && results.length === 0 && index !== EMPTY && (
                  <p
                    role='status'
                    className='tb:text-t14 tb:text-text-secondary tb:flex tb:h-full tb:items-center tb:justify-center tb:text-center'
                  >
                    {labels.empty}
                  </p>
                )}
                {typed && near && results.length > 0 && (
                  <p
                    role='status'
                    className='tb:text-t14 tb:text-text-secondary tb:px-20 tb:pt-4 tb:pb-8'
                  >
                    {labels.nearest}
                  </p>
                )}
                {typed && results.length > 0 && (
                  <ul
                    id={`${id}-results`}
                    role='listbox'
                    aria-label={labels.search}
                    className='tb:flex tb:flex-col tb:gap-y-2 tb:px-4'
                  >
                    {results.map((result, i) => (
                      <li
                        key={result.id}
                        id={`${id}-${i}`}
                        role='option'
                        aria-selected={i === active}
                        onMouseMove={() => setActive(i)}
                        onClick={() => go(result)}
                        className={clsx(
                          'tb:flex tb:cursor-pointer tb:items-center tb:gap-x-12 tb:rounded-8 tb:px-16 tb:py-8',
                          i === active && 'tb:bg-secondary-100'
                        )}
                      >
                        {result.type === 'color' ? (
                          <span
                            className='tb:border-secondary-200 tb:size-20 tb:shrink-0 tb:rounded-6 tb:border'
                            // У близкого цвета образец пополам: слева искомый цвет, справа цвет токена.
                            style={{
                              background:
                                near?.kind === 'color'
                                  ? `linear-gradient(90deg, ${near.value} 50%, ${result.value} 50%)`
                                  : (result.matchedValue ?? result.value),
                            }}
                          />
                        ) : (
                          <span className='tb:size-20 tb:shrink-0' />
                        )}
                        <span className='tb:flex tb:min-w-0 tb:flex-1 tb:flex-col'>
                          <span className='tb:text-tm14 tb:truncate'>{result.id}</span>
                          <span className='tb:text-t12 tb:flex tb:min-w-0 tb:gap-x-12'>
                            <code className='tb:truncate'>{result.cssVar}</code>
                            <code className='tb:text-text-secondary tb:truncate'>
                              {result.matchedValue ?? result.value}
                              {near?.kind === 'size' &&
                                result.distance !== undefined &&
                                Math.abs(result.distance) >= 0.001 &&
                                ` (${result.distance > 0 ? '+' : '−'}${Number(Math.abs(result.distance).toFixed(2))}px)`}
                            </code>
                          </span>
                        </span>
                        <span className='tb:text-t12 tb:text-text-secondary tb:max-sm-min:hidden tb:shrink-0'>
                          {result.sectionTitle}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Dialog.Body>
            <Dialog.Close aria-label={labels.close} />
          </Dialog.Content>
        </Dialog>
      )}
    </>
  );
};

export default Search;
