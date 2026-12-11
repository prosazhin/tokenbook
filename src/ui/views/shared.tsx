import clsx from 'clsx';
import Link from '../Link.tsx';
import type { CSSProperties, ReactNode } from 'react';
import type { GroupModel, SectionModel, TokenbookModel, TokenModel } from '../../core/types.ts';
import { modeTitle, type Messages } from '../../i18n.ts';
import CopyButton from '../CopyButton.tsx';
import HeadingAnchor from '../HeadingAnchor.tsx';
import TokenEditButton from '../TokenEditButton.tsx';
import Tip from '../Tip.tsx';
import type { LinkOptions } from '../markdown.ts';
import { deprecationNote, ValueSwatch } from '../parts.tsx';
import Rules from '../Rules.tsx';
import { modeItem } from '../theme-script.ts';
import TokenItemShell from './TokenItemShell.tsx';
import {
  anchor,
  copyText,
  editHref,
  firstValue,
  relativeName,
  sectionBlocks,
  SHADOW_STAGE,
  tokenHref,
  varName,
} from '../utils.ts';
import { TokenPreview } from './previews.tsx';

export interface ViewProps {
  model: TokenbookModel;
  section: SectionModel;
  /** Куда смонтирована документация — для ссылок на карточки токенов. */
  route: string;
  /** basePath и слэш для обычных ссылок (в правилах). */
  links?: LinkOptions;
  t: Messages;
}

/** Заголовок блока; с `id` — якорь и `#` для копирования ссылки, как в документации. */
export const Heading = ({
  id,
  level = 2,
  children,
  meta,
  action,
  t,
}: {
  id?: string;
  /** 2 — блок страницы (24px), 3 — группа раздела на странице токенов (20px), 4 — вложенная группа (16px). */
  level?: 2 | 3 | 4;
  children: ReactNode;
  meta?: ReactNode;
  /** Кнопка у правого края строки заголовка (например, «Добавить правило»). */
  action?: ReactNode;
  /** Подписи для `#`; без них `#` не показывается. */
  t?: Messages;
}) => {
  const Tag = level === 2 ? 'h2' : level === 3 ? 'h3' : 'h4';
  return (
    <div className='tb:mb-16 tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-4'>
      <Tag
        id={id}
        className={clsx(
          'tb:group/heading tb:text-text-primary tb:scroll-mt-(--tb-top)',
          level === 2 ? 'tb:text-h24' : level === 3 ? 'tb:text-h20' : 'tb:text-tm16'
        )}
      >
        {children}
        {id && t && (
          <HeadingAnchor
            id={id}
            label={t.copyLink}
            copiedLabel={t.linkCopied}
          />
        )}
      </Tag>
      {meta && <span className='tb:text-t14 tb:text-text-primary'>{meta}</span>}
      {action && <div className='tb:ml-auto'>{action}</div>}
    </div>
  );
};

/** Имя токена относительно группы; устаревший — зачёркнут, пояснение во всплывающей подсказке. */
export const TokenName = ({
  token,
  base,
  t,
}: {
  token: TokenModel;
  base: GroupModel | string[];
  t?: Messages;
}) => {
  if (!token.deprecated) return <>{relativeName(token, base)}</>;
  const className = 'tb:decoration-danger-300 tb:line-through tb:decoration-2';
  return t ? (
    <Tip
      content={deprecationNote(token, t.deprecated) ?? t.deprecated}
      className={className}
    >
      {relativeName(token, base)}
    </Tip>
  ) : (
    <span className={className}>{relativeName(token, base)}</span>
  );
};

/** Правило группы под её заголовком. Правила корневых групп показывает шапка раздела. */
export const GroupRules = ({ group, view }: { group: GroupModel; view: ViewProps }) =>
  group.path.length > 1 ? (
    <Rules
      ruleKey={group.id}
      markdown={view.model.rules[group.id]}
      model={view.model}
      route={view.route}
      links={view.links}
      className='tb:mb-16'
    />
  ) : null;

/** Кнопки правки токенов нужны только в `dev`: в статичную сборку и на сайт они не попадают. */
const editable = (model: TokenbookModel) => model.preview && process.env.TOKENBOOK_BUILD !== '1';

export const Block = ({ children, className }: { children: ReactNode; className?: string }) => (
  <section className={clsx('tb:mb-48 tb:last:mb-0', className)}>{children}</section>
);

