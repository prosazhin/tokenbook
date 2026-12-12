import { createHash, randomUUID } from 'node:crypto';
import {
  accessSync,
  constants,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';

function sitePublication(out) {
  const parent = dirname(out);
  const hash = createHash('sha256').update(basename(out)).digest('hex').slice(0, 20);
  const staging = join(parent, `.tokenbook-publish-${hash}`);
  return {
    staging,
    next: join(staging, 'next'),
    previous: join(staging, 'previous'),
    cleanup: staging + '-cleanup',
  };
}

function cleanSitePublications(cleanup) {
  const parent = dirname(cleanup);
  const name = basename(cleanup);
  try {
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const retired =
        entry.name.startsWith(`${name}-`) &&
        /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(entry.name.slice(name.length + 1));
      if (entry.name !== name && !retired) continue;
      try {
        rmSync(join(parent, entry.name), { recursive: true, force: true });
      } catch (error) {
        console.warn(`[tokenbook] Could not clean up publication files: ${error.message}`);
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.warn(`[tokenbook] Could not clean up publication files: ${error.message}`);
    }
  }
}

function recoverSitePublication(out, { staging, next, previous, cleanup }, shown) {
  const journal = lstatSync(staging, { throwIfNoEntry: false });
  if (journal) {
    if (!journal.isDirectory()) throw new Error(`Invalid publication directory: ${shown(staging)}`);
    const marker = join(staging, 'tokenbook-site');
    if (!existsSync(marker) && readdirSync(staging).length) {
      throw new Error(`Unrecognized publication directory: ${shown(staging)}`);
    }
    if (lstatSync(previous, { throwIfNoEntry: false })) {
      if (!lstatSync(out, { throwIfNoEntry: false })) renameSync(previous, out);
      else if (existsSync(next)) {
        throw new Error(`${out} appeared during publication. Previous site: ${shown(previous)}`);
      }
    }
    // У каждой завершённой публикации своя папка, чтобы освободить место для следующей сборки.
    try {
      renameSync(staging, `${cleanup}-${randomUUID()}`);
    } catch (error) {
      console.warn(`[tokenbook] Could not clean up publication files: ${error.message}`);
    }
  }
  cleanSitePublications(cleanup);
}

const SITE_MARKER = 'tokenbook static site\n';

function* siteEntries(root) {
  // Рекурсивный readdirSync в Node.js 22 заходит в симлинки на каталоги.
  const dirs = [root];
  for (const dir of dirs) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      yield entry;
      if (entry.isDirectory()) dirs.push(join(dir, entry.name));
    }
  }
}

function contextCopies(out) {
  const marker = join(out, '.tokenbook-context');
  if (!lstatSync(marker, { throwIfNoEntry: false })?.isFile()) return null;
  const data = readFileSync(marker, 'utf8');
  if (!data.startsWith('tokenbook context\n')) return null;
  try {
    const hashes = JSON.parse(data.slice('tokenbook context\n'.length));
    return hashes &&
      typeof hashes === 'object' &&
      !Array.isArray(hashes) &&
      (Object.keys(hashes).length ||
        lstatSync(join(out, '.tokenbook-site'), { throwIfNoEntry: false })?.isFile()) &&
      Object.values(hashes).every((hash) => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash))
      ? hashes
      : null;
  } catch {
    return null;
  }
}

export function canPublishSite(out) {
  const info = lstatSync(out, { throwIfNoEntry: false });
  if (!info) return true;
  if (!info.isDirectory()) return false;
  if (!readdirSync(out).length) return true;
  if (!lstatSync(join(out, '_next'), { throwIfNoEntry: false })?.isDirectory()) {
    return (
      !lstatSync(join(out, '.tokenbook-site'), { throwIfNoEntry: false }) &&
      !lstatSync(join(out, '_next'), { throwIfNoEntry: false }) &&
      Boolean(contextCopies(out))
    );
  }
  const marker = join(out, '.tokenbook-site');
  if (lstatSync(marker, { throwIfNoEntry: false })?.isFile()) {
    return readFileSync(marker, 'utf8').startsWith(SITE_MARKER);
  }
  // Сборки до появления метки можно обновить по признакам страницы Tokenbook.
  const index = join(out, 'index.html');
  if (!lstatSync(index, { throwIfNoEntry: false })?.isFile()) return false;
  const html = readFileSync(index, 'utf8');
  return (
    html.includes('class="tb-root"') && html.includes('https://github.com/prosazhin/tokenbook')
  );
}

