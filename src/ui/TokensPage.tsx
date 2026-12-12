import { Suspense } from 'react';
import { auditTokens, tokenFindings } from '../core/audit.ts';
import { tokenHistory } from '../core/history.ts';
import { ruleKeysFor } from '../core/rules.ts';
import { allTokens, modelTokens, ruleTargets } from '../core/tree.ts';
import type { SectionModel, TokenbookModel, TokenModel, ViewType } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import { renderRule, type LinkOptions } from './markdown.ts';
import PageHeader from './PageHeader.tsx';
import SectionChecks from './audit/SectionChecks.tsx';
import HeadingAnchor from './HeadingAnchor.tsx';
import Rules, { RuleAdd } from './Rules.tsx';
import { AUDIT, CHANGELOG } from './Sidebar.tsx';
import TokenDialog, { type TokenCardData } from './TokenDialog.tsx';
import { TokenCreateButton } from './TokenEditButton.tsx';
import type { TokenFinding } from '../core/audit.ts';
import { cardInfo, cardTokens, href } from './utils.ts';
import { VIEWS } from './views/index.tsx';

interface TokensPageProps {
  model: TokenbookModel;
  route: string;
  links?: LinkOptions;
  cardSource?: { url: string; revision: string };
  t: Messages;
}

interface SectionBlockProps extends TokensPageProps {
  section: SectionModel;
  findings: Record<string, TokenFinding[]>;
  auditHref?: string;
}

/** Раздел на общей странице токенов: заголовок с якорем, правила, сводка проверок и вид раздела. */
const SectionBlock = ({
  model,
  section,
  route,
  links,
  t,
  findings,
  auditHref,
}: SectionBlockProps) => {
  const View = VIEWS[section.view] ?? VIEWS.table;
  // Находки по токенам раздела: по списку на токен, как ждёт сводка.
  const own = section.groups.flatMap(allTokens).flatMap((token) => {
    return Object.hasOwn(findings, token.id) ? [findings[token.id]] : [];
  });
  // Правила раздела и его корневых групп (`color`, `font`) — под заголовком; в режиме правки у раздела
  // в заголовке доступны создание токена и добавление правила.
  const rules = [...new Set([section.id, ...section.groups.map((group) => group.id)])].filter(
    (key) => Object.hasOwn(model.rules, key)
  );
  return (
    <section
      id={section.id}
      className='tb:flex tb:scroll-mt-(--tb-top) tb:flex-col tb:gap-y-24'
    >
      <header className='tb:flex tb:flex-col tb:gap-y-8'>
        <div className='tb:flex tb:flex-wrap tb:items-center tb:justify-between tb:gap-x-12 tb:gap-y-8'>
          <h2 className='tb:group/heading tb:text-h24 tb:text-text-primary'>
            {section.title}
            <HeadingAnchor
              id={section.id}
              label={t.copyLink}
              copiedLabel={t.linkCopied}
            />
          </h2>
          {model.preview && (
            <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-8'>
              <RuleAdd
                model={model}
                ruleKey={section.id}
                choices={ruleTargets(section).map((key) => ({ key, title: key }))}
              />
              <TokenCreateButton />
            </div>
          )}
        </div>
        {section.description && (
          <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{section.description}</p>
        )}
      </header>

      <SectionChecks
        findings={own}
        model={model}
        auditHref={auditHref}
      />
      {rules.map((key) => (
        <Rules
          key={key}
          ruleKey={key}
          markdown={model.rules[key]}
          model={model}
          route={route}
          links={links}
        />
      ))}

      <div>
        <View
          model={model}
          section={section}
          route={route}
          links={links}
          t={t}
        />
      </div>
    </section>
  );
};

export function tokenCardData(
  model: TokenbookModel,
  route: string,
  links: LinkOptions | undefined,
  tokens: TokenModel[],
  findings: Record<string, TokenFinding[]>,
  index?: { byId: Map<string, TokenModel>; history: ReturnType<typeof tokenHistory> }
): TokenCardData {
  const rules = Object.fromEntries(
    [...new Set(tokens.flatMap((token) => ruleKeysFor(token.path).slice(1)))]
      .filter((key) => Object.hasOwn(model.rules, key))
      .map((key) => [key, renderRule(model.rules[key], model, route, links)])
  );
  const withChangelog = model.changelog.length > 0 && (model.publish.changelog || model.preview);
  const all = index?.history ?? (withChangelog ? tokenHistory(model.changelog) : {});
  return {
    tokens: cardTokens(tokens),
    context: {
      info: cardInfo(model, tokens, index?.byId),
      findings: Object.fromEntries(
        tokens.flatMap(({ id }) => (Object.hasOwn(findings, id) ? [[id, findings[id]]] : []))
      ),
      history: Object.fromEntries(
        tokens.flatMap(({ id }) => (Object.hasOwn(all, id) ? [[id, all[id]]] : []))
      ),
      rules,
    },
  };
}

/** Все разделы на одной странице, с якорями и общим окном карточки. */
const TokensPage = ({ model, route, links, cardSource, t }: TokensPageProps) => {
  const entries = modelTokens(model);
  const sectionOf = Object.fromEntries(entries.map(({ token, section }) => [token.id, section.id]));
  const sectionViews: Record<string, ViewType> = Object.fromEntries(
    model.sections.map((section) => [section.id, section.view])
  );
  const findings = tokenFindings(auditTokens(model), model);
  const inline = cardSource
    ? undefined
    : tokenCardData(
        model,
        route,
        links,
        entries.map(({ token }) => token),
        findings
      );
  const auditHref = model.publish.audit || model.preview ? href(route, AUDIT) : undefined;
  const withChangelog = model.changelog.length > 0 && (model.publish.changelog || model.preview);

  return (
    <article className='tb:flex tb:flex-col tb:gap-y-64'>
      <PageHeader
        title={t.styles}
        action={model.preview && model.sections.length === 0 ? <TokenCreateButton /> : undefined}
        help={{ topic: 'tokens' }}
      />

      {model.sections.map((section) => (
        <SectionBlock
          key={section.id}
          model={model}
          section={section}
          route={route}
          links={links}
          t={t}
          findings={findings}
          auditHref={auditHref}
        />
      ))}

      <Suspense fallback={null}>
        <TokenDialog
          tokens={inline?.tokens}
          source={
            cardSource ? { ...cardSource, sections: model.sections.map(({ id }) => id) } : undefined
          }
          context={{
            locale: model.locale,
            modes: model.modes,
            surfaces: model.surfaces,
            route,
            view: model.sections[0]?.view ?? 'table',
            sectionViews,
            sectionOf,
            local: true,
            auditHref,
            changelogHref: withChangelog ? href(route, CHANGELOG) : undefined,
            code: model.code,
            blocks: model.card,
            ...inline?.context,
            basePath: links?.basePath ?? '',
          }}
        />
      </Suspense>
    </article>
  );
};

export default TokensPage;
