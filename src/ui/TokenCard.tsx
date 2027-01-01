// Карточка токена — содержимое диалога. Без серверных зависимостей: рендерится на клиенте.

import { ArrowRightIcon } from '@heroicons/react/16/solid';
import { Button } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import Link from './Link.tsx';
import type { ComponentProps, ReactNode } from 'react';
import type { CardBlock } from '../core/features.ts';
import { formatColor } from '../core/color-format.ts';
import { colorAlpha } from '../core/format.ts';
import { ruleKeysFor } from '../core/tree.ts';
import { codeNames } from '../core/usage.ts';
import type {
  CodeNameConfig,
  DiffValue,
  Locale,
  ModeValue,
  TokenModel,
  ViewType,
} from '../core/types.ts';
import { useClientText } from './ClientText.tsx';
import type { TokenFinding } from '../core/audit.ts';
import type { HistoryItem } from '../core/history.ts';
import TokenChecks from './audit/TokenChecks.tsx';
import CopyButton from './CopyButton.tsx';
import { useEdit } from './EditContext.tsx';
import dynamic from 'next/dynamic';

import { modeItem } from './theme-script.ts';
import { cardHref, copyText, surfaceFor, textOn } from './utils.ts';
import { curveOf, EasingCurve, MotionDemo } from './views/motion-parts.tsx';
import { previewStage, TokenPreview } from './views/previews.tsx';

// Правка правил — только в dev: в сборке слот просто показывает правило, а код правки в браузер не попадает.
const AskAssistant =
  process.env.TOKENBOOK_BUILD === '1'
    ? () => null
    : dynamic(() => import('./Assistant.tsx').then((m) => m.AskAssistant));

const RuleSlot =
  process.env.TOKENBOOK_BUILD === '1'
    ? ({ children }: { children?: ReactNode }) => children ?? null
    : dynamic(() => import('./RuleEdit.tsx'));

const MOTION = new Set(['duration', 'cubicBezier', 'transition']);

/**
 * Наглядный образец значения: цвет и движение — свои, остальное — тем же компонентом, что плитка
 * в списке (`TokenPreview`), на такой же подложке. Так карточка и список не расходятся.
 */
const Preview = ({
  token,
  value,
  view,
  sample,
}: {
  token: TokenModel;
  value: ModeValue;
  view: ViewType;
  sample: string;
}) => {
  const { css } = value;
  if (token.type === 'color') {
    return (
      <span
        className={clsx(
          'tb:block tb:h-96 tb:overflow-hidden tb:rounded-12',
          colorAlpha(css) < 1 && 'tb-checker'
        )}
      >
        <span
          className='tb:block tb:size-full tb:rounded-12'
          style={{ background: css, boxShadow: 'inset 0 0 0 1px rgb(15 23 42 / 0.08)' }}
        />
      </span>
    );
  }
  if (MOTION.has(token.type)) {
    const curve = curveOf({ ...token, modes: { value } });
    return (
      <span className='tb:flex tb:items-center tb:gap-x-16'>
        {curve !== undefined && (
          <EasingCurve
            value={curve}
            className='tb:h-72 tb:w-48 tb:shrink-0'
          />
        )}
        <span className='tb:block tb:grow'>
          <MotionDemo
            type={token.type}
            css={css}
          />
        </span>
      </span>
    );
  }
  const stage = previewStage(token.type, view);
  return (
    <span
      className={clsx('tb-tile-stage', token.type === 'typography' && 'tb:justify-start!')}
      style={stage ? { background: stage } : undefined}
    >
      <TokenPreview
        type={token.type}
        css={css}
        fields={value.fields}
        view={view}
        sample={sample}
      />
    </span>
  );
};

/**
 * Цвет во всех записях сразу: HEX, RGB, HSL и как в токене, если запись другая. Выбирать формат не нужно —
 * каждую строку можно скопировать. Цвета вне sRGB остаются только в записи токена.
 */
