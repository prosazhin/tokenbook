// Аудит токенов: расчёты только по значениям и ссылкам. О коде, где токены используются, аудит ничего
// не знает, поэтому находки — вопросы к системе («проверьте»), а не приговор.

import { toPx } from './nearest.ts';
import {
  apcaLc,
  chroma,
  deltaOk,
  hex,
  oklab,
  simulateCvd,
  solidColor,
  solidOver,
  type Cvd,
  type Rgb,
} from './color-math.ts';
import {
  contrastLevel,
  contrastRatio,
  parseColor,
  surfaceFor,
  type ContrastLevel,
} from './contrast.ts';
import type { UsageReport } from './scan.ts';
import { AUDIT_CHECKS, type AuditCheckId } from './features.ts';
import { modelTokens } from './tree.ts';
import type { ContrastPair, TokenbookModel, TokenModel } from './types.ts';

/** `warning` — не проходит требование стандарта (WCAG), `info` — стоит проверить: эвристика или решение системы. */
export type AuditLevel = 'ok' | 'info' | 'warning';

const RANK: Record<AuditLevel, number> = { ok: 0, info: 1, warning: 2 };

export const worstLevel = (levels: AuditLevel[]): AuditLevel =>
  levels.reduce<AuditLevel>((worst, level) => (RANK[level] > RANK[worst] ? level : worst), 'ok');

// ─── Общее ───────────────────────────────────────────────────────────────────

/** Фон темы: как у `surfaceFor` в UI, ядро от UI не зависит. */
const surfaceOf = (model: TokenbookModel, mode: string) => surfaceFor(mode, model.surfaces);

const hasSegment = (token: TokenModel, pattern: RegExp) =>
  token.path.some((part) => pattern.test(part));

export { toPx };

const first = (token: TokenModel) => Object.values(token.modes)[0];

/** Токен не ссылается ни на какой другой: исходное значение (примитив). */
const isLiteral = (token: TokenModel) => token.references.length === 0;

/** Шкалы: цветовые токены с числовыми именами в одной группе, от 5 ступеней (`blue.50 … blue.900`). */
const scaleGroups = (tokens: TokenModel[]) => {
  const groups = new Map<string, TokenModel[]>();
  for (const token of tokens) {
    if (token.type !== 'color' || !/^\d+$/.test(token.name)) continue;
    const id = token.path.slice(0, -1).join('.');
    groups.set(id, [...(groups.get(id) ?? []), token]);
  }
  for (const [id, group] of groups) {
    if (group.length < 5) groups.delete(id);
    else group.sort((a, b) => Number(a.name) - Number(b.name));
  }
  return groups;
};

/** Размеры шрифта: из составных `typography` и из токенов-размеров вроде `font.size.16`. */
const fontSizes = (tokens: TokenModel[]) => {
  const sizes = new Map<number, string[]>();
  for (const token of tokens) {
    const px =
      token.type === 'typography'
        ? toPx(first(token)?.fields?.fontSize)
        : token.type === 'dimension' &&
            (hasSegment(token, /^(font-?size|font-?sizes|text-?size)$/i) ||
              (hasSegment(token, /^(font|text|type|typography)$/i) &&
                hasSegment(token, /^(size|sizes)$/i)))
          ? toPx(first(token)?.css)
          : null;
    if (px !== null && px > 0) sizes.set(px, [...(sizes.get(px) ?? []), token.id]);
  }
  return [...sizes].map(([px, ids]) => ({ px, ids })).sort((a, b) => a.px - b.px);
};

// ─── 0. Контраст текста ──────────────────────────────────────────────────────

export interface TextAudit {
  level: AuditLevel;
  /** Пары «текст на фоне» из конфига (или найденные автоматически) с контрастом по темам. */
  pairs: ContrastPair[];
  /** Сколько результатов (пара × тема) на каждом уровне WCAG. */
  counts: Record<ContrastLevel, number>;
  total: number;
  /** Слабее 3:1: нарушение, текст не читается. */
  failing: number;
  /** От 3:1 до 4.5:1: годится только для крупного текста. */
  largeOnly: number;
}

const textAudit = (model: TokenbookModel): TextAudit | null => {
  if (model.contrast.length === 0) return null;
  const counts: Record<ContrastLevel, number> = { aaa: 0, aa: 0, large: 0, fail: 0, unknown: 0 };
  for (const pair of model.contrast) {
    for (const result of Object.values(pair.results)) counts[contrastLevel(result)] += 1;
  }
  return {
    level: counts.fail > 0 ? 'warning' : counts.large > 0 ? 'info' : 'ok',
    pairs: model.contrast,
    counts,
    total: Object.values(counts).reduce((sum, count) => sum + count, 0) - counts.unknown,
    failing: counts.fail,
    largeOnly: counts.large,
  };
};

// ─── 1. Контраст не-текста (WCAG 1.4.11) ─────────────────────────────────────

/** WCAG 2.2, 1.4.11: границы, иконки и фокус — не слабее 3:1 к соседнему цвету. */
export const NON_TEXT_MIN = 3;

const UI_SEGMENT =
  /^(outline|border|border-?color|stroke|focus|focus-?ring|ring|icon|icon-?color)$/i;
/**
 * Декоративное и отключённое под 1.4.11 не подпадает; `inverse` и `on-color` лежат не на фоне страницы,
 * а на цветной заливке, и сравнивать их со страницей нельзя.
 */
const DECORATIVE =
  /muted|subtle|disabled|inactive|divider|separator|hairline|transparent|translucent|inverse|inverted|on-?color|^on-/i;
/** Внутренние кольца и концы градиентов лежат не на странице. */
const NOT_ON_PAGE = /^(inset|start|end|gradient)$/i;
/** Границы и значки, по которым опознают элемент: им 3:1 нужно по стандарту. Остальные границы — справка. */
const IDENTIFYING =
  /^(input|control|field|focus|focus-?ring|ring|icon|icon-?color|checkbox|radio|switch|toggle|select|textarea)$/i;

export interface NonTextItem {
  id: string;
  /** Ключ — тема. */
  modes: Record<string, { css: string; ratio: number | null }>;
  /** Худший контраст по темам. */
  min: number;
  passes: boolean;
  /** Граница или значок, по которым опознают элемент: слабее 3:1 — нарушение, а не справка. */
  strict: boolean;
}

export interface NonTextAudit {
  level: AuditLevel;
  /** Фон каждой темы, к которому сравнивались цвета. */
  surfaces: Record<string, string>;
  /** Сначала не прошедшие, от худших. */
  items: NonTextItem[];
  failing: number;
}

