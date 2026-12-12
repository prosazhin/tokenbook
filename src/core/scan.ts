// ─── Токены в коде проекта ───────────────────────────────────────────────────
// Какие токены реально встречаются в коде, какие нет и что написано вручную вместо токена.

import { readFile, stat } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { glob, convertPathToPattern } from 'tinyglobby';
import { formatColor } from './color-format.ts';
import { modelTokens } from './tree.ts';
import { fieldVar, typographyFields } from './usage.ts';
import type { ResolvedConfig, TokenbookModel } from './types.ts';

const EXTENSIONS = 'css,scss,less,html,js,jsx,mjs,ts,tsx,vue,svelte,mdx';
const IGNORE = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/.next/**',
  '**/.tokenbook/**',
  '**/tokenbook-static*/**',
  '**/*.min.*',
];

export interface UsageReport {
  files: number;
  tokens: number;
  /** Токены, которые встречаются в коде напрямую (через CSS-переменную). */
  used: { id: string; uses: number; files: number }[];
  /** Токены, которых нет в коде ни напрямую, ни через другие используемые токены. */
  unused: string[];
  /** Устаревшие токены, которые всё ещё в коде. */
  deprecated: { id: string; files: number }[];
  /** Цвет `#hex` или `px` в коде; `token` — токен с тем же значением, если он есть. */
  hardcoded: { file: string; line: number; value: string; token?: string }[];
}

/**
 * Читает файлы по путям (папки обходятся целиком) и сверяет их с моделью.
 * Использованием считается любое упоминание CSS-переменной токена, кроме её объявления (`--x: …`).
 * `px` попадает в отчёт только если в токенах есть размер с таким значением, иначе слишком шумно.
 */