async function withSitePublication(out, { configPath, shown, allowReadOnly = false }, publish) {
  const transaction = sitePublication(out);
  if (!publish && !lstatSync(transaction.staging, { throwIfNoEntry: false })) {
    cleanSitePublications(transaction.cleanup);
    return;
  }
  const { withProjectLock } = await import('../dist/core/project-lock.js');
  const roots = [realpathSync(dirname(out))];
  if (publish) {
    const project = realpathSync(dirname(configPath));
    if (project !== roots[0]) {
      const state = join(project, '.tokenbook');
      try {
        accessSync(existsSync(state) ? state : project, constants.W_OK);
        roots.push(project);
      } catch (error) {
        // Tokenbook не может начать запись в проект только для чтения.
        if (!['EACCES', 'EPERM', 'EROFS'].includes(error.code)) throw error;
      }
    }
  }
  // Две сборки могут использовать папку проекта друг друга как родителя результата.
  roots.sort();
  let locked = false;
  const run = async () => {
    locked = true;
    recoverSitePublication(out, transaction, shown);
    if (!publish) return;
    try {
      publish(transaction);
    } catch (error) {
      try {
        recoverSitePublication(out, transaction, shown);
      } catch (recovery) {
        throw new Error(`${error.message}. ${recovery.message}`, { cause: error });
      }
      throw error;
    }
    recoverSitePublication(out, transaction, shown);
  };
  try {
    await withProjectLock(roots[0], () => (roots[1] ? withProjectLock(roots[1], run) : run()));
  } catch (error) {
    if (
      locked ||
      !allowReadOnly ||
      !['EACCES', 'EPERM', 'EROFS'].includes(error.code) ||
      !lstatSync(transaction.staging, { throwIfNoEntry: false })?.isDirectory() ||
      !lstatSync(join(transaction.staging, 'tokenbook-site'), {
        throwIfNoEntry: false,
      })?.isFile() ||
      lstatSync(transaction.next, { throwIfNoEntry: false }) ||
      !lstatSync(join(out, '.tokenbook-site'), { throwIfNoEntry: false })?.isFile() ||
      !canPublishSite(out)
    ) {
      throw error;
    }
    console.warn(`[tokenbook] Could not clean up publication files: ${error.message}`);
  }
}

export function recoverSite(outDir, { shown, allowReadOnly }) {
  return withSitePublication(outDir, { shown, allowReadOnly });
}

