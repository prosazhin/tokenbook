import { Badge } from '@prosazhin/pbcomponents';
import Tip from '../Tip.tsx';
import { contrastLevel, type ContrastLevel } from '../../core/contrast.ts';
import type { ContrastPair } from '../../core/types.ts';
import {
  APCA_USES,
  NON_TEXT_MIN,
  type ApcaAudit,
  type ApcaPair,
  type ApcaResult,
  type AuditLevel,
  type NonTextAudit,
  type TextAudit,
} from '../../core/audit.ts';
import {
  Gauge,
  LEVEL_COLOR,
  ModeGroup,
  Rows,
  ThemePanel,
  TokenId,
  type AuditProps,
} from './parts.tsx';

const passes = (ratio: number | null) => ratio !== null && ratio >= NON_TEXT_MIN;

/** Границы, иконки и фокус: образец в натуральную величину и шкала 1 → 7 с засечкой порога 3:1. */
export const NonTextBlock = ({ data, model, a, link }: AuditProps & { data: NonTextAudit }) => {
  const modes = model.modes.filter((mode) =>
    data.items.some((item) => Object.hasOwn(item.modes, mode))
  );
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-12'>
      <ModeGroup
        modes={modes}
        model={model}
      >
        {modes.map((mode) => {
          const items = data.items
            .flatMap((item) =>
              Object.hasOwn(item.modes, mode)
                ? [{ id: item.id, strict: item.strict, ...item.modes[mode] }]
                : []
            )
            .sort(
              (x, y) =>
                Number(passes(x.ratio)) - Number(passes(y.ratio)) || (x.ratio ?? 0) - (y.ratio ?? 0)
            );
          return (
            <ThemePanel
              key={mode}
              mode={mode}
              model={model}
              single={modes.length === 1}
            >
              <Rows
                items={items}
                limit={12}
                a={a}
                render={(item) => {
                  const level = passes(item.ratio) ? 'ok' : item.strict ? 'warning' : 'info';
                  return (
                    <li
                      key={item.id}
                      className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-6'
                    >
                      <span
                        aria-hidden
                        className='tb:h-24 tb:w-48 tb:shrink-0 tb:rounded-6'
                        style={{ border: `2px solid ${item.css}` }}
                      />
                      <span className='tb:text-t14 tb:min-w-0 tb:flex-1 tb:sm-min:w-1/3 tb:sm-min:flex-none'>
                        <TokenId
                          id={item.id}
                          link={link}
                        />
                      </span>
                      <span className='tb:flex tb:w-full tb:items-center tb:gap-x-8 tb:sm-min:w-auto tb:sm-min:flex-1'>
                        <Gauge
                          value={item.ratio ?? 1}
                          min={1}
                          max={7}
                          marks={[NON_TEXT_MIN]}
                          level={level}
                          label={`${a.checks.nonText.threshold}: ${item.ratio?.toFixed(2)}:1`}
                        />
                        <span className='tb:text-t14 tb:w-64 tb:shrink-0 tb:text-right tb:tabular-nums'>
                          {item.ratio === null ? '—' : `${item.ratio.toFixed(2)}:1`}
                        </span>
                      </span>
                    </li>
                  );
                }}
              />
            </ThemePanel>
          );
        })}
      </ModeGroup>
      <div className='tb:flex tb:flex-wrap tb:gap-8'>
        <Badge
          size='xs'
          color='secondary'
          theme='light'
        >
          {a.checks.nonText.onSurface}
        </Badge>
        <Badge
          size='xs'
          color='secondary'
          theme='light'
        >
          {a.checks.nonText.threshold}
        </Badge>
      </div>
    </div>
  );
};

/** Для каких размеров шрифта годится пара по Lc. */
const fitLabel = (result: ApcaResult, a: AuditProps['a']) => {
  if (result.use === null) return '—';
  if (result.use === 'fail') return a.checks.apca.unfit;
  const tier = APCA_USES.find((item) => item.use === result.use)!;
  if (tier.minSize === Infinity) return a.checks.apca.labelsOnly;
  return tier.minSize === 0 ? a.checks.apca.anySize : a.checks.apca.sizeFrom(tier.minSize);
};

