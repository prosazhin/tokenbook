import assert from 'node:assert/strict';
import { it } from 'node:test';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { modelFrom, srgb } from '../helpers.ts';
import ThemeSwitch from '../../src/ui/ThemeSwitch.tsx';
import MarkdownContent from '../../src/ui/MarkdownContent.tsx';
import SettingsSelects from '../../src/ui/SettingsSelects.tsx';
import Pills from '../../src/ui/Pills.tsx';
import TokenDialog from '../../src/ui/TokenDialog.tsx';
import Search from '../../src/ui/Search.tsx';
import { searchIndex } from '../../src/core/search.ts';
import Header from '../../src/ui/Header.tsx';
import Footer from '../../src/ui/Footer.tsx';
import NavGroup from '../../src/ui/NavGroup.tsx';
import { PagerLinks } from '../../src/ui/PagerButtons.tsx';
import { t, router, Site } from './site.tsx';

it('cycles from a saved theme to system and back', async () => {
  localStorage.setItem('tokenbook-theme', 'light');
  render(<ThemeSwitch label='Theme' />);
  for (const value of ['dark', null, 'light']) {
    fireEvent.click(screen.getByLabelText('Theme'));
    await waitFor(() => assert.equal(document.documentElement.getAttribute('data-theme'), value));
    assert.equal(localStorage.getItem('tokenbook-theme'), value);
  }
});

it('restores focus on the exact Markdown token link only for keyboard navigation', () => {
  const { container } = render(
    <MarkdownContent html='<a href="?token=a">A</a><a href="?token=a">Again</a><a href="/">Home</a><a target="_blank" href="?token=b">B</a><a href="https://example.com">External</a>' />
  );
  const links = container.querySelectorAll('a');
  const stop = (event: Event) => event.preventDefault();
  document.addEventListener('click', stop);
  for (const link of [container.firstChild!, ...Array.from(links).slice(2)]) fireEvent.click(link);
  for (const modifiers of [
    { detail: 1 },
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { altKey: true },
  ])
    fireEvent.click(links[1], modifiers);
  assert.equal(history.state?.tokenbookLink, undefined);
  fireEvent.click(links[1]);
  assert.equal(history.state.tokenbookLink.index, 1);
  const back = new window.PageTransitionEvent('pageshow', { persisted: true });
  window.dispatchEvent(back);
  assert.equal(document.activeElement, links[1]);
  fireEvent.click(links[0]);
  window.dispatchEvent(back);
  window.dispatchEvent(back);
  assert.equal(document.activeElement, links[1]);
  assert.equal(history.state.tokenbookLink, undefined);
  document.removeEventListener('click', stop);
});

it('distinguishes a missing card file from a transient failure and routes Markdown links across sections', async (ctx) => {
  history.replaceState(null, '', '/tokens?token=a');
  let status = 503;
  ctx.mock.method(globalThis, 'fetch', async () => Response.json({}, { status }));
  const context = {
    basePath: '/docs',
    route: '/docs',
    view: 'table' as const,
    sectionOf: { a: 'x', b: 'x' },
    modes: ['default'],
    surfaces: {},
    locale: 'en',
  };
  render(
    <Site>
      <TokenDialog
        context={context}
        source={{ url: '/cards', revision: 'r', sections: ['x'] }}
      />
      <div className='tb-prose'>
        <a href='/docs/other?token=b'>Cross</a>
        <a href='/elsewhere?token=b'>Outside</a>
        <a
          target='_blank'
          href='/other?token=b'
        >
          New
        </a>
        <a
          download
          href='/other?token=b'
        >
          Download
        </a>
      </div>
      <input aria-label='Draft' />
    </Site>
  );
  await screen.findByText(t.cardLoadError);
  status = 404;
  fireEvent.click(screen.getByText(t.cardRetry));
  await screen.findByText(t.cardOutdated);
  assert.ok(screen.getByText(t.cardReload));
  const before = router.push.mock.callCount();
  for (const name of ['New', 'Download', 'Cross', 'Outside']) {
    const link = screen.getByText(name);
    link.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(link);
  }
  assert.deepEqual(
    router.push.mock.calls.slice(before).map((c) => c.arguments[0]),
    ['/other?token=b', '/elsewhere?token=b']
  );
  fireEvent.keyDown(screen.getByLabelText('Draft'), { key: 'ArrowRight' });
  for (const key of ['metaKey', 'altKey', 'shiftKey', 'ctrlKey'])
    fireEvent.keyDown(window, { key: 'ArrowRight', [key]: true });
  assert.equal(location.search, '?token=a');
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  assert.equal(location.search, '?token=b');
});

