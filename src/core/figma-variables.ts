import { parseSrgb } from './contrast.ts';
import { modelTokens } from './tree.ts';
import type { TokenbookModel } from './types.ts';
import { isDeepStrictEqual } from 'node:util';
// ─── Импорт из Figma Variables ───────────────────────────────────────────────
// Ответ REST API Figma (`GET /v1/files/:key/variables/local`, нужен Enterprise) → токены DTCG.
// Коллекция — файл, режимы коллекции — темы: в `themes/<режим>.json` полные значения этого режима.

type Json = Record<string, unknown>;

interface FigmaVariable {
  id: string;
  name: string;
  resolvedType: 'BOOLEAN' | 'FLOAT' | 'STRING' | 'COLOR';
  variableCollectionId: string;
  valuesByMode: Record<string, unknown>;
  description?: string;
  scopes?: string[];
}

interface FigmaCollection {
  id: string;
  name: string;
  defaultModeId: string;
  modes: { modeId: string; name: string }[];
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Числа Figma без единицы: размерами считаются переменные, которым можно назначить размер. */
const SIZE_SCOPES = new Set([
  'CORNER_RADIUS',
  'WIDTH_HEIGHT',
  'GAP',
  'STROKE_FLOAT',
  'FONT_SIZE',
  'LINE_HEIGHT',
  'LETTER_SPACING',
  'PARAGRAPH_SPACING',
  'PARAGRAPH_INDENT',
]);

const slug = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

/** Имя Figma `color/primary/500` → путь токена. Точки и скобки в сегментах недопустимы в DTCG. */
const pathOf = (name: string) =>
  name
    .split('/')
    .map((part) => part.trim().replace(/[{}.]/g, '-'))
    .filter(Boolean);

/** Тип DTCG для переменной или `null`, если её не перенести. */
function typeOf(variable: FigmaVariable): string | null {
  if (variable.resolvedType === 'COLOR') return 'color';
  if (variable.resolvedType === 'FLOAT') {
    return variable.scopes?.some((scope) => SIZE_SCOPES.has(scope)) ? 'dimension' : 'number';
  }
  if (variable.resolvedType === 'STRING' && variable.scopes?.includes('FONT_FAMILY')) {
    return 'fontFamily';
  }
  return null;
}

const isToken = (node: unknown): node is Json => isObject(node) && '$value' in node;

/** Свой ключ объекта даже для `__proto__`: имя переменной из Figma не должно менять прототипы. */
const put = (target: Json, key: string, value: unknown) =>
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });

/**
 * Группа по ключу. В Figma переменная может называться как папка (`color/primary` рядом с
 * `color/primary/hover`): такой токен становится `$root` группы (DTCG 2025.10), а не теряется.
 */
function groupAt(node: Json, key: string): Json {
  const current = Object.hasOwn(node, key) ? node[key] : undefined;
  if (isObject(current) && !isToken(current)) return current;
  const group: Json = {};
  if (isToken(current)) put(group, '$root', current);
  put(node, key, group);
  return group;
}

const byte = (channel: number) =>
  Math.round(channel * 255)
    .toString(16)
    .padStart(2, '0');

