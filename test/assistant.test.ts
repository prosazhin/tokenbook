import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assistantText } from '../src/i18n-assistant.ts';
import { getHelpMessages, HELP_TOPICS, helpAnchor } from '../src/i18n-help.ts';
import { assistantHelp } from '../src/core/assistant-help.ts';
import {
  modelEfforts,
  defaultEffort,
  effortChoices,
  taskEffort,
} from '../src/core/assistant-effort.ts';
import { createModelReader } from '../src/next/model.ts';
import { createEditRoute } from '../src/next/edit-route.ts';
import { editRequest } from '../src/ui/edit-request.ts';
import { fixture } from './helpers.ts';

it('keeps assistant credentials server-side, respects context and rejects stale suggestions', async (t) => {
  const env = process.env;
  process.env = { ...env };
  delete process.env.AI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.AI_BASE_URL;
  t.after(() => {
    process.env = env;
  });
  const cwd = await fixture({
    'tokenbook.config.json': {
      source: ['tokens.json'],
      context: { include: { rules: false } },
      sections: [
        { id: 'secret', tokens: ['secret'], hidden: true },
        { id: 'color', tokens: ['color'] },
      ],
    },
    'rules/index.md': 'confidential rule',
    'tokens.json': {
      color: { $type: 'color', ink: { $value: '#123456' } },
      secret: { $type: 'color', other: { $value: '#abcdef' } },
    },
    '.env': 'AI_API_KEY=low-priority',
    '.env.local': 'AI_API_KEY=secret-test-credential\nAI_BASE_URL=https://test.invalid/v1',
  });
  const options = { config: 'tokenbook.config.json', cwd };
  const reader = createModelReader(options, { edit: true, development: true });
  const route = createEditRoute(options, true, reader);
  const make = (body: object, origin = 'http://localhost') =>
    new Request('http://localhost/edit', {
      method: 'POST',
      headers: { host: 'localhost', origin, 'x-tokenbook-edit': '1' },
      body: JSON.stringify(body),
    });
  const send = (action: string, data: object = {}) => route.POST(make({ action, ...data }));
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    calls++;
    assert.equal(url, 'https://test.invalid/v1/chat/completions');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer secret-test-credential');
    assert.equal(init?.redirect, 'error');
    const raw = String(init?.body);
    assert.doesNotMatch(raw, /secret-test-credential|confidential rule|secret.other/);
    const request = JSON.parse(raw);
    assert.equal(request.model, 'test-model');
    assert.equal(request.messages.length, 3);
    const { context } = JSON.parse(request.messages.at(-1).content);
    assert.equal(context.tokens[0].id, 'color.ink');
    assert.equal(context.screen, 'tokens');
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              answer: 'Review this',
              suggestions: [
                { id: 'secret.other', mode: null, value: 'x' },
                { id: 'color.ink', mode: null, value: '#224466', source: 'unknown' },
              ],
            }),
          },
        },
      ],
    });
  });
  assert.equal(
    (await createEditRoute(options, false, reader).POST(make({ action: 'ai-status' }))).status,
    404
  );
  assert.equal(
    (await route.POST(make({ action: 'ai-status' }, 'https://test.invalid'))).status,
    403
  );
  const status = await (await send('ai-status')).json();
  assert.equal(status.host, 'test.invalid');
  assert.doesNotMatch(JSON.stringify(status), /credential/);
  assert.equal((await send('ai-chat', status)).ok, false);
  assert.equal((await send('ai-select', { ...status, next: 'bad model' })).ok, false);
  const selected = await (await send('ai-select', { ...status, next: 'test-model' })).json();
  assert.equal(calls, 0);
  assert.equal((await send('ai-select', { ...status, next: 'stale' })).status, 409);
  const answer = await (
    await send('ai-chat', {
      ...selected,
      screen: 'tokens',
      locale: 'en',
      prompt: 'review',
      history: [
        { role: 'system', content: 'invalid' },
        { role: 'user', content: 'hello', revision: (await reader.readModel()).devRevision },
      ],
    })
  ).json();
  assert.equal(calls, 1);
  assert.deepEqual(answer.suggestions, [
    { id: 'color.ink', mode: null, value: '#224466', before: '#123456' },
  ]);
  for (const locale of ['ru', 'en']) {
    const t = assistantText(locale);
    for (const prompt of [
      t.priority,
      t.fixContrast,
      t.dependencies,
      t.themesPrompt,
      locale === 'ru' ? 'Подбери цвета для тёмной темы' : 'Choose colors for dark mode',
      locale === 'ru'
        ? 'Чем заменить устаревшие токены?'
        : 'Plan a migration for deprecated tokens',
    ]) {
      const response = await send('ai-chat', {
        ...selected,
        target: prompt === t.dependencies || prompt === t.themesPrompt ? 'color.ink' : undefined,
        screen: 'tokens',
        locale,
        prompt,
        history: [{ role: 'user', revision: answer.revision, content: 'hello' }],
      });
      assert.equal(response.status, 200, prompt);
    }
  }
  const proposal = { ...selected, ...answer.suggestions[0], revision: answer.revision };
  const review = await (await send('ai-review', proposal)).json();
  assert.equal(review.before, '#123456');
  assert.equal((await send('ai-apply', { ...proposal, plan: 'a'.repeat(64) })).ok, false);
  const path = join(cwd, 'tokens.json');
  const newer = readFileSync(path, 'utf8').replace('#123456', '#111111');
  writeFileSync(path, newer);
  assert.equal((await send('ai-apply', { ...proposal, plan: review.revision })).status, 409);
  assert.equal(readFileSync(path, 'utf8'), newer);
  // После записи откат действует только для той версии, в которой показана правка.
  const current = { ...proposal, revision: (await reader.readModel()).devRevision };
  const plan = await (await send('ai-review', current)).json();
  assert.equal(readFileSync(path, 'utf8'), newer);
  const applied = await (await send('ai-apply', { ...current, plan: plan.revision })).json();
  assert.equal(applied.savedRevision, (await reader.readModel()).devRevision);
  const saved = readFileSync(path, 'utf8');
  assert.match(saved, /#224466/);
  assert.equal(
    (await send('ai-undo', { ...selected, receipt: applied.receipt, revision: current.revision }))
      .status,
    409
  );
  assert.equal(readFileSync(path, 'utf8'), saved);
  const undo = { ...selected, receipt: applied.receipt, revision: applied.savedRevision };
  assert.equal((await send('ai-undo', undo)).status, 200);
  assert.equal(readFileSync(path, 'utf8'), newer);
  assert.equal((await send('ai-undo', undo)).status, 409);
  writeFileSync(join(cwd, '.env.local'), 'AI_BASE_URL=http://localhost:11434/v1');
  assert.equal((await send('ai-chat', selected)).status, 409);
  assert.equal((await (await send('ai-status')).json()).model, '');
  assert.equal(calls, 13); // Первый вопрос и шесть запросов на каждом языке.
});

