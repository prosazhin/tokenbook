import { it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import {
  modelEfforts,
  defaultEffort,
  taskEffort,
  effortChoices,
} from '../src/core/assistant-effort.ts';
import { assistant } from '../src/core/assistant.ts';
import { createModelReader } from '../src/next/model.ts';
import { fixture, px } from './helpers.ts';

const original = process.env;
before(() => {
  process.env = {
    NODE_ENV: 'test',
    OPENAI_API_KEY: 'synthetic-credential',
    GEMINI_API_KEY: 'synthetic-credential',
    OPENROUTER_API_KEY: 'synthetic-credential',
    AI_BASE_URL: 'https://mock.invalid/v1',
    AI_API_KEY: 'synthetic-credential',
  };
});
after(() => {
  process.env = original;
});

async function project(size = 6) {
  const cwd = await fixture({
    'tokenbook.config.json': {
      source: ['base.json'],
      context: { include: { rules: true, changelog: true } },
      publish: { audit: true, changelog: true, rules: true },
    },
    'base.json': {
      space: {
        $type: 'dimension',
        ...Object.fromEntries(
          Array.from({ length: size }, (_, i) => [
            's' + i,
            { $value: px(i + 5), $description: 'x'.repeat(320) },
          ])
        ),
      },
      gap: { $type: 'dimension', $value: '{space.s0}' },
      title: { $type: 'number', $value: 7 },
    },
    'rules/space.md': 'Spacing guide',
    'rules/space.s0.md': 'Smallest',
    'rules/index.md': 'Project',
  });
  const reader = createModelReader(
    { config: 'tokenbook.config.json', cwd },
    { edit: true, development: true }
  );
  const call = async (action: string, data: object = {}) =>
    (
      await assistant(
        cwd,
        join(cwd, 'tokenbook.config.json'),
        { action, ...data },
        () => reader.readModel(),
        new AbortController().signal
      )
    ).json();
  const selected = await call('ai-select', { ...(await call('ai-status')), next: 'local/chat' });
  assert.equal(selected.model, 'local/chat');
  const model = await reader.readModel();
  return {
    call,
    selected,
    mode: model.modes[0],
    revision: model.devRevision,
    ask: (data: object = {}) =>
      call('ai-chat', { ...selected, prompt: 'Audit', screen: 'tokens', locale: 'en', ...data }),
  };
}

it('bounds large audit samples and limits rule edits to related tokens, rules and dependencies', async (t) => {
  let request = '';
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    request = JSON.parse(String(init.body)).messages.at(-1).content;
    return Response.json({ choices: [{ message: { content: 'Done' } }] });
  });
  const { ask, revision } = await project(270);
  assert.equal((await ask({ check: 'grid', revision, locale: 'xx /' })).limited, true);
  const { context } = JSON.parse(request);
  assert.equal(context.locale, 'en');
  assert.ok(context.tokens.length > 0 && context.tokens.length < 250);
  assert.ok(JSON.stringify(context).length < 60000);
  assert.ok(context.issues.length > 0 && context.issues.length <= 60);
  assert.ok(context.issues.every((i: { check: string }) => i.check === 'grid'));
  assert.equal(
    (await ask({ prompt: 'Edit', task: 'rule', target: 'space.s0', draft: 'old' })).answer,
    'Done'
  );
  const rule = JSON.parse(request).context;
  assert.deepEqual(
    rule.tokens.map((t: { id: string }) => t.id),
    ['space.s0', 'gap']
  );
  assert.deepEqual(rule.rules, [
    ['space.s0', 'Smallest'],
    ['space', 'Spacing guide'],
  ]);
  assert.equal(rule.draft, 'old');
  assert.equal((await ask({ task: 'rule', target: 'space', draft: '' })).limited, true);
  assert.equal(JSON.parse(request).context.target, 'space');
  assert.equal((await ask({ task: 'rule', target: 'index', draft: '' })).answer, 'Done');
  assert.equal((await ask({ prompt: 'Where can I edit `title`?' })).answer, 'Done');
  assert.deepEqual(
    JSON.parse(request).context.tokens.map((t: { id: string }) => t.id),
    ['title']
  );
});

it('refuses invalid attachment, model, review and size requests before provider access', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('unexpected provider call');
  });
  const { ask, call, revision, selected, mode } = await project();
  for (const [data, code] of [
    [{ prompt: '  ' }, 'invalid'],
    [{ screen: 'x'.repeat(201) }, 'invalid'],
    [{ locale: 'x'.repeat(33) }, 'invalid'],
    [{ prompt: 'x'.repeat(4001) }, 'long'],
    [{ draft: 'x'.repeat(12001) }, 'long'],
    [{ check: 'private' }, 'invalid'],
    [{ check: 'grid', revision: 'obsolete' }, 'changed'],
    [{ task: 'rule', target: 'other', draft: '' }, 'excluded'],
    [{ task: 'description', target: 'gap' }, 'invalid'],
    [{ chatModel: 'invalid name' }, 'model'],
    [
      { chatModel: 'local/chat', targetKeyVersion: selected.keyVersion, chatEffort: 'high' },
      'effort',
    ],
    [{ changes: [{ id: 'gap', before: 'x'.repeat(81000) }], revision }, 'long'],
  ] as const)
    assert.equal((await ask(data)).error, code);
  for (const [data, code] of [
    [{ value: ' ' }, 'invalid'],
    [{ value: 'x'.repeat(4001) }, 'invalid'],
    [{ mode: 'other' }, 'source'],
    [{ value: 'oops' }, 'invalid'],
  ] as const) {
    assert.equal(
      (
        await call('ai-review', {
          ...selected,
          id: 'space.s0',
          revision,
          value: '12px',
          mode,
          ...data,
        })
      ).error,
      code
    );
  }
  assert.equal(
    (await call('ai-apply', { ...selected, revision, id: 'space.s0', value: '12px', mode })).error,
    'changed'
  );
  assert.equal(
    (await call('ai-select', { ...selected, next: 'other', targetKeyVersion: 'old' })).error,
    'changed'
  );
  assert.equal((await call('ai-select', { ...selected, nextEnabled: true })).error, 'changed');
  assert.equal((await call('ai-select', { ...selected, next: '' })).enabled, false);
  assert.equal(fetch.mock.callCount(), 0);
});

