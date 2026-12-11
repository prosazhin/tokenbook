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
  const byId = new Map(variables.map((variable) => [variable.id, variable]));

  const value = (variable: FigmaVariable, raw: unknown, type: string): unknown => {
    if (isObject(raw) && raw.type === 'VARIABLE_ALIAS') {
      const target = byId.get(String(raw.id));
      return target ? `{${pathOf(target.name).join('.')}}` : undefined;
    }
    if (type === 'color' && isObject(raw)) {
      const { r, g, b, a } = raw as Record<string, number>;
      if (![r, g, b].every((channel) => typeof channel === 'number' && Number.isFinite(channel))) {
        return undefined;
      }
      return {
        colorSpace: 'srgb',
        components: [r, g, b].map((channel) => Number(channel.toFixed(4))),
        ...(typeof a === 'number' && a < 1 ? { alpha: Number(a.toFixed(4)) } : {}),
        hex: `#${byte(r)}${byte(g)}${byte(b)}`,
      };
    }
    if (type === 'dimension' && typeof raw === 'number') return { value: raw, unit: 'px' };
    if (type === 'number' && typeof raw === 'number') return raw;
    if (type === 'fontFamily' && typeof raw === 'string') return raw;
    return undefined;
  };

  const files = new Map<string, Json>();
  const themes = new Map<string, Json>();
  for (const variable of variables) {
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
    if (path.length === 0) {
      warnings.push(`${variable.id}: the variable has no name, skipped`);
      continue;
    }
    // Значения режима кладутся в дерево; в алиасах тип DTCG берётся у ссылки, поэтому его указываем всегда.
    const place = (tree: Json, modeId: string) => {
      const converted = value(variable, variable.valuesByMode[modeId], type);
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
    const file = slug(collection.name) || 'variables';
    const base = files.get(file) ?? {};
    files.set(file, base);
    place(base, collection.defaultModeId);
    if (collection.modes.length > 1) {
      for (const mode of collection.modes) {
        const name = slug(mode.name) || slug(mode.modeId) || 'mode';
        const theme = themes.get(name) ?? {};
        themes.set(name, theme);
        place(theme, mode.modeId);
      }
    }
  }

  return { files: Object.fromEntries(files), themes: Object.fromEntries(themes), warnings };
}
