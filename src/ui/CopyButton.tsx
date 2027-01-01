'use client';

import { CheckIcon, Square2StackIcon } from '@heroicons/react/16/solid';
import { Button, Tooltip } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { useClientText } from './ClientText.tsx';

interface CopyButtonProps {
  value: string;
  label: string;
  copiedLabel: string;
  className?: string;
  /** Вид кнопки: тихая без фона (по умолчанию) или с обводкой — рядом с другой такой же кнопкой. */
  theme?: 'ghost' | 'border';
  /** Цвет значка поверх цветного фона (образец цвета). */
  textClassName?: string;
  /** Растянуть на свою долю строки кнопок (низ плитки токена). */
  wide?: boolean;
}

/** Кнопка «скопировать в буфер» (Button + Tooltip pbcomponents): тихая, без фона; после клика — галочка. */
const CopyButton = ({
  value,
  label,
  copiedLabel,
  className,
  theme = 'ghost',
  textClassName,
  wide = false,
}: CopyButtonProps) => {
  const { copyFailed } = useClientText().site;
  const [result, setResult] = useState<{ value: string; status: 'copied' | 'failed' }>();
  const status = result?.value === value ? result.status : undefined;
  const attempt = useRef(0);
  const [hover, setHover] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () => () => {
      attempt.current++;
      clearTimeout(timer.current);
    },
    []
  );

  const copy = async () => {
    const current = ++attempt.current;
    clearTimeout(timer.current);
    setResult(undefined);
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      if (current !== attempt.current) return;
      setResult({ value, status: 'failed' });
      timer.current = setTimeout(() => setResult(undefined), 6000);
      return;
    }
    if (current !== attempt.current) return;
    setResult({ value, status: 'copied' });
    timer.current = setTimeout(() => setResult(undefined), 1200);
  };

  return (
    <Tooltip
      content={
        status === 'failed' ? (
          <span
            role='alert'
            className='tb:block'
          >
            {copyFailed}
          </span>
        ) : status ? (
          copiedLabel
        ) : (
          label
        )
      }
      open={Boolean(status) || hover}
      onOpenChange={setHover}
    >
      <Button
        size='xs'
        color='secondary'
        theme={theme}
        leftIcon={status === 'copied' ? CheckIcon : Square2StackIcon}
        aria-label={label}
        onClick={copy}
        textClassName={textClassName}
        // Ширина — по иконке (у Button max-xs:w-full).
        className={clsx(
          wide ? 'tb:w-full! tb:min-w-0 tb:flex-1' : 'tb:w-auto! tb:shrink-0',
          className
        )}
      />
    </Tooltip>
  );
};

export default CopyButton;
