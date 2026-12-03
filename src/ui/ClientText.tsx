'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { reviveMessages } from '../i18n-custom.ts';
import type { ClientText } from './client-text.ts';

const Context = createContext<ClientText | null>(null);

/** Тексты клиентских компонентов на языке страницы: сервер передаёт их один раз на страницу. */
export const ClientTextProvider = ({ data, children }: { data: unknown; children: ReactNode }) => {
  const value = useMemo(() => reviveMessages(data) as ClientText, [data]);
  return <Context value={value}>{children}</Context>;
};

export const useClientText = (): ClientText => {
  const value = useContext(Context);
  if (!value) throw new Error('[tokenbook] ClientTextProvider is missing');
  return value;
};