it('discards incomplete and unsafe answers, maps transport errors and limits distinct proposals', async (t) => {
  let reply: Response;
  t.mock.method(globalThis, 'fetch', async () => reply);
  const { ask, mode, call, selected } = await project();
  for (const [status, error] of [
    [401, 'auth'],
    [403, 'auth'],
    [429, 'limit'],
    [503, 'provider'],
  ] as const) {
    reply = new Response('private response', { status });
    assert.deepEqual(await ask(), { error });
  }
  for (reply of [
    new Response(null),
    new Response('bad json'),
    new Response('x'.repeat(2 * 1024 * 1024 + 1)),
    Response.json({ choices: [{ finish_reason: 'length', message: { content: 'partial' } }] }),
  ])
    assert.equal((await ask()).error, 'response');
  for (const content of [
    ' ',
    'x'.repeat(24001),
    'synthetic-credential',
    '{"answer":"synthetic\\u002dcredential"}',
    '{"answer":',
    '{}',
  ]) {
    reply = Response.json({ choices: [{ message: { content } }] });
    assert.equal((await ask()).error, 'response');
  }
  reply = Response.json({ data: null });
  assert.equal((await call('ai-models', selected)).error, 'provider');
  const proposal = { id: 'space.s0', mode, value: '16px', before: 'fake' };
  reply = Response.json({
    choices: [
      {
        message: {
          content: JSON.stringify({
            answer: 'Review',
            suggestions: [
              proposal,
              proposal,
              { ...proposal, mode: 'unknown' },
              ...Array.from({ length: 6 }, (_, i) => ({
                ...proposal,
                id: 'space.s' + i,
                mode: null,
              })),
            ],
          }),
        },
      },
    ],
  });
  const answer = await ask();
  assert.equal(answer.suggestions.length, 5);
  assert.deepEqual(
    answer.suggestions.map((s: { id: string }) => s.id),
    ['space.s0', 'space.s1', 'space.s2', 'space.s3', 'space.s4']
  );
  assert.deepEqual(answer.suggestions[0], {
    id: 'space.s0',
    mode: null,
    value: '16px',
    before: '5px',
  });
});

it('filters inactive and non-chat catalogue entries and never sends high effort implicitly', async (t) => {
  const { ask, call, selected } = await project();
  const sent: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    if (init.body) {
      const body = JSON.parse(String(init.body));
      assert.equal(body.reasoning_effort, undefined);
      sent.push(body.model);
      return Response.json({ choices: [{ message: { content: 'ok' } }] });
    }
    return Response.json({
      data: [
        { id: 'gpt-on' },
        { id: 'gemini-active' },
        { id: 'gpt-off', active: false },
        { id: 'gpt-bad', capabilities: { completion_chat: false } },
        { id: 'unknown', architecture: { output_modalities: ['video'] } },
        { id: 'bad id' },
        null,
        { id: 'synthetic-credential' },
      ],
    });
  });
  for (const company of ['openai', 'gemini', 'openrouter']) {
    const target = selected.companies.find((row: { company: string }) => row.company === company);
    const list = await call('ai-models', {
      ...selected,
      targetCompany: company,
      targetProvider: target.provider,
    });
    assert.deepEqual(
      list.models,
      company === 'openai'
        ? ['gpt-on']
        : company === 'gemini'
          ? ['gemini-active']
          : ['gemini-active', 'gpt-on']
    );
  }
  const local = await call('ai-models', selected);
  assert.ok(local.models.includes('unknown'));
  assert.ok(!local.models.includes('synthetic-credential'));
  for (const chatModel of [selected.model, 'unknown'])
    assert.equal((await ask({ chatModel, targetKeyVersion: selected.keyVersion })).answer, 'ok');
  assert.deepEqual(sent, ['local/chat', 'unknown']);
});

it('keeps auto within the advertised model budget, including sparse and premium-only catalogues', () => {
  for (const [company, id, levels] of [
    ['openai', 'o3-mini', 'low medium high'],
    ['gemini', 'gemini-4-neon', 'low medium high xhigh'],
    ['gemini', 'gemma-test', ''],
    ['groq', 'openai/gpt-oss-20b', 'low medium high'],
    ['anthropic', 'claude-sonnet-5-5', 'low medium high xhigh max'],
    ['xai', 'grok-4.5', 'low medium high'],
    ['xai', 'grok-3-mini-fast-latest', 'low high'],
    ['mistral', 'mistral-large-4-0', 'low medium high'],
    ['mistral', 'zai-glm-5-3-flash', 'low high max'],
    ['mistral', 'mistral-medium-3-5', 'none high'],
  ]) {
    const options = modelEfforts(company, id);
    assert.equal(options.join(' '), levels);
    assert.equal(taskEffort(options, 'audit'), levels ? 'high' : null);
    assert.equal(defaultEffort(options), levels ? levels.split(' ')[0] : null);
  }
  const premium = modelEfforts('openrouter', 'test', ['max', 'xhigh']);
  assert.equal(defaultEffort(premium), 'xhigh');
  assert.equal(taskEffort(premium, 'audit'), null);
  assert.deepEqual(effortChoices(premium), ['xhigh', 'max']);
});
