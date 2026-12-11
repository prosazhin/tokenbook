import { Badge } from '@prosazhin/pbcomponents';
import {
  CVD_HARD,
  CVD_MERGE,
  type CvdAudit,
  type CvdPair,
  type CvdView,
  type ScaleAudit,
  type ScaleCohort,
  type ScaleSeries,
} from '../../core/audit.ts';
import { modeTitle } from '../../i18n.ts';
import { Gauge, LEVEL_COLOR, ModeGroup, ThemePanel, TokenId, type AuditProps } from './parts.tsx';
import TokenTag from './TokenTag.tsx';

const VIEWS: CvdView[] = ['normal', 'prot', 'deut', 'trit'];

const Swatch = ({ color, label }: { color: string; label?: string }) => (
  <span
    aria-hidden
    title={label}
    className='tb:border-secondary-200 tb:block tb:h-32 tb:min-w-0 tb:flex-1 tb:rounded-6 tb:border'
    style={{ background: color }}
  />
);

const PairRow = ({
  pair,
  mode,
  data,
  a,
}: AuditProps & { pair: CvdPair; mode: string; data: CvdAudit }) => {
  const result = pair.modes[mode];
  const left = data.families.find((family) => family.id === pair.a)?.modes[mode];
  const right = data.families.find((family) => family.id === pair.b)?.modes[mode];
  if (!Object.hasOwn(pair.modes, mode) || !left?.views || !right?.views) return null;
  const distance = result.distances[result.worst];
  // Словами — то же, что на метке: «почти не отличить» только при частых формах дальтонизма (`merges`),
  // при редкой тританопии та же близость — «отличить трудно».
  const near = result.merges ? 0 : Math.max(distance, CVD_MERGE);
  const closeness = a.checks.cvd.closeness(near < 0.06 ? 'same' : near < 0.1 ? 'hard' : 'apart');
  const names = a.checks.cvd.families;
  return (
    <li className='tb:flex tb:flex-col tb:gap-y-8'>
      <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-8'>
        <span className='tb:flex tb:w-96 tb:shrink-0 tb:gap-x-4'>
          <Swatch color={left.views[result.worst]} />
          <Swatch color={right.views[result.worst]} />
        </span>
        <span className='tb:text-t14 tb:flex tb:min-w-0 tb:flex-1 tb:flex-wrap tb:items-center tb:gap-x-8 tb:gap-y-6'>
          <span>
            {names[pair.a]} / {names[pair.b]}
          </span>
          {result.level !== 'ok' && (
            <Badge
              size='xs'
              color={result.merges ? 'danger' : LEVEL_COLOR[result.level]}
              theme='light'
            >
              {(result.merges ? a.checks.cvd.merges : a.checks.cvd.hard)(
                a.checks.cvd.views[result.worst]
              )}
            </Badge>
          )}
        </span>
      </div>
      <div className='tb:text-t14 tb:flex tb:items-center tb:gap-x-8'>
        {/* Шкала различимости: чем длиннее полоса, тем легче отличить цвета; словами — справа. */}
        <Gauge
          value={distance}
          max={0.3}
          marks={[CVD_MERGE, CVD_HARD]}
          level={result.merges ? 'warning' : result.level}
          label={closeness}
        />
        <span className='tb:w-144 tb:shrink-0 tb:text-right'>{closeness}</span>
      </div>
    </li>
  );
};

