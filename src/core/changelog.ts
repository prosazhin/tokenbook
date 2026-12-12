// Журнал изменений: записи Tokenbook и дополнительные файлы из конфига.

import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { glob } from 'tinyglobby';
import type { ChangelogEntry, ResolvedConfig, TokenDiff } from './types.ts';

export const CHANGELOG_DIR = 'tokenbook-changes';

const isDiff = (value: unknown): value is TokenDiff => {
  const diff = value as TokenDiff;
  return (
    typeof diff === 'object' &&
    diff !== null &&
    diff.format === 1 &&
    (diff.name === undefined || typeof diff.name === 'string') &&
    (diff.date === undefined ||
      (typeof diff.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(diff.date) &&
        Number.isFinite(Date.parse(diff.date)) &&
        new Date(diff.date).toISOString().slice(0, 10) === diff.date)) &&
    (diff.recordedAt === undefined ||
      (typeof diff.recordedAt === 'string' &&
        /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}$/.test(
          diff.recordedAt
        ) &&
        Number.isFinite(Date.parse(diff.recordedAt)) &&
        diff.date === diff.recordedAt.slice(0, 10))) &&
    [diff.from, diff.to].every(
      (side) =>
        side &&
        typeof side.title === 'string' &&
        Number.isInteger(side.count) &&
        side.count >= 0 &&
        (side.label === undefined || typeof side.label === 'string')
    ) &&
    [diff.added, diff.removed].every(
      (tokens) =>
        Array.isArray(tokens) &&
        tokens.every(
          (token) =>
            token &&
            typeof token.id === 'string' &&
            typeof token.type === 'string' &&
            typeof token.cssVar === 'string' &&
            (token.replaces === undefined || typeof token.replaces === 'string') &&
            (token.deprecated === undefined ||
              token.deprecated === true ||
              typeof token.deprecated === 'string') &&
            token.values &&
            typeof token.values === 'object' &&
            !Array.isArray(token.values) &&
            Object.values(token.values).every(
              (value) =>
                value &&
                typeof value.css === 'string' &&
                (value.ref === undefined || typeof value.ref === 'string')
            )
        )
    ) &&
    Array.isArray(diff.changed) &&
    diff.changed.every(
      (token) =>
        token &&
        typeof token.id === 'string' &&
        typeof token.cssVar === 'string' &&
        (token.type === undefined ||
          (token.type &&
            typeof token.type.before === 'string' &&
            typeof token.type.after === 'string')) &&
        (token.deprecated === undefined ||
          (token.deprecated &&
            [token.deprecated.before, token.deprecated.after].every(
              (value) => typeof value === 'boolean' || typeof value === 'string'
            ))) &&
        (token.description === undefined ||
          (token.description &&
            [token.description.before, token.description.after].every(
              (value) => value === null || typeof value === 'string'
            ))) &&
        Array.isArray(token.changes) &&
        token.changes.every(
          (change) =>
            change &&
            typeof change.mode === 'string' &&
            (change.definitionChanged === undefined || change.definitionChanged === true) &&
            (change.resolvedValueChanged === undefined || change.resolvedValueChanged === true) &&
            (change.type === undefined ||
              (change.type &&
                typeof change.type.before === 'string' &&
                typeof change.type.after === 'string')) &&
            [change.before, change.after].every(
              (value) =>
                value === undefined ||
                (value &&
                  typeof value.css === 'string' &&
                  (value.ref === undefined || typeof value.ref === 'string'))
            )
        )
    )
  );
};

/** Читает файл журнала; ошибка — с путём к файлу. */
export async function readChangelogFile(file: string): Promise<TokenDiff> {
  let json: unknown;
  try {
    json = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new Error(`[tokenbook] Invalid JSON in ${file}: ${(error as Error).message}`);
  }
  if (!isDiff(json)) {
    throw new Error(
      `[tokenbook] ${file} is not a tokenbook diff (expected \`tokenbook diff --json\` output)`
    );
  }
  return json;
}

export async function changelogFiles(
  config: ResolvedConfig,
  includeRecorded = true
): Promise<string[]> {
  const files = await glob(config.changelog ?? [], { cwd: config.rootDir, absolute: true });
  if (includeRecorded) {
    files.push(...(await glob(`${CHANGELOG_DIR}/*.json`, { cwd: config.rootDir, absolute: true })));
  }
  return [...new Set(files)].sort();
}

/** Сравнивает версии вида `1.10.0` и `1.9.0` по числам. */
const compareVersions = new Intl.Collator('en', { numeric: true }).compare;
const byVersion = (a = '', b = '') => compareVersions(a, b);

/** Записи журнала: новые первыми — по дате, затем по названию версии. */
export async function loadChangelog(config: ResolvedConfig): Promise<ChangelogEntry[]> {
  const entries: ChangelogEntry[] = [];
  const files = await changelogFiles(config);
  const used = new Set<string>();
  const nextSuffix = new Map<string, number>();
  for (let start = 0; start < files.length; start += 32) {
    const batch = files.slice(start, start + 32);
    const diffs = await Promise.all(batch.map(readChangelogFile));
    for (const [index, diff] of diffs.entries()) {
      const id = (diff.name ?? basename(batch[index]).replace(/\.json$/i, ''))
        .toLowerCase()
        .replace(/[^\w.-]+/g, '-');
      // Файлы обрабатываются в прежнем порядке, поэтому якоря журнала сохраняются.
      let unique = id || 'changes';
      if (used.has(unique)) {
        let suffix = nextSuffix.get(id) ?? 2;
        do {
          unique = `${id}-${suffix++}`;
        } while (used.has(unique));
        nextSuffix.set(id, suffix);
      }
      used.add(unique);
      entries.push({ ...diff, id: unique });
    }
  }
  return entries.sort(
    (a, b) =>
      byVersion(b.date, a.date) ||
      Number(Boolean(b.recordedAt && !b.name)) - Number(Boolean(a.recordedAt && !a.name)) ||
      (a.recordedAt && b.recordedAt && !a.name && !b.name
        ? Date.parse(b.recordedAt) - Date.parse(a.recordedAt)
        : 0) ||
      byVersion(b.name ?? b.id, a.name ?? a.id)
  );
}
