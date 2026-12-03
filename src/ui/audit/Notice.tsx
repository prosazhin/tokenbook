'use client';

import { Alert } from '@prosazhin/pbcomponents';
import type { ReactNode } from 'react';

/** Плашка `Alert` библиотеки: цвет — уровень или нейтральный, заголовок необязателен: без него текст идёт обычным описанием, и плашка остаётся компактной. Compound-часть Alert доступна только клиенту. */
const Notice = ({
  color,
  title,
  children,
}: {
  color: 'secondary' | 'success' | 'warning' | 'danger';
  title?: string;
  children: ReactNode;
}) => (
  <Alert color={color}>
    {title && <Alert.Title className='tb:text-tm16!'>{title}</Alert.Title>}
    <Alert.Description>{children}</Alert.Description>
  </Alert>
);

export default Notice;
