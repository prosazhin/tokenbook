import { memo, type ReactNode } from 'react';
import { marked, type Token } from 'marked';

// Разбираем Markdown в элементы React. HTML и изображения остаются обычным текстом.
function parts(tokens: Token[], depth = 0): ReactNode {
  return tokens.map((token, i) => {
    if (depth > 12) return token.raw;
    const children = () =>
      'tokens' in token && token.tokens ? parts(token.tokens, depth + 1) : token.raw;
    switch (token.type) {
      case 'space':
        return null;
      case 'text':
        return token.tokens ? children() : token.text;
      case 'paragraph':
        return (
          <p
            key={i}
            className='tb:whitespace-pre-wrap'
          >
            {children()}
          </p>
        );
      case 'heading':
        return (
          <h3
            key={i}
            className='tb:text-tm16'
          >
            {children()}
          </h3>
        );
      case 'strong':
        return <strong key={i}>{children()}</strong>;
      case 'em':
        return <em key={i}>{children()}</em>;
      case 'del':
        return <del key={i}>{children()}</del>;
      case 'br':
        return <br key={i} />;
      case 'codespan':
        return (
          <code
            key={i}
            className='tb:rounded-4 tb:bg-secondary-100 tb:px-4 tb:text-t14'
          >
            {token.text}
          </code>
        );
      case 'code':
        return (
          <pre
            key={i}
            className='tb:m-0 tb:overflow-x-auto tb:rounded-12 tb:bg-secondary-100 tb:p-12 tb:text-t14'
          >
            <code>{token.text}</code>
          </pre>
        );
      case 'link':
        return /^https?:\/\//i.test(token.href) ? (
          <a
            key={i}
            className='tb-link'
            target='_blank'
            rel='noreferrer'
            href={token.href}
          >
            {children()}
          </a>
        ) : (
          token.raw
        );
      case 'list': {
        const List = token.ordered ? 'ol' : 'ul';
        return (
          <List
            key={i}
            start={token.ordered ? Number(token.start) : undefined}
            className={
              'tb:pl-24 tb:space-y-8 ' + (token.ordered ? 'tb:list-decimal' : 'tb:list-disc')
            }
          >
            {token.items.map((row: { tokens: Token[] }, j: number) => (
              <li key={j}>{parts(row.tokens, depth + 1)}</li>
            ))}
          </List>
        );
      }
      default:
        return token.raw;
    }
  });
}

export const AssistantAnswer = memo(function AssistantAnswer({ text }: { text: string }) {
  let body: ReactNode;
  try {
    body = parts(marked.lexer(text));
  } catch {
    body = text;
  }
  return (
    <div className='tb:flex tb:min-w-0 tb:flex-col tb:gap-12 tb:text-t16 tb:leading-[1.5] tb:wrap-anywhere'>
      {body}
    </div>
  );
});
