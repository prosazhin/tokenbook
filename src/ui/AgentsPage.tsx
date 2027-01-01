import { ChevronDownIcon } from '@heroicons/react/16/solid';
import { CommandLineIcon, DocumentTextIcon, LinkIcon } from '@heroicons/react/24/outline';
import { Badge } from '@prosazhin/pbcomponents';
import { contextFiles, enabledContextFiles } from '../core/context.ts';
import { MCP_TOOLS, type ContextFile, type McpToolId } from '../core/features.ts';
import type { TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import ContextTabs from './ContextTabs.tsx';
import CopyButton from './CopyButton.tsx';
import PageHeader from './PageHeader.tsx';
import PageTabs from './PageTabs.tsx';
import Snippet from './Snippet.tsx';

interface AgentsPageProps {
  model: TokenbookModel;
  route: string;
  /** Модель на языке по умолчанию: файлы показываются такими, какими их отдаёт сайт. */
  contextModel?: TokenbookModel;
  /** Где отдаются файлы (`contextRoute`); без него — только содержимое, без ссылок «открыть». */
  contextUrl?: string;
  siteUrl?: string;
  /** Папка `output` из конфига: сюда пишутся копии файлов, пока папка копий не задана. */
  outputDir?: string;
  t: Messages;
}

/** Инструменты MCP-сервера по назначению: карточка на группу. */
const MCP_GROUPS = [
  { id: 'overview', tools: ['list_sections', 'list_tokens', 'find_tokens', 'nearest_token'] },
  {
    id: 'details',
    tools: ['get_token', 'resolve_reference', 'get_rules', 'list_rules', 'get_changelog'],
  },
  { id: 'checks', tools: ['get_audit', 'check_contrast', 'get_impact'] },
] as const;

/** Примеры запросов агенту к MCP-серверу: какие инструменты он для этого вызовет. */
const MCP_EXAMPLES = [
  { id: 'build', tools: ['find_tokens', 'get_token', 'get_rules'] },
  { id: 'review', tools: ['list_tokens', 'find_tokens'] },
  { id: 'contrast', tools: ['check_contrast'] },
  { id: 'impact', tools: ['get_impact'] },
  { id: 'audit', tools: ['get_audit', 'get_token'] },
] as const;

/** Страница «Контекст для ИИ»: llms.txt, tokens.md и tokens.json — что это и что внутри. */
const AgentsPage = async ({
  model,
  contextModel,
  route,
  contextUrl,
  siteUrl = route,
  outputDir = 'tokenbook-static',
  t,
}: AgentsPageProps) => {
  // Кнопка обновления файлов нужна только в `dev`: в статичный сайт она не попадает.
  const ContextRegen =
    process.env.TOKENBOOK_BUILD === '1' ? null : (await import('./ContextRegen.tsx')).default;
  const McpModeSwitch =
    process.env.TOKENBOOK_BUILD === '1' ? null : (await import('./McpModeSwitch.tsx')).default;
  const contents = contextFiles(contextModel ?? model, { baseUrl: contextUrl ?? siteUrl, siteUrl });
  const files = enabledContextFiles(model);
  const toolOn = (name: McpToolId) =>
    model.mcpTools[name] !== false &&
    (name !== 'get_impact' || (model.preview && model.publish.changelog));
  const mcpOn = model.mcp === 'public' && MCP_TOOLS.some(toolOn);
  const groups = MCP_GROUPS.map((group) => ({
    ...group,
    tools: group.tools.filter(toolOn),
  })).filter((group) => group.tools.length > 0);
  const examples = mcpOn ? MCP_EXAMPLES.filter((example) => example.tools.every(toolOn)) : [];
  // Относительный адрес в образце бесполезен агенту: Snippet подставит адрес сайта в браузере.
  const root =
    contextUrl === undefined
      ? undefined
      : `${/^https?:\/\//.test(contextUrl) ? '' : '{origin}'}${contextUrl.replace(/\/+$/, '')}`;
  const cards = [
    {
      Icon: LinkIcon,
      file: 'llms.txt',
      ...t.agentsConnect.link,
      snippet: root === undefined ? undefined : `${root}/llms.txt`,
    },
    { Icon: DocumentTextIcon, file: 'tokens.md', ...t.agentsConnect.repo },
    {
      Icon: CommandLineIcon,
      file: 'tokens.json',
      ...t.agentsConnect.tools,
      snippet: root === undefined ? undefined : `curl -O ${root}/tokens.json`,
    },
  ].filter((card) => card.snippet !== undefined && files.includes(card.file as ContextFile));
  const labels = { copy: t.copySnippet, copied: t.snippetCopied };
  // Адрес сервера: на своём домене сайта; относительный адрес Snippet превращает в адрес сайта в браузере.
  const mcpUrl = `${root ?? 'https://your-domain.example'}/mcp`;
  const clients = [
    {
      id: 'claude',
      ...t.agentsMcp.clients.claude,
      snippets: [`claude mcp add --transport http tokenbook ${mcpUrl}`],
    },
    {
      id: 'cursor',
      ...t.agentsMcp.clients.cursor,
      snippets: [`{"mcpServers":{"tokenbook":{"url":"${mcpUrl}"}}}`],
    },
    {
      id: 'codex',
      ...t.agentsMcp.clients.codex,
      snippets: [`codex mcp add tokenbook --url ${mcpUrl}`],
    },
  ];

  const filesTab = (
    <div className='tb:flex tb:flex-col tb:gap-y-40'>
      <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{t.agentsFilesIntro}</p>
      {ContextRegen && model.preview && (
        <ContextRegen
          dir={model.context.dir}
          fallbackDir={outputDir}
        />
      )}

      {cards.length > 0 && (
        <section className='tb:flex tb:flex-col tb:gap-y-16'>
          <h2 className='tb:text-h24 tb:text-text-primary'>{t.agentsHowTo}</h2>
          <ul className='tb:lg-min:grid-cols-3 tb:grid tb:grid-cols-1 tb:gap-12'>
            {cards.map(({ Icon, file, title, hint, snippet }) => (
              <li
                key={file}
                className='tb:border-secondary-200 tb:flex tb:h-full tb:flex-col tb:gap-y-12 tb:rounded-16 tb:border tb:p-16'
              >
                <div className='tb:flex tb:items-center tb:justify-between tb:gap-x-8'>
                  <span className='tb:bg-secondary-50 tb:text-primary-400 tb:flex tb:size-40 tb:items-center tb:justify-center tb:rounded-12'>
                    <Icon className='tb:size-20' />
                  </span>
                  <Badge
                    size='xs'
                    color='secondary'
                    theme='light'
                  >
                    {file}
                  </Badge>
                </div>
                <div className='tb:flex tb:flex-col tb:gap-y-4'>
                  <h3 className='tb:text-tm16 tb:text-text-primary'>{title}</h3>
                  <p className='tb:text-t14 tb:text-text-primary'>{hint}</p>
                </div>
                <Snippet
                  value={snippet as string}
                  labels={labels}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {files.length > 0 && (
        <section className='tb:flex tb:flex-col tb:gap-y-16'>
          <h2 className='tb:text-h24 tb:text-text-primary'>{t.agentsFiles}</h2>
          <ContextTabs
            files={files.map((name) => ({
              name,
              content: contents[name],
              url: contextUrl === undefined ? undefined : `${contextUrl}/${name}`,
            }))}
            labels={{
              open: t.openFile,
              copy: t.copyFile,
              copied: t.fileCopied,
              files: t.agentsFiles,
            }}
          />
        </section>
      )}
    </div>
  );

  const mcpTab = (
    <div className='tb:flex tb:flex-col tb:gap-y-48'>
      <section className='tb:flex tb:flex-col tb:gap-y-16'>
        <h2 className='tb:text-h24 tb:text-text-primary'>{t.agentsMcp.howTitle}</h2>
        <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{t.agentsMcp.how}</p>
        {(examples.length > 0 || model.preview) && (
          <div className='tb:flex tb:flex-wrap tb:gap-x-16 tb:gap-y-8 tb:text-t14'>
            {examples.length > 0 && (
              <a
                className='tb-link'
                href='#examples'
              >
                {t.agentsMcp.examplesTitle}
              </a>
            )}
            {model.preview && (
              <a
                className='tb-link'
                href='#tasks'
              >
                {t.agentsMcp.tasksTitle}
              </a>
            )}
          </div>
        )}
        {McpModeSwitch && model.preview && <McpModeSwitch mode={model.mcp} />}
      </section>

      <section className='tb:flex tb:flex-col tb:gap-y-16'>
        <h2 className='tb:text-h24 tb:text-text-primary'>{t.agentsMcp.runTitle}</h2>
        <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{t.agentsMcp.runLead}</p>
        <div className='tb:flex tb:flex-col tb:gap-y-8'>
          <p className='tb:text-t16 tb:text-text-primary'>{t.agentsMcp.runBuild}</p>
          <Snippet
            value='npx tokenbook build'
            labels={labels}
          />
          <p className='tb:text-t16 tb:text-text-primary'>{t.agentsMcp.runStart}</p>
          <Snippet
            value='npx tokenbook start --port 8080'
            labels={labels}
          />
          <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{t.agentsMcp.runUrl}</p>
          <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{t.agentsMcp.runOff}</p>
        </div>
        <h3 className='tb:text-tm20 tb:text-text-primary'>{t.agentsMcp.runTestTitle}</h3>
        <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{t.agentsMcp.runTest}</p>
        <Snippet
          value='npx tokenbook mcp --port 3100'
          labels={labels}
        />
      </section>

      {mcpOn && (
        <section className='tb:flex tb:flex-col tb:gap-y-16'>
          <h2 className='tb:text-h24 tb:text-text-primary'>{t.agentsMcp.connect}</h2>
          <div className='tb:flex tb:flex-col tb:gap-y-16'>
            {clients.map((client) => (
              <div
                key={client.id}
                className='tb:border-secondary-200 tb:flex tb:flex-col tb:gap-y-16 tb:rounded-16 tb:border tb:p-20'
              >
                <h3 className='tb:text-tm20 tb:text-text-primary'>{client.title}</h3>
                <div className='tb:flex tb:flex-col tb:gap-y-8'>
                  <p className='tb:text-t16 tb:text-text-primary'>{client.hint}</p>
                  {client.snippets.map((snippet) => (
                    <Snippet
                      key={snippet}
                      value={snippet}
                      labels={labels}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {examples.length > 0 && (
        <section
          id='examples'
          className='tb:flex tb:scroll-mt-(--tb-top) tb:flex-col tb:gap-y-16'
        >
          <h2 className='tb:text-h24 tb:text-text-primary'>{t.agentsMcp.examplesTitle}</h2>
          <ul className='tb:border-secondary-200 tb:divide-secondary-200 tb:divide-y tb:rounded-16 tb:border'>
            {examples.map(({ id, tools }) => {
              const { title, prompt } = t.agentsMcp.examples[id];
              return (
                <li
                  key={id}
                  className='tb:flex tb:flex-col tb:gap-y-8 tb:p-16 tb:wrap-anywhere'
                >
                  <div className='tb:flex tb:items-start tb:justify-between tb:gap-12'>
                    <div className='tb:flex tb:min-w-0 tb:max-w-680 tb:flex-col tb:gap-y-4'>
                      <h3 className='tb:text-tm16 tb:text-text-primary'>{title}</h3>
                      <p className='tb:text-t16 tb:text-text-primary'>{prompt}</p>
                    </div>
                    <CopyButton
                      value={prompt}
                      label={`${labels.copy} · ${title}`}
                      copiedLabel={labels.copied}
                      theme='border'
                    />
                  </div>
                  <div className='tb:flex tb:flex-wrap tb:gap-6'>
                    {tools.map((name) => (
                      <Badge
                        key={name}
                        size='xs'
                        color='secondary'
                        theme='light'
                      >
                        {name}
                      </Badge>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {model.preview && (
        <section
          id='tasks'
          className='tb:flex tb:scroll-mt-(--tb-top) tb:flex-col tb:gap-y-16'
        >
          <h2 className='tb:text-h24 tb:text-text-primary'>{t.agentsMcp.tasksTitle}</h2>
          <div className='tb:border-secondary-200 tb:divide-secondary-200 tb:divide-y tb:rounded-16 tb:border'>
            {Object.entries(t.agentsMcp.tasks).map(([id, { title, prompt }]) => (
              <details
                key={id}
                className='tb:group tb:wrap-anywhere'
              >
                <summary className='tb:text-tm16 tb:text-text-primary tb:flex tb:cursor-pointer tb:list-none tb:items-center tb:justify-between tb:gap-12 tb:px-16 tb:py-12'>
                  {title}
                  <ChevronDownIcon className='tb:text-text-secondary tb:size-16 tb:shrink-0 tb:group-open:rotate-180' />
                </summary>
                <div className='tb:mx-16 tb:mb-16'>
                  <Snippet
                    value={prompt}
                    labels={labels}
                  />
                </div>
              </details>
            ))}
          </div>
        </section>
      )}

      {mcpOn && (
        <section className='tb:flex tb:flex-col tb:gap-y-16'>
          <h2 className='tb:text-h24 tb:text-text-primary'>{t.agentsMcp.toolsTitle}</h2>
          <div className='tb:flex tb:flex-col tb:gap-y-24'>
            {groups.map(({ id, tools }) => (
              <div
                key={id}
                className='tb:flex tb:flex-col tb:gap-y-8'
              >
                <h3 className='tb:text-tm16 tb:text-text-primary'>{t.agentsMcp.groups[id]}</h3>
                <dl className='tb:border-secondary-200 tb:divide-secondary-200 tb:divide-y tb:overflow-hidden tb:rounded-16 tb:border'>
                  {tools.map((name) => (
                    <div
                      key={name}
                      className='tb:desktop:grid-cols-[240px_minmax(0,1fr)] tb:desktop:items-center tb:grid tb:grid-cols-1 tb:gap-x-16 tb:gap-y-8 tb:px-16 tb:py-12'
                    >
                      <dt>
                        <Badge
                          size='s'
                          color='secondary'
                          theme='light'
                        >
                          {name}
                        </Badge>
                      </dt>
                      <dd className='tb:text-t16 tb:text-text-primary'>
                        {t.agentsMcp.tools[name]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );

  return (
    <article className='tb:flex tb:flex-col tb:gap-y-24'>
      <PageHeader
        title={t.forAgents}
        help={{ topic: 'ai' }}
      />

      {!mcpOn && !model.preview ? (
        filesTab
      ) : (
        <PageTabs
          label={t.agentsMcp.tabLabel}
          tabs={[
            { label: t.agentsMcp.filesTab, content: filesTab },
            { label: t.agentsMcp.mcpTab, content: mcpTab, hash: 'mcp' },
          ]}
        />
      )}
    </article>
  );
};

export default AgentsPage;
