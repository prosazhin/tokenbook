import { TOKENS_PAGE } from '../core/features.ts';
import { colorAlpha, luminance } from '../core/format.ts';
import { cssUsage, cssVarLabel } from '../core/usage.ts';
import { modelTokens } from '../core/tree.ts';
import type {
  GroupModel,
  ModeValue,
  SectionModel,
  TokenbookModel,
  TokenModel,
} from '../core/types.ts';

/** Подложка образца тени: светлая в любой теме сайта, иначе тень не видно. */
export const SHADOW_STAGE = '#f1f3f6';

/** Имя токена относительно группы: `color.gray.blue.500` в группе `color.gray` → `blue.500`. */
export const relativeName = (token: TokenModel, base: GroupModel | string[]) => {
  const path = Array.isArray(base) ? base : base.path;
  return token.path.slice(path.length).join('.') || token.name;
};

export const anchor = (group: GroupModel) => group.path.join('-');

/** Якорь блока проверки на странице «Аудит»: заголовок, ссылка из сводки и пункт меню. */
export const checkAnchor = (id: string) => `check-${id}`;

/**
 * Токены для окна карточки (клиентский компонент): без исходного значения DTCG и без имён в коде. Карточке
 * нужны CSS-значение и цепочка ссылок, а имена она строит сама по шаблонам из `context.code`. Эти данные лежат
 * в каждой странице несколько раз, поэтому лишнее в них стоит дорого.
 */
export const cardTokens = (tokens: TokenModel[]): Record<string, TokenModel> =>
  Object.fromEntries(
    tokens.map((token) => [
      token.id,
      {
        ...token,
        code: [],
        modes: Object.fromEntries(
          Object.entries(token.modes).map(([mode, value]) => [
            mode,
            {
              css: value.css,
              aliases: value.aliases,
              ...(value.fields ? { fields: value.fields } : {}),
            } as ModeValue,
          ])
        ),
      },
    ])
  );

/** Адрес страницы внутри документации: `href('/tokens', 'colors')` → `/tokens/colors`. */
export const href = (route: string, id?: string) => (id ? `${route}/${id}` : route || '/');

/** Раздел токенов — якорь на общей странице: `/tokens#colors`. */
export const sectionHref = (route: string, sectionId: string) =>
  `${href(route, TOKENS_PAGE)}#${sectionId}`;

/** Карточка токена — диалог на общей странице токенов: `/tokens?token=color.blue.600`. Раздел не нужен, но остаётся в подписи для вызовов. */
export const cardHref = (route: string, _sectionId: string, id: string) =>
  `${href(route, TOKENS_PAGE)}?token=${encodeURIComponent(id)}`;

/** Правка токена (режим правки): та же страница, окно открывается по `?edit=<id>`. */
export const editHref = (route: string, _sectionId: string, id: string) =>
  `${href(route, TOKENS_PAGE)}?edit=${encodeURIComponent(id)}`;

/** Тип и первое значение токенов, с которыми связаны переданные: для таблицы ссылок в карточке. */
export const cardInfo = (
  model: TokenbookModel,
  tokens: TokenModel[],
  byId = new Map(modelTokens(model).map(({ token }) => [token.id, token]))
) => {
  const info: Record<string, { type: string; css: string }> = {};
  for (const id of new Set(
    tokens.flatMap((token) => [...token.references, ...token.referencedBy])
  )) {
    const other = byId.get(id);
    if (other) info[id] = { type: other.type, css: firstValue(other)?.css ?? '' };
  }
  return info;
};

export const tokenHref = (route: string, section: SectionModel, token: TokenModel) =>
  cardHref(route, section.id, token.id);

/** Что копируется по клику — см. `cssUsage`. */
export const copyText = cssUsage;

/** Имя переменной для подписи — см. `cssVarLabel`. */
export const varName = cssVarLabel;

/** Первое значение токена — для токенов без тем и для превью. */
export const firstValue = (token: TokenModel) => Object.values(token.modes)[0];

const DEFAULT_SURFACES: Record<string, string> = { light: '#ffffff', dark: '#0f172a' };

/** Фон, на котором показываются цвета темы. */
export const surfaceFor = (mode: string, surfaces: Record<string, string>) =>
  surfaces[mode] ?? DEFAULT_SURFACES[mode] ?? (/dark|night/i.test(mode) ? '#0f172a' : '#ffffff');

/** Цвет подписи поверх образца цвета: белый или тёмный — тот, у кого контраст выше (порог яркости ≈ 0,2). */
export const textOn = (css: string): 'dark' | 'light' => {
  if (colorAlpha(css) < 0.5) return 'dark';
  const value = luminance(css);
  return value !== null && value < 0.2 ? 'light' : 'dark';
};

/** Все группы с токенами в порядке обхода (сама группа, затем вложенные). */
export const flattenGroups = (group: GroupModel): GroupModel[] => [
  ...(group.tokens.length > 0 ? [group] : []),
  ...group.groups.flatMap(flattenGroups),
];

/** Блоки страницы: группы с токенами и их заголовки (пустой — у корня единственной группы). */
export const sectionBlocks = (section: SectionModel) =>
  section.groups.flatMap((root) =>
    flattenGroups(root).map((group) => ({
      group,
      title: group.path.slice(section.groups.length > 1 ? 0 : root.path.length).join('.'),
    }))
  );

/** Корень кадров анимаций (`keyframes`): кадры показываются одним блоком, по карточке на анимацию. */
export const KEYFRAMES_ROOT = /^keyframes?$/i;

const findGroup = (
  groups: GroupModel[],
  test: (group: GroupModel) => boolean
): GroupModel | undefined => {
  for (const group of groups) {
    if (test(group)) return group;
    const inner = findGroup(group.groups, test);
    if (inner) return inner;
  }
  return undefined;
};

/** Блоки раздела движения: группы кадров (`keyframes.show.from`) сворачиваются в один блок `keyframes`. */
export const motionBlocks = (section: SectionModel) => {
  const out: { group: GroupModel; title: string }[] = [];
  for (const block of sectionBlocks(section)) {
    const root = block.group.path[0] ?? '';
    if (!KEYFRAMES_ROOT.test(root)) {
      out.push(block);
      continue;
    }
    if (out.some(({ group }) => group.path.length === 1 && group.path[0] === root)) continue;
    const group = findGroup(
      section.groups,
      (item) => item.path.length === 1 && item.path[0] === root
    );
    if (group) out.push({ group, title: root });
  }
  return out;
};

const isThemedGroup = (group: GroupModel) => group.tokens.some((token) => token.themed);

/** Блоки, которые вид раздела показывает с заголовками, — для навигации и самих видов. */
export const navBlocks = (section: SectionModel) => {
  const blocks = sectionBlocks(section);
  switch (section.view) {
    case 'breakpoint':
      return [];
    case 'color':
      return [
        ...blocks.filter(({ group }) => isThemedGroup(group)),
        ...blocks.filter(({ group }) => !isThemedGroup(group)),
      ];
    case 'typography':
      return blocks.filter(
        ({ group }) => !group.tokens.every((token) => token.type === 'fontFamily')
      );
    case 'motion':
      return motionBlocks(section);
    default:
      return blocks;
  }
};
