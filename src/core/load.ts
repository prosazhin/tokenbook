import { defaultLocales, knownLocales, loadTranslations } from './translations.ts';
import { createHash } from 'node:crypto';
import { sectionTitle } from '../i18n.ts';
import { VERSION } from '../version.ts';
import { loadChangelog } from './changelog.ts';
import { visibleChangelog } from './history.ts';
import { isObject, type Json } from './json.ts';
import {
  deepMerge,
  flatten,
  resolveDocument,
  TokenReferenceError,
  type RawToken,
  type Resolved,
} from './token-document.ts';
import { readConfiguredProject, tokenLayers, type ResolveTokenFiles } from './token-sources.ts';
import { loadBrand } from './brand.ts';
import { loadPages } from './pages.ts';
import { readProjectSnapshot } from './project-lock.ts';
import { computeContrast, configTokenReference } from './contrast.ts';
import { formatTypographyFields, formatValue, strokeFields } from './format.ts';
import { loadRules } from './rules.ts';
import { allTokens, countTokens } from './tree.ts';
import {
  AUDIT_CHECKS,
  CONTEXT_FILES,
  CONTEXT_PARTS,
  DEFAULT_GENERATE_FORMAT,
  MCP_TOOLS,
  mcpMode,
  SITE_BLOCKS,
  CARD_BLOCKS,
  flags,
} from './features.ts';
import { codeNames } from './usage.ts';
import type {
  GroupModel,
  ModeValue,
  ResolvedConfig,
  SectionModel,
  TokenbookConfig,
  TokenbookModel,
  TokenModel,
  ViewType,
} from './types.ts';

function collectGroupDescriptions(
  tree: Json,
  path: string[] = [],
  out = new Map<string, string>()
) {
  for (const [key, node] of Object.entries(tree)) {
    if (key.startsWith('$') || !isObject(node) || '$value' in node) continue;
    const nodePath = [...path, key];
    if (typeof node.$description === 'string') out.set(nodePath.join('.'), node.$description);
    collectGroupDescriptions(node, nodePath, out);
  }
  return out;
}

// ─── Модель ──────────────────────────────────────────────────────────────────

const toModeValue = ({ value, type, aliases }: Resolved, definition: unknown): ModeValue => ({
  value,
  type,
  aliases,
  definitionHash: createHash('sha256')
    .update(
      JSON.stringify(definition, (_, item: unknown) =>
        isObject(item)
          ? Object.fromEntries(
              Object.keys(item)
                .sort()
                .map((key) => [key, item[key]])
            )
          : item
      ) ?? ''
    )
    .digest('hex'),
  css: formatValue(type, value),
  fields: type === 'typography' ? formatTypographyFields(value) : strokeFields(type, value),
});

function buildGroup(
  path: string[],
  tokens: TokenModel[],
  descriptions: Map<string, string>,
  groupTokens: Set<string>
): GroupModel {
  const depth = path.length;
  const group: GroupModel = {
    id: path.join('.'),
    path,
    name: path.at(-1) ?? '',
    description: descriptions.get(path.join('.')),
    tokens: [],
    groups: [],
  };
  const children = new Map<string, TokenModel[]>();
  for (const token of tokens) {
    // У $root путь совпадает с группой. У обычных токенов имя добавляет сегмент.
    if (token.path.length <= depth + (groupTokens.has(token.id) ? 0 : 1)) {
      group.tokens.push(token);
    } else {
      const key = token.path[depth];
      const list = children.get(key);
      if (list) list.push(token);
      else children.set(key, [token]);
    }
  }
  for (const [key, list] of children) {
    group.groups.push(buildGroup([...path, key], list, descriptions, groupTokens));
  }
  return group;
}

/**
 * Разделы для группы верхнего уровня, которой нет в `sections` конфига. Обычно это один раздел на группу.
 * Но у библиотек часто есть «обёртка» (`core`, `global`, `semantic`) без своих токенов, внутри которой лежат
 * цвета, отступы и шрифты вперемешку: такая группа делится на разделы по вложенным группам, иначе всё
 * окажется в одной таблице.
 */
function autoSections(group: GroupModel, depth = 0): { id: string; tokens: string[] }[] {
  const families = new Set(
    group.groups.flatMap(allTokens).map((token) => TYPE_FAMILY[token.type] ?? token.type)
  );
  // Группа с говорящим именем (`radius`, `font`, `motion`…) — уже готовый раздел, даже если внутри разные типы.
  const named = SPECIFIC_NAME.test(group.name);
  const wrapper =
    !named && group.tokens.length === 0 && group.groups.length >= 2 && families.size > 1;
  if (!wrapper || depth >= 2) return [{ id: group.id.replaceAll('.', '-'), tokens: [group.id] }];
  return group.groups.flatMap((child) => autoSections(child, depth + 1));
}

