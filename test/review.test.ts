import assert from 'node:assert/strict';
import { readFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { readChangelogFile } from '../src/core/changelog.ts';
import { contrastRatio, wcag } from '../src/core/contrast.ts';
import { formatColor } from '../src/core/format.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { deepMerge } from '../src/core/token-document.ts';
import { modelTokens } from '../src/core/tree.ts';
import { cli, fixture, modelFrom, px, resolvedConfig } from './helpers.ts';

describe('review regressions', () => {
  it('merges JSON keys without changing object prototypes', () => {
    const tree = deepMerge(
      {},
      JSON.parse(
        '{"__proto__":{"reviewPolluted":true},"constructor":{"prototype":{"reviewPolluted":true}}}'
      )
    );
    assert.equal(Object.hasOwn(Object.prototype, 'reviewPolluted'), false);
    assert.equal(Object.hasOwn(tree, '__proto__'), true);
    assert.equal(Object.getPrototypeOf(tree), Object.prototype);
    assert.deepEqual(Object.keys(tree), ['__proto__', 'constructor']);
  });

  it('retains token metadata while replacing composite values atomically', async () => {
    const model = await modelFrom(
      {
        'tokens/base.json': { gap: { $type: 'dimension', $description: 'Spacing', $value: px(4) } },
        'themes/dark.json': { gap: { $value: { value: 2, unit: 'rem' } } },
      },
      { themes: { dark: ['themes/dark.json'] } }
    );
    const { token } = modelTokens(model)[0];
    assert.equal(token.type, 'dimension');
    assert.equal(token.description, 'Spacing');
    assert.equal(token.modes.dark.css, '2rem');
    assert.deepEqual(
      deepMerge(
        { t: { $type: 'color', $value: { alpha: 0.5, hex: '#fff' } } },
        { t: { $value: { components: [1, 0, 0] } } }
      ),
      { t: { $type: 'color', $value: { components: [1, 0, 0] } } }
    );
  });

  it('preserves theme names that match object prototype properties', async () => {
    const model = await modelFrom(
      {
        'tokens/a.json': { gap: { $type: 'dimension', $value: px(4) } },
        'themes/a.json': {},
      },
      { themes: Object.fromEntries([['__proto__', ['themes/a.json']]]) }
    );
    assert.equal(modelTokens(model)[0].token.modes.__proto__.css, '4px');
    assert.equal(
      JSON.parse(JSON.stringify(model)).sections[0].groups[0].tokens[0].modes.__proto__.css,
      '4px'
    );
  });

  it('rejects non-object token files with their path', async () => {
    for (const json of ['null', '[]', '42', '"tokens"']) {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens.json'] },
        'tokens.json': json,
      });
      await assert.rejects(
        loadTokenbook(join(dir, 'tokenbook.config.json')),
        /Invalid JSON in .*tokens.json: expected a JSON object/
      );
    }
  });

  it('checks resolved composite fields and identifies the affected theme', async () => {
    const config = await resolvedConfig(
      {
        'tokens/a.json': {
          width: { $type: 'dimension', $value: px(1) },
          border: {
            $type: 'border',
            $value: {
              width: '{width}',
              style: 'solid',
              color: { colorSpace: 'srgb', components: [0, 0, 0] },
            },
          },
        },
        'themes/light.json': {},
        'themes/dark.json': { width: { $type: 'number', $value: 2 } },
      },
      { themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] } }
    );
    const report = await checkTokens(config);
    assert.equal(report.errors.length, 1);
    assert.equal(report.errors[0].token, 'border');
    assert.match(report.errors[0].message, /width: expected/);
    assert.deepEqual(report.errors[0].modes, ['dark']);
  });

  it('rejects incomplete and malformed changelog entries before rendering', async () => {
    const valid = {
      format: 1,
      from: { title: 'A', count: 0 },
      to: { title: 'B', count: 1 },
      added: [],
      removed: [],
      changed: [],
    };
    for (const diff of [
      { format: 1, added: [], removed: [], changed: [] },
      { ...valid, added: [null] },
      {
        ...valid,
        added: [{ id: 'gap', type: 'dimension', cssVar: '--gap', values: { default: null } }],
      },
      { ...valid, changed: [{ id: 'gap', cssVar: '--gap', changes: [null] }] },
      { ...valid, name: 1 },
    ]) {
      const dir = await fixture({ 'diff.json': diff });
      await assert.rejects(readChangelogFile(join(dir, 'diff.json')), /is not a tokenbook diff/);
    }
  });

  it('keeps wide-gamut components when a fallback hex is present', () => {
    assert.equal(
      formatColor({ colorSpace: 'display-p3', components: [1, 0.5, 0], hex: '#ff8000' }),
      'color(display-p3 1 0.5 0)'
    );
  });

  it('does not round a failing contrast up to the WCAG AA threshold', () => {
    const ratio = contrastRatio('rgb(118.7 118.7 118.7)', '#ffffff')!;
    assert.equal(ratio.toFixed(2), '4.50');
    assert.equal(wcag(ratio).aa, false);
  });

  it('refuses output directories containing input files, including through symlinks', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens/*.json'] },
      'tokens/a.json': { gap: { $type: 'dimension', $value: px(4) } },
    });
    await symlink(join(dir, 'tokens'), join(dir, 'output-link'));
    for (const out of [join(dir, 'tokens'), join(dir, 'output-link')]) {
      const result = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--out', out);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Refusing to overwrite/);
      assert.equal(
        JSON.parse(await readFile(join(dir, 'tokens/a.json'), 'utf8')).gap.$value.value,
        4
      );
    }
  });

  it('protects logo and translation files in an existing build directory', async () => {
    const logo = '<svg xmlns="http://www.w3.org/2000/svg"/>';
    const translation = { 'site.overview': 'Übersicht' };
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        brand: { logo: ' light/logo.svg ', logoDark: 'dark-logo.svg' },
        translations: { de: 'languages/de.json', fr: 'alias/linked/fr.json' },
      },
      'tokens.json': { gap: { $type: 'dimension', $value: px(4) } },
      'light/_next/index.js': '',
      'light/logo.svg': logo,
      'dark/_next/index.js': '',
      'dark/logo.svg': logo,
      'languages/_next/index.js': '',
      'languages/de.json': translation,
      'actual/linked/_next/index.js': '',
      'fr.json': translation,
    });
    await symlink(join(dir, 'dark/logo.svg'), join(dir, 'dark-logo.svg'));
    await symlink(join(dir, 'actual'), join(dir, 'alias'), 'junction');
    await symlink(join(dir, 'fr.json'), join(dir, 'actual/linked/fr.json'));
    for (const out of ['light', 'dark', 'languages', 'actual/linked']) {
      const result = cli(
        'build',
        '--config',
        join(dir, 'tokenbook.config.json'),
        '--out',
        join(dir, out)
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Refusing to overwrite/);
    }
    assert.equal(await readFile(join(dir, 'light/logo.svg'), 'utf8'), logo);
    assert.equal(await readFile(join(dir, 'dark-logo.svg'), 'utf8'), logo);
    assert.deepEqual(
      JSON.parse(await readFile(join(dir, 'languages/de.json'), 'utf8')),
      translation
    );
    assert.deepEqual(
      JSON.parse(await readFile(join(dir, 'alias/linked/fr.json'), 'utf8')),
      translation
    );
  });
});
