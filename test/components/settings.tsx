import assert from 'node:assert/strict';
import { it, mock } from 'node:test';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import FileDrop from '../../src/ui/FileDrop.tsx';
import GenerateSave from '../../src/ui/GenerateSave.tsx';
import { settingsFromConfig } from '../../src/core/settings.ts';
import { resolvedConfig } from '../helpers.ts';
import SettingsForm from '../../src/ui/SettingsForm.tsx';
import Onboarding from '../../src/ui/Onboarding.tsx';
import ContextRegen from '../../src/ui/ContextRegen.tsx';
import McpModeSwitch from '../../src/ui/McpModeSwitch.tsx';
import ImportForm from '../../src/ui/ImportForm.tsx';
import { router, labels, figma, Site } from './site.tsx';

it('accepts keyboard and drag input, respects single selection and ignores disabled drops', () => {
  const files = [new File(['a'], 'a.svg'), new File(['b'], 'b.svg')];
  const onFiles = mock.fn();
  const props = { title: 'Logo', drop: 'Upload', onFiles };
  const { rerender, container } = render(<FileDrop {...props} />);
  const button = screen.getByRole('button');
  const input = container.querySelector('input')!;
  const click = mock.method(input, 'click', () => {});
  for (const key of ['Enter', ' ', 'Escape']) fireEvent.keyDown(button, { key });
  fireEvent.click(button);
  assert.equal(click.mock.callCount(), 3);
  fireEvent.dragOver(button);
  fireEvent.dragLeave(button);
  fireEvent.drop(button, { dataTransfer: { files: [] } });
  fireEvent.drop(button, { dataTransfer: { files } });
  rerender(
    <FileDrop
      {...props}
      multiple
    />
  );
  fireEvent.drop(button, { dataTransfer: { files } });
  fireEvent.change(input, { target: { files: null } });
  rerender(
    <FileDrop
      {...props}
      disabled
      dark
      preview='/logo.svg'
      path='a.svg'
    />
  );
  fireEvent.dragOver(button);
  fireEvent.drop(button, { dataTransfer: { files } });
  fireEvent.keyDown(button, { key: 'Enter' });
  fireEvent.change(input, { target: { files } });
  assert.equal(button.tabIndex, -1);
  assert.deepEqual(
    onFiles.mock.calls.map((c) => c.arguments[0]),
    [[files[0]], files]
  );
});

it('shows generation results, handles write errors, file changes and clearing the last output', async (ctx) => {
  const posts: Record<string, unknown>[] = [];
  ctx.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    if (!options.body) return Response.json({ revision: 'a' });
    posts.push(JSON.parse(String(options.body)));
    return posts.length === 1
      ? Response.json({ error: 'Read only' }, { status: 403 })
      : Response.json({
          ok: true,
          files: [
            { path: 'a.css', format: 'css', changed: true },
            { path: 'b.css', format: 'css', changed: false },
          ],
        });
  });
  const form = (path: string) => (
    <Site editing>
      <GenerateSave items={[{ format: 'css', path }]} />
    </Site>
  );
  const { rerender } = render(form('a.css'));
  const save = screen.getByText(labels.settingsPage.save).closest('button')!;
  fireEvent.click(save);
  await screen.findByText('Read only');
  await waitFor(() => assert.equal(save.disabled, false));
  fireEvent.click(save);
  await screen.findByText(/unchanged/);
  assert.equal(posts[1].items, undefined);
  rerender(form('external.css'));
  const field = screen.getByDisplayValue('external.css');
  fireEvent.change(field, { target: { value: ' local.css ' } });
  rerender(form('replacement.css'));
  assert.ok(save.closest('button')?.disabled);
  fireEvent.click(screen.getByText(labels.edit.useDisk));
  fireEvent.change(screen.getByDisplayValue('replacement.css'), {
    target: { value: ' next.css ' },
  });
  fireEvent.click(save);
  await screen.findByDisplayValue('next.css');
  assert.deepEqual(posts[2].items, [{ format: 'css', path: 'next.css' }]);
  rerender(form('next.css'));
  fireEvent.click(screen.getByRole('checkbox', { checked: true }));
  fireEvent.click(save);
  await waitFor(() => assert.equal(posts[3]?.action, 'settings-patch'));
  assert.deepEqual(posts[3].patch, { generate: [] });
});