it('stays off without credentials, supports a local endpoint and hides provider errors', async (t) => {
  const env = process.env;
  process.env = { ...env };
  delete process.env.AI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.AI_BASE_URL;
  t.after(() => {
    process.env = env;
  });
  const cwd = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { size: { $type: 'number', $value: 2 } },
  });
  const options = { cwd, config: 'tokenbook.config.json' };
  const route = createEditRoute(
    options,
    true,
    createModelReader(options, { edit: true, development: true })
  );
  const send = (action: string, data: object = {}) =>
    route.POST(
      new Request('http://localhost/edit', {
        method: 'POST',
        headers: { host: 'localhost', 'x-tokenbook-edit': '1' },
        body: JSON.stringify({ action, ...data }),
      })
    );
  const disabled = await (await send('ai-status')).json();
  assert.equal(disabled.ready, false);
  assert.equal((await send('ai-select', { ...disabled, next: 'chat' })).ok, false);
  writeFileSync(join(cwd, '.env'), 'AI_BASE_URL=https://test.invalid/v1');
  writeFileSync(join(cwd, '.env.local'), 'AI_API_KEY=unrelated');
  assert.equal((await (await send('ai-status')).json()).ready, false);
  writeFileSync(join(cwd, '.env'), 'AI_API_KEY=unrelated');
  writeFileSync(join(cwd, '.env.local'), 'AI_BASE_URL=http://127.0.0.1:11434/v1');
  const local = await (await send('ai-status')).json();
  assert.equal(local.ready, true);
  const selected = await (await send('ai-select', { ...local, next: 'local:latest' })).json();
  // В прежней версии компания определялась только по адресу сервера.
  writeFileSync(
    join(cwd, '.tokenbook/ai.json'),
    JSON.stringify({ provider: selected.provider, model: selected.model })
  );
  assert.deepEqual(await (await send('ai-status')).json(), selected);
  const calls = t.mock.method(
    globalThis,
    'fetch',
    async (url: RequestInfo | URL, init?: RequestInit) => {
      assert.equal(new Headers(init?.headers).has('authorization'), false);
      if (url === 'http://127.0.0.1:11434/v1/models')
        return new Response('private provider details', { status: 401 });
      return Response.json({ choices: [{ message: { content: 'Plain answer' } }] });
    }
  );
  assert.deepEqual(await (await send('ai-models', selected)).json(), { error: 'auth' });
  const answer = await (
    await send('ai-chat', { ...selected, screen: 'tokens', locale: 'en', prompt: 'what?' })
  ).json();
  assert.equal(answer.answer, 'Plain answer');
  assert.deepEqual(answer.suggestions, []);
  assert.equal(calls.mock.callCount(), 2);
  for (const response of [
    Response.json({ choices: [{ finish_reason: 'length', message: { content: 'partial' } }] }),
    Response.json({ choices: [{ message: { content: '{"answer":' } }] }),
    Response.json({ choices: [{ message: { content: '{"suggestions":[]}' } }] }),
    new Response('x'.repeat(2 * 1024 * 1024 + 1)),
    new Response('<html>'),
  ]) {
    calls.mock.mockImplementationOnce(async () => response);
    assert.deepEqual(
      await (
        await send('ai-chat', { ...selected, screen: 'tokens', locale: 'en', prompt: 'what?' })
      ).json(),
      { error: 'response' }
    );
  }
  writeFileSync(join(cwd, '.tokenbook/ai.json'), '{');
  const recovered = await (await send('ai-status')).json();
  assert.equal(recovered.model, '');
  assert.equal((await send('ai-select', { ...recovered, next: 'local:latest' })).ok, true);
  writeFileSync(join(cwd, '.env.local'), 'AI_BASE_URL=http://test.invalid/v1');
  assert.equal((await send('ai-status')).ok, false);
});

it('rejects invalid successful edit responses', async (t) => {
  for (const text of ['<html>', 'null', '[]', 'false', '{}', '{"ok":false}']) {
    const mock = t.mock.method(globalThis, 'fetch', async () => new Response(text));
    await assert.rejects(editRequest('/files', { action: 'rule' }), /Invalid response/);
    mock.mock.restore();
  }
});

it('distinguishes a missing token from a temporarily unreadable project', async () => {
  const cwd = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { size: { $type: 'number', $value: 2 } },
  });
  const options = { cwd, config: 'tokenbook.config.json' };
  const route = createEditRoute(
    options,
    true,
    createModelReader(options, { edit: true, development: true })
  );
  const get = (id: string) =>
    route.GET(new Request('http://localhost/edit?token=' + id, { headers: { host: 'localhost' } }));
  assert.equal((await get('unknown')).status, 404);
  assert.equal((await get('size')).status, 200);
  writeFileSync(join(cwd, 'tokens.json'), '{');
  assert.equal((await get('size')).status, 503);
  writeFileSync(join(cwd, 'tokens.json'), JSON.stringify({ size: { $type: 'number', $value: 3 } }));
  assert.equal((await get('size')).status, 200);
});

