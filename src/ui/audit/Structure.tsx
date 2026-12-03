import { Badge, Progress } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import { GRID_STEP, type GraphAudit, type GridAudit, type SystemAudit } from '../../core/audit.ts';
import { AuditTable, Gauge, Rows, TagList, TokenId, type AuditProps } from './parts.tsx';
import TokenTag from './TokenTag.tsx';

const LAYERS = ['primitive', 'semantic'] as const;

/** Слои токенов одной полосой, расхождения слоёв и мёртвые ступени палитры. */
export const GraphBlock = ({ data, a, link }: AuditProps & { data: GraphAudit }) => {
  const total = LAYERS.reduce((sum, layer) => sum + data.layers[layer], 0);
  const used = data.palette.total - data.palette.unused.length;
  const text = a.checks.graph;
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-24'>
      <div className='tb:flex tb:flex-col tb:gap-y-12'>
        {/* Два слоя одной полосой библиотеки: заполнено — базовые, остальное — смысловые. */}
        <Progress
          size='l'
          value={(data.layers.primitive / Math.max(total, 1)) * 100}
          barClassName='tb:bg-primary-400'
          aria-label={LAYERS.map((layer) => `${text.layers[layer]}: ${data.layers[layer]}`).join(
            ', '
          )}
        />
        <ul className='tb:text-t16 tb:flex tb:flex-wrap tb:gap-x-16 tb:gap-y-12'>
          {LAYERS.map((layer, index) => (
            <li
              key={layer}
              className='tb:flex tb:items-center tb:gap-x-8'
            >
              <span
                aria-hidden
                className={clsx(
                  'tb:size-12 tb:rounded-4',
                  index === 0 ? 'tb:bg-primary-400' : 'tb:bg-secondary-200'
                )}
              />
              {text.layers[layer]}
              <Badge
                size='xs'
                color='secondary'
                theme='light'
              >
                {data.layers[layer]}
              </Badge>
            </li>
          ))}
        </ul>
      </div>
      {data.palette.total > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <h3 className='tb:text-tm16'>{text.palette}</h3>
          <div className='tb:text-t14 tb:flex tb:items-center tb:gap-x-8'>
            <Gauge
              value={used}
              max={data.palette.total}
              marks={[]}
              level={data.palette.unused.length > 0 ? 'info' : 'ok'}
              label={text.paletteUsed(used, data.palette.total)}
            />
            <span className='tb:shrink-0 tb:tabular-nums'>
              {text.paletteUsed(used, data.palette.total)}
            </span>
          </div>
          {data.palette.unused.length > 0 && (
            <>
              <h4 className='tb:text-tm14 tb:mt-8'>{text.unused}</h4>
              <TagList
                ids={data.palette.unused}
                link={link}
                a={a}
                limit={12}
              />
            </>
          )}
        </div>
      )}
      {data.similar.length > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <div className='tb:flex tb:flex-col tb:gap-y-4'>
            <h3 className='tb:text-tm16'>{text.similar}</h3>
            <p className='tb:text-t14 tb:text-text-secondary'>{text.similarHint}</p>
          </div>
          <Rows
            items={data.similar}
            limit={6}
            a={a}
            render={(pair) => (
              <li
                key={pair.ids.join('|')}
                className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-6'
              >
                <span
                  aria-hidden
                  className='tb:border-secondary-200 tb:flex tb:h-24 tb:w-48 tb:shrink-0 tb:overflow-hidden tb:rounded-6 tb:border'
                >
                  {pair.css.map((css, index) => (
                    <span
                      key={index}
                      className='tb:h-full tb:flex-1'
                      style={{ background: css }}
                    />
                  ))}
                </span>
                {pair.ids.map((id) => (
                  <TokenId
                    key={id}
                    id={id}
                    link={link}
                  />
                ))}
                <code className='tb:text-t12 tb:text-text-secondary'>{pair.css.join(' · ')}</code>
              </li>
            )}
          />
        </div>
      )}
      {data.duplicates.length > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <h3 className='tb:text-tm16'>{text.duplicates}</h3>
          <Rows
            items={data.duplicates}
            limit={6}
            a={a}
            render={(group) => (
              <li key={group.join('|')}>
                <TagList
                  ids={group}
                  link={link}
                  a={a}
                />
              </li>
            )}
          />
        </div>
      )}
    </div>
  );
};