const nonTextAudit = (model: TokenbookModel, tokens: TokenModel[]): NonTextAudit | null => {
  const surfaces = Object.fromEntries(model.modes.map((mode) => [mode, surfaceOf(model, mode)]));
  const items = tokens.flatMap((token): NonTextItem[] => {
    if (token.type !== 'color' || !hasSegment(token, UI_SEGMENT)) {
      return [];
    }
    if (token.path.some((part) => DECORATIVE.test(part) || NOT_ON_PAGE.test(part))) return [];
    const modes = new Map<string, NonTextItem['modes'][string]>();
    for (const mode of model.modes) {
      const css = token.modes[mode]?.css;
      // Прозрачного цвета на экране нет.
      if (!css || (parseColor(css)?.[3] ?? 1) < 0.05) continue;
      modes.set(mode, { css, ratio: contrastRatio(css, surfaces[mode], '#ffffff') });
    }
    const ratios = [...modes.values()].flatMap(({ ratio }) => (ratio === null ? [] : [ratio]));
    if (ratios.length === 0) return [];
    const min = Math.min(...ratios);
    return [
      {
        id: token.id,
        modes: Object.fromEntries(modes),
        min,
        passes: min >= NON_TEXT_MIN,
        strict: hasSegment(token, IDENTIFYING),
      },
    ];
  });
  if (items.length === 0) return null;
  items.sort((a, b) => Number(a.passes) - Number(b.passes) || a.min - b.min);
  const failed = items.filter((item) => !item.passes);
  return {
    level: failed.some((item) => item.strict) ? 'warning' : failed.length > 0 ? 'info' : 'ok',
    surfaces,
    items,
    failing: failed.length,
  };
};

// ─── 2. APCA рядом с WCAG ────────────────────────────────────────────────────

export type ApcaUse = 'preferred' | 'body' | 'medium' | 'large' | 'spot' | 'fail';

/**
 * Пороги Lc по таблице APCA (Bronze Simple Mode, git.apcacontrast.com/documentation/APCA_in_a_Nutshell),
 * для шрифта начертания 400: Lc 90 — основной текст от 14px, Lc 75 — от 18px, Lc 60 — от 24px,
 * Lc 45 — заголовки от 36px, Lc 30 — только короткие подписи (заполнитель, отключённый текст).
 * Формула — APCA 0.0.98G-4g (константы в `apcaLc`). APCA пока кандидат в WCAG 3, а не требование,
 * поэтому это справка рядом с коэффициентом WCAG 2.
 */
export const APCA_USES: { use: ApcaUse; lc: number; minSize: number }[] = [
  { use: 'preferred', lc: 90, minSize: 14 },
  { use: 'body', lc: 75, minSize: 18 },
  { use: 'medium', lc: 60, minSize: 24 },
  { use: 'large', lc: 45, minSize: 36 },
  { use: 'spot', lc: 30, minSize: Infinity },
];

export const apcaUse = (lc: number): ApcaUse =>
  APCA_USES.find((item) => Math.abs(lc) >= item.lc)?.use ?? 'fail';

export interface ApcaResult {
  text: string;
  background: string;
  ratio: number | null;
  lc: number | null;
  use: ApcaUse | null;
  /** Методы расходятся: WCAG пропускает пару с Lc ниже 60 или не пропускает пару с Lc от 75. */
  diverges: 'wcag-softer' | 'apca-softer' | null;
}

export interface ApcaPair {
  text: string;
  background: string;
  label?: string;
  results: Record<string, ApcaResult>;
}

export interface ApcaAudit {
  level: AuditLevel;
  pairs: ApcaPair[];
  /** Размеры шрифта системы, px: сколько из них подходит паре, считается по `APCA_USES`. */
  fontSizes: number[];
  diverging: number;
}

const apcaAudit = (model: TokenbookModel, tokens: TokenModel[]): ApcaAudit | null => {
  const pairs = model.contrast.map((pair): ApcaPair => {
    const results = new Map<string, ApcaResult>();
    for (const [mode, result] of Object.entries(pair.results)) {
      const under = solidColor(result.background, surfaceOf(model, mode));
      const over = under && solidOver(result.text, under);
      const lc = under && over ? apcaLc(over, under) : null;
      const use = lc === null ? null : apcaUse(lc);
      const aa = result.ratio !== null && result.ratio >= 4.5;
      results.set(mode, {
        text: result.text,
        background: result.background,
        ratio: result.ratio,
        lc,
        use,
        diverges:
          lc === null || result.ratio === null
            ? null
            : aa && Math.abs(lc) < 60
              ? 'wcag-softer'
              : !aa && Math.abs(lc) >= 75
                ? 'apca-softer'
                : null,
      });
    }
    return {
      text: pair.text,
      background: pair.background,
      label: pair.label,
      results: Object.fromEntries(results),
    };
  });
  if (pairs.length === 0) return null;
  const diverging = pairs.filter((pair) =>
    Object.values(pair.results).some((result) => result.diverges)
  ).length;
  return {
    // Расхождение двух методов — справка к контрасту текста, а не повод что-то исправлять.
    level: 'ok',
    pairs,
    fontSizes: fontSizes(tokens).map((size) => size.px),
    diverging,
  };
};

// ─── 3. Граф токенов ─────────────────────────────────────────────────────────

export interface GraphAudit {
  level: AuditLevel;
  /** Токены по слоям: примитивы (значение задано прямо) и смысловые (ссылаются). */
  layers: { primitive: number; semantic: number };
  /** Ступени палитры: сколько всего и на какие ничто не ссылается. */
  palette: { total: number; unused: string[] };
  /** Примитивы-цвета с одинаковым значением во всех темах. */
  duplicates: string[][];
  /** Пары примитивов, которые глаз почти не различает (в первой теме): кандидаты на объединение. */
  similar: { ids: [string, string]; css: [string, string] }[];
}

/** Ближе этого расстояния в OKLab два цвета на экране выглядят одним. */
export const SIMILAR_COLOR = 0.012;
const SIMILAR_LIMIT = 12;

const graphAudit = (model: TokenbookModel, tokens: TokenModel[]): GraphAudit => {
  const byId = new Map(tokens.map((token) => [token.id, token]));
  const layers = {
    primitive: tokens.filter(isLiteral).length,
    semantic: tokens.filter((token) => !isLiteral(token)).length,
  };

  // Пары контраста из конфига тоже «используют» токены.
  const used = new Set<string>(model.contrast.flatMap((pair) => [pair.text, pair.background]));
  const hasAliases = tokens.some((token) => token.type === 'color' && !isLiteral(token));
  const steps = [...scaleGroups(tokens).values()].flat();
  const unused = hasAliases
    ? steps
        .filter((token) => isLiteral(token) && !token.deprecated)
        .filter((token) => token.referencedBy.length === 0 && !used.has(token.id))
        .map((token) => token.id)
    : [];

  const duplicates = new Map<string, string[]>();
  const stepIds = new Set(steps.map((token) => token.id));
  for (const token of tokens) {
    if (token.type !== 'color' || !isLiteral(token) || token.deprecated) {
      continue;
    }
    // Примитив — ступень шкалы или токен, на который ссылаются; литералы смысловых токенов — нет.
    if (!stepIds.has(token.id) && token.referencedBy.length === 0) continue;
    const key = model.modes.map((mode) => token.modes[mode]?.css).join('|');
    duplicates.set(key, [...(duplicates.get(key) ?? []), token.id]);
  }
  const duplicated = [...duplicates.values()].filter((ids) => ids.length > 1);

  // Почти одинаковые цвета: разные значения, которые на экране не отличить. Точные дубли сюда не входят.
  const mode = model.modes[0];
  const primitives = [...duplicates.values()].flatMap(([id]) => {
    const css = byId.get(id)?.modes[mode]?.css;
    const rgb = css ? solidColor(css, surfaceOf(model, mode)) : null;
    // Полупрозрачные цвета сравнивать на фоне нечестно: `black/10` и `gray.100` — разные инструменты.
    return css && rgb && (parseColor(css)?.[3] ?? 1) === 1 ? [{ id, css, rgb }] : [];
  });
  const similar: GraphAudit['similar'] = [];
  for (let i = 0; i < primitives.length && similar.length < SIMILAR_LIMIT; i += 1) {
    for (let j = i + 1; j < primitives.length && similar.length < SIMILAR_LIMIT; j += 1) {
      const [a, b] = [primitives[i], primitives[j]];
      if (a.css !== b.css && deltaOk(a.rgb, b.rgb) < SIMILAR_COLOR) {
        similar.push({ ids: [a.id, b.id], css: [a.css, b.css] });
      }
    }
  }

  return {
    level: unused.length + duplicated.length + similar.length > 0 ? 'info' : 'ok',
    layers,
    palette: { total: steps.filter(isLiteral).length, unused },
    duplicates: duplicated,
    similar,
  };
};

