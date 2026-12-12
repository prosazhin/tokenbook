// Поиск по токенам: компактный индекс с сервера и сопоставление запроса. Без зависимостей —
// используется и в клиентском компоненте.

import { nearestByValue } from './nearest.ts';
import { fieldVar, typographyFields } from './usage.ts';
import { modelTokens } from './tree.ts';
import type { TokenbookModel } from './types.ts';

/** Индекс: разделы `[id, title]` и токены `[id, номер раздела, тип, значения и имена в коде через \n]`. */
export interface SearchIndex {
  sections: [string, string][];
  tokens: [string, number, string, string][];
}

/** Индекс или адрес файла с ним: по адресу индекс читается при первом открытии поиска, а не лежит в каждой странице. */
export type SearchSource = SearchIndex | string;

export interface SearchResult {
  id: string;
  cssVar: string;
  type: string;
  /** Значение первой темы. */
  value: string;
  /** Совпало значение (не имя): показать именно его. */
  matchedValue?: string;
  section: string;
  sectionTitle: string;
  path: string[];
}

/** Токен, близкий к искомому значению: для цвета — расстояние в OKLab, для размера — разница в px со знаком. */
export interface NearToken extends SearchResult {
  distance: number;
}

export function searchIndex(model: TokenbookModel): SearchIndex {
  const sections = model.sections.map((section) => [section.id, section.title] as [string, string]);
  const position = new Map(model.sections.map((section, index) => [section.id, index]));
  return {
    sections,
    tokens: modelTokens(model).map(({ token, section }) => [
      token.id,
      position.get(section.id)!,
      token.type,
      // Значения тем, затем имена в коде (`bg-primary-300`) — по ним тоже ищется.
      [
        ...new Set([
          ...Object.values(token.modes).map((value) => value.css),
          ...token.code.map((item) => item.name),
          ...typographyFields(token).map((field) => fieldVar(token, field)),
        ]),
      ]
        .map((value) => value.replace(/[\r\n]+/g, ' '))
        .join('\n'),
    ]),
  };
}

const cssVarOf = (id: string) => `--${id.split('.').join('-')}`;
const normalize = (value: string) => value.toLowerCase().trim();

/**
 * Токены по запросу: все слова запроса должны встретиться в имени, CSS-переменной или значении.
 * Выше — точное совпадение имени/переменной, затем начало имени, вхождение в имя, в значение.
 */
export function searchTokens(index: SearchIndex, query: string, limit = 30): SearchResult[] {
  const q = normalize(query).replace(/^var\(\s*(--[^\s,)]+)\s*(?:,[\s\S]*)?\)$/, '$1');
  if (!q) return [];
  const terms = q.split(/\s+/);
  const scored: [number, number, SearchResult][] = [];

  index.tokens.forEach(([id, sectionIndex, type, values], order) => {
    const name = id.toLowerCase();
    const cssVar = cssVarOf(id).toLowerCase();
    const valueList = values.split('\n');
    const lowerValues = valueList.map(normalize);
    let score = name === q ? -1 : 0;
    let matchedValue = valueList[lowerValues.indexOf(q)];
    for (const term of terms) {
      const bare = term.replace(/^--/, '').replace(/-/g, '.');
      if (name === term || name === bare || cssVar === term) score += 0;
      else if (name.startsWith(term) || name.startsWith(bare)) score += 1;
      else if (name.includes(term) || name.includes(bare) || cssVar.includes(term)) score += 2;
      else {
        const exact = lowerValues.indexOf(term);
        const hit = exact >= 0 ? exact : lowerValues.findIndex((value) => value.includes(term));
        if (hit === -1) return;
        score += lowerValues[hit] === term ? 3 : 4;
        matchedValue ??= valueList[hit];
      }
    }
    const [section, sectionTitle] = index.sections[sectionIndex] ?? ['', ''];
    scored.push([
      score,
      order,
      {
        id,
        cssVar: cssVarOf(id),
        type,
        value: valueList[0] ?? '',
        matchedValue,
        section,
        sectionTitle,
        path: id.split('.'),
      },
    ]);
  });

  return scored
    .sort((a, b) => a[0] - b[0] || a[2].id.length - b[2].id.length || a[1] - b[1])
    .slice(0, Math.max(0, limit))
    .map(([, , result]) => result);
}

/** Дальше этого расстояния в OKLab цвет уже другой, а не «близкий». */
const NEAR_COLOR = 0.12;

/**
 * Запрос — цвет или размер, а точно такого значения в токенах нет: ближайшие токены (сравнение по первой теме).
 * `null`, если запрос не значение; пустой список — близких нет.
 */
export function nearTokens(
  index: SearchIndex,
  query: string,
  limit = 6
): { kind: 'color' | 'size'; value: string; items: NearToken[] } | null {
  const value = query.trim();
  const rows = new Map(index.tokens.map((row) => [row[0], row]));
  const near = nearestByValue(
    index.tokens.map(([id, , type, values]) => ({ id, type, css: values.split('\n')[0] ?? '' })),
    value,
    { limit, maxColorDistance: NEAR_COLOR }
  );
  if (!near) return null;
  return {
    kind: near.kind,
    value,
    items: near.items.map((item) => {
      const [id, sectionIndex, type] = rows.get(item.id)!;
      const [section, sectionTitle] = index.sections[sectionIndex] ?? ['', ''];
      return {
        id,
        cssVar: cssVarOf(id),
        type,
        value: item.css,
        section,
        sectionTitle,
        path: id.split('.'),
        distance: item.distance,
      };
    }),
  };
}
