import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleMcpHttp, handleMcpMessage } from '../src/core/mcp.ts';
import { modelFrom, px, srgb } from './helpers.ts';

const model = await modelFrom(
  {
    'tokens/a.json': {
      color: {
        $type: 'color',
        black: { $value: srgb(0, 0, 0) },
        white: { $value: srgb(1, 1, 1) },
        gray: { $value: srgb(150 / 255, 150 / 255, 150 / 255) },
        bg: { $value: '{color.white}' },
        text: { primary: { $value: '{color.black}' }, muted: { $value: '{color.gray}' } },
      },
    },
    'themes/light.json': {},
    'themes/dark.json': {
      color: { bg: { $value: '{color.black}' }, text: { primary: { $value: '{color.white}' } } },
    },
    'rules/index.md': 'General rule.',
    'rules/color.text.md': 'Text rule.',
  },
  {
    themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] },
    themeSurface: { light: 'color.bg', dark: 'color.bg' },
  }
);

const call = async (name: string, args: object) => {
  const response = (await handleMcpMessage(async () => model, {
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  })) as { result: { content: { text: string }[]; isError?: boolean } };
  return { text: response.result.content[0].text, error: response.result.isError };
};

describe('mcp', () => {
  it('responds to batches and handles notifications and invalid HTTP bodies', async () => {
    const load = async () => model;
    const notification = { jsonrpc: '2.0', method: 'notifications/initialized' };
    assert.deepEqual(await handleMcpHttp(load, notification), { status: 202 });
    assert.deepEqual(await handleMcpHttp(load, { jsonrpc: '2.0', method: 'ping' }), {
      status: 202,
    });
    assert.deepEqual(
      await handleMcpHttp(load, [notification, { jsonrpc: '2.0', id: 0, method: 'ping' }]),
      {
        status: 200,
        body: [{ jsonrpc: '2.0', id: 0, result: {} }],
      }
    );
    for (const body of [null, []]) {
      assert.deepEqual(await handleMcpHttp(load, body), {
        status: 400,
        body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } },
      });
    }
  });

  it('loads one model per HTTP batch and reads it again on the next request', async () => {
    let reads = 0;
    const load = async () => {
      reads += 1;
      return model;
    };
    const batch = [
      { id: 1, method: 'tools/list' },
      { id: 2, method: 'tools/call', params: { name: 'list_sections' } },
      { id: 3, method: 'tools/list' },
    ];
    const first = await handleMcpHttp(load, batch);
    assert.equal(reads, 1);
    assert.ok(Array.isArray(first.body) && first.body.length === batch.length);
    assert.deepEqual(await handleMcpHttp(load, batch), first);
    assert.equal(reads, 2);
  });

  it('rejects invalid envelopes and still handles valid messages in mixed batches', async () => {
    const load = async () => model;
    const invalid = {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' },
    };
    assert.deepEqual(await handleMcpHttp(load, {}), { status: 400, body: invalid });
    assert.deepEqual(await handleMcpHttp(load, [null, { jsonrpc: '2.0', id: 1, method: 'ping' }]), {
      status: 200,
      body: [invalid, { jsonrpc: '2.0', id: 1, result: {} }],
    });
    assert.deepEqual(await handleMcpHttp(load, { jsonrpc: '2.0', id: {}, method: 'ping' }), {
      status: 400,
      body: invalid,
    });
  });

  it('speaks the protocol basics', async () => {
    const init = (await handleMcpMessage(async () => model, {
      id: 0,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    })) as {
      result: { protocolVersion: string; capabilities: object; serverInfo: { name: string } };
    };
    assert.equal(init.result.protocolVersion, '2025-03-26');
    assert.equal(init.result.serverInfo.name, 'tokenbook');
    assert.equal(
      await handleMcpMessage(async () => model, { method: 'notifications/initialized' }),
      null
    );
    const list = (await handleMcpMessage(async () => model, { id: 2, method: 'tools/list' })) as {
      result: { tools: { name: string }[] };
    };
    assert.deepEqual(
      list.result.tools.map((tool) => tool.name),
      [
        'list_sections',
        'list_tokens',
        'find_tokens',
        'nearest_token',
        'get_token',
        'get_rules',
        'list_rules',
        'get_audit',
        'check_contrast',
        'resolve_reference',
        'get_changelog',
      ]
    );
    const unknown = (await handleMcpMessage(async () => model, { id: 3, method: 'nope' })) as {
      error: { code: number };
    };
    assert.equal(unknown.error.code, -32601);
  });

  it('finds tokens and returns one with its reference chain', async () => {
    const found = JSON.parse((await call('find_tokens', { query: 'text primary' })).text);
    assert.equal(found[0].id, 'color.text.primary');
    const token = JSON.parse((await call('get_token', { id: 'color.text.primary' })).text);
    assert.equal(token.cssVar, '--color-text-primary');
    assert.deepEqual(token.values.dark.aliases, ['color.white']);
    const chain = JSON.parse(
      (await call('resolve_reference', { id: '{color.bg}', mode: 'dark' })).text
    );
    assert.deepEqual(chain.dark.chain, ['color.bg', 'color.black']);
  });

  it('collects rules from general to the token', async () => {
    const rules = JSON.parse((await call('get_rules', { id: 'color.text.primary' })).text);
    assert.deepEqual(
      rules.map((rule: { key: string }) => rule.key),
      ['index', 'color.text']
    );
    assert.deepEqual(
      JSON.parse((await call('get_rules', {})).text).map((rule: { key: string }) => rule.key),
      ['index']
    );
  });

  it('lists sections, tokens and rules', async () => {
    const sections = JSON.parse((await call('list_sections', {})).text);
    assert.deepEqual(sections.themes, ['light', 'dark']);
    assert.equal(sections.sections[0].id, 'color');
    const page = JSON.parse((await call('list_tokens', { section: 'color', limit: 2 })).text);
    assert.equal(page.total, 6);
    assert.equal(page.items.length, 2);
    const group = JSON.parse((await call('list_tokens', { group: 'color.text' })).text);
    assert.deepEqual(
      group.items.map((item: { id: string }) => item.id),
      ['color.text.primary', 'color.text.muted']
    );
    const rules = JSON.parse((await call('list_rules', {})).text);
    assert.deepEqual(rules.map((rule: { key: string }) => rule.key).sort(), [
      'color.text',
      'index',
    ]);
    assert.equal((await call('list_tokens', { section: 'nope' })).error, true);
  });

  it('returns the audit by check and by section', async () => {
    const all = JSON.parse((await call('get_audit', {})).text);
    assert.equal(
      all.some((item: { check: string }) => item.check === 'text'),
      true
    );
    const text = JSON.parse((await call('get_audit', { check: 'text', section: 'color' })).text);
    assert.equal(text.length, 1);
    assert.equal(
      text[0].findings.some((line: string) => line.includes('color.text.muted')),
      true
    );
    assert.equal((await call('get_audit', { check: 'nope' })).error, true);
  });

  it('checks contrast for tokens and colours in every theme', async () => {
    const result = JSON.parse(
      (await call('check_contrast', { foreground: 'color.text.muted', background: 'color.bg' }))
        .text
    );
    assert.equal(result.light.aa, false);
    assert.equal(result.dark.ratio > result.light.ratio, true);
    const color = JSON.parse(
      (
        await call('check_contrast', {
          foreground: '#000000',
          background: '#ffffff',
          mode: 'light',
        })
      ).text
    );
    assert.equal(color.light.ratio, 21);
    // Опечатка в id токена — «токен не найден», а не «не тот формат цвета».
    const typo = await call('check_contrast', { foreground: 'color.txt', background: '#fff' });
    assert.equal(typo.error, true);
    assert.match(typo.text, /Token not found: color\.txt/);
    const braces = JSON.parse(
      (await call('check_contrast', { foreground: '{color.black}', background: '#ffff' })).text
    );
    assert.equal(braces.light.ratio, 21);
  });

  it('finds the nearest token to a raw colour or size', async () => {
    const tool = async (source: typeof model, args: object) => {
      const response = (await handleMcpMessage(async () => source, {
        id: 1,
        method: 'tools/call',
        params: { name: 'nearest_token', arguments: args },
      })) as { result: { content: { text: string }[] } };
      return JSON.parse(response.result.content[0].text);
    };
    const palette = await modelFrom({
      'tokens/a.json': {
        color: {
          $type: 'color',
          red: { $value: srgb(1, 0, 0) },
          blue: { $value: srgb(0, 0, 1) },
          gray: { $value: srgb(0.6, 0.6, 0.6) },
        },
      },
    });
    const near = await tool(palette, { value: '#989898', limit: 2 });
    assert.equal(near[0].id, 'color.gray');
    assert.equal(near[0].exact, false);
    assert.equal(near.length, 2);
    assert.equal((await tool(palette, { value: 'rgb(255, 0, 0)' }))[0].exact, true);
    // В тёмной теме color.bg чёрный: точное совпадение вместе с color.black.
    const dark = JSON.parse((await call('nearest_token', { value: '#000', mode: 'dark' })).text);
    assert.deepEqual(
      dark
        .filter((item: { exact: boolean }) => item.exact)
        .map((item: { id: string }) => item.id)
        .sort(),
      ['color.bg', 'color.black']
    );
    const sized = await modelFrom({
      'tokens/a.json': {
        space: { $type: 'dimension', 1: { $value: px(4) }, 2: { $value: px(8) } },
        size: { $type: 'dimension', text: { $value: { value: 1, unit: 'rem' } } },
      },
    });
    const [first] = await tool(sized, { value: '14px' });
    assert.deepEqual(first, {
      id: 'size.text',
      cssVar: '--size-text',
      value: '1rem',
      exact: false,
      differencePx: 2,
    });
    const bad = await call('nearest_token', { value: 'bold' });
    assert.equal(bad.error, true);
    assert.match(bad.text, /Not a colour/);
    assert.equal((await call('nearest_token', { value: '#000', mode: 'nope' })).error, true);
  });

  it('filters audit findings by the tokens they are about, not by the text', async () => {
    const step = (l: number) => srgb(l / 255, l / 255, l / 255);
    const scales = await modelFrom({
      'tokens/a.json': {
        gray: {
          $type: 'color',
          100: { $value: step(240) },
          200: { $value: step(200) },
          300: { $value: step(220) },
          400: { $value: step(120) },
          500: { $value: step(60) },
        },
        space: { $type: 'dimension', 1: { $value: px(4) } },
      },
    });
    const audit = async (section: string) => {
      const response = (await handleMcpMessage(async () => scales, {
        id: 1,
        method: 'tools/call',
        params: { name: 'get_audit', arguments: { check: 'scale', section } },
      })) as { result: { content: { text: string }[] } };
      return JSON.parse(response.result.content[0].text)[0].findings as string[];
    };
    assert.match((await audit('gray'))[0], /gray {2}lightness turns back at 300/);
    assert.deepEqual(await audit('space'), []);
  });

  it('reports errors to the agent instead of failing', async () => {
    const missing = await call('get_token', { id: 'color.nope' });
    assert.equal(missing.error, true);
    assert.match(missing.text, /Token not found/);
    assert.equal((await call('nope', {})).error, true);
  });
});