// ─── 4. Дальтонизм ───────────────────────────────────────────────────────────

/** Расстояние OKLab при симуляции: меньше 0,06 — цвета сливаются, меньше 0,1 — различимы с трудом. Эвристика. */
export const CVD_MERGE = 0.06;
export const CVD_HARD = 0.1;

export type CvdFamilyId = 'success' | 'danger' | 'warning' | 'info';

const FAMILIES: Record<CvdFamilyId, RegExp> = {
  success: /^(success|positive)$/i,
  danger: /^(danger|error|critical|negative|destructive)$/i,
  warning: /^(warning|caution|attention)$/i,
  info: /^(info|information|informational)$/i,
};

export type CvdView = 'normal' | Cvd;

export interface CvdFamily {
  id: CvdFamilyId;
  /** Самый насыщенный токен семейства в каждой теме и его вид при разных формах дальтонизма. */
  modes: Record<string, { token: string; views: Record<CvdView, string> }>;
}

export interface CvdPair {
  a: CvdFamilyId;
  b: CvdFamilyId;
  modes: Record<
    string,
    {
      distances: Record<CvdView, number>;
      worst: CvdView;
      /** При самой частой форме дальтонизма (протанопия или дейтеранопия) цвета выглядят одним. */
      merges: boolean;
      level: AuditLevel;
    }
  >;
  level: AuditLevel;
}

export interface CvdAudit {
  level: AuditLevel;
  families: CvdFamily[];
  pairs: CvdPair[];
}

const CVD_VIEWS: CvdView[] = ['normal', 'prot', 'deut', 'trit'];

/** Токены статуса, которые не заливка: границы, текст, значки, графики, состояния и тонкие фоны. */
const NOT_A_FILL =
  /^(hover|hovered|pressed|active|selected|focus|disabled|subtle|subtler|subtlest|muted|outline|border|border-?color|text|fg|fg-?color|foreground|icon|icon-?color|chart|inverse|on|undefined)$/i;

const cvdAudit = (model: TokenbookModel, tokens: TokenModel[]): CvdAudit | null => {
  const colors = tokens.filter((token) => token.type === 'color');
  const families = (Object.keys(FAMILIES) as CvdFamilyId[]).flatMap((id): CvdFamily[] => {
    const own = colors.filter((token) => hasSegment(token, FAMILIES[id]));
    // Заливка статуса, а не его граница, текст или состояние: иначе в парах сравниваются разные роли.
    const fills = own.filter((token) => !hasSegment(token, NOT_A_FILL));
    const pool = fills.length > 0 ? fills : own;
    // Один токен во всех темах: самый насыщенный в первой теме, где он есть.
    const chosen = model.modes
      .flatMap((mode) =>
        pool.flatMap((token) => {
          const css = token.modes[mode]?.css;
          const rgb = css && solidColor(css, surfaceOf(model, mode));
          return rgb ? [{ token, rgb }] : [];
        })
      )
      .sort((a, b) => chroma(b.rgb) - chroma(a.rgb))[0]?.token;
    const modes = new Map<string, CvdFamily['modes'][string]>();
    for (const mode of model.modes) {
      const backdrop = surfaceOf(model, mode);
      const css = chosen?.modes[mode]?.css;
      const rgb = css && solidColor(css, backdrop);
      const best = chosen && rgb ? { token: chosen, rgb } : null;
      if (!best) continue;
      modes.set(mode, {
        token: best.token.id,
        views: {
          normal: hex(best.rgb),
          prot: hex(simulateCvd(best.rgb, 'prot')),
          deut: hex(simulateCvd(best.rgb, 'deut')),
          trit: hex(simulateCvd(best.rgb, 'trit')),
        },
      });
    }
    return modes.size > 0 ? [{ id, modes: Object.fromEntries(modes) }] : [];
  });
  if (families.length < 2) return null;

  const distance = (a: string, b: string): number => {
    const [x, y] = [a, b].map((css) => solidColor(css) as Rgb);
    return deltaOk(x, y);
  };
  const pairs = families.flatMap((a, index) =>
    families.slice(index + 1).flatMap((b): CvdPair[] => {
      const modes = new Map<string, CvdPair['modes'][string]>();
      for (const mode of model.modes) {
        const left = a.modes[mode];
        const right = b.modes[mode];
        if (!left?.views || !right?.views) continue;
        const distances = Object.fromEntries(
          CVD_VIEWS.map((view) => [view, distance(left.views[view], right.views[view])])
        ) as Record<CvdView, number>;
        // Протанопия и дейтеранопия — около 8% мужчин, тританопия на порядки реже: слияние при ней — справка.
        const common: CvdView = distances.prot < distances.deut ? 'prot' : 'deut';
        const merges = distances[common] < CVD_MERGE;
        // Худший вид — тот, по которому выставлен уровень: в норме цвета могут быть далеко, а при дейтеранопии рядом.
        const worst = merges
          ? common
          : CVD_VIEWS.slice(1).reduce((low, view) =>
              distances[view] < distances[low] ? view : low
            );
        modes.set(mode, {
          distances,
          worst,
          merges,
          // Похожие цвета статусов — не нарушение WCAG: стандарт требует не полагаться на один цвет
          // (1.4.1), а это решает значок или текст рядом. Поэтому «проверить», а не «нарушение».
          level: merges || distances[worst] < CVD_HARD ? 'info' : 'ok',
        });
      }
      return modes.size > 0
        ? [
            {
              a: a.id,
              b: b.id,
              modes: Object.fromEntries(modes),
              level: worstLevel([...modes.values()].map((m) => m.level)),
            },
          ]
        : [];
    })
  );
  return { level: worstLevel(pairs.map((pair) => pair.level)), families, pairs };
};