it('isolates provider keys, discovers chat models and chooses effort by task', async (t) => {
  const env = process.env;
  process.env = {
    ...env,
    OPENAI_API_KEY: 'secret-openai',
    GEMINI_API_KEY: 'secret-gemini',
    GROQ_API_KEY: 'secret-groq',
    XAI_API_KEY: 'secret-xai',
    MISTRAL_API_KEY: 'secret-mistral',
    DEEPSEEK_API_KEY: 'secret-deepseek',
    OPENROUTER_API_KEY: 'secret-openrouter',
    AI_API_KEY: 'secret-custom',
    AI_BASE_URL: 'https://test.invalid/v1',
  };
  t.after(() => {
    process.env = env;
  });
  const cwd = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { size: { $type: 'number', $value: 2 } },
  });
  const options = { cwd, config: 'tokenbook.config.json' };
  const reader = createModelReader(options, { edit: true, development: true });
  const route = createEditRoute(options, true, reader);
  const send = (action: string, data: object = {}) =>
    route.POST(
      new Request('http://localhost/edit', {
        method: 'POST',
        headers: { host: 'localhost', 'x-tokenbook-edit': '1' },
        body: JSON.stringify({ action, ...data }),
      })
    );
  let status = await (await send('ai-status')).json();
  assert.equal(status.company, 'custom');
  assert.doesNotMatch(JSON.stringify(status), /secret-/);
  const calls: { url: string; key: string | null; body?: Record<string, unknown> }[] = [];
  let listed = '';
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(url),
      key: new Headers(init?.headers).get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    if (!init?.body)
      return Response.json({
        data: [listed, listed, 'text-embedding-3-small'].map((id) => ({
          id,
          reasoning:
            id === 'openai/gpt-5-mini' ? { supported_efforts: ['medium', 'high'] } : undefined,
        })),
      });
    if (String(url).startsWith('https://api.mistral.ai/')) {
      return Response.json({
        choices: [
          {
            message: {
              content: [
                { type: 'thinking', thinking: [{ type: 'text', text: 'private' }] },
                { type: 'text', text: 'ok' },
              ],
            },
          },
        ],
      });
    }
    return Response.json({ choices: [{ message: { content: 'ok' } }] });
  });
  const revision = (await reader.readModel()).devRevision;
  for (const [company, base, model, effort, task] of [
    [
      'openai',
      'https://api.openai.com/v1',
      'gpt-5-mini',
      'low',
      { task: 'description', target: 'size', draft: '' },
    ],
    [
      'gemini',
      'https://generativelanguage.googleapis.com/v1beta/openai',
      'gemini-2.5-flash',
      'medium',
      { task: 'rule', target: 'size', draft: '' },
    ],
    [
      'groq',
      'https://api.groq.com/openai/v1',
      'openai/gpt-oss-20b',
      'high',
      { check: 'contrast', revision },
    ],
    ['openai', 'https://api.openai.com/v1', 'gpt-6.1-terra', 'medium', {}],
    [
      'openai',
      'https://api.openai.com/v1',
      'gpt-6.3-astra-2026-10-12',
      'high',
      { check: 'contrast', revision },
    ],
    ['openai', 'https://api.openai.com/v1', 'gpt-6-luna', 'medium', {}],
    ['openai', 'https://api.openai.com/v1', 'gpt-6.2-sol', 'medium', {}],
    ['xai', 'https://api.x.ai/v1', 'grok-4.7', 'medium', {}],
    ['xai', 'https://api.x.ai/v1', 'grok-4', undefined, {}],
    [
      'mistral',
      'https://api.mistral.ai/v1',
      'mistral-small-2603',
      'high',
      { check: 'contrast', revision },
    ],
    ['deepseek', 'https://api.deepseek.com', 'deepseek-v4-pro', 'low', {}],
    ['deepseek', 'https://api.deepseek.com', 'deepseek-chat', undefined, {}],
    ['openrouter', 'https://openrouter.ai/api/v1', 'openai/gpt-5-mini', undefined, {}],
    ['openrouter', 'https://openrouter.ai/api/v1', 'other/no-effort:free', undefined, {}],
    ['openai', 'https://api.openai.com/v1', 'gpt-4o', undefined, {}],
    ['custom', 'https://test.invalid/v1', 'gpt-5-mini', undefined, {}],
  ] as const) {
    listed = company === 'gemini' ? 'models/' + model : model;
    const targetProvider = status.companies.find(
      (c: { company: string }) => c.company === company
    ).provider;
    const target = { ...status, targetCompany: company, targetProvider };
    const beforeCatalog = calls.length;
    assert.equal(
      (await send('ai-models', { ...target, targetKeyVersion: 'obsolete' })).status,
      409
    );
    assert.equal(calls.length, beforeCatalog);
    const result = await (await send('ai-models', target)).json();
    assert.deepEqual(
      result.models,
      company === 'custom' ? [model, 'text-embedding-3-small'] : [model]
    );
    assert.equal((await (await send('ai-status')).json()).company, status.company);
    const previous = status;
    status = await (
      await send('ai-select', { ...target, next: model, nextEffort: effort ? 'auto' : undefined })
    ).json();
    if (model === 'openai/gpt-5-mini') {
      const saved = JSON.parse(readFileSync(join(cwd, '.tokenbook/ai.json'), 'utf8'));
      assert.deepEqual(saved.efforts, ['medium', 'high']);
      // Список в памяти больше не содержит выбранную модель.
      listed = 'another/model';
      await send('ai-models', status);
      assert.equal(calls.pop()?.url, base + '/models/user');
    }
    assert.equal(status.company, company);
    assert.deepEqual(await (await send('ai-status')).json(), status);
    assert.equal((await send('ai-chat', previous)).status, 409);
    const response = await send('ai-chat', {
      ...status,
      screen: 'tokens',
      locale: 'en',
      prompt: 'help',
      ...task,
    });
    assert.equal((await response.json()).answer, 'ok');
    assert.deepEqual(
      calls.map((c) => c.url),
      [base + (company === 'openrouter' ? '/models/user' : '/models'), base + '/chat/completions']
    );
    assert.ok(calls.every((c) => c.key === 'Bearer secret-' + company));
    assert.equal(calls[1].body?.reasoning_effort, effort);
    assert.deepEqual(
      calls[1].body?.reasoning,
      model === 'openai/gpt-5-mini' ? { effort: 'medium' } : undefined
    );
    assert.deepEqual(
      calls[1].body?.thinking,
      model === 'deepseek-v4-pro' ? { type: 'enabled' } : undefined
    );
    assert.doesNotMatch(JSON.stringify(calls[1].body), /secret-/);
    assert.doesNotMatch(readFileSync(join(cwd, '.tokenbook/ai.json'), 'utf8'), /secret-/);
    if (model === 'deepseek-v4-pro') {
      const audit = { screen: 'audit', locale: 'en', prompt: 'check', check: 'contrast', revision };
      assert.ok((await send('ai-chat', { ...status, ...audit })).ok);
      assert.equal(calls.at(-1)?.body?.reasoning_effort, 'high');
      assert.ok(
        (
          await send('ai-chat', {
            ...status,
            ...audit,
            check: undefined,
            changes: [{ id: 'size' }],
          })
        ).ok
      );
      assert.equal(calls.at(-1)?.body?.reasoning_effort, 'high');
      status = await (
        await send('ai-select', { ...status, next: model, nextEffort: 'max' })
      ).json();
      assert.equal(status.effort, 'max');
      assert.ok((await send('ai-chat', { ...status, ...audit })).ok);
      assert.equal(calls.at(-1)?.body?.reasoning_effort, 'max');
    }
    calls.length = 0;
  }
  delete process.env.GEMINI_API_KEY;
  const gemini = status.companies.find((c: { company: string }) => c.company === 'gemini');
  assert.deepEqual(
    await (
      await send('ai-models', {
        ...status,
        targetCompany: 'gemini',
        targetProvider: gemini.provider,
      })
    ).json(),
    { error: 'key' }
  );
  assert.equal((await send('ai-models', { ...status, targetCompany: '__proto__' })).status, 409);
  assert.equal(calls.length, 0);
});

