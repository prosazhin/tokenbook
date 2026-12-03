import type { ReactNode } from 'react';
import { toPixels } from '../../core/format.ts';
import type { GroupModel, TokenModel } from '../../core/types.ts';
import { firstValue, SHADOW_STAGE } from '../utils.ts';
import { TokenPreview } from './previews.tsx';
import {
  GroupList,
  TileGrid,
  TokenTile,
  TokenTiles,
  ValueTiles,
  type ViewProps,
} from './shared.tsx';

const css = (token: TokenModel) => firstValue(token)?.css ?? '';

const isMeasurable = (group: GroupModel) =>
  group.tokens.every(
    (token) =>
      (token.type === 'dimension' && toPixels(css(token)) !== null) || css(token).endsWith('%')
  );

/** Группа, где у всех токенов размер в px или rem, — с образцом; иначе — значение крупно. */
const withTiles = (props: ViewProps, render: (group: GroupModel) => ReactNode) => (
  <GroupList
    section={props.section}
    view={props}
    render={(group) =>
      isMeasurable(group) ? (
        render(group)
      ) : (
        <ValueTiles
          group={group}
          view={props}
        />
      )
    }
  />
);

// ─── Размеры ─────────────────────────────────────────────────────────────────

/** Образец токена тем же компонентом, что в карточке токена; `width` — масштаб, посчитанный по группе. */
const preview = (props: ViewProps, token: TokenModel, width?: string) => {
  const value = firstValue(token);
  return (
    <TokenPreview
      type={token.type}
      css={value?.css ?? ''}
      fields={value?.fields}
      view={props.section.view}
      width={width}
      sample={props.t.sample}
    />
  );
};

/** До такой ширины полоса рисуется в натуральную величину: она помещается в образец карточки. */
const NATURAL = 160;

/**
 * Размер — полоса шириной в значение. Ноль — пустой образец. Если в группе есть размеры шире образца,
 * вся группа рисуется в масштабе от самого большого по корню: мелкие остаются видны, а 360 и 400 не упираются
 * в край одинаково.
 */
export const ScaleView = (props: ViewProps) =>
  withTiles(props, (group) => {
    const values = group.tokens.map((token) => toPixels(css(token)));
    const max = Math.max(...values.map((value) => value ?? 0), 0);
    return (
      <TokenTiles
        group={group}
        view={props}
        preview={(token, index) => {
          const value = values[index] ?? 0;
          return preview(
            props,
            token,
            max <= NATURAL ? undefined : `max(${Math.sqrt(value / max) * 100}%, 2px)`
          );
        }}
      />
    );
  });

// ─── Скругления, обводки, прозрачность, тени ────────────────────────────────

export const RadiusView = (props: ViewProps) =>
  withTiles(props, (group) => (
    <TokenTiles
      group={group}
      view={props}
      preview={(token) => preview(props, token)}
    />
  ));

export const StrokeView = (props: ViewProps) =>
  withTiles(props, (group) => (
    <TokenTiles
      group={group}
      view={props}
      preview={(token) => preview(props, token)}
    />
  ));

/** Прозрачность — чёрный квадрат на шашечках, так видно и 5%, и 95%. */
export const OpacityView = (props: ViewProps) => (
  <GroupList
    section={props.section}
    view={props}
    render={(group) => (
      <TokenTiles
        group={group}
        view={props}
        preview={(token) => preview(props, token)}
      />
    )}
  />
);

/** Тень — белая плитка на светлой подложке: подложка не меняется с темой сайта, иначе тень не видно. */
export const ShadowView = (props: ViewProps) => (
  <GroupList
    section={props.section}
    view={props}
    render={(group) => (
      <TokenTiles
        group={group}
        view={props}
        stage={SHADOW_STAGE}
        preview={(token) => preview(props, token)}
      />
    )}
  />
);

// ─── Брейкпоинты ─────────────────────────────────────────────────────────────