const variableValue = (raw: unknown, type: string): unknown => {
  if (type === 'color' && isObject(raw)) {
    const { r, g, b, a } = raw as Record<string, number>;
    if (
      ![r, g, b, a === undefined ? 1 : a].every(
        (channel) => Number.isFinite(channel) && channel >= 0 && channel <= 1
      )
    ) {
      return undefined;
    }
    return {
      colorSpace: 'srgb',
      components: [r, g, b].map((channel) => Number(channel.toFixed(4))),
      ...(typeof a === 'number' && a < 1 ? { alpha: Number(a.toFixed(4)) } : {}),
      hex: `#${byte(r)}${byte(g)}${byte(b)}`,
    };
  }
  if (type === 'dimension' && typeof raw === 'number' && Number.isFinite(raw))
    return { value: raw, unit: 'px' };
  if (type === 'number' && typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (type === 'fontFamily' && typeof raw === 'string' && raw.trim()) return raw;
  return undefined;
};

export function fromFigmaVariables(input: Json): {
  /** Коллекция → дерево токенов (значения режима по умолчанию). */
  files: Record<string, Json>;
  /** Режим → дерево токенов с полными значениями этого режима (только у коллекций с несколькими режимами). */
  themes: Record<string, Json>;
  warnings: string[];
} {
  const meta = isObject(input.meta) ? input.meta : input;
  const variables = Object.values((meta.variables ?? {}) as Record<string, FigmaVariable>);
  const collections = (meta.variableCollections ?? {}) as Record<string, FigmaCollection>;
  const warnings: string[] = [];
  const byId = new Map<
    string,
    {
      variable: FigmaVariable;
      collection: FigmaCollection;
      path: string[];
      type: string;
      file: string;
    }
  >();
  const filenames = new Map<string, string>();
  const paths = new Set<string>();
  for (const variable of variables) {
    if (
      !variable ||
      typeof variable.id !== 'string' ||
      typeof variable.name !== 'string' ||
      !isObject(variable.valuesByMode) ||
      (variable.scopes !== undefined && !Array.isArray(variable.scopes))
    ) {
      warnings.push(`${variable?.name ?? variable?.id ?? 'Variable'}: invalid variable, skipped`);
      continue;
    }
    const collection = Object.hasOwn(collections, variable.variableCollectionId)
      ? collections[variable.variableCollectionId]
      : undefined;
    const type = typeOf(variable);
    if (!collection || !type) {
      warnings.push(
        `${variable.name}: ${type ? 'collection not found' : `${variable.resolvedType} is not supported`}, skipped`
      );
      continue;
    }
    const path = pathOf(variable.name);
    if (!path.length || path.some((part) => part.startsWith('$'))) {
      warnings.push(`${variable.id}: empty or reserved variable name, skipped`);
      continue;
    }
    const file = typeof collection.name === 'string' ? slug(collection.name) || 'variables' : '';
    if (
      !file ||
      !Array.isArray(collection.modes) ||
      !collection.modes.some((mode) => mode?.modeId === collection.defaultModeId) ||
      collection.modes.some(
        (mode) => !mode || typeof mode.modeId !== 'string' || typeof mode.name !== 'string'
      )
    ) {
      warnings.push(`${variable.name}: invalid collection or modes, skipped`);
      continue;
    }
    if (!filenames.has(file)) {
      filenames.set(file, variable.variableCollectionId);
      const names = new Set<string>();
      const modeIds = new Set<string>();
      for (const mode of collection.modes) {
        const name = slug(mode.name) || slug(mode.modeId) || 'mode';
        if (modeIds.has(mode.modeId))
          throw new Error(
            `Duplicate mode ID ${mode.modeId} in ${collection.name}. Check the export and retry.`
          );
        modeIds.add(mode.modeId);
        if (names.has(name))
          throw new Error(
            `Multiple modes in ${collection.name} use theme ${name}. Rename one and retry.`
          );
        names.add(name);
      }
    } else if (filenames.get(file) !== variable.variableCollectionId)
      throw new Error(`Multiple collections use ${file}.json. Rename one and retry.`);
    const id = path.join('.');
    if (paths.has(id)) throw new Error(`Multiple variables use token ${id}. Rename one and retry.`);
    paths.add(id);
    if (byId.has(variable.id))
      throw new Error(`Duplicate variable ID ${variable.id}. Check the export and retry.`);
    byId.set(variable.id, { variable, collection, path, type, file });
  }
  const files = new Map<string, Json>();
  const themes = new Map<string, Json>();
  for (const { variable, collection, path, type, file } of byId.values()) {
    // Значения режима кладутся в дерево; в алиасах тип DTCG берётся у ссылки, поэтому его указываем всегда.
    const place = (tree: Json, modeId: string, theme?: string) => {
      let raw = variable.valuesByMode[modeId];
      let converted: unknown;
      if (isObject(raw) && raw.type === 'VARIABLE_ALIAS') {
        // В другой коллекции режим с тем же именем может иметь другой ID.
        const seen = new Set([variable.id]);
        const first = byId.get(String(raw.id));
        while (isObject(raw) && raw.type === 'VARIABLE_ALIAS') {
          const target = byId.get(String(raw.id));
          if (
            !target ||
            seen.has(target.variable.id) ||
            target.variable.resolvedType !== variable.resolvedType
          )
            break;
          seen.add(target.variable.id);
          const mode =
            theme && target.collection.modes.length > 1
              ? target.collection.modes.find(
                  (item) => (slug(item.name) || slug(item.modeId) || 'mode') === theme
                )
              : undefined;
          raw = target.variable.valuesByMode[mode?.modeId ?? target.collection.defaultModeId];
          if (first && variableValue(raw, target.type) !== undefined) {
            converted = `{${first.path.join('.')}}`;
            break;
          }
        }
      } else converted = variableValue(raw, type);
      if (converted === undefined) {
        warnings.push(`${variable.name}: no usable value in mode ${modeId}, skipped`);
        return;
      }
      let node = tree;
      for (const part of path.slice(0, -1)) node = groupAt(node, part);
      const token = {
        $type: type,
        $value: converted,
        ...(variable.description ? { $description: variable.description } : {}),
      };
      const last = path[path.length - 1];
      const existing = Object.hasOwn(node, last) ? node[last] : undefined;
      // На этом месте уже группа (переменная-«папка» пришла позже своих вложенных) — токен группы.
      if (isObject(existing) && !isToken(existing)) put(existing, '$root', token);
      else put(node, last, token);
    };
    const base = files.get(file) ?? {};
    files.set(file, base);
    place(base, collection.defaultModeId);
    if (collection.modes.length > 1) {
      for (const mode of collection.modes) {
        const name = slug(mode.name) || slug(mode.modeId) || 'mode';
        const theme = themes.get(name) ?? {};
        themes.set(name, theme);
        place(theme, mode.modeId, name);
      }
    }
  }

  return { files: Object.fromEntries(files), themes: Object.fromEntries(themes), warnings };
}

/** Сверка готового экспорта без сети. Стабильная привязка важнее имени и совпадения цвета. */
export function compareVariables(
  input: Json,
  model: TokenbookModel,
  mapping: Record<string, string> = {},
  select: string[] = [],
  ancestor?: Json
) {
  const copy = structuredClone(input);
  const meta = isObject(copy.meta) ? copy.meta : copy;
  if (!isObject(meta.variables) || !isObject(meta.variableCollections))
    throw new Error('Expected variables and variableCollections in a Figma export.');
  const variables = Object.values(meta.variables as Record<string, FigmaVariable>);
  const collections = meta.variableCollections as Record<string, FigmaCollection>;
  const original = ancestor && (isObject(ancestor.meta) ? ancestor.meta : ancestor);
  const prior = new Map(
    Object.values((original?.variables ?? {}) as Record<string, FigmaVariable>).map((v) => [
      v?.id,
      v,
    ])
  );
  if (
    original &&
    (!isObject(original.variables) ||
      prior.size !== Object.keys(original.variables).length ||
      [...prior.values()].some((v) => !v?.id || !isObject(v.valuesByMode)))
  )
    throw new Error('Invalid original Figma export. Check variable ids and modes.');
  for (const collection of Object.values(collections)) {
    if (
      !Array.isArray(collection?.modes) ||
      collection.modes.some((mode) => !mode?.modeId || typeof mode.name !== 'string') ||
      new Set(collection.modes.map((mode) => mode.modeId)).size !== collection.modes.length
    )
      throw new Error('Invalid Figma modes. Check names and ids.');
  }
  const projectProposals = [];
  const tokens = new Map(modelTokens(model).map(({ token }) => [token.id, token]));
  const links = new Map<string, string[]>();
  const ids = new Map<string, string>();
  const byId = new Map<string, FigmaVariable>();
  for (const variable of variables) {
    if (!variable?.id || !variable.name || !isObject(variable.valuesByMode) || ids.has(variable.id))
      throw new Error('Missing or duplicate Figma variable id.');
    const id = Object.hasOwn(mapping, variable.id)
      ? mapping[variable.id]
      : pathOf(variable.name).join('.');
    byId.set(variable.id, variable);
    ids.set(variable.id, id);
    links.set(id, [...(links.get(id) ?? []), variable.id]);
  }
  const rows = [];
  for (const variable of variables) {
    const id = ids.get(variable.id)!;
    const collection = Object.hasOwn(collections, variable.variableCollectionId)
      ? collections[variable.variableCollectionId]
      : undefined;
    const token = tokens.get(id);
    const type = typeOf(variable);
    const source = {
      variableId: variable.id,
      name: variable.name,
      collection: collection?.name,
      id,
      type,
      matchedBy: Object.hasOwn(mapping, variable.id) ? 'id' : 'name',
    };
    if (!collection?.modes?.length) {
      rows.push({ ...source, status: 'missing-collection' });
      continue;
    }
    for (const item of collection.modes) {
      const key = slug(item.name);
      const modes =
        collection.modes.length === 1
          ? model.modes
          : model.modes.filter((mode) => slug(mode) === key);
      const current = variable.valuesByMode[item.modeId];
      const row = { ...source, modeId: item.modeId, mode: item.name, themes: modes, current };
      if (
        links.get(id)!.length !== 1 ||
        !item.modeId ||
        collection.modes.filter((mode) => mode.modeId === item.modeId).length !== 1 ||
        (collection.modes.length > 1 &&
          (modes.length > 1 || collection.modes.filter((m) => slug(m.name) === key).length > 1))
      ) {
        rows.push({ ...row, status: 'ambiguous' });
        continue;
      }
      if (!token || !modes.length) {
        rows.push({ ...row, status: token ? 'missing-theme' : 'missing-token' });
        continue;
      }
      if (!type || modes.some((mode) => (token.modes[mode]?.type ?? token.type) !== type)) {
        rows.push({ ...row, status: type ? 'type-mismatch' : 'unsupported' });
        continue;
      }
      const values = modes.map((mode) => {
        const value = token.modes[mode];
        if (!value) return;
        if (value.aliases.length) {
          const target = links.get(value.aliases[0]);
          return target?.length === 1 && byId.get(target[0])?.resolvedType === variable.resolvedType
            ? { type: 'VARIABLE_ALIAS', id: target[0] }
            : undefined;
        }
        if (type === 'color') {
          const color = value.value;
          if (
            isObject(color) &&
            color.colorSpace === 'srgb' &&
            Array.isArray(color.components) &&
            color.components.length === 3 &&
            [...color.components, color.alpha ?? 1].every(
              (channel) => typeof channel === 'number' && channel >= 0 && channel <= 1
            )
          ) {
            const [r, g, b] = color.components;
            return { r, g, b, a: color.alpha ?? 1 };
          }
          const rgba = parseSrgb(value.css);
          if (rgba) return { r: rgba[0] / 255, g: rgba[1] / 255, b: rgba[2] / 255, a: rgba[3] };
        }
        if (type === 'dimension' && isObject(value.value) && value.value.unit === 'px')
          return value.value.value;
        if (type === 'number' || type === 'fontFamily')
          return typeof value.value === 'number' || typeof value.value === 'string'
            ? value.value
            : undefined;
      });
      const proposed = values[0];
      if (proposed === undefined || values.some((value) => !isDeepStrictEqual(value, proposed))) {
        rows.push({ ...row, status: proposed === undefined ? 'unsupported' : 'ambiguous' });
        continue;
      }
      const previous = prior.get(variable.id)?.valuesByMode[item.modeId];
      // Figma может опустить непрозрачный alpha и округлить каналы в одном из экспортов.
      const [equal, unchanged, alreadyInProject] = [
        [current, proposed],
        [previous, current],
        [previous, proposed],
      ].map(
        ([left, right]) =>
          isDeepStrictEqual(left, right) ||
          (type === 'color' &&
            isObject(left) &&
            isObject(right) &&
            ['r', 'g', 'b', 'a'].every((k) => {
              const a = k === 'a' ? (left.a ?? 1) : left[k],
                b = k === 'a' ? (right.a ?? 1) : right[k];
              return (
                typeof a === 'number' &&
                typeof b === 'number' &&
                (Math.abs(a - b) < 0.00001 || a.toFixed(4) === b.toFixed(4))
              );
            }))
      );
      const status = equal
        ? 'same'
        : ancestor && !unchanged
          ? alreadyInProject
            ? 'figma-changed'
            : 'conflict'
          : 'different';
      if (status === 'figma-changed') {
        let converted = variableValue(current, type);
        if (isObject(current) && current.type === 'VARIABLE_ALIAS') {
          const ref = ids.get(String(current.id));
          const target = ref && tokens.get(ref);
          if (
            ref &&
            target &&
            links.get(ref)?.length === 1 &&
            modes.every((mode) => {
              const value = target.modes[mode];
              return (
                value &&
                (value.type ?? target.type) === type &&
                ref !== id &&
                !value.aliases.includes(id)
              );
            })
          )
            converted = '{' + ref + '}';
        }
        if (converted !== undefined)
          projectProposals.push({
            id,
            themes: modes,
            variableId: variable.id,
            modeId: item.modeId,
            token: { $type: type, $value: converted },
          });
      }
      const selected = select.includes(variable.id) && status === 'different';
      rows.push({ ...row, status, proposed, selected });
      if (selected) variable.valuesByMode[item.modeId] = proposed;
    }
  }
  // Две допустимые по отдельности правки могут вместе замкнуть ссылки.
  for (const mode of model.modes) {
    const changed = new Map<string, string | undefined>();
    for (const proposal of projectProposals) {
      if (!proposal.themes.includes(mode)) continue;
      const value = proposal.token.$value;
      changed.set(
        proposal.id,
        typeof value === 'string' ? /^\{([^{}]+)\}$/.exec(value)?.[1] : undefined
      );
    }
    const checked = new Set<string>();
    for (const start of changed.keys()) {
      const path = new Set<string>();
      let id: string | undefined = start;
      while (id && !checked.has(id)) {
        if (path.has(id)) throw new Error('Circular Figma alias for ' + id + ' in ' + mode);
        path.add(id);
        id = changed.has(id) ? changed.get(id) : tokens.get(id)?.modes[mode]?.aliases[0];
      }
      for (const token of path) checked.add(token);
    }
  }
  for (const id of select) {
    const selected = rows.filter((row) => row.variableId === id);
    if (!selected.length || selected.some((row) => !['same', 'different'].includes(row.status)))
      throw new Error('Resolve missing or conflicting values before selecting ' + id);
    // При частичной выгрузке ссылка может замкнуться через неизменённую переменную.
    const start = byId.get(id)!;
    for (const mode of collections[start.variableCollectionId].modes) {
      const seen = new Set<string>();
      let variable = start;
      let modeId = mode.modeId;
      while (true) {
        const key = JSON.stringify([variable.id, modeId]);
        if (seen.has(key))
          throw new Error('Circular Figma alias for ' + id + '. Review the selection.');
        seen.add(key);
        const value = variable.valuesByMode[modeId];
        if (value == null) throw new Error('Missing Figma value for ' + variable.id);
        if (!isObject(value) || value.type !== 'VARIABLE_ALIAS') break;
        const target = byId.get(String(value.id));
        const collection = target && collections[target.variableCollectionId];
        if (!target || target.resolvedType !== start.resolvedType || !collection?.modes?.length)
          throw new Error('Invalid Figma alias for ' + id);
        const matching = collection.modes.filter((m) => slug(m.name) === slug(mode.name));
        if (matching.length > 1) throw new Error('Ambiguous Figma mode for ' + id);
        modeId = matching[0]?.modeId ?? collection.defaultModeId;
        variable = target;
      }
    }
  }
  return {
    rows,
    projectProposals,
    unmapped: [...tokens.keys()].filter((id) => !links.has(id)),
    missingIds: Object.keys(mapping).filter((key) => !ids.has(key)),
    copy,
  };
}