const ApcaRow = ({
  pair,
  mode,
  data,
  a,
  link,
}: AuditProps & { pair: ApcaPair; mode: string; data: ApcaAudit }) => {
  const result = pair.results[mode];
  if (!Object.hasOwn(pair.results, mode)) return null;
  const tier = APCA_USES.find((item) => item.use === result.use);
  const fit = tier ? data.fontSizes.filter((size) => size >= tier.minSize).length : 0;
  const wcagLevel = result.ratio !== null && result.ratio >= 4.5 ? 'ok' : 'warning';
  const lcLevel = result.use === 'fail' ? 'warning' : result.use === 'spot' ? 'info' : 'ok';
  return (
    <li className='tb:flex tb:flex-col tb:gap-y-8'>
      <div className='tb:flex tb:items-center tb:gap-x-12'>
        <span
          aria-hidden
          className='tb:text-tm16 tb:flex tb:h-32 tb:w-48 tb:shrink-0 tb:items-center tb:justify-center tb:rounded-6'
          style={{ color: result.text, background: result.background }}
        >
          Aa
        </span>
        <span className='tb:text-t14 tb:min-w-0'>
          <TokenId
            id={pair.text}
            link={link}
          />{' '}
          /{' '}
          <TokenId
            id={pair.background}
            link={link}
          />
        </span>
      </div>
      <div className='tb:grid tb:grid-cols-1 tb:gap-x-16 tb:gap-y-6 tb:sm-min:grid-cols-2'>
        <div className='tb:text-t14 tb:flex tb:items-center tb:gap-x-8'>
          <span className='tb:w-72 tb:shrink-0'>{a.checks.apca.wcag}</span>
          <Gauge
            value={result.ratio ?? 1}
            min={1}
            max={15}
            marks={[3, 4.5, 7]}
            level={wcagLevel}
            label={`${a.checks.apca.wcag}: ${result.ratio?.toFixed(2)}:1`}
          />
          <span className='tb:w-64 tb:shrink-0 tb:text-right tb:tabular-nums'>
            {result.ratio === null ? '—' : `${result.ratio.toFixed(2)}:1`}
          </span>
        </div>
        <div className='tb:text-t14 tb:flex tb:items-center tb:gap-x-8'>
          <span className='tb:w-72 tb:shrink-0'>Lc</span>
          <Gauge
            value={Math.abs(result.lc ?? 0)}
            max={108}
            marks={APCA_USES.map((item) => item.lc)}
            level={lcLevel}
            label={`${a.checks.apca.lc}: ${Math.abs(result.lc ?? 0).toFixed(0)}`}
          />
          <span className='tb:w-64 tb:shrink-0 tb:text-right tb:tabular-nums'>
            {result.lc === null ? '—' : Math.abs(result.lc).toFixed(0)}
          </span>
        </div>
      </div>
      <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-8'>
        <Badge
          size='xs'
          color={lcLevel === 'ok' ? 'success' : lcLevel === 'info' ? 'warning' : 'danger'}
          theme='light'
        >
          {fitLabel(result, a)}
        </Badge>
        {tier && tier.minSize !== Infinity && (
          <span className='tb:text-t14'>{a.checks.apca.fits(fit, data.fontSizes.length)}</span>
        )}
        {result.diverges && (
          <Badge
            size='xs'
            color='warning'
            theme='light'
          >
            {result.diverges === 'wcag-softer'
              ? a.checks.apca.wcagSofter
              : a.checks.apca.apcaSofter}
          </Badge>
        )}
      </div>
    </li>
  );
};

