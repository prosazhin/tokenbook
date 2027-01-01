'use client';

import {
  ArrowsRightLeftIcon,
  FunnelIcon,
  ChevronDownIcon,
  CodeBracketIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/20/solid';
import { Badge, Button, Checkbox, Input, Select } from '@prosazhin/pbcomponents';
import dynamic from 'next/dynamic';
import CopyButton from './CopyButton.tsx';
import Playground from './Playground.tsx';
import { useEffect, useState } from 'react';
import { toPixels } from '../core/format.ts';
import type { ImpactView } from '../core/impact-view.ts';

import type { Messages } from '../i18n.ts';
import TokenTag from './audit/TokenTag.tsx';
import { useEdit } from './EditContext.tsx';
import { Label } from './form-parts.tsx';
import { ValueSwatch } from './parts.tsx';
import { cardHref } from './utils.ts';

const AskAssistant =
  process.env.TOKENBOOK_BUILD === '1'
    ? () => null
    : dynamic(() => import('./Assistant.tsx').then((m) => m.AskAssistant));

interface Props {
  route: string;
  labels: Messages['impact'];
  site: Pick<
    Messages,
    'before' | 'after' | 'theme' | 'light' | 'dark' | 'usage' | 'copy' | 'copied'
  >;
  initial?: ImpactView;
}

export default function ImpactPanel(props: Props) {
  const edit = useEdit();
  const [request, setRequest] = useState(() => ({
    base:
      (edit &&
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('base')) ||
      'HEAD',
    index: 0,
  }));
  return (
    <Comparison
      key={request.index}
      {...props}
      endpoint={edit?.endpoint}
      base={request.base}
      onCompare={(branch) => {
        const url = new URL(window.location.href);
        if (branch === 'HEAD') url.searchParams.delete('base');
        else url.searchParams.set('base', branch);
        window.history.replaceState(null, '', url);
        setRequest({ base: branch, index: request.index + 1 });
      }}
    />
  );
}

function Comparison({
  route,
  labels: t,
  site,
  initial,
  endpoint,
  base,
  onCompare,
}: Props & { endpoint?: string; base: string; onCompare: (branch: string) => void }) {
  const edit = useEdit();
  const [branch, setBranch] = useState(base);
  const [report, setReport] = useState(initial);
  const [loaded, setLoaded] = useState('');
  const versionKey = JSON.stringify([base, edit?.revision, edit?.head, edit?.usageRevision]);
  const [error, setError] = useState('');
  const [theme, setTheme] = useState('');
  const [kind, setKind] = useState('all');
  const [filters, setFilters] = useState(false);
  const [showFiles, setShowFiles] = useState(false);
  const [only, setOnly] = useState(false);
  useEffect(() => {
    if (process.env.TOKENBOOK_BUILD === '1' || !endpoint) return;
    const controller = new AbortController();
    fetch(endpoint + '?' + new URLSearchParams({ impact: base }), {
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      headers: { 'x-tokenbook-edit': '1' },
    })
      .then(async (response) => {
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (response.ok) {
          if (edit?.revision && response.headers.get('x-tokenbook-revision') !== edit.revision)
            return setError(t.error);
          setLoaded(versionKey);
          setReport(data);
          setError('');
          setTheme((current) =>
            data.changes.some((row: ImpactView['changes'][number]) => row.mode === current)
              ? current
              : ''
          );
          setKind((current) =>
            current === 'all' ||
            current === 'values' ||
            data.changes.some((row: ImpactView['changes'][number]) => row.kind === current)
              ? current
              : 'all'
          );
          if (!data.warnings.length) setOnly(false);
        } else
          setError(
            data.error === 'git'
              ? t.git
              : data.error === 'base'
                ? t.invalid
                : data.error === 'config'
                  ? t.config
                  : t.error
          );
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(t.error);
      });
    return () => controller.abort();
  }, [endpoint, base, t, edit?.revision, versionKey]);
  const version = process.env.TOKENBOOK_BUILD !== '1' && endpoint && (
    <details
      className='tb:group tb:text-t14'
      open={!!error || undefined}
    >
      <summary className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-8 tb:gap-y-4 tb:cursor-pointer tb:list-none tb:text-text-secondary'>
        <ArrowsRightLeftIcon className='tb:size-16 tb:shrink-0' />
        {base !== 'HEAD' && <span>{t.current}</span>}
        <span className='tb:text-tm14 tb:text-text-primary tb:wrap-anywhere'>
          {base === 'HEAD' ? t.latest : base === report?.sha ? base.slice(0, 8) : base}
        </span>
        {report?.sha && base !== report.sha && (
          <code className='tb:hidden tb:@min-[420px]:block tb:group-open:block tb:text-t12'>
            {report.sha.slice(0, 8)}
          </code>
        )}
        <span className='tb:ml-auto tb:inline-flex tb:items-center tb:gap-4 tb:text-primary-300 tb:text-tm14'>
          {t.changeVersion}
          <ChevronDownIcon className='tb:size-16 tb:group-open:rotate-180' />
        </span>
      </summary>
      <form
        className='tb:mt-12 tb:flex tb:flex-wrap tb:items-end tb:gap-8'
        onSubmit={(event) => {
          event.preventDefault();
          if (branch.trim()) onCompare(branch.trim());
        }}
      >
        <div className='tb:min-w-0 tb:flex-[1_1_220px]'>
          <Label text={t.base}>
            <Input size='s'>
              <Input.Control
                value={branch}
                onChange={setBranch}
              />
            </Input>
          </Label>
        </div>
        <Button
          type='submit'
          size='s'
          disabled={!branch.trim()}
        >
          {t.compare}
        </Button>
      </form>
    </details>
  );
  if (error || !report)
    return (
      <div className='tb:flex tb:flex-col tb:gap-16 tb:text-t14'>
        {error && version}
        {error ? (
          <p
            role='alert'
            className='tb:text-danger-400'
          >
            {error}
          </p>
        ) : (
          <p role='status'>{t.loading}</p>
        )}
      </div>
    );
  const { changes, warnings, usage } = report;
  const values = changes.filter((c) => c.valueChanged);
  const modeName = (mode: string) =>
    mode === 'light'
      ? site.light
      : mode === 'dark'
        ? site.dark
        : mode === 'default'
          ? t.defaultMode
          : mode;
  const themes = [
    { value: '', display: t.allThemes },
    ...[...new Set(changes.map((c) => c.mode))].map((value) => ({
      value,
      display: modeName(value),
    })),
  ];
  const kinds = Object.entries({
    values: t.values,
    all: t.all,
    direct: t.direct,
    indirect: t.indirect,
    added: t.added,
    removed: t.removed,
    'mode-added': t.modeAdded,
    'mode-removed': t.modeRemoved,
    'definition-only': t.definition,
  }).map(([value, display]) => ({ value, display }));
  const locationsById = new Map<string, Set<string>>();
  for (const { id, file, line } of usage?.locations ?? []) {
    if (!locationsById.has(id)) locationsById.set(id, new Set());
    locationsById.get(id)!.add(file + ':' + line);
  }
  const rows = changes.filter(
    (c) =>
      (!theme || c.mode === theme) &&
      (kind === 'all' || (kind === 'values' ? c.valueChanged : c.kind === kind)) &&
      (!only || warnings.some((w) => w.tokens.includes(c.id) && (!w.mode || w.mode === c.mode)))
  );
  const activeFilters = Number(!!theme) + Number(only) + Number(kind !== 'all');
  const manyKinds = new Set(changes.map((row) => row.kind)).size > 1;
  const canFilter = kind !== 'all' || themes.length > 2 || manyKinds || warnings.length > 0;
  const multi = themes.length > 2 || themes[1]?.value !== 'default';
  const visibleWarnings = warnings.filter((w) => !theme || !w.mode || theme === w.mode);
  return (
    <div className='tb:@container tb:flex tb:flex-col tb:gap-20 tb:text-t14 tb:text-text-primary'>
      {version}
      {!changes.length && (
        <p
          role='status'
          className='tb:rounded-12 tb:bg-secondary-50 tb:p-20'
        >
          {t.empty}
        </p>
      )}
      {visibleWarnings.length > 0 && (
        <div className='tb:rounded-12 tb:bg-danger-50/40 tb:border tb:border-danger-100 tb:divide-y tb:divide-danger-100'>
          {visibleWarnings.length > 1 && (
            <div className='tb:px-16 tb:py-10 tb:text-tm14'>
              {t.warnings} ({visibleWarnings.length})
            </div>
          )}
          {visibleWarnings.map((w) => (
            <div
              key={JSON.stringify([w.kind, w.state, w.mode, w.tokens])}
              className='tb:flex tb:items-start tb:gap-10 tb:p-16'
            >
              <ExclamationTriangleIcon className='tb:size-20 tb:shrink-0 tb:text-danger-400' />
              <div className='tb:min-w-0 tb:flex-1'>
                <div className='tb:flex tb:flex-wrap tb:items-center tb:justify-between tb:gap-x-16 tb:gap-y-4'>
                  <strong className='tb:text-tm14'>
                    {w.check === 'text' ? t.lowText : t.lowElement}
                    {w.mode && w.mode !== 'default' && (
                      <span className='tb:ml-8 tb:text-t12 tb:text-text-secondary'>
                        {modeName(w.mode)}
                      </span>
                    )}
                  </strong>
                  {w.after?.value !== undefined && (
                    <span className='tb:whitespace-nowrap tb:tabular-nums'>
                      {w.before?.value !== undefined && (
                        <span>{w.before.value.toFixed(2)}∶1 → </span>
                      )}
                      <strong className='tb:text-danger-400'>{w.after.value.toFixed(2)}∶1</strong>
                    </span>
                  )}
                </div>
                <div className='tb:mt-4 tb:flex tb:flex-wrap tb:items-center tb:gap-x-8'>
                  {w.tokens.map((id, i) => (
                    <span
                      key={id + i}
                      className='tb:min-w-0'
                    >
                      {i > 0 && <span className='tb:text-text-secondary'>/ </span>}
                      <TokenTag
                        id={id}
                        href={cardHref(route, '', id)}
                        link
                      />
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {report.incomplete && <p className='tb:text-t14 tb:text-text-secondary'>{t.auditGap}</p>}
      {rows.length > 0 && edit && loaded === versionKey && !edit.stale && (
        <AskAssistant
          changes={rows.map((c) => ({
            id: c.id,
            mode: c.mode,
            before: c.before?.css,
            after: c.after?.css,
          }))}
        />
      )}
      {process.env.TOKENBOOK_BUILD !== '1' && report.playground && (
        <Playground
          data={report.playground}
          stale={
            (edit?.compare && edit.head === undefined) ||
            loaded !== versionKey ||
            !!edit?.stale ||
            report.playground.revision !== edit?.revision ||
            (!!edit?.head && report.sha !== edit.head.split('\n')[0])
          }
          labels={t}
          site={site}
          language={edit?.locale ?? 'en'}
          base={base}
        />
      )}
      {changes.length > 0 && (
        <>
          <div className='tb:flex tb:flex-col tb:gap-12'>
            <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-8'>
              <h2 className='tb:mr-auto tb:flex tb:items-center tb:gap-8 tb:text-tm16 tb:@min-[420px]:text-h20'>
                {t.changes}
                <Badge
                  size='s'
                  color='secondary'
                  theme='light'
                >
                  {String(new Set(rows.map((row) => row.id)).size)}
                </Badge>
              </h2>
              {canFilter && (
                <div className='tb:@min-[760px]:hidden'>
                  <Button
                    className='tb:w-auto!'
                    theme='border'
                    color={filters || activeFilters ? 'primary' : 'secondary'}
                    leftIcon={FunnelIcon}
                    aria-expanded={filters}
                    size='s'
                    onClick={() => setFilters(!filters)}
                  >
                    {activeFilters ? t.filters + ' (' + activeFilters + ')' : t.filters}
                  </Button>
                </div>
              )}
              {canFilter && (
                <div
                  className={
                    (filters ? 'tb:flex ' : 'tb:hidden ') +
                    'tb:@min-[760px]:flex tb:flex-wrap tb:items-center tb:gap-12 tb:w-full tb:@min-[760px]:w-auto'
                  }
                >
                  {warnings.length > 0 && (
                    <Checkbox
                      checked={only}
                      onChange={setOnly}
                      size='s'
                    >
                      {t.only}
                    </Checkbox>
                  )}
                  {themes.length > 2 && (
                    <div className='tb:w-full tb:@min-[760px]:w-160'>
                      <Select
                        size='s'
                        aria-label={site.theme}
                        options={themes}
                        value={themes.find((o) => o.value === theme)}
                        onChange={(o) => setTheme(o?.value ?? '')}
                      />
                    </div>
                  )}
                  {(kind !== 'all' || manyKinds) && (
                    <div className='tb:w-full tb:@min-[760px]:w-200'>
                      <Select
                        size='s'
                        aria-label={t.kind}
                        options={kinds.filter(
                          (o) =>
                            o.value === 'all' ||
                            (o.value === 'values' && values.length !== changes.length) ||
                            o.value === kind ||
                            changes.some((c) => c.kind === o.value)
                        )}
                        value={kinds.find((o) => o.value === kind)}
                        onChange={(o) => setKind(o?.value ?? 'all')}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
            {!rows.length && (
              <div
                className='tb:flex tb:flex-wrap tb:items-center tb:gap-12'
                role='status'
              >
                {kind === 'values' && !values.length ? t.onlyDefinitions : t.none}
                <Button
                  size='s'
                  theme='border'
                  onClick={() => {
                    setKind('all');
                    setTheme('');
                    setOnly(false);
                  }}
                >
                  {t.reset}
                </Button>
              </div>
            )}
            {rows.length > 0 && (
              <div className='tb:rounded-12 tb:border tb:border-secondary-200 tb:divide-y tb:divide-secondary-200'>
                <div
                  aria-hidden
                  className='tb:hidden tb:@min-[640px]:grid tb:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] tb:gap-16 tb:rounded-t-12 tb:bg-secondary-50 tb:px-16 tb:py-10 tb:text-tm12 tb:text-text-secondary'
                >
                  <span>{t.token}</span>
                  <span>{site.before}</span>
                  <span>{site.after}</span>
                </div>
                {rows.map((row) => {
                  const locations = locationsById.get(row.id);
                  const gradient = [row.before, row.after].some(
                    (value) => value?.type === 'gradient'
                  );
                  const paths = row.after?.paths ?? row.before?.paths ?? [];
                  return (
                    <section
                      key={JSON.stringify([row.mode, row.id])}
                      className='tb:grid tb:grid-cols-2 tb:@min-[640px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] tb:items-center tb:gap-x-16 tb:gap-y-6 tb:p-16'
                    >
                      <div className='tb:col-span-full tb:@min-[640px]:col-span-1 tb:min-w-0'>
                        <div className='tb:flex tb:items-center tb:gap-8 tb:flex-wrap'>
                          {row.kind === 'removed' ? (
                            <span className='tb:line-through tb:wrap-anywhere'>{row.id}</span>
                          ) : (
                            <TokenTag
                              id={row.id}
                              href={cardHref(route, '', row.id)}
                              link
                            />
                          )}
                          <Badge
                            size='xs'
                            theme='light'
                            color={row.kind === 'indirect' ? 'secondary' : 'primary'}
                          >
                            {kinds.find((k) => k.value === row.kind)?.display}
                          </Badge>
                          {multi && (
                            <span className='tb:text-t12 tb:text-text-secondary'>
                              {modeName(row.mode)}
                            </span>
                          )}
                        </div>
                      </div>
                      {([row.before, row.after] as const).map((value, index) => (
                        <div
                          key={index}
                          className='tb:min-w-0'
                        >
                          <span className='tb:block tb:mb-4 tb:text-t12 tb:text-text-secondary tb:@min-[640px]:sr-only'>
                            {index ? site.after : site.before}
                          </span>
                          {value &&
                          gradient &&
                          (value.type === 'gradient' || value.type === 'color') ? (
                            <span
                              className='tb:block tb:h-32 tb:rounded-8 tb:border tb:border-secondary-200'
                              style={{ background: value.css }}
                            />
                          ) : value ? (
                            <div className='tb:flex tb:items-center tb:gap-10'>
                              {value.type === 'color' ? (
                                <span
                                  aria-hidden
                                  className='tb:size-32 tb:shrink-0 tb:rounded-8 tb:border tb:border-secondary-200'
                                  style={{ background: value.css }}
                                />
                              ) : (
                                <ValueSwatch
                                  type={value.type}
                                  css={value.css}
                                />
                              )}
                              <div className='tb:min-w-0 tb:flex tb:flex-col tb:gap-4'>
                                {row.before && row.after && row.before.type !== row.after.type && (
                                  <span className='tb:text-t12 tb:text-text-secondary'>
                                    {value.type}
                                  </span>
                                )}
                                {value.type === 'dimension' && (
                                  <span
                                    aria-hidden
                                    className='tb:h-6 tb:max-w-full tb:rounded-4 tb:bg-primary-300'
                                    style={{ width: Math.abs(toPixels(value.css) ?? 0) }}
                                  />
                                )}
                                {value.type === 'typography' && (
                                  <span
                                    aria-hidden
                                    className='tb:block tb:max-h-80 tb:overflow-hidden tb:wrap-anywhere'
                                    style={{
                                      fontFamily: value.fields?.fontFamily,
                                      fontSize: value.fields?.fontSize,
                                      fontWeight: value.fields?.fontWeight,
                                      lineHeight: value.fields?.lineHeight,
                                      letterSpacing: value.fields?.letterSpacing,
                                    }}
                                  >
                                    {t.sample}
                                  </span>
                                )}
                                <code className='tb:text-t14 tb:wrap-anywhere'>{value.css}</code>
                                {value.fields?.letterSpacing && (
                                  <code className='tb:text-t12 tb:wrap-anywhere'>
                                    letter-spacing: {value.fields.letterSpacing}
                                  </code>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span>—</span>
                          )}
                        </div>
                      ))}
                      {gradient && (
                        <details className='tb:group tb:col-span-full tb:text-t12'>
                          <summary className='tb:inline-flex tb:items-center tb:gap-4 tb:cursor-pointer tb:list-none tb:text-text-secondary'>
                            CSS
                            <ChevronDownIcon className='tb:size-16 tb:group-open:rotate-180' />
                          </summary>
                          <div className='tb:mt-8 tb:grid tb:gap-12 tb:@min-[640px]:grid-cols-2 tb:rounded-8 tb:bg-secondary-50 tb:p-12'>
                            {[row.before, row.after].map((value, index) => (
                              <div
                                key={index}
                                className='tb:min-w-0'
                              >
                                <span className='tb:text-text-secondary'>
                                  {index ? site.after : site.before}
                                </span>
                                <code className='tb:mt-4 tb:block tb:wrap-anywhere'>
                                  {value?.css ?? '—'}
                                </code>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                      {row.before &&
                        row.after &&
                        JSON.stringify(row.before.paths) !== JSON.stringify(paths) && (
                          <code className='tb:col-span-full tb:text-t12 tb:text-text-secondary tb:wrap-anywhere'>
                            <span className='tb:mr-8'>{site.before}</span>
                            {row.before.paths.map((p) => p.join(' ← ')).join(', ') || '—'}
                          </code>
                        )}
                      {paths.map((path) => (
                        <code
                          key={JSON.stringify(path)}
                          className='tb:col-span-full tb:text-t12 tb:text-text-secondary tb:wrap-anywhere'
                        >
                          <span>{t.depends} </span>
                          {path.slice(1).join(' ← ')}
                        </code>
                      ))}
                      {locations && (
                        <p className='tb:col-span-full tb:text-t12 tb:text-text-secondary tb:wrap-anywhere'>
                          <CodeBracketIcon className='tb:mr-4 tb:inline-block tb:size-16 tb:align-middle' />
                          <span className='tb:sr-only'>{site.usage} </span>
                          {[...locations].slice(0, 2).join(', ')}
                          {locations.size > 2 && ' +' + (locations.size - 2)}
                        </p>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
          {usage && usage.status !== 'skipped' && (
            <details
              open={showFiles}
              onToggle={(event) => setShowFiles(event.currentTarget.open)}
              className='tb:group tb:rounded-12 tb:border tb:border-secondary-200 tb:wrap-anywhere'
            >
              <summary className='tb:flex tb:list-none tb:cursor-pointer tb:items-center tb:gap-10 tb:px-16 tb:py-12'>
                <CodeBracketIcon className='tb:size-20 tb:text-text-secondary tb:shrink-0' />
                <span className='tb:flex tb:flex-1 tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-4'>
                  <span className='tb:text-tm14'>
                    {t.usageTitle} ({usage.locations.length})
                  </span>
                  <span className='tb:text-t12 tb:text-text-secondary'>
                    {t.files} {usage.scanned}
                  </span>
                </span>
                <ChevronDownIcon className='tb:size-16 tb:shrink-0 tb:group-open:rotate-180 tb:text-text-secondary' />
              </summary>
              {showFiles && (
                <div className='tb:px-16 tb:pb-12'>
                  <p className='tb:mb-12 tb:text-t12 tb:text-text-secondary'>
                    {t.scope} <code>{usage.paths.join(', ')}</code>
                  </p>
                  {usage.unavailable.length > 0 && (
                    <p>
                      {t.missing} <code>{usage.unavailable.join(', ')}</code>
                    </p>
                  )}
                  {[usage.locations, usage.literals].map((entries, index) =>
                    index && entries.length === 0 ? null : (
                      <div
                        key={index}
                        className='tb:mt-12'
                      >
                        <h3 className='tb:text-tm14 tb:mb-4'>{index ? t.matches : t.refs}</h3>
                        {index === 1 && (
                          <p className='tb:mb-8 tb:text-t12 tb:text-text-secondary'>
                            {t.literalHint}
                          </p>
                        )}
                        {!entries.length && <p>{t.noRefs}</p>}
                        {entries.map((entry, i) => (
                          <div
                            key={i}
                            className='tb:flex tb:flex-wrap tb:items-center tb:justify-between tb:gap-x-16 tb:gap-y-4 tb:border-t tb:border-secondary-200 tb:py-8'
                          >
                            <code className='tb:min-w-0 tb:text-t14'>
                              {'variable' in entry ? entry.variable : entry.value}
                            </code>
                            <div className='tb:flex tb:min-w-0 tb:items-center tb:gap-8'>
                              <code className='tb:text-t12 tb:text-text-secondary'>
                                {entry.file}:{entry.line}
                              </code>
                              <CopyButton
                                label={site.copy + ' ' + entry.file + ':' + entry.line}
                                copiedLabel={site.copied}
                                value={entry.file + ':' + entry.line}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  )}
                </div>
              )}
            </details>
          )}
          {usage && usage.status !== 'complete' && (
            <p className='tb:text-t12 tb:text-text-secondary'>
              {usage.status === 'partial' ? t.partial : t.skipped}
            </p>
          )}
          {report.unchanged.length > 0 &&
            !only &&
            !theme &&
            (kind === 'values' || kind === 'all') && (
              <details>
                <summary className='tb:cursor-pointer'>{t.unchanged}</summary>
                {report.unchanged.map((item) => (
                  <p
                    key={JSON.stringify([item.id, item.mode])}
                    className='tb:mt-8 tb:text-t12 tb:break-all'
                  >
                    <strong className='tb:mr-8'>{modeName(item.mode)}</strong>
                    <code className='tb:mr-8'>
                      {item.paths.map((p) => p.join(' ← ')).join(', ')}
                    </code>
                    {item.css}
                  </p>
                ))}
              </details>
            )}
        </>
      )}
    </div>
  );
}
