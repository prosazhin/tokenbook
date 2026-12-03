import { Badge, Collapse } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';
import {
  auditEntries,
  auditScore,
  auditTokens,
  systemNotes,
  type Audit,
  type AuditCheckId,
} from '../core/audit.ts';
import type { UsageReport } from '../core/scan.ts';
import type { TokenbookModel } from '../core/types.ts';
import { getAuditMessages } from '../i18n-audit.ts';
import type { Messages } from '../i18n.ts';
import { ApcaBlock, NonTextBlock, TextBlock } from './audit/Contrast.tsx';
import { CvdBlock, ScaleBlock } from './audit/Palette.tsx';
import { CheckSection, LEVEL_COLOR, tokenLinks, type AuditProps } from './audit/parts.tsx';
import { GraphBlock, GridBlock, SystemBlock } from './audit/Structure.tsx';
import { UsageBlock } from './audit/Usage.tsx';
import PageHeader from './PageHeader.tsx';
import StatCards from './StatCards.tsx';
import { Heading } from './views/shared.tsx';
import { checkAnchor } from './utils.ts';

interface AuditPageProps {
  model: TokenbookModel;
  /** Отчёт сканера кода (ключ `usage` в конфиге) или `null`, если код не сканируется. */
  usage: UsageReport | null;
  /** Пути из `usage` конфига: показываются в поле, если отчёт построить не вышло. */
  usagePaths?: string[];
  /** Папки проекта, где вероятно лежит код: подсказка для настройки проверки (только `dev`). */
  usageSuggest?: string[];
  route: string;
  t: Messages;
}

/** Строка итога каждой проверки: из неё же собирается карточка в сводке и подпись у заголовка. */
const stats = (audit: Audit, a: AuditProps['a']): Record<AuditCheckId, string> => {
  const { text, nonText, apca, graph, cvd, scale, grid, system, usage } = audit;
  const type = grid?.type;
  return {
    text: text ? a.checks.text.stat(text.failing, text.largeOnly, text.total) : '',
    nonText: nonText ? a.checks.nonText.stat(nonText.failing, nonText.items.length) : '',
    apca: apca ? a.checks.apca.stat(apca.diverging, apca.pairs.length) : '',
    graph: graph
      ? a.checks.graph.stat(
          graph.palette.unused.length,
          graph.duplicates.length,
          graph.similar.length
        )
      : '',
    cvd: cvd
      ? a.checks.cvd.stat(cvd.pairs.filter((pair) => pair.level !== 'ok').length, cvd.pairs.length)
      : '',
    scale: scale
      ? a.checks.scale.stat(
          scale.scales.filter((item) => Object.values(item.broken).some((list) => list.length > 0))
            .length
        )
      : '',
    grid: grid
      ? a.checks.grid.stat(
          grid.space?.off ?? 0,
          grid.space?.tokens.length ?? 0,
          (type?.small.length ?? 0) + (type?.tight.length ?? 0)
        )
      : '',
    system: system ? a.checks.system.stat(systemNotes(system)) : '',
    usage: usage
      ? a.checks.usage.stat(
          usage.report.unused.length,
          usage.report.tokens,
          usage.report.hardcoded.length,
          usage.report.files
        )
      : a.checks.usage.setup.stat,
  };
};

/** Что делать с результатом каждой проверки; пустая строка — делать нечего. */
const fixes = (audit: Audit, a: AuditProps['a']): Partial<Record<AuditCheckId, string>> => {
  const { text, nonText, graph, cvd, scale, grid, system } = audit;
  return {
    text: text ? a.checks.text.fix(text.failing, text.largeOnly) : '',
    nonText: nonText ? a.checks.nonText.fix(nonText.failing) : '',
    graph: graph
      ? a.checks.graph.fix(
          graph.palette.unused.length + graph.duplicates.length + graph.similar.length
        )
      : '',
    cvd: cvd ? a.checks.cvd.fix(cvd.pairs.filter((pair) => pair.level !== 'ok').length) : '',
    scale: scale
      ? a.checks.scale.fix(
          scale.scales.filter((item) => Object.values(item.broken).some((list) => list.length > 0))
            .length
        )
      : '',
    grid: grid
      ? a.checks.grid.fix(
          (grid.space?.off ?? 0) + (grid.type?.small.length ?? 0) + (grid.type?.tight.length ?? 0)
        )
      : '',
    system: system ? a.checks.system.fix(systemNotes(system)) : '',
  };
};