/**
 * Токен в виде раздела: клик открывает карточку (диалог), кнопка копирования видна всегда.
 * `copyClassName` — где кнопка внутри токена; `stack` — кнопка под токеном (узкие столбцы).
 */
export const TokenItem = ({
  token,
  view,
  className,
  copyClassName,
  copyTone,
  stack = false,
  footer = false,
  children,
  style,
}: {
  token: TokenModel;
  view: ViewProps;
  className?: string;
  copyClassName?: string;
  /** Цветной фон под кнопками: значки и подсветка при наведении подбираются под него, а не под тему сайта. */
  copyTone?: 'light' | 'dark';
  stack?: boolean;
  /** Кнопки строкой внизу карточки. */
  footer?: boolean;
  children: ReactNode;
  style?: CSSProperties;
}) => (
  <TokenItemShell
    id={token.id}
    href={tokenHref(view.route, view.section, token)}
    editHref={editable(view.model) ? editHref(view.route, view.section.id, token.id) : undefined}
    copy={copyText(token)}
    className={className}
    copyClassName={copyClassName}
    copyTone={copyTone}
    stack={stack || undefined}
    footer={footer || undefined}
    style={style}
  >
    {children}
  </TokenItemShell>
);

/**
 * Сетка карточек токенов: не больше трёх в ряд — по пять в ряд длинные значения слипаются. Обычные — по две
 * на телефоне, широкие (типографика) — по одной. Пять колонок и больше — только у образцов цвета.
 */
export const TileGrid = ({ wide = false, children }: { wide?: boolean; children: ReactNode }) => (
  <div
    className={clsx(
      'tb:sm-min:grid-cols-2 tb:lg-min:grid-cols-3 tb:grid tb:gap-12',
      wide ? 'tb:grid-cols-1' : 'tb:grid-cols-2'
    )}
  >
    {children}
  </div>
);

/**
 * Карточка токена в разделе — одна форма для всех видов: образец сверху, под ним имя, значение
 * и CSS-переменная. Клик открывает карточку в диалоге; «Править» и «Копировать» — строкой внизу карточки.
 */
export const TokenTile = ({
  token,
  view,
  base,
  preview,
  value,
  title,
  stage,
  stageClassName,
  className,
}: {
  token: TokenModel;
  /** Дополнительный класс карточки (например, `tb-motion-trigger`). */
  className?: string;
  /** Своя подпись вместо имени токена (брейкпоинт — имя диапазона). */
  title?: ReactNode;
  view: ViewProps;
  /** Группа, от которой считается короткое имя. */
  base: GroupModel | string[];
  preview: ReactNode;
  /** Подпись значения; по умолчанию — значения по темам или первое значение. */
  value?: ReactNode;
  /** Свой фон образца (тени — всегда на светлом). */
  stage?: string;
  stageClassName?: string;
}) => {
  const { model } = view;
  const modes = token.themed ? model.modes : [];
  return (
    <TokenItem
      token={token}
      view={view}
      footer
      className={clsx('tb-tile', className)}
    >
      <span
        className={clsx('tb-tile-stage', !stage && 'tb:bg-secondary-50', stageClassName)}
        style={stage ? { background: stage } : undefined}
      >
        {preview}
      </span>
      <span className='tb-tile-body'>
        <span className='tb-tile-name'>
          {title ?? (
            <TokenName
              token={token}
              base={base}
              t={view.t}
            />
          )}
        </span>
        {value ??
          (modes.length > 1 ? (
            modes.map((mode) => (
              <span
                key={mode}
                className='tb-tile-value'
                {...modeItem(mode)}
              >
                <span className='tb:text-text-secondary'>{modeTitle(mode, model)}: </span>
                {token.modes[mode]?.css ?? '—'}
              </span>
            ))
          ) : (
            <span className='tb-tile-value'>{firstValue(token)?.css}</span>
          ))}
        <Var token={token} />
      </span>
    </TokenItem>
  );
};

/** Карточки токенов группы с образцом от вида раздела. */
export const TokenTiles = ({
  group,
  view,
  preview,
  wide,
  stage,
}: {
  group: GroupModel;
  view: ViewProps;
  preview: (token: TokenModel, index: number) => ReactNode;
  wide?: boolean;
  stage?: string;
}) => (
  <TileGrid wide={wide}>
    {group.tokens.map((token, index) => (
      <TokenTile
        key={token.id}
        token={token}
        view={view}
        base={group.path}
        preview={preview(token, index)}
        stage={stage}
      />
    ))}
  </TileGrid>
);

