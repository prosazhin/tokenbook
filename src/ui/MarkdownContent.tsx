'use client';

import { useEffect, useRef } from 'react';

/** Обычные ссылки Markdown загружают новый документ. У одного токена может быть несколько ссылок. */
const MarkdownContent = ({ html }: { html: string }) => {
  const prose = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const restore = () => {
      const { tokenbookLink, ...state } = history.state ?? {};
      if (!tokenbookLink) return;
      history.replaceState(state, '');
      const link = prose.current?.querySelectorAll('a')[tokenbookLink.index];
      if (link && link.href === tokenbookLink.href && document.activeElement === document.body) {
        link.focus({ preventScroll: true });
      }
    };
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) restore();
    };
    const [entry] = performance.getEntriesByType('navigation');
    if ((entry as PerformanceNavigationTiming | undefined)?.type === 'back_forward') restore();
    window.addEventListener('pageshow', show);
    return () => window.removeEventListener('pageshow', show);
  }, []);

  return (
    <div
      ref={prose}
      className='tb-prose'
      onClick={(event) => {
        if (
          event.detail ||
          event.defaultPrevented ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const link = (event.target as Element).closest('a');
        if (
          !link ||
          link.target ||
          link.origin !== location.origin ||
          !new URL(link.href).searchParams.has('token')
        )
          return;
        const index = Array.from(event.currentTarget.querySelectorAll('a')).indexOf(link);
        history.replaceState({ ...history.state, tokenbookLink: { index, href: link.href } }, '');
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export default MarkdownContent;