/** Отступы полосами, размеры шрифта образцами: что вне сетки 4px, какие шаги шкалы. */
export const GridBlock = ({ data, a, link }: AuditProps & { data: GridAudit }) => {
  const text = a.checks.grid;
  const space = data.space;
  const type = data.type;
  const max = space ? Math.max(...space.tokens.map((token) => token.px), GRID_STEP) : 1;
  const steps = type ? type.ratios.filter((ratio) => ratio > 0) : [];
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-24'>
      {space && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <div className='tb:flex tb:flex-col tb:gap-y-4'>
            <h3 className='tb:text-tm16 tb:flex tb:flex-wrap tb:items-center tb:gap-x-8'>
              {text.space}
              <Badge
                size='xs'
                color={space.off > 0 ? 'secondary' : 'success'}
                theme='light'
              >
                {`${text.offGrid}: ${space.off} / ${space.tokens.length}`}
              </Badge>
            </h3>
            {space.off > 0 && <p className='tb:text-t14 tb:text-text-secondary'>{text.onlyOff}</p>}
          </div>
          {/* Только размеры вне сетки: полный список есть на странице раздела, здесь он прятал находки. */}
          {space.off > 0 && (
            <AuditTable
              head={[a.token, text.space, '']}
              rows={space.tokens
                .filter((token) => token.off)
                .sort((x, y) => x.px - y.px)
                .map((token) => [
                  <TokenId
                    key='id'
                    id={token.id}
                    link={link}
                  />,
                  <div
                    key='gauge'
                    className='tb:flex tb:min-w-160'
                  >
                    <Gauge
                      value={token.px}
                      max={max}
                      marks={[]}
                      level='info'
                      label={token.off ? `${token.px}px, ${text.offGrid}` : `${token.px}px`}
                    />
                  </div>,
                  <span
                    key='px'
                    className='tb:tabular-nums'
                  >
                    {token.px}px
                  </span>,
                ])}
            />
          )}
        </div>
      )}
      {type && type.sizes.length > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <h3 className='tb:text-tm16 tb:flex tb:flex-wrap tb:items-center tb:gap-x-8'>
            {text.type}
            {(type.modular !== null || steps.length > 0) && (
              <Badge
                size='xs'
                color='secondary'
                theme='light'
              >
                {type.modular !== null
                  ? text.modular(type.modular)
                  : text.manual(Math.min(...steps), Math.max(...steps))}
              </Badge>
            )}
          </h3>
          <AuditTable
            head={[text.type, '', text.ratio, a.token]}
            rows={type.sizes.map((size, index) => [
              <span
                key='px'
                className={clsx(
                  'tb:tabular-nums',
                  // Мелкий текст — «Проверить», а не нарушение: тот же нейтральный цвет, что у бейджа проверки.
                  size.px < 12 ? 'tb:text-text-primary tb:font-medium' : 'tb:text-success-400'
                )}
              >
                {size.px}px
              </span>,
              <span
                key='aa'
                aria-hidden
                className={clsx(
                  'tb:text-text-primary tb:block tb:leading-none',
                  size.px < 12 && 'tb:underline tb:decoration-basic-300'
                )}
                style={{ fontSize: Math.min(size.px, 48) }}
              >
                Aa
              </span>,
              <span
                key='ratio'
                className='tb:tabular-nums'
              >
                {index > 0 && type.ratios[index] ? `×${type.ratios[index].toFixed(2)}` : ''}
              </span>,
              <TagList
                key='tokens'
                ids={size.ids}
                link={link}
                a={a}
                limit={Infinity}
              />,
            ])}
          />
        </div>
      )}
      {type && type.small.length > 0 && (
        <div className='tb:flex tb:flex-col tb:gap-y-12'>
          <h3 className='tb:text-tm16'>{text.small}</h3>
          <TagList
            ids={type.small}
            link={link}
            a={a}
            limit={Infinity}
          />
        </div>
      )}
      {type && type.tight.length > 0 && (
        <div className='tb:text-t14 tb:flex tb:flex-col tb:gap-y-6'>
          <h3 className='tb:text-tm16'>{text.tight}</h3>
          <ul className='tb:flex tb:flex-col tb:gap-y-8'>
            {type.tight.map((item) => (
              <li
                key={item.id}
                className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-6'
              >
                <TokenTag
                  id={item.id}
                  href={link(item.id)}
                  link
                />
                <span className='tb:tabular-nums'>{item.size}px</span>
                <span className='tb:tabular-nums'>×{item.ratio.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

/** Полнота системы: состояния, темы, фокус, движение и тени — по списку на каждую находку. */
export const SystemBlock = ({ data, a, link }: AuditProps & { data: SystemAudit }) => {
  const text = a.checks.system;
  const part = (title: string, hint: string, body: React.ReactNode) => (
    <div className='tb:flex tb:flex-col tb:gap-y-12'>
      <div className='tb:flex tb:flex-col tb:gap-y-4'>
        <h3 className='tb:text-tm16'>{title}</h3>
        <p className='tb:text-t14 tb:text-text-secondary'>{hint}</p>
      </div>
      {body}
    </div>
  );
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-24'>
      {data.states.length > 0 &&
        part(
          text.states,
          text.statesHint,
          <AuditTable
            head={[a.token, text.missing]}
            rows={data.states.map((item) => [
              <code
                key='id'
                className='tb:text-t14 tb:break-all'
              >
                {item.id}
              </code>,
              <span key='missing'>{item.missing.join(', ')}</span>,
            ])}
          />
        )}
      {(data.themes?.length ?? 0) > 0 &&
        part(
          text.themes,
          text.themesHint,
          <TagList
            ids={data.themes!}
            link={link}
            a={a}
          />
        )}
      {data.focus.length > 0 &&
        part(
          text.focus,
          text.focusHint,
          <AuditTable
            head={[a.token, 'px']}
            rows={data.focus.map((item) => [
              <TokenId
                key='id'
                id={item.id}
                link={link}
              />,
              <span
                key='px'
                className='tb:tabular-nums'
              >
                {item.px}px
              </span>,
            ])}
          />
        )}
      {data.motion &&
        !data.motion.reduced &&
        part(text.motion, text.motionHint(data.motion.tokens), null)}
      {(data.shadows?.length ?? 0) > 0 &&
        part(
          text.shadows,
          text.shadowsHint,
          <TagList
            ids={data.shadows!}
            link={link}
            a={a}
          />
        )}
    </div>
  );
};
