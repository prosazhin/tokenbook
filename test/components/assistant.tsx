import assert from 'node:assert/strict';
import { it, mock } from 'node:test';
import { render, fireEvent, screen } from '@testing-library/react';
import { AssistantAnswer } from '../../src/ui/AssistantAnswer.tsx';
import { AssistantProvider, AskAssistant, DraftAssistant } from '../../src/ui/Assistant.tsx';
import { assistantText } from '../../src/i18n-assistant.ts';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { Site } from './site.tsx';

it('renders safe Markdown, list numbering and verbatim unsupported links', () => {
  const { container } = render(
    <AssistantAnswer
      text={
        '# Plan\n\n3. **Bold**\n4. *Text*  \n   ~~old~~\n\n- [docs](https://example.com)\n- [file](file:///a)\n\n<img src=x>\n\n    code'
      }
    />
  );
  assert.equal(container.querySelector('ol')?.start, 3);
  assert.equal(container.querySelector('del')?.textContent, 'old');
  assert.equal(container.querySelectorAll('a').length, 1);
  assert.equal(container.querySelector('a')?.rel, 'noreferrer');
  assert.equal(container.querySelector('img'), null);
  assert.match(container.textContent, /file:\/\/\/a/);
});

it('keeps assistant drafts local, rejects stale replies and drops suggestions after manual edits', async (ctx) => {
  const l = assistantText('en');
  let revision = 'old';
  let code = '';
  const insert = mock.fn();
  const status = {
    model: 'gpt-5',
    enabled: true,
    company: 'openai',
    provider: 'openai',
    session: 'test',
    ready: true,
    efforts: [],
    effort: null,
    companies: [],
  };
  const calls: string[] = [];
  ctx.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.includes('revision=')) return Response.json({ revision: 'a' });
    const { action } = JSON.parse(String(options.body));
    calls.push(action);
    if (action === 'ai-status') return Response.json(status);
    if (code) return Response.json({ error: code }, { status: 400 });
    return Response.json({ answer: 'Suggested rule', suggestions: [], revision });
  });
  const form = (draft: string) => (
    <Site editing>
      <PathnameContext value='/help'>
        <AssistantProvider>
          <DraftAssistant
            task='rule'
            target='gap'
            draft={draft}
            insert={insert}
          />
        </AssistantProvider>
      </PathnameContext>
    </Site>
  );
  const { rerender } = render(form(''));
  fireEvent.click(await screen.findByText(l.rule));
  await screen.findByText(l.changed);
  revision = 'a';
  code = 'auth';
  fireEvent.click(screen.getByText(l.rule));
  await screen.findByText(l.auth);
  code = '';
  fireEvent.click(screen.getByText(l.rule));
  await screen.findByText('Suggested rule');
  assert.equal(insert.mock.callCount(), 0);
  rerender(form('Manual'));
  assert.equal(screen.queryByText('Suggested rule'), null);
  fireEvent.click(screen.getByText(l.improve));
  await screen.findByText('Suggested rule');
  fireEvent.click(screen.getByText(l.cancel));
  assert.equal(insert.mock.callCount(), 0);
  assert.equal(calls.filter((action) => action === 'ai-chat').length, 4);
});

it('previews audit and change context without sending it to the assistant', async (ctx) => {
  const l = assistantText('en');
  const calls: string[] = [];
  ctx.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.includes('revision=')) return Response.json({ revision: 'a' });
    calls.push(JSON.parse(String(options.body)).action);
    return Response.json({
      model: 'gpt-5',
      enabled: true,
      company: 'openai',
      provider: 'openai',
      session: 'demo',
      ready: true,
      efforts: [],
      effort: null,
      companies: [],
    });
  });
  const { unmount } = render(
    <Site editing>
      <AssistantProvider>
        <AskAssistant
          changes={[
            { id: 'added', mode: 'dark', after: 'red' },
            { id: 'removed', mode: 'default', before: 'blue' },
          ]}
        />
      </AssistantProvider>
    </Site>
  );
  fireEvent.click(await screen.findByText(l.changes));
  await screen.findByText('— → red');
  assert.ok(screen.getByText('blue → —'));
  unmount();
  render(
    <Site editing>
      <AssistantProvider>
        <AskAssistant
          check='text'
          pairs={[
            {
              mode: 'default',
              text: 'ink',
              background: 'paper',
              fg: '#aaa',
              bg: '#fff',
              ratio: 2.32,
            },
          ]}
        />
      </AssistantProvider>
    </Site>
  );
  fireEvent.click(await screen.findByText(l.audit));
  await screen.findByText('2.32∶1');
  assert.ok(calls.every((action) => action === 'ai-status'));
});
