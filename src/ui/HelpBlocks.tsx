import type { ReactNode } from 'react';
import Link from './Link.tsx';
import { helpAnchor, type HelpBlock } from '../i18n-help.ts';

/** `код` в обратных кавычках → <code>. */
const inline = (text: string): ReactNode[] =>
  text.split(/`([^`]+)`/).map((part, index) =>
    index % 2 === 1 ? (
      <code
        key={index}
        className='tb:bg-secondary-100 tb:text-t14 tb:rounded-4 tb:px-4 tb:py-2'
      >
        {part}
      </code>
    ) : (
      part
    )
  );

/** `anchor` — якорь блока на общей странице помощи (`audit-cvd`); без него — id блока. */
export const HelpBlockView = ({
  block,
  anchor,
  helpHref = '',
}: {
  block: HelpBlock;
  anchor?: string;
  helpHref?: string;
}) => (
  <section
    id={anchor ?? block.id}
    className='tb:flex tb:scroll-mt-(--tb-top) tb:flex-col tb:gap-y-12'
  >
    <h2 className='tb:text-h24 tb:text-text-primary tb:tracking-[-0.02em]'>{block.title}</h2>
    {block.text?.map((paragraph) => (
      <p
        key={paragraph}
        className='tb:text-t16 tb:text-text-primary tb:max-w-680'
      >
        {inline(paragraph)}
      </p>
    ))}
    {block.related && (
      <Link
        className='tb-link tb:self-start tb:text-t14'
        href={helpHref + '#' + helpAnchor(block.related.topic, block.related.block)}
      >
        {block.related.label}
      </Link>
    )}
    {block.steps && (
      <ol className='tb:text-t16 tb:text-text-primary tb:flex tb:max-w-680 tb:list-decimal tb:flex-col tb:gap-y-8 tb:pl-24'>
        {block.steps.map((step) => (
          <li key={step}>{inline(step)}</li>
        ))}
      </ol>
    )}
    {block.list && (
      <ul className='tb:text-t16 tb:text-text-primary tb:flex tb:max-w-680 tb:list-disc tb:flex-col tb:gap-y-8 tb:pl-24'>
        {block.list.map((item) => (
          <li key={item}>{inline(item)}</li>
        ))}
      </ul>
    )}
    {block.code && (
      <pre className='tb:bg-secondary-100 tb:text-t12 tb:text-text-primary tb:max-w-680 tb:overflow-auto tb:rounded-12 tb:p-16 tb:break-words tb:whitespace-pre-wrap'>
        <code>{block.code}</code>
      </pre>
    )}
  </section>
);
