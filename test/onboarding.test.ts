import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
