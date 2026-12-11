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