/** Типы DTCG по смыслу: «обёртка» — это группа, где смешаны разные семейства. */
const TYPE_FAMILY: Record<string, string> = {
  color: 'color',
  gradient: 'color',
  dimension: 'size',
  number: 'size',
  fontFamily: 'type',
  fontWeight: 'type',
  typography: 'type',
  duration: 'motion',
  cubicBezier: 'motion',
  transition: 'motion',
};
/** Имена групп, по которым вид раздела определяется сразу (см. `detectView`). */
const SPECIFIC_NAME =
  /animation|motion|screen|breakpoint|media|round|radius|corner|stroke|border|outline|opacity|alpha|container|wrapper|column|grid|font|typo|type|text|shadow|elevation|space|spacing|size/i;

function detectView(key: string, groups: GroupModel[]): ViewType {
  const tokens = groups.flatMap(allTokens);
  const types = new Set(tokens.map((token) => token.type));
  const name = key.toLowerCase();

  const motion = ['duration', 'cubicBezier', 'transition'];
  if (types.has('color') && types.size === 1) return 'color';
  if (types.size > 0 && [...types].every((type) => motion.includes(type))) return 'motion';
  if (/animation|motion/.test(name) && !types.has('dimension')) return 'motion';
  if (types.has('typography') || types.has('fontFamily')) return 'typography';
  if (types.has('shadow')) return 'shadow';
  if (/screen|breakpoint|media/.test(name)) return 'breakpoint';
  if (/round|radius|corner/.test(name)) return 'radius';
  if (/stroke|border|outline/.test(name)) return 'stroke';
  if (/opacity|alpha/.test(name)) return 'opacity';
  if (/container|wrapper/.test(name) && types.has('dimension')) return 'container';
  if (/column|grid/.test(name) && types.size === 1 && types.has('number')) return 'column';
  if (types.has('dimension')) return 'scale';
  return 'table';
}

export interface BuildOptions {
  /** Режим правки: не прятать скрытые разделы и то, что выключено в `publish` (см. `TokenbookModel.preview`). */
  preview?: boolean;
  /** При сравнении токенов журнал не нужен. */
  skipChangelog?: boolean;
  /** Прямые ссылки составных значений в каждой теме для diff --impact. */
  includeReferences?: boolean;
  /** В редакторе позволяет проверить подготовленный JSON перед записью. */
  readTokenFile?: (file: string) => Promise<string>;
  /** Позволяет собрать модель из уже зафиксированного списка файлов. */
  resolveTokenFiles?: ResolveTokenFiles;
}

export async function buildModel(
  config: ResolvedConfig,
  options?: BuildOptions
): Promise<TokenbookModel> {
  return readProjectSnapshot(config.rootDir, () => buildModelFromFiles(config, options));
}

