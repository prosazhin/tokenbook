import type { PageModel, TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';
import { renderPage, type LinkOptions } from './markdown.ts';
import PageHeader from './PageHeader.tsx';

interface MarkdownPageProps {
  page: PageModel;
  model: TokenbookModel;
  route: string;
  links?: LinkOptions;
  t: Messages;
}

/** Своя страница из `pages/*.md`. Файлы пишет автор документации — HTML в них допустим. */
const MarkdownPage = ({ page, model, route, links }: MarkdownPageProps) => (
  <article className='tb:flex tb:flex-col tb:gap-y-32'>
    <PageHeader title={page.title} />
    <div
      className='tb-prose'
      dangerouslySetInnerHTML={{ __html: renderPage(page.markdown, model, route, links) }}
    />
  </article>
);

export default MarkdownPage;
