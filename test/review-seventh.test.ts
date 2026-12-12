import assert from 'node:assert/strict';
import { it } from 'node:test';
import { join } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import fs, { readFile, writeFile } from 'node:fs/promises';
import { fixture, px } from './helpers.ts';
import {
  SettingsRevisionError,
  patchSettings,
  readSettings,
  writeSettings,
} from '../src/core/settings.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { writeGenerated, writeContext } from '../src/core/project-assets.ts';

import { readToken, updateToken, deleteToken, TokenRevisionError } from '../src/core/edit.ts';
import { runImport } from '../src/core/import.ts';

it('changing MCP and copy folder leaves unrelated settings and formatting intact', async () => {
  const config = {
    source: ['tokens.json'],
    locale: 'en',
    locales: ['en', 'fr', 'de'],
    brand: { name: 'Example', vendor: 'manual' },
    context: { files: { 'tokens.md': false }, custom: true },
    mcp: 'off',
  };
  const original = JSON.stringify(config, null, 4).replaceAll('\n', '\r\n') + '\r\n';
  const dir = await fixture({
    'tokenbook.config.json': original,
    'tokens.json': { gap: { $type: 'dimension', $value: px(4) } },
  });
  const file = join(dir, 'tokenbook.config.json');
  await patchSettings(file, { mcp: 'public' });
  const data = await readFile(file, 'utf8');
  assert.equal(data, original.replace(',\r\n    "mcp": "off"', ''));
  await patchSettings(file, { contextDir: 'docs' });
  assert.deepEqual((await loadTokenbook(file)).locales, config.locales);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).context, {
    ...config.context,
    dir: 'docs',
  });
  await patchSettings(file, { contextDir: '' });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).context, config.context);
});
it('saving the title preserves hand-written settings in other sections', async () => {
  const config = {
    source: ['tokens.json'],
    locale: 'en',
    locales: ['en', 'fr', 'de'],
    brand: { name: 'Example', vendor: 'manual' },
    context: { files: { 'tokens.md': false }, custom: true },
  };
  const dir = await fixture({
    'tokenbook.config.json': config,
    'tokens.json': { gap: { $type: 'dimension', $value: px(4) } },
  });
  const file = join(dir, 'tokenbook.config.json');
  const previous = await readSettings(file);
  await writeSettings(file, { ...previous, title: 'New title' }, undefined, previous);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { ...config, title: 'New title' });
  await patchSettings(file, { brand: { ...previous.brand, name: 'Updated' } });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).brand, {
    ...config.brand,
    name: 'Updated',
  });
});

it('saves destinations with outputs and rejects a stale second tab', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { gap: { $type: 'dimension', $value: px(4) } },
  });
  const file = join(dir, 'tokenbook.config.json');
  const before = await readFile(file, 'utf8');
  const { generate: expectedItems, contextDir: expectedDir } = await readSettings(file);
  for (const path of ['tokens.json', 'tokenbook.config.json']) {
    await assert.rejects(
      writeGenerated(file, undefined, {
        saveItems: [
          { format: 'css', path: 'partial.css' },
          { format: 'scss', path },
        ],
        expectedItems,
      }),
      /project input|Multiple planned files/
    );
    assert.equal(await readFile(file, 'utf8'), before);
    await assert.rejects(readFile(join(dir, 'partial.css')), { code: 'ENOENT' });
  }
  await assert.rejects(writeContext(file, { saveDir: 'tokens.json', expectedDir }), /ENOTDIR/);
  assert.equal(await readFile(file, 'utf8'), before);
  await writeContext(file, { saveDir: 'exports', expectedDir });
  await writeGenerated(file, undefined, {
    saveItems: [{ format: 'css', path: 'theme.css' }],
    expectedItems,
  });
  assert.match(await readFile(join(dir, 'theme.css'), 'utf8'), /4px/);
  assert.match(await readFile(join(dir, 'exports/tokens.json'), 'utf8'), /gap/);
  const saved = await readFile(file, 'utf8');
  await assert.rejects(writeContext(file, { expectedDir }), SettingsRevisionError);
  await assert.rejects(writeGenerated(file, undefined, { expectedItems }), SettingsRevisionError);
  await assert.rejects(
    patchSettings(file, { generate: [] }, undefined, { generate: expectedItems }),
    SettingsRevisionError
  );
  await assert.rejects(
    writeGenerated(file, undefined, {
      saveItems: [{ format: 'css', path: 'old.css' }],
      expectedItems,
    }),
    SettingsRevisionError
  );
  await assert.rejects(writeContext(file, { saveDir: 'old', expectedDir }), SettingsRevisionError);
  assert.equal(await readFile(file, 'utf8'), saved);
});

