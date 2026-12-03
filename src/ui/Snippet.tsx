'use client';

import { useSyncExternalStore } from 'react';
import CopyButton from './CopyButton.tsx';

interface SnippetProps {
  /** Копируемый текст; `{origin}` заменяется адресом сайта уже в браузере (на сервере его нет). */
  value: string;
  labels: { copy: string; copied: string };
}

/** Строка-образец с кнопкой «скопировать» — для карточек «как подключить». */
const subscribe = () => () => {};
const clientOrigin = () => window.location.origin;
const serverOrigin = () => '';

const Snippet = ({ value, labels }: SnippetProps) => {
  const origin = useSyncExternalStore(subscribe, clientOrigin, serverOrigin);
  const text = value.replaceAll('{origin}', origin);

  return (
    <div className='tb:bg-secondary-100 tb:mt-auto tb:flex tb:items-start tb:justify-between tb:gap-x-8 tb:rounded-12 tb:p-8 tb:pl-12'>
      <code className='tb:text-t14 tb:text-text-secondary tb:min-w-0 tb:py-4 tb:break-words tb:whitespace-pre-wrap'>
        {text}
      </code>
      <CopyButton
        value={text}
        label={labels.copy}
        copiedLabel={labels.copied}
      />
    </div>
  );
};

export default Snippet;
