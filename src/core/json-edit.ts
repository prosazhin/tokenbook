// Точечная правка JSON-текста: меняется только нужное место, остальной файл остаётся как был
// (отступы, переносы, порядок ключей) — в git видна одна строка, а не переформатированный файл.

import { isObject } from './json.ts';
import { isLegacyToken } from './normalize.ts';

interface Range {
  start: number;
  end: number;
}

interface Member extends Range {
  key: string;
  /** Где начинается ключ (кавычка). */
  keyStart: number;
}

const skip = (text: string, from: number) => {
  let i = from;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  return i;
};

const stringEnd = (text: string, from: number) => {
  let i = from + 1;
  while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
  return i + 1;
};

/** Члены объекта, который начинается в `from`, и позиция его закрывающей `}`. */
function members(text: string, from: number): { list: Member[]; close: number } {
  const list: Member[] = [];
  let i = skip(text, from + 1);
  while (i < text.length && text[i] === '"') {
    const keyEnd = stringEnd(text, i);
    const start = skip(text, skip(text, keyEnd) + 1);
    const end = valueEnd(text, start);
    list.push({ key: JSON.parse(text.slice(i, keyEnd)) as string, keyStart: i, start, end });
    i = skip(text, end);
    if (text[i] === ',') i = skip(text, i + 1);
  }
  return { list, close: i };
}

/** Конец значения, которое начинается в `from`. Текст должен быть корректным JSON. */
function valueEnd(text: string, from: number): number {
  const open = text[from];
  if (open === '"') return stringEnd(text, from);
  if (open === '{') return members(text, from).close + 1;
  if (open === '[') {
    let i = skip(text, from + 1);
    while (i < text.length && text[i] !== ']') {
      i = skip(text, valueEnd(text, i));
      if (text[i] === ',') i = skip(text, i + 1);
    }
    return i + 1;
  }
  let i = from;
  while (i < text.length && !/[\s,\]}]/.test(text[i])) i += 1;
  return i;
}

/** Где в тексте лежит значение по пути ключей или индексов; `null`, если пути нет. */
export function findValue(text: string, path: string[], { unique = false } = {}): Range | null {
  const start = skip(text, 0);
  let range: Range = { start, end: valueEnd(text, start) };
  for (const [index, key] of path.entries()) {
    if (text[range.start] === '[' && /^(0|[1-9]\d*)$/.test(key)) {
      let start = skip(text, range.start + 1);
      for (let index = 0; index < Number(key) && start < range.end - 1; index++) {
        start = skip(text, valueEnd(text, start));
        if (text[start] === ',') start = skip(text, start + 1);
      }
      if (text[start] === ']') return null;
      range = { start, end: valueEnd(text, start) };
      continue;
    }
    if (text[range.start] !== '{') return null;
    const matches = members(text, range.start).list.filter((item) => item.key === key);
    if (unique && matches.length > 1) {
      throw new Error(
        `Duplicate JSON key at ${JSON.stringify(path.slice(0, index + 1))}. Keep one definition in the file.`
      );
    }
    const member = matches.at(-1);
    if (!member) return null;
    range = member;
  }
  return range;
}

const splice = (text: string, range: Range, insert: string) =>
  text.slice(0, range.start) +
  (text.includes('\r\n') ? insert.replace(/\r?\n/g, '\r\n') : insert) +
  text.slice(range.end);

/** Обновляет ссылки в значениях, включая массивы, и оставляет метаданные как есть. */
export function replaceTokenReferences(
  text: string,
  alias: (value: string, legacy: boolean) => string,
  pointer: (value: unknown) => string | undefined,
  legacy: boolean
) {
  const changes: { start: number; end: number; value: string }[] = [];
  const walk = (start: number, inValue: boolean) => {
    if (text[start] === '{') {
      const { list, close } = members(text, start);
      if (legacy && !inValue) {
        const value = list.findLast((member) => member.key === 'value');
        if (value && isLegacyToken(JSON.parse(text.slice(start, close + 1)))) {
          walk(value.start, true);
          return;
        }
      }
      for (const member of list) {
        if (member.key === '$ref') {
          const value = pointer(JSON.parse(text.slice(member.start, member.end)));
          if (value !== undefined) changes.push({ ...member, value });
        } else if (!member.key.startsWith('$') || ['$value', '$root'].includes(member.key)) {
          walk(member.start, inValue || member.key === '$value');
        }
      }
    } else if (text[start] === '[') {
      let index = skip(text, start + 1);
      while (text[index] !== ']') {
        walk(index, inValue);
        index = skip(text, valueEnd(text, index));
        if (text[index] === ',') index = skip(text, index + 1);
      }
    } else if (inValue && text[start] === '"') {
      const end = stringEnd(text, start);
      const old = JSON.parse(text.slice(start, end)) as string;
      const value = alias(old, legacy);
      if (value !== old) changes.push({ start, end, value });
    }
  };
  walk(skip(text, 0), false);
  return changes
    .reverse()
    .reduce((result, change) => splice(result, change, JSON.stringify(change.value)), text);
}

/** Отступ строки, в которой стоит позиция `at`. */
const indentAt = (text: string, at: number) => {
  const line = text.lastIndexOf('\n', at - 1) + 1;
  return /^[ \t]*/.exec(text.slice(line, at))![0];
};

