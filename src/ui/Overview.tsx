import {
  ArrowTopRightOnSquareIcon,
  BookOpenIcon,
  ClockIcon,
  CodeBracketIcon,
  Cog6ToothIcon,
  CpuChipIcon,
  QuestionMarkCircleIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import { Badge } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';
import { allTokens } from '../core/tree.ts';
import type { SectionModel, TokenbookModel, TokenModel } from '../core/types.ts';
import { modeTitle, type Messages } from '../i18n.ts';
import { getAuditMessages } from '../i18n-audit.ts';
import { getHelpMessages } from '../i18n-help.ts';
import { AGENTS, AUDIT, CHANGELOG, CSS, HELP, href, RULES, SETTINGS } from './Sidebar.tsx';
import LinkButton from './LinkButton.tsx';
import StatCards from './StatCards.tsx';
import { auditEntries, auditScore, auditTokens } from '../core/audit.ts';
import { languageName } from '../i18n-custom.ts';
import { getUiMessages } from '../i18n-ui.ts';
import { firstValue, sectionHref } from './utils.ts';

const accent = 'tb:bg-primary-300';

/** Образец раздела: у каждого вида и у типичных разделов — свой, чтобы карточки не сливались. */
const Preview = ({ section, model }: { section: SectionModel; model: TokenbookModel }) => {
  const tokens = section.groups.flatMap(allTokens);
  const key = `${section.id} ${section.groups.map((group) => group.id).join(' ')}`;

  if (section.view === 'color') {
    // По одному яркому образцу из каждой шкалы.
    const scales = new Map<string, TokenModel[]>();
    for (const token of tokens) {
      const scale = token.path.slice(0, -1).join('.');
      scales.set(scale, [...(scales.get(scale) ?? []), token]);
    }
    const list = [...scales.values()]
      .filter((scale) => scale.length >= 3)
      .map((scale) => scale[Math.floor(scale.length * 0.6)])
      .slice(0, 6);
    return (
      <span className='tb:flex tb:-space-x-8'>
        {list.map((token) => (
          <span
            key={token.id}
            className='tb:border-secondary-200 tb:block tb:size-32 tb:rounded-999 tb:border'
            style={{ background: token.modes[model.modes[0]]?.css ?? firstValue(token).css }}
          />
        ))}
      </span>
    );
  }
  if (section.view === 'typography') {
    const family = tokens.find((token) => token.type === 'fontFamily');
    return (
      <span
        className='tb:text-text-primary tb:text-[40px] tb:leading-[40px] tb:font-medium'
        style={{ fontFamily: family ? firstValue(family).css : undefined }}
      >
        Aa
      </span>
    );
  }
  if (section.view === 'shadow') {
    return (
      <span
        className='tb:block tb:h-48 tb:w-80 tb:rounded-8 tb:bg-white'
        style={{ boxShadow: firstValue(tokens[Math.floor(tokens.length / 2)]).css }}
      />
    );
  }
  const gradient = tokens.find((token) => token.type === 'gradient');
  if (gradient) {
    return (
      <span
        className='tb:block tb:h-40 tb:w-80 tb:rounded-8'
        style={{ background: firstValue(gradient).css }}
      />
    );
  }
  if (section.view === 'radius') {
    return (
      <span className='tb:border-primary-300 tb:bg-primary-50 tb:block tb:size-48 tb:rounded-tl-16 tb:border-t-2 tb:border-l-2' />
    );
  }
  if (section.view === 'stroke') {
    return (
      <span className='tb:flex tb:w-64 tb:flex-col tb:gap-y-8'>
        {[1, 2, 4].map((height) => (
          <span
            key={height}
            className={`${accent} tb:block tb:w-full tb:rounded-999`}
            style={{ height }}
          />
        ))}
      </span>
    );
  }
  if (section.view === 'opacity') {
    return (
      <span className='tb:flex tb:gap-x-4'>
        {[0.2, 0.4, 0.7, 1].map((opacity) => (
          <span
            key={opacity}
            className='tb:block tb:size-20 tb:rounded-4'
            style={{ background: '#000', opacity }}
          />
        ))}
      </span>
    );
  }
  if (section.view === 'breakpoint') {
    return (
      <svg
        viewBox='0 0 80 48'
        className='tb:h-48 tb:w-80'
        fill='none'
        aria-hidden
      >
        {[
          { x: 4, width: 10, height: 20 },
          { x: 19, width: 20, height: 28 },
          { x: 44, width: 32, height: 38 },
        ].map(({ x, width, height }) => (
          <rect
            key={x}
            x={x}
            y={43 - height}
            width={width}
            height={height}
            rx='3'
            className='tb:stroke-primary-300'
            strokeWidth='2'
          />
        ))}
      </svg>
    );
  }
  if (section.view === 'motion' || /animation|motion|transition/.test(key)) {
    return (
      <svg
        viewBox='0 0 80 48'
        className='tb:h-48 tb:w-80'
        fill='none'
        aria-hidden
      >
        <path
          d='M4 42 C 36 42, 44 6, 76 6'
          className='tb:stroke-primary-300'
          strokeWidth='3'
          strokeLinecap='round'
        />
        <circle
          cx='4'
          cy='42'
          r='3'
          className='tb:fill-primary-300'
        />
        <circle
          cx='76'
          cy='6'
          r='3'
          className='tb:fill-primary-300'
        />
      </svg>
    );
  }
  if (/column/.test(key)) {
    return (
      <svg
        viewBox='0 0 80 48'
        className='tb:h-48 tb:w-80'
        fill='none'
        aria-hidden
      >
        <rect
          x='4'
          y='5'
          width='72'
          height='38'
          rx='4'
          className='tb:stroke-primary-300'
          strokeWidth='2'
        />
        {[12, 27, 42, 57].map((x) => (
          <rect
            key={x}
            x={x}
            y='11'
            width='11'
            height='26'
            rx='2'
            className='tb:fill-primary-300'
            fillOpacity='0.35'
          />
        ))}
      </svg>
    );
  }
  if (/container/.test(key)) {
    return (
      <svg
        viewBox='0 0 80 48'
        className='tb:h-48 tb:w-80'
        fill='none'
        aria-hidden
      >
        <rect
          x='4'
          y='5'
          width='72'
          height='38'
          rx='4'
          className='tb:stroke-primary-300'
          strokeWidth='2'
          strokeDasharray='3 4'
        />
        <rect
          x='18'
          y='5'
          width='44'
          height='38'
          rx='4'
          className='tb:stroke-primary-300'
          strokeWidth='2'
        />
        <path
          d='M25 16 H55 M25 24 H55 M25 32 H44'
          className='tb:stroke-primary-300'
          strokeWidth='2'
          strokeLinecap='round'
        />
      </svg>
    );
  }
  if (section.view === 'table') {
    return (
      <span className='tb:flex tb:w-72 tb:flex-col tb:gap-y-6'>
        {[100, 80, 90].map((width) => (
          <span
            key={width}
            className='tb:bg-primary-300 tb:block tb:h-8 tb:rounded-4'
            style={{ width: `${width}%` }}
          />
        ))}
      </span>
    );
  }
  return (
    <span className='tb:flex tb:h-44 tb:items-end tb:gap-x-4'>
      {[8, 14, 20, 28, 40].map((height) => (
        <span
          key={height}
          className='tb:bg-primary-300 tb:block tb:w-8 tb:rounded-4'
          style={{ height }}
        />
      ))}
    </span>
  );
};

interface OverviewProps {
  model: TokenbookModel;
  route: string;
  /** Язык → адрес этой страницы на нём. */
  locales?: { id: string; href: string }[];
  t: Messages;
}

const cardClass =
  'tb:border-secondary-200 tb:hover:border-primary-300 tb:flex tb:h-full tb:rounded-16 tb:border tb:transition-colors tb:duration-150';

/**
 * Сетка на 6 колонок: полный ряд — по 3 карточки, неполный хвост делится поровну (2 по половине,
 * 1 — на весь ряд, а при остатке 1 последние 4 идут по 2 в ряд), поэтому дыр справа не остаётся.
 * На средней ширине — по 2, нечётная последняя карточка занимает весь ряд.
 */
const cardSpan = (index: number, total: number) => {
  const left = total - index;
  const rest = total % 3;
  const sm = total % 2 === 1 && left === 1 ? 'tb:sm-min:col-span-6' : 'tb:sm-min:col-span-3';
  const lg =
    total === 1
      ? 'tb:lg-min:col-span-6'
      : (rest === 2 && left <= 2) || (rest === 1 && left <= 4)
        ? 'tb:lg-min:col-span-3'
        : 'tb:lg-min:col-span-2';
  return `${sm} ${lg}`;
};

const gridClass = 'tb:sm-min:grid-cols-6 tb:grid tb:grid-cols-1 tb:gap-12';

const BlockTitle = ({ children }: { children: string }) => (
  <h2 className='tb:text-h24 tb:text-text-primary tb:mb-16'>{children}</h2>
);

const Overview = ({ model, route, locales = [], t }: OverviewProps) => {
  const guides = [
    ...(model.publish.css || model.preview
      ? [
          {
            id: CSS,
            Icon: CodeBracketIcon,
            title: t.cssPage,
          },
        ]
      : []),
    ...(model.count > 0 && (model.publish.audit || model.preview)
      ? [
          {
            id: AUDIT,
            Icon: ShieldCheckIcon,
            title: getAuditMessages(model).title,
          },
        ]
      : []),
    ...(Object.keys(model.rules).length > 0 || model.preview
      ? [
          {
            id: RULES,
            Icon: BookOpenIcon,
            title: t.guidelines,
          },
        ]
      : []),
    ...(model.publish.agents || model.preview
      ? [
          {
            id: AGENTS,
            Icon: CpuChipIcon,
            title: t.forAgents,
          },
        ]
      : []),
    ...(model.changelog.length > 0
      ? [
          {
            id: CHANGELOG,
            Icon: ClockIcon,
            title: t.changelog,
          },
        ]
      : []),
  ];
  // Настройки и помощь есть только в dev — они идут в тот же блок, что и гайдлайн с кодом.
  const devPages = model.preview
    ? [
        {
          id: SETTINGS,
          Icon: Cog6ToothIcon,
          title: t.settings,
        },
        {
          id: HELP,
          Icon: QuestionMarkCircleIcon,
          title: getHelpMessages(model.locale).title,
        },
      ]
    : [];
  const audit =
    model.count > 0 && (model.publish.audit || model.preview) ? auditTokens(model) : null;
  // APCA — справка внутри «Контраста текста», своего статуса у неё нет: в счёт проверок не входит.
  const audits = audit ? auditEntries(audit).filter((entry) => entry.id !== 'apca') : [];
  const score = audit ? auditScore(audit) : null;
  // Темы: сколько токенов задано в каждой и сколько из них отличается от основной.
  const tokens = model.sections.flatMap((section) => section.groups.flatMap(allTokens));
  const [baseMode] = model.modes;
  const themeStats = model.modes.map((mode) => {
    const inMode = tokens.filter((token) => Object.hasOwn(token.modes, mode));
    const changed = inMode.filter(
      (token) => mode !== baseMode && token.modes[mode]?.css !== token.modes[baseMode]?.css
    );
    return { mode, count: inMode.length, changed: changed.length };
  });
  const auditWarnings = audits.filter((entry) => entry.level === 'warning').length;
  const auditInfos = audits.filter((entry) => entry.level === 'info').length;
  return (
    <div className='tb:flex tb:flex-col tb:gap-y-48'>
      <header className='tb:flex tb:flex-col tb:gap-y-16'>
        <h1 className='tb:text-h32 tb:desktop:text-h48 tb:text-text-primary tb:tracking-[-0.02em]'>
          {model.title}
        </h1>
        {model.description && (
          <p className='tb:text-t16 tb:desktop:text-t20 tb:text-text-primary tb:max-w-680'>
            {model.description}
          </p>
        )}
      </header>

      <section>
        <h2 className='tb:text-h24 tb:text-text-primary tb:mb-16 tb:flex tb:items-center tb:gap-x-8'>
          {t.styles}
          <Badge
            size='xs'
            color='primary'
            theme='filled'
            title={t.tokensCount(model.count)}
            className='tb:*:min-w-0!'
          >
            {model.count}
          </Badge>
        </h2>
        <ul className={gridClass}>
          {model.sections.map((section, index) => (
            <li
              key={section.id}
              className={cardSpan(index, model.sections.length)}
            >
              <Link
                href={sectionHref(route, section.id)}
                className={`${cardClass} tb:flex-col tb:gap-y-12 tb:p-8`}
              >
                <span className='tb:bg-secondary-50 tb:flex tb:h-96 tb:items-center tb:justify-center tb:overflow-hidden tb:rounded-12'>
                  <Preview
                    section={section}
                    model={model}
                  />
                </span>
                <span className='tb:flex tb:items-baseline tb:justify-between tb:gap-x-8 tb:px-8 tb:pb-8'>
                  <span className='tb:text-tm16 tb:text-text-primary'>{section.title}</span>
                  <span className='tb:text-t12 tb:text-text-primary tb:shrink-0'>
                    {t.tokensCount(section.count)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {model.modes.length > 1 && (
        <section>
          <BlockTitle>{t.themes}</BlockTitle>
          <StatCards
            of={t.statOf}
            items={themeStats.map(({ mode, count, changed }) =>
              mode === baseMode
                ? {
                    label: t.themeBase(modeTitle(mode, model)),
                    part: count,
                    total: model.count,
                    tone: 'primary' as const,
                  }
                : {
                    label: t.themeChanged(modeTitle(mode, model)),
                    part: changed,
                    total: count,
                    tone: 'primary' as const,
                  }
            )}
          />
        </section>
      )}

      {audits.length > 0 && (
        <section>
          <BlockTitle>{getAuditMessages(model).title}</BlockTitle>
          <StatCards
            of={t.statOf}
            items={[
              {
                label: getAuditMessages(model).stats.checks,
                part: audits.length - auditWarnings - auditInfos,
                total: audits.length,
                tone: 'success',
              },
              {
                label: getAuditMessages(model).stats.violations,
                part: auditWarnings,
                total: audits.length,
                tone: auditWarnings > 0 ? 'danger' : 'success',
              },
              {
                label: getAuditMessages(model).stats.review,
                part: auditInfos,
                total: audits.length,
                tone: auditInfos > 0 ? 'warning' : 'success',
              },
              ...(score
                ? [
                    {
                      label: getAuditMessages(model).stats.score,
                      part: score.score,
                      total: 100,
                      tone:
                        score.score >= 90
                          ? ('success' as const)
                          : score.score >= 70
                            ? ('warning' as const)
                            : ('danger' as const),
                    },
                  ]
                : []),
            ]}
          />
        </section>
      )}

      {[{ title: t.overviewLinks, items: [...guides, ...devPages] }].map(
        ({ title, items }) =>
          items.length > 0 && (
            <section key={title}>
              <BlockTitle>{title}</BlockTitle>
              <ul className={gridClass}>
                {items.map(({ id, Icon, title: name }, index) => (
                  <li
                    key={id}
                    className={cardSpan(index, items.length)}
                  >
                    <Link
                      href={href(route, id)}
                      className={`${cardClass} tb:flex-col tb:gap-y-12 tb:p-8`}
                    >
                      <span className='tb:bg-secondary-50 tb:text-primary-400 tb:flex tb:h-96 tb:items-center tb:justify-center tb:rounded-12'>
                        <Icon className='tb:size-32' />
                      </span>
                      <span className='tb:px-8 tb:pb-8'>
                        <span className='tb:text-tm16 tb:text-text-primary'>{name}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )
      )}

      {model.links.length > 0 && (
        <section>
          <BlockTitle>{t.links}</BlockTitle>
          <ul className={gridClass}>
            {model.links.map((link, index) => (
              <li
                key={link.url}
                className={cardSpan(index, model.links.length)}
              >
                <a
                  href={link.url}
                  target='_blank'
                  rel='noreferrer'
                  className={`${cardClass} tb:items-center tb:justify-between tb:gap-x-12 tb:p-16`}
                >
                  <span className='tb:text-tm16 tb:text-text-primary tb:truncate'>
                    {link.title}
                  </span>
                  <ArrowTopRightOnSquareIcon className='tb:text-text-secondary tb:size-16 tb:shrink-0' />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {locales.length > 1 && (
        <section>
          <BlockTitle>{getUiMessages(model).languagesTitle}</BlockTitle>
          <ul className='tb:flex tb:flex-wrap tb:gap-8'>
            {locales.map((option) => (
              <li key={option.id}>
                <LinkButton
                  href={option.href}
                  size='s'
                  color={option.id === model.locale ? 'primary' : 'secondary'}
                  theme={option.id === model.locale ? 'light' : 'border'}
                  aria-current={option.id === model.locale ? 'true' : undefined}
                >
                  {languageName(option.id, getUiMessages(model).languageNames, option.id)}
                </LinkButton>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default Overview;
