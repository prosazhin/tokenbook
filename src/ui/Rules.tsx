import clsx from 'clsx';
import type { TokenbookModel } from '../core/types.ts';
import { renderRule, type LinkOptions } from './markdown.ts';

interface RulesProps {
  markdown?: string;
  model: TokenbookModel;
  route: string;
  links?: LinkOptions;
  className?: string;
  /** Ключ правила (`color.text`): в режиме правки плашку можно изменить. */
  ruleKey?: string;
}

/** Редактор правил подключается только вне `tokenbook build`: в статичный сайт он не попадает. */
const loadRuleSlot = async () =>
  process.env.TOKENBOOK_BUILD === '1' ? null : (await import('./RuleEdit.tsx')).default;

/**
 * Правило из `rules/*.md` на плашке с полосой слева — один вид на всех страницах. Файлы пишет автор документации — HTML в них допустим.
 * Без текста ничего не показывает: кнопку «Добавить правило» ставит страница рядом с заголовком (`RuleAdd`).
 */
const Rules = async ({ markdown, model, route, links, className, ruleKey }: RulesProps) => {
  if (typeof markdown !== 'string' || !markdown) return null;
  const RuleSlot = await loadRuleSlot();
  const editable = RuleSlot && model.preview && ruleKey;
  const plate = (
    <aside className={clsx('tb-rule', !editable && className)}>
      <div
        className='tb-prose'
        dangerouslySetInnerHTML={{ __html: renderRule(markdown, model, route, links) }}
      />
    </aside>
  );
  return editable ? (
    <RuleSlot
      ruleKey={ruleKey}
      className={className}
    >
      {plate}
    </RuleSlot>
  ) : (
    plate
  );
};

interface RuleAddProps {
  model: TokenbookModel;
  /** Ключ правила, у которого его ещё нет; с `choices` — выбранный сначала. */
  ruleKey: string;
  /** Куда ещё можно добавить правило: раздел, группы, токены. */
  choices?: { key: string; title: string }[];
}

/** Небольшая кнопка «Добавить правило» (только `dev`) для заголовка: у правила, которого ещё нет, или с выбором, к чему оно. */
export const RuleAdd = async ({ model, ruleKey, choices }: RuleAddProps) => {
  const RuleSlot = await loadRuleSlot();
  if (!RuleSlot || !model.preview) return null;
  const free = choices?.filter((choice) => !Object.hasOwn(model.rules, choice.key));
  if (!free && Object.hasOwn(model.rules, ruleKey)) return null;
  if (free && free.length === 0) return null;
  return (
    <RuleSlot
      ruleKey={free ? free[0].key : ruleKey}
      choices={free}
    />
  );
};

export default Rules;
