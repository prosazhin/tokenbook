import { readdir, stat, type Dirent, type Stats } from 'node:fs';
import {
  chmod,
  link,
  mkdir,
  readFile,
  readlink,
  realpath,
  rename,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type { FileSystemAdapter } from 'tinyglobby';
import { changelogFiles } from './changelog.ts';
import { tokenSourceFiles } from './token-sources.ts';
import { pageFiles } from './pages.ts';
import { ruleFiles } from './rules.ts';
import type { ResolvedConfig } from './types.ts';
import { lockedProjectRoot } from './project-lock.ts';
import { outside } from './project-paths.ts';
import {
  fileFingerprint,
  fileInfo,
  fingerprint,
  matchesFile,
  newRecoveryId,
  openProjectJournal,
  recoverProjectJournal,
  sameFile,
  sidecar,
  type RecoveryEntry,
} from './project-recovery.ts';

export async function physicalDirectory(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || path === dirname(path)) throw error;
    return join(await physicalDirectory(dirname(path)), basename(path));
  }
}

async function physicalFile(file: string, followFile: boolean, directory = physicalDirectory) {
  if (followFile) {
    try {
      return await realpath(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return join(await directory(dirname(file)), basename(file));
}

/** Состояние файлов для проверки модели. null означает запланированное удаление. */
export async function projectTokenFiles(
  changes: ReadonlyArray<ProjectFileChange>,
  readExisting?: (file: string) => Promise<{ target: string; text: string }>
) {
  // Используем те же glob-шаблоны и порядок файлов, что при обычной загрузке.
  const directories = new Map<string, Promise<string>>();
  const directoryPath = (path: string) => {
    const cached = directories.get(path);
    if (cached) return cached;
    const resolved = physicalDirectory(path);
    directories.set(path, resolved);
    return resolved;
  };
  const future = new Map<string, string | null>();
  const targets = new Map<string, string>();
  const replacedTargets = new Set<string>();
  for (const { file, before, after: text, target } of changes) {
    const replaceLink = isLink(before);
    const resolved = await physicalFile(file, text !== null && !replaceLink, directoryPath);
    if (target !== undefined && resolved !== target) throw fileConflict(file);
    if (future.has(resolved) && future.get(resolved) !== text) {
      throw new Error(`Multiple planned files resolve to ${resolved}`);
    }
    future.set(resolved, text);
    targets.set(file, resolved);
    if (replaceLink && text !== null) replacedTargets.add(resolved);
  }
  const entries = new Map<string, Map<string, Dirent>>();
  for (const [file, text] of future) {
    if (text === null) continue;
    for (let path = file; path !== dirname(path); path = dirname(path)) {
      const parent = dirname(path);
      const name = basename(path);
      const siblings = entries.get(parent) ?? new Map<string, Dirent>();
      siblings.set(name, {
        name,
        parentPath: parent,
        path: parent,
        isFile: () => path === file,
        isDirectory: () => path !== file,
        isSymbolicLink: () => false,
        isBlockDevice: () => false,
        isCharacterDevice: () => false,
        isFIFO: () => false,
        isSocket: () => false,
      });
      entries.set(parent, siblings);
    }
  }
  const fs: FileSystemAdapter = {
    stat: ((
      file: string,
      callback: (error: NodeJS.ErrnoException | null, info?: Stats) => void
    ) => {
      if (future.get(resolve(file)) === null) {
        return callback(
          Object.assign(new Error(`The file is scheduled for removal: ${file}`), {
            code: 'ENOENT',
          })
        );
      }
      stat(file, callback);
    }) as unknown as FileSystemAdapter['stat'],
    readdir: ((
      dir: string,
      _options: unknown,
      callback: (error: NodeJS.ErrnoException | null, list?: Dirent[]) => void
    ) => {
      readdir(dir, { withFileTypes: true }, (error, current = []) => {
        if (error && error.code !== 'ENOENT') return callback(error, current);
        const path = resolve(dir);
        void directoryPath(path).then((resolved) => {
          const extra = entries.get(resolved);
          const existing = new Set(current.map(({ name }) => name));
          const visible = current
            .filter(({ name }) => future.get(join(resolved, name)) !== null)
            .map((entry) =>
              replacedTargets.has(join(resolved, entry.name)) ? extra!.get(entry.name)! : entry
            );
          if (error && !extra?.size) return callback(error, current);
          callback(null, [
            ...visible,
            ...[...(extra?.values() ?? [])].filter(({ name }) => !existing.has(name)),
          ]);
        }, callback);
      });
    }) as FileSystemAdapter['readdir'],
  };
  const targetFor = (file: string) => targets.get(file) ?? physicalFile(file, true, directoryPath);
  const futureContents = async (file: string) => future.get(await targetFor(file));
  const snapshot = new Map<string, Promise<{ target: string; text: string; planned: boolean }>>();
  const readTokenFile = async (file: string) => {
    let read = snapshot.get(file);
    if (!read) {
      read = (async () => {
        const existing = await readExisting?.(file);
        const target = existing?.target ?? (await targetFor(file));
        const text = future.get(target);
        if (text === null) throw new Error(`The file is scheduled for removal: ${file}`);
        return {
          target,
          text: text ?? existing?.text ?? (await readFile(target, 'utf8')),
          planned: text !== undefined,
        };
      })();
      snapshot.set(file, read);
    }
    return (await read).text;
  };
  const lists = new Map<string, Promise<string[]>>();
  const resolveTokenFiles = (patterns: string[], rootDir: string) => {
    const key = JSON.stringify([rootDir, patterns]);
    let files = lists.get(key);
    if (!files) {
      files = tokenSourceFiles(patterns, rootDir, fs).then((files) => files.sort());
      lists.set(key, files);
    }
    return files;
  };
  const sources = (config: ResolvedConfig, resolveFiles = resolveTokenFiles) =>
    Promise.all(
      [config.source, ...Object.values(config.themes ?? {})].map((patterns) =>
        resolveFiles(patterns, config.rootDir)
      )
    );
  return {
    resolveTokenFiles,
    resolveRuleFiles: (config: ResolvedConfig) => ruleFiles(config, fs),
    futureContents,
    readTokenFile,
    sources,
    targetFor,
    async assertOutputs(config: ResolvedConfig, configFile?: string) {
      const inputs = (
        await Promise.all([
          sources(config).then((lists) => lists.flat()),
          ruleFiles(config).then((rules) => [...rules.values()]),
          pageFiles(config),
          changelogFiles(config),
          [
            configFile,
            ...[config.brand?.logo, config.brand?.logoDark]
              .map((file) => file?.trim())
              .filter((file) => file && !/^(?:https?:\/\/|data:image\/)/.test(file)),
            ...Object.values(config.translations ?? {}),
          ].flatMap((file) => (file ? [resolve(config.rootDir, file)] : [])),
        ])
      ).flat();
      for (const file of new Set(inputs)) {
        if (future.has(await targetFor(file))) {
          throw new Error(`The output would overwrite or become a project input: ${file}`);
        }
      }
    },
    async verify(config: ResolvedConfig, published: boolean) {
      const current = published ? undefined : await projectTokenFiles(changes);
      if (current) {
        for (const [file, target] of targets) {
          if ((await current.targetFor(file)) !== target) throw fileConflict(file);
        }
      }
      const actual = published
        ? await sources(config, async (patterns, rootDir) =>
            (await tokenSourceFiles(patterns, rootDir)).sort()
          )
        : await current!.sources(config);
      if (JSON.stringify(actual) !== JSON.stringify(await sources(config))) {
        throw new Error('The list of token files changed while saving. Try again.');
      }
      await Promise.all(
        [...snapshot].map(async ([file, read]) => {
          const { target, text, planned } = await read;
          if (!published && planned) {
            if ((await current!.targetFor(file)) !== target) throw fileConflict(file);
          } else await verifyProjectFile({ file, target, before: text });
        })
      );
    },
  };
}

type LinkContents = { link: string };
type FileContents = string | Buffer | LinkContents | null;
const isLink = (value: FileContents): value is LinkContents =>
  value !== null && typeof value === 'object' && !Buffer.isBuffer(value);

export interface ProjectFileSnapshot {
  file: string;
  target: string;
  before: string;
}

export async function snapshotProjectFile(file: string): Promise<ProjectFileSnapshot> {
  const target = await realpath(file);
  return { file, target, before: await readFile(target, 'utf8') };
}

const fileConflict = (file: string) =>
  new Error(`The file changed while saving: ${file}. Try again.`);

export async function verifyProjectFile(
  { file, target, before }: ProjectFileSnapshot,
  expected = before
) {
  if (
    !(await realpath(file)
      .then(async (current) => current === target && (await readFile(target, 'utf8')) === expected)
      .catch(() => false))
  )
    throw fileConflict(file);
}

export interface ProjectFileChange<Contents = string> {
  file: string;
  target?: string;
  before: FileContents;
  after: Contents | null;
  skipExisting?: boolean;
  mode?: number;
}

async function readProjectFile(
  file: string,
  preserveLink: boolean,
  binary: boolean
): Promise<FileContents> {
  if (preserveLink && (await fileInfo(file))?.isSymbolicLink()) {
    return { link: await readlink(file) };
  }
  return readFile(file, binary ? null : 'utf8').catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    if ((await fileInfo(file))?.isSymbolicLink()) return { link: await readlink(file) };
    return null;
  });
}

export async function planProjectChange<Contents extends string | Buffer = string>(
  file: string,
  after: Contents | null,
  within?: string
): Promise<ProjectFileChange<Contents>> {
  const target = await physicalFile(file, after !== null);
  if (within !== undefined && outside(relative(await physicalDirectory(within), target))) {
    throw new Error(`The path must be inside the config folder: ${file}`);
  }
  return {
    file,
    target,
    after,
    before: await readProjectFile(target, after === null, Buffer.isBuffer(after)),
  };
}

function expectedHash(contents: Exclude<FileContents, null>) {
  return isLink(contents) ? `link:${contents.link}` : fingerprint(contents);
}

/** Подготавливает резервные копии и журнал до первой записи в рабочий файл. */
export async function commitProjectFiles(
  changes: ProjectFileChange<Exclude<FileContents, null>>[],
  {
    verifyBefore,
    verifyAfter,
    importOrigin,
    protect,
  }: {
    verifyBefore?: () => Promise<void>;
    verifyAfter?: () => Promise<void>;
    importOrigin?: string;
    protect?: {
      config: ResolvedConfig;
      configFile?: string;
      configChange?: ProjectFileChange<string>;
    };
  } = {}
) {
  const rootDir = lockedProjectRoot();
  const staged: {
    change: ProjectFileChange<Exclude<FileContents, null>>;
    record: RecoveryEntry;
    original: Stats | undefined;
    beforeHash: string | undefined;
    bytes?: Buffer;
    preserveLink: boolean;
    published?: Stats;
    afterHash?: string;
    directory?: Stats;
    applied?: boolean;
  }[] = [];
  const skipped: string[] = [];
  const written: string[] = [];
  const targets = new Set<string>();

  if (protect?.configChange) changes = [...changes, protect.configChange];
  for (const change of changes) {
    if (change.before === change.after) continue;
    const { file, before, after } = change;
    const originalPath = await fileInfo(file);
    if (originalPath && before === null) {
      if (!change.skipExisting) throw fileConflict(file);
      skipped.push(file);
      continue;
    }
    const preserveLink = after === null || isLink(before) || isLink(after);
    const target = await physicalFile(file, !preserveLink);
    if (change.target !== undefined && target !== change.target) throw fileConflict(file);
    if (targets.has(target)) throw new Error(`Multiple planned files resolve to ${target}`);
    targets.add(target);
    const original = target === file ? originalPath : await fileInfo(target);
    const bytes = original?.isFile() ? await readFile(target) : undefined;
    if (
      before === null
        ? original !== undefined
        : isLink(before)
          ? !original?.isSymbolicLink() || (await readlink(target)) !== before.link
          : !bytes ||
            (typeof before === 'string' ? bytes.toString('utf8') !== before : !bytes.equals(before))
    ) {
      throw fileConflict(file);
    }
    staged.push({
      change,
      record: {
        target,
        id: newRecoveryId(),
        backup: Boolean(original),
        temporary: after !== null,
      },
      original,
      bytes,
      preserveLink,
      beforeHash: bytes ? fingerprint(bytes) : isLink(before) ? `link:${before.link}` : undefined,
    });
  }

  if (!staged.length) {
    await verifyBefore?.();
    await verifyAfter?.();
    return { written, skipped };
  }

  if (protect) {
    const { config, configFile, configChange } = protect;
    // Конфиг уже проверен на совпадение с выходными файлами при подготовке записи.
    const outputs = staged.filter((entry) => entry.change !== configChange);
    const projected = await projectTokenFiles(
      outputs.map(({ change }) => ({ ...change, after: change.after === null ? null : '' }))
    );
    await projected.assertOutputs(config, configFile);
  }

  try {
    const journal = await openProjectJournal(
      rootDir,
      staged.map(({ record }) => record),
      importOrigin
    );
    for (const entry of staged) {
      const {
        record,
        original,
        bytes,
        change: { before, after },
      } = entry;
      const folder = dirname(record.target);
      if (original) {
        const backup = sidecar(record, 'bak');
        if (isLink(before)) await symlink(before.link, backup);
        else {
          await writeFile(backup, bytes!, { flag: 'wx', mode: 0o600 });
          await chmod(backup, original.mode & 0o7777);
          await utimes(backup, original.atimeMs / 1000, original.mtimeMs / 1000);
        }
      }
      if (after !== null) {
        await mkdir(folder, { recursive: true });
        const temporary = sidecar(record, 'tmp');
        if (isLink(after)) await symlink(after.link, temporary);
        else {
          await writeFile(temporary, after, { flag: 'wx' });
          const mode = entry.change.mode ?? (original?.isFile() ? original.mode : undefined);
          if (mode !== undefined) await chmod(temporary, mode & 0o7777);
        }
        entry.published = await fileInfo(temporary);
        entry.afterHash = expectedHash(after);
      }
      entry.directory = await lstatDirectory(folder);
    }
    await verifyBefore?.();
    await journal.prepare(
      staged.map(({ original, beforeHash, published, afterHash, directory }) => ({
        before: original ? { dev: original.dev, ino: original.ino, hash: beforeHash! } : null,
        after: published ? { dev: published.dev, ino: published.ino, hash: afterHash! } : null,
        directory: { dev: directory!.dev, ino: directory!.ino },
      }))
    );
    for (const [index, entry] of staged.entries()) {
      const {
        record,
        original,
        beforeHash,
        preserveLink,
        directory,
        change: { file, after, skipExisting },
      } = entry;
      const { target } = record;
      const current = await fileInfo(target);
      if (current && !original && skipExisting) {
        skipped.push(file);
        continue;
      }
      if (
        !sameFile(original, current) ||
        (current && (await fileFingerprint(target, current)) !== beforeHash) ||
        (await physicalFile(file, !preserveLink)) !== target ||
        !sameFile(directory, await fileInfo(dirname(target)))
      )
        throw fileConflict(file);

      await journal.arm(index);
      if (original) {
        const prior = sidecar(record, 'prior');
        await rename(target, prior);
        if (
          !(await matchesFile({ dev: original.dev, ino: original.ino, hash: beforeHash! }, prior))
        ) {
          throw fileConflict(file);
        }
      }
      if (after !== null) {
        try {
          if (isLink(after)) await symlink(after.link, target);
          else await link(sidecar(record, 'tmp'), target);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
          // У эксклюзивного link нет побочных эффектов, если файл уже появился.
          if (!original) await journal.disarm(index);
          if (!skipExisting) throw error;
          skipped.push(file);
          continue;
        }
      }
      entry.applied = true;
      written.push(file);
    }
    for (const {
      applied,
      record,
      change: { file, after },
      published,
      afterHash,
      original,
      beforeHash,
    } of staged) {
      if (!applied) continue;
      const { target } = record;
      const current = await fileInfo(target);
      if (
        (await physicalFile(file, after !== null && !isLink(after))) !== target ||
        (!isLink(after) && !sameFile(published, current)) ||
        (isLink(after) && !current) ||
        (current && (await fileFingerprint(target, current)) !== afterHash) ||
        (original &&
          !(await matchesFile(
            { dev: original.dev, ino: original.ino, hash: beforeHash! },
            sidecar(record, 'prior')
          )))
      )
        throw fileConflict(file);
    }
    await verifyAfter?.();
    await journal.complete();
  } catch (error) {
    try {
      await recoverProjectJournal(rootDir);
    } catch (recovery) {
      throw new Error(`${(error as Error).message}. ${(recovery as Error).message}`, {
        cause: error,
      });
    }
    throw error;
  }
  try {
    await recoverProjectJournal(rootDir);
  } catch (error) {
    console.warn(
      `[tokenbook] Changes saved. Could not clean up the project journal: ${(error as Error).message}`
    );
  }
  return { written, skipped };
}

async function lstatDirectory(folder: string) {
  const info = await fileInfo(folder);
  if (!info?.isDirectory() || (await realpath(folder)) !== folder) throw fileConflict(folder);
  return info;
}