const ColorFormats = ({
  css,
  onSurface,
  tone,
  copy,
  copied,
}: {
  css: string;
  onSurface: boolean;
  tone?: string;
  copy: string;
  copied: string;
}) => {
  const rows: [string, string][] = [];
  for (const [label, text] of [
    ['HEX', formatColor(css, 'hex')],
    ['RGB', formatColor(css, 'rgb')],
    ['HSL', formatColor(css, 'hsl')],
    ['CSS', css],
  ] as const) {
    if (!rows.some(([, seen]) => seen === text)) rows.push([label, text]);
  }
  return (
    <dl
      className={clsx(
        'tb:text-t14 tb:grid tb:grid-cols-[48px_minmax(0,1fr)_auto] tb:items-center tb:gap-x-12 tb:gap-y-2',
        !onSurface && 'tb:text-text-primary'
      )}
    >
      {rows.map(([label, text]) => (
        <div
          key={label}
          className='tb:contents'
        >
          <dt className={onSurface ? 'tb:opacity-60' : 'tb:text-text-secondary'}>{label}</dt>
          <dd className='tb:min-w-0'>
            <code className='tb:wrap-anywhere'>{text}</code>
          </dd>
          <dd>
            <CopyButton
              value={text}
              label={copy}
              copiedLabel={copied}
              textClassName={tone}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
};

const Title = ({ children }: { children: ReactNode }) => (
  <h2 className='tb:text-tm16 tb:text-text-primary tb:mb-12'>{children}</h2>
);

/** Заголовок блока со своим действием справа (например, «Добавить правило»). */
const TitleRow = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className='tb:mb-12 tb:flex tb:items-center tb:justify-between tb:gap-x-12'>
    <h2 className='tb:text-tm16 tb:text-text-primary'>{children}</h2>
    {action}
  </div>
);

/** Всё, что карточке нужно кроме самого токена: одно на страницу раздела. */
export interface CardContext {
  locale: Locale;
  modes: string[];
  surfaces: Record<string, string>;
  route: string;
  /** Вид раздела — для образца значения (скругление, обводка, прозрачность). */
  view: ViewType;
  /** Вид раздела каждого токена, если окно показывает токены разных разделов (страница правил). */
  viewOf?: Record<string, ViewType>;
  /** То же короче: вид по id раздела (раздел токена — в `sectionOf`). */
  sectionViews?: Record<string, ViewType>;
  /** Шаблоны имён в коде из конфига: по ним карточка строит имена сама, с токеном они не приходят. */
  code?: CodeNameConfig[];
  /** id токена → id раздела: ссылки на токены других разделов. */
  sectionOf: Record<string, string>;
  /** Тип и значение токенов, на которые ссылается карточка или которые ссылаются на неё: для таблицы ссылок. */
  info: Record<string, { type: string; css: string }>;
  /** Находки аудита по токенам окна: id → список. */
  findings?: Record<string, TokenFinding[]>;
  /** Адрес страницы «Аудит», если она есть на сайте. */
  auditHref?: string;
  /** Записи журнала изменений по токенам окна: id → список, новые первыми. */
  history?: Record<string, HistoryItem[]>;
  /** Адрес страницы «Журнал изменений», если она есть на сайте. */
  changelogHref?: string;
  /** В окне есть все токены страницы: ссылки между токенами открываются на месте, а не переходом на страницу раздела. */
  local?: boolean;
  /** Правила групп и токенов раздела: ключ → готовый HTML. */
  rules: Record<string, string>;
  /** Какие блоки показывать (`card` конфига); без него — все. */
  blocks?: Record<CardBlock, boolean>;
}

/** Ссылка на карточку не прокручивает страницу: диалог открывается там, где человек был. */
const NoScrollLink = (props: ComponentProps<typeof Link>) => (
  <Link
    {...props}
    scroll={false}
  />
);

/** Карточка токена в диалоге: значения по темам, имена в коде, правила, ссылки. */
const TokenCard = ({ token, context }: { token: TokenModel; context: CardContext }) => {
  const text = useClientText();
  const t = text.site;
  // Название темы: светлая и тёмная — словами, остальные — как в конфиге.
  const modeTitle = (mode: string) =>
    mode === 'light' ? t.light : mode === 'dark' ? t.dark : mode;
  const edit = useEdit();
  const show = (block: CardBlock) => context.blocks?.[block] !== false;
  // Адрес карточки токена: на месте, если окно знает все токены страницы, иначе — страница его раздела.
  const hrefOf = (id: string) => {
    const sectionId = context.sectionOf[id];
    if (!sectionId) return undefined;
    return context.local
      ? `?token=${encodeURIComponent(id)}`
      : cardHref(context.route, sectionId, id);
  };
  // Токен с карточкой на сайте — ссылка, остальные — жирный текст без ссылки.
  const link = (id: string) => {
    const to = hrefOf(id);
    return to ? (
      <NoScrollLink
        key={id}
        href={to}
        className='tb-link tb:min-w-0 tb:break-all'
      >
        {id}
      </NoScrollLink>
    ) : (
      <span
        key={id}
        className='tb:text-text-primary tb:font-medium tb:break-all'
      >
        {id}
      </span>
    );
  };

  // Таблица ссылок: токен, его тип и значение, справа — «Перейти».
  const refTable = (ids: string[]) => (
    <ul className='tb:border-secondary-200 tb:divide-secondary-200 tb:divide-y tb:border-y'>
      {ids.map((id) => {
        const info = context.info[id];
        const to = hrefOf(id);
        return (
          <li
            key={id}
            className='tb:flex tb:items-center tb:gap-x-12 tb:py-10'
          >
            {info?.type === 'color' && (
              <span
                aria-hidden
                className='tb:size-20 tb:shrink-0 tb:rounded-6'
                style={{ background: info.css, boxShadow: 'inset 0 0 0 1px rgb(15 23 42 / 0.12)' }}
              />
            )}
            <span className='tb:flex tb:min-w-0 tb:flex-1 tb:flex-col tb:gap-y-2'>
              <span className='tb:text-t14 tb:text-text-primary tb:font-medium tb:break-all'>
                {id}
              </span>
              {info && (
                <span className='tb:text-t12 tb:text-text-secondary tb:break-all'>
                  {info.type} <code className='tb:ml-4'>{info.css}</code>
                </span>
              )}
            </span>
            {to && (
              <Button
                size='s'
                color='secondary'
                theme='border'
                href={to}
                linkComponent={NoScrollLink}
                rightIcon={ArrowRightIcon}
                className='tb:w-auto! tb:shrink-0'
              >
                {t.goTo}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );

  const history = context.history?.[token.id] ?? [];
  // Значение из журнала: образец для цвета и CSS; «—», если в этой теме значения не было.
  const diffValue = (value?: DiffValue, type?: string) =>
    value ? (
      <span className='tb:inline-flex tb:min-w-0 tb:items-center tb:gap-x-6'>
        {(type ?? token.type) === 'color' && (
          <span
            aria-hidden
            className='tb:size-16 tb:shrink-0 tb:rounded-4'
            style={{ background: value.css, boxShadow: 'inset 0 0 0 1px rgb(15 23 42 / 0.12)' }}
          />
        )}
        <code className='tb:text-t14 tb:break-all'>{value.css}</code>
        {value.ref && (
          <code className='tb:text-t12 tb:text-text-secondary'>{`{${value.ref}}`}</code>
        )}
        {type && <code className='tb:text-t12 tb:text-text-secondary'>{type}</code>}
      </span>
    ) : (
      <span className='tb:text-text-secondary'>—</span>
    );

  const modes = token.themed
    ? context.modes.filter((mode) => Object.hasOwn(token.modes, mode))
    : [null];
  const usage = copyText(token);
  // Правила групп токена (кроме корневой — она на странице раздела) и самого токена;
  // в режиме правки у токена без правила есть кнопка «Добавить».
  const rules = ruleKeysFor(token.path)
    .slice(1)
    .filter((key) => Object.hasOwn(context.rules, key));
  // Кнопка «Добавить правило» — справа от заголовка «Правила», пока у токена нет своего правила.
  const addRule =
    process.env.TOKENBOOK_BUILD !== '1' && Boolean(edit) && !Object.hasOwn(context.rules, token.id);

  return (
    <article className='tb:flex tb:flex-col tb:gap-y-32'>
      {(token.description || MOTION.has(token.type)) && (
        <header className='tb:flex tb:flex-col tb:gap-y-12'>
          {token.description && (
            <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{token.description}</p>
          )}
        </header>
      )}

      <section>
        <TitleRow action={edit && <AskAssistant target={token.id} />}>{t.value}</TitleRow>
        <div className='tb:flex tb:flex-col tb:gap-12'>
          {modes.map((mode) => {
            const value = mode ? token.modes[mode] : Object.values(token.modes)[0];
            if (!value) return null;
            const surface =
              mode && token.type === 'color' ? surfaceFor(mode, context.surfaces) : null;
            const tone = surface && textOn(surface) === 'light' ? 'tb:text-white' : null;
            return (
              <div
                key={mode ?? 'value'}
                className={clsx(
                  'tb:flex tb:w-full tb:min-w-0 tb:flex-col tb:gap-y-12 tb:rounded-16 tb:p-16',
                  surface ? 'tb:border-secondary-200 tb:border' : 'tb:bg-secondary-50',
                  surface && (tone ?? 'tb:text-gray-blue-900'),
                  MOTION.has(token.type) && 'tb-motion-trigger'
                )}
                style={surface ? { background: surface } : undefined}
                {...modeItem(mode)}
              >
                {mode && (
                  <span
                    className={clsx(
                      'tb:text-t12',
                      surface ? 'tb:opacity-60' : 'tb:text-text-secondary'
                    )}
                  >
                    {modeTitle(mode)}
                  </span>
                )}
                <Preview
                  token={token}
                  value={value}
                  sample={t.sample}
                  view={
                    context.sectionViews?.[context.sectionOf[token.id]] ??
                    context.viewOf?.[token.id] ??
                    context.view
                  }
                />
                {token.type === 'color' ? (
                  <ColorFormats
                    css={value.css}
                    onSurface={Boolean(surface)}
                    tone={tone ? 'tb:text-white' : surface ? 'tb:text-gray-blue-900' : undefined}
                    copy={t.copy}
                    copied={t.copied}
                  />
                ) : (
                  <code
                    className={clsx(
                      'tb:text-t14 tb:wrap-anywhere tb:whitespace-pre-wrap',
                      !surface && 'tb:text-text-primary'
                    )}
                  >
                    {token.type === 'shadow'
                      ? value.css.replace(/\),\s+(?=-?\d|inset)/g, '),\n')
                      : value.css}
                  </code>
                )}
                {value.aliases.length > 0 && (
                  <p
                    className={clsx(
                      'tb:text-t12 tb:flex tb:flex-wrap tb:gap-x-6',
                      surface ? 'tb:opacity-75' : 'tb:text-text-secondary'
                    )}
                  >
                    <span>{token.id}</span>
                    {value.aliases.map((alias) => (
                      <span
                        key={alias}
                        className='tb:flex tb:gap-x-6'
                      >
                        <span aria-hidden>→</span>
                        {link(alias)}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {show('code') && (
        <section>
          <Title>{t.inCode}</Title>
          <dl className='tb:border-secondary-200 tb:text-t14 tb:border-y'>
            {[
              usage === `var(${token.cssVar})`
                ? { label: t.variable, value: token.cssVar, copy: usage }
                : { label: t.usage, value: usage, copy: usage },
              ...(context.code ? codeNames(token, context.code) : token.code).map(
                (item, index) => ({
                  key: `code-${index}`,
                  label: item.label,
                  value: item.name,
                  copy: item.name,
                })
              ),
            ].map((row) => (
              <div
                key={'key' in row ? row.key : row.label}
                className='tb:border-secondary-200 tb:desktop:grid-cols-[120px_minmax(0,1fr)] tb:grid tb:grid-cols-1 tb:items-center tb:gap-x-16 tb:gap-y-4 tb:border-t tb:py-10 tb:first:border-t-0'
              >
                <dt className='tb:text-text-secondary tb:wrap-anywhere'>{row.label}</dt>
                <dd className='tb:flex tb:items-center tb:justify-between tb:gap-x-12'>
                  <code className='tb:text-t14 tb:text-text-primary tb:wrap-anywhere tb:whitespace-pre-wrap'>
                    {row.value}
                  </code>
                  <CopyButton
                    value={row.copy}
                    label={t.copy}
                    copiedLabel={t.copied}
                  />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {show('rules') && (rules.length > 0 || addRule) && (
        <section className='tb:flex tb:flex-col tb:gap-y-16'>
          <TitleRow
            action={
              addRule && (
                <RuleSlot
                  ruleKey={token.id}
                  className='tb:ml-auto'
                />
              )
            }
          >
            {t.guidelines}
          </TitleRow>
          {rules.map((key) => {
            const plate = Object.hasOwn(context.rules, key) ? (
              <div className='tb-rule'>
                <div
                  className='tb-prose'
                  dangerouslySetInnerHTML={{ __html: context.rules[key] }}
                />
              </div>
            ) : null;
            if (!plate) return null;
            return (
              <div
                key={key}
                className='tb:flex tb:flex-col tb:gap-y-8'
              >
                {key !== token.id && <h3 className='tb:text-tm14 tb:text-text-primary'>{key}</h3>}
                {process.env.TOKENBOOK_BUILD !== '1' && edit ? (
                  <RuleSlot ruleKey={key}>{plate}</RuleSlot>
                ) : (
                  plate
                )}
              </div>
            );
          })}
        </section>
      )}

      {show('audit') && context.findings?.[token.id] && (
        <section>
          <Title>{text.audit.findings.title}</Title>
          <TokenChecks
            findings={Object.hasOwn(context.findings, token.id) ? context.findings[token.id] : []}
            auditHref={context.auditHref}
          />
        </section>
      )}

      {show('history') && history.length > 0 && (
        <section>
          <Title>{t.history}</Title>
          <ul className='tb:border-secondary-200 tb:divide-secondary-200 tb:divide-y tb:border-y'>
            {history.map((item) => (
              <li
                key={item.entry}
                className='tb:desktop:grid-cols-[120px_minmax(0,1fr)] tb:grid tb:grid-cols-1 tb:gap-x-16 tb:gap-y-4 tb:py-10'
              >
                <span className='tb:flex tb:min-w-0 tb:flex-col tb:gap-y-2'>
                  {context.changelogHref ? (
                    <Link
                      href={`${context.changelogHref}#${item.entry}`}
                      className='tb-link tb:text-t14 tb:self-start tb:break-all'
                    >
                      {item.title}
                    </Link>
                  ) : (
                    <span className='tb:text-t14 tb:text-text-primary tb:font-medium tb:break-all'>
                      {item.title}
                    </span>
                  )}
                  {item.date && (
                    <span className='tb:text-t12 tb:text-text-secondary'>{item.date}</span>
                  )}
                </span>
                <span className='tb:text-t14 tb:text-text-primary tb:flex tb:min-w-0 tb:flex-col tb:gap-y-4'>
                  {item.renamedFrom && (
                    <span className='tb:flex tb:flex-wrap tb:items-baseline tb:gap-x-6'>
                      {t.historyRenamed} <code>{item.renamedFrom}</code> → <code>{token.id}</code>
                    </span>
                  )}
                  {item.added && !item.addedByMode && (
                    <span className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-6'>
                      {!item.renamedFrom && <span>{t.historyAdded}</span>}
                      {diffValue(item.added)}
                    </span>
                  )}
                  {item.addedByMode && (
                    <>
                      {!item.renamedFrom && <span>{t.historyAdded}</span>}
                      {Object.entries(item.addedByMode).map(([mode, value]) => (
                        <span
                          key={mode}
                          className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-6'
                        >
                          {mode !== 'default' && (
                            <span className='tb:text-text-secondary'>{modeTitle(mode)}</span>
                          )}
                          {diffValue(value)}
                        </span>
                      ))}
                    </>
                  )}
                  {item.type && (
                    <span>
                      {t.type}: {item.type.before} → {item.type.after}
                    </span>
                  )}
                  {item.description && (
                    <span>
                      {t.descriptionChanged}: {item.description.before ?? '—'} →{' '}
                      {item.description.after ?? '—'}
                    </span>
                  )}
                  {item.changes.map((change) => (
                    <span
                      key={change.mode}
                      className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-6'
                    >
                      {change.mode !== 'default' && (
                        <span className='tb:text-text-secondary'>{modeTitle(change.mode)}:</span>
                      )}
                      {diffValue(change.before, change.type?.before)}
                      <span aria-hidden>→</span>
                      {diffValue(change.after, change.type?.after)}
                      {(change.definitionChanged || change.resolvedValueChanged) && (
                        <span className='tb:text-t12 tb:text-text-secondary'>
                          {change.definitionChanged ? t.definitionChanged : t.resolvedValueChanged}
                        </span>
                      )}
                    </span>
                  ))}
                  {item.deprecated && (
                    <span className='tb:first-letter:uppercase'>
                      {item.deprecated.after === false
                        ? t.noLongerDeprecated
                        : `${t.nowDeprecated}${item.deprecated.after === true ? '' : `: ${item.deprecated.after}`}`}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {show('references') && token.referencedBy.length > 0 && (
        <section>
          <Title>{t.referencedBy}</Title>
          {refTable(token.referencedBy)}
        </section>
      )}

      {show('references') && token.references.length > 0 && (
        <section>
          <Title>{t.references}</Title>
          {refTable(token.references)}
        </section>
      )}
    </article>
  );
};

export default TokenCard;
