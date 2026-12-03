import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  connectImport,
  fetchFigmaVariables,
  figmaFileKey,
  figmaStatus,
  importTarget,
  planImport,
  runImport,
  saveFigma,
} from '../src/core/import.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { fixture } from './helpers.ts';

const variables = {
  meta: {
    variableCollections: {
      'c:1': {
        id: 'c:1',
        name: 'Semantic',
        defaultModeId: 'm:1',
        modes: [
          { modeId: 'm:1', name: 'Light' },
          { modeId: 'm:2', name: 'Dark' },
        ],
      },
    },
    variables: {
      'v:1': {
        id: 'v:1',
        name: 'color/bg',
        resolvedType: 'COLOR',
        variableCollectionId: 'c:1',
        valuesByMode: {
          'm:1': { r: 1, g: 1, b: 1, a: 1 },
          'm:2': { r: 0, g: 0, b: 0, a: 1 },
        },
      },
    },
  },
};

const studio = { color: { primary: { value: '#2563EB', type: 'color' } } };

const project = () =>
  fixture({
    'tokenbook.config.json':
      '{\n  "title": "Demo",\n  "locale": "en",\n  "source": ["base/*.json"]\n}\n',
    'base/a.json': {
      color: { $type: 'color', black: { $value: { colorSpace: 'srgb', components: [0, 0, 0] } } },
    },
  });

describe('planImport', () => {
  it('turns Figma modes into theme files and Tokens Studio sets into files', () => {
    const figma = planImport('figma-variables', [{ name: 'x', json: variables }]);
    assert.deepEqual(Object.keys(figma.outputs).sort(), [
      'semantic.json',
      'themes/dark.json',
      'themes/light.json',
    ]);
    assert.deepEqual(figma.themes.sort(), ['dark', 'light']);

    const set = planImport('tokens-studio', [
      { name: '$metadata', json: { tokenSetOrder: [] } },
      { name: '$themes', json: [{ id: 'a' }] as never },
      { name: 'brand/core', json: studio },
    ]);
    assert.deepEqual(Object.keys(set.outputs), ['brand-core.json']);
    assert.match(set.warnings.join(' '), /\$themes/);
  });
});

describe('importTarget', () => {
  it('keeps the folder inside the project', () => {
    assert.equal(importTarget('/p', 'tokens/'), '/p/tokens');
    assert.equal(importTarget('/p', ''), '/p/tokens');
    for (const bad of ['../x', '/etc', '.', 'a/../../b']) {
      assert.throws(() => importTarget('/p', bad), /inside the project/, bad);
    }
  });
});

describe('runImport', () => {
  it('shows the result first and writes only on request, never over existing files', async () => {
    const dir = await project();
    const config = join(dir, 'tokenbook.config.json');
    const request = {
      format: 'tokens-studio' as const,
      from: 'files' as const,
      files: [{ name: 'core.json', text: JSON.stringify(studio) }],
    };

    const preview = await runImport(config, request);
    assert.deepEqual(preview.files, [{ path: 'core.json', tokens: 1, exists: false }]);
    assert.equal(existsSync(join(dir, 'tokens/core.json')), false);

    const done = await runImport(config, { ...request, write: true, connect: true });
    assert.deepEqual(done.written, ['tokens/core.json']);
    assert.deepEqual(done.connected, { source: true, themes: [] });
    assert.deepEqual(JSON.parse(readFileSync(config, 'utf8')).source, [
      'base/*.json',
      'tokens/*.json',
    ]);

    const again = await runImport(config, { ...request, write: true, connect: true });
    assert.deepEqual(again.written, []);
    assert.deepEqual(again.skipped, ['tokens/core.json']);
    assert.deepEqual(again.connected, { source: false, themes: [] });
    const history = (await loadTokenbook(config)).changelog;
    assert.equal(history.length, 1);
    assert.equal(history[0].added.length, 1);
  });

  it('adds Figma modes to themes and leaves the config alone if the site would not build', async () => {
    const dir = await project();
    const config = join(dir, 'tokenbook.config.json');
    const done = await runImport(config, {
      format: 'figma-variables',
      from: 'files',
      files: [{ name: 'variables.json', text: JSON.stringify(variables) }],
      out: 'design',
      write: true,
      connect: true,
    });
    assert.deepEqual(done.connected?.themes.sort(), ['dark', 'light']);
    const saved = JSON.parse(readFileSync(config, 'utf8'));
    assert.deepEqual(saved.themes.dark, ['design/themes/dark.json']);

    const broken = await project();
    const brokenConfig = join(broken, 'tokenbook.config.json');
    const before = readFileSync(brokenConfig, 'utf8');
    const result = await runImport(brokenConfig, {
      format: 'tokens-studio',
      from: 'files',
      files: [
        {
          name: 'a.json',
          text: JSON.stringify({ color: { x: { value: '{nope.missing}', type: 'color' } } }),
        },
      ],
      write: true,
      connect: true,
    });
    assert.ok(result.connectError);
    assert.equal(readFileSync(brokenConfig, 'utf8'), before);
  });

  it('rejects bad input with a readable message', async () => {
    const config = join(await project(), 'tokenbook.config.json');
    const base = { format: 'tokens-studio' as const, from: 'files' as const };
    await assert.rejects(runImport(config, { ...base, files: [] }), /Paste JSON/);
    await assert.rejects(
      runImport(config, { ...base, files: [{ name: 'a.json', text: '{oops' }] }),
      /Invalid JSON in a\.json/
    );
    await assert.rejects(
      runImport(config, { ...base, files: [{ name: 'a', text: '{}' }], out: '../x' }),
      /inside the project/
    );
    await assert.rejects(
      runImport(config, { ...base, format: 'csv' as never, files: [{ name: 'a', text: '{}' }] }),
      /Unknown import format/
    );
  });
});

