// Контекст для ИИ-агентов из той же модели, что и сайт: llms.txt, tokens.md, tokens.json.

import { getContextMessages, type ContextMessages } from '../i18n.ts';
import { OVERVIEW_RULE, replaceReferences, ruleKeysFor, setHeadingLevel } from './rules.ts';
import { CONTEXT_FILES, TOKENS_PAGE, type ContextFile } from './features.ts';
import { designMd } from './design-md.ts';
import { formatDiffMarkdown } from './diff.ts';
import { visibleChangelog } from './history.ts';
import { modelTokens, ruleTargets } from './tree.ts';
import type {
  ChangelogEntry,
  GroupModel,
  PageModel,
  ContrastResult,
  ModeValue,
  SectionModel,
  TokenbookModel,
  TokenModel,
} from './types.ts';
import { codeNames, cssUsage, typographyFields } from './usage.ts';

export interface ContextOptions {
  /**
   * Где лежит сайт: `https://example.com/tokens`, `/tokens` или пусто (корень).
   * От него строятся ссылки на страницы и на файлы контекста.
   */
  baseUrl?: string;
  /** Адрес страниц документации, если файлы опубликованы отдельно. По умолчанию baseUrl. */
  siteUrl?: string;
}

export { CONTEXT_FILES, type ContextFile };

/** Файлы, которые не выключены в `context.files` конфига. */
export const enabledContextFiles = (model: TokenbookModel) =>
  CONTEXT_FILES.filter((file) => model.context.files[file] !== false);

/** Версия формата tokens.json: меняется при несовместимых изменениях. */
export const CONTEXT_FORMAT = 1;

const base = (options: ContextOptions = {}) => (options.baseUrl ?? '').replace(/\/+$/, '');
const site = (options: ContextOptions = {}) =>
  (options.siteUrl ?? base(options)).replace(/\/+$/, '');

/** Адрес раздела: якорь на общей странице токенов. */
export const sectionUrl = (section: SectionModel, options?: ContextOptions) =>
  `${site(options)}/${TOKENS_PAGE}/#${encodeURIComponent(section.id)}`;

/** Адрес файла контекста. */
export const contextUrl = (file: ContextFile, options?: ContextOptions) =>
  `${base(options)}/${file}`;

/** Адрес своей страницы (`pages/*.md`). */
export const pageUrl = (page: PageModel, options?: ContextOptions) =>
  `${site(options)}/${page.id}/`;

/** Адрес страницы журнала изменений. */
export const changelogUrl = (options?: ContextOptions) => `${site(options)}/changelog/`;

const link = (label: string, url: string) =>
  `[${label.replace(/\s+/g, ' ').replace(/[\\[\]]/g, '\\$&')}](${url
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/[\s<>]/g, encodeURIComponent)})`;

