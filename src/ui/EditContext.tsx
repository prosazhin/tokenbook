'use client';

// Режим правки (`tokenbook dev`): общие данные для клиентских частей и запросы к route handler.

import { createContext, useContext, type ReactNode } from 'react';
import type { Locale } from '../core/types.ts';
import type { TranslationStrings } from '../i18n-custom.ts';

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
}) => <EditContext value={value}>{children}</EditContext>;

export const useEdit = () => useContext(EditContext);