/** Каждый статус в четырёх видах и пары: как выглядят рядом при худшей форме дальтонизма. */
export const CvdBlock = ({ data, model, a, link }: AuditProps & { data: CvdAudit }) => {
  const modes = model.modes.filter((mode) =>
    data.families.some((family) => Object.hasOwn(family.modes, mode))
  );
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-12'>
      <ModeGroup
        modes={modes}
        model={model}
      >
        {modes.map((mode) => (
          <ThemePanel
            key={mode}
            mode={mode}
            model={model}
            single={modes.length === 1}
          >
            <div
              className='tb:text-t14 tb:grid tb:items-center tb:gap-x-8 tb:gap-y-8'
              style={{ gridTemplateColumns: 'minmax(168px, 1.4fr) repeat(4, minmax(0, 2fr))' }}
            >
              <span />
              {VIEWS.map((view) => (
                <span
                  key={view}
                  className='tb:text-tm14 tb:truncate'
                >
                  {a.checks.cvd.views[view]}
                </span>
              ))}
              {data.families.map((family) => {
                const item = family.modes[mode];
                if (!Object.hasOwn(family.modes, mode)) return null;
                return (
                  <div
                    key={family.id}
                    className='tb:contents'
                  >
                    <span className='tb:min-w-0'>
                      <span className='tb:block'>{a.checks.cvd.families[family.id]}</span>
                      <span className='tb:block'>
                        <TokenId
                          id={item.token}
                          link={link}
                        />
                      </span>
                    </span>
                    {VIEWS.map((view) => (
                      <span
                        key={view}
                        aria-hidden
                        title={item.views[view]}
                        className='tb:border-secondary-200 tb:block tb:h-40 tb:rounded-6 tb:border'
                        style={{ background: item.views[view] }}
                      />
                    ))}
                  </div>
                );
              })}
            </div>
            <ul className='tb:flex tb:flex-col tb:gap-y-16'>
              {data.pairs.map((pair) => (
                <PairRow
                  key={`${pair.a}|${pair.b}`}
                  pair={pair}
                  mode={mode}
                  data={data}
                  model={model}
                  a={a}
                  link={link}
                />
              ))}
            </ul>
          </ThemePanel>
        ))}
      </ModeGroup>
      <div className='tb:flex tb:flex-wrap tb:gap-8'>
        <Badge
          size='xs'
          color='secondary'
          theme='light'
        >
          {a.checks.cvd.scale}
        </Badge>
        <Badge
          size='xs'
          color='secondary'
          theme='light'
        >
          {a.heuristic}
        </Badge>
      </div>
    </div>
  );
};

const CHART = { width: 640, height: 240, left: 36, right: 12, top: 12, bottom: 28 };

/**
 * Светлота по ступеням: линия на каждую шкалу цветом её средней ступени, на каждой ступени —
 * полоса разброса между самой тёмной и самой светлой шкалой.
 */