it('paginates Claude models and reads only completed text blocks from native Messages', async (t) => {
  const env = process.env;
  process.env = { ...env, ANTHROPIC_API_KEY: 'secret-anthropic', OPENAI_API_KEY: 'secret-openai' };
  t.after(() => {
    process.env = env;
  });
  const cwd = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { size: { $type: 'number', $value: 2 } },
  });
  const options = { cwd, config: 'tokenbook.config.json' };
  const route = createEditRoute(
    options,
    true,
    createModelReader(options, { edit: true, development: true })
  );
  const send = (action: string, data: object = {}) =>
    route.POST(
      new Request('http://localhost/edit', {
        method: 'POST',
        headers: { host: 'localhost', 'x-tokenbook-edit': '1' },
        body: JSON.stringify({ action, ...data }),
      })
    );
  const status = await (await send('ai-status')).json();
  const target = {
    ...status,
    targetCompany: 'anthropic',
    targetProvider: status.companies.find((c: { company: string }) => c.company === 'anthropic')
      .provider,
  };
  let repeated = false;
  let stop = 'end_turn';
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('x-api-key'), 'secret-anthropic');
    assert.equal(headers.get('anthropic-version'), '2023-06-01');
    assert.equal(headers.has('authorization'), false);
    assert.equal(init?.redirect, 'error');
    const path = String(url).replace('https://api.anthropic.com/v1', '');
    paths.push(path);
    if (path === '/models' || repeated)
      return Response.json({
        data: [{ id: 'claude-sonnet-4-6' }],
        has_more: true,
        last_id: 'claude-sonnet-4-6',
      });
    if (path === '/models?after_id=claude-sonnet-4-6')
      return Response.json({
        data: [{ id: 'claude-haiku-4-5' }, { id: 'claude-sonnet-4-6' }],
        has_more: false,
      });
    assert.equal(path, '/messages');
    const body = JSON.parse(String(init?.body));
    assert.ok(body.max_tokens > 0);
    assert.match(body.system, /Tokenbook/);
    assert.deepEqual(
      body.messages.map((m: { role: string }) => m.role),
      ['user']
    );
    assert.equal(body.reasoning_effort, undefined);
    assert.deepEqual(
      body.output_config,
      body.model === 'claude-sonnet-4-6' ? { effort: 'low' } : undefined
    );
    assert.deepEqual(
      body.thinking,
      body.model === 'claude-sonnet-4-6' ? { type: 'adaptive' } : { type: 'disabled' }
    );
    return Response.json({
      stop_reason: stop,
      content: [
        { type: 'thinking', thinking: 'private' },
        { type: 'text', text: 'First ' },
        { type: 'text', text: 'second' },
      ],
    });
  });
  assert.deepEqual(await (await send('ai-models', target)).json(), {
    models: ['claude-haiku-4-5', 'claude-sonnet-4-6'],
  });
  assert.deepEqual(paths, ['/models', '/models?after_id=claude-sonnet-4-6']);
  repeated = true;
  assert.deepEqual(await (await send('ai-models', target)).json(), { error: 'provider' });
  repeated = false;
  const chat = {
    screen: 'tokens',
    locale: 'en',
    task: 'description',
    target: 'size',
    draft: '',
    prompt: 'describe',
  };
  const selected = await (await send('ai-select', { ...target, next: 'claude-sonnet-4-6' })).json();
  assert.equal(
    (await (await send('ai-chat', { ...selected, ...chat })).json()).answer,
    'First second'
  );
  const older = await (await send('ai-select', { ...selected, next: 'claude-haiku-4-5' })).json();
  stop = 'max_tokens';
  assert.deepEqual(await (await send('ai-chat', { ...older, ...chat })).json(), {
    error: 'response',
  });
});