/** Страница «Аудит»: проверки по значениям и ссылкам токенов (и по коду, если задан `usage`) — сводка сверху и по блоку на проверку ниже. */
const AuditPage = async ({
  model,
  usage,
  usageSuggest = [],
  usagePaths = [],
  route,
  t,
}: AuditPageProps) => {
  // Настройка путей к коду нужна только в `dev`: в статичный сайт её код (запросы к серверу правки) не попадает.
  const UsageSetup =
    process.env.TOKENBOOK_BUILD === '1' ? null : (await import('./audit/UsageSetup.tsx')).default;
  const a = getAuditMessages(model);
  const audit = auditTokens(model, usage);
  const score = auditScore(audit);
  // В `dev` проверка «Использование в коде» есть всегда: без настройки в её блоке задаются пути к коду.
  const usageSetup = model.audit.usage && model.preview && !audit.usage;
  const entries = [
    ...auditEntries(audit),
    ...(usageSetup ? [{ id: 'usage' as const, level: 'info' as const }] : []),
  ];
  const summary = stats(audit, a);
  const advice = fixes(audit, a);
  const props: AuditProps = { model, a, link: tokenLinks(model, route) };
  // «Использование в коде» — настройка, а не проверка токенов: в сводку и таблицу не входит, блок идёт последним.
  // APCA — справка к контрасту текста: своего статуса у неё нет, она раскрывается внутри блока «Контраст текста».
  const checks = entries.filter((entry) => entry.id !== 'usage' && entry.id !== 'apca');
  const warnings = checks.filter((entry) => entry.level === 'warning').length;
  const infos = checks.filter((entry) => entry.level === 'info').length;
  const blocks: Record<AuditCheckId, () => React.ReactNode> = {
    text: () =>
      audit.text && (
        <TextBlock
          {...props}
          data={audit.text}
        />
      ),
    nonText: () =>
      audit.nonText && (
        <NonTextBlock
          {...props}
          data={audit.nonText}
        />
      ),
    apca: () =>
      audit.apca && (
        <ApcaBlock
          {...props}
          data={audit.apca}
        />
      ),
    graph: () =>
      audit.graph && (
        <GraphBlock
          {...props}
          data={audit.graph}
        />
      ),
    cvd: () =>
      audit.cvd && (
        <CvdBlock
          {...props}
          data={audit.cvd}
        />
      ),
    scale: () =>
      audit.scale && (
        <ScaleBlock
          {...props}
          data={audit.scale}
        />
      ),
    grid: () =>
      audit.grid && (
        <GridBlock
          {...props}
          data={audit.grid}
        />
      ),
    system: () =>
      audit.system && (
        <SystemBlock
          {...props}
          data={audit.system}
        />
      ),
    usage: () =>
      audit.usage ? (
        <UsageBlock
          {...props}
          data={audit.usage}
        />
      ) : (
        usageSetup &&
        UsageSetup && (
          <UsageSetup
            text={a.checks.usage.setup}
            paths={usagePaths}
            suggest={usageSuggest}
            failed={usagePaths.length > 0}
          />
        )
      ),
  };

  return (
    <article className='tb:flex tb:flex-col tb:gap-y-32'>
      <PageHeader
        title={a.title}
        help={{ topic: 'audit' }}
      />
      {/* Что это и как читать статусы — до цифр: без этого сводка остаётся набором меток. */}
      <div className='tb:-mt-16 tb:flex tb:flex-col tb:gap-y-16'>
        <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{a.intro}</p>
        <ul className='tb:text-t14 tb:text-text-secondary tb:flex tb:flex-col tb:gap-y-8'>
          {(['warning', 'info', 'ok'] as const).map((level) => (
            <li
              key={level}
              className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-8 tb:gap-y-4'
            >
              <Badge
                size='s'
                color={LEVEL_COLOR[level]}
                theme='light'
              >
                {a.levels[level]}
              </Badge>
              {a.legend[level]}
            </li>
          ))}
        </ul>
      </div>
      {/* Сводка: итог цифрами и список проверок — каждая ведёт к своему блоку ниже. */}
      <StatCards
        of={t.statOf}
        items={[
          {
            label: a.stats.checks,
            part: checks.length - warnings - infos,
            total: checks.length,
            tone: 'success',
          },
          {
            label: a.stats.violations,
            part: warnings,
            total: checks.length,
            tone: warnings > 0 ? 'danger' : 'success',
          },
          {
            label: a.stats.review,
            part: infos,
            total: checks.length,
            tone: infos > 0 ? 'warning' : 'success',
          },
          ...(score
            ? [
                {
                  label: a.stats.score,
                  part: score.score,
                  total: 100,
                  tone:
                    score.score >= 90
                      ? ('success' as const)
                      : score.score >= 70
                        ? ('warning' as const)
                        : ('danger' as const),
                },
              ]
            : []),
        ]}
      />
      <ul className='tb:border-secondary-200 tb:divide-secondary-200 tb:divide-y tb:overflow-hidden tb:rounded-16 tb:border'>
        {checks.map(({ id, level }) => (
          <li key={id}>
            <Link
              href={`#${checkAnchor(id)}`}
              className='tb:hover:bg-secondary-50 tb:flex tb:items-center tb:gap-x-16 tb:px-16 tb:py-12 tb:transition-colors tb:duration-150'
            >
              <span className='tb:flex tb:min-w-0 tb:flex-1 tb:flex-col tb:gap-y-2'>
                <span className='tb:text-tm16 tb:text-text-primary'>{a.checks[id].title}</span>
                <span className='tb:text-t14 tb:text-text-secondary'>{summary[id]}</span>
              </span>
              <Badge
                size='s'
                color={LEVEL_COLOR[level]}
                theme='light'
              >
                {a.levels[level]}
              </Badge>
            </Link>
          </li>
        ))}
      </ul>
      {/* Проверки одна под другой: заголовок с якорем, между блоками большой отступ, чтобы не сливались. */}
      <div className='tb:mt-32 tb:flex tb:flex-col tb:gap-y-64'>
        {checks.map(({ id, level }) => (
          <section key={id}>
            <Heading
              id={checkAnchor(id)}
              meta={
                <>
                  <Badge
                    size='s'
                    color={LEVEL_COLOR[level]}
                    theme='light'
                  >
                    {a.levels[level]}
                  </Badge>
                </>
              }
              t={t}
            >
              {a.checks[id].title}
            </Heading>
            <CheckSection
              level={level}
              stat={summary[id]}
              rule={a.checks[id].rule}
              fix={advice[id]}
            >
              {blocks[id]()}
              {id === 'text' && audit.apca && (
                <Collapse summary={a.checks.apca.more}>
                  <div className='tb:flex tb:flex-col tb:gap-y-16 tb:pt-12'>
                    <p className='tb:text-t14 tb:text-text-secondary tb:max-w-680'>
                      {a.checks.apca.rule}
                    </p>
                    {blocks.apca()}
                  </div>
                </Collapse>
              )}
            </CheckSection>
          </section>
        ))}
        {entries.some((entry) => entry.id === 'usage') && (
          <section>
            <Heading
              id={checkAnchor('usage')}
              t={t}
            >
              {a.checks.usage.title}
            </Heading>
            <CheckSection
              level={entries.find((entry) => entry.id === 'usage')!.level}
              stat={summary.usage}
              rule={a.checks.usage.rule}
            >
              {blocks.usage()}
            </CheckSection>
          </section>
        )}
      </div>
    </article>
  );
};

export default AuditPage;
