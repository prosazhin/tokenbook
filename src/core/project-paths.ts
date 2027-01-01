import { isAbsolute, relative, resolve, sep } from 'node:path';

export const relativePath = (rootDir: string, file: string) =>
  relative(rootDir, file).split(sep).join('/');

/** Путь выходит выше папки: `..`, `../x` — но не папка `..ai` внутри. */
export const outside = (rel: string) =>
  rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);

/** Путь из настроек → файл внутри папки конфига; выше неё и абсолютные пути не пишем. */
export const insideRoot = (rootDir: string, path: string) => {
  const file = resolve(rootDir, path);
  const rel = relative(rootDir, file);
  if (isAbsolute(path) || rel === '' || outside(rel)) {
    throw new Error(`The path must be inside the config folder: ${path}`);
  }
  return file;
};

export function isLocalPreview(page: { title: string; url: string }) {
  if (
    typeof page?.title !== 'string' ||
    !page.title.trim() ||
    typeof page.url !== 'string' ||
    !URL.canParse(page.url)
  )
    return false;
  const url = new URL(page.url);
  return (
    ['http:', 'https:'].includes(url.protocol) &&
    !url.username &&
    !url.password &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  );
}