/** WCAG и APCA рядом: две шкалы, засечки порогов и размеры шрифта, для которых пара годится. */
export const ApcaBlock = ({ data, model, a, link }: AuditProps & { data: ApcaAudit }) => {
  const modes = model.modes.filter((mode) =>
    data.pairs.some((pair) => Object.hasOwn(pair.results, mode))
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
            <ul className='tb:flex tb:flex-col tb:gap-y-24'>
              {data.pairs.map((pair) => (
                <ApcaRow
                  key={`${pair.text}|${pair.background}`}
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
    </div>
  );
};

const TEXT_LEVEL: Record<ContrastLevel, AuditLevel> = {
  aaa: 'ok',
  aa: 'ok',
  large: 'info',
  fail: 'warning',
  unknown: 'ok',
};

/** Текст на фоне: образец «Aa» в цветах пары, шкала 1 → 15 с засечками 3, 4.5 и 7, уровень AA. */
export const TextBlock = ({
  data,
  model,
  a,
  link,
}: AuditProps & { data: Pick<TextAudit, 'pairs'> }) => {
  const modes = model.modes.filter((mode) =>
    data.pairs.some((pair) => Object.hasOwn(pair.results, mode))
  );
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-12'>
      <ModeGroup
        modes={modes}
        model={model}
      >
        {modes.map((mode) => {
          const items = data.pairs
            .flatMap((pair: ContrastPair) =>
              Object.hasOwn(pair.results, mode) ? [{ pair, result: pair.results[mode] }] : []
            )
            .sort((x, y) => (x.result.ratio ?? 99) - (y.result.ratio ?? 99));
          return (
            <ThemePanel
              key={mode}
              mode={mode}
              model={model}
              single={modes.length === 1}
            >
              <Rows
                items={items}
                limit={12}
                a={a}
                render={({ pair, result }) => {
                  const level = contrastLevel(result);
                  return (
                    <li
                      key={`${pair.text}|${pair.background}`}
                      className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-6'
                    >
                      <span
                        aria-hidden
                        className='tb:text-tm16 tb:flex tb:h-32 tb:w-48 tb:shrink-0 tb:items-center tb:justify-center tb:rounded-6'
                        style={{ color: result.text, background: result.background }}
                      >
                        Aa
                      </span>
                      <span className='tb:text-t14 tb:min-w-0 tb:flex-1 tb:sm-min:w-1/3 tb:sm-min:flex-none'>
                        <TokenId
                          id={pair.text}
                          link={link}
                        />{' '}
                        /{' '}
                        <TokenId
                          id={pair.background}
                          link={link}
                        />
                      </span>
                      <span className='tb:flex tb:w-full tb:items-center tb:gap-x-8 tb:sm-min:w-auto tb:sm-min:flex-1'>
                        <Gauge
                          value={result.ratio ?? 1}
                          min={1}
                          max={15}
                          marks={[3, 4.5, 7]}
                          level={TEXT_LEVEL[level]}
                          label={`${a.checks.text.threshold}: ${result.ratio?.toFixed(2)}:1`}
                        />
                        <span className='tb:text-t14 tb:w-64 tb:shrink-0 tb:text-right tb:tabular-nums'>
                          {result.ratio === null ? '—' : `${result.ratio.toFixed(2)}:1`}
                        </span>
                        {result.translucent ? (
                          <Tip content={a.checks.text.translucentHint}>
                            <Badge
                              size='xs'
                              color='secondary'
                              theme='light'
                            >
                              {a.checks.text.translucent}
                            </Badge>
                          </Tip>
                        ) : (
                          <Badge
                            size='xs'
                            color={LEVEL_COLOR[TEXT_LEVEL[level]]}
                            theme='light'
                          >
                            {a.checks.text.levels[level]}
                          </Badge>
                        )}
                      </span>
                    </li>
                  );
                }}
              />
            </ThemePanel>
          );
        })}
      </ModeGroup>
      <div className='tb:flex tb:flex-wrap tb:gap-8'>
        <Badge
          size='xs'
          color='secondary'
          theme='light'
        >
          {a.checks.text.threshold}
        </Badge>
      </div>
    </div>
  );
};
