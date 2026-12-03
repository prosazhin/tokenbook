'use client';

import { ArrowTopRightOnSquareIcon } from '@heroicons/react/16/solid';
import { Button, Tooltip } from '@prosazhin/pbcomponents';
import CopyButton from './CopyButton.tsx';

interface FileBlockProps {
  content: string;
  /** Адрес файла на сайте: кнопка «Открыть файл». Без него кнопки нет. */
  url?: string;
  labels: { open: string; copy: string; copied: string };
}

/** Содержимое файла: «Открыть» и «Копировать» — одинаковые кнопки-иконки с обводкой в правом верхнем углу блока. */
const buttonClass = 'tb:bg-basic-0! tb:hover:bg-secondary-50!';

const FileBlock = ({ content, url, labels }: FileBlockProps) => (
  <div className='tb:relative'>
    <div className='tb:absolute tb:top-8 tb:right-8 tb:z-10 tb:flex tb:items-center tb:gap-x-6'>
      {url && (
        <Tooltip content={labels.open}>
          <Button
            size='xs'
            color='secondary'
            theme='border'
            leftIcon={ArrowTopRightOnSquareIcon}
            href={url}
            target='_blank'
            aria-label={labels.open}
            className={`${buttonClass} tb:w-auto! tb:shrink-0`}
          />
        </Tooltip>
      )}
      <CopyButton
        value={content}
        label={labels.copy}
        copiedLabel={labels.copied}
        theme='border'
        className={buttonClass}
      />
    </div>
    <pre className='tb:bg-secondary-100 tb:text-t12 tb:text-text-primary tb:max-h-640 tb:overflow-auto tb:rounded-12 tb:p-16 tb:pr-96 tb:break-words tb:whitespace-pre-wrap'>
      <code>{content}</code>
    </pre>
  </div>
);

export default FileBlock;
