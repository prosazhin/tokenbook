'use client';

// Режим правки (`tokenbook dev`): общие данные для клиентских частей и запросы к route handler.

import { Button } from '@prosazhin/pbcomponents';
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { Locale } from '../core/types.ts';
import { getEditMessages } from '../i18n-edit.ts';
import type { TranslationStrings } from '../i18n-custom.ts';
import { contextSyncWarnings } from './edit-request.ts';

export interface EditState {
  /** Адрес route handler `editRoute`. */
  endpoint: string;
  locale: Locale;
  strings?: TranslationStrings;
  /** Начало адресов «Помощи» (`/help`) и подпись ссылок на неё. */
  helpHref: string;
  helpLabel: string;
}

const EditContext = createContext<EditState | null>(null);

/** `value = null` — не режим правки: компоненты правки ничего не показывают. */
export const EditProvider = ({
  value,
  children,
}: {
  value: EditState | null;
  children: ReactNode;
}) => {
  const warning = useSyncExternalStore(
    contextSyncWarnings.subscribe,
    () => (value ? contextSyncWarnings.get(value.endpoint) : undefined),
    () => undefined
  );
  const messages = value && getEditMessages(value).edit;
  return (
    <EditContext value={value}>
      {children}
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