/** Обзор по стандарту llms.txt: https://llmstxt.org */
function renderIndex(model: TokenbookModel, options?: ContextOptions): string {
  const m = getContextMessages(model);
  const themes = model.modes.length > 1 ? `, ${m.themes}: ${model.modes.join(', ')}` : '';
  const files = enabledContextFiles(model);
  const lines = [
    `# ${model.title.replace(/\s+/g, ' ')}`,
    '',
    `> ${(model.description ?? m.defaultDescription(model.title)).replace(/\s+/g, ' ')}`,
    '',
    m.summary(m.tokens(model.count), m.sections(model.sections.length), themes),
    '',
    ...(files.some((file) => file !== 'llms.txt') ? [`## ${m.tokensHeading}`, ''] : []),
    ...(files.includes('llms-full.txt')
      ? [`- [llms-full.txt](${contextUrl('llms-full.txt', options)}): ${m.llmsFull}`]
      : []),
    ...(files.includes('tokens.md')
      ? [
          `- [tokens.md](${contextUrl('tokens.md', options)}): ${m.tokensMd(Object.keys(model.rules).length > 0)}`,
        ]
      : []),
    ...(files.includes('DESIGN.md')
      ? [`- [DESIGN.md](${contextUrl('DESIGN.md', options)}): ${m.designMd}`]
      : []),
    ...(files.includes('tokens.json')
      ? [`- [tokens.json](${contextUrl('tokens.json', options)}): ${m.tokensJson(CONTEXT_FORMAT)}`]
      : []),
    ...(model.sections.length || model.pages.length || model.changelog.length
      ? ['', `## ${m.sectionsHeading}`, '']
      : []),
    ...model.sections.map(
      (section) =>
        `- ${link(section.title, sectionUrl(section, options))}: ${m.tokens(section.count)}${section.description ? ` — ${section.description.replace(/\s+/g, ' ')}` : ''}`
    ),
    ...model.pages.map((page) => `- ${link(page.title, pageUrl(page, options))}`),
    ...(model.changelog.length > 0
      ? [`- [${m.changelog}](${changelogUrl(options)}): ${m.changelogHint}`]
      : []),
  ];
  if (model.links.length > 0) {
    // «Optional» — ключевое слово формата llms.txt, не переводится.
    lines.push(
      '',
      '## Optional',
      '',
      ...model.links.map(({ title, url }) => `- ${link(title, url)}`)
    );
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

// ─── tokens.md ───────────────────────────────────────────────────────────────

/** Сколько последних версий журнала попадает в llms-full.txt. */
const CHANGELOG_LIMIT = 20;

const cell = (value: string) => value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const code = (value: string) => {
  const body = cell(value);
  const fence = '`'.repeat(
    1 + Math.max(0, ...(body.match(/`+/g) ?? []).map((part) => part.length))
  );
  return body.includes('`') ? `${fence} ${body} ${fence}` : `${fence}${body}${fence}`;
};

/** Значение с первой ссылкой: `` `#2563eb` ← color.blue.600 ``. */
const valueCell = (value: ModeValue | undefined) =>
  value ? `${code(value.css)}${value.aliases[0] ? ` ← ${cell(value.aliases[0])}` : ''}` : '—';

const table = (head: string[], rows: string[][]) => [
  `| ${head.join(' | ')} |`,
  `| ${head.map(() => '---').join(' | ')} |`,
  ...rows.map((row) => `| ${row.join(' | ')} |`),
];

const first = (token: TokenModel) => Object.values(token.modes)[0];

/** Имя токена в таблице с пометкой об устаревании. */
const tokenCell = (token: TokenModel, m: ContextMessages, inline = false) =>
  `${inline ? code(token.id) : cell(token.id)}${
    token.deprecated
      ? ` (*${m.deprecated}*${typeof token.deprecated === 'string' ? `: ${cell(token.deprecated)}` : ''})`
      : ''
  }`;

/** Текст правила для агента: `{id}` → CSS-переменная, крупнейший заголовок — уровня `top`. */
const ruleText = (markdown: string, top: number, byId: Map<string, TokenModel>) =>
  setHeadingLevel(
    replaceReferences(markdown, (id) => {
      const token = byId.get(id);
      if (!token) return null;
      return typographyFields(token).length > 0 ? `\`${id}\`` : `\`var(${token.cssVar})\``;
    }),
    top
  );

function sectionMarkdown(
  model: TokenbookModel,
  section: SectionModel,
  tokens: TokenModel[],
  byId: Map<string, TokenModel>,
  m: ContextMessages
) {
  const lines = [`## ${section.title}`, ''];
  if (section.description) lines.push(section.description, '');
  // Правила раздела и его корневых групп — сразу под заголовком.
  const topRules = new Set([section.id, ...section.groups.map((group) => group.id)]);
  topRules.delete(OVERVIEW_RULE);
  for (const key of topRules) {
    if (Object.hasOwn(model.rules, key)) lines.push(ruleText(model.rules[key], 4, byId), '');
  }

  const styles = tokens.filter((token) => token.type === 'typography');
  const themed = tokens.filter((token) => token.themed && !styles.includes(token));
  const plain = tokens.filter((token) => !token.themed && !styles.includes(token));

  if (themed.length > 0) {
    lines.push(
      ...table(
        [m.token, m.variable, ...model.modes.map(cell)],
        themed.map((token) => [
          tokenCell(token, m),
          code(token.cssVar),
          ...model.modes.map((mode) =>
            valueCell(Object.hasOwn(token.modes, mode) ? token.modes[mode] : undefined)
          ),
        ])
      ),
      ''
    );
  }
  if (plain.length > 0) {
    lines.push(
      ...table(
        [m.token, m.variable, m.value, m.references],
        plain.map((token) => [
          tokenCell(token, m),
          code(token.cssVar),
          code(first(token)?.css ?? ''),
          cell(first(token)?.aliases.join(' → ') ?? ''),
        ])
      ),
      ''
    );
  }
  if (styles.length > 0) {
    lines.push(m.textStyles, '');
    for (const token of styles) {
      const modes = Object.keys(token.modes);
      if (token.themed || modes.length < model.modes.length) {
        lines.push(`- ${tokenCell(token, m, true)}`);
        for (const mode of modes) {
          lines.push(`  - ${mode} (${token.modes[mode].css}): ${code(cssUsage(token, mode))}`);
        }
      } else {
        lines.push(
          `- ${tokenCell(token, m, true)} (${first(token)?.css ?? ''}): ${code(cssUsage(token))}`
        );
      }
    }
    lines.push('');
  }

  // Правила вложенных групп и токенов — после таблиц, в порядке токенов.
  const shown = new Set([OVERVIEW_RULE, ...topRules]);
  for (const token of tokens) {
    for (const key of ruleKeysFor(token.path)) {
      if (shown.has(key) || !Object.hasOwn(model.rules, key)) continue;
      shown.add(key);
      lines.push(`### ${m.guidelinesFor(key)}`, '', ruleText(model.rules[key], 4, byId), '');
    }
  }
  return lines;
}

/** Шаблоны имён в коде с примером на первом подходящем токене. */
function codeMarkdown(model: TokenbookModel, all: TokenModel[], m: ContextMessages) {
  return model.code.flatMap((entry) => {
    const example = all
      .map((token) => codeNames(token, [entry])[0]?.name)
      .find((name) => name !== undefined);
    if (example === undefined) return [];
    const scope = [...(entry.tokens ?? []), ...(entry.types ?? [])].join(', ');
    return [m.codeLine(entry.label, entry.template, example, scope)];
  });
}

/** Справочник для агента: правила и таблицы по разделам. */
export function tokensMarkdown(model: TokenbookModel, options?: ContextOptions): string {
  return contextFile(model, 'tokens.md', options);
}

/**
 * Всё одним файлом (llms-full.txt): заголовок и описание как в llms.txt, затем справочник
 * tokens.md, журнал изменений и ссылки — агенту не нужно переходить по ссылкам.
 */
export function llmsFullTxt(model: TokenbookModel, options?: ContextOptions): string {
  return contextFile(model, 'llms-full.txt', options);
}

export const llmsTxt = (model: TokenbookModel, options?: ContextOptions) =>
  contextFile(model, 'llms.txt', options);

function referenceMarkdown(
  model: TokenbookModel,
  options: ContextOptions | undefined,
  full: boolean
) {
  const m = getContextMessages(model);
  const bySection = new Map<SectionModel, TokenModel[]>();
  for (const { token, section } of modelTokens(model)) {
    bySection.set(section, [...(bySection.get(section) ?? []), token]);
  }
  const themed = model.modes.length > 1;
  const all = [...bySection.values()].flat();
  const byId = new Map(all.map((token) => [token.id, token]));
  const sample =
    all.find((token) => token.type === 'color' && token.themed) ??
    all.find((token) => typographyFields(token).length === 0);
  const example = sample
    ? `${sample.type === 'color' ? 'color: ' : ''}var(${sample.cssVar})`
    : 'var(--…)';
  const codeLines = codeMarkdown(model, all, m);
  const lines = [
    full ? `# ${model.title}` : `# ${m.title(model.title)}`,
    '',
    ...(model.description
      ? [full ? `> ${model.description.replace(/\s+/g, ' ')}` : model.description, '']
      : []),
    `${m.tokens(model.count)}${themed ? `, ${m.themes}: ${model.modes.join(', ')}` : ''}. ` +
      m.generated(
        model.version,
        model.context.files['tokens.json'] ? contextUrl('tokens.json', options) : undefined
      ),
    '',
    `## ${m.rulesHeading}`,
    '',
    `- ${m.ruleVariables(example)}`,
    `- ${m.ruleClosest}`,
    ...(themed ? [`- ${m.ruleThemed(model.modes.join(', '))}`] : []),
    `- ${m.ruleReferences}`,
    `- ${m.ruleComposite}`,
    ...(all.some((token) => token.deprecated) ? [`- ${m.ruleDeprecated}`] : []),
    ...(codeLines.length > 0 ? [`- ${m.ruleCode}`] : []),
    '',
  ];
  if (codeLines.length > 0) lines.push(`## ${m.codeHeading}`, '', ...codeLines, '');
  if (model.rules[OVERVIEW_RULE]) {
    lines.push(`## ${m.guidelinesHeading}`, '', ruleText(model.rules[OVERVIEW_RULE], 3, byId), '');
  }
  for (const [section, tokens] of bySection) {
    lines.push(...sectionMarkdown(model, section, tokens, byId, m));
  }
  if (model.contrast.length > 0) {
    const level = (result: ContrastResult) =>
      result.ratio === null
        ? '—'
        : `${result.ratio.toFixed(2)}:1 ${result.aaa ? 'AAA' : result.aa ? 'AA' : result.aaLarge ? m.largeOnly : m.fail}`;
    lines.push(
      `## ${m.contrastHeading}`,
      '',
      m.contrastHint,
      '',
      ...table(
        [m.text, m.background, ...model.modes.map(cell)],
        model.contrast.map((pair) => [
          cell(pair.text),
          cell(pair.background),
          ...model.modes.map((mode) =>
            Object.hasOwn(pair.results, mode) ? level(pair.results[mode]) : '—'
          ),
        ])
      ),
      ''
    );
  }
  if (full) {
    for (const page of model.pages) {
      lines.push(`## ${page.title}`, '', ruleText(page.markdown, 3, byId), '');
    }
    if (model.changelog.length > 0) {
      lines.push(`## ${m.changelog}`, '');
      for (const entry of model.changelog.slice(0, CHANGELOG_LIMIT)) {
        lines.push(formatDiffMarkdown(entry, 3).trimEnd(), '');
      }
    }
    if (model.links.length > 0) {
      lines.push(
        '## Optional',
        '',
        ...model.links.map(({ title, url }) => `- ${link(title, url)}`),
        ''
      );
    }
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

// ─── tokens.json ─────────────────────────────────────────────────────────────

export interface ContextToken {
  id: string;
  path: string[];
  type: string;
  cssVar: string;
  /** Готовый CSS: `var(--…)` или объявления для typography. */
  usage: string;
  section: string;
  themed: boolean;
  description?: string;
  deprecated?: string | true;
  /** Прямые ссылки, в том числе из полей составных значений. */
  references?: string[];
  referencedBy?: string[];
  /** Имена в коде: подпись шаблона → имя (`{ "SCSS": "$color-primary-300" }`). */
  code?: Record<string, string>;
  /** Ключ — тема (или `default`). */
  values: Record<
    string,
    {
      type?: string;
      css: string;
      aliases: string[];
      value: unknown;
      fields?: Record<string, string>;
      usage?: string;
    }
  >;
}

export interface ContextJson {
  format: typeof CONTEXT_FORMAT;
  generator: 'tokenbook';
  version: string;
  title: string;
  description?: string;
  modes: string[];
  sections: { id: string; title: string; view: string; url: string; count: number }[];
  /** Правила: ключ — `index`, id раздела, группы или токена; значение — Markdown. */
  rules: Record<string, string>;
  tokens: ContextToken[];
  changelog?: ChangelogEntry[];
}

function jsonData(model: TokenbookModel, options?: ContextOptions): ContextJson {
  return {
    format: CONTEXT_FORMAT,
    generator: 'tokenbook',
    version: model.version,
    title: model.title,
    description: model.description,
    modes: model.modes,
    sections: model.sections.map((section) => ({
      id: section.id,
      title: section.title,
      view: section.view,
      url: sectionUrl(section, options),
      count: section.count,
    })),
    rules: model.rules,
    ...(model.changelog.length > 0 ? { changelog: model.changelog } : {}),
    tokens: modelTokens(model).map(({ token, section }) => ({
      id: token.id,
      path: token.path,
      type: token.type,
      cssVar: token.cssVar,
      usage: cssUsage(token),
      section: section.id,
      themed: token.themed,
      description: token.description,
      deprecated: token.deprecated,
      ...(token.references.length ? { references: token.references } : {}),
      ...(token.referencedBy.length ? { referencedBy: token.referencedBy } : {}),
      code:
        token.code.length > 0
          ? Object.fromEntries(token.code.map((item) => [item.label, item.name]))
          : undefined,
      values: Object.fromEntries(
        Object.entries(token.modes).map(([mode, value]) => [
          mode,
          {
            ...(value.type && value.type !== token.type ? { type: value.type } : {}),
            css: value.css,
            aliases: value.aliases,
            value: value.value,
            fields: value.fields,
            ...(cssUsage(token, mode) !== cssUsage(token) ? { usage: cssUsage(token, mode) } : {}),
          },
        ])
      ),
    })),
  };
}

/** JSON с одним токеном на строку: читается глазами и в диффах, но без раздувания отступами. */
function renderJson(model: TokenbookModel, options?: ContextOptions): string {
  const { tokens, ...head } = jsonData(model, options);
  const top = JSON.stringify(head, null, 2).replace(/\n}$/, '');
  const list = tokens.map((token) => `    ${JSON.stringify(token)}`).join(',\n');
  return `${top},\n  "tokens": [\n${list}\n  ]\n}\n`;
}

export const tokensJsonData = (model: TokenbookModel, options?: ContextOptions): ContextJson =>
  jsonData(contextModel(model), options);

export const tokensJson = (model: TokenbookModel, options?: ContextOptions) =>
  contextFile(model, 'tokens.json', options);

const GENERATORS: Record<ContextFile, (model: TokenbookModel, options?: ContextOptions) => string> =
  {
    'llms.txt': renderIndex,
    'llms-full.txt': (model, options) => referenceMarkdown(model, options, true),
    'tokens.md': (model, options) => referenceMarkdown(model, options, false),
    'tokens.json': renderJson,
    'DESIGN.md': designMd,
  };

/**
 * Модель для файлов контекста: без того, что выключено в `publish` и скрыто (в режиме правки
 * модель содержит и это). Правила остаются только те, что относятся к `index`, видимому разделу
 * или его токенам: текст правила скрытого раздела не должен попасть в `tokens.json`.
 */
export function publishedModel(model: TokenbookModel): TokenbookModel {
  const sections = model.sections.filter((section) => !section.hidden);
  const tokens = modelTokens({ ...model, sections }).map(({ token }) => token);
  const shown = new Set(tokens.map((token) => token.id));
  const visibleRules = new Set([
    OVERVIEW_RULE,
    ...sections.flatMap(ruleTargets),
    ...tokens.flatMap((token) => ruleKeysFor(token.path)),
  ]);
  // Токен видимого раздела может ссылаться на токен скрытого: его id не должен попасть наружу.
  const known = (list: string[]) =>
    list.every((id) => shown.has(id)) ? list : list.filter((id) => shown.has(id));
  const clean = (group: GroupModel): GroupModel => ({
    ...group,
    tokens: group.tokens.map((token) => ({
      ...token,
      references: known(token.references),
      referencedBy: known(token.referencedBy),
      modes: Object.fromEntries(
        Object.entries(token.modes).map(([mode, value]) => [
          mode,
          {
            ...value,
            aliases: known(value.aliases),
            ...(value.references && { references: known(value.references) }),
          },
        ])
      ),
    })),
    groups: group.groups.map(clean),
  });
  return {
    ...model,
    sections: sections.map((section) => ({ ...section, groups: section.groups.map(clean) })),
    rules: model.publish.rules
      ? Object.fromEntries(Object.entries(model.rules).filter(([key]) => visibleRules.has(key)))
      : {},
    contrast: model.contrast.filter(
      ({ text, background }) => shown.has(text) && shown.has(background)
    ),
    changelog: model.publish.changelog
      ? visibleChangelog(model.changelog, model.hiddenTokenGroups ?? [], shown)
      : [],
    count: shown.size,
  };
}

const withoutCode = (group: GroupModel): GroupModel => ({
  ...group,
  tokens: group.tokens.map((token) => ({ ...token, code: [] })),
  groups: group.groups.map(withoutCode),
});

/**
 * Модель для файлов контекста: опубликованное (`publishedModel`) за вычетом того, что выключено
 * в `context.include` (правила, журнал, имена в коде, ссылки). Страницы сайта и MCP это не затрагивает.
 */
export function contextModel(model: TokenbookModel): TokenbookModel {
  const published = publishedModel(model);
  const { include } = model.context;
  return {
    ...published,
    rules: include.rules ? published.rules : {},
    changelog: include.changelog ? published.changelog : [],
    links: include.links ? published.links : [],
    code: include.code ? published.code : [],
    sections: include.code
      ? published.sections
      : published.sections.map((section) => ({
          ...section,
          groups: section.groups.map(withoutCode),
        })),
  };
}

/** Один файл контекста по имени. */
export const contextFile = (model: TokenbookModel, file: ContextFile, options?: ContextOptions) =>
  GENERATORS[file](contextModel(model), options);

/** Все файлы: имя → содержимое. */
export const contextFiles = (
  model: TokenbookModel,
  options?: ContextOptions
): Record<ContextFile, string> => {
  const published = contextModel(model);
  return Object.fromEntries(
    CONTEXT_FILES.map((file) => [file, GENERATORS[file](published, options)])
  ) as Record<ContextFile, string>;
};
