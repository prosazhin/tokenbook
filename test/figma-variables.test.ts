import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { fromFigmaVariables } from '../src/core/figma-variables.ts';
import { fixture, resolvedConfig } from './helpers.ts';

const response = {
  status: 200,
  error: false,
  meta: {
    variableCollections: {
      'c:1': {
        id: 'c:1',
        name: 'Primitives',
        defaultModeId: 'm:1',
        modes: [{ modeId: 'm:1', name: 'Value' }],
      },
      'c:2': {
        id: 'c:2',
        name: 'Semantic',
        defaultModeId: 'm:2',
        modes: [
          { modeId: 'm:2', name: 'Light' },
          { modeId: 'm:3', name: 'Dark' },
        ],
      },
    },
    variables: {
      'v:1': {
        id: 'v:1',
        name: 'color/blue/600',
        resolvedType: 'COLOR',
        variableCollectionId: 'c:1',
        description: 'Brand',
        valuesByMode: { 'm:1': { r: 37 / 255, g: 99 / 255, b: 235 / 255, a: 1 } },
      },
      'v:2': {
        id: 'v:2',
        name: 'color/white',
        resolvedType: 'COLOR',
        variableCollectionId: 'c:1',
        valuesByMode: { 'm:1': { r: 1, g: 1, b: 1, a: 0.5 } },
      },
      'v:3': {
        id: 'v:3',
        name: 'color/action',
        resolvedType: 'COLOR',
        variableCollectionId: 'c:2',
        valuesByMode: {
          'm:2': { type: 'VARIABLE_ALIAS', id: 'v:1' },
          'm:3': { type: 'VARIABLE_ALIAS', id: 'v:2' },
        },
      },
      'v:4': {
        id: 'v:4',
        name: 'radius/md',
        resolvedType: 'FLOAT',
        scopes: ['CORNER_RADIUS'],
        variableCollectionId: 'c:1',
        valuesByMode: { 'm:1': 8 },
      },
      'v:5': {
        id: 'v:5',
        name: 'opacity/half',
        resolvedType: 'FLOAT',
        scopes: ['ALL_SCOPES'],
        variableCollectionId: 'c:1',
        valuesByMode: { 'm:1': 0.5 },
      },
      'v:6': {
        id: 'v:6',
        name: 'flag',
        resolvedType: 'BOOLEAN',
        variableCollectionId: 'c:1',
        valuesByMode: { 'm:1': true },
      },
    },
  },
};

describe('Figma Variables import', () => {
  it('converts collections to files and modes to themes', async () => {
    const { files, themes, warnings } = fromFigmaVariables(response);
    assert.deepEqual(Object.keys(files), ['primitives', 'semantic']);
    assert.deepEqual(Object.keys(themes), ['light', 'dark']);
    const primitives = files.primitives as Record<string, Record<string, Record<string, unknown>>>;
    assert.deepEqual(primitives.color.blue['600'], {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [0.1451, 0.3882, 0.9216], hex: '#2563eb' },
      $description: 'Brand',
    });
    assert.equal((primitives.color.white.$value as { alpha: number }).alpha, 0.5);
    assert.deepEqual(primitives.radius.md.$value, { value: 8, unit: 'px' });
    assert.equal(primitives.opacity.half.$value, 0.5);
    assert.deepEqual((files.semantic as Record<string, Record<string, unknown>>).color.action, {
      $type: 'color',
      $value: '{color.blue.600}',
    });
    assert.equal(
      (themes.dark as Record<string, Record<string, Record<string, unknown>>>).color.action.$value,
      '{color.white}'
    );
    assert.deepEqual(warnings, ['flag: BOOLEAN is not supported, skipped']);

    const config = await resolvedConfig(
      { 'tokens/primitives.json': files.primitives, 'tokens/semantic.json': files.semantic },
      { source: ['tokens/*.json'] }
    );
    assert.deepEqual((await checkTokens(config)).errors, []);
  });

  it('writes files and prints the themes line from the CLI', async () => {
    const dir = await fixture({ 'variables.json': response });
    const result = spawnSync(
      process.execPath,
      [join(process.cwd(), 'bin/tokenbook.mjs'), 'import', 'figma-variables', 'variables.json'],
      { cwd: dir, encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /"light": \["tokens\/themes\/light\.json"\]/);
    assert.ok(JSON.parse(readFileSync(join(dir, 'tokens/themes/dark.json'), 'utf8')).color.action);
  });
});
