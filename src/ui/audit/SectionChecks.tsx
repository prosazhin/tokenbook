import clsx from 'clsx';
import { AUDIT_CHECKS, type AuditCheckId } from '../../core/features.ts';
import { worstLevel, type TokenFinding } from '../../core/audit.ts';
import type { TokenbookModel } from '../../core/types.ts';
import { getAuditMessages } from '../../i18n-audit.ts';
import { getMessages } from '../../i18n.ts';
import Link from '../Link.tsx';
import { Ring } from '../StatCards.tsx';
import { checkAnchor } from '../utils.ts';

const TONE = { warning: 'danger', info: 'warning', ok: 'success' } as const;

/**
 * Проверки аудита, которые касаются токенов раздела: карточка на проверку с кольцом — какая доля токенов
 * к проверке (или полное зелёное, если всё в порядке). Сначала то, что требует внимания; карточка ведёт к блоку проверки
 * на странице «Аудит». Раздел, которого проверки не касаются, ничего не показывает.
 */
const SectionChecks = ({
  findings,
  model,
  auditHref,
}: {
  /** Находки токенов этого раздела. */
  findings: TokenFinding[][];
  model: Pick<TokenbookModel, 'locale' | 'strings'>;
  auditHref?: string;
}) => {
  const a = getAuditMessages(model);
  const { statOf } = getMessages(model);
  const rank = { warning: 0, info: 1, ok: 2 } as const;
  const rows = AUDIT_CHECKS.flatMap((check: AuditCheckId) => {
    const own = findings.flat().filter((finding) => finding.check === check);
    if (own.length === 0) return [];
    const flagged = own.filter((finding) => finding.level !== 'ok').length;
    return [
      {
        check,
        level: worstLevel(own.map((finding) => finding.level)),
        flagged,
        total: own.length,
      },
    ];
  }).sort((x, y) => rank[x.level] - rank[y.level]);
  if (rows.length === 0) return null;
  return (
    <section aria-label={a.findings.sectionTitle}>
      {/* Карточки тянутся на всю ширину: одна — во всю строку, две и три — в ряд, дальше — перенос по три. */}
      <ul className='tb:flex tb:flex-wrap tb:gap-8'>
        {rows.map(({ check, level, flagged, total }) => {
          // Кольцо — доля токенов к проверке цветом уровня; всё в порядке — полное зелёное.
          const part = flagged > 0 ? flagged : total;
          const body = (
            <>
              <Ring
                part={part}
                total={total}
                tone={TONE[level]}
                label={`${part} ${statOf(total)}`}
                size={40}
                showValue={false}
              />
              <span className='tb:flex tb:min-w-0 tb:flex-col tb:gap-y-2'>
                <span className='tb:text-tm14 tb:text-text-primary'>{a.checks[check].title}</span>
                <span
                  className={clsx(
                    'tb:text-t12',
                    level === 'warning' ? 'tb:text-danger-300' : 'tb:text-text-secondary'
                  )}
                >
                  {flagged > 0
                    ? `${a.levels[level]} · ${flagged} ${statOf(total)}`
                    : a.findings.clean}
                </span>
              </span>
            </>
          );
          const card =
            'tb:border-secondary-200 tb:flex tb:h-full tb:items-center tb:gap-x-12 tb:rounded-12 tb:border tb:p-12';
          return (
            <li
              key={check}
              className='tb:sm-min:basis-[calc((100%-8px)/2)] tb:lg-min:basis-[calc((100%-16px)/3)] tb:min-w-0 tb:shrink-0 tb:grow tb:basis-full'
            >
              {auditHref ? (
                <Link
                  href={`${auditHref}#${checkAnchor(check)}`}
                  className={`${card} tb:hover:border-primary-300 tb:transition-colors tb:duration-150`}
                >
                  {body}
                </Link>
              ) : (
                <div className={card}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default SectionChecks;
