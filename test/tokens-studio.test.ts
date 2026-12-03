import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { fromTokensStudio } from '../src/core/tokens-studio.ts';
import { fixture, resolvedConfig } from './helpers.ts';

const studio = {
  global: {
    color: {
      primary: { value: '#2563EB', type: 'color', description: 'Brand' },
      glass: { value: 'rgba(0, 0, 0, 0.5)', type: 'color' },
      action: { value: '{color.primary}', type: 'color' },
      mixed: { value: 'lighten({color.primary}, 0.2)', type: 'color' },
    },
    space: { 4: { value: '16', type: 'spacing' }, rem: { value: '1rem', type: 'sizing' } },
    opacity: { half: { value: '50%', type: 'opacity' } },
    font: {
      body: {
        type: 'typography',
        value: {
          fontFamily: 'Inter',
          fontWeight: '500',
          fontSize: '16',
          lineHeight: '150%',
          letterSpacing: '0',
        },
      },
      weight: { value: 'Bold', type: 'fontWeights' },
      leading: { value: '24', type: 'lineHeights' },
    },
    shadow: {
      card: {
        type: 'boxShadow',
        value: [{ x: '0', y: '4', blur: '8', spread: '0', color: '#00000040', type: 'dropShadow' }],
      },
    },
    note: { value: 'hello', type: 'text' },
  },
  dark: { color: { primary: { value: '#93c5fd', type: 'color' } } },
  $themes: [{ id: 'x', name: 'Dark', selectedTokenSets: { global: 'source', dark: 'enabled' } }],
  $metadata: { tokenSetOrder: ['global', 'dark'] },
};

describe('Tokens Studio import', () => {
  it('converts sets into DTCG that passes check', async () => {
    const { sets, warnings } = fromTokensStudio(studio);
    assert.deepEqual(Object.keys(sets), ['global', 'dark']);
    const global = sets.global as Record<string, Record<string, Record<string, unknown>>>;
    assert.deepEqual(global.color.primary, {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [0.1451, 0.3882, 0.9216], hex: '#2563eb' },
      $description: 'Brand',
    });
    assert.deepEqual(global.color.glass.$value, {
      colorSpace: 'srgb',
      components: [0, 0, 0],
      alpha: 0.5,
      hex: '#000000',
    });
    assert.equal(global.color.action.$value, '{color.primary}');
    assert.deepEqual(global.space[4].$value, { value: 16, unit: 'px' });
    assert.deepEqual(global.space.rem.$value, { value: 1, unit: 'rem' });
    assert.equal(global.opacity.half.$value, 0.5);
    assert.deepEqual(global.font.body.$value, {
      fontFamily: 'Inter',
      fontWeight: 500,
      fontSize: { value: 16, unit: 'px' },
      lineHeight: 1.5,
      letterSpacing: { value: 0, unit: 'px' },
    });
    assert.equal(global.font.weight.$value, 'bold');
    assert.equal(global.shadow.card.$type, 'shadow');
    assert.equal(global.font.leading, undefined);
    assert.equal(global.note, undefined);
    assert.equal(global.color.mixed, undefined);
    assert.equal(warnings.length, 4);
    assert.match(warnings.join('\n'), /\$themes are not converted/);

    const config = await resolvedConfig(
      { 'tokens/global.json': sets.global },
      { source: ['tokens/*.json'] }
    );
    const report = await checkTokens(config);
    assert.deepEqual(report.errors, []);
  });

  it('writes a file per set from the CLI, from a single file or a folder', async () => {
    const dir = await fixture({
      'export.json': studio,
      'folder/global.json': studio.global,
      'folder/$themes.json': [],
      'folder/$metadata.json': {},
    });
    const bin = join(process.cwd(), 'bin/tokenbook.mjs');
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [bin, 'import', 'tokens-studio', ...args], {
        cwd: dir,
        encoding: 'utf8',
      });
    const single = run('export.json', '--out', 'one');
    assert.equal(single.status, 0, single.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'one/dark.json'), 'utf8')), {
      color: {
        primary: (fromTokensStudio(studio).sets.dark.color as Record<string, unknown>).primary,
      },
    });
    const folder = run('folder', '--out', 'two');
    assert.equal(folder.status, 0, folder.stderr);
    assert.ok(JSON.parse(readFileSync(join(dir, 'two/global.json'), 'utf8')).color.primary);
    assert.match(run('folder', '--out', 'two').stdout, /skipped/);
    assert.equal(run().status, 1);
  });
});