it('defaults to the most economical effort and saves changes independently of the model', async (t) => {
  const env = process.env;
  process.env = { ...env, OPENAI_API_KEY: 'fake-openai' };
  delete process.env.AI_BASE_URL;
  t.after(() => {
    process.env = env;
  });
  const cwd = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { size: { $type: 'number', $value: 2 } },
  });
  const options = { cwd, config: 'tokenbook.config.json' };
  const reader = createModelReader(options, { edit: true, development: true });
  const route = createEditRoute(options, true, reader);
  const send = (action: string, data: object = {}) =>
    route.POST(
      new Request('http://localhost/edit', {
        method: 'POST',
        headers: { host: 'localhost', 'x-tokenbook-edit': '1' },
        body: JSON.stringify({ action, ...data }),
      })
    );
  const sent: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    if (!init.body) return Response.json({ data: [{ id: 'gpt-6-luna' }] });
    const body = JSON.parse(String(init.body));
    sent.push(body.reasoning_effort);
    if (body.reasoning_effort === 'medium') assert.equal(body.model, 'gpt-6-luna');
    return Response.json({ choices: [{ message: { content: 'ok' } }] });
  });
  const status = await (await send('ai-status')).json();
  const next = 'gpt-6.1-terra';
  const low = await (await send('ai-select', { ...status, next })).json();
  assert.equal(low.effort, 'low');
  const audit = {
    screen: 'audit',
    locale: 'en',
    prompt: 'check',
    check: 'contrast',
    revision: (await reader.readModel()).devRevision,
  };
  assert.ok((await send('ai-chat', { ...low, ...audit })).ok);
  const high = await (await send('ai-select', { ...low, next, nextEffort: 'high' })).json();
  assert.equal(high.effort, 'high');
  assert.deepEqual(await (await send('ai-status')).json(), high);
  assert.equal((await send('ai-select', { ...low, next, nextEffort: 'medium' })).status, 409);
  const description = {
    screen: 'tokens',
    locale: 'en',
    prompt: 'describe',
    task: 'description',
    target: 'size',
    draft: '',
  };
  assert.ok((await send('ai-chat', { ...high, ...description })).ok);
  for (const [model, choice] of [
    ['gpt-4o', 'auto'],
    ['gpt-6.3-astra', 'none'],
    ['gpt-6.2-sol', 'none'],
    [next, 'invalid'],
    [next, 'max'],
  ]) {
    assert.equal(
      (await send('ai-select', { ...high, next: model, nextEffort: choice })).status,
      400
    );
  }
  assert.deepEqual(await (await send('ai-status')).json(), high);
  const auto = await (await send('ai-select', { ...high, next, nextEffort: 'auto' })).json();
  assert.ok((await send('ai-chat', { ...auto, ...description })).ok);
  assert.ok((await send('ai-chat', { ...auto, ...audit })).ok);
  const luna = await (
    await send('ai-select', { ...auto, next: 'gpt-6-luna', nextEffort: 'none' })
  ).json();
  assert.equal(luna.effort, 'none');
  assert.deepEqual(await (await send('ai-status')).json(), luna);
  assert.ok((await send('ai-chat', { ...luna, ...audit })).ok);
  const unsupported = await (await send('ai-select', { ...luna, next: 'gpt-4o' })).json();
  assert.equal(unsupported.effort, null);
  assert.ok((await send('ai-chat', { ...unsupported, ...audit })).ok);
  assert.deepEqual(sent, ['low', 'high', 'low', 'high', 'none', undefined]);
  const before = readFileSync(join(cwd, '.tokenbook/ai.json'), 'utf8');
  const override = {
    ...unsupported,
    ...audit,
    chatModel: 'gpt-6-luna',
    chatEffort: 'medium',
    targetKeyVersion: unsupported.keyVersion,
  };
  assert.equal((await send('ai-chat', override)).status, 400);
  await send('ai-models', unsupported);
  assert.equal((await send('ai-chat', { ...override, chatEffort: 'max' })).status, 400);
  assert.equal((await send('ai-chat', { ...override, targetKeyVersion: 'old' })).status, 409);
  assert.equal(sent.length, 6);
  assert.ok((await send('ai-chat', override)).ok);
  assert.equal(sent.at(-1), 'medium');
  assert.equal(readFileSync(join(cwd, '.tokenbook/ai.json'), 'utf8'), before);
});