it('selects a locale from the URL without losing filters, and ignores invalid language requests', () => {
  const props = {
    locale: 'xx',
    locales: [
      { id: 'xx', href: '/docs' },
      { id: 'ru', href: '/ru' },
    ],
    versions: [
      { name: 'Latest', url: '/' },
      { name: 'Old', url: '/v1' },
    ],
    labels: { ...t, languageNames: {} },
  };
  history.replaceState(null, '', '/?lang=ru&q=ink#ink');
  const { rerender } = render(
    <Site>
      <SettingsSelects {...props} />
    </Site>
  );
  assert.equal(router.replace.mock.calls.at(-1)?.arguments[0], '/ru?q=ink#ink');
  assert.ok(screen.getByText('XX'));
  assert.ok(screen.getByText('—'));
  for (const lang of ['xx', 'other']) {
    history.replaceState(null, '', '/?lang=' + lang + '&q=ink#ink');
    rerender(
      <Site>
        <SettingsSelects
          {...props}
          key={lang}
          version='/v1'
        />
      </Site>
    );
    assert.equal(location.search, '?q=ink');
    assert.ok(screen.getByText('Old'));
  }
});

it('scrolls only overflowing tabs and leaves horizontal gestures alone', () => {
  render(
    <Pills
      label='Views'
      items={[
        { label: 'A', href: '/a' },
        { label: 'B', href: '/b' },
      ]}
      index={0}
    />
  );
  const list = screen.getByRole('tablist');
  assert.ok(fireEvent.wheel(list, { deltaY: 10 }));
  Object.defineProperty(list, 'scrollWidth', { value: 500 });
  assert.ok(fireEvent.wheel(list, { deltaX: 20, deltaY: 10 }));
  assert.equal(fireEvent.wheel(list, { deltaY: 10 }), false);
  assert.equal(list.scrollLeft, 10);
});

it('retries failed search, skips empty matches and respects a navigation veto', async (ctx) => {
  const index = searchIndex(
    await modelFrom({ 'tokens/a.json': { ink: { $type: 'color', $value: srgb(0, 0, 0) } } })
  );
  let ready = false;
  ctx.mock.method(globalThis, 'fetch', async () =>
    Response.json(index, { status: ready ? 200 : 500 })
  );
  const labels = {
    search: 'Search',
    placeholder: 'Query',
    empty: 'No matches',
    loadError: 'Failed',
    retry: 'Retry',
    nearest: 'Nearest',
    start: 'Start',
    close: 'Close',
    clear: 'Clear',
  };
  render(
    <Site>
      <Search
        route=''
        index='/index'
        labels={labels}
      />
    </Site>
  );
  fireEvent.click(screen.getByText('Search'));
  await screen.findByText('Failed');
  ready = true;
  const field = screen.getByPlaceholderText('Query');
  fireEvent.keyDown(field, { key: 'Enter' });
  fireEvent.change(field, { target: { value: 'unmatched' } });
  await screen.findByText('No matches');
  fireEvent.keyDown(field, { key: 'Enter' });
  fireEvent.change(field, { target: { value: '#010101' } });
  await screen.findByText('Nearest');
  fireEvent.keyDown(field, { key: 'ArrowUp' });
  const before = router.push.mock.callCount();
  window.addEventListener('tokenbook:before-navigate', (e) => e.preventDefault(), { once: true });
  fireEvent.keyDown(field, { key: 'Enter' });
  assert.equal(router.push.mock.callCount(), before);
  fireEvent.change(field, { target: { value: 'ink' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  assert.equal(router.push.mock.callCount(), before + 1);
});

it('supports branded header links, optional search, theme controls and one-sided navigation', async () => {
  const model = await modelFrom(
    { 'tokens/a.json': { gap: { $value: 1, $type: 'number' } } },
    { links: [{ title: 'Project', url: 'https://example.com/' }] }
  );
  model.modes = ['light', 'dark'];
  const html = renderToStaticMarkup(
    <Site>
      <Header
        model={model}
        route='/docs'
        t={t}
        search={searchIndex(model)}
      />
      <Footer
        model={model}
        t={t}
      />
      <PagerLinks next={{ title: 'Next', href: '/next' }} />
    </Site>
  );
  assert.equal(html.match(/https:\/\/example.com\//g)?.length, 2);
  assert.ok(html.includes(t.theme));
  assert.match(html, /href="\/next"/);
  model.links = [];
  model.site.theme = false;
  model.version = '';
  const short = renderToStaticMarkup(
    <Site>
      <Header
        model={model}
        route=''
        t={t}
      />
      <Footer
        model={model}
        t={t}
      />
      <PagerLinks prev={{ title: 'Previous', href: '/prev' }} />
    </Site>
  );
  assert.match(short, /href="\/prev"/);
  assert.doesNotMatch(short, /example.com|aria-haspopup="dialog"/);
  const { rerender } = render(
    <NavGroup
      title='Pages'
      active={false}
    >
      Intro
    </NavGroup>
  );
  fireEvent.click(screen.getByText('Pages'));
  assert.ok(screen.getByText('Intro'));
  fireEvent.click(screen.getByText('Pages'));
  rerender(
    <NavGroup
      title='Pages'
      active
    >
      Intro
    </NavGroup>
  );
  assert.ok(screen.getByText('Intro'));
  rerender(
    <NavGroup
      title='Pages'
      active={false}
    >
      Intro
    </NavGroup>
  );
  assert.ok(screen.getByText('Intro'));
});
