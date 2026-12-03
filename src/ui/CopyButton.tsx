'use client';

import { CheckIcon, Square2StackIcon } from '@heroicons/react/16/solid';
import { Button, Tooltip } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';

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
  const [copied, setCopied] = useState(false);
  const [hover, setHover] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1200);
  };

  return (
    <Tooltip
      content={copied ? copiedLabel : label}
      open={copied || hover}
      onOpenChange={setHover}
    >
      <Button
        size='xs'
        color='secondary'
        theme={theme}
        leftIcon={copied ? CheckIcon : Square2StackIcon}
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
