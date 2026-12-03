import { Suspense } from 'react';
import { auditTokens, tokenFindings } from '../core/audit.ts';
import { tokenHistory } from '../core/history.ts';
import { ruleKeysFor } from '../core/rules.ts';
import { allTokens, modelTokens, ruleTargets } from '../core/tree.ts';
import type { SectionModel, TokenbookModel, ViewType } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import { renderRule, type LinkOptions } from './markdown.ts';
import PageHeader from './PageHeader.tsx';
import SectionChecks from './audit/SectionChecks.tsx';
import HeadingAnchor from './HeadingAnchor.tsx';
import Rules, { RuleAdd } from './Rules.tsx';
import { AUDIT, CHANGELOG } from './Sidebar.tsx';
import TokenDialog from './TokenDialog.tsx';
import { TokenCreateButton } from './TokenEditButton.tsx';
import type { TokenFinding } from '../core/audit.ts';
import { cardInfo, cardTokens, href } from './utils.ts';
import { VIEWS } from './views/index.tsx';

interface TokensPageProps {
  model: TokenbookModel;
  route: string;
  links?: LinkOptions;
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
    const list = findings[token.id];
    return list ? [list] : [];
  });
  // Правила раздела и его корневых групп (`color`, `font`) — под заголовком; в режиме правки у раздела
  // без правила рядом с заголовком есть кнопка «Добавить».
  const rules = [...new Set([section.id, ...section.groups.map((group) => group.id)])].filter(
    (key) => model.rules[key]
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
          <RuleAdd
            model={model}
            ruleKey={section.id}
            choices={ruleTargets(section).map((key) => ({ key, title: key }))}
          />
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

/**
 * Все токены на одной странице: разделы идут подряд, меню ведёт к ним по якорям. Одно окно
 * карточки на всю страницу, поэтому ссылки между токенами открываются на месте.
 */
const TokensPage = ({ model, route, links, t }: TokensPageProps) => {
  const entries = modelTokens(model);
  const tokens = entries.map(({ token }) => token);
  const sectionOf = Object.fromEntries(entries.map(({ token, section }) => [token.id, section.id]));
  const sectionViews: Record<string, ViewType> = Object.fromEntries(
    model.sections.map((section) => [section.id, section.view])
  );
  const cardRules = Object.fromEntries(
    [...new Set(tokens.flatMap((token) => ruleKeysFor(token.path).slice(1)))]
      .filter((key) => model.rules[key])
      .map((key) => [key, renderRule(model.rules[key], model, route, links)])
  );
  // Находки аудита: в карточках токенов и сводкой под заголовком раздела.
  const findings = tokenFindings(auditTokens(model), model);
  const auditHref = model.publish.audit || model.preview ? href(route, AUDIT) : undefined;
  // История токенов из журнала изменений: блок в карточке токена.
  const withChangelog = model.changelog.length > 0 && (model.publish.changelog || model.preview);
  const all = withChangelog ? tokenHistory(model.changelog) : {};
  const history = Object.fromEntries(
    tokens.flatMap((token) => (Object.hasOwn(all, token.id) ? [[token.id, all[token.id]]] : []))
  );

  return (
    <article className='tb:flex tb:flex-col tb:gap-y-64'>
      <PageHeader
        title={t.styles}
        action={model.preview ? <TokenCreateButton /> : undefined}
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
          tokens={cardTokens(tokens)}
          context={{
            locale: model.locale,
            modes: model.modes,
            surfaces: model.surfaces,
            route,
            view: model.sections[0]?.view ?? 'table',
            sectionViews,
            sectionOf,
            local: true,
            info: cardInfo(model, tokens),
            findings,
            auditHref,
            history,
            changelogHref: withChangelog ? href(route, CHANGELOG) : undefined,
            code: model.code,
            blocks: model.card,
            rules: cardRules,
            basePath: links?.basePath ?? '',
          }}
        />
      </Suspense>
    </article>
  );
};

export default TokensPage;
