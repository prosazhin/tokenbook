// Свои языки интерфейса: файлы переводов рядом с конфигом (`translations` в конфиге).
// Файл — плоский JSON «ключ → текст», ключи те же, что в шаблоне; непереведённое остаётся английским.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { auditEnglish } from '../i18n-audit.ts';
import { cleanTranslations, translationTemplate } from '../i18n-custom.ts';
import { BUILT_IN_LOCALES as BUILT_IN, BUNDLED_LOCALES } from '../i18n-locales.ts';
import bundled from '../locales/index.ts';
import { editEnglish } from '../i18n-edit.ts';
import { contextEnglish, siteEnglish } from '../i18n.ts';
import { uiEnglish } from '../i18n-ui.ts';
import type { BuiltInLocale, ResolvedConfig } from './types.ts';

export const BUILT_IN_LOCALES: BuiltInLocale[] = [...BUILT_IN];

/** Код языка: `de`, `pt-BR`; встроенные `ru` и `en` свои переводы иметь не могут. */
export const LOCALE_CODE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** Все строки английского интерфейса: ключ → текст. По нему переводят и проверяют файлы. */
export const localeTemplate = () =>
  translationTemplate({
    site: siteEnglish,
    ui: uiEnglish,
    audit: auditEnglish,
    edit: editEnglish,
    context: contextEnglish,
  });

/** Код нового языка или ошибка с пояснением. */
export function checkLocaleCode(code: string, taken: string[] = []) {
  if (!LOCALE_CODE.test(code)) {
    throw new Error(`Not a language code: "${code}" (examples: de, fr, pt-BR)`);
  }
  if ((BUILT_IN_LOCALES as string[]).includes(code)) {
    throw new Error(`"${code}" is already built in`);
  }
  if (taken.includes(code)) throw new Error(`Language "${code}" already exists`);
  return code;
}

/** Файл переводов → набор строк. Нет файла или это не JSON — ошибка с путём. */
export async function readTranslation(file: string, template = localeTemplate()) {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read the translation ${file}: ${(error as Error).message}`);
  }
  return cleanTranslations(raw, template);
}

/** Строки языка выбранного проекта. Его файл имеет приоритет перед переводом из пакета. */
export async function loadTranslations({ locale, translations, rootDir }: ResolvedConfig) {
  if (!LOCALE_CODE.test(locale) || (BUILT_IN_LOCALES as string[]).includes(locale)) return;
  const path = translations?.[locale];
  if (path !== undefined) {
    try {
      return await readTranslation(isAbsolute(path) ? path : resolve(rootDir, path));
    } catch {
      // `tokenbook check` сообщает об ошибке файла. Для сайта остаётся перевод пакета или английский.
    }
  }
  return Object.hasOwn(bundled, locale) ? bundled[locale] : undefined;
}

/** Языки, которые можно включить: встроенные, готовые из пакета и свои из конфига. */
export const knownLocales = (config: { translations?: Record<string, string> }) => [
  ...new Set([
    ...BUILT_IN_LOCALES,
    ...(BUNDLED_LOCALES as readonly string[]),
    ...Object.keys(config.translations ?? {}),
  ]),
];

/** Языки сайта, пока в конфиге нет списка `locales`: встроенные и свои. Готовые из пакета включаются вручную. */
export const defaultLocales = (config: { translations?: Record<string, string> }) => [
  ...new Set([...BUILT_IN_LOCALES, ...Object.keys(config.translations ?? {})]),
];

/** Сколько строк шаблона переведено в файле. */
export const coverage = (translation: Record<string, string>, template = localeTemplate()) => ({
  done: Object.keys(translation).length,
  total: Object.keys(template).length,
});

/** Записывает файл переводов рядом с конфигом (создаёт папку) и возвращает путь от папки конфига. */
export async function writeTranslation(
  rootDir: string,
  code: string,
  translation: Record<string, string>,
  path = `locales/${code}.json`
) {
  const file = resolve(rootDir, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(translation, null, 2)}\n`);
  return path;
}
