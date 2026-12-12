// Свои страницы: `pages/*.md` — начало работы, принципы и всё, что не токены. Страница в меню и на сайте.

import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { glob } from 'tinyglobby';
import type { PageModel, ResolvedConfig } from './types.ts';

export const DEFAULT_PAGES = ['pages/*.md'];

/** Файлы страниц в порядке имён: `01-start.md` идёт перед `02-principles.md`. */
export async function pageFiles(config: ResolvedConfig): Promise<string[]> {
  const files = await glob(config.pages ?? DEFAULT_PAGES, { cwd: config.rootDir, absolute: true });
  return files.sort();
}

/** Адрес страницы из имени файла: `01-Getting started.md` → `getting-started`. */
export const pageId = (file: string) =>
  basename(file)
    .replace(/\.md$/i, '')
    .replace(/^\d+[-_.\s]+/, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

/** Страницы: заголовок — первая строка `# …` (из текста она убирается), иначе имя файла. */
export async function loadPages(config: ResolvedConfig): Promise<PageModel[]> {
  const pages: PageModel[] = [];
  for (const file of await pageFiles(config)) {
    const id = pageId(file);
    if (!id) continue;
    const text = (await readFile(file, 'utf8')).replace(/^﻿/, '');
    const heading = text.match(/^(?:[ \t]*\r?\n)* {0,3}#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*(?:\r?\n|$)/);
    pages.push({
      id,
      title: heading?.[1] ?? id,
      markdown: text
        .slice(heading?.[0].length ?? 0)
        .replace(/^(?:[ \t]*\r?\n)+/, '')
        .trimEnd(),
    });
  }
  return pages;
}
