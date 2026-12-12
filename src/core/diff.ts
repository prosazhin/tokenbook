// Журнал изменений: что добавилось, удалилось и поменялось между двумя версиями токенов.

import { isDeepStrictEqual } from 'node:util';
import { modelTokens } from './tree.ts';
import type {
  ChangedToken,
  DiffChange,
  DiffToken,
  DiffValue,
  TokenbookModel,
  TokenDiff,
  TokenModel,
} from './types.ts';

export type { ChangedToken, DiffChange, DiffToken, DiffValue, TokenDiff } from './types.ts';

const values = (token: TokenModel): Record<string, DiffValue> =>
  Object.fromEntries(
    Object.entries(token.modes).map(([mode, value]) => [
      mode,
      value.aliases[0] ? { css: value.css, ref: value.aliases[0] } : { css: value.css },
    ])
  );

const toDiffToken = (token: TokenModel): DiffToken => ({
  id: token.id,
  type: token.type,
  cssVar: token.cssVar,
  values: values(token),
  ...(token.deprecated ? { deprecated: token.deprecated } : {}),
});

const same = (a?: DiffValue, b?: DiffValue) => a?.css === b?.css && a?.ref === b?.ref;

/** Сравнивает две модели по id токенов. Порядок — как в новой версии (удалённые — как в старой). */
export function diffModels(
  from: TokenbookModel,
  to: TokenbookModel,
  labels: { from?: string; to?: string; name?: string; date?: string } = {}
): TokenDiff {
  const before = new Map(modelTokens(from).map(({ token }) => [token.id, token]));
  const after = new Map(modelTokens(to).map(({ token }) => [token.id, token]));
  const diff: TokenDiff = {
    format: 1,
    ...(labels.name ? { name: labels.name } : {}),
    ...(labels.date ? { date: labels.date } : {}),
    from: { title: from.title, label: labels.from, count: before.size },
    to: { title: to.title, label: labels.to, count: after.size },
    added: [],
    removed: [],
    changed: [],
  };

  for (const [id, token] of after) {
    const old = before.get(id);
    if (!old) {
      diff.added.push(toDiffToken(token));
      continue;
    }
    const oldValues = values(old);
    const newValues = values(token);
    const modes = [...new Set([...Object.keys(newValues), ...Object.keys(oldValues)])];
    const type =
      old.type !== token.type &&
      modes.length > 0 &&
      modes.every(
        (mode) =>
          Object.hasOwn(old.modes, mode) &&
          Object.hasOwn(token.modes, mode) &&
          (old.modes[mode].type ?? old.type) === old.type &&
          (token.modes[mode].type ?? token.type) === token.type
      )
        ? { before: old.type, after: token.type }
        : undefined;
    const changes: DiffChange[] = [];
    for (const mode of modes) {
      const before = Object.hasOwn(oldValues, mode) ? oldValues[mode] : undefined;
      const after = Object.hasOwn(newValues, mode) ? newValues[mode] : undefined;
      const oldMode = Object.hasOwn(old.modes, mode) ? old.modes[mode] : undefined;
      const newMode = Object.hasOwn(token.modes, mode) ? token.modes[mode] : undefined;
      const oldType = oldMode?.type ?? old.type;
      const newType = newMode?.type ?? token.type;
      const modeType =
        before &&
        after &&
        oldType !== newType &&
        (oldType !== type?.before || newType !== type?.after)
          ? { before: oldType, after: newType }
          : undefined;
      const shownChanged = !same(before, after);
      const definitionChanged =
        !shownChanged &&
        oldMode?.definitionHash &&
        newMode?.definitionHash &&
        oldMode.definitionHash !== newMode.definitionHash;
      const resolvedValueChanged =
        !shownChanged &&
        !definitionChanged &&
        oldMode &&
        newMode &&
        !isDeepStrictEqual(oldMode.value, newMode.value);
      if (shownChanged || modeType || definitionChanged || resolvedValueChanged) {
        changes.push({
          mode,
          before,
          after,
          ...(modeType ? { type: modeType } : {}),
          ...(definitionChanged ? { definitionChanged: true } : {}),
          ...(resolvedValueChanged ? { resolvedValueChanged: true } : {}),
        });
      }
    }
    const deprecated =
      (old.deprecated ?? false) !== (token.deprecated ?? false)
        ? { before: old.deprecated ?? false, after: token.deprecated ?? false }
        : undefined;
    const description =
      old.description !== token.description
        ? { before: old.description ?? null, after: token.description ?? null }
        : undefined;
    if (changes.length > 0 || type || deprecated || description) {
      const change: ChangedToken = { id, cssVar: token.cssVar, changes };
      if (type) change.type = type;
      if (deprecated) change.deprecated = deprecated;
      if (description) change.description = description;
      diff.changed.push(change);
    }
  }
  for (const [id, token] of before) {
    if (!after.has(id)) diff.removed.push(toDiffToken(token));
  }
  return diff;
}