it('validates paths, protects unsaved settings and distinguishes a conflict from a write error', async (ctx) => {
  const settings = settingsFromConfig(await resolvedConfig({}, { title: 'Demo' }));
  const l = labels.settingsPage;
  const confirm = ctx.mock.method(window, 'confirm', () => false);
  let status = 409;
  ctx.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    if (!options.body) return Response.json({ revision: 'a' });
    return status === 200
      ? Response.json({ ok: true })
      : Response.json({ error: 'Write failed' }, { status });
  });
  const form = (title: string) => (
    <Site editing>
      <SettingsForm
        settings={{ ...settings, title }}
        figma={figma}
        sections={[{ id: 'color', title: 'Colors', count: 3 }]}
      />
    </Site>
  );
  const { rerender } = render(form('Demo'));
  rerender(form('Updated'));
  assert.ok(screen.getByDisplayValue('Updated'));
  const field = screen.getByPlaceholderText('/docs');
  fireEvent.change(field, { target: { value: ' invalid path ' } });
  fireEvent.blur(field);
  assert.ok(screen.getByDisplayValue('invalid path'));
  const save = document.querySelector<HTMLButtonElement>('.tb-settings-actions button')!;
  fireEvent.click(save);
  assert.ok(screen.getByText(l.basePathInvalid));
  const a = document.createElement('a');
  a.href = '/guide';
  document.body.append(a);
  a.addEventListener('click', (e) => e.preventDefault());
  fireEvent.click(a, { ctrlKey: true });
  for (const target of ['_blank', '_self', '']) {
    a.target = target;
    fireEvent.click(a);
  }
  a.download = 'file';
  fireEvent.click(a);
  a.remove();
  assert.equal(confirm.mock.callCount(), 2);
  assert.equal(window.dispatchEvent(new Event('beforeunload', { cancelable: true })), false);
  fireEvent.change(field, { target: { value: '/guide' } });
  fireEvent.click(save);
  await screen.findByText(l.conflict);
  status = 500;
  fireEvent.click(save);
  await screen.findByText('Write failed');
  fireEvent.click(document.querySelector('.tb-settings-actions button:last-of-type')!);
  status = 200;
  fireEvent.change(screen.getByDisplayValue('design'), { target: { value: 'updated-design' } });
  fireEvent.click(save);
  await screen.findByText(l.saved);
});

it('requires a language code, reports upload errors and marks an imported language for saving', async (ctx) => {
  const l = labels.settingsPage;
  const settings = settingsFromConfig(await resolvedConfig({}));
  ctx.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.includes('revision=')) return Response.json({ revision: 'a' });
    const body = JSON.parse(String(options.body));
    return body.code === 'it'
      ? Response.json({ ok: true, path: 'it.json', done: 1, total: 20 })
      : Response.json({ error: 'Invalid language' }, { status: 400 });
  });
  const { container } = render(
    <Site editing>
      <SettingsForm
        settings={settings}
        sections={[]}
        figma={figma}
      />
    </Site>
  );
  const input = container.querySelector('input[accept*="application/json"]')!;
  const upload = { target: { files: [new File(['{}'], 'it.json')] } };
  fireEvent.change(input, upload);
  assert.ok(screen.getByText(l.languageNeedCode));
  const code = screen.getByLabelText(l.languageCode);
  fireEvent.change(code, { target: { value: 'bad' } });
  fireEvent.change(input, upload);
  await screen.findByText('Invalid language');
  fireEvent.change(code, { target: { value: 'it' } });
  fireEvent.change(input, upload);
  await screen.findByText(l.languageSaved(1, 20));
  assert.ok(screen.getByText('it'));
  fireEvent.click(screen.getByText(l.remove));
  assert.equal(screen.queryByText('it'), null);
});

