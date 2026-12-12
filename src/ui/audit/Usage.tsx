import { Badge } from '@prosazhin/pbcomponents';
import type { UsageAudit } from '../../core/audit.ts';
import { Gauge, Rows, TagList, type AuditProps } from './parts.tsx';
import TokenTag from './TokenTag.tsx';

/** Охват кода, устаревшие токены, значения вручную, самые частые и неиспользуемые токены. */
export const UsageBlock = ({ data, a, link }: AuditProps & { data: UsageAudit }) => {
  const text = a.checks.usage;
  const { report } = data;
  const used = report.tokens - report.unused.length;
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-32'>
      <div className='tb:text-t14 tb:flex tb:flex-col tb:gap-8 tb:sm-min:flex-row tb:sm-min:items-center'>
        <div className='tb:flex tb:sm-min:flex-1'>
          <Gauge
            value={used}
            max={Math.max(report.tokens, 1)}
            marks={[]}
            level={report.unused.length > 0 ? 'info' : 'ok'}
            label={text.scope(report.files, report.tokens, used)}
          />
        </div>
        <span className='tb:tabular-nums'>{text.scope(report.files, report.tokens, used)}</span>
      </div>
      {report.deprecated.length > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <h3 className='tb:text-tm16'>{text.deprecated}</h3>
          <Rows
            items={report.deprecated}
            render={(item) => (
              <li
                key={item.id}
                className='tb:text-t14 tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-6'
              >
                <TokenTag
                  id={item.id}
                  href={link(item.id)}
                  link
                />
                <span>{text.deprecatedIn(item.files)}</span>
              </li>
            )}
          />
        </div>
      )}
      {report.hardcoded.length > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <h3 className='tb:text-tm16 tb:flex tb:items-center tb:gap-x-8'>
            {text.hardcoded}
            <Badge
              size='xs'
              color='warning'
              theme='light'
            >
              {report.hardcoded.length}
            </Badge>
          </h3>
          <Rows
            items={report.hardcoded}
            render={(item) => (
              <li
                key={`${item.file}:${item.line}:${item.value}`}
                className='tb:text-t14 tb:flex tb:flex-col tb:gap-y-6'
              >
                <span>
                  <code className='tb:break-all'>
                    {item.file}:{item.line}
                  </code>{' '}
                  <code>{item.value}</code>
                </span>
                <span className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-8'>
                  {item.token ? (
                    <>
                      {text.replace}:{' '}
                      <TokenTag
                        id={item.token}
                        href={link(item.token)}
                        link
                      />
                    </>
                  ) : (
                    text.noToken
                  )}
                </span>
              </li>
            )}
          />
        </div>
      )}
      {report.used.length > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <h3 className='tb:text-tm16'>{text.top}</h3>
          <Rows
            items={report.used}
            render={(item) => (
              <li
                key={item.id}
                className='tb:text-t14 tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-6'
              >
                <TokenTag
                  id={item.id}
                  href={link(item.id)}
                  link
                />
                <span>{text.uses(item.uses, item.files)}</span>
              </li>
            )}
          />
        </div>
      )}
      {report.unused.length > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <h3 className='tb:text-tm16 tb:flex tb:items-center tb:gap-x-8'>
            {text.unused}
            <Badge
              size='xs'
              color='secondary'
              theme='light'
            >
              {report.unused.length}
            </Badge>
          </h3>
          {Array.from(Map.groupBy(report.unused, (id) => id.split('.')[0])).map(([group, ids]) => (
            <div
              key={group}
              className='tb:flex tb:flex-col tb:gap-y-8'
            >
              <h4 className='tb:text-tm14 tb:wrap-anywhere'>
                {group} <span className='tb:text-text-secondary'>{ids.length}</span>
              </h4>
              <TagList
                ids={ids}
                link={link}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
