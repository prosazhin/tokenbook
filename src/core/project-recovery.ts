import { createHash, randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import {
  chmod,
  copyFile,
  link,
  lstat,
  mkdir,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  symlink,
  unlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { dirname, isAbsolute, join, normalize } from 'node:path';

export const missing = (error: NodeJS.ErrnoException) => {
  if (error.code !== 'ENOENT') throw error;
  return undefined;
};

export const fileInfo = (file: string) => lstat(file).catch(missing);
export const sameFile = (
  a: Pick<Stats, 'dev' | 'ino'> | undefined,
  b: Pick<Stats, 'dev' | 'ino'> | undefined
) => (a === undefined || b === undefined ? a === b : a.dev === b.dev && a.ino === b.ino);

export const fingerprint = (value: string | Buffer) =>
  createHash('sha256').update(value).digest('hex');

export async function fileFingerprint(file: string, info: Stats) {
  return info.isSymbolicLink()
    ? `link:${await readlink(file)}`
    : info.isFile()
      ? fingerprint(await readFile(file))
      : undefined;
}

interface FileState {
  dev: number;
  ino: number;
  hash: string;
}

export interface RecoveryEntry {
  target: string;
  id: string;
  backup: boolean;
  temporary: boolean;
}

interface Publication {
  before: FileState | null;
  after: FileState | null;
  directory: { dev: number; ino: number };
}

const journalName = 'write-transaction';
const journalPath = (rootDir: string) => join(rootDir, '.tokenbook', journalName);
const revisionPath = (rootDir: string) => join(rootDir, '.tokenbook', 'write-revision');
export const readProjectRevision = (rootDir: string) =>
  readFile(revisionPath(rootDir), 'utf8').catch(missing);
export const readImportOrigin = (rootDir: string) =>
  readFile(join(journalPath(rootDir), 'import-origin'), 'utf8').catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOTDIR') return missing(error);
    }
  );
export const hasProjectRecovery = async (rootDir: string) => {
  const dir = journalPath(rootDir);
  return Boolean((await fileInfo(dir)) ?? (await fileInfo(dir + '-cleanup')));
};
export async function hasPendingProjectChanges(rootDir: string) {
  const dir = journalPath(rootDir);
  return Boolean(
    (await fileInfo(dir)) &&
    !(await fileInfo(join(dir, 'committed'))) &&
    !(await fileInfo(join(dir, 'rolled-back')))
  );
}
export const sidecar = (
  { target, id }: RecoveryEntry,
  ext: 'bak' | 'tmp' | 'prior' | 'restore' | 'displaced'
) => join(dirname(target), `.${id}.tokenbook.${ext}`);

