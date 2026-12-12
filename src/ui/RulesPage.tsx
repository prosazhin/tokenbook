import { SectionLinkButton } from './LinkButton.tsx';
import { Suspense } from 'react';
import { OVERVIEW_RULE } from '../core/rules.ts';
import { allTokens, ruleKeysFor, ruleTargets } from '../core/tree.ts';
import type { SectionModel, TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import { renderRule, type LinkOptions } from './markdown.ts';
import PageHeader from './PageHeader.tsx';
import StatCards from './StatCards.tsx';
import Rules, { RuleAdd } from './Rules.tsx';
import TokenDialog from './TokenDialog.tsx';
import { auditTokens, tokenFindings } from '../core/audit.ts';
import { AUDIT } from './Sidebar.tsx';
import { cardInfo, cardTokens, href, sectionHref } from './utils.ts';
import { Heading } from './views/shared.tsx';

interface RulesPageProps {
  model: TokenbookModel;
  route: string;
  links?: LinkOptions;
  t: Messages;
}

/** Правила раздела: свои и корневых групп — сверху, вложенных групп и токенов — по порядку токенов. */
export const sectionRules = (model: TokenbookModel, section: SectionModel) => {
  const top = [...new Set([section.id, ...section.groups.map((group) => group.id)])].filter((key) =>
    Object.hasOwn(model.rules, key)
  );
  const nested = [
    ...new Set(
      section.groups.flatMap(allTokens).flatMap((token) => ruleKeysFor(token.path).slice(1))
    ),
  ].filter((key) => Object.hasOwn(model.rules, key) && !top.includes(key));
  return { top, nested };
};

/** Страница «Правила»: весь гайдлайн в одном месте — общие правила, затем по разделам. */
const RulesPage = ({ model, route, links, t }: RulesPageProps) => {
  const tokens = new Map(
    model.sections.flatMap((section) =>
      section.groups.flatMap(allTokens).map((token) => [token.id, { token, section }] as const)
    )
  );
  const sections = model.sections.map((section) => ({ section, ...sectionRules(model, section) }));
  const withRules = sections.filter(({ top, nested }) => top.length + nested.length > 0);
  // В режиме правки видны и разделы без правил: у каждого справа от заголовка кнопка «Добавить правило».
  const shown = model.preview ? sections : withRules;
  const missing = sections.length - withRules.length;
  // Токены, на которые распространяется хотя бы одно правило (свое, группы или раздела).
  const covered = [...tokens.values()].filter(({ token, section }) =>
    [section.id, ...ruleKeysFor(token.path)].some((key) => Object.hasOwn(model.rules, key))
  ).length;
  return (
    <article className='tb:flex tb:flex-col tb:gap-y-48'>
      <div className='tb:flex tb:flex-col tb:gap-y-24'>
        <PageHeader
          title={t.guidelines}
          help={{ topic: 'rules' }}
        />

        <StatCards
          of={t.statOf}
          items={[
            {
              label: t.rulesCount,
              part: covered,
              total: tokens.size,
              tone: 'primary',
            },
            {
              label: t.rulesSections,
              part: withRules.length,
              total: sections.length,
              tone: 'success',
            },
            ...(model.preview
              ? [
                  {
                    label: t.rulesMissing,
                    part: missing,
                    total: sections.length,
                    tone: missing > 0 ? ('warning' as const) : ('success' as const),
                  },
                ]
              : []),
          ]}
        />
      </div>

      {(model.rules[OVERVIEW_RULE] || model.preview) && (
        <section>
          <Heading
            id='general'
            t={t}
            action={
              <RuleAdd
                model={model}
                ruleKey={OVERVIEW_RULE}
              />
            }
          >
            {t.rulesGeneral}
          </Heading>
          <Rules
            ruleKey={OVERVIEW_RULE}
            markdown={model.rules[OVERVIEW_RULE]}
            model={model}
            route={route}
            links={links}
          />
        </section>
      )}

      {shown.map(({ section, top, nested }) => (
        <section key={section.id}>
          <Heading
            id={section.id}
            t={t}
            action={
              <div className='tb:flex tb:items-center tb:gap-x-8'>
                <RuleAdd
                  model={model}
                  ruleKey={section.id}
                  choices={ruleTargets(section).map((key) => ({ key, title: key }))}
                />
                <SectionLinkButton
                  href={sectionHref(route, section.id)}
                  label={t.rulesOpenTokens(section.title)}
                />
              </div>
            }
          >
            {section.title}
          </Heading>
          <div className='tb:flex tb:flex-col tb:gap-y-24'>
            {top.map((key) => (
              <Rules
                key={key}
                ruleKey={key}
                markdown={model.rules[key]}
                model={model}
                route={route}
                links={links}
              />
            ))}
            {nested.map((key) => (
              <div
                key={key}
                className='tb:flex tb:flex-col tb:gap-y-8'
              >
                <h3 className='tb:text-tm16 tb:text-text-primary'>{key}</h3>
                <Rules
                  ruleKey={key}
                  markdown={model.rules[key]}
                  model={model}
                  route={route}
                  links={links}
                />
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* Токены из правил открываются здесь же: в окне все токены сайта, а не одного раздела. */}
      <Suspense fallback={null}>
        <TokenDialog
          tokens={cardTokens([...tokens.values()].map(({ token }) => token))}
          context={{
            locale: model.locale,
            modes: model.modes,
            surfaces: model.surfaces,
            route,
            view: 'table',
            sectionViews: Object.fromEntries(
              model.sections.map((section) => [section.id, section.view])
            ),
            code: model.code,
            blocks: model.card,
            sectionOf: Object.fromEntries([...tokens].map(([id, { section }]) => [id, section.id])),
            info: cardInfo(
              model,
              [...tokens.values()].map(({ token }) => token)
            ),
            rules: Object.fromEntries(
              Object.entries(model.rules)
                .filter(([key]) => key !== OVERVIEW_RULE)
                .map(([key, markdown]) => [key, renderRule(markdown, model, route, links)])
            ),
            findings: tokenFindings(auditTokens(model), model),
            auditHref: model.publish.audit || model.preview ? href(route, AUDIT) : undefined,
            local: true,
            basePath: links?.basePath ?? '',
          }}
        />
      </Suspense>
    </article>
  );
};

export default RulesPage;
