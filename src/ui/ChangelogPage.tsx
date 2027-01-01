import type { ImpactView } from '../core/impact-view.ts';
import PageTabs from './PageTabs.tsx';
import ImpactPanel from './ImpactPanel.tsx';
import { Badge } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import type { ReactNode } from 'react';
import { modelTokens } from '../core/tree.ts';
import type { ChangelogEntry, DiffValue, TokenbookModel } from '../core/types.ts';
import { modeTitle, type Messages } from '../i18n.ts';
import TokenTag from './audit/TokenTag.tsx';
import PageHeader from './PageHeader.tsx';
import { tokenHref } from './utils.ts';
import { ValueSwatch } from './parts.tsx';
import { Heading } from './views/shared.tsx';

interface ChangelogPageProps {
  model: TokenbookModel;
  route: string;
  t: Messages;
  impact?: ImpactView;
}

const Value = ({
  type,
  value,
  showType,
}: {
  type: string;
  value?: DiffValue;
  showType?: boolean;
}) =>
  value ? (
    <span className='tb:flex tb:min-w-0 tb:items-start tb:gap-x-8'>
      <ValueSwatch
        type={type}
        css={value.css}
      />
      <span className='tb:flex tb:min-w-0 tb:flex-col'>
        <code className='tb:text-t12 tb:text-text-primary tb:break-all'>{value.css}</code>
        {value.ref && (
          <code className='tb:text-t12 tb:text-text-secondary'>{`{${value.ref}}`}</code>
        )}
        {showType && <code className='tb:text-t12 tb:text-text-secondary'>{type}</code>}
      </span>
    </span>
  ) : (
    <span className='tb:text-text-secondary'>—</span>
  );

const Cell = ({ children, className }: { children: ReactNode; className?: string }) => (
  <td className={clsx('tb:px-16 tb:py-10 tb:align-baseline', className)}>{children}</td>
);

