import { Badge } from '@prosazhin/pbcomponents';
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
const stats = (audit: Audit, a: AuditProps['a']) => {
  const { text, nonText, apca, graph, cvd, scale, grid, system } = audit;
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
  };
};

/** Что делать с результатом каждой проверки; пустая строка — делать нечего. */
const fixes = (audit: Audit, a: AuditProps['a']): Partial<Record<AuditCheckId, string>> => {
  const { text, nonText, graph, cvd, scale, grid } = audit;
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
  const AskAssistant =
    process.env.TOKENBOOK_BUILD === '1' ? null : (await import('./Assistant.tsx')).AskAssistant;
  const UsageSetup =
    process.env.TOKENBOOK_BUILD === '1' ? null : (await import('./audit/UsageSetup.tsx')).default;
  const a = getAuditMessages(model);
  const audit = auditTokens(model, usage);
  const score = auditScore(audit);
  // В `dev` проверка «Использование в коде» есть всегда: без настройки в её блоке задаются пути к коду.
  const usageSetup = model.audit.usage && model.preview && !audit.usage;
  const summary = stats(audit, a);
  const advice = fixes(audit, a);
  const props: AuditProps = { model, a, link: tokenLinks(model, route) };
  // «Использование в коде» — настройка, а не проверка токенов: в сводку и таблицу не входит, блок идёт последним.
  // APCA — справка к контрасту текста: своего статуса у неё нет, она показана внутри блока «Контраст текста».
  const checks = auditEntries(audit).flatMap(({ id, level }) =>
    id === 'usage' || id === 'apca' ? [] : [{ id, level }]
  );
  const order = { warning: 0, info: 1, ok: 2 };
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

  const apca = audit.apca && (
    <section className={audit.text ? 'tb:mt-40' : undefined}>
      <Heading
        level={audit.text ? 3 : 2}
        id={checkAnchor('apca')}
        t={t}
      >
        {a.checks.apca.title}
      </Heading>
      <CheckSection
        level='info'
        stat={summary.apca}
        fix={a.checks.apca.rule}
      >
        {blocks.apca()}
      </CheckSection>
    </section>
  );
  return (
    <article className='tb:flex tb:flex-col tb:gap-y-32'>
      <PageHeader
        title={a.title}
        help={{ topic: 'audit' }}
      />
      {/* Сводка: итог цифрами и список проверок — каждая ведёт к своему блоку ниже. */}
      <StatCards
        twoColumns
        of={t.statOf}
        items={[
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
        ]}
      />
      {checks.length > 0 && (
        <ul className='tb:border-secondary-200 tb:divide-secondary-200 tb:divide-y tb:overflow-hidden tb:rounded-16 tb:border'>
          {checks
            .toSorted((x, y) => order[x.level] - order[y.level])
            .map(({ id, level }) => (
              <li key={id}>
                <Link
                  href={`#${checkAnchor(id)}`}
                  className='tb:hover:bg-secondary-50 tb:flex tb:items-center tb:gap-x-16 tb:px-16 tb:py-12 tb:transition-colors tb:duration-150'
                >
                  <span className='tb:flex tb:min-w-0 tb:flex-1 tb:flex-col tb:gap-y-2'>
                    <span className='tb:text-tm16 tb:text-text-primary'>{a.checks[id].title}</span>
                    <span className='tb:text-t14 tb:text-text-primary'>{summary[id]}</span>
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
      )}
      {/* Проверки одна под другой: заголовок с якорем, между блоками большой отступ, чтобы не сливались. */}
      <div className='tb:mt-16 tb:flex tb:flex-col tb:gap-y-64'>
        {checks.map(({ id, level }) => (
          <section
            key={id}
            className='tb:[&_h2]:flex-1'
          >
            <Heading
              id={checkAnchor(id)}
              action={
                <Badge
                  size='s'
                  color={LEVEL_COLOR[level]}
                  theme='light'
                >
                  {a.levels[level]}
                </Badge>
              }
              t={t}
            >
              {a.checks[id].title}
            </Heading>
            <CheckSection
              level={level}
              stat={summary[id]}
              fix={advice[id]}
            >
              {AskAssistant && level !== 'ok' && (
                <AskAssistant
                  check={id}
                  label={a.checks[id].title}
                  summary={summary[id]}
                  pairs={
                    id === 'text'
                      ? audit.text?.pairs
                          .flatMap((pair) =>
                            Object.entries(pair.results).flatMap(([mode, v]) =>
                              v.ratio !== null && !v.aa
                                ? [
                                    {
                                      mode,
                                      text: pair.text,
                                      background: pair.background,
                                      ratio: v.ratio,
                                      fg: v.text,
                                      bg: v.background,
                                    },
                                  ]
                                : []
                            )
                          )
                          .sort((a, b) => a.ratio - b.ratio)
                          .slice(0, 4)
                      : undefined
                  }
                />
              )}
              {blocks[id]()}
            </CheckSection>
            {id === 'text' && apca}
          </section>
        ))}
        {!audit.text && apca}
        {(audit.usage || usageSetup) && (
          <section>
            <Heading
              id={checkAnchor('usage')}
              t={t}
            >
              {a.checks.usage.title}
            </Heading>
            {blocks.usage()}
          </section>
        )}
      </div>
    </article>
  );
};

export default AuditPage;
