// Правила использования: Markdown-файлы рядом с токенами. Имя файла — к чему правило относится.

import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { glob, type FileSystemAdapter } from 'tinyglobby';
import type { ResolvedConfig } from './types.ts';

/** Правила по умолчанию — `rules/*.md` рядом с конфигом; папки может и не быть. */
export const DEFAULT_RULES = ['rules/*.md'];

/** Ключ правила для общей части — главная документации. */
export const OVERVIEW_RULE = 'index';

/** Файлы правил: ключ (имя файла без `.md`) → абсолютный путь. Порядок стабилен. */
export async function ruleFiles(
  config: ResolvedConfig,
  fs?: FileSystemAdapter
): Promise<Map<string, string>> {
  const files = await glob(config.rules ?? DEFAULT_RULES, {
    cwd: config.rootDir,
    absolute: true,
    fs,
  });
  files.sort();
  return new Map(files.map((file) => [basename(file).replace(/\.md$/i, ''), file]));
}

/** Правила: ключ → Markdown без пустых строк по краям. */
export async function loadRules(config: ResolvedConfig): Promise<Record<string, string>> {
  const rules = new Map<string, string>();
  for (const [key, file] of await ruleFiles(config)) {
    const text = (await readFile(file, 'utf8')).replace(/^\uFEFF?(?:[ \t]*\r?\n)*/, '').trimEnd();
    if (text) rules.set(key, text);
  }
  return Object.fromEntries(rules);
}

/** Ссылки на токены в тексте правил: `{color.text.primary}` (вне кода). */
export const RULE_REFERENCE = /\{([^{}\s]+)\}/g;

function fencedLines(lines: string[]) {
  let fence: { marker: string; quoteDepth: number } | undefined;
  return lines.map((line) => {
    const quote = /^(?: {0,3}>[ \t]?)+/.exec(line)?.[0] ?? '';
    const quoteDepth = quote.split('>').length - 1;
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.slice(quote.length).trimEnd());
    if (fence && quoteDepth < fence.quoteDepth) fence = undefined;
    if (fence) {
      if (
        marker &&
        quoteDepth === fence.quoteDepth &&
        marker[1].startsWith(fence.marker) &&
        !marker[2]
      ) {
        fence = undefined;
      }
      return true;
    }
    if (marker && (marker[1][0] === '~' || !marker[2].includes('`'))) {
      fence = { marker: marker[1], quoteDepth };
      return true;
    }
    return false;
  });
}

/**
 * Заменяет `{id}` вне кода (`` `…` `` и блоков ```) через `replace`.
 * Нужна сайту (ссылки на карточки) и контексту для ИИ (CSS-переменные).
 */
export function replaceReferences(markdown: string, replace: (id: string) => string | null) {
  const lines = markdown.split('\n');
  const fenced = fencedLines(lines);
  // Встроенный код может занимать несколько строк одного абзаца.
  const result: string[] = [];
  for (let start = 0; start < lines.length;) {
    if (fenced[start] || !lines[start].trim() || /^(?: {4}| {0,3}\t)/.test(lines[start])) {
      result.push(lines[start++]);
      continue;
    }
    let end = start + 1;
    while (end < lines.length && !fenced[end] && lines[end].trim()) end++;
    result.push(
      lines
        .slice(start, end)
        .join('\n')
        .replace(
          /\\[\\{`]|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|\{([^{}\s]+)\}/g,
          (match, _ticks: string | undefined, id: string | undefined) =>
            id === undefined ? match : (replace(id) ?? match)
        )
    );
    start = end;
  }
  return result.join('\n');
}

/**
 * Выравнивает заголовки правила: самый крупный становится уровня `top`, остальные — относительно
 * него (`##`/`###` при `top = 3` → `###`/`####`). Внутри блоков кода не трогает.
 */
export function setHeadingLevel(markdown: string, top: number) {
  const lines = markdown.split('\n');
  const fenced = fencedLines(lines);
  const headings = lines.map((line, index) =>
    fenced[index] ? 0 : (line.match(/^ {0,3}(#{1,6})(?:[ \t]|\r?$)/)?.[1].length ?? 0)
  );
  const levels = headings.filter(Boolean);
  if (levels.length === 0) return markdown;
  const shift = top - Math.min(...levels);
  return lines
    .map((line, index) =>
      headings[index]
        ? line.replace(/#+/, '#'.repeat(Math.min(6, Math.max(1, headings[index] + shift))))
        : line
    )
    .join('\n');
}

export { ruleKeysFor } from './tree.ts';