// ─── 5. Шкалы цвета ──────────────────────────────────────────────────────────

export interface ScaleSeries {
  id: string;
  steps: string[];
  /** Светлота OKLab по ступеням, ключ — тема. */
  lightness: Record<string, number[]>;
  /** CSS-цвета ступеней, ключ — тема. */
  colors: Record<string, string[]>;
  /** Индексы ступеней, где светлота идёт против направления шкалы, ключ — тема. */
  broken: Record<string, number[]>;
  /** Значение не меняется между темами. */
  fixed: boolean;
}

export interface ScaleCohort {
  steps: string[];
  scales: string[];
  /** Разброс светлоты по ступеням между шкалами. */
  spread: number[];
}

export interface ScaleAudit {
  level: AuditLevel;
  scales: ScaleSeries[];
  cohorts: ScaleCohort[];
}

const scaleAudit = (model: TokenbookModel, tokens: TokenModel[]): ScaleAudit | null => {
  const scales: ScaleSeries[] = [];
  for (const [id, group] of scaleGroups(tokens)) {
    const lightness = new Map<string, number[]>();
    const colors = new Map<string, string[]>();
    const broken = new Map<string, number[]>();
    for (const mode of model.modes) {
      const values = group.map((token) => {
        const css = token.modes[mode]?.css;
        const rgb = css && solidColor(css, surfaceOf(model, mode));
        return rgb ? oklab(rgb)[0] : null;
      });
      if (values.some((value) => value === null)) continue;
      const list = values as number[];
      const direction = Math.sign(list[list.length - 1] - list[0]) || 1;
      lightness.set(mode, list);
      colors.set(
        mode,
        group.map((token) => token.modes[mode].css)
      );
      broken.set(
        mode,
        list.flatMap((value, index) =>
          index > 0 && (value - list[index - 1]) * direction < -0.002 ? [index] : []
        )
      );
    }
    if (lightness.size === 0) continue;
    scales.push({
      id,
      steps: group.map((token) => token.name),
      lightness: Object.fromEntries(lightness),
      colors: Object.fromEntries(colors),
      broken: Object.fromEntries(broken),
      fixed: group.every((token) => !token.themed),
    });
  }
  if (scales.length === 0) return null;

  // Шкалы с одинаковым набором ступеней и неизменные между темами — палитра; сравниваем их между собой.
  const bySteps = new Map<string, ScaleSeries[]>();
  for (const scale of scales.filter((item) => item.fixed)) {
    const key = scale.steps.join(',');
    bySteps.set(key, [...(bySteps.get(key) ?? []), scale]);
  }
  const cohorts = [...bySteps.values()]
    .filter((group) => group.length >= 3)
    .map((group): ScaleCohort => {
      const mode = Object.keys(group[0].lightness)[0];
      const rows = group.flatMap((scale) =>
        Object.hasOwn(scale.lightness, mode) ? [scale.lightness[mode]] : []
      );
      return {
        steps: group[0].steps,
        scales: group.map((scale) => scale.id),
        spread: group[0].steps.map((_, index) => {
          const column = rows.map((row) => row[index]);
          return Math.max(...column) - Math.min(...column);
        }),
      };
    });

  const brokenCount = scales.filter((scale) =>
    Object.values(scale.broken).some((list) => list.length > 0)
  ).length;
  return {
    level: brokenCount > 0 ? 'info' : 'ok',
    scales,
    cohorts,
  };
};

// ─── 6. Сетка размеров и шкала шрифта ────────────────────────────────────────

/** Шаг сетки отступов и размеров, px. Значения до 2px (обводки) под сетку не подпадают. */
export const GRID_STEP = 4;
export const HAIRLINE = 2;
/** Ниже этого размера (px) текст мельчит. Эвристика: в WCAG минимума нет. */
export const SMALL_TEXT = 12;
/** Допустимый разброс отношений соседних размеров, чтобы шкала считалась модульной. */
export const MODULAR_TOLERANCE = 0.08;

const SINGLE_LINE = /^(h\d+|heading|headings|title|display|label|button|caption|overline)$/i;
const SPACE_SEGMENT = /^(size|sizes|space|spacing|gap|padding|margin|inset|stack|layout|offset)$/i;

export interface GridAudit {
  level: AuditLevel;
  space: { tokens: { id: string; px: number; off: boolean }[]; off: number } | null;
  type: {
    sizes: { px: number; ids: string[] }[];
    /** Отношение каждого размера к предыдущему. */
    ratios: number[];
    /** Общее отношение, если шкала модульная. */
    modular: number | null;
    small: string[];
    /** Составные стили мелкого текста с плотным интерлиньяжем. */
    tight: { id: string; size: number; ratio: number }[];
  } | null;
}

const gridAudit = (tokens: TokenModel[]): GridAudit | null => {
  const spaceTokens = tokens.flatMap((token) => {
    if (token.type !== 'dimension' || !token.path.slice(0, -1).some((p) => SPACE_SEGMENT.test(p))) {
      return [];
    }
    if (hasSegment(token, /^(font|text|type|typography)$/i)) return [];
    const px = toPx(first(token)?.css);
    return px === null ? [] : [{ id: token.id, px, off: px > HAIRLINE && px % GRID_STEP !== 0 }];
  });
  const space =
    spaceTokens.length >= 5
      ? { tokens: spaceTokens, off: spaceTokens.filter((token) => token.off).length }
      : null;

  const sizes = fontSizes(tokens);
  const type =
    sizes.length >= 3
      ? (() => {
          const ratios = sizes.slice(1).map((size, index) => size.px / sizes[index].px);
          const spread = Math.max(...ratios) - Math.min(...ratios);
          const sorted = [...ratios].sort((a, b) => a - b);
          return {
            sizes,
            ratios,
            modular: spread <= MODULAR_TOLERANCE ? sorted[Math.floor(sorted.length / 2)] : null,
            small: sizes.filter((size) => size.px < SMALL_TEXT).flatMap((size) => size.ids),
            tight: tokens.flatMap((token) => {
              if (token.type !== 'typography') return [];
              const size = toPx(first(token)?.fields?.fontSize);
              const line = first(token)?.fields?.lineHeight;
              // Интерлиньяж числом — уже отношение; в px или rem — делим на размер шрифта.
              const linePx = toPx(line);
              const ratio =
                line !== undefined && /^[\d.]+$/.test(line)
                  ? Number(line)
                  : linePx !== null && size
                    ? linePx / size
                    : null;
              // Заголовки, подписи и кнопки в одну строку плотный интерлиньяж не портит.
              return size !== null &&
                size <= 20 &&
                ratio !== null &&
                ratio < 1.3 &&
                !hasSegment(token, SINGLE_LINE)
                ? [{ id: token.id, size, ratio }]
                : [];
            }),
          };
        })()
      : null;

  if (!space && !type) return null;
  const concern =
    (space?.off ?? 0) > 0 || (type !== null && (type.small.length > 0 || type.tight.length > 0));
  return { level: concern ? 'info' : 'ok', space, type };
};

