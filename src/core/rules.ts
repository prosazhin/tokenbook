// Правила использования: Markdown-файлы рядом с токенами. Имя файла — к чему правило относится.

import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { glob } from 'tinyglobby';
import type { ResolvedConfig } from './types.ts';

/** Правила по умолчанию — `rules/*.md` рядом с конфигом; папки может и не быть. */
export const DEFAULT_RULES = ['rules/*.md'];

/** Ключ правила для общей части — главная документации. */
export const OVERVIEW_RULE = 'index';

/** Файлы правил: ключ (имя файла без `.md`) → абсолютный путь. Порядок стабилен. */
export async function ruleFiles(config: ResolvedConfig): Promise<Map<string, string>> {
  const files = await glob(config.rules ?? DEFAULT_RULES, {
    cwd: config.rootDir,
    absolute: true,
  });
  files.sort();
  return new Map(files.map((file) => [basename(file).replace(/\.md$/i, ''), file]));
}

/** Правила: ключ → Markdown без пустых строк по краям. */
export async function loadRules(config: ResolvedConfig): Promise<Record<string, string>> {
  const rules: Record<string, string> = {};
  for (const [key, file] of await ruleFiles(config)) {
    const text = (await readFile(file, 'utf8')).trim();
    if (text) rules[key] = text;
  }
  return rules;
}

/** Ссылки на токены в тексте правил: `{color.text.primary}` (вне кода). */
export const RULE_REFERENCE = /\{([^{}\s]+)\}/g;

/**
 * Заменяет `{id}` вне кода (`` `…` `` и блоков ```) через `replace`.
 * Нужна сайту (ссылки на карточки) и контексту для ИИ (CSS-переменные).
 */
export function replaceReferences(markdown: string, replace: (id: string) => string | null) {
  return markdown
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(RULE_REFERENCE, (match, id: string) => replace(id) ?? match)
    )
    .join('');
}

/**
 * Выравнивает заголовки правила: самый крупный становится уровня `top`, остальные — относительно
 * него (`##`/`###` при `top = 3` → `###`/`####`). Внутри блоков кода не трогает.
 */
export function setHeadingLevel(markdown: string, top: number) {
  const lines = markdown.split('\n');
  let fence = false;
  const headings = lines.map((line) => {
    if (/^```/.test(line)) fence = !fence;
    return fence ? 0 : (line.match(/^(#{1,6})\s/)?.[1].length ?? 0);
  });
  const levels = headings.filter(Boolean);
  if (levels.length === 0) return markdown;
  const shift = top - Math.min(...levels);
  return lines
    .map((line, index) =>
      headings[index]
        ? '#'.repeat(Math.min(6, Math.max(1, headings[index] + shift))) +
          line.slice(headings[index])
        : line
    )
    .join('\n');
}

export { ruleKeysFor } from './tree.ts';
