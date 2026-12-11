import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { CHANGELOG_DIR } from './changelog.ts';
import { commitProjectFiles } from './project-files.ts';
import { withProjectLock } from './project-lock.ts';
import type { TokenDiff } from './types.ts';

export function changelogChange(rootDir: string, diff: TokenDiff) {
  if (diff.added.length + diff.removed.length + diff.changed.length === 0) return;
  const now = new Date();
  const offset = -now.getTimezoneOffset();
  const local = new Date(now.getTime() + offset * 60_000).toISOString().slice(0, -1);
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
  const minutes = String(Math.abs(offset) % 60).padStart(2, '0');
  const recordedAt = `${local}${offset < 0 ? '-' : '+'}${hours}:${minutes}`;
  const date = local.slice(0, 10);
  const file = join(rootDir, CHANGELOG_DIR, `${local.replace(/[:.]/g, '-')}-${randomUUID()}.json`);
  const after = JSON.stringify({ ...diff, date, recordedAt }, null, 2) + '\n';
  return { file, before: null, after };
}

/** Один файл на сохранение. Дата берётся в часовом поясе процесса Tokenbook. */
export async function writeChangelog(
  rootDir: string,
  diff: TokenDiff
): Promise<string | undefined> {
  const change = changelogChange(rootDir, diff);
  if (!change) return;
  await withProjectLock(rootDir, () => commitProjectFiles([change]));
  return change.file;
}