it('limits choices to the documented model and API, including dated IDs', () => {
  for (const id of [
    'gpt-6-luna',
    'gpt-6.1-terra',
    'gpt-5.4-nano',
    'gpt-5.6-sol',
    'gpt-5.5',
    'gpt-5.2',
    'gpt-6-luna-2026-10-12',
    'gpt-6-sol',
  ]) {
    const levels = modelEfforts('openai', id);
    assert.deepEqual(levels, ['none', 'low', 'medium', 'high', 'xhigh']);
    assert.equal(defaultEffort(levels), 'low');
    assert.equal(taskEffort(levels, 'normal'), 'medium');
    assert.equal(taskEffort(levels, 'audit'), 'high');
  }
  for (const id of ['gpt-6.3-astra', 'gpt-6-astra', 'gpt-6.2-sol', 'gpt-6.1-sol'])
    assert.deepEqual(modelEfforts('openai', id), ['low', 'medium', 'high', 'xhigh']);
  assert.deepEqual(modelEfforts('openai', 'gpt-5-mini'), ['minimal', 'low', 'medium', 'high']);
  assert.deepEqual(modelEfforts('openai', 'gpt-5.1'), ['none', 'low', 'medium', 'high']);
  assert.deepEqual(modelEfforts('openai', 'gpt-6.9-sol'), []);
  assert.deepEqual(modelEfforts('custom', 'gpt-6-luna'), []);
  assert.deepEqual(modelEfforts('anthropic', 'claude-haiku-4-5-20251001'), ['none']);
  assert.deepEqual(modelEfforts('anthropic', 'claude-sonnet-4-6'), [
    'none',
    'low',
    'medium',
    'high',
    'max',
  ]);
  for (const id of ['claude-sonnet-5-5', 'claude-fable-5-2', 'claude-opus-5-6'])
    assert.deepEqual(modelEfforts('anthropic', id), ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.deepEqual(modelEfforts('gemini', 'gemini-3-pro-preview'), ['low', 'high']);
  assert.deepEqual(modelEfforts('gemini', 'gemini-2.5-pro'), ['low', 'medium', 'high']);
  assert.deepEqual(modelEfforts('gemini', 'gemini-helium'), [
    'minimal',
    'low',
    'medium',
    'high',
    'xhigh',
  ]);
  assert.deepEqual(modelEfforts('xai', 'grok-5-beta'), ['low', 'medium', 'high', 'max']);
  assert.deepEqual(modelEfforts('xai', 'grok-4.3'), ['none', 'low', 'medium']);
  assert.deepEqual(modelEfforts('mistral', 'mistral-small-2603'), ['none', 'high']);
  assert.deepEqual(modelEfforts('deepseek', 'deepseek-v4-pro'), ['none', 'low', 'high', 'max']);
  assert.deepEqual(effortChoices(['none', 'max']), ['none', 'max']);
  assert.equal(taskEffort(['none', 'max'], 'audit'), 'none');
  assert.equal(taskEffort(['low', 'high', 'max'], 'normal'), 'low');
  assert.equal(taskEffort(['low', 'high', 'max'], 'audit'), 'high');
});

it('sends native effort fields and blocks a revoked choice without sending a completion', async (t) => {
  const env = process.env;
  process.env = {
    ...env,
    OPENAI_API_KEY: 'fake-openai',
    ANTHROPIC_API_KEY: 'fake-anthropic',
    DEEPSEEK_API_KEY: 'fake-deepseek',
    MISTRAL_API_KEY: 'fake-mistral',
    GEMINI_API_KEY: 'fake-gemini',
    GROQ_API_KEY: 'fake-groq',
    XAI_API_KEY: 'fake-xai',
    OPENROUTER_API_KEY: 'fake-openrouter',
  };
  delete process.env.AI_BASE_URL;
  t.after(() => {
    process.env = env;
  });
  const cwd = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { size: { $type: 'number', $value: 2 } },
  });
  const options = { cwd, config: 'tokenbook.config.json' };
  const reader = createModelReader(options, { edit: true, development: true });
  const route = createEditRoute(options, true, reader);
  const send = (action: string, data: object = {}) =>
    route.POST(
      new Request('http://localhost/edit', {
        method: 'POST',
        headers: { host: 'localhost', 'x-tokenbook-edit': '1' },
        body: JSON.stringify({ action, ...data }),
      })
    );

  const calls: Record<string, unknown>[] = [];
  let mandatory = false;
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    if (!init.body)
      return Response.json({
        data: [
          { id: 'one', reasoning: { supported_efforts: ['none', 'max'], mandatory } },
          { id: 'all', reasoning: { supported_efforts: null, mandatory: true } },
          { id: 'absent', reasoning: {} },
        ],
      });
    calls.push(JSON.parse(String(init.body)));
    return Response.json({
      choices: [{ message: { content: 'ok' } }],
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'ok' }],
    });
  });
  let status = await (await send('ai-status')).json();
  const question = { screen: 'tokens', locale: 'en', prompt: 'help' };
  for (const [company, next, nextEffort, expected] of [
    ['openai', 'gpt-5', 'minimal', { reasoning_effort: 'minimal' }],
    ['openai', 'gpt-6.3-astra', 'xhigh', { reasoning_effort: 'xhigh' }],
    ['anthropic', 'claude-sonnet-4-6', 'none', { thinking: { type: 'disabled' } }],
    [
      'anthropic',
      'claude-opus-4-7',
      'max',
      { thinking: { type: 'adaptive' }, output_config: { effort: 'max' } },
    ],
    ['anthropic', 'claude-opus-4-5', 'medium', { output_config: { effort: 'medium' } }],
    ['deepseek', 'deepseek-flash', 'none', { thinking: { type: 'disabled' } }],
    ['groq', 'qwen/qwen3.8-27b', 'none', { reasoning_effort: 'none' }],
    ['groq', 'meta-models/muse-spark-open', undefined, { reasoning_effort: 'low' }],
    ['gemini', 'gemini-2.5-flash', 'none', { reasoning_effort: 'none' }],
    ['gemini', 'gemini-3.6-flash', 'minimal', { reasoning_effort: 'minimal' }],
    ['xai', 'grok-4.3', 'none', { reasoning_effort: 'none' }],
    ['mistral', 'mistral-medium-3-5', 'none', { reasoning_effort: 'none' }],
    ['openrouter', 'one', 'none', { reasoning: { effort: 'none' } }],
  ] as const) {
    const targetProvider = status.companies.find(
      (item: { company: string }) => item.company === company
    ).provider;
    const target = { ...status, targetCompany: company, targetProvider };
    if (company === 'openrouter') {
      const catalog = await (await send('ai-models', { ...target, includeEfforts: true })).json();
      assert.deepEqual(catalog.efforts, {
        one: ['none', 'max'],
        all: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
        absent: [],
      });
      assert.equal((await send('ai-select', { ...target, next, nextEffort: 'auto' })).status, 400);
    }
    status = await (await send('ai-select', { ...target, next, nextEffort })).json();
    assert.equal(status.model, next);
    assert.deepEqual(await (await send('ai-status')).json(), status);
    assert.ok((await send('ai-chat', { ...status, ...question })).ok);
    const { model, messages, system, max_tokens, ...payload } = calls.at(-1)!;
    assert.equal(model, next);
    assert.ok(Array.isArray(messages));
    assert.equal(!!system && !!max_tokens, company === 'anthropic');
    assert.deepEqual(payload, expected);
  }
  mandatory = true;
  const before = calls.length;
  await send('ai-models', status);
  const stale = await (await send('ai-status')).json();
  assert.equal(stale.effortChanged, true);
  assert.deepEqual(stale.efforts, ['max']);
  assert.equal((await send('ai-chat', { ...status, ...question })).status, 409);
  assert.equal((await send('ai-chat', { ...stale, ...question })).status, 400);
  assert.equal(
    (
      await send('ai-chat', {
        ...stale,
        ...question,
        chatModel: 'one',
        chatEffort: null,
        targetKeyVersion: stale.keyVersion,
      })
    ).status,
    400
  );
  assert.equal(calls.length, before);
  const restored = await (
    await send('ai-select', { ...stale, next: 'one', nextEffort: 'max' })
  ).json();
  assert.ok((await send('ai-chat', { ...restored, ...question })).ok);
  assert.deepEqual(calls.at(-1)?.reasoning, { effort: 'max' });
});

