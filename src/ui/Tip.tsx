'use client';

import { Tooltip } from '@prosazhin/pbcomponents';
import type { ReactNode } from 'react';

/**
 * Подсказка над текстом для серверных компонентов. Тултип дизайн-системы не рисует дочерний
 * элемент, если его создал сервер, — поэтому элемент создаётся здесь, на клиенте.
 */
const Tip = ({
  content,
  className,
  children,
}: {
  content: string;
  className?: string;
  children: ReactNode;
}) => (
  <Tooltip content={content}>
    <span className={className}>{children}</span>
  </Tooltip>
);

export default Tip;
