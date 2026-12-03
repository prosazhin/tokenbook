'use client';

import { Tooltip } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';

interface HeadingAnchorProps {
  id: string;
  label: string;
  copiedLabel: string;
}

/**
 * `#` у заголовка, как в документации: ведёт на якорь и копирует полную ссылку на него.
 * Виден при наведении на заголовок и в фокусе, на сенсорных экранах — всегда.
 */
const HeadingAnchor = ({ id, label, copiedLabel }: HeadingAnchorProps) => {
  const [copied, setCopied] = useState(false);
  const [hover, setHover] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    const url = new URL(window.location.href);
    url.hash = id;
    try {
      await navigator.clipboard.writeText(url.toString());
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
      <a
        href={`#${id}`}
        onClick={copy}
        aria-label={label}
        className={clsx(
          'tb:hover:text-primary-400 tb:ml-8 tb:font-regular tb:no-underline tb:opacity-0 tb:transition-opacity tb:duration-150 tb:group-hover/heading:opacity-100 tb:focus-visible:opacity-100 tb:[@media(hover:none)]:opacity-100',
          copied ? 'tb:text-success-400 tb:opacity-100' : 'tb:text-text-secondary'
        )}
      >
        #
      </a>
    </Tooltip>
  );
};

export default HeadingAnchor;