it('grounds help in one local topic and drops stale project evidence before sending', async (t) => {
  const cwd = await fixture({
    'tokenbook.config.json': {
      source: ['tokens.json'],
      sections: [{ id: 'private', tokens: ['private'], hidden: true }],
      context: { include: { rules: false } },
    },
    'tokens.json': {
      space: { $type: 'number', sm: { $value: 8 }, small: { $value: 99 } },
      private: { $type: 'number', marker: { $value: 1234567 } },
    },
    'rules/index.md': 'internal-rule-marker',
    '.env.local': 'AI_BASE_URL=http://127.0.0.1:11434/v1\nAI_API_KEY=mock-secret-credential',
  });
  const options = { cwd, config: 'tokenbook.config.json' };
  const reader = createModelReader(options, { edit: true, development: true });
  const route = createEditRoute(options, true, reader);
  const send = async (action: string, data: object = {}) =>
    (
      await route.POST(
        new Request('http://localhost/edit', {
          method: 'POST',
          headers: { host: 'localhost', 'x-tokenbook-edit': '1' },
          body: JSON.stringify({ action, ...data }),
        })
      )
    ).json();
  const selected = await send('ai-select', { ...(await send('ai-status')), next: 'local/test' });
  const revision = (await reader.readModel()).devRevision;
  const calls = t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, init?: RequestInit) => {
      assert.doesNotMatch(
        String(init?.body),
        /private\.marker|1234567|internal-rule-marker|mock-secret-credential|history-marker|route-marker|change-marker|space\.small/
      );
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: 'ok',
                suggestions: [{ id: 'space.sm', value: '9', mode: null }],
              }),
            },
          },
        ],
      });
    }
  );
  const ask = async (prompt: string, data: object = {}) => {
    const response = await send('ai-chat', {
      ...selected,
      screen: 'route-marker',
      locale: 'ru',
      prompt,
      history: [{ role: 'user', revision: 'obsolete', content: 'history-marker' }],
      ...data,
    });
    assert.equal(response.answer, 'ok');
    const messages = JSON.parse(String(calls.mock.calls.at(-1)!.arguments[1]?.body)).messages;
    assert.equal(messages.length, 2);
    return { response, context: JSON.parse(messages.at(-1).content).context };
  };
  for (const [prompt, locale, anchor, fragment] of [
    ['Как подключить Figma?', 'ru', 'settings-import', 'file_variables:read'],
    ['Как изменить язык?', 'ru', 'settings-project', 'Языки'],
    ['How do I publish CSS?', 'en', 'settings-generate', 'CSS'],
  ]) {
    const { response, context } = await ask(prompt, {
      locale,
      target: 'space.sm',
      revision,
      check: 'text',
      changes: [{ id: 'space.sm', after: 'change-marker' }],
      history: [{ role: 'assistant', revision, content: 'history-marker' }],
    });
    assert.equal(response.help.anchor, anchor);
    assert.deepEqual(response.suggestions, []);
    assert.deepEqual(Object.keys(context).sort(), ['help', 'locale', 'screen']);
    assert.ok(context.help.includes(fragment));
    assert.equal(context.screen, 'overview');
  }
  for (const prompt of [
    'Как настроить сортировку токенов?',
    'Where can I adjust contrast thresholds?',
    'Что такое токен?',
  ]) {
    const { context } = await ask(prompt, {
      history: [{ role: 'user', revision, content: 'history-marker' }],
    });
    assert.equal(context.tokens, undefined);
    assert.equal(context.issues, undefined);
  }
  const attached = {
    target: 'space.sm',
    revision,
    history: [{ role: 'user', revision, content: 'history-marker' }],
  };
  for (const [prompt, anchor] of [
    ['Покажи, как настроить формат токенов', 'tokens-format'],
    ['Show me how to customize token formats', 'tokens-format'],
    ['Покажи, как в Tokenbook работает поиск токенов', 'start-result'],
    ['Покажите, как организовать токены по назначению', undefined],
    ['Could you show me how to group tokens by usage?', undefined],
  ]) {
    const { response, context } = await ask(prompt!, attached);
    assert.equal(response.help?.anchor, anchor);
    assert.equal(context.target, undefined);
    assert.equal(context.tokens, undefined);
  }
  for (const prompt of [
    'Как изменить единицы измерения у этого токена?',
    'How can I switch this token to rem?',
  ]) {
    const { context } = await ask(prompt, attached);
    assert.equal(context.target, 'space.sm');
    assert.equal(context.tokens.length, 1);
    assert.equal(context.tokens[0].id, 'space.sm');
    assert.deepEqual(Object.values(context.tokens[0].values), ['8']);
    assert.deepEqual(Object.keys(context.tokens[0]).sort(), ['id', 'type', 'values']);
  }
  const mixed = await ask('How do I publish CSS for space.sm?', { locale: 'en' });
  assert.equal(mixed.response.help.anchor, 'settings-generate');
  assert.deepEqual(
    mixed.context.tokens.map((x: { id: string }) => x.id),
    ['space.sm']
  );
  const token = await ask('Что означает space.sm?');
  assert.equal(token.response.help, undefined);
  assert.deepEqual(
    token.context.tokens.map((x: { id: string }) => x.id),
    ['space.sm']
  );
  const other = await ask('What is the weather?', { locale: 'en' });
  assert.equal(other.response.help, undefined);
  assert.deepEqual(other.context, { screen: 'overview', locale: 'en' });
  assert.equal(
    (await ask('Как сохранить?', { screen: 'css' })).response.help.anchor,
    'settings-generate'
  );
  assert.equal(
    (await ask('Как сохранить?', { screen: 'settings' })).response.help.anchor,
    'settings-save'
  );
  assert.equal(
    (
      await send('ai-chat', {
        ...selected,
        prompt: 'Explain',
        target: 'private.marker',
        screen: 'tokens',
        locale: 'en',
      })
    ).error,
    'excluded'
  );
  assert.equal(
    (
      await send('ai-chat', {
        ...selected,
        prompt: 'mock-secret-credential',
        screen: 'tokens',
        locale: 'en',
      })
    ).error,
    'credential'
  );
  const config = join(cwd, 'tokenbook.config.json');
  const next = JSON.parse(readFileSync(config, 'utf8'));
  next.sections.push({ id: 'space', tokens: ['space'], hidden: true });
  writeFileSync(config, JSON.stringify(next));
  const history = [
    { role: 'assistant', content: 'space.sm history-marker', revision: token.response.revision },
  ];
  const hidden = await ask('Как изменить язык?', { history });
  assert.notEqual(hidden.response.revision, token.response.revision);
  assert.equal(hidden.context.tokens, undefined);
  assert.equal((await ask('Review tokens', { history })).context.tokens, undefined);
  assert.equal(calls.mock.callCount(), 20);
});

