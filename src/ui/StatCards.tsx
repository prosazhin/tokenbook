import clsx from 'clsx';

export interface Stat {
  label: string;
  /** Сколько из скольки: число `part` стоит в кольце, `total` — в подписи «из N». */
  part: number;
  total: number;
  /** Цвет кольца и числа: по умолчанию обычный. */
  tone?: 'primary' | 'success' | 'warning' | 'danger';
}

const TONE = {
  primary: 'tb:text-primary-400',
  success: 'tb:text-success-300',
  warning: 'tb:text-warning-300',
  danger: 'tb:text-red-500',
} as const;

const SIZE = 72;
const STROKE = 8;

/** Круговая диаграмма доли: серое кольцо, цветная дуга от 12 часов по часовой стрелке и число внутри. */
export const Ring = ({
  part,
  total,
  tone,
  label,
  size = SIZE,
}: {
  part: number;
  total: number;
  tone?: Stat['tone'];
  label: string;
  size?: number;
}) => {
  const ratio = total > 0 ? Math.min(Math.max(part / total, 0), 1) : 0;
  const radius = (SIZE - STROKE) / 2;
  const length = 2 * Math.PI * radius;
  // Скруглённые края выступают на полтолщины с каждой стороны, поэтому дугу укорачиваем на толщину.
  const arc = ratio >= 1 ? length : Math.max(ratio * length - STROKE, 0);
  return (
    <span
      className={clsx(
        'tb:relative tb:inline-flex tb:shrink-0 tb:items-center tb:justify-center',
        tone ? TONE[tone] : 'tb:text-text-primary'
      )}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role='img'
        aria-label={label}
        className='tb:size-full'
      >
        <title>{label}</title>
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={radius}
          fill='none'
          stroke='currentColor'
          strokeWidth={STROKE}
          className='tb:text-secondary-200'
        />
        {ratio > 0 && (
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={radius}
            fill='none'
            stroke='currentColor'
            strokeWidth={STROKE}
            strokeLinecap={ratio >= 1 ? 'butt' : 'round'}
            strokeDasharray={`${arc} ${length}`}
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          />
        )}
      </svg>
      <span
        aria-hidden
        className='tb:text-tm16 tb:absolute tb:tabular-nums tb:tracking-[-0.02em]'
      >
        {part}
      </span>
    </span>
  );
};

/**
 * Сводка страницы: карточка на показатель — кольцо с числом и подпись «из N». Один вид для правил, аудита и обзора.
 * По умолчанию три карточки или пять и больше выстраиваются в три колонки на широком экране.
 */
const StatCards = ({
  items,
  of,
  className,
  twoColumns = false,
}: {
  items: Stat[];
  /** Подпись «из N» на языке сайта. */
  of: (total: number) => string;
  className?: string;
  twoColumns?: boolean;
}) => (
  <dl
    className={clsx(
      'tb:grid tb:gap-12',
      twoColumns ? 'tb:grid-cols-2' : 'tb:grid-cols-1 tb:sm-min:grid-cols-2',
      !twoColumns && (items.length === 3 || items.length >= 5) && 'tb:lg-min:grid-cols-3',
      className
    )}
  >
    {items.map(({ label, part, total, tone }) => (
      <div
        key={label}
        className={clsx(
          'tb:border-secondary-200 tb:flex tb:items-center tb:gap-x-16 tb:rounded-12 tb:border tb:p-16',
          twoColumns &&
            'tb:wrap-anywhere tb:max-sm-min:flex-col tb:max-sm-min:items-start tb:max-sm-min:gap-y-8'
        )}
      >
        <Ring
          part={part}
          total={total}
          tone={tone}
          label={`${part} ${of(total)}`}
        />
        <div className='tb:flex tb:min-w-0 tb:flex-col tb:gap-y-2'>
          <dt className='tb:text-tm16 tb:text-text-primary'>{label}</dt>
          <dd className='tb:text-t14 tb:text-text-secondary'>{of(total)}</dd>
        </div>
      </div>
    ))}
  </dl>
);

export default StatCards;