/** Карточки токенов без своего вида раздела: образец по типу (рамка, градиент, начертание) или значение крупно. */
export const ValueTiles = ({ group, view }: { group: GroupModel; view: ViewProps }) => (
  <TokenTiles
    group={group}
    view={view}
    stage={group.tokens.some((token) => token.type === 'shadow') ? SHADOW_STAGE : undefined}
    preview={(token) => {
      const value = firstValue(token);
      return (
        <TokenPreview
          type={token.type}
          css={value?.css ?? ''}
          fields={value?.fields}
          sample={view.t.sample}
        />
      );
    }}
  />
);

export const Var = ({ token }: { token: TokenModel }) => (
  <code className='tb-var'>{varName(token)}</code>
);

/** Универсальная таблица: название, значение (по темам), CSS-переменная. */
export const TokenTable = ({
  group,
  base,
  view,
}: {
  group: GroupModel;
  base: string[];
  view: ViewProps;
}) => {
  const { model, t } = view;
  const themed = group.tokens.some((token) => token.themed);
  const modes = themed ? model.modes : [null];

  return (
    <div className='tb:border-secondary-200 tb:overflow-x-auto tb:rounded-12 tb:border'>
      <table className='tb:text-t14 tb:min-w-480'>
        <thead>
          <tr className='tb:bg-secondary-50 tb:text-tm12 tb:text-text-secondary tb:text-left'>
            <th className='tb:w-1/4 tb:px-16 tb:py-10 tb:font-medium'>{t.name}</th>
            {modes.map((mode) => (
              <th
                key={mode ?? 'value'}
                className='tb:px-16 tb:py-10 tb:font-medium'
                {...modeItem(mode)}
              >
                {mode ? modeTitle(mode, model) : t.value}
              </th>
            ))}
            <th className='tb:w-[30%] tb:px-16 tb:py-10 tb:font-medium'>{t.variable}</th>
          </tr>
        </thead>
        <tbody>
          {group.tokens.map((token) => (
            <tr
              key={token.id}
              className='tb:border-secondary-200 tb:border-t tb:align-baseline'
            >
              <td className='tb:text-tm14 tb:text-text-primary tb:px-16 tb:py-10 tb:whitespace-nowrap'>
                <Link
                  href={tokenHref(view.route, view.section, token)}
                  scroll={false}
                  className='tb-link'
                >
                  <TokenName
                    token={token}
                    base={base}
                    t={t}
                  />
                </Link>
              </td>
              {modes.map((mode) => {
                const value =
                  mode === null
                    ? firstValue(token)
                    : Object.hasOwn(token.modes, mode)
                      ? token.modes[mode]
                      : undefined;
                return (
                  <td
                    key={mode ?? 'value'}
                    className='tb:px-16 tb:py-10'
                    {...modeItem(mode)}
                  >
                    <span className='tb:flex tb:items-start tb:gap-x-8'>
                      {value && (
                        <ValueSwatch
                          type={token.type}
                          css={value.css}
                        />
                      )}
                      <code className='tb:text-t12 tb:text-text-primary tb:break-all'>
                        {value?.css}
                      </code>
                    </span>
                    {value?.aliases[0] && (
                      <div className='tb:text-t12 tb:text-text-secondary'>{`{${value.aliases[0]}}`}</div>
                    )}
                  </td>
                );
              })}
              <td className='tb:px-16 tb:py-10'>
                <span className='tb:flex tb:items-center tb:gap-x-8'>
                  <Var token={token} />
                  <span className='tb:flex tb:items-center'>
                    {editable(model) && (
                      <TokenEditButton
                        href={editHref(view.route, view.section.id, token.id)}
                        id={token.id}
                      />
                    )}
                    <CopyButton
                      value={copyText(token)}
                      label={t.copy}
                      copiedLabel={t.copied}
                    />
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/** Обходит группы секции и рендерит каждую через `render`, подставляя заголовок и правило. */
export const GroupList = ({
  section,
  view,
  render,
}: {
  section: SectionModel;
  view: ViewProps;
  render: (group: GroupModel) => ReactNode;
}) => (
  <>
    {sectionBlocks(section).map(({ group, title }) => (
      <Block key={group.id}>
        {title && (
          <Heading
            id={anchor(group)}
            level={group.path.length > 1 ? 4 : 3}
            meta={group.description}
            t={view.t}
          >
            {title}
          </Heading>
        )}
        <GroupRules
          group={group}
          view={view}
        />
        {render(group)}
      </Block>
    ))}
  </>
);
