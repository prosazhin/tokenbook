import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { basename, join } from 'node:path';
import { describe, it } from 'node:test';
import { initFiles } from '../src/core/init.ts';
import { loadTokenbook } from '../src/core/load.ts';
import {
  codeFolders,
  detectTokenFiles,
  extractFromCode,
  finishOnboarding,
  readOnboarding,
  startOnboarding,
  connectExistingTokens,
  createExtractedTokens,
  createStarterTokens,
} from '../src/core/onboarding.ts';
import { fixture, srgb } from './helpers.ts';

/** Проект после `tokenbook init` в браузерном режиме: файлы стартового набора и метка. */
const initialized = async (extra: Record<string, unknown> = {}) => {
  const files = initFiles({ title: 'Demo', locale: 'en', tokens: 'starter' });
  const dir = await fixture({ ...files, ...extra });
  await startOnboarding(
    dir,
    Object.keys(files).filter((file) => file.startsWith('tokens/'))
  );
  return { dir, config: join(dir, 'tokenbook.config.json') };
};

describe('onboarding', () => {
  it('connects a folder whose name starts with two dots inside the project', async () => {
    const { config } = await initialized({
      '..design/tokens.json': { size: { $type: 'number', $value: 1 } },
    });
    assert.deepEqual(await connectExistingTokens(config, ['..design/*.json']), { tokens: 1 });
  });

  for (const action of ['connect', 'extract']) {
    it(`keeps the working project when ${action} would remove a required starter token`, async () => {
      const { dir, config } = await initialized({
        'tokens/own.json': { color: { own: { $value: '{color.palette.white}' } } },
        'src/app.css': '.a { padding: 8px; }',
      });
      const originalConfig = readFileSync(config, 'utf8');
      const starter = join(dir, 'tokens/base.json');
      const originalStarter = readFileSync(starter, 'utf8');
      const before = await loadTokenbook(config);
      await assert.rejects(
        action === 'connect'
          ? connectExistingTokens(config, ['tokens/*.json'])
          : createExtractedTokens(config, ['src']),
        /Unknown reference \{color\.palette\.white\}/
      );
      assert.equal(readFileSync(config, 'utf8'), originalConfig);
      assert.equal(readFileSync(starter, 'utf8'), originalStarter);
      assert.equal(existsSync(join(dir, 'tokens/extracted.json')), false);
      assert.deepEqual(await loadTokenbook(config), before);
    });
  }

  it('restores every changed file when publishing the onboarding config fails', async (t) => {
    const { dir, config } = await initialized({
      'tokenbook.config.json': { source: ['tokens/base.json'], locale: 'en' },
      'src/app.css': '.a { padding: 8px; }',
    });
    const before = await loadTokenbook(config);
    const starter = join(dir, 'tokens/base.json');
    const starterInfo = await fs.stat(starter);
    const marker = await readOnboarding(dir);
    const configTarget = await fs.realpath(config);
    const link = fs.link;
    const failure = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
      if (args[1] === configTarget && String(args[0]).endsWith('.tmp'))
        throw new Error('test config publication failure');
      return link(...args);
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        createExtractedTokens(config, ['src']),
        /test config publication failure/
      );
    } finally {
      failure.mock.restore();
      syncBuiltinESMExports();
    }
    assert.deepEqual(await loadTokenbook(config), before);
    assert.deepEqual(await readOnboarding(dir), marker);
    const restored = await fs.stat(starter);
    assert.equal(restored.mode, starterInfo.mode);
    assert.ok(Math.abs(restored.mtimeMs - starterInfo.mtimeMs) < 1);
    assert.equal(existsSync(join(dir, 'tokens/extracted.json')), false);
    assert.ok((await fs.readdir(join(dir, 'tokens'))).every((file) => !file.startsWith('.')));
  });

  it('keeps the original file available when the filesystem also prevents rollback', async (t) => {
    const { dir, config } = await initialized({
      'tokenbook.config.json': { source: ['tokens/base.json'], locale: 'en' },
      'src/app.css': '.a { padding: 8px; }',
    });
    const starter = join(dir, 'tokens/base.json');
    const original = readFileSync(starter, 'utf8');
    const starterTarget = await fs.realpath(starter);
    const configTarget = await fs.realpath(config);
    const { link } = fs;
    const publication = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
      if (args[1] === configTarget && String(args[0]).endsWith('.tmp'))
        throw new Error('test config publication failure');
      return link(...args);
    });
    let backup: string | undefined;
    const publish = fs.link;
    const rollback = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
      if (args[1] === starterTarget && String(args[0]).endsWith('.tokenbook.restore')) {
        backup = String(args[0]).replace(/\.restore$/, '.bak');
        throw new Error('test rollback failure');
      }
      return publish(...args);
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(createExtractedTokens(config, ['src']), (error: Error) => {
        assert.ok(backup && error.message.includes(backup));
        return true;
      });
    } finally {
      publication.mock.restore();
      rollback.mock.restore();
      syncBuiltinESMExports();
    }
    assert.ok(backup);
    assert.equal(readFileSync(backup, 'utf8'), original);
  });

  for (const rollbackBlocked of [false, true]) {
    it(`uses the original directory after a token symlink is retargeted (rollback blocked: ${rollbackBlocked})`, async (t) => {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens/base.json'], locale: 'en' },
        'old-dir/base.json': { old: { $type: 'number', $value: 1 } },
        'new-dir/base.json': { newer: { $type: 'number', $value: 2 } },
        'src/app.css': '.a { padding: 8px; }',
      });
      const config = join(dir, 'tokenbook.config.json');
      const configTarget = await fs.realpath(config);
      const tokens = join(dir, 'tokens');
      const previous = join(dir, 'old-dir');
      const next = join(dir, 'new-dir');
      const original = readFileSync(join(previous, 'base.json'), 'utf8');
      const newer = readFileSync(join(next, 'base.json'), 'utf8');
      await fs.symlink(previous, tokens, 'junction');
      await startOnboarding(dir, ['tokens/base.json']);
      const previousDirectory = await fs.realpath(previous);
      const { rename, link } = fs;
      let backup: string | undefined;
      const restoration = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
        if (
          rollbackBlocked &&
          args[1] === join(previousDirectory, 'base.json') &&
          String(args[0]).endsWith('.tokenbook.restore')
        ) {
          backup = String(args[0]).replace(/\.restore$/, '.bak');
          throw new Error('test rollback failure');
        }
        return link(...args);
      });
      const restore = fs.link;
      const publication = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
        if (args[1] === configTarget && String(args[0]).endsWith('.tmp')) {
          assert.deepEqual(
            await fs
              .readdir(previous)
              .then((files) => files.filter((file) => !file.startsWith('.'))),
            ['extracted.json']
          );
          await rename(tokens, join(dir, 'former-link'));
          await fs.symlink(next, tokens, 'junction');
          throw new Error('test config publication failure');
        }
        return restore(...args);
      });
      syncBuiltinESMExports();
      try {
        await assert.rejects(createExtractedTokens(config, ['src']), (error: Error) => {
          if (rollbackBlocked) {
            assert.ok(backup && error.message.includes(backup));
            assert.ok(backup.startsWith(join(previousDirectory, '.')));
            assert.equal(readFileSync(backup, 'utf8'), original);
          } else {
            assert.equal(error.message, 'test config publication failure');
          }
          return true;
        });
      } finally {
        publication.mock.restore();
        restoration.mock.restore();
        syncBuiltinESMExports();
      }
      assert.equal(await fs.realpath(tokens), await fs.realpath(next));
      if (!rollbackBlocked)
        assert.equal(readFileSync(join(previous, 'base.json'), 'utf8'), original);
      assert.equal(readFileSync(join(next, 'base.json'), 'utf8'), newer);
      const filesBeforeRetry = await fs.readdir(previous);
      if (rollbackBlocked) {
        assert.ok(filesBeforeRetry.includes(basename(backup!)));
        assert.ok(
          filesBeforeRetry.every((name) => /\.tokenbook\.(bak|restore|displaced|prior)$/.test(name))
        );
      } else {
        assert.deepEqual(filesBeforeRetry, ['base.json']);
      }
      assert.deepEqual(await fs.readdir(next), ['base.json']);
      assert.equal((await loadTokenbook(config)).count, 1);
      assert.deepEqual(await fs.readdir(previous), ['base.json']);
      assert.equal(readFileSync(join(previous, 'base.json'), 'utf8'), original);
      assert.deepEqual(
        (await fs.readdir(join(dir, '.tokenbook'))).filter((file) => file !== 'write-revision'),
        ['onboarding.json']
      );
    });
  }

  it('rolls back extraction when the token folder changes after the new file is published', async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['working.json'] },
      'working.json': { current: { $type: 'number', $value: 1 } },
      'old-dir/base.json': { starter: { $type: 'number', $value: 2 } },
      'src/app.css': '.a { padding: 8px; }',
    });
    const config = join(dir, 'tokenbook.config.json');
    const originalConfig = await fs.readFile(config);
    const tokens = join(dir, 'tokens');
    const previous = await fs.realpath(join(dir, 'old-dir'));
    const next = join(dir, 'new-dir');
    await fs.mkdir(next);
    await fs.symlink(previous, tokens, 'junction');
    await startOnboarding(dir, ['tokens/base.json']);
    const originalMarker = await readOnboarding(dir);
    const originalToken = await fs.readFile(join(previous, 'base.json'));
    const { link, unlink, symlink } = fs;
    const mock = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
      await link(...args);
      if (args[1] === join(previous, 'extracted.json')) {
        await unlink(tokens);
        await symlink(next, tokens, 'junction');
      }
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(createExtractedTokens(config, ['src']), /changed while saving/);
    } finally {
      mock.mock.restore();
      syncBuiltinESMExports();
    }
    assert.deepEqual(await fs.readFile(config), originalConfig);
    assert.deepEqual(await readOnboarding(dir), originalMarker);
    assert.deepEqual(await fs.readFile(join(previous, 'base.json')), originalToken);
    assert.deepEqual(await fs.readdir(previous), ['base.json']);
    assert.deepEqual(await fs.readdir(next), []);
    assert.equal((await loadTokenbook(config)).count, 1);
  });

  it('regenerates a broken starter link and preserves an unowned link', async () => {
    const { dir, config } = await initialized();
    const options = { color: '#2563eb', dark: true, locale: 'en' } as const;
    const dark = join(dir, 'tokens/themes/dark.json');
    await fs.mkdir(join(dir, 'tokens/themes'), { recursive: true });
    await fs.symlink('missing.json', dark);
    await assert.rejects(createStarterTokens(config, options), /is not a starter file/);
    assert.equal(await fs.readlink(dark), 'missing.json');
    await startOnboarding(dir, [...(await readOnboarding(dir)).created, 'tokens/themes/dark.json']);
    await createStarterTokens(config, options);
    assert.ok((await fs.lstat(dark)).isFile());
    await assert.rejects(fs.lstat(join(dir, 'tokens/themes/missing.json')), { code: 'ENOENT' });
    assert.deepEqual((await loadTokenbook(config)).modes, ['light', 'dark']);
  });

  it('preserves a symlink that replaced a starter file when dark mode is disabled', async () => {
    const { dir, config } = await initialized();
    const options = { color: '#2563eb', locale: 'en' } as const;
    await createStarterTokens(config, { ...options, dark: true });
    const dark = join(dir, 'tokens/themes/dark.json');
    await fs.unlink(dark);
    await fs.symlink('missing.json', dark);
    await createStarterTokens(config, { ...options, dark: false });
    assert.equal(await fs.readlink(dark), 'missing.json');
    await assert.rejects(
      createStarterTokens(config, { ...options, dark: true }),
      /is not a starter file/
    );
    await fs.unlink(dark);
    await createStarterTokens(config, { ...options, dark: true });
    assert.deepEqual((await loadTokenbook(config)).modes, ['light', 'dark']);
  });

  it('keeps a mark until the setup is finished', async () => {
    const { dir } = await initialized();
    assert.equal((await readOnboarding(dir)).pending, true);
    assert.ok((await readOnboarding(dir)).created.includes('tokens/base.json'));
    await finishOnboarding(dir);
    assert.equal((await readOnboarding(dir)).pending, false);
  });

  it('finds token files in the project, in DTCG and Style Dictionary form', async () => {
    const dir = await fixture({
      'design/tokens/color.json': { color: { a: { $value: srgb(0, 0, 0), $type: 'color' } } },
      'legacy/props.json': { size: { s: { value: '4px', type: 'dimension', comment: 'x' } } },
      'package.json': { name: 'x' },
      'node_modules/lib/tokens.json': { a: { $value: 1 } },
      'data/other.json': { hello: 'world' },
    });
    const found = await detectTokenFiles(dir);
    assert.deepEqual(found.map((item) => item.pattern).sort(), [
      'design/tokens/*.json',
      'legacy/*.json',
    ]);
  });

  it('counts token nodes across files without descending into values or metadata', async () => {
    const gap = { value: 8, unit: 'px' };
    const dir = await fixture({
      'design/one.json': { gap: { $type: 'dimension', $value: gap } },
      'design/two.json': { ratio: { $type: 'number', $value: 2 } },
      'design/broken.json': '{"invalid":{"$value":123}',
      'composite/font.json': {
        body: {
          $type: 'typography',
          $value: {
            fontFamily: 'Test',
            fontSize: gap,
            fontWeight: 400,
            letterSpacing: gap,
            lineHeight: 1.5,
          },
        },
        $extensions: { custom: { $value: 42 } },
      },
      'other/data.json': { field: { value: 1 }, info: { type: 'number' } },
      'other/list.json': [{ $value: 123 }],
      'other/too-big.json': JSON.stringify({ a: { $value: 'x'.repeat(2_000_000) } }),
    });
    assert.deepEqual(await detectTokenFiles(dir), [
      { pattern: 'design/*.json', files: 2, tokens: 2 },
      { pattern: 'composite/*.json', files: 1, tokens: 1 },
    ]);
  });

  it('detects Style Dictionary tokens regardless of field order and inherited type', async () => {
    const { dir, config } = await initialized({
      'design/sizes.json': { gap: { type: 'dimension', value: '8px' } },
      'design/group.json': { space: { type: 'dimension', sm: { value: '4px' } } },
      'design/count.json': { count: { comment: 'Total', value: 2, type: 'number' } },
    });
    assert.deepEqual(await detectTokenFiles(dir), [
      { pattern: 'design/*.json', files: 3, tokens: 3 },
    ]);
    assert.equal((await connectExistingTokens(config, ['design/*.json'])).tokens, 3);
  });

  it('connects selected theme files separately, with light first, and removes only generated rules', async () => {
    const files = initFiles({ title: 'Demo', locale: 'ru', tokens: 'starter' });
    const dir = await fixture({
      ...files,
      'tokens/brand.json': { brand: { $type: 'number', $value: 1 } },
      'tokens/themes/light.json': { action: { $type: 'number', $value: '{brand}' } },
      'tokens/themes/dark.json': { action: { $type: 'number', $value: 2 } },
      'rules/brand.md': 'My rule',
    });
    const config = join(dir, 'tokenbook.config.json');
    await startOnboarding(dir, Object.keys(files), files);
    const source = ['tokens/*.json'];
    const light = 'tokens/themes/light.json';
    const dark = 'tokens/themes/dark.json';
    assert.deepEqual(await detectTokenFiles(dir), [
      {
        pattern: source[0],
        files: 1,
        tokens: 1,
        themes: [
          { name: 'light', file: light },
          { name: 'dark', file: dark },
        ],
      },
    ]);
    await assert.rejects(
      connectExistingTokens(config, source, dir, ['../dark.json']),
      /Theme files changed/
    );
    assert.equal(readFileSync(join(dir, 'rules/index.md'), 'utf8'), files['rules/index.md']);
    assert.deepEqual(await connectExistingTokens(config, source, dir, [dark, light]), {
      tokens: 2,
    });
    assert.deepEqual((await loadTokenbook(config)).modes, ['light', 'dark']);
    assert.deepEqual(JSON.parse(readFileSync(config, 'utf8')).themes, {
      light: [light],
      dark: [dark],
    });
    assert.equal(existsSync(join(dir, 'rules/index.md')), false);
    assert.equal(readFileSync(join(dir, 'rules/brand.md'), 'utf8'), 'My rule');
    await connectExistingTokens(config, source, dir, [light]);
    assert.deepEqual((await loadTokenbook(config)).modes, ['light']);
    await connectExistingTokens(config, source, dir, []);
    assert.equal(JSON.parse(readFileSync(config, 'utf8')).themes, undefined);
    assert.ok(existsSync(join(dir, dark)));
  });

  it('protects manual theme names when a theme is deselected', async () => {
    const light = 'design/themes/light.json';
    const dark = 'design/themes/dark.json';
    const { dir, config } = await initialized({
      'design/base.json': { n: { $type: 'number', $value: 1 } },
      [light]: {},
      [dark]: { n: { $type: 'number', $value: 2 } },
    });
    await connectExistingTokens(config, ['design/*.json'], dir, [light, dark]);
    const raw = JSON.parse(await fs.readFile(config, 'utf8'));
    raw.themes = { day: [light], night: [dark] };
    await fs.writeFile(config, JSON.stringify(raw));
    const marker = join(dir, '.tokenbook/onboarding.json');
    const before = await fs.readFile(marker);
    await assert.rejects(
      connectExistingTokens(config, ['design/*.json'], dir, [light]),
      /Themes are already configured/
    );
    assert.equal(await fs.readFile(config, 'utf8'), JSON.stringify(raw));
    assert.deepEqual(await fs.readFile(marker), before);
  });

  it('protects themes added by hand before replacing the starter set', async () => {
    const { dir, config } = await initialized({
      'design/base.json': { n: { $type: 'number', $value: 1 } },
      'design/themes/light.json': {},
    });
    const raw = JSON.parse(await fs.readFile(config, 'utf8'));
    raw.themes = { day: ['design/themes/light.json'] };
    await fs.writeFile(config, JSON.stringify(raw));
    await assert.rejects(
      connectExistingTokens(config, ['design/*.json'], dir, []),
      /Themes are already configured/
    );
    assert.equal(await fs.readFile(config, 'utf8'), JSON.stringify(raw));
    assert.ok(existsSync(join(dir, 'tokens/base.json')));
  });

  it('keeps light first and reconnects numeric themes in model order', async () => {
    const { dir, config } = await initialized({
      'design/base.json': { n: { $type: 'number', $value: 1 } },
      'design/themes/light.json': {},
      'design/themes/2025.json': { n: { $type: 'number', $value: 2 } },
      'design/themes/3.json': {},
      'design/themes/dark.json': {},
    });
    await createStarterTokens(config, { color: '#2563eb', dark: true, locale: 'en' });
    const [base] = await detectTokenFiles(dir);
    assert.ok(base.themes);
    const files = base.themes.map(({ file }) => file);
    assert.deepEqual(
      base.themes.map(({ name }) => name),
      ['light', '3', '2025', 'dark']
    );
    await connectExistingTokens(config, [base.pattern], dir, files);
    assert.deepEqual((await loadTokenbook(config)).modes, ['light', '3', '2025', 'dark']);
    await connectExistingTokens(config, [base.pattern], dir, files);
    assert.deepEqual((await readOnboarding(dir)).themeFiles, files);
  });

  it('keeps a folder visible when an empty theme accompanies an unsupported file name', async () => {
    const { dir } = await initialized({
      'design/base.json': { n: { $type: 'number', $value: 1 } },
      'design/themes/light.json': {},
      'design/themes/dark.high.json': { n: { $type: 'number', $value: 2 } },
    });
    const found = await detectTokenFiles(dir);
    assert.deepEqual(found.find(({ pattern }) => pattern === 'design/*.json')?.themes, [
      { name: 'light', file: 'design/themes/light.json' },
    ]);
    assert.deepEqual(
      found.find(({ pattern }) => pattern === 'design/themes/*.json'),
      {
        pattern: 'design/themes/*.json',
        files: 1,
        tokens: 1,
      }
    );
  });

  it('keeps an edited starter rule and detects an empty light override', async () => {
    const files = initFiles({ title: 'Demo', locale: 'en', tokens: 'starter' });
    const dir = await fixture({
      ...files,
      'design/base.json': { n: { $type: 'number', $value: 1 } },
      'design/themes/light.json': {},
      'design/themes/dark.json': { n: { $type: 'number', $value: 2 } },
    });
    await startOnboarding(dir, Object.keys(files), files);
    const rule = join(dir, 'rules/index.md');
    await fs.writeFile(rule, 'Edited');
    const [base] = await detectTokenFiles(dir);
    assert.deepEqual(
      base.themes?.map(({ name }) => name),
      ['light', 'dark']
    );
    await connectExistingTokens(
      'tokenbook.config.json',
      [base.pattern],
      dir,
      base.themes?.map(({ file }) => file)
    );
    assert.equal(readFileSync(rule, 'utf8'), 'Edited');
  });

  it('cleans up an untouched starter rule on extraction and restores it when returning to the starter', async () => {
    const files = initFiles({ title: 'Demo', locale: 'en', tokens: 'starter' });
    const dir = await fixture({ ...files, 'src/style.css': '.test {padding: 8px}' });
    await startOnboarding(dir, Object.keys(files), files);
    const config = join(dir, 'tokenbook.config.json');
    await createExtractedTokens(config, ['src']);
    assert.equal(existsSync(join(dir, 'rules/index.md')), false);
    await createStarterTokens(config, { color: '#2563eb', dark: false, locale: 'en' });
    assert.equal(readFileSync(join(dir, 'rules/index.md'), 'utf8'), files['rules/index.md']);
  });

  it('switches to the own tokens and removes the starter set', async () => {
    const { dir, config } = await initialized({
      'design/tokens.json': {
        space: { $type: 'dimension', s: { $value: { value: 4, unit: 'px' } } },
      },
    });
    const result = await connectExistingTokens(config, ['design/*.json']);
    assert.equal(result.tokens, 1);
    assert.equal(existsSync(join(dir, 'tokens/base.json')), false);
    const next = JSON.parse(readFileSync(config, 'utf8'));
    assert.deepEqual(next.source, ['design/*.json']);
    assert.equal(next.contrast, undefined);
    assert.equal((await loadTokenbook(config)).count, 1);
    await assert.rejects(
      connectExistingTokens(config, ['../outside/*.json']),
      /inside the project/
    );
    await assert.rejects(connectExistingTokens(config, ['nothing/*.json']), /No token files match/);
  });

  it('counts only the remaining tokens when the new glob also matches the starter files', async () => {
    const { dir, config } = await initialized({
      'tokens/own.json': { custom: { $type: 'number', $value: 1 } },
    });
    assert.deepEqual(await connectExistingTokens(config, ['tokens/*.json']), { tokens: 1 });
    assert.equal(existsSync(join(dir, 'tokens/base.json')), false);
    assert.equal((await loadTokenbook(config)).count, 1);
  });

  it('preserves starter tokens edited after setup began', async () => {
    const { dir, config } = await initialized({
      'design/tokens.json': { own: { $type: 'number', $value: 1 } },
    });
    const base = join(dir, 'tokens/base.json');
    const edited = '{"custom":{"$type":"number","$value":2}}\n';
    await fs.writeFile(base, edited);
    await assert.rejects(
      createStarterTokens(config, { color: '#2563eb', dark: false, locale: 'en' }),
      /is not an unchanged starter file/
    );
    assert.ok((await detectTokenFiles(dir)).some(({ pattern }) => pattern === 'tokens/*.json'));
    assert.deepEqual(await connectExistingTokens(config, ['design/*.json']), { tokens: 1 });
    assert.equal(await fs.readFile(base, 'utf8'), edited);
  });

  it('preserves unverified files listed in a legacy setup marker', async () => {
    const { dir, config } = await initialized({
      'design/tokens.json': { own: { $type: 'number', $value: 1 } },
    });
    const base = join(dir, 'tokens/base.json');
    const before = await fs.readFile(base);
    await fs.writeFile(join(dir, '.tokenbook/onboarding.json'), '{"created":["tokens/base.json"]}');
    await connectExistingTokens(config, ['design/*.json']);
    assert.deepEqual(await fs.readFile(base), before);
  });

  it('refuses to overwrite a manually created extraction file', async () => {
    const { dir, config } = await initialized({
      'src/app.css': '.a { padding: 8px; }',
      'tokens/extracted.json': { manual: { $type: 'number', $value: 1 } },
    });
    const before = await fs.readFile(config);
    await assert.rejects(createExtractedTokens(config, ['src']), /extracted.json already exists/);
    assert.deepEqual(await fs.readFile(config), before);
    assert.ok(existsSync(join(dir, 'tokens/base.json')));
    assert.equal(
      JSON.parse(await fs.readFile(join(dir, 'tokens/extracted.json'), 'utf8')).manual.$value,
      1
    );
  });

  it('rebuilds the starter set from another color and with a dark theme', async () => {
    const { dir, config } = await initialized();
    const light = (await loadTokenbook(config)).count;
    const dark = await createStarterTokens(config, { color: '#e11d48', dark: true, locale: 'en' });
    assert.ok(dark.tokens > 0 && light > 0);
    const model = await loadTokenbook(config);
    assert.deepEqual(model.modes, ['light', 'dark']);
    assert.match(readFileSync(join(dir, 'tokens/base.json'), 'utf8'), /"hex": "#e11d48"/);
    await createStarterTokens(config, { color: '#e11d48', dark: false, locale: 'en' });
    assert.equal(existsSync(join(dir, 'tokens/themes')), false);
    assert.deepEqual((await loadTokenbook(config)).modes, ['default']);
  });

  it('collects colors, spacing, radii and font sizes from the code', async () => {
    const css = `
      .a { color: #2563eb; padding: 8px 16px; border-radius: 4px; font-size: 14px; }
      .b { color: #2563EB; margin: 8px; border-radius: 4px; font-size: 1rem; gap: 16px; }
      .c { background: #fff; padding: 8px; }
    `;
    const { dir, config } = await initialized({
      'src/app.css': css,
      'src/skip.min.css': '#abcdef',
    });
    assert.deepEqual(await codeFolders(dir), ['src']);
    const found = await extractFromCode(dir, ['src']);
    assert.deepEqual(found.colors, [{ value: '#2563eb', count: 2 }]);
    assert.deepEqual(found.space, [
      { value: 8, count: 3 },
      { value: 16, count: 2 },
    ]);
    assert.deepEqual(found.radius, [{ value: 4, count: 2 }]);
    assert.deepEqual(found.fontSize, [
      { value: 14, count: 1 },
      { value: 16, count: 1 },
    ]);
    const result = await createExtractedTokens(config, ['src']);
    assert.ok(result.tokens >= 4);
    assert.equal(existsSync(join(dir, 'tokens/base.json')), false);
    const model = await loadTokenbook(config);
    assert.ok(model.sections.length >= 3);
    await assert.rejects(createExtractedTokens(config, ['empty']), /No colors, spacing or radii/);
  });

  it('does not offer the starter set as own tokens and does not leave the project empty', async () => {
    const { dir, config } = await initialized();
    assert.deepEqual(await detectTokenFiles(dir), []);
    await assert.rejects(connectExistingTokens(config, ['tokens/*.json']), /only the starter set/);
    assert.equal(existsSync(join(dir, 'tokens/base.json')), true);
    assert.ok((await loadTokenbook(config)).count > 0);
  });

  it('does not overwrite own token files with the starter set', async () => {
    const own = { space: { $type: 'dimension', s: { $value: { value: 4, unit: 'px' } } } };
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens/*.json'], locale: 'en' },
      'tokens/base.json': own,
      'tokens/themes/brand.json': {},
    });
    const config = join(dir, 'tokenbook.config.json');
    await assert.rejects(
      createStarterTokens(config, { color: '#2563eb', dark: false, locale: 'en' }),
      /tokens\/base\.json already exists/
    );
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'tokens/base.json'), 'utf8')), own);
    assert.equal(existsSync(join(dir, 'tokens/themes/brand.json')), true);
  });

  it('picks the text on the primary color by contrast and skips anchors in code', async () => {
    const onAction = (color: string) =>
      JSON.parse(initFiles({ title: 'x', locale: 'en', color })['tokens/base.json']).color.fg
        .onAction.$value;
    assert.equal(onAction('#2563eb'), '{color.palette.white}');
    assert.equal(onAction('#06b6d4'), '{color.palette.neutral.900}');
    assert.equal(onAction('#16a34a'), '{color.palette.neutral.900}');
    const dir = await fixture({
      'src/a.html': '<a href="#add">a</a><a href="#add">b</a><i style="color:#bad">c</i>',
    });
    assert.deepEqual((await extractFromCode(dir, ['src'])).colors, [
      { value: '#bbaadd', count: 1 },
    ]);
  });
});