async function buildModelFromFiles(
  config: ResolvedConfig,
  {
    preview = false,
    skipChangelog = false,
    includeReferences,
    readTokenFile,
    resolveTokenFiles,
  }: BuildOptions = {}
): Promise<TokenbookModel> {
  const themedIds = new Set<string>();
  const documents = new Map<string, ReturnType<typeof resolveDocument>>();
  const descriptions = new Map<string, string>();
  let orderTree: Json | undefined;

  for await (const { mode, tree, base, theme } of tokenLayers(
    config,
    readTokenFile,
    resolveTokenFiles
  )) {
    orderTree ??= structuredClone(base);
    if (theme) {
      for (const id of flatten(theme).keys()) themedIds.add(id);
      deepMerge(orderTree, theme);
    }
    const resolved = resolveDocument(tree);
    collectGroupDescriptions(resolved.document, [], descriptions);
    documents.set(mode, resolved);
  }

  const modes = [...documents.keys()];
  // Прямые определения сохраняют порядок файлов. Унаследованные токены добавляются из тем.
  const order = new Map<string, RawToken | undefined>(
    [...flatten(orderTree ?? {}).keys()].map((id) => [id, undefined])
  );
  const groupTokens = new Set<string>();
  for (const { tokens } of documents.values()) {
    for (const [id, raw] of tokens) {
      if (raw.root) groupTokens.add(id);
      order.set(id, raw);
    }
  }
  const tokens: TokenModel[] = [];
  for (const raw of order.values()) {
    if (!raw) continue;
    const modeValues: Record<string, ModeValue> = {};
    const references = new Set<string>();
    let type: string | undefined;
    for (const [mode, { tokens: definitions, resolveToken }] of documents) {
      try {
        const resolved = resolveToken(raw.id);
        const value = toModeValue(resolved, definitions.get(raw.id)?.value);
        if (includeReferences && resolved.references.length) value.references = resolved.references;
        Object.defineProperty(modeValues, mode, {
          value,
          enumerable: true,
          configurable: true,
          writable: true,
        });
        type ??= resolved.type;
        for (const ref of resolved.references) if (ref !== raw.id) references.add(ref);
      } catch (error) {
        // Токен есть не во всех темах — пропускаем только «нет такого токена» про сам токен.
        const missing = error instanceof TokenReferenceError && error.chain.length === 0;
        if (!missing) throw error;
      }
    }
    type ??= raw.type ?? 'unknown';
    // В сокращённой записи font нет letter-spacing.
    const cssValues = new Set(
      Object.values(modeValues).map((item) =>
        item.fields ? JSON.stringify([item.css, item.fields]) : item.css
      )
    );
    tokens.push({
      id: raw.id,
      path: raw.path,
      name: raw.path.at(-1)!,
      type,
      description: raw.description,
      ...(raw.deprecated ? { deprecated: raw.deprecated } : {}),
      cssVar: `--${raw.path.join('-')}`,
      code: codeNames({ id: raw.id, path: raw.path, type }, config.code ?? []),
      themed:
        modes.length > 1 &&
        (themedIds.has(raw.id) ||
          cssValues.size > 1 ||
          Object.keys(modeValues).length < modes.length),
      modes: modeValues,
      references: [...references],
      referencedBy: [],
    });
  }

  const byId = new Map(tokens.map((token) => [token.id, token]));
  for (const token of tokens) {
    for (const ref of token.references) byId.get(ref)?.referencedBy.push(token.id);
  }

  const topLevel = new Map<string, TokenModel[]>();
  for (const token of tokens) {
    const key = token.path[0];
    const list = topLevel.get(key);
    if (list) list.push(token);
    else topLevel.set(key, [token]);
  }
  const groups = new Map(
    [...topLevel].map(([key, list]) => [key, buildGroup([key], list, descriptions, groupTokens)])
  );

  // Группы по id (`core.color`): раздел можно собрать и из вложенной группы, не только из верхней.
  const groupsById = new Map<string, GroupModel>();
  const indexGroups = (group: GroupModel) => {
    groupsById.set(group.id, group);
    group.groups.forEach(indexGroups);
  };
  groups.forEach(indexGroups);

  // Раздел без списка `tokens` (опечатка в конфиге) сайт не роняет: о нём скажет `tokenbook check`.
  const sectionConfigs = (config.sections ?? []).filter(
    (section) =>
      isObject(section) &&
      typeof section.id === 'string' &&
      Array.isArray(section.tokens) &&
      section.tokens.length > 0 &&
      section.tokens.every((item) => typeof item === 'string')
  );
  const covered = new Set(sectionConfigs.flatMap((section) => section.tokens));
  const explicitCount = sectionConfigs.length;
  const sectionIds = new Set(sectionConfigs.map(({ id }) => id));
  // Группы, уже указанные в конфиге, второй раз не добавляем.
  const automatic = [...groups.values()]
    .filter((group) => !covered.has(group.id))
    .flatMap((group) => autoSections(group))
    .filter((section) => !section.tokens.some((id) => covered.has(id)));
  const automaticIds = new Set(automatic.map(({ id }) => id));
  for (const section of automatic) {
    let id = section.id;
    if (sectionIds.has(id)) {
      let suffix = 2;
      do {
        id = `${section.id}-${suffix++}`;
      } while (sectionIds.has(id) || automaticIds.has(id));
    }
    sectionIds.add(id);
    sectionConfigs.push({ ...section, id });
  }

  const sections: SectionModel[] = sectionConfigs
    .map((section, index) => {
      const sectionGroups = [...new Set(section.tokens)]
        .map((key) => groupsById.get(key))
        .filter((group): group is GroupModel => Boolean(group))
        .filter(
          (group, _, groups) => !groups.some((parent) => group.id.startsWith(parent.id + '.'))
        )
        .map((group) => {
          if ((index < explicitCount && section.automatic !== true) || !covered.size) return group;
          const tokens = allTokens(group);
          const remaining = tokens.filter(
            ({ path }) =>
              !path.some((_, depth) => {
                const id = path.slice(0, depth + 1).join('.');
                return id !== group.id && covered.has(id);
              })
          );
          return remaining.length === tokens.length
            ? group
            : buildGroup(group.path, remaining, descriptions, groupTokens);
        });
      // Имя и вид определяет последний сегмент пути: `core.radius` — это «radius».
      const firstKey = section.tokens[0].split('.').at(-1)!;
      return {
        id: section.id,
        title: section.title ?? sectionTitle(firstKey, config.locale),
        description: section.description ?? sectionGroups[0]?.description,
        view: section.view ?? config.views?.[firstKey] ?? detectView(firstKey, sectionGroups),
        groups: sectionGroups,
        count: sectionGroups.reduce((sum, group) => sum + countTokens(group), 0),
        ...(section.hidden ? { hidden: true } : {}),
      };
    })
    .filter((section) => section.count > 0 && (preview || !section.hidden));

  const surfaces = new Map<string, string>();
  for (const [mode, ref] of Object.entries(config.themeSurface ?? {})) {
    if (typeof ref !== 'string') continue;
    const id = configTokenReference(ref);
    const token = tokens.find((item) => item.id === id);
    surfaces.set(mode, token?.modes[mode]?.css ?? ref);
  }
  const themeSurfaces = Object.fromEntries(surfaces);

  const publish = {
    rules: config.publish?.rules !== false,
    changelog: config.publish?.changelog !== false,
    agents: config.publish?.agents !== false,
    css: config.publish?.css !== false,
    audit: config.publish?.audit !== false,
  };
  const unpublished = (on: boolean) => !on && !preview;
  const visible = new Set(
    sections.flatMap((section) => section.groups.flatMap(allTokens)).map((token) => token.id)
  );
  const hiddenTokenGroups = sectionConfigs
    .filter((section) => section.hidden)
    .flatMap((section) => section.tokens);
  const changelog =
    skipChangelog || unpublished(publish.changelog) ? [] : await loadChangelog(config);

  return {
    ...(hiddenTokenGroups.length > 0 ? { hiddenTokenGroups } : {}),
    ...(config.designMd ? { designMd: config.designMd } : {}),
    title: config.title ?? 'Tokenbook',
    brand: await loadBrand(config),
    generate: config.generate?.length ? config.generate : [{ format: DEFAULT_GENERATE_FORMAT }],
    // TOKENBOOK_MCP=off|on — переопределение флагом `--mcp` / `--no-mcp` команд dev, build, start.
    mcp:
      process.env.TOKENBOOK_MCP === 'off'
        ? 'off'
        : process.env.TOKENBOOK_MCP === 'on'
          ? 'public'
          : mcpMode(config.mcp),
    mcpTools: flags(MCP_TOOLS, config.mcpTools),
    audit: flags(AUDIT_CHECKS, config.audit),
    usageScan: (config.usage?.length ?? 0) > 0,
    context: {
      files: flags(CONTEXT_FILES, config.context?.files),
      include: flags(CONTEXT_PARTS, config.context?.include),
      dir: config.context?.dir ?? '',
      sync: true,
    },
    site: flags(SITE_BLOCKS, config.site),
    card: flags(CARD_BLOCKS, config.card),
    description: config.description,
    locale: config.locale,
    strings: await loadTranslations(config),
    locales: [
      ...new Set([
        config.locale,
        ...(config.locales ?? defaultLocales(config)).filter((item) =>
          knownLocales(config).includes(item)
        ),
      ]),
    ],
    modes,
    surfaces: themeSurfaces,
    sections,
    links: (config.links ?? []).filter((link) => !link.hidden),
    versions: config.versions ?? [],
    contrast: computeContrast(tokens, modes, themeSurfaces, config),
    rules: unpublished(publish.rules) ? {} : await loadRules(config),
    code: config.code ?? [],
    pages: await loadPages(config),
    changelog: preview ? changelog : visibleChangelog(changelog, hiddenTokenGroups, visible),
    count: visible.size,
    version: VERSION,
    publish,
    preview,
  };
}

export function loadProjectModel(source: string | TokenbookConfig, cwd?: string) {
  return readConfiguredProject(source, cwd, async (config) => ({
    config,
    model: await buildModelFromFiles(config),
  }));
}

export async function loadTokenbook(config: string | TokenbookConfig, cwd?: string) {
  const { model } = await loadProjectModel(config, cwd);
  return model;
}
