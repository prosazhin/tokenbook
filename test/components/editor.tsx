import assert from 'node:assert/strict';
import { it, mock } from 'node:test';
import { render, fireEvent, screen } from '@testing-library/react';
import GenerateSave from '../../src/ui/GenerateSave.tsx';
import TokenEdit from '../../src/ui/TokenEdit.tsx';
import TokenCreate from '../../src/ui/TokenCreate.tsx';
import { clearTokenEdits, loadTokenEdit } from '../../src/ui/token-edit-data.ts';
import { settingsFromConfig } from '../../src/core/settings.ts';
import { resolvedConfig } from '../helpers.ts';
import SettingsForm from '../../src/ui/SettingsForm.tsx';
import RuleSlot, { RuleEditorProvider } from '../../src/ui/RuleEdit.tsx';
import Onboarding from '../../src/ui/Onboarding.tsx';
import ContextRegen from '../../src/ui/ContextRegen.tsx';
import McpModeSwitch from '../../src/ui/McpModeSwitch.tsx';
import ImportForm from '../../src/ui/ImportForm.tsx';
import {
  AssistantProvider,
  AskAssistant,
  DraftAssistant,
  AssistantSettings,
} from '../../src/ui/Assistant.tsx';
import { edit, labels, figma, Site } from './site.tsx';

it('preserves a JSON draft through a conflict and compares removed sources and deprecation notes', async (ctx) => {
  clearTokenEdits();
  const id = 'shadow';
  const original = {
    id,
    type: 'shadow',
    revision: 'one',
    description: 'Original',
    deprecated: true,
    sources: [
      { path: 'base.json', mode: null, input: { text: '{}', json: true } },
      { path: 'dark.json', mode: 'dark', input: { text: 'old', json: false } },
    ],
  };
  let current = original;
  const posts: Record<string, unknown>[] = [];
  ctx.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.includes('revision=')) return Response.json({ revision: 'a' });
    if (!options.body) return Response.json(current);
    posts.push(JSON.parse(String(options.body)));
    return Response.json({ error: 'Conflict' }, { status: 409 });
  });
  await loadTokenEdit(edit.endpoint, id);
  render(
    <Site editing>
      <TokenEdit
        id={id}
        onClose={mock.fn()}
      />
    </Site>
  );
  const input = await screen.findByDisplayValue('{}');
  fireEvent.change(input, { target: { value: '' } });
  assert.ok(screen.getByText(labels.edit.tokenHint));
  fireEvent.change(input, { target: { value: '[]' } });
  fireEvent.change(screen.getByDisplayValue('Original'), { target: { value: ' ' } });
  fireEvent.change(screen.getByPlaceholderText(labels.edit.deprecatedNote), {
    target: { value: 'Use new' },
  });
  current = {
    ...original,
    revision: 'two',
    sources: [{ path: 'light.json', mode: 'light', input: { text: 'external', json: false } }],
  };
  fireEvent.click(screen.getByText(labels.edit.save));
  await screen.findByText(labels.edit.tokenConflict);
  assert.equal(posts[0].deprecated, 'Use new');
  assert.equal(posts[0].description, null);
  assert.deepEqual(posts[0].values, { 'base.json': '[]' });
  assert.ok(screen.getByDisplayValue('[]'));
  fireEvent.click(await screen.findByText(labels.edit.takeFile));
  assert.ok(screen.getByDisplayValue('external'));
});

it('reports failed reads when creating and editing a token', async (ctx) => {
  ctx.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'File unavailable' }, { status: 404 })
  );
  const { rerender } = render(
    <Site editing>
      <TokenCreate
        open
        onClose={mock.fn()}
      />
    </Site>
  );
  await screen.findByText('File unavailable');
  rerender(
    <Site editing>
      <TokenEdit
        id='missing'
        onClose={mock.fn()}
      />
    </Site>
  );
  await screen.findByText('File unavailable');
  assert.ok(screen.getByText(labels.edit.save).closest('button')?.disabled);
});

it('shows rule read errors, refreshes a clean draft and preserves edited content after failed writes', async (ctx) => {
  let status = 404;
  let content = 'First';
  ctx.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.includes('revision=')) return Response.json({ revision: 'a' });
    if (options.body) return Response.json({ error: 'Write denied' }, { status });
    return status === 404
      ? Response.json({ error: 'No rule' }, { status })
      : Response.json({ content, exists: true, file: 'gap.md' });
  });
  const form = (revision: string) => (
    <Site
      editing
      revision={revision}
    >
      <RuleEditorProvider>
        <RuleSlot ruleKey='gap' />
      </RuleEditorProvider>
    </Site>
  );
  const { rerender } = render(form('a'));
  fireEvent.click(screen.getByText(labels.edit.ruleAdd));
  await screen.findByText('No rule');
  assert.ok(screen.getByText(labels.edit.save).closest('button')!.disabled);
  status = 500;
  fireEvent.click(screen.getByText(labels.edit.cancel));
  fireEvent.click(screen.getByText(labels.edit.ruleAdd));
  await screen.findByDisplayValue('First');
  content = 'Second';
  rerender(form('b'));
  const field = await screen.findByDisplayValue('Second');
  fireEvent.change(field, { target: { value: 'Local' } });
  fireEvent.click(screen.getByText(labels.edit.save));
  await screen.findByText('Write denied');
  status = 409;
  content = '';
  fireEvent.click(screen.getByText(labels.edit.save));
  fireEvent.click(await screen.findByText(labels.edit.keepDraft));
  assert.ok(screen.getByDisplayValue('Local'));
});

