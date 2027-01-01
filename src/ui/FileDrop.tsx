'use client';

import { ArrowUpTrayIcon } from '@heroicons/react/16/solid';
import clsx from 'clsx';
import { useRef, useState, type ReactNode } from 'react';

/**
 * Выбор файла с компьютера: область с пунктирной рамкой — файл можно перетащить или выбрать по клику
 * (и клавишей Enter/пробел). Ограничения написаны прямо в области. Одна область для логотипа,
 * файлов токенов и любых других загрузок. После выбора внутри — превью (если есть) и имя файла.
 */
const FileDrop = ({
  title,
  drop,
  limits,
  accept,
  multiple = false,
  disabled = false,
  path,
  preview,
  dark = false,
  onFiles,
  remove,
}: {
  title: string;
  drop: string;
  limits?: string;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  /** Что уже выбрано: путь или имена файлов. */
  path?: string;
  preview?: string;
  /** Превью лежит на тёмном фоне: нужно для светлого логотипа тёмной темы. */
  dark?: boolean;
  onFiles: (files: File[]) => void;
  /** Кнопка «Убрать» в углу области; показывается, когда что-то выбрано. */
  remove?: ReactNode;
}) => {
  const input = useRef<HTMLInputElement | null>(null);
  const [over, setOver] = useState(false);
  const open = () => input.current?.click();
  return (
    <div className='tb:flex tb:min-w-0 tb:flex-col tb:gap-y-8'>
      <span className='tb:text-tm14 tb:text-text-primary'>{title}</span>
      <input
        ref={input}
        type='file'
        disabled={disabled}
        accept={accept}
        multiple={multiple}
        className='tb:sr-only'
        tabIndex={-1}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          if (!disabled && files.length > 0) onFiles(files);
          event.target.value = '';
        }}
      />
      <div className='tb:relative'>
        <div
          role='button'
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          aria-label={`${title}: ${drop}`}
          onClick={disabled ? undefined : open}
          onKeyDown={(event) => {
            if (disabled) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              open();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!disabled) setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            if (disabled) return;
            const files = [...event.dataTransfer.files];
            if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
          }}
          className={clsx(
            'tb:flex tb:h-160 tb:flex-col tb:items-center tb:justify-center tb:gap-y-8 tb:rounded-12 tb:border-2 tb:border-dashed tb:p-16 tb:text-center tb:transition-colors tb:duration-150',
            disabled
              ? 'tb:cursor-not-allowed tb:border-secondary-200 tb:opacity-50'
              : over
                ? 'tb:cursor-pointer tb:border-primary-300 tb:bg-primary-50'
                : 'tb:cursor-pointer tb:border-secondary-200 tb:hover:border-primary-300 tb:hover:bg-secondary-50'
          )}
        >
          {preview ? (
            <img
              src={preview}
              alt=''
              className={clsx(
                'tb:max-h-64 tb:max-w-full tb:rounded-6 tb:object-contain tb:p-4',
                dark ? 'tb:bg-gray-blue-900' : 'tb:bg-basic-0'
              )}
            />
          ) : (
            <ArrowUpTrayIcon className='tb:text-text-secondary tb:size-24' />
          )}
          {path && <code className='tb:text-t12 tb:text-text-primary tb:break-all'>{path}</code>}
          <span className='tb:text-t14 tb:text-text-primary'>{drop}</span>
          {limits && <span className='tb:text-t12 tb:text-text-secondary'>{limits}</span>}
        </div>
        {path && remove && <div className='tb:absolute tb:top-8 tb:right-8'>{remove}</div>}
      </div>
    </div>
  );
};

export default FileDrop;
