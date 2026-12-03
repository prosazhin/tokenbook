import { getHelpMessages, HELP_TOPICS, helpAnchor } from '../i18n-help.ts';
import type { TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import { HelpBlockView } from './HelpBlocks.tsx';
import PageHeader from './PageHeader.tsx';

interface HelpPageProps {
  model: TokenbookModel;
  t: Messages;
}

/** Страница «Помощь» (только `tokenbook dev`): все темы подряд, у темы и каждого блока свой якорь. */
const HelpPage = ({ model }: HelpPageProps) => {
  const help = getHelpMessages(model.locale);
  return (
    <article className='tb:flex tb:flex-col tb:gap-y-64'>
      <PageHeader title={help.title} />
      {HELP_TOPICS.map((topic) => {
        const current = help.topics[topic];
        return (
          <section
            key={topic}
            id={topic}
            className='tb:flex tb:scroll-mt-(--tb-top) tb:flex-col tb:gap-y-24'
          >
            <header className='tb:flex tb:flex-col tb:gap-y-8'>
              <h2 className='tb:text-h24 tb:text-text-primary'>{current.title}</h2>
              <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{current.lead}</p>
            </header>
            <div className='tb:flex tb:flex-col tb:gap-y-40'>
              {current.blocks.map((block) => (
                <HelpBlockView
                  key={block.id}
                  block={block}
                  anchor={helpAnchor(topic, block.id)}
                />
              ))}
            </div>
          </section>
        );
      })}
    </article>
  );
};

export default HelpPage;
