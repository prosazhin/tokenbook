// DESIGN.md (Google Labs, alpha): пригодные для экспорта токены и правила из проекта.

import { formatDuration, formatCubicBezier } from './format.ts';
import { isObject } from './json.ts';
import { parseColor } from './contrast.ts';
import { OVERVIEW_RULE, replaceReferences, setHeadingLevel } from './rules.ts';
import { allTokens, modelTokens, ruleKeysFor, ruleTargets } from './tree.ts';
import { cssUsage } from './usage.ts';
import type { TokenbookModel, TokenModel, ViewType } from './types.ts';

type Yaml = string | number | { [key: string]: Yaml };

const css = (token: TokenModel, mode?: string) =>
  (mode === undefined ? Object.values(token.modes)[0] : token.modes[mode])?.css;

function toYaml(value: Record<string, Yaml>, indent = 0): string[] {
  const pad = ' '.repeat(indent);
  return Object.entries(value).flatMap(([key, item]) => {
    const name =
      /^[A-Za-z_][\w-]*$/.test(key) && !/^(null|true|false)$/i.test(key)
        ? key
        : JSON.stringify(key);
    return typeof item === 'object'
      ? Object.keys(item).length > 0
        ? [`${pad}${name}:`, ...toYaml(item, indent + 2)]
        : []
      : [`${pad}${name}: ${JSON.stringify(item)}`];
  });
}

/** Плоские ключи работают и в генераторе Tailwind Google. При совпадении сохраняем оба токена. */
function addToken(map: Record<string, Yaml>, name: string, value: Yaml) {
  const base = name.replace(/[^a-z\d-]+/gi, '-').replace(/^-+|-+$/g, '') || 'token';
  let key = base;
  for (let i = 2; Object.hasOwn(map, key); i += 1) key = `${base}-${i}`;
  Object.defineProperty(map, key, { value, enumerable: true });
}

const dimension = (value?: string) =>
  value === '0'
    ? '0px'
    : value && /^-?(?:\d+\.?\d*|\.\d+)(?:px|em|rem)$/.test(value)
      ? value
      : undefined;

const duration = (value?: string) => {
  const match = value?.match(/^(-?(?:\d+\.?\d*|\.\d+))(ms|s)$/);
  return match ? `${Number(match[2] === 's' ? `${match[1]}e3` : match[1])}ms` : undefined;
};

/** CLI Google 0.4 не читает color(). Сохраняем исходную запись в тексте и в tokens.json. */
const exportColor = (value?: string) => {
  if (!value?.startsWith('color(')) return value;
  const parsed = parseColor(value);
  if (!parsed) return undefined;
  const [r, g, b, alpha] = parsed;
  return `rgb(${r} ${g} ${b}${alpha < 1 ? ` / ${alpha}` : ''})`;
};