// ─── Markdown ────────────────────────────────────────────────────────────────

const cell = (value: string) => value.replace(/\|/g, '\\|').replace(/\r\n?|\n/g, ' ');
const show = (value?: DiffValue) =>
  value ? `\`${cell(value.css)}\`${value.ref ? ` ← ${cell(value.ref)}` : ''}` : '—';

const tokenTable = (tokens: DiffToken[]) => {
  const all = [...new Set(tokens.flatMap((token) => Object.keys(token.values)))];
  // Значения не зависят от темы — одна колонка вместо повторов.
  const flat = tokens.every(
    (token) =>
      Object.keys(token.values).length === all.length &&
      Object.values(token.values).every((value, _, list) => same(value, list[0]))
  );
  const head = ['Token', 'CSS variable', ...(flat ? ['Value'] : all.map(cell))];
  return [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...tokens.map(
      (token) =>
        `| ${[
          cell(token.id),
          `\`${cell(token.cssVar)}\``,
          ...(flat
            ? [show(Object.values(token.values)[0])]
            : all.map((mode) =>
                show(Object.hasOwn(token.values, mode) ? token.values[mode] : undefined)
              )),
        ].join(' | ')} |`
    ),
  ];
};

/** Журнал изменений в Markdown: сводка и таблицы «добавлено / удалено / изменено». */
export function formatDiffMarkdown(diff: TokenDiff, level = 1): string {
  const name = (side: TokenDiff['from']) => side.label ?? side.title;
  const heading = '#'.repeat(level);
  const title =
    diff.name ||
    diff.recordedAt?.slice(11, 19) ||
    `Token changes: ${name(diff.from)} → ${name(diff.to)}`;
  const lines = [
    `${heading} ${title}${diff.date ? ` (${diff.date})` : ''}`,
    '',
    `${diff.added.length} added, ${diff.removed.length} removed, ${diff.changed.length} changed · ${diff.from.count} → ${diff.to.count} tokens`,
  ];
  if (diff.added.length + diff.removed.length + diff.changed.length === 0) {
    lines.push('', 'No changes.');
    return `${lines.join('\n')}\n`;
  }
  if (diff.added.length > 0) {
    lines.push('', `${heading}# Added (${diff.added.length})`, '', ...tokenTable(diff.added));
  }
  if (diff.removed.length > 0) {
    lines.push('', `${heading}# Removed (${diff.removed.length})`, '', ...tokenTable(diff.removed));
  }
  if (diff.changed.length > 0) {
    lines.push(
      '',
      `${heading}# Changed (${diff.changed.length})`,
      '',
      '| Token | Theme | Before | After |',
      '| --- | --- | --- | --- |'
    );
    for (const token of diff.changed) {
      if (token.type) {
        lines.push(
          `| ${cell(token.id)} | type | \`${cell(token.type.before)}\` | \`${cell(token.type.after)}\` |`
        );
      }
      if (token.deprecated) {
        const state = (value: string | boolean) =>
          value === false ? 'no' : value === true ? 'yes' : `yes: ${cell(value)}`;
        lines.push(
          `| ${cell(token.id)} | deprecated | ${state(token.deprecated.before)} | ${state(token.deprecated.after)} |`
        );
      }
      if (token.description) {
        lines.push(
          `| ${cell(token.id)} | description | ${cell(token.description.before ?? '—')} | ${cell(token.description.after ?? '—')} |`
        );
      }
      for (const change of token.changes) {
        const label = change.definitionChanged
          ? `${change.mode} (definition changed)`
          : change.resolvedValueChanged
            ? `${change.mode} (resolved value changed)`
            : change.mode;
        lines.push(
          `| ${cell(token.id)} | ${cell(label)} | ${show(change.before)}${change.type ? ` (${cell(change.type.before)})` : ''} | ${show(change.after)}${change.type ? ` (${cell(change.type.after)})` : ''} |`
        );
      }
    }
  }
  return `${lines.join('\n')}\n`;
}
