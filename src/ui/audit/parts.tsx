import { Progress } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import type { ReactNode } from 'react';
import type { AuditLevel } from '../../core/audit.ts';
import { modelTokens } from '../../core/tree.ts';
import type { TokenbookModel } from '../../core/types.ts';
import { modeTitle } from '../../i18n.ts';
import type { AuditMessages } from '../../i18n-audit.ts';
import { modeItem } from '../theme-script.ts';
import { surfaceFor, textOn, tokenHref } from '../utils.ts';
import Notice from './Notice.tsx';
import TokenTag from './TokenTag.tsx';

import { LEVEL_COLOR } from './level-color.ts';

export { LEVEL_COLOR };

/** Заливка шкалы и точки уровня: зелёный, нейтральный, красный (те же цвета, что у колец сводки). */
export const LEVEL_FILL = {
  ok: 'tb:bg-success-300!',
  info: 'tb:bg-basic-300!',
  warning: 'tb:bg-red-500!',
} as const;

/** Свойства блоков аудита: модель, подписи и ссылки на карточки токенов. */
export interface AuditProps {
  model: TokenbookModel;
  a: AuditMessages;
  /** Адрес карточки токена или `undefined`, если токена нет на сайте. */
  link: (id: string) => string | undefined;
}

/** Адреса карточек токенов по id: из первого раздела, где токен показан. */
export const tokenLinks = (model: TokenbookModel, route: string) => {
  const sections = new Map(
    modelTokens(model).map(({ token, section }) => [token.id, tokenHref(route, section, token)])
  );
  return (id: string) => sections.get(id);
};

/** id токена: тег-ссылка на карточку, если токен есть на сайте, иначе бейдж. */
export const TokenId = ({ id, link }: { id: string; link: AuditProps['link'] }) => (
  <TokenTag
    id={id}
    href={link(id)}
    link
  />
);

export const TagList = ({ ids, link }: { ids: string[]; link: AuditProps['link'] }) => (
  <ul className='tb:flex tb:flex-wrap tb:gap-8'>
    {ids.map((id) => (
      <li
        key={id}
        className='tb:max-w-full tb:min-w-0'
      >
        <TokenTag
          id={id}
          href={link(id)}
        />
      </li>
    ))}
  </ul>
);

export const CheckSection = ({
  level,
  stat,
  fix,
  children,
}: {
  level: AuditLevel;
  stat: string;
  /** Что делать с результатом; пусто — делать нечего, плашка остаётся одной строкой. */
  fix?: string;
  children: ReactNode;
}) => (
  <section className='tb:flex tb:flex-col tb:gap-y-24'>
    {fix ? (
      <Notice
        color={LEVEL_COLOR[level]}
        title={stat}
      >
        {fix}
      </Notice>
    ) : (
      <Notice color={LEVEL_COLOR[level]}>{stat}</Notice>
    )}
    {children}
  </section>
);

export const ModeGroup = ({ children }: { children: ReactNode }) => (
  <div className='tb:flex tb:flex-col tb:gap-y-24'>{children}</div>
);

export const ThemePanel = ({
  mode,
  model,
  single,
  children,
}: {
  mode: string;
  model: TokenbookModel;
  single: boolean;
  children: ReactNode;
}) => {
  const surface = surfaceFor(mode, model.surfaces);
  const light = textOn(surface) === 'light';
  return (
    <section
      className={clsx(
        'tb:@container tb:flex tb:min-w-0 tb:flex-col tb:gap-y-20 tb:rounded-16 tb:border tb:p-16 tb:sm-min:p-20',
        light
          ? 'tb:border-white/16 tb:text-white'
          : 'tb:border-gray-blue-900/12 tb:text-gray-blue-900'
      )}
      data-theme={light ? 'dark' : 'light'}
      style={{ background: surface }}
      {...modeItem(single ? null : mode)}
    >
      {(!single || mode !== 'default') && (
        <h4 className='tb:text-tm16 tb:wrap-anywhere'>{modeTitle(mode, model)}</h4>
      )}
      {children}
    </section>
  );
};

/**
 * Шкала-«градусник»: `Progress` библиотеки (заливка до значения) и засечки порогов поверх. Цвет заливки — уровень;
 * текст значения подписывается рядом, поэтому сама шкала для скринридера — полоса с подписью.
 */
export const Gauge = ({
  value,
  min = 0,
  max,
  marks,
  level,
  label,
}: {
  value: number;
  min?: number;
  max: number;
  marks: number[];
  level: AuditLevel;
  label: string;
}) => {
  const at = (x: number) => Math.min(Math.max((x - min) / (max - min), 0), 1) * 100;
  return (
    <div
      className={clsx(
        'tb:relative tb:min-w-0 tb:flex-1',
        marks.length > 0 &&
          'tb:pb-20 tb:@min-[340px]:mt-12 tb:@max-[340px]:order-last tb:@max-[340px]:flex-[1_0_100%]'
      )}
    >
      <Progress
        size='l'
        value={at(value)}
        background={false}
        barClassName={LEVEL_FILL[level]}
        style={{ background: 'rgb(127 127 127 / 0.25)' }}
        aria-label={label}
        aria-valuetext={label}
      />
      {marks.map((mark) => (
        <span
          key={mark}
          aria-hidden
          className='tb:text-t12 tb:absolute tb:-top-2 tb:flex tb:-translate-x-1/2 tb:flex-col tb:items-center tb:gap-y-2 tb:tabular-nums'
          style={{ left: `${at(mark)}%` }}
        >
          <span className='tb:bg-current tb:h-12 tb:w-1' />
          <span className='tb:opacity-75'>{mark}</span>
        </span>
      ))}
    </div>
  );
};

/** Таблица проверки в стиле таблиц токенов: рамка со скруглением, серая шапка, строки с линиями. Пустая подпись шапки — столбец без заголовка. */
export const AuditTable = ({
  head,
  rows,
  stackTokens,
}: {
  head: string[];
  rows: ReactNode[][];
  stackTokens?: boolean;
}) => (
  <div className='tb:border-secondary-200 tb:overflow-x-auto tb:rounded-12 tb:border'>
    <table
      className={clsx(
        'tb:text-t14 tb:w-full',
        stackTokens &&
          'tb:max-sm-min:[&_tr]:grid tb:max-sm-min:[&_tr]:grid-cols-3 tb:max-sm-min:[&_tr]:items-center tb:max-sm-min:[&_tr>:last-child]:col-span-full tb:max-sm-min:[&_tr>:last-child]:pt-0'
      )}
    >
      <thead>
        <tr className='tb:bg-secondary-50 tb:text-tm12 tb:text-text-secondary tb:text-left'>
          {head.map((title, index) => (
            <th
              key={index}
              className='tb:px-8 tb:py-10 tb:sm-min:px-16 tb:font-medium'
            >
              {title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, index) => (
          <tr
            key={index}
            className='tb:border-secondary-200 tb:border-t tb:align-middle'
          >
            {cells.map((cell, column) => (
              <td
                key={column}
                className='tb:px-8 tb:py-10 tb:sm-min:px-16'
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const Rows = <T,>({ items, render }: { items: T[]; render: (item: T) => ReactNode }) => (
  <ul className='tb:flex tb:flex-col tb:gap-y-16'>{items.map(render)}</ul>
);