it('validates the onboarding title and surfaces scan and starter failures', async (ctx) => {
  const settings = settingsFromConfig(await resolvedConfig({}, { locales: ['en', 'ru'] }));
  const l = labels.onboarding;
  ctx.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('revision=')
      ? Response.json({ revision: 'a' })
      : Response.json({ error: 'Unavailable' }, { status: 400 })
  );
  const form = (
    <Site editing>
      <Onboarding
        settings={settings}
        connectedSource={[]}
        count={0}
        homeHref='/'
        figma={figma}
        detected={[]}
        codeFolders={[]}
      />
    </Site>
  );
  const { unmount } = render(form);
  const title = screen.getByLabelText(l.name);
  fireEvent.change(title, { target: { value: ' ' } });
  fireEvent.submit(title.closest('form')!);
  assert.ok(screen.getByText(l.nameRequired));
  unmount();
  history.replaceState(null, '', '/?step=2');
  render(form);
  const color = screen.getByLabelText(l.starterColor);
  fireEvent.change(color, { target: { value: 'not hex' } });
  fireEvent.click(screen.getByText(l.starterCreate));
  assert.ok(screen.getByText(l.starterColorBad));
  fireEvent.change(color, { target: { value: 'abc' } });
  fireEvent.click(screen.getByText(l.starterCreate));
  await screen.findByText('Unavailable');
  fireEvent.click(screen.getByText(l.sources.code[0]));
  fireEvent.click(screen.getByText(l.codeScan));
  await screen.findByText(l.codeScanFailed);
  fireEvent.click(screen.getByText(l.back));
  assert.equal(router.replace.mock.calls.at(-1)?.arguments[0], '/');
});

it('prevents stale context writes and exposes MCP patch failures', async (ctx) => {
  const changes: Record<string, unknown>[] = [];
  ctx.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    if (!options.body) return Response.json({ revision: 'a' });
    const body = JSON.parse(String(options.body));
    changes.push(body);
    if (body.action === 'settings-patch')
      return Response.json({ error: 'Access denied' }, { status: 403 });
    return Response.json({
      ok: true,
      dir: 'output',
      files: [
        { file: 'tokens.md', changed: false },
        { file: 'tokens.json', changed: true },
      ],
    });
  });
  const form = (dir: string) => (
    <Site editing>
      <ContextRegen
        dir={dir}
        fallbackDir='output'
      />
      <McpModeSwitch mode={dir ? 'public' : 'off'} />
    </Site>
  );
  const { rerender } = render(form('a'));
  rerender(form('b'));
  fireEvent.change(screen.getByDisplayValue('b'), { target: { value: 'local' } });
  rerender(form(''));
  assert.ok(screen.getByText(labels.edit.regen).closest('button')!.disabled);
  fireEvent.click(screen.getByText(labels.edit.useDisk));
  fireEvent.click(screen.getByText(labels.edit.regen));
  await screen.findByText('output/tokens.md');
  assert.ok(screen.getByText(labels.edit.regenSame));
  assert.ok(screen.getByText(labels.edit.regenUpdated));
  assert.equal(changes[0].dir, undefined);
  fireEvent.click(screen.getByRole('checkbox'));
  await screen.findByText('Access denied');
  rerender(form('c'));
  fireEvent.click(screen.getByRole('checkbox'));
  await waitFor(() =>
    assert.deepEqual(
      changes.map((item) => item.patch),
      [undefined, { mcp: 'public' }, { mcp: 'off' }]
    )
  );
});

it('limits import warnings and distinguishes connection failures from changelog errors', async (ctx) => {
  const l = labels.importPage;
  let error = 'connect';
  ctx.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.includes('revision=')) return Response.json({ revision: 'a' });
    const { write } = JSON.parse(String(options.body));
    return Response.json({
      ok: true,
      files: [{ path: 'tokens.json', exists: false, tokens: 2 }],
      warnings: Array.from({ length: 12 }, (_, i) => 'Warning ' + i),
      ...(write
        ? {
            written: ['tokens.json'],
            connected: { themes: [], source: false },
            ...(error === 'connect'
              ? { connectError: 'Config locked' }
              : { changelogError: 'History locked' }),
          }
        : {}),
    });
  });
  render(
    <Site editing>
      <ImportForm figma={{ ...figma, configured: true }} />
    </Site>
  );
  for (const kind of ['connect', 'history']) {
    error = kind;
    fireEvent.click(screen.getByText(l.figmaLoad));
    fireEvent.click(await screen.findByText(l.write));
    assert.match((await screen.findByRole('alert')).textContent, /locked/);
    assert.ok(screen.getByText('… +2'));
    assert.equal(screen.queryByText('Warning 10'), null);
    if (kind === 'history')
      assert.ok(screen.getByRole('alert').textContent.includes(l.connectedNothing));
  }
});
