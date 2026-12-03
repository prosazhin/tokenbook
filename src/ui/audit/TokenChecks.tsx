import { Badge } from '@prosazhin/pbcomponents';
import Link from '../Link.tsx';
import type { TokenFinding } from '../../core/audit.ts';
import { useClientText } from '../ClientText.tsx';
import type { ClientText } from '../client-text.ts';
import { checkAnchor } from '../utils.ts';
import { LEVEL_COLOR } from './level-color.ts';

/** Текст находки: связанные токены в кавычках, у проверки дальтонизма — названия статусов. */
export const findingText = (finding: TokenFinding, a: ClientText['audit']) => {
  const other = (finding.with ?? [])
    .map((id) =>
      finding.kind === 'cvd'
        ? (a.findings.families[id] ?? id)
        : finding.kind === 'states'
          ? id
          : `«${id}»`
    )
    .join(', ');
  const value = finding.value;
  return a.findings.kinds[finding.kind](
    finding.level,
    value === undefined
      ? ''
      : finding.kind === 'thinFocus'
        ? String(Number(value.toFixed(2)))
        : value.toFixed(2),
    value === undefined ? '' : value.toFixed(0),
    other
  );
};

/**
 * Находки аудита по токену: уровень, проверка и что именно найдено. Заголовок проверки ведёт к её блоку
 * на странице «Аудит», если страница есть на сайте. Работает для токена любого типа: показывает то, что проверки о нём знают.
 */
const TokenChecks = ({
  findings,
  auditHref,
}: {
  findings: TokenFinding[];
  /** Адрес страницы «Аудит»; без него заголовки проверок — обычный текст. */
  auditHref?: string;
}) => {
  const a = useClientText().audit;
  return (
    <ul className='tb:border-secondary-200 tb:divide-secondary-200 tb:divide-y tb:overflow-hidden tb:rounded-12 tb:border'>
      {findings.map((finding) => (
        <li
          key={finding.kind}
          className='tb:flex tb:items-start tb:gap-x-12 tb:px-16 tb:py-10'
        >
          <span className='tb:pt-2'>
            <Badge
              size='xs'
              color={LEVEL_COLOR[finding.level]}
              theme='light'
            >
              {a.levels[finding.level]}
            </Badge>
          </span>
          <span className='tb:flex tb:min-w-0 tb:flex-1 tb:flex-col tb:gap-y-2'>
            {auditHref ? (
              <Link
                href={`${auditHref}#${checkAnchor(finding.check)}`}
                className='tb-link tb:text-t14 tb:self-start'
              >
                {a.checks[finding.check]}
              </Link>
            ) : (
              <span className='tb:text-t14 tb:text-text-primary'>{a.checks[finding.check]}</span>
            )}
            <span className='tb:text-t12 tb:text-text-secondary tb:break-words'>
              {findingText(finding, a)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
};

export default TokenChecks;
