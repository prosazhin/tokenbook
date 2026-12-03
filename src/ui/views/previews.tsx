// Образец значения токена — один для плитки в списке и для карточки токена в окне, чтобы они не расходились.
// Размеры, контейнеры, колонки и брейкпоинты — одним видом: тонкая скруглённая линия (8px) на дорожке.
// Без серверных зависимостей и хуков: файл импортируют и серверные виды, и клиентская карточка.

import type { ViewType } from '../../core/types.ts';
import { toPixels } from '../../core/format.ts';
import { DashLine } from '../parts.tsx';
import { SHADOW_STAGE } from '../utils.ts';

/** Подложка образца: тени — всегда на светлой, иначе тень не видно в тёмной теме. */
export const previewStage = (type: string, view?: ViewType) =>
  type === 'shadow' || view === 'shadow' ? SHADOW_STAGE : undefined;

/** Доля прозрачности: `0.4` или `40%`. */
const opacityOf = (css: string) => (css.endsWith('%') ? parseFloat(css) / 100 : Number(css));

export interface TokenPreviewProps {
  type: string;
  css: string;
  fields?: Record<string, string>;
  /** Вид раздела: от него зависит образец размеров (отступ, скругление, обводка, колонки…). */
  view?: ViewType;
  /** Ширина полосы размера или блока контейнера, если её считает группа (масштаб по самому большому). */
  width?: string;
  /** Текст образца стиля текста. */
  sample: string;
  /** Шрифт по умолчанию для стиля текста без своего. */
  family?: string;
}

/**
 * Образец по типу токена и виду раздела. Цвета сюда не входят: у них свои образцы (плашка в списке,
 * заливка по темам в карточке). Значение, которое не нарисовать, показывается текстом крупно.
 */
export const TokenPreview = ({
  type,
  css,
  fields = {},
  view,
  width,
  sample,
  family,
}: TokenPreviewProps) => {
  switch (type) {
    case 'shadow':
      return (
        <span
          className='tb:block tb:size-56 tb:rounded-8 tb:bg-white'
          style={{ boxShadow: css }}
        />
      );
    case 'gradient':
      return (
        <span
          className='tb:block tb:h-48 tb:w-3/4 tb:rounded-8'
          style={{ background: css }}
        />
      );
    case 'border':
      return fields.dashArray ? (
        <span className='tb:block tb:w-3/4'>
          <DashLine fields={fields} />
        </span>
      ) : (
        <span
          className='tb:block tb:h-40 tb:w-3/4 tb:rounded-8'
          style={{ border: css }}
        />
      );
    case 'typography':
      return (
        <span
          className='tb:text-text-primary tb:line-clamp-2 tb:w-full tb:px-16 tb:break-words'
          style={{
            fontFamily: fields.fontFamily ?? family,
            fontSize: fields.fontSize,
            lineHeight: fields.lineHeight,
            fontWeight: fields.fontWeight,
            letterSpacing: fields.letterSpacing,
          }}
        >
          {sample}
        </span>
      );
    case 'fontFamily':
    case 'fontWeight':
      return (
        <span
          className='tb:text-text-primary tb:text-[40px] tb:leading-none'
          style={
            type === 'fontFamily' ? { fontFamily: css } : { fontWeight: css, fontFamily: family }
          }
        >
          Aa
        </span>
      );
  }

  if (view === 'opacity' && Number.isFinite(opacityOf(css))) {
    return (
      <span className='tb-checker tb:block tb:size-64 tb:overflow-hidden tb:rounded-8'>
        <span
          className='tb:block tb:size-full'
          style={{ background: '#000', opacity: opacityOf(css) }}
        />
      </span>
    );
  }
  if (view === 'column' && Number.isFinite(Number(css))) {
    const count = Math.min(Math.max(Math.round(Number(css)) || 0, 1), 24);
    return (
      <span
        className='tb:grid tb:h-8 tb:w-[calc(100%-24px)] tb:gap-x-4'
        style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: count }, (_, index) => (
          <span
            key={index}
            className='tb:bg-primary-300 tb:block tb:rounded-999'
          />
        ))}
      </span>
    );
  }

  const pixels = toPixels(css);
  if (view === 'container' && (pixels !== null || css.endsWith('%'))) {
    return (
      <span className='tb:bg-secondary-200 tb:flex tb:h-8 tb:w-[calc(100%-24px)] tb:justify-center tb:rounded-999'>
        <span
          className='tb:bg-primary-300 tb:block tb:rounded-999'
          style={{ width: width ?? (css.endsWith('%') ? css : '80%') }}
        />
      </span>
    );
  }
  if (pixels !== null && view === 'radius') {
    return (
      <span
        className='tb:border-text-primary tb:block tb:size-64 tb:border-2'
        style={{ borderRadius: css }}
      />
    );
  }
  if (pixels !== null && view === 'stroke') {
    return (
      <span
        className='tb:bg-text-primary tb:block tb:w-3/4'
        style={{ height: css }}
      />
    );
  }
  if (pixels !== null && type === 'dimension') {
    // Ноль — пустой образец: рисовать нечего.
    if (pixels <= 0) return null;
    return (
      <span className='tb:bg-secondary-200 tb:block tb:h-8 tb:w-[calc(100%-24px)] tb:overflow-hidden tb:rounded-999'>
        <span
          className='tb:bg-primary-300 tb:block tb:h-8 tb:max-w-full tb:rounded-999'
          style={{ width: width ?? `${pixels}px` }}
        />
      </span>
    );
  }
  return (
    <span className='tb:text-t16 tb:text-text-primary tb:line-clamp-3 tb:px-12 tb:text-center tb:break-all'>
      {css}
    </span>
  );
};
