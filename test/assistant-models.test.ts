import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { modelOptions, modelShortlist } from '../src/ui/assistant-models.ts';

describe('assistant model options', () => {
  it('orders available OpenAI families without inventing models or losing versions', () => {
    const ids = ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6.3-astra'];
    assert.deepEqual(modelOptions(ids, 'openai'), [
      { display: 'Astra GPT-6.3', value: ids[3] },
      { display: 'Terra GPT-6.1', value: ids[2] },
      { display: 'Sol GPT-6.2', value: ids[1] },
      { display: 'Luna GPT-6', value: ids[0] },
    ]);
    assert.deepEqual(modelOptions([], 'openai'), []);
    assert.deepEqual(modelOptions([ids[0], ids[0]], 'openai'), [
      { display: 'Luna GPT-6', value: ids[0] },
    ]);
  });

  it('lists the latest of each named family before older aliases', () => {
    const ids = ['gpt-6-astra', 'gpt-6-luna', 'gpt-6.3-astra'];
    assert.deepEqual(
      modelOptions(ids, 'openai').map((o) => o.value),
      [ids[2], ids[1], ids[0]]
    );
  });

  it('sorts versions numerically and keeps snapshots distinct', () => {
    const ids = ['gpt-6.3-astra-2026-01-02', 'gpt-6.3-astra', 'gpt-6.10-astra', 'gpt-5-mini'];
    const options = modelOptions(ids, 'openai');
    assert.deepEqual(
      options.map((o) => o.value),
      [ids[2], ids[1], ids[3], ids[0]]
    );
    assert.equal(options.at(-1)?.display, 'Astra GPT-6.3 (2026-01-02)');
  });

  it('recognizes Claude aliases and both orders of the dated IDs', () => {
    const ids = ['claude-3-5-sonnet-20241022', 'claude-opus-5-5', 'claude-haiku-4-5-20251001'];
    assert.deepEqual(
      modelOptions(ids, 'anthropic').map((o) => o.display),
      ['Claude Opus 5.5', 'Claude Haiku 4.5 (20251001)', 'Claude Sonnet 3.5 (20241022)']
    );
  });

  it('keeps provider IDs and disambiguates equivalent labels', () => {
    for (const [company, value, display] of [
      ['gemini', 'gemini-2.5-flash', 'Gemini 2.5 Flash'],
      ['groq', 'openai/gpt-oss-20b', 'GPT-oss 20b'],
      ['xai', 'grok-4', 'Grok 4'],
      ['mistral', 'mistral-large-latest', 'Mistral Large Latest'],
      ['deepseek', 'deepseek-chat', 'DeepSeek Chat'],
      ['openrouter', 'anthropic/claude-sonnet-4-5', 'Claude Sonnet 4.5'],
      ['custom', 'gpt-6-luna', 'gpt-6-luna'],
      ['custom', 'studio · v1.2 • 2026', 'studio · v1.2 • 2026'],
      ['openrouter', 'vendor/unknown-id', 'vendor/unknown-id'],
    ])
      assert.deepEqual(modelOptions([value], company), [{ value, display }]);
    const ids = ['a/gpt-4o', 'b/gpt-4o'];
    const options = modelOptions(ids, 'openrouter');
    assert.deepEqual(
      options.map((o) => o.value),
      ids
    );
    assert.ok(options.every((o) => o.display.includes(o.value)));
  });
});

describe('compact chat model selection', () => {
  it('uses only distinct chat families and keeps the configured model outside the list', () => {
    const ids = [
      'gpt-6.3-astra',
      'gpt-6-astra',
      'gpt-6.3-astra-2026-03-01',
      'gpt-6.2-sol',
      'gpt-6-luna',
      'gpt-6.1-terra',
      'gpt-5.4-mini',
      'gpt-5.4-nano',
    ];
    const values = modelShortlist(ids, 'openai', 'gpt-4o').map((o) => o.value);
    assert.deepEqual(values, [
      'gpt-6.3-astra',
      'gpt-6.1-terra',
      'gpt-6.2-sol',
      'gpt-6-luna',
      'gpt-4o',
    ]);
    assert.deepEqual(modelShortlist([], 'custom'), []);
    assert.deepEqual(modelShortlist([], 'custom', 'old'), [{ display: 'old', value: 'old' }]);
    assert.deepEqual(
      modelShortlist(['text-embedding-3-small', 'image-2', 'audio-test', 'local/test'], 'custom'),
      [{ display: 'local/test', value: 'local/test' }]
    );
  });
  it('keeps both the project and chat model when switching or losing the catalog', () => {
    for (const ids of [[], ['a', 'b', 'c', 'd', 'chat']]) {
      const values = modelShortlist(ids, 'custom', 'project', 'chat').map((item) => item.value);
      assert.ok(values.includes('project') && values.includes('chat'));
      assert.equal(values.length, ids.length ? 5 : 2);
    }
  });
  it('caps large catalogs and retains exact provider IDs', () => {
    const ids = Array.from({ length: 1000 }, (_, i) => 'local/model-' + i);
    for (const company of [
      'custom',
      'openrouter',
      'groq',
      'anthropic',
      'mistral',
      'xai',
      'gemini',
      'deepseek',
    ]) {
      const options = modelShortlist(ids, company);
      assert.ok(options.length >= 1 && options.length <= 5);
      assert.ok(options.every((item) => ids.includes(item.value)));
    }
    assert.deepEqual(
      modelShortlist(
        ['claude-sonnet-4-5', 'claude-sonnet-4-6', 'claude-opus-4-7'],
        'anthropic'
      ).map((o) => o.value),
      ['claude-opus-4-7', 'claude-sonnet-4-6']
    );
  });
});