// ─── 6б. Полнота системы ─────────────────────────────────────────────────────

/** Сегменты состояний элемента. Синонимы сводятся к одному имени. */
const STATE: Record<string, string> = {
  hover: 'hover',
  hovered: 'hover',
  pressed: 'pressed',
  active: 'pressed',
  focus: 'focus',
  focused: 'focus',
  'focus-visible': 'focus',
  disabled: 'disabled',
  selected: 'selected',
  rest: 'rest',
  default: 'rest',
};
/** Без этих состояний элемент с наведением выглядит недоделанным. */
export const REQUIRED_STATES = ['hover', 'pressed', 'disabled'] as const;
/** WCAG 2.4.13 (AAA): рамка фокуса — от 2px. */
export const FOCUS_MIN = 2;
const FOCUS = /^(focus|focus-?ring|focus-?visible|ring|outline)$/i;
const MOTION_TYPES = new Set(['duration', 'transition', 'cubicBezier', 'animation']);
/** Сегмент или тема под «уменьшить движение»: `reduced`, `reduced-motion`, `prefers-reduced`, `no-motion`, `still`. */
const REDUCED =
  /^(reduced?([-_]?motion)?|prefers-?reduced([-_]?motion)?|motion-?reduced?|no-?motion|still)$/i;
/** Наведение без нажатия здесь нормально: графики, метки, декор. Сегмент целиком: `labelColor` — не метка. */
const STATIC_PART =
  /^(charts?|data-?vi[sz]|labels?|tags?|badges?|auras?|avatars?|skeletons?|illustrations?|decorat\w*)$|^(chart|data-?vi[sz])[-_]/i;
const staticPart = (id: string) => id.split('.').some((part) => STATIC_PART.test(part));
/** Отключённый вид нужен элементам ввода и кнопкам. */
const CONTROL_PART = /button|control|input|field|checkbox|radio|switch|toggle|select|textarea/i;
const NAMESPACE_SEGMENT =
  /^(color|colors|semantic|theme|palette|base|sys|ref|core|global|functional)$/i;
const ROLE = /^(text|fg|foreground|bg|background|surface|border|icon|content|on|canvas|layer)$/i;

export interface SystemAudit {
  level: AuditLevel;
  /** Наборы состояний, где есть наведение, но нет нажатия или отключённого вида. */
  states: { id: string; has: string[]; missing: string[] }[];
  /** Цвета ролей, одинаковые во всех темах, хотя соседи по группе меняются. */
  themes: string[] | null;
  /** Рамки фокуса тоньше 2px. */
  focus: { id: string; px: number }[];
  /** Токены движения есть, а варианта для «уменьшить движение» нет. */
  motion: { tokens: number; reduced: boolean } | null;
  /** Тени, которые в тёмной теме не меняются. */
  shadows: string[] | null;
}

/** Значение отличается хотя бы в одной теме. */
const varies = (token: TokenModel) =>
  new Set(Object.values(token.modes).map((value) => value.css)).size > 1;