const CohortChart = ({
  cohort,
  scales,
  mode,
  a,
}: {
  cohort: ScaleCohort;
  scales: ScaleSeries[];
  mode: string;
  a: AuditProps['a'];
}) => {
  const plot = {
    x: (index: number) =>
      CHART.left +
      (index / Math.max(cohort.steps.length - 1, 1)) * (CHART.width - CHART.left - CHART.right),
    y: (value: number) => CHART.top + (1 - value) * (CHART.height - CHART.top - CHART.bottom),
  };
  const rows = cohort.scales.flatMap((id) => {
    const scale = scales.find((item) => item.id === id);
    return scale && Object.hasOwn(scale.lightness, mode)
      ? [{ scale, lightness: scale.lightness[mode] }]
      : [];
  });
  return (
    <figure className='tb:flex tb:flex-col tb:gap-y-12'>
      <svg
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        role='img'
        aria-label={`${a.checks.scale.lightness}: ${a.checks.scale.cohort(rows.length)}`}
        className='tb:text-text-secondary tb:h-auto tb:w-full tb:max-w-680'
      >
        {[0, 0.25, 0.5, 0.75, 1].map((value) => (
          <g key={value}>
            <line
              x1={CHART.left}
              x2={CHART.width - CHART.right}
              y1={plot.y(value)}
              y2={plot.y(value)}
              stroke='currentColor'
              strokeOpacity={0.2}
            />
            <text
              x={CHART.left - 6}
              y={plot.y(value) + 4}
              textAnchor='end'
              fontSize={11}
              fill='currentColor'
            >
              {value}
            </text>
          </g>
        ))}
        {cohort.steps.map((step, index) => {
          const column = rows.map((row) => row.lightness[index]);
          const top = plot.y(Math.max(...column));
          return (
            <g key={step}>
              <rect
                x={plot.x(index) - 6}
                y={top}
                width={12}
                height={Math.max(plot.y(Math.min(...column)) - top, 1)}
                rx={6}
                fill='currentColor'
                fillOpacity={0.14}
              >
                <title>{`${a.checks.scale.spread}: ${cohort.spread[index].toFixed(2)}`}</title>
              </rect>
              <text
                x={plot.x(index)}
                y={CHART.height - 8}
                textAnchor='middle'
                fontSize={11}
                fill='currentColor'
              >
                {step}
              </text>
            </g>
          );
        })}
        {rows.map(({ scale, lightness }) => {
          const color = scale.colors[mode][Math.floor(scale.steps.length / 2)];
          return (
            <g key={scale.id}>
              <polyline
                points={lightness
                  .map((value, index) => `${plot.x(index)},${plot.y(value)}`)
                  .join(' ')}
                fill='none'
                stroke={color}
                strokeWidth={2}
              />
              {lightness.map((value, index) => (
                <circle
                  key={scale.steps[index]}
                  cx={plot.x(index)}
                  cy={plot.y(value)}
                  r={scale.broken[mode]?.includes(index) ? 5 : 2.5}
                  fill={
                    scale.broken[mode]?.includes(index) ? 'var(--theme-color-danger-300)' : color
                  }
                >
                  <title>{`${scale.id} ${scale.steps[index]}: ${value.toFixed(3)}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className='tb:text-t14 tb:text-text-primary tb:flex tb:flex-wrap tb:gap-x-12 tb:gap-y-6'>
        <span className='tb:text-tm14'>{a.checks.scale.lightness}</span>
        <span>{a.checks.scale.step}</span>
        {rows.map(({ scale }) => (
          <span
            key={scale.id}
            className='tb:inline-flex tb:items-center tb:gap-x-4'
          >
            <span
              aria-hidden
              className='tb:size-8 tb:rounded-999'
              style={{ background: scale.colors[mode][Math.floor(scale.steps.length / 2)] }}
            />
            {scale.id}
          </span>
        ))}
      </figcaption>
    </figure>
  );
};

/** Полоска ступеней шкалы и теги ступеней, где светлота идёт против направления. */
const Strip = ({
  scale,
  mode,
  model,
  a,
  link,
}: AuditProps & { scale: ScaleSeries; mode: string }) => (
  <li className='tb:flex tb:flex-col tb:gap-y-8'>
    <span className='tb:text-t14 tb:flex tb:flex-wrap tb:items-center tb:gap-x-8 tb:gap-y-8'>
      <code>{scale.id}</code>
      <Badge
        size='xs'
        color='secondary'
        theme='light'
      >
        {mode === 'default' ? a.noTheme : modeTitle(mode, model)}
      </Badge>
    </span>
    <span className='tb:flex tb:gap-x-2'>
      {scale.colors[mode].map((color, index) => (
        <span
          key={scale.steps[index]}
          title={`${scale.steps[index]}: ${scale.lightness[mode][index].toFixed(3)}`}
          className='tb:h-32 tb:min-w-0 tb:flex-1 tb:rounded-4'
          style={{
            background: color,
            outline: scale.broken[mode].includes(index)
              ? '2px solid var(--theme-color-danger-300)'
              : undefined,
            outlineOffset: 1,
          }}
        />
      ))}
    </span>
    <ul className='tb:flex tb:flex-wrap tb:gap-8'>
      {scale.broken[mode].map((index) => (
        <li key={scale.steps[index]}>
          <TokenTag
            id={`${scale.id}.${scale.steps[index]}`}
            href={link(`${scale.id}.${scale.steps[index]}`)}
          />
        </li>
      ))}
    </ul>
  </li>
);

/** Кривые светлоты палитры и шкалы, нарушающие направление. */
export const ScaleBlock = ({ data, model, a, link }: AuditProps & { data: ScaleAudit }) => {
  const broken = data.scales.flatMap((scale) =>
    Object.entries(scale.broken).flatMap(([mode, list]) =>
      list.length > 0 ? [{ scale, mode }] : []
    )
  );
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-24'>
      {data.cohorts.map((cohort) => {
        const mode = Object.keys(data.scales.find((s) => s.id === cohort.scales[0])!.lightness)[0];
        return (
          <div
            key={cohort.scales.join('|')}
            className='tb:border-secondary-200 tb:flex tb:flex-col tb:gap-y-12 tb:rounded-16 tb:border tb:p-24'
          >
            <h3 className='tb:text-tm16 tb:flex tb:flex-wrap tb:items-center tb:gap-x-8'>
              {a.checks.scale.cohort(cohort.scales.length)}
              <Badge
                size='xs'
                color='secondary'
                theme='light'
              >
                {mode === 'default' ? a.noTheme : modeTitle(mode, model)}
              </Badge>
              <Badge
                size='xs'
                color='secondary'
                theme='light'
              >
                {`${a.checks.scale.spread} ${Math.max(...cohort.spread).toFixed(2)}`}
              </Badge>
            </h3>
            <CohortChart
              cohort={cohort}
              scales={data.scales}
              mode={mode}
              a={a}
            />
          </div>
        );
      })}
      {broken.length > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <h3 className='tb:text-tm16'>{a.checks.scale.broken}</h3>
          <ul className='tb:flex tb:flex-col tb:gap-y-16'>
            {broken.map(({ scale, mode }) => (
              <Strip
                key={`${scale.id}|${mode}`}
                scale={scale}
                mode={mode}
                model={model}
                a={a}
                link={link}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
