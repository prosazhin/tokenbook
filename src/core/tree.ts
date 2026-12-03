import type { GroupModel, SectionModel, TokenbookModel, TokenModel } from './types.ts';

export const allTokens = (group: GroupModel): TokenModel[] => [
  ...group.tokens,
  ...group.groups.flatMap(allTokens),
];

export const countTokens = (group: GroupModel): number =>
  group.tokens.length + group.groups.reduce((sum, child) => sum + countTokens(child), 0);

/** Все токены модели по разделам, без повторов (токен в нескольких разделах — в первом). */
export const modelTokens = (
  model: TokenbookModel
): { token: TokenModel; section: SectionModel }[] => {
  const seen = new Set<string>();
  const list: { token: TokenModel; section: SectionModel }[] = [];
  for (const section of model.sections) {
    for (const token of section.groups.flatMap(allTokens)) {
      if (seen.has(token.id)) continue;
      seen.add(token.id);
      list.push({ token, section });
    }
  }
  return list;
};

/** Ключи правил для токена: от общей группы к самому токену (`color`, `color.text`, `color.text.primary`). */
export const ruleKeysFor = (path: string[]) =>
  path.map((_, index) => path.slice(0, index + 1).join('.'));

/** Куда у раздела можно добавить правило: сам раздел, его группы и токены (ключи — как у файлов `rules/*.md`). */
export const ruleTargets = (section: SectionModel): string[] => {
  const groups = (group: GroupModel): GroupModel[] => [group, ...group.groups.flatMap(groups)];
  return [
    ...new Set([
      section.id,
      ...section.groups.flatMap(groups).map((group) => group.id),
      ...section.groups.flatMap(allTokens).map((token) => token.id),
    ]),
  ];
};