async function replaceJson(file: string, value: unknown) {
  const temp = file + '.tmp';
  await writeFile(temp, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
  await rename(temp, file);
}

async function clearJournal(dir: string) {
  const discarded = dir + '-cleanup';
  await rename(dir, discarded);
  await rm(discarded, { recursive: true, force: true });
}

export async function openProjectJournal(
  rootDir: string,
  entries: RecoveryEntry[],
  importOrigin?: string
) {
  const dir = journalPath(rootDir);
  await mkdir(dir, { mode: 0o700 });
  await replaceJson(join(dir, 'plan'), { version: 2, entries });
  if (importOrigin)
    await writeFile(join(dir, 'import-origin'), await realpath(importOrigin), { flag: 'wx' });
  return {
    async prepare(files: Publication[]) {
      await replaceJson(join(dir, 'publish'), files);
      // Новая ревизия видна до первой правки и остаётся после удаления журнала.
      const revision = join(dir, 'revision');
      await writeFile(revision, randomUUID(), { flag: 'wx' });
      await rename(revision, revisionPath(rootDir));
    },
    arm: (index: number) => writeFile(join(dir, String(index)), '', { flag: 'wx' }),
    disarm: (index: number) => unlink(join(dir, String(index))),
    complete: () => writeFile(join(dir, 'committed'), '', { flag: 'wx' }),
  };
}

export async function restoreExclusively(from: string, to: string, info: Stats) {
  if (info.isSymbolicLink()) await symlink(await readlink(from), to);
  else await link(from, to);
}

export async function matchesFile(part: FileState, file: string, info?: Stats) {
  const actual = info ?? (await fileInfo(file));
  return Boolean(
    actual &&
    (part.hash.startsWith('link:') || sameFile(part, actual)) &&
    (await fileFingerprint(file, actual)) === part.hash
  );
}

async function rollbackEntry(
  entry: RecoveryEntry,
  { before, after, directory }: Publication,
  handedOff: boolean,
  handOff: () => Promise<void>
) {
  const { target } = entry;
  const parent = dirname(target);
  if ((await realpath(parent)) !== parent || !sameFile(directory, await fileInfo(parent))) {
    throw new Error(`The destination directory changed: ${parent}`);
  }
  const backup = sidecar(entry, 'bak');
  const restore = sidecar(entry, 'restore');
  const displaced = sidecar(entry, 'displaced');
  const prior = sidecar(entry, 'prior');
  const capturedBefore = before && (await fileInfo(prior));
  const pending = await fileInfo(restore);
  const current = await fileInfo(target);
  const captured = await fileInfo(displaced);

  // После передачи пути редактор может сохранить файл с новым inode.
  if (handedOff && (current || !before)) return;
  if (capturedBefore && before && !(await matchesFile(before, prior, capturedBefore))) {
    if (!current && !captured) {
      await restoreExclusively(prior, target, capturedBefore);
      return;
    }
    if (
      sameFile(capturedBefore, current) ||
      (capturedBefore.isSymbolicLink() &&
        current?.isSymbolicLink() &&
        (await readlink(prior)) === (await readlink(target)))
    )
      return;
    if (current && (!after || !(await matchesFile(after, target, current)))) {
      throw new Error(`The original file changed during publication: ${prior}`);
    }
  }
  if (
    (before && sameFile(before, current)) ||
    (before?.hash.startsWith('link:') && current && (await matchesFile(before, target, current))) ||
    (current && pending && sameFile(pending, current))
  )
    return;

  if (before && !pending) {
    const original = await fileInfo(backup);
    if (!original || (await fileFingerprint(backup, original)) !== before.hash) {
      throw new Error(`The backup changed: ${backup}`);
    }
    if (original.isSymbolicLink()) await symlink(await readlink(backup), restore);
    else {
      // Незавершённое копирование оставляет только временный файл.
      const copy = restore + '.tmp';
      await copyFile(backup, copy);
      await chmod(copy, original.mode & 0o7777);
      await utimes(copy, original.atimeMs / 1000, original.mtimeMs / 1000);
      await rename(copy, restore);
    }
  }

  if (!captured && current) {
    if (!after || !(await matchesFile(after, target, current))) {
      throw new Error(`The file changed after publication: ${target}`);
    }
    // Сначала забираем текущий файл в сторону, чтобы проверить именно перемещённую версию.
    await rename(target, displaced);
  }
  const removed = await fileInfo(displaced);
  if (removed && (!after || !(await matchesFile(after, displaced, removed)))) {
    if (!(await fileInfo(target))) await restoreExclusively(displaced, target, removed);
    throw new Error(`The file changed after publication: ${target}`);
  }
  if (!before) {
    if (await fileInfo(target)) throw new Error(`The file changed after publication: ${target}`);
    return;
  }
  if (!current && !removed && !capturedBefore && !handedOff && after)
    throw new Error(`The file disappeared after publication: ${target}`);
  const ready = await fileInfo(restore);
  if (!ready || (await fileFingerprint(restore, ready)) !== before.hash) {
    throw new Error(`The recovery file changed: ${restore}`);
  }
  if (!handedOff) await handOff();
  try {
    await restoreExclusively(restore, target, ready);
  } catch (error) {
    // Файл уже занял внешний редактор. Его версия остаётся рабочей.
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
}

export async function recoverProjectJournal(rootDir: string) {
  const dir = journalPath(rootDir);
  // Сюда попадает только журнал, чьи рабочие файлы уже обработаны.
  await rm(dir + '-cleanup', { recursive: true, force: true });
  const names = await readdir(dir).catch(missing);
  if (!names) return;
  const present = new Set(names);
  if (!present.has('plan')) {
    await clearJournal(dir);
    return;
  }
  const { version, entries } = JSON.parse(await readFile(join(dir, 'plan'), 'utf8')) as {
    version: number;
    entries: RecoveryEntry[];
  };
  if (
    ![1, 2].includes(version) ||
    !Array.isArray(entries) ||
    entries.some(
      ({ target, id, backup, temporary }) =>
        typeof target !== 'string' ||
        !isAbsolute(target) ||
        normalize(target) !== target ||
        !/^[0-9a-f-]{36}$/.test(id) ||
        typeof backup !== 'boolean' ||
        typeof temporary !== 'boolean'
    )
  ) {
    throw new Error(`Invalid Tokenbook recovery journal: ${dir}`);
  }
  const committed = present.has('committed');
  const states = present.has('publish')
    ? (JSON.parse(await readFile(join(dir, 'publish'), 'utf8')) as Publication[])
    : undefined;
  if (states && (!Array.isArray(states) || states.length !== entries.length)) {
    throw new Error(`Invalid Tokenbook recovery journal: ${dir}`);
  }
  if (!committed && present.has('publish') && !present.has('rolled-back')) {
    const failed: string[] = [];
    for (let index = entries.length - 1; index >= 0; index--) {
      if (!present.has(String(index))) continue;
      const entry = entries[index];
      try {
        const handoff = `${index}-restoring`;
        await rollbackEntry(entry, states![index], present.has(handoff), () =>
          writeFile(join(dir, handoff), '', { flag: 'wx' })
        );
        await unlink(join(dir, String(index)));
      } catch {
        failed.push(
          (entry.backup ? `${entry.target} (backup: ${sidecar(entry, 'bak')})` : entry.target) +
            ((await fileInfo(sidecar(entry, 'displaced')).catch(() => undefined))
              ? ` (displaced: ${sidecar(entry, 'displaced')})`
              : '') +
            ((await fileInfo(sidecar(entry, 'prior')).catch(() => undefined))
              ? ` (prior: ${sidecar(entry, 'prior')})`
              : '')
        );
      }
    }
    if (failed.length) {
      await Promise.allSettled(
        entries
          .filter(({ temporary }) => temporary)
          .map((entry) => rm(sidecar(entry, 'tmp'), { force: true }))
      );
      throw new Error(`Check files that could not be restored: ${failed.join(', ')}`);
    }
    await writeFile(join(dir, 'rolled-back'), '', { flag: 'wx' });
  }
  const preserved: string[] = [];
  for (const [index, entry] of entries.entries()) {
    const displaced = sidecar(entry, 'displaced');
    const info = await fileInfo(displaced);
    if (info && (await fileFingerprint(displaced, info)) !== states?.[index]?.after?.hash) {
      preserved.push(displaced);
    } else if (info) {
      await unlink(displaced);
    }
    const prior = sidecar(entry, 'prior');
    const original = states?.[index]?.before;
    const capturedBefore = await fileInfo(prior);
    if (capturedBefore && original && !(await matchesFile(original, prior, capturedBefore))) {
      const current = await fileInfo(entry.target);
      const returned =
        sameFile(capturedBefore, current) ||
        (capturedBefore.isSymbolicLink() &&
          current?.isSymbolicLink() &&
          (await readlink(prior)) === (await readlink(entry.target)));
      if (!returned) preserved.push(prior);
      else await unlink(prior);
    } else if (capturedBefore) {
      await unlink(prior);
    }
    if (entry.temporary) await rm(sidecar(entry, 'tmp'), { force: true });
    if (entry.backup) {
      await rm(sidecar(entry, 'restore') + '.tmp', { force: true });
      await rm(sidecar(entry, 'restore'), { force: true });
      await rm(sidecar(entry, 'bak'), { force: true });
    }
  }
  // mkdir не выдаёт дескриптор созданного каталога. Пустые каталоги остаются после отката,
  // поскольку по одному пути нельзя надёжно отличить созданный каталог от внешней замены.
  await clearJournal(dir);
  if (preserved.length) throw new Error(`External changes preserved in: ${preserved.join(', ')}`);
}

export const newRecoveryId = randomUUID;