const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <div className='tb:border-secondary-200 tb:overflow-x-auto tb:rounded-12 tb:border'>
    <table className='tb:text-t14 tb:min-w-480'>
      <thead>
        <tr className='tb:bg-secondary-50 tb:text-tm12 tb:text-text-secondary tb:text-left'>
          {head.map((cell) => (
            <th
              key={cell}
              className='tb:px-16 tb:py-10 tb:font-medium'
            >
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

/** Журнал изменений: правки по дням и именованные записи, новые первыми. */
const ChangelogPage = ({ model, route, t, impact }: ChangelogPageProps) => {
  const current = new Map(modelTokens(model).map((item) => [item.token.id, item]));
  // Токен, который есть сейчас, — ссылкой на карточку; удалённый — просто именем.
  const name = (id: string, removed = false) => {
    const target = current.get(id);
    return target && !removed ? (
      <TokenTag
        id={id}
        href={tokenHref(route, target.section, target.token)}
        link
      />
    ) : (
      <span className='tb:text-tm14 tb:text-text-secondary tb:whitespace-nowrap tb:line-through'>
        {id}
      </span>
    );
  };
  const typeOf = (id: string, fallback = '') => current.get(id)?.token.type ?? fallback;
  const mode = (id: string) => (id === 'default' ? '' : modeTitle(id, model));
  const deprecation = (value: string | boolean) =>
    value === false
      ? t.noLongerDeprecated
      : `${t.nowDeprecated}${value === true ? '' : `: ${value}`}`;

  const groups = new Map<string, ChangelogEntry[]>();
  for (const entry of model.changelog) {
    const key = entry.recordedAt && !entry.name ? `day:${entry.date}` : `entry:${entry.id}`;
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }

  const history = (
    <div className='tb:flex tb:flex-col tb:gap-y-48'>
      {[...groups].map(([key, entries]) => {
        const daily = key.startsWith('day:');
        const Category = daily ? 'h4' : 'h3';
        return (
          <section
            key={key}
            className='tb:flex tb:flex-col tb:gap-y-24'
          >
            {daily && <Heading>{entries[0].date}</Heading>}
            {entries.map((entry) => {
              const title =
                entry.name ??
                entry.recordedAt?.slice(11, 19) ??
                `${entry.from.label ?? entry.from.title} → ${entry.to.label ?? entry.to.title}`;
              const empty = entry.added.length + entry.removed.length + entry.changed.length === 0;
              const themed = entry.changed.some((token) =>
                token.changes.some((change) => change.mode !== 'default')
              );
              return (
                <div
                  key={entry.id}
                  className='tb:flex tb:flex-col tb:gap-y-12'
                >
                  <Heading
                    t={t}
                    id={entry.id}
                    level={daily ? 3 : 2}
                    meta={
                      !daily && (
                        <span className='tb:inline-flex tb:flex-wrap tb:items-center tb:gap-x-6'>
                          {entry.date && !daily && <span className='tb:mr-4'>{entry.date}</span>}
                          {(
                            [
                              [entry.added.length, '+', 'success'],
                              [entry.removed.length, '−', 'danger'],
                              [entry.changed.length, '~', 'warning'],
                            ] as const
                          )
                            .filter(([count]) => count > 0)
                            .map(([count, sign, color]) => (
                              <Badge
                                key={sign}
                                size='xs'
                                color={color}
                                theme='light'
                              >
                                {`${sign}${count}`}
                              </Badge>
                            ))}
                        </span>
                      )
                    }
                  >
                    {title}
                  </Heading>
                  {empty && <p className='tb:text-t14 tb:text-text-primary'>{t.changelogEmpty}</p>}

                  {[
                    { tokens: entry.added, label: t.added, removed: false },
                    { tokens: entry.removed, label: t.removed, removed: true },
                  ]
                    .filter(({ tokens }) => tokens.length > 0)
                    .map(({ tokens, label, removed }) => (
                      <div key={removed ? 'removed' : 'added'}>
                        <Category className='tb:text-tm16 tb:text-text-primary tb:mb-12 tb:flex tb:items-center tb:gap-x-8'>
                          <span
                            aria-hidden
                            className={clsx(
                              'tb:size-8 tb:rounded-999',
                              removed ? 'tb:bg-danger-300' : 'tb:bg-success-300'
                            )}
                          />
                          {label} ({tokens.length})
                        </Category>
                        <Table head={[t.name, t.value]}>
                          {tokens.map((token) => (
                            <tr
                              key={token.id}
                              className='tb:border-secondary-200 tb:border-t'
                            >
                              <Cell>
                                <span className='tb:inline-flex tb:flex-wrap tb:items-center tb:gap-6'>
                                  {token.replaces && !removed && (
                                    <>
                                      {name(token.replaces, true)} <span aria-hidden>→</span>
                                    </>
                                  )}
                                  {name(token.id, removed)}
                                </span>
                              </Cell>
                              <Cell>
                                <div className='tb:flex tb:flex-col tb:gap-y-4'>
                                  {Object.entries(token.values).map(([id, value]) => (
                                    <div
                                      key={id}
                                      className='tb:flex tb:items-baseline tb:gap-x-8'
                                    >
                                      {id !== 'default' && (
                                        <span className='tb:text-t12 tb:text-text-secondary'>
                                          {mode(id)}
                                        </span>
                                      )}
                                      <Value
                                        type={token.type}
                                        value={value}
                                      />
                                    </div>
                                  ))}
                                </div>
                              </Cell>
                            </tr>
                          ))}
                        </Table>
                      </div>
                    ))}

                  {entry.changed.length > 0 && (
                    <div>
                      <Category className='tb:text-tm16 tb:text-text-primary tb:mb-12 tb:flex tb:items-center tb:gap-x-8'>
                        <span
                          aria-hidden
                          className='tb:bg-warning-300 tb:size-8 tb:rounded-999'
                        />
                        {t.changed} ({entry.changed.length})
                      </Category>
                      <Table head={[t.name, ...(themed ? [t.theme] : []), t.before, t.after]}>
                        {entry.changed.flatMap((token) => {
                          const type = typeOf(token.id, token.type?.after);
                          const rows: ReactNode[] = [];
                          const span = themed ? 2 : 1;
                          if (token.type) {
                            rows.push(
                              <tr
                                key={`${token.id}|type`}
                                className='tb:border-secondary-200 tb:border-t'
                              >
                                <Cell>{name(token.id)}</Cell>
                                {themed && <Cell>{t.typeChanged}</Cell>}
                                <Cell>
                                  <code className='tb:text-t12'>{token.type.before}</code>
                                </Cell>
                                <Cell>
                                  <code className='tb:text-t12'>{token.type.after}</code>
                                </Cell>
                              </tr>
                            );
                          }
                          if (token.deprecated) {
                            rows.push(
                              <tr
                                key={`${token.id}|deprecated`}
                                className='tb:border-secondary-200 tb:border-t'
                              >
                                <Cell>{name(token.id)}</Cell>
                                <td
                                  colSpan={span + 1}
                                  className='tb:text-t14 tb:text-text-primary tb:px-16 tb:py-10'
                                >
                                  {deprecation(token.deprecated.after)}
                                </td>
                              </tr>
                            );
                          }
                          if (token.description) {
                            rows.push(
                              <tr
                                key={`${token.id}|description`}
                                className='tb:border-secondary-200 tb:border-t'
                              >
                                <Cell>{name(token.id)}</Cell>
                                {themed ? <Cell>{t.descriptionChanged}</Cell> : null}
                                <Cell>
                                  {!themed && (
                                    <span className='tb:text-text-secondary'>
                                      {t.descriptionChanged}:{' '}
                                    </span>
                                  )}
                                  {token.description.before ?? '—'}
                                </Cell>
                                <Cell>{token.description.after ?? '—'}</Cell>
                              </tr>
                            );
                          }
                          for (const change of token.changes) {
                            rows.push(
                              <tr
                                key={`${token.id}|${change.mode}`}
                                className='tb:border-secondary-200 tb:border-t'
                              >
                                <Cell>
                                  {name(token.id)}
                                  {(change.definitionChanged || change.resolvedValueChanged) && (
                                    <span className='tb:block tb:text-t12 tb:text-text-secondary'>
                                      {change.definitionChanged
                                        ? t.definitionChanged
                                        : t.resolvedValueChanged}
                                    </span>
                                  )}
                                </Cell>
                                {themed && <Cell>{mode(change.mode)}</Cell>}
                                <Cell>
                                  <Value
                                    type={change.type?.before ?? type}
                                    value={change.before}
                                    showType={Boolean(change.type)}
                                  />
                                </Cell>
                                <Cell>
                                  <Value
                                    type={change.type?.after ?? type}
                                    value={change.after}
                                    showType={Boolean(change.type)}
                                  />
                                </Cell>
                              </tr>
                            );
                          }
                          return rows;
                        })}
                      </Table>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
  const labels = t.impact;
  const compare = model.preview || impact;
  return (
    <article className='tb:flex tb:flex-col tb:gap-y-24'>
      <PageHeader
        title={t.changelog}
        description={compare ? undefined : t.changelogLead}
      />
      {compare ? (
        <PageTabs
          label={t.changelog}
          tabs={[
            {
              label: model.preview ? labels.draft : labels.published,
              content: (
                <ImpactPanel
                  route={route}
                  initial={impact}
                  labels={labels}
                  site={{
                    before: t.before,
                    after: t.after,
                    theme: t.theme,
                    light: t.light,
                    dark: t.dark,
                    usage: t.inCode,
                    copy: t.copy,
                    copied: t.copied,
                  }}
                />
              ),
            },
            {
              label: labels.history,
              hash: 'history',
              content: groups.size ? (
                history
              ) : (
                <p className='tb:text-t14 tb:text-text-secondary'>{labels.emptyHistory}</p>
              ),
            },
          ]}
        />
      ) : (
        history
      )}
    </article>
  );
};

export default ChangelogPage;
