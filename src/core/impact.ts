import { relative, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { compareAudit } from './impact-audit.ts';
import { scanUsage } from './scan.ts';
import { modelTokens } from './tree.ts';
import type { ResolvedConfig, TokenbookModel, TokenDiff, TokenModel } from './types.ts';

function snapshot(tokens: Map<string, TokenModel>, id: string, mode: string) {
  const token = tokens.get(id);
  if (!token || !Object.hasOwn(token.modes, mode)) return null;
  const value = token.modes[mode];
  // По одному пути к каждой зависимости, даже если несколько полей ссылаются на неё.
  const paths: string[][] = [];
  const seen = new Set([id]);
  const queue = [[id]];
  for (const path of queue) {
    const current = tokens.get(path.at(-1)!)?.modes[mode];
    const refs = current?.references ?? current?.aliases.slice(0, 1) ?? [];
    let extended = false;
    for (const ref of refs) {
      if (seen.has(ref) || !tokens.has(ref)) continue;
      seen.add(ref);
      queue.push([...path, ref]);
      extended = true;
    }
    if (!extended && path.length > 1) paths.push(path);
  }
  return { type: value.type ?? token.type, css: value.css, fields: value.fields, paths };
}

export async function buildImpact(
  from: TokenbookModel,
  to: TokenbookModel,
  diff: TokenDiff,
  config: ResolvedConfig,
  base: ResolvedConfig = config
) {
  const before = new Map(modelTokens(from).map(({ token }) => [token.id, token]));
  const after = new Map(modelTokens(to).map(({ token }) => [token.id, token]));
  const ids = [...diff.added, ...diff.removed, ...diff.changed].map((item) => item.id).sort();
  const modes = [...new Set([...to.modes, ...from.modes])];
  const changes = [];
  const affected = new Set<string>();
  const unchanged = [];
  for (const mode of modes) {
    const changedInMode = new Set<string>();
    const start = changes.length;
    for (const id of ids) {
      const old = before.get(id);
      const next = after.get(id);
      const a = snapshot(before, id, mode);
      const b = snapshot(after, id, mode);
      if (!a && !b) continue;
      const direct =
        old?.modes[mode]?.definitionHash !== next?.modes[mode]?.definitionHash ||
        a?.type !== b?.type;
      const valueChanged =
        !a ||
        !b ||
        a.css !== b.css ||
        !isDeepStrictEqual(old?.modes[mode]?.value, next?.modes[mode]?.value);
      if (!direct && !valueChanged) {
        if (b?.paths.length) unchanged.push({ id, mode, css: b.css, paths: b.paths });
        continue;
      }
      let kind = direct ? 'direct' : 'indirect';
      if (!old || !next) kind = old ? 'removed' : 'added';
      else if (!a || !b) kind = a ? 'mode-removed' : 'mode-added';
      else if (!valueChanged) kind = 'definition-only';
      if (valueChanged) {
        affected.add(id);
        changedInMode.add(id);
      }
      changes.push({ id, mode, kind, valueChanged, before: a, after: b });
    }
    // У составного токена могли измениться только отдельные поля.
    for (const change of changes.slice(start)) {
      if (change.kind !== 'indirect') continue;
      for (const side of [change.before, change.after]) {
        if (!side) continue;
        side.paths = side.paths
          .map((path) => {
            const end = path.findIndex((ref) => !changedInMode.has(ref));
            return end === -1 ? path : path.slice(0, end);
          })
          .filter((path) => path.length > 1);
      }
    }
  }
  const paths = config.usage ?? [];
  const cwd = config.rootDir;
  const locations: { id: string; variable: string; file: string; line: number }[] = [];
  const unavailable: string[] = [];
  const exclude = [
    config.output ?? 'tokenbook-static',
    ...to.generate.flatMap((item) => (item.path ? [item.path] : [])),
  ].map((path) => resolve(cwd, path));
  const scan = paths.length
    ? await scanUsage(
        to,
        { cwd, paths },
        {
          previous: from,
          prefixes: config.usagePrefixes,
          previousPrefixes: base.usagePrefixes,
          ids: affected,
          exclude,
          locations,
          unavailable,
        }
      )
    : null;
  const usage = {
    status: !scan ? 'skipped' : unavailable.length ? 'partial' : 'complete',
    paths: paths.map((path) => relative(cwd, resolve(cwd, path)) || '.'),
    unavailable: unavailable.sort(),
    scanned: scan?.files ?? 0,
    locations,
    literals: scan?.hardcoded.map(({ file, line, value }) => ({ file, line, value })) ?? [],
  };
  const audit = compareAudit(from, to);
  return {
    format: 1,
    kind: 'impact',
    summary: {
      tokens: affected.size,
      pairs: changes.filter((c) => c.valueChanged).length,
      files: new Set(locations.map((item) => item.file)).size,
      newWarnings: audit.findings.filter((f) => f.after?.level === 'warning' && f.status === 'new')
        .length,
    },
    themes: { before: from.modes, after: to.modes },
    changes,
    unchanged: unchanged.filter((item) => affected.has(item.id)),
    usage,
    audit,
  };
}

type Impact = Awaited<ReturnType<typeof buildImpact>>;

export function formatImpactMarkdown(
  report: Impact & { git?: { base: string; head: string | null; dirty: boolean | null } }
) {
  const { summary, changes, usage, audit } = report;
  const code = (text: string) => {
    const value = text.replace(/[\r\n]/g, ' ').replaceAll('|', '\\|');
    if (!value.includes('`')) return '`' + value + '`';
    const fence = '`'.repeat(1 + (value.match(/`/g)?.length ?? 0));
    return fence + ' ' + value + ' ' + fence;
  };
  const contrastNotes = audit.findings.filter(
    (item) =>
      item.status === 'new' &&
      item.after?.level === 'info' &&
      (item.check === 'text' || item.check === 'nonText')
  );
  const lines = [
    '# Token impact',
    '',
    `- Affected tokens: ${summary.tokens}`,
    `- Token/theme pairs: ${summary.pairs}`,
    `- Files with references: ${summary.files}`,
    `- New warnings: ${summary.newWarnings}`,
    ...(contrastNotes.length
      ? [`- New contrast advisories: ${contrastNotes.length} (see Token audit)`]
      : []),
    ...(summary.tokens && usage.status === 'complete' && !usage.locations.length
      ? [
          usage.scanned
            ? '- No references found. If you expected matches, check `usage` and `usagePrefixes`.'
            : '- No files scanned. Check the paths in `usage` and the file extensions.',
        ]
      : []),
    '',
    ...(report.git
      ? [
          'Git base ' +
            code(report.git.base) +
            ' → HEAD ' +
            code(report.git.head ?? 'unknown') +
            (report.git.dirty === null
              ? ' (working tree status unknown)'
              : report.git.dirty
                ? ' + local changes'
                : ''),
          '',
        ]
      : []),
    'Themes: ' +
      (isDeepStrictEqual(report.themes.before, report.themes.after)
        ? code(report.themes.after.join(', '))
        : code(report.themes.before.join(', ')) + ' → ' + code(report.themes.after.join(', '))),
  ];
  if (!changes.length) lines.push('', 'No value or definition changes.');
  let mode;
  for (const change of changes) {
    if (change.mode !== mode) {
      mode = change.mode;
      lines.push(
        '',
        '## ' + code(mode),
        '',
        '| Token | Change | Before | After | References |',
        '| --- | --- | --- | --- | --- |'
      );
    }
    const show = (v: typeof change.before) =>
      v
        ? [
            code(v.css) +
              (change.before?.type !== change.after?.type ? ' (' + code(v.type) + ')' : ''),
            ...(v.fields ? [code(JSON.stringify(v.fields))] : []),
          ].join('<br>')
        : '—';
    const previous = change.before?.paths.map((path) => code(path.join(' ← '))).join('<br>') || '—';
    const current = change.after?.paths.map((path) => code(path.join(' ← '))).join('<br>') || '—';
    const refs = previous === current ? current : previous + ' → ' + current;
    lines.push(
      `| ${code(change.id)} | ${change.kind} | ${show(change.before)} | ${show(change.after)} | ${refs} |`
    );
  }
  if (report.unchanged.length) lines.push('', '## Unchanged in other themes', '');
  for (const item of report.unchanged)
    lines.push(
      '- ' +
        code(item.mode) +
        ' ' +
        item.paths.map((path) => code(path.join(' ← '))).join(', ') +
        ' = ' +
        code(item.css)
    );
  lines.push(
    '',
    '## Usage in current code',
    '',
    usage.status === 'skipped'
      ? 'Not scanned. Set usage in the current config.'
      : `Files scanned: ${usage.scanned} (${usage.status})\n\n${usage.paths.map(code).join(', ')}`,
    ''
  );
  for (const path of usage.unavailable) lines.push('- Unavailable ' + code(path));
  if (usage.scanned && !usage.locations.length) lines.push('No references in scanned files.');
  const references = Map.groupBy(usage.locations, ({ id, variable, file, line }) =>
    JSON.stringify([id, variable, file, line])
  );
  for (const group of references.values()) {
    const { id, variable, file, line } = group[0];
    lines.push(
      `- ${code(id)} uses ${code(variable)} in ${code(file + ':' + line)}` +
        (group.length > 1 ? ' × ' + group.length : '')
    );
  }
  if (usage.literals.length) lines.push('', '### Matching literals (no proven dependency)', '');
  for (const item of usage.literals)
    lines.push('- ' + code(item.value) + ' in ' + code(item.file + ':' + item.line));
  lines.push('', '## Token audit');
  if (audit.settingsChanged) lines.push('', 'Audit settings changed. Coverage differs.');
  if (!audit.findings.length) lines.push('', 'No findings in the compared checks.');
  for (const status of ['new', 'existing', 'resolved', 'uncompared']) {
    const items = audit.findings.filter((item) => item.status === status);
    if (!items.length) continue;
    lines.push('', '### ' + status + ' (' + items.length + ')', '');
    items.sort(
      (a, b) => Number(b.after?.level === 'warning') - Number(a.after?.level === 'warning')
    );
    let collapsed = false;
    for (const item of items) {
      if (status === 'existing' && item.after?.level === 'info' && !collapsed) {
        lines.push('', '<details><summary>Existing advisory findings</summary>', '');
        collapsed = true;
      }
      const measure = (v: typeof item.before) =>
        v ? v.level + (v.value === undefined ? '' : ' ' + Number(v.value.toFixed(2))) : '—';
      lines.push(
        '- ' +
          [item.kind, item.mode, ...item.tokens, item.state]
            .filter((v): v is string => !!v)
            .map(code)
            .join(', ') +
          ' ' +
          measure(item.before) +
          ' → ' +
          measure(item.after)
      );
    }
    if (collapsed) lines.push('', '</details>');
  }
  return lines.join('\n') + '\n';
}