/** Что стоит перед `#…`, когда это якорь или id, а не цвет. */
export const NOT_A_COLOR =
  /(?:\b(?:href|aria-[\w-]+)\s*[=:]\s*["'`{]*|\b(?:url|querySelector(?:All)?|closest|matches)\(\s*["'`]?)$/i;

export async function scanConfiguredUsage(model: TokenbookModel, config: ResolvedConfig) {
  if (!config.usage?.length || !model.audit.usage) return null;
  return scanUsage(model, { cwd: config.rootDir, paths: config.usage });
}

export async function scanUsage(
  model: TokenbookModel,
  options: { cwd: string; paths: string[] }
): Promise<UsageReport> {
  const tokens = modelTokens(model).map((item) => item.token);
  const byId = new Map(tokens.map((token) => [token.id, token]));

  const byVar = new Map<string, string>();
  const byValue = new Map<string, string>();
  for (const token of tokens) {
    byVar.set(token.cssVar, token.id);
    for (const field of typographyFields(token)) byVar.set(fieldVar(token, field), token.id);
    if (token.type !== 'color' && token.type !== 'dimension') continue;
    for (const mode of Object.values(token.modes)) {
      let css = mode.css.trim().toLowerCase();
      if (token.type === 'color') css = formatColor(css, 'hex');
      if (/^(#[0-9a-f]{6}|#[0-9a-f]{8}|-?\d+(\.\d+)?px)$/.test(css) && !byValue.has(css)) {
        byValue.set(css, token.id);
      }
    }
  }

  const found = new Set<string>();
  for (const path of options.paths) {
    const isFile = await stat(resolve(options.cwd, path)).then((info) => info.isFile());
    const literal = convertPathToPattern(path);
    const pattern = isFile ? literal : `${literal.replace(/\/+$/, '')}/**/*.{${EXTENSIONS}}`;
    for (const file of await glob(pattern, { cwd: options.cwd, absolute: true, ignore: IGNORE })) {
      found.add(file);
    }
  }

  const uses = new Map<string, { uses: number; files: Set<string> }>();
  const hardcoded: UsageReport['hardcoded'] = [];
  const files = [...found];
  for (let start = 0; start < files.length; start += 32) {
    const batch = files.slice(start, start + 32);
    const texts = await Promise.all(batch.map((file) => readFile(file, 'utf8')));
    for (const [offset, file] of batch.entries()) {
      const name = relative(options.cwd, file);
      const code = texts[offset].replace(/\/\*[\s\S]*?\*\//g, (comment) =>
        comment.replace(/[^\n]/g, ' ')
      );
      for (const [index, line] of code.split('\n').entries()) {
        for (const match of line.matchAll(/--[\w\u0080-\u{10ffff}-]+/gu)) {
          const id = byVar.get(match[0]);
          if (!id || /^\s*:/.test(line.slice(match.index + match[0].length))) continue;
          const entry = uses.get(id) ?? { uses: 0, files: new Set<string>() };
          entry.uses += 1;
          entry.files.add(file);
          uses.set(id, entry);
        }

        if (/^\s*(\/\/|\/\*)/.test(line)) continue;
        for (const match of line.matchAll(
          /(?<![\w&/])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi
        )) {
          // Якорь ссылки (`href="#add"`, `url(#fade)`) — не цвет, хотя и похож на hex.
          if (NOT_A_COLOR.test(line.slice(0, match.index))) continue;
          let value = match[0].toLowerCase();
          if (value.length <= 5) value = `#${[...value.slice(1)].map((c) => c + c).join('')}`;
          hardcoded.push({
            file: name,
            line: index + 1,
            value: match[0],
            token: byValue.get(value),
          });
        }
        for (const match of line.matchAll(/(?<![\w.-])([+-]?(?:\d*\.)?\d+)px\b/gi)) {
          const token = byValue.get(`${Number(match[1])}px`);
          if (token && Number(match[1]) !== 0) {
            hardcoded.push({ file: name, line: index + 1, value: match[0], token });
          }
        }
      }
    }
  }

  // Палитра, на которую ссылается используемый токен, тоже используется.
  const used = new Set(uses.keys());
  for (const id of used) {
    for (const ref of byId.get(id)?.references ?? []) used.add(ref);
  }

  return {
    files: found.size,
    tokens: tokens.length,
    used: [...uses]
      .map(([id, entry]) => ({ id, uses: entry.uses, files: entry.files.size }))
      .sort((a, b) => b.uses - a.uses),
    unused: tokens.filter((token) => !used.has(token.id)).map((token) => token.id),
    deprecated: [...uses]
      .filter(([id]) => byId.get(id)?.deprecated)
      .map(([id, entry]) => ({ id, files: entry.files.size })),
    hardcoded,
  };
}

export function formatUsageReport(report: UsageReport, limit = 30): string {
  const lines = [
    `${report.files} files scanned, ${report.tokens - report.unused.length} of ${report.tokens} tokens in use` +
      ` (${report.used.length} directly, the rest through other tokens)`,
    '',
  ];
  const more = (n: number) => (n > limit ? [`  … +${n - limit} more (see --json)`] : []);

  if (report.deprecated.length > 0) {
    lines.push('Deprecated tokens still in code');
    for (const item of report.deprecated) {
      lines.push(`  ⚠ ${item.id}  in ${item.files} file${item.files === 1 ? '' : 's'}`);
    }
    lines.push('');
  }

  if (report.hardcoded.length > 0) {
    lines.push(`Hardcoded values (${report.hardcoded.length})`);
    for (const item of report.hardcoded.slice(0, limit)) {
      lines.push(
        `  ${item.file}:${item.line}  ${item.value}${item.token ? `  → ${item.token}` : ''}`
      );
    }
    lines.push(...more(report.hardcoded.length), '');
  }

  if (report.unused.length > 0) {
    lines.push(`Unused tokens (${report.unused.length})`);
    for (const id of report.unused.slice(0, limit)) lines.push(`  ${id}`);
    lines.push(...more(report.unused.length));
  }
  return lines.join('\n').trimEnd();
}