export function publishSite(
  outDir,
  { configPath, exportDir, shown, verifyCurrentOutput, contextFiles }
) {
  return withSitePublication(outDir, { configPath, shown }, ({ staging, next, previous }) => {
    mkdirSync(staging, { mode: 0o700 });
    writeFileSync(join(staging, 'tokenbook-site'), '', { flag: 'wx' });
    // Сегменты `__next.*.txt` нужны предзагрузке. Ссылки сайта используют `index.txt`.
    cpSync(exportDir, next, {
      recursive: true,
      filter: (source) => !/^__next\..*\.txt$/.test(basename(source)),
    });
    const generated = [...siteEntries(next)]
      .filter((entry) => !entry.isDirectory())
      .map((entry) => relative(next, join(entry.parentPath, entry.name)).split(sep).join('/'))
      .sort();
    writeFileSync(join(next, '.tokenbook-site'), SITE_MARKER + JSON.stringify(generated) + '\n', {
      flag: 'wx',
    });
    const context = contextFiles.filter((name) => generated.includes(name));
    if (context.length) {
      writeFileSync(
        join(next, '.tokenbook-context'),
        'tokenbook context\n' +
          JSON.stringify(
            Object.fromEntries(
              context.map((name) => [
                name,
                createHash('sha256')
                  .update(readFileSync(join(next, name)))
                  .digest('hex'),
              ])
            )
          ),
        { flag: 'wx' }
      );
    }
    if (!canPublishSite(outDir)) {
      throw new Error(
        `${shown(outDir)} changed during the build. Choose a dedicated output folder`
      );
    }
    let checkedConfig;
    if (lstatSync(outDir, { throwIfNoEntry: false })) {
      const marker = join(outDir, '.tokenbook-site');
      const manifest = lstatSync(marker, { throwIfNoEntry: false })?.isFile()
        ? readFileSync(marker, 'utf8').slice(SITE_MARKER.length).trim()
        : '';
      const paths = manifest ? JSON.parse(manifest) : undefined;
      if (manifest && (!Array.isArray(paths) || paths.some((path) => typeof path !== 'string'))) {
        throw new Error(
          `Invalid Tokenbook build manifest: ${shown(join(outDir, '.tokenbook-site'))}`
        );
      }
      const copies = contextCopies(outDir);
      // До первой сборки в папке нет страниц Next, даже если там есть свой index.html.
      const owned =
        paths || (copies && !existsSync(join(outDir, '_next'))) ? new Set(paths) : undefined;
      const entries = [...siteEntries(outDir)];
      const copied = new Map();
      for (const entry of entries) {
        if (entry.isDirectory()) continue;
        const source = join(entry.parentPath, entry.name);
        const path = relative(outDir, source).split(sep).join('/');
        if (path === '.tokenbook-site' || (copies && path === '.tokenbook-context')) continue;
        if (copies && contextFiles.includes(path) && copies[path] && entry.isFile()) {
          const before = lstatSync(source, { bigint: true });
          if (createHash('sha256').update(readFileSync(source)).digest('hex') === copies[path]) {
            copied.set(path, before);
            continue;
          }
          // Изменённую копию переносим как ручной файл, если сборка больше её не создаёт.
        }
        // У старых сборок узнаём служебные пути и страницы Next. Файлы контекста без списка сохраняем.
        const generatedBefore = owned
          ? owned.has(path)
          : path.startsWith('_next/') ||
            /^tokenbook-search\/[^/]+\.json$/.test(path) ||
            /^tokenbook-cards\/[^/]+\/\d+-[a-f0-9]{20}\.json$/.test(path) ||
            [
              'index.html',
              'index.txt',
              '404.html',
              '404/index.html',
              '_not-found/index.html',
              '_not-found/index.txt',
            ].includes(path) ||
            (['index.html', 'index.txt'].includes(entry.name) &&
              lstatSync(join(entry.parentPath, 'index.html'), {
                throwIfNoEntry: false,
              })?.isFile() &&
              lstatSync(join(entry.parentPath, 'index.txt'), {
                throwIfNoEntry: false,
              })?.isFile() &&
              /class="tb-root"|NEXT_REDIRECT;replace;[^;]*\/audit\/?#check-/.test(
                readFileSync(join(entry.parentPath, 'index.html'), 'utf8')
              ));
        // У старых сборок без контрольных сумм ориентируемся на список путей.
        if (entry.isFile() && generatedBefore && (!copies || !contextFiles.includes(path)))
          continue;
        const destination = join(next, path);
        const info = lstatSync(source, { bigint: true });
        const generatedFile = lstatSync(destination, { bigint: true, throwIfNoEntry: false });
        if (generatedFile) {
          if (
            !copies?.[path] &&
            contextFiles.includes(path) &&
            info.isFile() &&
            generatedFile.isFile() &&
            info.size === generatedFile.size &&
            readFileSync(source).equals(readFileSync(destination))
          ) {
            copied.set(path, info);
            continue;
          }
          throw new Error(`The build would overwrite a manual file: ${shown(join(outDir, path))}`);
        }
        mkdirSync(dirname(destination), { recursive: true });
        copied.set(path, info);
        if (info.isSymbolicLink()) {
          const type =
            process.platform === 'win32' &&
            statSync(source, { throwIfNoEntry: false })?.isDirectory()
              ? 'dir'
              : 'file';
          symlinkSync(readlinkSync(source), destination, type);
        } else {
          cpSync(source, destination, {
            force: false,
            errorOnExist: true,
            preserveTimestamps: true,
          });
        }
      }
      checkedConfig = verifyCurrentOutput();
      renameSync(outDir, previous);
      const current = new Set(
        [...siteEntries(previous)].map((entry) =>
          relative(previous, join(entry.parentPath, entry.name))
        )
      );
      if (
        entries.length !== current.size ||
        entries.some(
          (entry) => !current.has(relative(outDir, join(entry.parentPath, entry.name)))
        ) ||
        [...copied].some(([path, before]) => {
          const after = lstatSync(join(previous, path), { bigint: true, throwIfNoEntry: false });
          return (
            !after ||
            before.dev !== after.dev ||
            before.ino !== after.ino ||
            before.mtimeNs !== after.mtimeNs ||
            before.ctimeNs !== after.ctimeNs
          );
        })
      ) {
        throw new Error(
          `${shown(outDir)} changed while copying manual files. Try the build again.`
        );
      }
    }
    checkedConfig ??= verifyCurrentOutput();
    if (checkedConfig !== readFileSync(configPath, 'utf8')) {
      throw new Error('The configuration changed during publication. Run the build again.');
    }
    renameSync(next, outDir);
  });
}
