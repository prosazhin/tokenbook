import { afterEach, mock } from 'node:test';
import { cleanup } from '@testing-library/react';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { getMessages } from '../../src/i18n.ts';
import { clientText } from '../../src/ui/client-text.ts';
import { ClientTextProvider } from '../../src/ui/ClientText.tsx';
import { EditProvider } from '../../src/ui/EditContext.tsx';
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import type { ReactNode } from 'react';
import { getEditMessages } from '../../src/i18n-edit.ts';

export const t = getMessages('en');
const data = clientText('en');
afterEach(() => {
  cleanup();
  for (const action of Object.values(router))
    if (typeof action === 'function') action.mock.resetCalls();
  history.replaceState(null, '', '/');
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

export const router = {
  back: mock.fn(),
  forward: mock.fn(),
  push: mock.fn(),
  replace: mock.fn(),
  refresh: mock.fn(),
  prefetch: mock.fn(),
  bfcacheId: 'test',
};
export const edit = {
  endpoint: '/files',
  locale: 'en',
  helpHref: '/help',
  helpLabel: 'Help',
  revision: 'a',
};
export const labels = getEditMessages('en');
export function Site({
  children,
  revision,
  editing = false,
}: {
  children: ReactNode;
  revision?: string;
  editing?: boolean;
}) {
  return (
    <AppRouterContext value={router}>
      <SearchParamsContext value={new URLSearchParams(location.search)}>
        <ClientTextProvider data={data}>
          <EditProvider value={editing ? { ...edit, revision: revision ?? 'a' } : null}>
            {children}
          </EditProvider>
        </ClientTextProvider>
      </SearchParamsContext>
    </AppRouterContext>
  );
}

export const figma = { env: 'FIGMA_TOKEN', configured: false, fileKey: 'design' };