interface Range {
  name: string;
  min?: TokenModel;
  max?: TokenModel;
}

const toRanges = (root: GroupModel): Range[] => {
  const ranges: Range[] = root.tokens.map((token) => ({ name: token.name, min: token }));
  for (const group of root.groups) {
    const min = group.tokens.find((token) => /^(min|from|start)$/i.test(token.name));
    const max = group.tokens.find((token) => /^(max|to|end)$/i.test(token.name));
    if (min || max) ranges.push({ name: group.name, min, max });
    else ranges.push(...toRanges(group));
  }
  return ranges;
};

/** Брейкпоинт — отрезок на общей шкале ширины экрана: от и до. */
export const BreakpointView = (props: ViewProps) => {
  const { section, t } = props;
  return (
    <>
      {section.groups.map((root) => {
        const ranges = toRanges(root);
        const values = ranges.flatMap((range) =>
          [range.min, range.max].map((token) => (token ? (toPixels(css(token)) ?? 0) : 0))
        );
        const scale = Math.max(...values, 1) * 1.15;
        return (
          <div
            key={root.id}
            className='tb:mb-48 tb:last:mb-0'
          >
            <TileGrid>
              {ranges.map((range) => {
                const min = range.min ? (toPixels(css(range.min)) ?? 0) : 0;
                const max = range.max ? (toPixels(css(range.max)) ?? scale) : scale;
                const token = range.min ?? range.max!;
                return (
                  <TokenTile
                    key={range.name}
                    token={token}
                    view={props}
                    base={token.path.slice(0, -1)}
                    title={range.name}
                    value={
                      <span className='tb:text-t12 tb:text-text-primary'>
                        {range.min && range.max
                          ? `${css(range.min)} – ${css(range.max)}`
                          : range.min
                            ? `${t.from} ${css(range.min)}`
                            : `${t.to} ${css(range.max!)}`}
                      </span>
                    }
                    preview={
                      <span className='tb:bg-secondary-200 tb:relative tb:block tb:h-8 tb:w-[calc(100%-24px)] tb:rounded-999'>
                        <span
                          className='tb:bg-primary-300 tb:absolute tb:inset-y-0 tb:block tb:rounded-999'
                          style={{
                            left: `${(min / scale) * 100}%`,
                            width: `${Math.max(((max - min) / scale) * 100, 1)}%`,
                          }}
                        />
                      </span>
                    }
                  />
                );
              })}
            </TileGrid>
          </div>
        );
      })}
    </>
  );
};

// ─── Колонки и контейнеры ────────────────────────────────────────────────────

/** Сетка колонок: столько ячеек в ряд, сколько в значении токена. */
export const ColumnView = (props: ViewProps) => (
  <GroupList
    section={props.section}
    view={props}
    render={(group) => (
      <TokenTiles
        group={group}
        view={props}
        preview={(token) => preview(props, token)}
      />
    )}
  />
);

/** Контейнер: образец — окно браузера, в нём по центру блок шириной токена. */
export const ContainerView = (props: ViewProps) =>
  withTiles(props, (group) => {
    const values = group.tokens.map((token) =>
      css(token).endsWith('%') ? null : toPixels(css(token))
    );
    const window = Math.max(...values.map((value) => value ?? 0), 1) * 1.25;
    return (
      <TokenTiles
        group={group}
        view={props}
        preview={(token, index) => {
          const width =
            values[index] === null ? parseFloat(css(token)) : (values[index]! / window) * 100;
          return preview(props, token, `${Math.min(Math.max(width, 1), 100)}%`);
        }}
      />
    );
  });

// ─── Остальное ───────────────────────────────────────────────────────────────

/** Токены без своего вида: значение крупно в той же карточке. */
export const TableView = (props: ViewProps) => (
  <GroupList
    section={props.section}
    view={props}
    render={(group) => (
      <ValueTiles
        group={group}
        view={props}
      />
    )}
  />
);
