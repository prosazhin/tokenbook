import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { glob } from 'tinyglobby';
import { outside } from './project-paths.ts';
import type { TokenbookConfig } from './types.ts';

const run = promisify(execFile);

// Сначала фиксируем SHA. Ни имя ветки, ни ввод из редактора не становятся опциями git archive.
export async function gitSnapshot(configPath: string, ref: string) {
  const cwd = dirname(configPath);
  const top = await run('git', ['rev-parse', '--show-toplevel'], { cwd }).catch(() => null);
  if (!top) throw new Error(`Not a git repository: ${cwd}. Use --from <path> instead of --git`);
  const root = top.stdout.trim();
  const file = relative(root, await realpath(configPath));
  if (outside(file)) throw new Error('Config outside repository');
  const revision = await run(
    'git',
    ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'],
    { cwd }
  ).catch(() => null);
  if (!revision) throw new Error(`git archive ${ref} failed: unknown revision`);
  const sha = revision.stdout.trim();
  const dir = await mkdtemp(join(tmpdir(), 'tokenbook-diff-'));
  try {
    const archive = join(dir, 'base.tar');
    const dest = join(dir, 'repo');
    // Временные атрибуты не меняют репозиторий. Иначе export-ignore и export-subst
    // могут незаметно удалить или изменить токены в базе сравнения.
    const objects = await run(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-path', 'objects'],
      { cwd: root }
    );
    const gitDir = join(dir, 'snapshot.git');
    const env = { ...process.env };
    for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
    await run(
      'git',
      [
        'init',
        '--bare',
        '--template=',
        '--object-format=' + (sha.length === 64 ? 'sha256' : 'sha1'),
        gitDir,
      ],
      { cwd: dir, env }
    );
    await mkdir(join(gitDir, 'info'), { recursive: true });
    await writeFile(join(gitDir, 'info', 'attributes'), '* -export-ignore -export-subst\n');
    await run('git', ['archive', '--format=tar', '--output=' + archive, sha, '--'], {
      cwd: gitDir,
      env: { ...env, GIT_OBJECT_DIRECTORY: objects.stdout.trim() },
    });
    await mkdir(dest);
    await run('tar', ['-xf', archive, '-C', dest]);
    const path = join(dest, file);
    if (!(await stat(path).catch(() => null))?.isFile())
      throw new Error(`${file} does not exist at ${ref}. Check the ref or the --config path`);
    // Абсолютный путь может незаметно подставить рабочую копию вместо базы из Git.
    const tree = await realpath(dest);
    if (outside(relative(tree, await realpath(path))))
      throw new Error('Config outside Git snapshot');
    const config: TokenbookConfig = JSON.parse(await readFile(path, 'utf8'));
    for (const patterns of [config.source, ...Object.values(config.themes ?? {})]) {
      for (const pattern of patterns) {
        const name = pattern.replace(/^!+/, '');
        if (isAbsolute(name) || outside(relative(dest, resolve(dirname(path), name))))
          throw new Error(
            'Token source outside Git snapshot: ' + pattern + '. Use --from <path> instead.'
          );
      }
      const files = await glob(patterns, { cwd: dirname(path), absolute: true });
      for (const source of files)
        if (outside(relative(tree, await realpath(source))))
          throw new Error('Token source outside Git snapshot: ' + relative(dest, source));
    }
    return { dir, file: path, sha };
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