describe('connectImport', () => {
  it('adds the folder once and does nothing when the config already has it', async () => {
    const dir = await project();
    const config = join(dir, 'tokenbook.config.json');
    const plan = planImport('tokens-studio', [{ name: 'core', json: studio }]);
    assert.deepEqual(await connectImport(config, plan, 'base'), { source: false, themes: [] });
    assert.deepEqual(await connectImport(config, plan, 'design'), { source: true, themes: [] });
    assert.deepEqual(await connectImport(config, plan, 'design'), { source: false, themes: [] });
  });
});

describe('Figma access', () => {
  it('reads the file key from an address and takes the token only from the environment', async () => {
    assert.equal(figmaFileKey('https://www.figma.com/design/AbC123/Name?node-id=1-2'), 'AbC123');
    assert.equal(figmaFileKey(' AbC-123 '), 'AbC-123');
    assert.throws(() => figmaFileKey('not a key!'), /file key/);

    const dir = await fixture({});
    assert.equal((await figmaStatus(dir, {})).configured, false);
    await saveFigma(dir, { fileKey: 'AbC123' });
    assert.equal(readFileSync(join(dir, '.tokenbook/.gitignore'), 'utf8'), '*\n');
    assert.equal(readFileSync(join(dir, '.tokenbook/figma.json'), 'utf8').includes('figd_'), false);
    const status = await figmaStatus(dir, { FIGMA_TOKEN: 'figd_envtoken1234567890' });
    assert.deepEqual(status, {
      configured: true,
      env: 'FIGMA_TOKEN',
      hint: '7890',
      fileKey: 'AbC123',
    });
    assert.equal(JSON.stringify(status).includes('figd_'), false);
  });

  it('calls the Variables API with the token and explains refusals', async () => {
    const dir = await fixture({});
    const env = { FIGMA_TOKEN: 'figd_1234567890abcdefghij' };
    await assert.rejects(fetchFigmaVariables(dir, {}), /FIGMA_TOKEN/);
    await assert.rejects(fetchFigmaVariables(dir, env), /file key/);
    await saveFigma(dir, { fileKey: 'AbC123' });

    const calls: { url: string; token: string | null }[] = [];
    const answer = (status: number) =>
      (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), token: new Headers(init?.headers).get('x-figma-token') });
        return new Response(JSON.stringify(variables), { status });
      }) as typeof fetch;

    assert.deepEqual(await fetchFigmaVariables(dir, env, answer(200)), variables);
    assert.deepEqual(calls, [
      {
        url: 'https://api.figma.com/v1/files/AbC123/variables/local',
        token: 'figd_1234567890abcdefghij',
      },
    ]);
    await assert.rejects(fetchFigmaVariables(dir, env, answer(403)), /Enterprise/);
    await assert.rejects(fetchFigmaVariables(dir, env, answer(404)), /not found/);
    await assert.rejects(fetchFigmaVariables(dir, env, answer(500)), /500/);
  });
});
