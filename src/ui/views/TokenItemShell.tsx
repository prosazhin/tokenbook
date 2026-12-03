'use client';

import { ArrowsPointingOutIcon } from '@heroicons/react/16/solid';
import { Button, Tooltip } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import Link from '../Link.tsx';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { useClientText } from '../ClientText.tsx';
import CopyButton from '../CopyButton.tsx';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';

import { useInView } from '../use-in-view.ts';

// Кнопка правки — только в dev: в сборке её кода (и словаря правки) в браузере нет.
const TokenEditButton =
  process.env.TOKENBOOK_BUILD === '1'
    ? () => null
    : dynamic(() => import('../TokenEditButton.tsx'));

/** Значки и подсветка при наведении на цветном фоне: светлый значок — на тёмном цвете, тёмный — на светлом. */
const TONE_ICON = { light: 'tb:text-white', dark: 'tb:text-gray-blue-900' } as const;
const TONE_HOVER = {
  light: 'tb:hover:bg-white/25!',
  dark: 'tb:hover:bg-gray-blue-900/15!',
} as const;

export interface TokenItemShellProps {
  id: string;
  /** Адрес карточки токена. */
  href: string;
  /** Адрес окна правки; есть только в `dev`. */
  editHref?: string;
  /** Что копирует кнопка. */
  copy: string;
  className?: string;
  copyClassName?: string;
  copyTone?: 'light' | 'dark';
  stack?: boolean;
  /** Кнопки строкой внизу карточки, а не поверх образца: `className` (рамка карточки) получает обёртка. */
  footer?: boolean;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Обёртка токена в списке: ссылка на карточку, подсказка и кнопка копирования. Клиентский компонент ради веса страниц:
 * сервер передаёт сюда несколько строк, а не всю разметку обёртки на каждый токен (на странице цветов их сотни).
 * Подписи берутся из словаря по языку, а не приходят с каждым токеном.
 */
const TokenItemShell = ({
  id,
  href,
  editHref,
  copy,
  className,
  copyClassName = 'tb:top-6 tb:right-6',
  copyTone,
  stack = false,
  footer = false,
  style,
  children,
}: TokenItemShellProps) => {
  const t = useClientText().site;
  const root = useRef<HTMLDivElement>(null);
  // Кнопки — только у плиток рядом с экраном: в HTML страницы с сотнями токенов их нет.
  const near = useInView(root);
  const router = useRouter();
  const tone = copyTone && TONE_HOVER[copyTone];
  const icon = copyTone && TONE_ICON[copyTone];
  const buttons = (
    <>
      {near && editHref && (
        <TokenEditButton
          href={editHref}
          id={id}
          className={copyTone && TONE_HOVER[copyTone]}
          textClassName={copyTone && TONE_ICON[copyTone]}
        />
      )}
      {near && (
        <CopyButton
          value={copy}
          label={t.copy}
          copiedLabel={t.copied}
          className={copyTone && TONE_HOVER[copyTone]}
          textClassName={copyTone && TONE_ICON[copyTone]}
        />
      )}
    </>
  );
  if (footer) {
    return (
      <div
        ref={root}
        className={className}
        style={style}
      >
        <Tooltip content={`${t.openToken}: ${id}`}>
          <Link
            href={href}
            scroll={false}
            className='tb:flex tb:min-w-0 tb:grow tb:flex-col tb:gap-y-10 tb:rounded-8'
          >
            {children}
          </Link>
        </Tooltip>
        {/* Кнопки делят строку поровну: открыть карточку, править (в dev), скопировать. Место есть и до их появления. */}
        <div className='tb:relative tb:flex tb:h-26 tb:w-full tb:items-center tb:gap-x-4'>
          {near && (
            <>
              <Tooltip content={t.openToken}>
                <Button
                  size='xs'
                  color='secondary'
                  theme='ghost'
                  leftIcon={ArrowsPointingOutIcon}
                  aria-label={`${t.openToken}: ${id}`}
                  onClick={() => router.push(href, { scroll: false })}
                  textClassName={icon}
                  className={clsx('tb:w-full! tb:min-w-0 tb:flex-1', tone)}
                />
              </Tooltip>
              {editHref && (
                <TokenEditButton
                  href={editHref}
                  id={id}
                  wide
                  className={tone}
                  textClassName={icon}
                />
              )}
              <CopyButton
                value={copy}
                label={t.copy}
                copiedLabel={t.copied}
                wide
                className={tone}
                textClassName={icon}
              />
            </>
          )}
        </div>
      </div>
    );
  }
  return (
    <div
      ref={root}
      className={stack ? 'tb:flex tb:flex-col tb:items-center tb:gap-y-6' : 'tb:relative tb:flex'}
    >
      <Tooltip content={`${t.openToken}: ${id}`}>
        <Link
          href={href}
          scroll={false}
          className={clsx('tb:relative tb:grow', className)}
          style={style}
        >
          {children}
        </Link>
      </Tooltip>
      <div
        className={clsx(
          'tb:flex tb:items-center',
          !stack && 'tb:absolute tb:z-10',
          !stack && copyClassName,
          // В столбце место под кнопки держим и до их появления: без скачка вёрстки.
          stack && !near && 'tb:h-26'
        )}
      >
        {buttons}
      </div>
    </div>
  );
};

export default TokenItemShell;