it('matches built-in help headings and common questions in every bundled language', () => {
  for (const locale of ['ru', 'en', 'de', 'es', 'fr', 'pt', 'zh']) {
    const t = assistantText(locale);
    for (const [question, anchor] of [
      [t.settingsPrompt, 'settings-import'],
      [t.languagePrompt, 'settings-project'],
      [t.hidePrompt, 'settings-hidden'],
      [t.saveStyles, 'settings-generate'],
      [t.findVariable, 'start-result'],
      [t.usagePrompt, 'audit-usage'],
      [t.createPrompt, 'tokens-manage'],
      [t.referencePrompt, 'tokens-refs'],
      [t.themePrompt, 'tokens-themes'],
      [t.connectPrompt, 'tokens-where'],
      [t.checkPrompt, 'tokens-check'],
      [t.helpPrompt, 'settings-build'],
      [t.searchPrompt, 'start-result'],
    ])
      assert.equal(assistantHelp(question, 'overview', locale)?.link.anchor, anchor, question);
    const { topics } = getHelpMessages(locale);
    for (const topic of HELP_TOPICS)
      for (const block of topics[topic].blocks) {
        const help = assistantHelp(block.title + '?', 'tokens', locale);
        assert.equal(help?.link.anchor, helpAnchor(topic, block.id), block.title);
      }
  }
  for (const [question, anchor] of [
    ['Как экспортировать токены в CSS?', 'settings-generate'],
    ['Как отключить проверку контраста?', 'audit-off'],
    ['Где настройки ИИ?', 'settings-assistant'],
    ['How do I change a token value?', 'tokens-manage'],
    ['Where are token files stored?', 'start-folders'],
    ['How do I export tokens to CSS?', 'settings-generate'],
    ['How do I find tokens in code?', 'audit-usage'],
  ])
    assert.equal(assistantHelp(question, 'tokens', 'en')?.link.anchor, anchor, question);
});

it('keeps model settings while off and rejects stale sessions and late responses', async (t) => {
  const env = process.env;
  process.env = { ...env };
  delete process.env.AI_API_KEY;
  delete process.env.AI_BASE_URL;
  delete process.env.OPENAI_API_KEY;
  t.after(() => {
    process.env = env;
  });
  const cwd = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { gap: { $type: 'number', $value: 4 } },
    '.env.local': 'OPENAI_API_KEY=test-only',
  });
  const options = { config: 'tokenbook.config.json', cwd };
  const route = createEditRoute(
    options,
    true,
    createModelReader(options, { edit: true, development: true })
  );
  const send = (action: string, data: object = {}) =>
    route.POST(
      new Request('http://localhost/edit', {
        method: 'POST',
        headers: { host: 'localhost', 'x-tokenbook-edit': '1' },
        body: JSON.stringify({ action, ...data }),
      })
    );
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const api = t.mock.method(globalThis, 'fetch', async () => {
    started.resolve();
    await release.promise;
    return Response.json({ choices: [{ message: { content: 'Late answer' } }] });
  });
  const status = await (await send('ai-status')).json();
  const openai = status.companies.find((item: { company: string }) => item.company === 'openai');
  const on = await (
    await send('ai-select', {
      ...status,
      targetCompany: 'openai',
      targetProvider: openai.provider,
      next: 'gpt-5-mini',
      nextEffort: 'high',
    })
  ).json();
  assert.equal(on.enabled, true);
  const question = { screen: 'tokens', locale: 'en', prompt: 'How do I create a token?' };
  const pending = send('ai-chat', { ...on, ...question });
  await started.promise;
  const off = await (await send('ai-select', { ...on, nextEnabled: false })).json();
  assert.equal(off.enabled, false);
  assert.equal(off.model, on.model);
  assert.equal(off.effort, 'high');
  assert.deepEqual(await (await send('ai-status')).json(), off);
  assert.equal((await send('ai-select', { ...on, nextEnabled: false })).status, 409);
  for (const action of ['ai-chat', 'ai-review', 'ai-apply', 'ai-undo']) {
    assert.equal((await send(action, { ...off, ...question })).status, 409);
    assert.equal((await send(action, { ...on, ...question })).status, 409);
  }
  const changed = await (
    await send('ai-select', { ...off, next: on.model, nextEffort: 'medium' })
  ).json();
  assert.equal(changed.enabled, false);
  assert.equal(changed.effort, 'medium');
  writeFileSync(join(cwd, '.env.local'), 'OPENAI_API_KEY=');
  const resumed = await (await send('ai-select', { ...changed, nextEnabled: true })).json();
  assert.equal(resumed.enabled, true);
  assert.equal(resumed.ready, false);
  assert.equal(resumed.effort, 'medium');
  writeFileSync(join(cwd, '.env.local'), 'OPENAI_API_KEY=test-only');
  const restored = await (
    await send('ai-select', { ...resumed, next: on.model, nextEffort: 'high' })
  ).json();
  assert.equal(restored.ready, true);
  assert.equal(restored.enabled, true);
  assert.notEqual(restored.session, on.session);
  release.resolve();
  assert.equal((await pending).status, 409);
  assert.equal((await send('ai-chat', { ...on, ...question })).status, 409);
  assert.equal(api.mock.callCount(), 1);
  assert.equal((await send('ai-chat', { ...restored, ...question })).status, 200);
});
