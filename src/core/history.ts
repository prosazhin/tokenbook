// История токена: что с ним происходило в записях журнала изменений (новые первыми, как в журнале).

import type { ChangelogEntry, DiffChange, DiffValue } from './types.ts';

/** Токен может быть виден в другом разделе, даже если одна из его групп скрыта. */
export function visibleChangelog(
  entries: ChangelogEntry[],
  hiddenGroups: string[],
  visible: Set<string>
): ChangelogEntry[] {
  if (hiddenGroups.length === 0) return entries;
  const hidden = (id: string) =>
    !visible.has(id) && hiddenGroups.some((group) => id === group || id.startsWith(`${group}.`));
  const clean = (value?: DiffValue) =>
    value?.ref && hidden(value.ref) ? { css: value.css } : value;
  return entries.flatMap((entry) => {
    const { added, removed, changed } = entry;
    const next = {
      ...entry,
      added: added
        .filter((token) => !hidden(token.id))
        .map((token) => ({
          ...token,
          ...(token.replaces && hidden(token.replaces) ? { replaces: undefined } : {}),
          values: Object.fromEntries(
            Object.entries(token.values).map(([mode, value]) => [mode, clean(value)!])
          ),
        })),
      removed: removed
        .filter((token) => !hidden(token.id))
        .map((token) => ({
          ...token,
          ...(token.replaces && hidden(token.replaces) ? { replaces: undefined } : {}),
          values: Object.fromEntries(
            Object.entries(token.values).map(([mode, value]) => [mode, clean(value)!])
          ),
        })),
      changed: changed
        .filter((token) => !hidden(token.id))
        .map((token) => ({
          ...token,
          changes: token.changes.map((change) => {
            const before = clean(change.before);
            const after = clean(change.after);
            const hiddenReferenceChange =
              before &&
              after &&
              before.css === after.css &&
              before.ref === after.ref &&
              change.before?.ref !== change.after?.ref;
            return {
              ...change,
              before,
              after,
              ...(hiddenReferenceChange ? { definitionChanged: true as const } : {}),
            };
          }),
        })),
    };
    return next.added.length + next.removed.length + next.changed.length > 0 ||
      added.length + removed.length + changed.length === 0
      ? [next]
      : [];
  });
}

export interface HistoryItem {
  /** id записи журнала — якорь на странице «Журнал изменений». */
  entry: string;
  /** Название версии или «откуда → куда». */
  title: string;
  date?: string;
  /** Токен появился в этой версии: его значение (первая тема). */
  added?: DiffValue;
  /** Значения по именованным темам, когда токен появился или был переименован. */
  addedByMode?: Record<string, DiffValue>;
  /** Прежнее имя для записи о переименовании. */
  renamedFrom?: string;
  /** Тип до и после, если поменялся. */
  type?: { before: string; after: string };
  /** `$deprecated` до и после, если поменялся. */
  deprecated?: { before: string | boolean; after: string | boolean };
  description?: { before: string | null; after: string | null };
  /** Изменения значения по темам. */
  changes: DiffChange[];
}

/** id токена → его записи в журнале. Удалённых токенов на сайте нет, поэтому удаления не входят. */
export function tokenHistory(changelog: ChangelogEntry[]): Record<string, HistoryItem[]> {
  const history = new Map<string, HistoryItem[]>();
  const add = (id: string, item: HistoryItem) => {
    const items = history.get(id);
    if (items) items.push(item);
    else history.set(id, [item]);
  };
  for (const entry of changelog) {
    const base = {
      entry: entry.id,
      title:
        entry.name ??
        (entry.recordedAt ? entry.recordedAt.slice(11, 19) : undefined) ??
        `${entry.from.label ?? entry.from.title} → ${entry.to.label ?? entry.to.title}`,
      date: entry.date,
    };
    for (const token of entry.added) {
      add(token.id, {
        ...base,
        added: Object.values(token.values)[0],
        ...(Object.keys(token.values).some((mode) => mode !== 'default')
          ? { addedByMode: token.values }
          : {}),
        ...(token.replaces ? { renamedFrom: token.replaces } : {}),
        changes: [],
      });
    }
    for (const token of entry.changed) {
      add(token.id, {
        ...base,
        type: token.type,
        deprecated: token.deprecated,
        description: token.description,
        changes: token.changes,
      });
    }
  }
  return Object.fromEntries(history);
}
