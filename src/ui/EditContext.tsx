'use client';

// Режим правки (`tokenbook dev`): общие данные для клиентских частей и запросы к route handler.

import { Button } from '@prosazhin/pbcomponents';
import { useRouter } from 'next/navigation';
import {
  createContext,
  useContext,
  useCallback,
  useTransition,
  useSyncExternalStore,
  useState,
  useEffect,
  type ReactNode,
} from 'react';
import { clearTokenEdits } from './token-edit-data.ts';
import type { Locale } from '../core/types.ts';
import { getEditMessages } from '../i18n-edit.ts';
import type { TranslationStrings } from '../i18n-custom.ts';
import { contextSyncWarnings } from './edit-request.ts';

export interface EditState {
  /** Адрес route handler `editRoute`. */
  endpoint: string;
  revision?: string;
  compare?: boolean;
  head?: string | null;
  usageRevision?: string;
  stale?: boolean;
  locale: Locale;
  strings?: TranslationStrings;
  /** Начало адресов «Помощи» (`/help`) и подпись ссылок на неё. */
  helpHref: string;
  helpLabel: string;
}

const EditContext = createContext<
  (EditState & { refresh: () => void; refreshing: boolean }) | null
>(null);
export const RuleDialogVisible = createContext(false);

/** `value = null` — не режим правки: компоненты правки ничего не показывают. */
export const EditProvider = ({
  value,
  children,
}: {
  value: EditState | null;
  children: ReactNode;
}) => {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const refresh = useCallback(() => startRefresh(() => router.refresh()), [router]);
  const [stale, setStale] = useState(false);
  const [usageRevision, setUsageRevision] = useState<string>();
  const [head, setHead] = useState<string | null>();
  const endpoint = value?.endpoint;
  const revision = value?.revision;
  const compare = value?.compare;
  useEffect(() => {
    // Второй refresh до применения первого может оставить каталог на старой версии.
    if (process.env.TOKENBOOK_BUILD === '1' || !endpoint || refreshing) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let candidate: string | undefined;
    let failures = 0;
    let checking = false;
    const check = async () => {
      if (checking || controller.signal.aborted || document.hidden) return;
      clearTimeout(timer);
      checking = true;
      let delay = 1250;
      try {
        const query = new URLSearchParams({ revision: '1' });
        if (compare) {
          query.set('git', '1');
          const base = new URLSearchParams(window.location.search).get('base');
          if (base) query.set('base', base);
        }
        const response = await fetch(endpoint + '?' + query, {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          headers: { 'x-tokenbook-edit': '1' },
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!data.revision) throw new Error();
        failures = 0;
        if (data.revision === revision) {
          candidate = undefined;
          setStale(false);
          if (compare) {
            setHead(data.head);
            setUsageRevision(data.usageRevision);
          }
        } else if (candidate === data.revision) {
          // Подтверждаем одну и ту же версию дважды, чтобы пережить серию записей.
          clearTokenEdits();
          refresh();
          candidate = undefined;
        } else {
          candidate = data.revision;
          delay = 300;
        }
      } catch {
        candidate = undefined;
        if (!controller.signal.aborted && ++failures >= 2) setStale(true);
      } finally {
        checking = false;
        if (!controller.signal.aborted) timer = setTimeout(check, delay);
      }
    };
    void check();
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener('visibilitychange', check);
    };
  }, [endpoint, revision, compare, refresh, refreshing]);
  const warning = useSyncExternalStore(
    contextSyncWarnings.subscribe,
    () => (value ? contextSyncWarnings.get(value.endpoint) : undefined),
    () => undefined
  );
  const messages = value && getEditMessages(value).edit;
  return (
    <EditContext
      value={value ? { ...value, stale, head, usageRevision, refresh, refreshing } : null}
    >
      {children}
      {stale && messages && (
        <aside
          role='status'
          className='tb:bg-basic-0 tb:border-warning-300 tb:text-text-primary tb:fixed tb:right-16 tb:bottom-16 tb:left-16 tb:z-40 tb:max-w-480 tb:rounded-12 tb:border tb:p-16 tb:shadow-lg tb:desktop:left-auto'
        >
          {messages.stale}
        </aside>
      )}
      {warning && messages && value && (
        <aside className='tb:bg-basic-0 tb:border-warning-300 tb:text-text-primary tb:fixed tb:right-16 tb:bottom-16 tb:left-16 tb:z-40 tb:max-w-480 tb:rounded-12 tb:border tb:p-16 tb:shadow-lg tb:desktop:left-auto'>
          <div role='status'>
            <p className='tb:text-tm16'>{messages.contextSyncFailed}</p>
            <p className='tb:text-t14 tb:mt-4 tb:wrap-anywhere'>{warning}</p>
          </div>
          <Button
            size='s'
            theme='border'
            className='tb:mt-12'
            onClick={() => contextSyncWarnings.set(value.endpoint, null)}
          >
            {messages.contextSyncDismiss}
          </Button>
        </aside>
      )}
    </EditContext>
  );
};

export const useEdit = () => useContext(EditContext);