const inline = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (isObject(value)) {
    const entries = Object.entries(value);
    return entries.length === 0
      ? '{}'
      : `{ ${entries.map(([key, item]) => `${JSON.stringify(key)}: ${inline(item)}`).join(', ')} }`;
  }
  return JSON.stringify(value);
};

export interface FormatOptions {
  /** Ширина строки; по умолчанию как в prettier проекта. */
  width?: number;
  unit?: string;
  /** Объекты всегда в столбик (конфиг): в строку складываются только короткие массивы значений. */
  expand?: boolean;
}

/**
 * JSON в стиле prettier: короткое — в одну строку (`{ "a": 1 }`, `[1, 2]`), длинное — в столбик.
 * `indent` — отступ строки, где стоит значение; `column` — сколько символов в строке уже занято.
 */
export function formatJson(
  value: unknown,
  { width = 100, unit = '  ', expand = false }: FormatOptions = {},
  indent = '',
  column = indent.length
): string {
  const flat = inline(value);
  const nested = (item: unknown) => typeof item === 'object' && item !== null;
  const stacked =
    expand && ((isObject(value) && flat !== '{}') || (Array.isArray(value) && value.some(nested)));
  if (flat.length <= width - column && !stacked) return flat;
  const inner = `${indent}${unit}`;
  if (Array.isArray(value)) {
    const items = value.map(
      (item) => `${inner}${formatJson(item, { width, unit, expand }, inner, inner.length + 1)}`
    );
    return `[\n${items.join(',\n')}\n${indent}]`;
  }
  if (isObject(value)) {
    const items = Object.entries(value).map(([key, item]) => {
      const head = `${inner}${JSON.stringify(key)}: `;
      return `${head}${formatJson(item, { width, unit, expand }, inner, head.length + 1)}`;
    });
    return `{\n${items.join(',\n')}\n${indent}}`;
  }
  return flat;
}

/** Заменяет значение по пути; формат остального текста не меняется. */
export function replaceValue(text: string, path: string[], value: unknown): string {
  const range = findValue(text, path, { unique: true });
  if (!range) throw new Error(`Path not found: ${path.join('.')}`);
  const lineStart = text.lastIndexOf('\n', range.start - 1) + 1;
  const comma = text[skip(text, range.end)] === ',' ? 1 : 0;
  const indent = indentAt(text, range.start);
  const formatted = formatJson(
    value,
    { unit: indent.includes('\t') ? '\t' : unitOf(text) },
    indent,
    range.start - lineStart + comma
  );
  return splice(text, range, formatted);
}

/** Шаг отступа файла: первая строка с отступом. */
const unitOf = (text: string) => /^\n?([ \t]+)\S/m.exec(text)?.[1] ?? '  ';

/** Задаёт ключ объекта по пути: меняет значение или дописывает член в конец. */
export function setMember(text: string, path: string[], key: string, value: unknown): string {
  if (findValue(text, [...path, key])) return replaceValue(text, [...path, key], value);
  const object = findValue(text, path, { unique: true });
  if (!object || text[object.start] !== '{') throw new Error(`Not an object: ${path.join('.')}`);
  const { list, close } = members(text, object.start);
  const name = JSON.stringify(key);
  if (list.length === 0) {
    return splice(
      text,
      { start: object.start, end: close + 1 },
      `{ ${name}: ${formatJson(value)} }`
    );
  }
  const last = list.at(-1)!;
  if (!text.slice(object.start, close).includes('\n')) {
    return splice(text, { start: last.end, end: last.end }, `, ${name}: ${formatJson(value)}`);
  }
  const indent = indentAt(text, list[0].keyStart);
  const head = `,\n${indent}${name}: `;
  return splice(
    text,
    { start: last.end, end: last.end },
    `${head}${formatJson(value, { unit: unitOf(text) }, indent, indent.length + name.length + 3)}`
  );
}

/** Переименовывает ключ по пути (последний элемент); значение и порядок членов не меняются. */
export function renameMember(text: string, path: string[], name: string): string {
  findValue(text, path, { unique: true });
  const parent = findValue(text, path.slice(0, -1));
  if (!parent || text[parent.start] !== '{') throw new Error(`Path not found: ${path.join('.')}`);
  const member = members(text, parent.start)
    .list.filter((item) => item.key === path.at(-1))
    .at(-1);
  if (!member) throw new Error(`Path not found: ${path.join('.')}`);
  return splice(
    text,
    { start: member.keyStart, end: stringEnd(text, member.keyStart) },
    JSON.stringify(name)
  );
}

/** Убирает ключ объекта вместе с запятой; нет ключа — текст без изменений. */
export function removeMember(
  text: string,
  path: string[],
  key: string,
  { unique = false } = {}
): string {
  const object = findValue(text, path, { unique });
  if (!object || text[object.start] !== '{') return text;
  const { list } = members(text, object.start);
  if (unique && list.filter((item) => item.key === key).length > 1) {
    throw new Error(
      `Duplicate JSON key at ${JSON.stringify([...path, key])}. Keep one definition in the file.`
    );
  }
  const index = list.findLastIndex((item) => item.key === key);
  if (index === -1) return text;
  if (list.length === 1) return splice(text, object, '{}');
  if (index < list.length - 1) {
    return splice(text, { start: list[index].keyStart, end: list[index + 1].keyStart }, '');
  }
  return splice(text, { start: list[index - 1].end, end: list[index].end }, '');
}