const systemAudit = (model: TokenbookModel, tokens: TokenModel[]): SystemAudit | null => {
  // Состояния: путь, где сегмент состояния заменён на «*», — один элемент.
  const sets = new Map<string, Set<string>>();
  for (const token of tokens) {
    if (token.type !== 'color') continue;
    token.path.forEach((part, index) => {
      const state = STATE[part.toLowerCase()];
      if (!state) return;
      const key = [...token.path.slice(0, index), '*', ...token.path.slice(index + 1)].join('.');
      sets.set(key, (sets.get(key) ?? new Set()).add(state));
    });
  }
  // Отключённый вид часто один на весь компонент или роль (`color.background.disabled`): если он есть
  // где-то под тем же началом пути (до первого своего сегмента после пространства имён), его не требуем.
  const scopeOf = (path: string[]) => {
    const index = path.findIndex((part) => !NAMESPACE_SEGMENT.test(part));
    return path.slice(0, index + 1).join('.');
  };
  const disabledScopes = new Set(
    tokens
      .filter((token) => token.path.some((part) => STATE[part.toLowerCase()] === 'disabled'))
      .map((token) => scopeOf(token.path))
  );
  const states = [...sets]
    // Наведение у выбранного и инверсного — второстепенный вид, у него свой набор состояний не нужен.
    .filter(([id, has]) => has.has('hover') && !/selected|inverse/i.test(id) && !staticPart(id))
    .map(([id, has]) => ({
      id,
      has: [...has],
      missing: REQUIRED_STATES.filter(
        (state) =>
          !has.has(state) &&
          !(
            state === 'disabled' &&
            (!CONTROL_PART.test(id) || disabledScopes.has(scopeOf(id.split('.'))))
          )
      ),
    }))
    .filter((item) => item.missing.length > 0);

  // Темы: цвет роли не меняется, а больше половины соседей по группе меняются.
  const themed = model.modes.length > 1;
  const colors = tokens.filter((token) => token.type === 'color' && !token.deprecated);
  const byGroup = new Map<string, TokenModel[]>();
  for (const token of colors) {
    const group = token.path.slice(0, -1).join('.');
    byGroup.set(group, [...(byGroup.get(group) ?? []), token]);
  }
  const themes = themed
    ? colors
        .filter((token) => {
          if (varies(token) || !token.path.some((part) => ROLE.test(part))) return false;
          if (/inverse|static|always|fixed|white|black|transparent/i.test(token.id)) return false;
          const css = first(token)?.css ?? '';
          if (/transparent|#[\da-f]{6}00$|[,/]\s*0(\.0+)?\)$/i.test(css)) return false;
          const siblings = byGroup.get(token.path.slice(0, -1).join('.')) ?? [];
          return siblings.length >= 3 && siblings.filter(varies).length * 2 > siblings.length;
        })
        .map((token) => token.id)
    : null;

  // Фокус: ширина рамки фокуса.
  const focus = tokens.flatMap((token) => {
    if (!hasSegment(token, FOCUS)) return [];
    const value = first(token)?.value;
    const width =
      token.type === 'dimension' &&
      hasSegment(token, /^(width|size|thickness|focus|ring|outline|focus-?ring)$/i)
        ? toPx(first(token)?.css)
        : token.type === 'border' && value && typeof value === 'object'
          ? (toPx(first(token)?.fields?.width ?? '') ??
            toPx(
              (() => {
                const w = (value as { width?: { value?: number; unit?: string } }).width;
                return w && typeof w.value === 'number' ? `${w.value}${w.unit ?? 'px'}` : '';
              })()
            ))
          : null;
    // Отступ кольца (offset) — не толщина.
    if (width === null || hasSegment(token, /offset|inset|radius/i)) return [];
    return width < FOCUS_MIN ? [{ id: token.id, px: width }] : [];
  });

  // Движение: есть ли токены под «уменьшить движение».
  const moving = tokens.filter((token) => MOTION_TYPES.has(token.type));
  const motion =
    moving.length > 0
      ? {
          tokens: moving.length,
          reduced:
            model.modes.some((mode) => REDUCED.test(mode)) ||
            tokens.some((token) => token.path.some((part) => REDUCED.test(part))),
        }
      : null;

  // Тени: в тёмной теме обычно нужны сильнее или заменяются цветом поверхности.
  const dark = model.modes.some((mode) => /dark|night/i.test(mode));
  const shadows =
    dark && model.modes.length > 1
      ? tokens
          .filter((token) => token.type === 'shadow' && !varies(token) && !token.deprecated)
          .map((token) => token.id)
      : null;

  const anything =
    sets.size > 0 ||
    (themes !== null && colors.length > 0) ||
    focus.length > 0 ||
    motion ||
    shadows?.length;
  if (!anything) return null;
  const concern =
    states.length > 0 ||
    (themes?.length ?? 0) > 0 ||
    focus.length > 0 ||
    (motion !== null && !motion.reduced) ||
    (shadows?.length ?? 0) > 0;
  return { level: concern ? 'info' : 'ok', states, themes, focus, motion, shadows };
};

/** Сколько подсказок у проверки полноты: для сводки и подписи. */
export const systemNotes = (system: SystemAudit) =>
  system.states.length +
  (system.themes?.length ?? 0) +
  system.focus.length +
  (system.motion && !system.motion.reduced ? 1 : 0) +
  (system.shadows?.length ?? 0);

// ─── 7. Использование в коде ─────────────────────────────────────────────────

export interface UsageAudit {
  level: AuditLevel;
  report: UsageReport;
}

/** Отчёт сканера как проверка: неиспользуемые, устаревшие и вписанные вручную значения — повод посмотреть, не нарушение. */
const usageAudit = (report: UsageReport): UsageAudit => ({
  level:
    report.unused.length + report.deprecated.length + report.hardcoded.length > 0 ? 'info' : 'ok',
  report,
});

// ─── Итог ────────────────────────────────────────────────────────────────────

export { AUDIT_CHECKS, type AuditCheckId };

export interface Audit {
  text: TextAudit | null;
  nonText: NonTextAudit | null;
  apca: ApcaAudit | null;
  graph: GraphAudit | null;
  cvd: CvdAudit | null;
  scale: ScaleAudit | null;
  grid: GridAudit | null;
  system: SystemAudit | null;
  usage: UsageAudit | null;
}

/**
 * Все проверки аудита по модели; проверка без данных (нет цветов границ, компонентов…) или выключенная
 * в `audit` конфига — `null`. `usage` — отчёт сканера кода, если он есть.
 */
export function auditTokens(model: TokenbookModel, usage: UsageReport | null = null): Audit {
  const tokens = modelTokens(model).map(({ token }) => token);
  const on = (id: AuditCheckId) => model.audit[id] !== false;
  return {
    text: on('text') ? textAudit(model) : null,
    nonText: on('nonText') ? nonTextAudit(model, tokens) : null,
    apca: on('apca') ? apcaAudit(model, tokens) : null,
    graph: on('graph') && tokens.length > 0 ? graphAudit(model, tokens) : null,
    cvd: on('cvd') ? cvdAudit(model, tokens) : null,
    scale: on('scale') ? scaleAudit(model, tokens) : null,
    grid: on('grid') ? gridAudit(tokens) : null,
    system: on('system') ? systemAudit(model, tokens) : null,
    usage: on('usage') && usage ? usageAudit(usage) : null,
  };
}

/** Проверки, у которых есть данные, в порядке `AUDIT_CHECKS`. */
export const auditEntries = (audit: Audit) =>
  AUDIT_CHECKS.flatMap((id) => (audit[id] ? [{ id, level: audit[id]!.level }] : []));

// ─── Находки по токенам ──────────────────────────────────────────────────────

export type FindingKind =
  | 'text'
  | 'nonText'
  | 'apca'
  | 'unused'
  | 'duplicate'
  | 'cvd'
  | 'scale'
  | 'offGrid'
  | 'smallText'
  | 'tightLine'
  | 'states'
  | 'sameTheme'
  | 'thinFocus'
  | 'darkShadow';

/** Что проверка нашла у одного токена: показывается в его карточке и в сводке раздела. */
export interface TokenFinding {
  check: AuditCheckId;
  level: AuditLevel;
  kind: FindingKind;
  /** Число находки: контраст, Lc, размер в px или отношение интерлиньяжа — по `kind`. */
  value?: number;
  /** Связанные токены (пара, подсказка, дубли) или семейства статусов. */
  with?: string[];
}

/**
 * Находки всех проверок по токенам: id → список. Одна проверка даёт токену одну находку — худшую,
 * поэтому у токена, который стоит в тридцати парах контраста, будет самая слабая пара, а не тридцать строк.
 */
export const tokenFindings = (
  audit: Audit,
  model: TokenbookModel
): Record<string, TokenFinding[]> => {
  const best = new Map<string, TokenFinding>();
  const add = (id: string, finding: TokenFinding) => {
    const key = `${id}\n${finding.kind}`;
    const current = best.get(key);
    const worse =
      !current ||
      RANK[finding.level] > RANK[current.level] ||
      (RANK[finding.level] === RANK[current.level] &&
        finding.value !== undefined &&
        current.value !== undefined &&
        finding.value < current.value);
    if (worse) best.set(key, finding);
  };

  for (const pair of audit.text?.pairs ?? []) {
    const ratios = Object.values(pair.results).flatMap(({ ratio }) =>
      ratio === null ? [] : [ratio]
    );
    if (ratios.length === 0) continue;
    const min = Math.min(...ratios);
    const level: AuditLevel = min < 3 ? 'warning' : min < 4.5 ? 'info' : 'ok';
    add(pair.text, { check: 'text', level, kind: 'text', value: min, with: [pair.background] });
    add(pair.background, { check: 'text', level, kind: 'text', value: min, with: [pair.text] });
  }
  for (const item of audit.nonText?.items ?? []) {
    add(item.id, {
      check: 'nonText',
      level: item.passes ? 'ok' : item.strict ? 'warning' : 'info',
      kind: 'nonText',
      value: item.min,
    });
  }
  // APCA — справка к контрасту текста: отдельной находки у токена нет.
  const graph = audit.graph;
  if (graph) {
    for (const id of graph.palette.unused) {
      add(id, { check: 'graph', level: 'info', kind: 'unused' });
    }
    for (const ids of graph.duplicates) {
      for (const id of ids) {
        add(id, {
          check: 'graph',
          level: 'info',
          kind: 'duplicate',
          with: ids.filter((other) => other !== id),
        });
      }
    }
  }
  for (const family of audit.cvd?.families ?? []) {
    const risky = (audit.cvd?.pairs ?? []).filter(
      (pair) => pair.level !== 'ok' && (pair.a === family.id || pair.b === family.id)
    );
    for (const entry of Object.values(family.modes)) {
      add(entry.token, {
        check: 'cvd',
        level: worstLevel(risky.map((pair) => pair.level)),
        kind: 'cvd',
        with: risky.map((pair) => (pair.a === family.id ? pair.b : pair.a)),
      });
    }
  }
  for (const scale of audit.scale?.scales ?? []) {
    const broken = new Set(Object.values(scale.broken).flat());
    scale.steps.forEach((step, index) => {
      add(`${scale.id}.${step}`, {
        check: 'scale',
        level: broken.has(index) ? 'info' : 'ok',
        kind: 'scale',
      });
    });
  }
  for (const item of audit.grid?.space?.tokens ?? []) {
    add(item.id, {
      check: 'grid',
      level: item.off ? 'info' : 'ok',
      kind: 'offGrid',
      value: item.px,
    });
  }
  for (const size of audit.grid?.type?.sizes ?? []) {
    if (size.px >= SMALL_TEXT) continue;
    for (const id of size.ids) {
      add(id, { check: 'grid', level: 'info', kind: 'smallText', value: size.px });
    }
  }
  for (const item of audit.grid?.type?.tight ?? []) {
    add(item.id, { check: 'grid', level: 'info', kind: 'tightLine', value: item.ratio });
  }

  const all = modelTokens(model).map(({ token }) => token);
  const system = audit.system;
  if (system) {
    // Набор состояний `button.bg.*` — каждому его токену: `button.bg.rest`, `button.bg.hover`…
    for (const item of system.states) {
      const pattern = item.id.split('.');
      const star = pattern.indexOf('*');
      for (const token of all) {
        if (
          token.path.length === pattern.length &&
          STATE[token.path[star]?.toLowerCase() ?? ''] &&
          pattern.every((part, index) => index === star || part === token.path[index])
        ) {
          add(token.id, { check: 'system', level: 'info', kind: 'states', with: item.missing });
        }
      }
      // Токен без сегмента состояния (`button.bg`), если он есть, — тоже часть набора.
      add(pattern.filter((_, index) => index !== star).join('.'), {
        check: 'system',
        level: 'info',
        kind: 'states',
        with: item.missing,
      });
    }
    for (const id of system.themes ?? []) {
      add(id, { check: 'system', level: 'info', kind: 'sameTheme' });
    }
    for (const item of system.focus) {
      add(item.id, { check: 'system', level: 'info', kind: 'thinFocus', value: item.px });
    }
    for (const id of system.shadows ?? []) {
      add(id, { check: 'system', level: 'info', kind: 'darkShadow' });
    }
  }

  const known = new Set(all.map((token) => token.id));
  const out = new Map<string, TokenFinding[]>();
  for (const [key, finding] of best) {
    const id = key.slice(0, key.indexOf('\n'));
    if (!known.has(id)) continue;
    const findings = out.get(id);
    if (findings) findings.push(finding);
    else out.set(id, [finding]);
  }
  return Object.fromEntries(out);
};

const checkIds = new WeakMap<TokenbookModel, AuditCheckId[]>();

/**
 * Проверки, у которых есть блок на странице `/audit` (и подпункт меню): с данными по токенам, а «Использование в коде» —
 * если в конфиге задан `usage` (сам отчёт строится при показе страницы) или идёт `dev`: там блок покажет, как её настроить.
 * Считается один раз на модель.
 */
export const auditCheckIds = (model: TokenbookModel): AuditCheckId[] => {
  const cached = checkIds.get(model);
  if (cached) return cached;
  const audit = auditTokens(model);
  // APCA — справка внутри блока «Контраст текста»: своего блока и пункта меню у неё нет.
  const ids = AUDIT_CHECKS.filter((id) =>
    id === 'usage'
      ? model.audit.usage && (model.usageScan || model.preview)
      : (id !== 'apca' || !audit.text) && audit[id] !== null
  );
  checkIds.set(model, ids);
  return ids;
};

// ─── Отчёт для CLI ───────────────────────────────────────────────────────────

/** Пары текста слабее AA (4.5:1): ниже 3:1 — нарушение, от 3:1 — годится только для крупного текста. */
export const textContrastIssues = (model: TokenbookModel) =>
  (model.audit.text === false ? [] : model.contrast).flatMap((pair) => {
    const weak = Object.entries(pair.results).filter(
      ([, result]) => result.ratio !== null && result.ratio < 4.5
    );
    if (weak.length === 0) return [];
    const min = Math.min(...weak.map(([, result]) => result.ratio!));
    return [
      {
        text: pair.text,
        background: pair.background,
        min,
        modes: weak.map(([mode]) => mode),
        level: (min < 3 ? 'warning' : 'info') as AuditLevel,
      },
    ];
  });

/** Находка проверки: строка для отчёта и токены, о которых она (у итоговых строк список пуст). */
export interface AuditLine {
  line: string;
  tokens: string[];
}

/** Находки проверки для отчёта: что именно не так, по одной на токен или пару. */
export const auditFindings = (
  id: AuditCheckId,
  audit: Audit,
  model: TokenbookModel
): AuditLine[] => {
  const ratio = (value: number) => `${value.toFixed(2)}:1`;
  const about = (line: string, ...tokens: (string | undefined)[]): AuditLine => ({
    line,
    tokens: tokens.filter((token): token is string => Boolean(token)),
  });
  if (id === 'text') {
    return textContrastIssues(model).map((item) =>
      about(
        `${item.level === 'warning' ? '✖' : '⚠'} ${item.text} / ${item.background}  ${ratio(item.min)}${item.level === 'info' ? ' (large text only)' : ''} [${item.modes.join(', ')}]`,
        item.text,
        item.background
      )
    );
  }
  if (id === 'nonText') {
    return (audit.nonText?.items ?? [])
      .filter((item) => !item.passes)
      .map((item) => about(`${item.strict ? '✖' : '⚠'} ${item.id}  ${ratio(item.min)}`, item.id));
  }
  if (id === 'apca') {
    return (audit.apca?.pairs ?? []).flatMap((pair) =>
      Object.entries(pair.results)
        .filter(([, result]) => result.diverges)
        .map(([mode, result]) =>
          about(
            `⚠ ${pair.text} / ${pair.background}  ${ratio(result.ratio!)}, Lc ${Math.abs(result.lc!).toFixed(0)} [${mode}]`,
            pair.text,
            pair.background
          )
        )
    );
  }
  if (id === 'graph') {
    const graph = audit.graph;
    if (!graph) return [];
    return [
      ...(graph.palette.unused.length > 0
        ? [
            about(
              `⚠ ${graph.palette.unused.length} of ${graph.palette.total} palette steps are not referenced`
            ),
          ]
        : []),
      ...graph.duplicates.map((ids) => about(`⚠ same color: ${ids.join(', ')}`, ...ids)),
      ...graph.similar.map(({ ids }) =>
        about(`⚠ almost the same color: ${ids.join(', ')}`, ...ids)
      ),
    ];
  }
  if (id === 'cvd') {
    return (audit.cvd?.pairs ?? []).flatMap((pair) =>
      Object.entries(pair.modes)
        .filter(([, result]) => result.level !== 'ok')
        .map(([mode, result]) =>
          about(
            `⚠ ${pair.a} / ${pair.b}  ${result.merges ? 'look the same' : 'hard to tell apart'}, ΔE ${result.distances[result.worst].toFixed(2)} in ${result.worst} [${mode}]`,
            pair.a,
            pair.b
          )
        )
    );
  }
  if (id === 'scale') {
    return (audit.scale?.scales ?? []).flatMap((scale) =>
      Object.entries(scale.broken)
        .filter(([, list]) => list.length > 0)
        .map(([mode, list]) =>
          about(
            `⚠ ${scale.id}  lightness turns back at ${list.map((index) => scale.steps[index]).join(', ')} [${mode}]`,
            scale.id,
            ...list.map((index) => `${scale.id}.${scale.steps[index]}`)
          )
        )
    );
  }
  if (id === 'grid') {
    const grid = audit.grid;
    return [
      ...(grid?.space?.tokens ?? [])
        .filter((token) => token.off)
        .map((token) =>
          about(`⚠ ${token.id}  ${token.px}px is off the ${GRID_STEP}px grid`, token.id)
        ),
      ...(grid?.type?.small ?? []).map((token) =>
        about(`⚠ ${token}  under ${SMALL_TEXT}px`, token)
      ),
      ...(grid?.type?.tight ?? []).map((item) =>
        about(`⚠ ${item.id}  ${item.size}px with line height ${item.ratio.toFixed(2)}`, item.id)
      ),
    ];
  }
  if (id === 'system') {
    const system = audit.system;
    if (!system) return [];
    return [
      ...system.states.map((item) => about(`⚠ ${item.id}  no ${item.missing.join(', ')} state`)),
      ...(system.themes ?? []).map((token) => about(`⚠ ${token}  same in every theme`, token)),
      ...system.focus.map((item) =>
        about(`⚠ ${item.id}  focus ring ${item.px}px, under ${FOCUS_MIN}px`, item.id)
      ),
      ...(system.motion && !system.motion.reduced
        ? [about(`⚠ ${system.motion.tokens} motion tokens, none for reduced motion`)]
        : []),
      ...(system.shadows ?? []).map((token) =>
        about(`⚠ ${token}  same shadow in the dark theme`, token)
      ),
    ];
  }
  if (id === 'usage') {
    const report = audit.usage?.report;
    if (!report) return [];
    return [
      ...report.deprecated.map((item) =>
        about(`⚠ ${item.id}  deprecated, still in ${item.files} files`, item.id)
      ),
      ...report.hardcoded.map((item) =>
        about(
          `⚠ ${item.file}:${item.line}  ${item.value}${item.token ? ` → ${item.token}` : ''}`,
          item.token
        )
      ),
      ...(report.unused.length > 0
        ? [about(`⚠ ${report.unused.length} tokens are not in the code`)]
        : []),
    ];
  }
  return [];
};

/** Только строки находок — для текстового отчёта. */
export const auditLines = (id: AuditCheckId, audit: Audit, model: TokenbookModel): string[] =>
  auditFindings(id, audit, model).map((item) => item.line);

export const AUDIT_TITLES: Record<AuditCheckId, string> = {
  text: 'Text contrast (WCAG 1.4.3, 4.5:1)',
  nonText: 'Border and icon contrast (WCAG 1.4.11, 3:1)',
  apca: 'APCA next to WCAG 2',
  graph: 'Token layers and references',
  cvd: 'Status colors and color blindness',
  scale: 'Palette scale lightness',
  grid: 'Size grid and type scale',
  system: 'States, themes, focus and motion',
  usage: 'Token usage in code',
};

/**
 * Отчёт `tokenbook audit`: контраст текста из пар и все проверки аудита, находки списком.
 * `✖` — не проходит WCAG, `⚠` — стоит проверить.
 */
export function formatAuditReport(model: TokenbookModel, audit: Audit, limit = 10): string {
  const mark = { ok: '✓', info: '⚠', warning: '✖' } as const;
  const sections = [
    ...auditEntries(audit).map(({ id, level }) => ({
      title: AUDIT_TITLES[id],
      level,
      lines: auditLines(id, audit, model),
    })),
  ];
  const lines = sections.flatMap(({ title, level, lines: found }) => [
    `${mark[level]} ${title}`,
    ...found.slice(0, limit).map((line) => `    ${line}`),
    ...(found.length > limit ? [`    … ${found.length - limit} more`] : []),
  ]);
  const violations = sections.filter((section) => section.level === 'warning').length;
  const review = sections.filter((section) => section.level === 'info').length;
  const score = auditScore(audit);
  return [
    ...lines,
    '',
    `${score ? `Score ${score.score}/100 · ` : ''}${violations} failing, ${review} to review · ${sections.length} checks`,
  ].join('\n');
}

export interface AuditScore {
  /** 0–100: среднее долей пройденного по проверкам, где есть что считать. */
  score: number;
  /** Доля пройденного по каждой проверке, 0–1. */
  parts: Partial<Record<AuditCheckId, number>>;
}

/**
 * Общий балл аудита. Считаются проверки с понятным «прошло / не прошло»: контраст текста,
 * контраст границ, статусы при дальтонизме, шкалы палитры и сетка размеров. Пары только для крупного
 * текста и находки «Проверить» идут наполовину. Слои, APCA и использование в коде — справка, в балл не входят.
 * `null` — считать нечего.
 */
export function auditScore(audit: Audit): AuditScore | null {
  const parts: AuditScore['parts'] = {};
  const share = (pass: number, total: number) => (total > 0 ? pass / total : undefined);
  const set = (id: AuditCheckId, value: number | undefined) => {
    if (value !== undefined) parts[id] = Math.min(Math.max(value, 0), 1);
  };
  if (audit.text) {
    const { total, failing, largeOnly } = audit.text;
    set('text', share(total - failing - largeOnly / 2, total));
  }
  // «Проверить» — половина: это не нарушение WCAG, а повод посмотреть.
  const weigh = (levels: AuditLevel[]) =>
    share(
      levels.reduce((sum, level) => sum + (level === 'ok' ? 1 : level === 'info' ? 0.5 : 0), 0),
      levels.length
    );
  if (audit.nonText) {
    set(
      'nonText',
      weigh(
        audit.nonText.items.map((item) => (item.passes ? 'ok' : item.strict ? 'warning' : 'info'))
      )
    );
  }
  if (audit.cvd) set('cvd', weigh(audit.cvd.pairs.map((pair) => pair.level)));
  if (audit.scale) {
    const scales = audit.scale.scales;
    set(
      'scale',
      share(
        scales.filter((item) => Object.values(item.broken).every((list) => list.length === 0))
          .length,
        scales.length
      )
    );
  }
  if (audit.grid?.space) {
    const { tokens, off } = audit.grid.space;
    set('grid', share(tokens.length - off, tokens.length));
  }
  const values = Object.values(parts);
  if (values.length === 0) return null;
  const score = Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100);
  return { score, parts };
}

/** Есть ли нарушения WCAG: по ним `tokenbook audit` завершается с кодом 1. */
export const auditFails = (_model: TokenbookModel, audit: Audit) =>
  auditEntries(audit).some((entry) => entry.level === 'warning');