it('leaves public pages free of edit controls even if a slot is present', async () => {
  const settings = settingsFromConfig(await resolvedConfig({}));
  const { container } = render(
    <Site>
      <AssistantProvider>
        <AssistantSettings />
        <AskAssistant target='gap' />
        <DraftAssistant
          task='description'
          target='gap'
          draft=''
          insert={mock.fn()}
        />
      </AssistantProvider>
      <RuleEditorProvider>
        <RuleSlot ruleKey='gap'>Public rule</RuleSlot>
        <RuleSlot ruleKey='empty' />
      </RuleEditorProvider>
      <TokenEdit
        id='gap'
        onClose={mock.fn()}
      />
      <TokenCreate
        open
        onClose={mock.fn()}
      />
      <GenerateSave items={[]} />
      <ContextRegen
        dir=''
        fallbackDir='out'
      />
      <McpModeSwitch mode='public' />
      <SettingsForm
        settings={settings}
        sections={[]}
        figma={figma}
      />
      <ImportForm figma={figma} />
      <Onboarding
        settings={settings}
        figma={figma}
        detected={[]}
        codeFolders={[]}
        connectedSource='starter'
        count={1}
        homeHref='/'
      />
    </Site>
  );
  assert.equal(container.textContent, 'Public rule');
  assert.equal(document.querySelector('button,dialog,input'), null);
});

it('retains the edited description and deprecation while incorporating untouched fields from disk', async (ctx) => {
  clearTokenEdits();
  const id = 'gap.sm';
  let revision = 'a';
  let status = 400;
  const posts: Record<string, unknown>[] = [];
  ctx.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.includes('revision=')) return Response.json({ revision });
    if (!options.body)
      return Response.json({
        id,
        revision,
        type: 'dimension',
        description: 'Original',
        deprecated: '',
        sources: [
          {
            path: 'a.json',
            mode: null,
            input: { text: revision === 'a' ? '8px' : '10px', json: false },
          },
        ],
      });
    posts.push(JSON.parse(String(options.body)));
    return Response.json({ error: 'Cannot write' }, { status });
  });
  const form = () => (
    <Site
      editing
      revision={revision}
    >
      <TokenEdit
        id={id}
        onClose={mock.fn()}
      />
    </Site>
  );
  const { rerender } = render(form());
  fireEvent.change(await screen.findByDisplayValue('Original'), { target: { value: 'My text' } });
  fireEvent.change(screen.getByDisplayValue('sm'), { target: { value: 'small' } });
  fireEvent.click(screen.getByText(labels.edit.deprecated));
  revision = 'b';
  rerender(form());
  fireEvent.click(await screen.findByText(labels.edit.keepMine));
  assert.ok(screen.getByDisplayValue('10px'));
  assert.ok(screen.getByDisplayValue('My text'));
  assert.ok(screen.getByDisplayValue('small'));
  fireEvent.click(screen.getByText(labels.edit.save));
  await screen.findByText('Cannot write');
  assert.equal(posts[0].deprecated, true);
  assert.equal(posts[0].revision, 'b');
  status = 409;
  fireEvent.click(screen.getByText(labels.edit.tokenDelete));
  fireEvent.click(screen.getByText(labels.edit.cancel));
  assert.ok(screen.getByDisplayValue('My text'));
  fireEvent.click(screen.getByText(labels.edit.tokenDelete));
  fireEvent.click(screen.getByRole('button', { name: labels.edit.tokenDelete }));
  await screen.findByText(labels.edit.tokenConflict);
  assert.equal(posts[1].action, 'token-delete');
});

it('keeps the rule draft when the file disappears during conflict resolution', async (ctx) => {
  let missing = false;
  ctx.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url.includes('revision=')) return Response.json({ revision: 'a' });
    if (options.body) {
      missing = true;
      return Response.json({ error: 'Changed' }, { status: 409 });
    }
    return missing
      ? Response.json({ error: 'Missing' }, { status: 404 })
      : Response.json({ content: 'First', exists: true, file: 'gap.md' });
  });
  render(
    <Site editing>
      <RuleEditorProvider>
        <RuleSlot
          ruleKey='gap'
          choices={[
            { key: 'gap', title: 'Gap' },
            { key: 'pad', title: 'Pad' },
          ]}
        />
      </RuleEditorProvider>
    </Site>
  );
  fireEvent.click(screen.getByText(labels.edit.ruleAdd));
  fireEvent.change(await screen.findByDisplayValue('First'), { target: { value: 'My draft' } });
  fireEvent.click(screen.getByText(labels.edit.save));
  const alert = await screen.findByRole('alert');
  assert.ok(alert.textContent.includes(labels.edit.ruleConflict));
  assert.ok(screen.getByDisplayValue('My draft'));
  assert.equal(screen.queryByText(labels.edit.useDisk), null);
});