it('renames a themed token, reopens it and keeps history intact on conflicts', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['base.json'], themes: { compact: ['compact.json'] } },
    'base.json': {
      space: { $type: 'dimension', small: { $value: px(8) } },
      button: { $type: 'dimension', $value: '{space.small}' },
    },
    'compact.json': { space: { $type: 'dimension', small: { $value: px(4) } } },
  });
  const file = join(dir, 'tokenbook.config.json');
  const { revision } = await readToken(file, 'space.small', 'dimension');
  await updateToken(file, 'space.small', 'dimension', { name: 'xs', revision });
  const opened = await readToken(file, 'space.xs', 'dimension');
  assert.equal(opened.sources.length, 2);
  assert.equal(
    JSON.parse(await readFile(join(dir, 'base.json'), 'utf8')).button.$value,
    '{space.xs}'
  );
  await updateToken(file, 'space.xs', 'dimension', {
    revision: opened.revision,
    values: { 'compact.json': '6px' },
  });
  const saved = await loadTokenbook(file);
  assert.equal(saved.changelog.length, 2);
  const files = [file, join(dir, 'base.json'), join(dir, 'compact.json')];
  const before = await Promise.all(files.map((path) => readFile(path)));
  await assert.rejects(
    updateToken(file, 'space.xs', 'dimension', { revision: opened.revision, description: 'stale' }),
    TokenRevisionError
  );
  await assert.rejects(deleteToken(file, 'space.xs'), /referenced|reference|used by/i);
  assert.deepEqual(await Promise.all(files.map((path) => readFile(path))), before);
  assert.deepEqual((await loadTokenbook(file)).changelog, saved.changelog);
});

it('reimports Tokens Studio after a local change without replacing it or duplicating history', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['base.json'] },
    'base.json': { gap: { $type: 'dimension', $value: px(4) } },
  });
  const file = join(dir, 'tokenbook.config.json');
  const request = {
    format: 'tokens-studio' as const,
    from: 'files' as const,
    files: [
      {
        name: 'core.json',
        text: JSON.stringify({ color: { brand: { type: 'color', value: '#009999' } } }),
      },
    ],
  };
  const before = await readFile(file);
  const preview = await runImport(file, request);
  assert.equal(preview.files[0].exists, false);
  assert.deepEqual(await readFile(file), before);
  const done = await runImport(file, { ...request, write: true, connect: true });
  assert.deepEqual(done.written, ['tokens/core.json']);
  const target = join(dir, 'tokens/core.json');
  const edited = JSON.parse(await readFile(target, 'utf8'));
  edited.color.brand.$description = 'Local edit';
  const content = JSON.stringify(edited, null, 4) + '\n';
  await writeFile(target, content);
  const saved = await readFile(file);
  const repeated = await runImport(file, { ...request, write: true, connect: true });
  assert.deepEqual(repeated.skipped, done.written);
  assert.equal(await readFile(target, 'utf8'), content);
  assert.deepEqual(await readFile(file), saved);
  const model = await loadTokenbook(file);
  assert.equal(model.count, 2);
  assert.equal(model.changelog.length, 1);
});

it('restores an existing stylesheet when the final config write fails', async (t) => {
  const dir = await fs.realpath(
    await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': { gap: { $type: 'dimension', $value: px(4) } },
      'theme.css': '/* original */',
    })
  );
  const file = join(dir, 'tokenbook.config.json');
  const before = await readFile(file);
  const { link } = fs;
  let failed = false;
  const mock = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
    if (!failed && args[1] === file) {
      assert.match(await readFile(join(dir, 'theme.css'), 'utf8'), /4px/);
      failed = true;
      throw new Error('simulated config failure');
    }
    return link(...args);
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(
      writeGenerated(file, undefined, { saveItems: [{ format: 'css', path: 'theme.css' }] }),
      /simulated config failure/
    );
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(await readFile(join(dir, 'theme.css'), 'utf8'), '/* original */');
  assert.deepEqual(await readFile(file), before);
  assert.equal((await loadTokenbook(file)).count, 1);
});