export function designMd(model: TokenbookModel): string {
  const all = modelTokens(model).map(({ token }) => token);
  const byId = new Map(all.map((token) => [token.id, token]));
  const [base] = model.modes;
  const colors = all.filter((token) =>
    Object.values(token.modes).some((value) => (value.type ?? token.type) === 'color')
  );
  const typographyTokens = all.filter((token) => token.type === 'typography');
  const depth = new Set(
    model.sections
      .filter((s) => s.view === 'opacity' || s.view === 'stroke')
      .flatMap((s) => s.groups.flatMap(allTokens).map((t) => t.id))
  );
  const motionIds = new Set(
    model.sections
      .filter((s) => s.view === 'motion')
      .flatMap((s) => s.groups.flatMap(allTokens).map((t) => t.id))
  );
  const timing = all.filter(
    (token) =>
      motionIds.has(token.id) || ['duration', 'cubicBezier', 'transition'].includes(token.type)
  );
  const layout = model.sections.filter(
    (section) =>
      !['color', 'typography', 'radius', 'shadow', 'opacity', 'stroke', 'motion'].includes(
        section.view
      )
  );
  const layoutIds = new Set(
    layout
      .filter((part) => ['scale', 'breakpoint', 'column', 'container'].includes(part.view))
      .flatMap((part) => part.groups.flatMap(allTokens).map((token) => token.id))
  );
  const radius = new Set(
    model.sections
      .filter((s) => s.view === 'radius')
      .flatMap((s) => s.groups.flatMap(allTokens).map((t) => t.id))
  );
  const scale = new Set(
    layout
      .filter((s) => s.view === 'scale')
      .flatMap((s) => s.groups.flatMap(allTokens).map((t) => t.id))
  );
  const keyOf = (token: TokenModel, prefix: RegExp) =>
    (token.path.length > 1 && prefix.test(token.path[0]) ? token.path.slice(1) : token.path).join(
      '-'
    );

  // При отсутствии явной настройки берём только токен с понятной ролью, а не ступень палитры.
  const primary = model.designMd?.primary
    ? colors.find((token) => token.id === model.designMd?.primary)
    : colors.find((token) => /^(?:(?:colors?|brand)\.)?(?:action\.)?primary$/.test(token.id));
  const colorMap: Record<string, Yaml> = {};
  const primaryColor = primary?.type === 'color' ? exportColor(css(primary, base)) : undefined;
  if (primaryColor) addToken(colorMap, 'primary', primaryColor);
  if (primary)
    for (const mode of model.modes.slice(1)) {
      if ((primary.modes[mode]?.type ?? primary.type) !== 'color') continue;
      const value = exportColor(css(primary, mode));
      if (value && value !== primaryColor) addToken(colorMap, `${mode}-primary`, value);
    }
  for (const mode of model.modes) {
    for (const token of colors) {
      if ((token.modes[mode]?.type ?? token.type) !== 'color') continue;
      const name = keyOf(token, /^colou?rs?$/i);
      const baseline = css(token, base);
      // При отсутствии значения в первой теме имя получает префикс существующей темы.
      const original = css(token, mode);
      if (!original || (mode !== base && original === baseline)) continue;
      const value = exportColor(original);
      if (value && (token !== primary || name !== 'primary')) {
        addToken(colorMap, mode === base ? name : `${mode}-${name}`, value);
      }
    }
  }

  const typography: Record<string, Yaml> = {};
  const rounded: Record<string, Yaml> = {};
  const spacing: Record<string, Yaml> = {};
  const motion: Record<string, Yaml> = {};
  // Базовые значения без префикса. Отличающиеся значения — с именем темы.
  for (const mode of model.modes) {
    for (const token of all) {
      const value = token.modes[mode];
      const baseline = token.modes[base];
      if (
        !Object.hasOwn(token.modes, mode) ||
        (mode !== base &&
          value.css === baseline?.css &&
          JSON.stringify(value.fields) === JSON.stringify(baseline?.fields))
      )
        continue;
      const themedKey = (prefix: RegExp) => {
        const key = keyOf(token, prefix);
        return mode === base ? key : `${mode}-${key}`;
      };
      const type = value.type ?? token.type;
      const fields = value.fields ?? {};
      if (type === 'typography') {
        const entry: Record<string, Yaml> = {};
        for (const field of [
          'fontFamily',
          'fontSize',
          'fontWeight',
          'lineHeight',
          'letterSpacing',
          'fontFeature',
          'fontVariation',
        ]) {
          const text = fields[field];
          if (!text) continue;
          const numeric = /^-?(?:\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : undefined;
          const item =
            field === 'fontWeight'
              ? numeric
              : field === 'lineHeight'
                ? (numeric ?? dimension(text))
                : field === 'fontSize' || field === 'letterSpacing'
                  ? dimension(text)
                  : text;
          if (item !== undefined) entry[field] = item;
        }
        if (Object.keys(entry).length)
          addToken(typography, themedKey(/^(font|typography|text|type)$/i), entry);
      } else if (type === 'dimension') {
        const item = dimension(value.css);
        if (item && radius.has(token.id))
          addToken(rounded, themedKey(/^(radius|rounded|corner|border-?radius)$/i), item);
        if (item && scale.has(token.id))
          addToken(spacing, themedKey(/^(space|spacing|size|sizes)$/i), item);
      } else if (['duration', 'cubicBezier', 'transition'].includes(type)) {
        const entry: Record<string, Yaml> = {};
        const transition = isObject(value.value) ? value.value : {};
        const time = duration(
          type === 'duration' ? value.css : formatDuration(transition.duration)
        );
        const delay = duration(formatDuration(transition.delay));
        const easing =
          type === 'cubicBezier'
            ? value.css
            : transition.timingFunction === undefined
              ? undefined
              : formatCubicBezier(transition.timingFunction);
        if (time) entry.duration = time;
        if (delay) entry.delay = delay;
        if (easing) entry.timingFunction = easing;
        if (Object.keys(entry).length)
          addToken(motion, themedKey(/^(motion|duration|easing|transition|animation)$/i), entry);
      }
    }
  }

  const list = (tokens: TokenModel[]) =>
    tokens.map((token) => {
      const values = Object.entries(token.modes);
      const scoped = token.themed || values.length < model.modes.length;
      const summary = (scoped ? values : values.slice(0, 1))
        .map(([mode, value]) => `${scoped ? `${mode}: ` : ''}\`${value.css}\``)
        .join(' · ');
      const usage = cssUsage(token).replace(/\n/g, ' ');
      return `- **${token.id}** (\`${usage}\`): ${summary}${token.description ? ` — ${token.description.replace(/\s+/g, ' ')}` : ''}`;
    });

  const applied = new Set([OVERVIEW_RULE]);
  // YAML в правилах — пример, а CLI DESIGN.md воспринимает любой такой блок как токены.
  const ruleText = (markdown: string, level: number) =>
    setHeadingLevel(
      replaceReferences(
        markdown.replace(/^( {0,3}(?:>[ \t]*)*(?:`{3,}|~{3,}))[ \t]*ya?ml(?=[ \t]*$)/gim, '$1text'),
        (id) => {
          const token = byId.get(id);
          return token ? `\`${id}\`` : null;
        }
      ),
      level
    );
  const section = (title: string, lines: string[], views: ViewType[] = []) => {
    const rules = model.sections
      .filter((part) => views.includes(part.view))
      .flatMap((part) => [
        ...ruleTargets(part),
        ...part.groups.flatMap(allTokens).flatMap((token) => ruleKeysFor(token.path)),
      ])
      .flatMap((key) => {
        if (applied.has(key) || !Object.hasOwn(model.rules, key)) return [];
        applied.add(key);
        return [`### \`${key}\``, '', ruleText(model.rules[key], 4), ''];
      });
    return lines.length || rules.length
      ? [`## ${title}`, '', ...rules, ...lines, ...(lines.length ? [''] : [])]
      : [];
  };
  const overview = model.rules[OVERVIEW_RULE];

  return [
    '---',
    ...toYaml({
      version: 'alpha',
      name: model.title,
      ...(model.description ? { description: model.description } : {}),
      colors: colorMap,
      typography,
      rounded,
      spacing,
      motion,
    }),
    '---',
    '',
    ...section('Overview', [
      ...(model.description ? [setHeadingLevel(model.description, 3), ''] : []),
      model.locale === 'ru'
        ? 'В коде используйте переменные и объявления из документации токенов.'
        : 'Use the CSS variables and declarations from the token documentation in code.',
      ...(model.modes.length > 1
        ? [
            '',
            model.locale === 'ru'
              ? `Основная тема — ${base}. Префикс темы в YAML обозначает отдельное значение токена.`
              : `The default theme is ${base}. A theme prefix in YAML identifies a separate token value.`,
          ]
        : []),
    ]),
    ...section(
      'Colors',
      list(
        colors.filter(
          (token) =>
            token === primary ||
            token.references.length ||
            !Object.hasOwn(token.modes, base) ||
            Object.values(token.modes).some((value) => value.css.startsWith('color('))
        )
      ),
      ['color']
    ),
    ...section('Typography', list(typographyTokens), ['typography']),
    ...section(
      'Layout',
      list(all.filter((token) => layoutIds.has(token.id))),
      layout.map((part) => part.view)
    ),
    ...section(
      'Elevation & Depth',
      list(all.filter((token) => token.type === 'shadow' || depth.has(token.id))),
      ['shadow', 'opacity', 'stroke']
    ),
    ...section('Shapes', list(all.filter((token) => radius.has(token.id))), ['radius']),
    ...section('Motion', list(timing), ['motion']),
    ...section("Do's and Don'ts", overview ? [ruleText(overview, 3)] : []),
  ]
    .join('\n')
    .replace(/\n+$/, '\n');
}
