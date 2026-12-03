// Название и логотип над меню: картинка из файла рядом с конфигом превращается в data-URI,
// поэтому её не нужно отдавать отдельным файлом ни в dev, ни в статичной сборке.

import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, resolve } from 'node:path';
import type { BrandModel, ResolvedConfig } from './types.ts';

export const LOGO_TYPES: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

/** Больше — не логотип, а ошибка: в каждую страницу сайта он попадёт целиком. */
export const LOGO_MAX_BYTES = 200 * 1024;

/** Адрес или путь к картинке → то, что можно вставить в `<img src>`. Нет файла или тип не картинка — `undefined`. */
async function logoSource(value: string | undefined, rootDir: string) {
  const logo = value?.trim();
  if (!logo) return undefined;
  if (/^(https?:\/\/|data:image\/)/.test(logo)) return logo;
  const type = LOGO_TYPES[extname(logo).toLowerCase()];
  if (!type) return undefined;
  try {
    const bytes = await readFile(isAbsolute(logo) ? logo : resolve(rootDir, logo));
    if (bytes.length > LOGO_MAX_BYTES) return undefined;
    return `data:${type};base64,${bytes.toString('base64')}`;
  } catch {
    return undefined;
  }
}

export async function loadBrand(config: ResolvedConfig): Promise<BrandModel> {
  const brand = config.brand ?? {};
  return {
    name: brand.name?.trim() || config.title || 'Tokenbook',
    logo: await logoSource(brand.logo, config.rootDir),
    logoDark: await logoSource(brand.logoDark, config.rootDir),
  };
}
