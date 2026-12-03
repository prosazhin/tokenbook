import { Collapse, Progress } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import type { ReactNode } from 'react';
import type { AuditLevel } from '../../core/audit.ts';
import { modelTokens } from '../../core/tree.ts';
import type { TokenbookModel } from '../../core/types.ts';
import { modeTitle } from '../../i18n.ts';
import type { AuditMessages } from '../../i18n-audit.ts';
import { ModePanel, ModeScope, ModeToggle } from '../ModeScope.tsx';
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

/** Список тегов токенов: первые `limit` сразу, остальные в раскрывающемся блоке библиотеки. */
export const TagList = ({
  ids,
  link,
  a,
  limit = 40,
}: {
  ids: string[];
  link: AuditProps['link'];
  a: AuditMessages;
  limit?: number;
}) => {
  const list = (items: string[]) => (
    <ul className='tb:flex tb:flex-wrap tb:gap-8'>
      {items.map((id) => (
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
  return (
    <>
      {list(ids.slice(0, limit))}
      {ids.length > limit && (
        <Collapse summary={a.showAll(ids.length - limit)}>{list(ids.slice(limit))}</Collapse>
      )}
    </>
  );
};

/**
 * Одна проверка: правило сразу под заголовком блока, итог в `Notice` цветом уровня.
 * Заголовок и уровень рисует страница аудита, поэтому здесь они не повторяются.
 */
export const CheckSection = ({
  level,
  stat,
  rule,
  fix,
  children,
}: {
  level: AuditLevel;
  stat: string;
  rule: string;
  /** Что делать с результатом; пусто — делать нечего, плашка остаётся одной строкой. */
  fix?: string;
  children: ReactNode;
}) => (
  <section className='tb:flex tb:flex-col tb:gap-y-24'>
    <div className='tb:flex tb:flex-col tb:gap-y-16'>
      <p className='tb:text-t16 tb:text-text-secondary tb:max-w-680'>{rule}</p>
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
    </div>
    {children}
  </section>
);

/** Темы блока: одна панель за раз, переключатель «Светлая / Тёмная» над ней; с одной темой переключателя нет. */
export const ModeGroup = ({
  modes,
  model,
  children,
}: {
  modes: string[];
  model: TokenbookModel;
  children: ReactNode;
}) => (
  <ModeScope modes={modes}>
    <div className='tb:flex tb:flex-col tb:gap-y-12'>
      <ModeToggle
        modes={modes.map((id) => ({ id, title: modeTitle(id, model) }))}
        label={model.locale === 'ru' ? 'Тема' : 'Theme'}
      />
      {children}
    </div>
  </ModeScope>
);

/** Панель одной темы на её фоне; название темы — в переключателе над блоком. */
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
    <ModePanel mode={mode}>
      <section
        className={clsx(
          'tb:flex tb:flex-col tb:gap-y-20 tb:rounded-16 tb:border tb:p-20 tb:desktop:p-24',
          light
            ? 'tb:border-white/16 tb:text-white'
            : 'tb:border-gray-blue-900/12 tb:text-gray-blue-900'
        )}
        style={{ background: surface }}
        {...modeItem(single ? null : mode)}
      >
        {children}
      </section>
    </ModePanel>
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
    <div className='tb:relative tb:min-w-0 tb:flex-1'>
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
          className='tb:absolute tb:-top-2 tb:h-12 tb:w-1'
          style={{ left: `${at(mark).toFixed(1)}%`, background: 'currentColor', opacity: 0.6 }}
        />
      ))}
    </div>
  );
};

/** Таблица проверки в стиле таблиц токенов: рамка со скруглением, серая шапка, строки с линиями. Пустая подпись шапки — столбец без заголовка. */
export const AuditTable = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <div className='tb:border-secondary-200 tb:overflow-x-auto tb:rounded-12 tb:border'>
    <table className='tb:text-t14 tb:min-w-480 tb:w-full'>
      <thead>
        <tr className='tb:bg-secondary-50 tb:text-tm12 tb:text-text-secondary tb:text-left'>
          {head.map((title, index) => (
            <th
              key={index}
              className='tb:px-16 tb:py-10 tb:font-medium'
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
                className='tb:px-16 tb:py-10'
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

/** Показать первые `limit` элементов, остальные — в раскрывающемся блоке библиотеки. */
export const Rows = <T,>({
  items,
  limit,
  render,
  a,
}: {
  items: T[];
  limit: number;
  render: (item: T) => ReactNode;
  a: AuditMessages;
}) => (
  <>
    <ul className='tb:flex tb:flex-col tb:gap-y-12'>{items.slice(0, limit).map(render)}</ul>
    {items.length > limit && (
      <Collapse summary={a.showAll(items.length - limit)}>
        <ul className='tb:flex tb:flex-col tb:gap-y-12'>{items.slice(limit).map(render)}</ul>
      </Collapse>
    )}
  </>
);
