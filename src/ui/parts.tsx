// Небольшие части без серверных зависимостей: нужны и страницам, и клиентскому диалогу токена.

import { Badge } from '@prosazhin/pbcomponents';
import type { CSSProperties } from 'react';
import { toPixels } from '../core/format.ts';
import type { TokenModel } from '../core/types.ts';

/** Пояснение `$deprecated` для подсказки: `Устарел: чем заменить`. */
export const deprecationNote = (token: TokenModel, label: string) =>
  token.deprecated
    ? `${label}${typeof token.deprecated === 'string' ? `: ${token.deprecated}` : ''}`
    : undefined;

/** Плашка «Устарел» с пояснением, чем заменить. */
export const DeprecatedBadge = ({ token, label }: { token: TokenModel; label: string }) =>
  token.deprecated ? (
    <span className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-8 tb:gap-y-4'>
      <Badge
        size='xs'
        color='danger'
        theme='light'
      >
        {label}
      </Badge>
      {typeof token.deprecated === 'string' && (
        <span className='tb:text-t14 tb:text-text-primary'>{token.deprecated}</span>
      )}
    </span>
  ) : null;

/** Маленький образец для значений, которые не показать текстом: цвет, градиент, обводка, тень. */
export const ValueSwatch = ({ type, css }: { type: string; css: string }) => {
  const style: CSSProperties | null =
    type === 'color' || type === 'gradient'
      ? { background: css }
      : type === 'border'
        ? { border: css }
        : type === 'shadow'
          ? { boxShadow: css, background: '#ffffff' }
          : null;
  if (!style) return null;
  return (
    <span
      aria-hidden
      className='tb:border-secondary-200 tb:block tb:size-16 tb:shrink-0 tb:rounded-4 tb:border'
      style={style}
    />
  );
};

/** Линия с точным рисунком штриха (`dashArray`, `lineCap`) — то, что CSS-рамка не умеет. */
export const DashLine = ({ fields }: { fields: Record<string, string> }) => {
  // Ширина в px: `0.125rem` → 2.
  const width = toPixels(fields.width ?? '') || 2;
  const height = Math.max(width, 2) * 4;
  return (
    <svg
      aria-hidden
      className='tb:text-text-primary tb:block tb:w-full'
      height={height}
    >
      <line
        x1={width}
        x2='100%'
        y1={height / 2}
        y2={height / 2}
        style={{
          stroke: fields.color ?? 'currentColor',
          strokeWidth: width,
          strokeDasharray: fields.dashArray,
          strokeLinecap: (fields.lineCap as CSSProperties['strokeLinecap']) ?? 'butt',
        }}
      />
    </svg>
  );
};
