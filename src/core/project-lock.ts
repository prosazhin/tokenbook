import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdir, mkdtemp, readdir, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { TokenbookConfig } from './types.ts';
import {
  hasPendingProjectChanges,
  hasProjectRecovery,
  missing,
  readImportOrigin,
  readProjectRevision,
  recoverProjectJournal,
} from './project-recovery.ts';

const locked = new AsyncLocalStorage<string>();
const reading = new AsyncLocalStorage<string>();

export function lockedProjectRoot(): string {
  const root = locked.getStore();
  if (!root) throw new Error('Project writes require a project lock');
  return root;
}

export async function recoverProject(rootDir: string) {
  if (reading.getStore() === resolve(rootDir)) return;
  if (!(await hasProjectRecovery(rootDir))) return;
  const pending = await hasPendingProjectChanges(rootDir);
  try {
    await withProjectLock(rootDir, async () => {});
  } catch (error) {
    if (pending || (await hasPendingProjectChanges(rootDir))) throw error;
    console.warn(`[tokenbook] Could not clean up the project journal: ${(error as Error).message}`);
  }
}

/** Читает проект без блокировки на запись и повторяет чтение, если прошла транзакция. */
export async function readProjectSnapshot<T>(rootDir: string, read: () => Promise<T>): Promise<T> {
  const root = resolve(rootDir);
  if (
    reading.getStore() === root ||
    (locked.getStore() && (await realpath(root).catch(missing)) === locked.getStore())
  )
    return read();
  for (let attempt = 0; attempt < 4; attempt++) {
    await recoverProject(root);
    const before = await readProjectRevision(root);
    if (await hasPendingProjectChanges(root)) continue;
    const result = await reading.run(root, read).then(
      (value) => ({ value }),
      (error: unknown) => ({ error })
    );
    if (before !== (await readProjectRevision(root)) || (await hasPendingProjectChanges(root)))
      continue;
    if ('error' in result) throw result.error;
    return result.value;
  }
  throw new Error('The project changed while reading. Try again when the save finishes.');
}

/** У проекта без права записи журнал импорта находится в папке результата. */
export async function recoverImportedSources(rootDir: string, files: string[]) {
  const dirs = new Set<string>();
  for (const file of files) {
    for (let dir = dirname(file); !dirs.has(dir); dir = dirname(dir)) {
      dirs.add(dir);
    }
  }
  const origins = await Promise.all(
    [...dirs].map(async (dir) => ({ dir, origin: await readImportOrigin(dir) }))
  );
  if (!origins.some(({ origin }) => origin)) return false;
  const project = await realpath(rootDir);
  const attached = origins.filter(({ origin }) => origin === project);
  for (const { dir } of attached) await recoverProject(dir);
  return attached.length > 0;
}

export const projectRoot = (source: string | TokenbookConfig, cwd = process.cwd()) =>
  typeof source === 'string' ? dirname(resolve(cwd, source)) : resolve(cwd);

/** Блокировка общая для CLI и редактора. Непустую папку нельзя заменить через rename. */
export async function withProjectLock<T>(rootDir: string, apply: () => Promise<T>): Promise<T> {
  const dir = join(rootDir, '.tokenbook');
  if (locked.getStore() && (await realpath(rootDir).catch(() => undefined)) === locked.getStore()) {
    return apply();
  }
  await mkdir(dir, { recursive: true });
  const lock = join(dir, 'import.lock');
  const staged = await mkdtemp(join(dir, 'import-lock-'));
  const owner = `${process.pid}-${basename(staged)}`;
  let acquired = false;
  const deadline = performance.now() + 30_000;
  try {
    await writeFile(join(staged, owner), '');
    while (!acquired) {
      try {
        await rename(staged, lock);
        acquired = true;
      } catch (error) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? ''))
          throw error;
        const entries = await readdir(lock).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
          return [];
        });
        const previous = entries.length === 1 ? entries[0] : '';
        const pid = Number(previous.match(/^(\d+)-import-lock-/)?.[1]);
        let empty = entries.length === 0;
        if (pid > 0) {
          try {
            process.kill(pid, 0);
          } catch (error) {
            const code = (error as NodeJS.ErrnoException).code;
            if (code === 'ESRCH') {
              await rm(join(lock, previous), { force: true });
              empty = true;
            } else if (code !== 'EPERM') throw error;
          }
        }
        // Удаляем только пустую папку. Владелец мог уже смениться.
        if (empty) {
          await rmdir(lock).catch((error: NodeJS.ErrnoException) => {
            if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code ?? '')) throw error;
          });
        }
        if (performance.now() >= deadline) {
          throw new Error('Another project change is in progress. Try again when it finishes.');
        }
        await delay(50);
      }
    }
    const root = await realpath(rootDir);
    await recoverProjectJournal(root);
    return await locked.run(root, apply);
  } finally {
    try {
      if (acquired) {
        await rm(join(lock, owner), { force: true });
        await rmdir(lock).catch((error: NodeJS.ErrnoException) => {
          if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code ?? '')) throw error;
        });
      } else {
        await rm(staged, { recursive: true, force: true });
      }
    } catch (error) {
      console.warn(`[tokenbook] Could not clean up the project lock: ${(error as Error).message}`);
    }
  }
}
