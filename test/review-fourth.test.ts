import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fromTokensStudio } from '../src/core/tokens-studio.ts';
import { fromFigmaVariables } from '../src/core/figma-variables.ts';
import { designMd } from '../src/core/design-md.ts';
import { visibleChangelog } from '../src/core/history.ts';
import { formatDiffMarkdown, type TokenDiff } from '../src/core/diff.ts';
import { loadChangelog } from '../src/core/changelog.ts';
import { parseEnvFile } from '../src/core/env.ts';
import { modelFrom, px, resolvedConfig, srgb } from './helpers.ts';
import { parse } from 'yaml';

const doc = designMd(
  await modelFrom(
    {
      'tokens/a.json': {
        motion: { slow: { $type: 'duration', $value: { value: 1.001, unit: 's' } } },
        breakpoint: { wide: { $type: 'dimension', $value: px(900) } },
        opacity: { disabled: { $type: 'number', $value: 0.4 } },
        color: {
          primary: { $type: 'color', $value: srgb(1, 0, 0) },
          'dark-primary': { $type: 'color', $value: srgb(0, 1, 0) },
        },
      },
      'themes/light.json': {},
      'themes/dark.json': { color: { primary: { $value: srgb(0, 0, 1) } } },
      'rules/index.md': '    {motion.slow}\n\n~~~ YAML\nexample: true\n~~~',
    },
    { themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] } }
  )
);
const yaml = parse(doc.split('---\n')[1]);

for (const [label, type, value] of [
  ['broken RGB', 'color', 'rgb(1..2 3 4)'],
  ['out of range RGB', 'color', 'rgb(256 0 0)'],
  ['coerced booleans or null', 'number', false],
  ['array size', 'spacing', ['8']],
  ['division by zero', 'typography', { fontSize: '0px', lineHeight: '24px' }],
  ['empty shadow', 'boxShadow', []],
  ['empty typography after filtering', 'typography', { textCase: 'uppercase' }],
  ['inherited alias type', 'constructor', '{base}'],
] as const)
  it('Studio rejects ' + label, () => {
    const { sets, warnings } = fromTokensStudio({ bad: { type, value } });
    assert.deepEqual(sets.tokens, {});
    assert.equal(warnings.length, 1);
  });
it('Studio keeps a group with a token named value', () => {
  const { sets } = fromTokensStudio({
    space: { value: { type: 'spacing', value: 8 }, more: { type: 'spacing', value: 16 } },
  });
  assert.partialDeepStrictEqual(sets.tokens, {
    space: { value: { $value: { value: 8 } }, more: { $value: { value: 16 } } },
  });
});
it('Studio reports names that collapse to the same key', () => {
  const { sets, warnings } = fromTokensStudio({
    'a.b': { type: 'number', value: 1 },
    'a-b': { type: 'number', value: 2 },
  });
  assert.equal(warnings.length, 1);
  assert.deepEqual(sets.tokens['a-b'], { $type: 'number', $value: 1 });
});
it('Studio keeps references in shadows and borders', () => {
  const { sets, warnings } = fromTokensStudio({
    edge: { type: 'border', value: { color: '{ink}', width: '{gap}' } },
    lift: { type: 'boxShadow', value: { color: '{ink}', blur: '{gap}' } },
  });
  assert.deepEqual(warnings, []);
  assert.partialDeepStrictEqual(sets.tokens, {
    edge: { $value: { color: '{ink}', width: '{gap}' } },
    lift: { $value: { color: '{ink}', blur: '{gap}' } },
  });
});

const core = { id: 'c', name: 'Base', defaultModeId: 'a', modes: [{ modeId: 'a', name: 'Light' }] };
const gap = {
  id: 'gap',
  name: 'gap',
  variableCollectionId: 'c',
  resolvedType: 'FLOAT',
  valuesByMode: { a: 8 },
};
for (const [label, bad] of [
  ['null entry', null],
  ['missing mode values', { ...gap, id: 'bad', name: 'bad', valuesByMode: undefined }],
  ['reserved field', { ...gap, id: 'bad', name: 'size/$value' }],
  [
    'out of range channels',
    {
      ...gap,
      id: 'bad',
      name: 'bad',
      resolvedType: 'COLOR',
      valuesByMode: { a: { r: 2, g: 0, b: 0, a: -1 } },
    },
  ],
  [
    'self alias',
    { ...gap, id: 'bad', name: 'bad', valuesByMode: { a: { type: 'VARIABLE_ALIAS', id: 'bad' } } },
  ],
] as const)
  it('Figma isolates ' + label, () => {
    const { files, warnings } = fromFigmaVariables({
      variableCollections: { c: core },
      variables: { gap, bad },
    });
    assert.deepEqual(files, { base: { gap: { $type: 'number', $value: 8 } } });
    assert.ok(warnings.length);
  });
it('Figma isolates collections with a broken modes list', () => {
  const { files, warnings } = fromFigmaVariables({
    variableCollections: { c: core, x: { ...core, id: 'x', name: 'Other', modes: null } },
    variables: { gap, bad: { ...gap, id: 'bad', variableCollectionId: 'x' } },
  });
  assert.deepEqual(Object.keys(files), ['base']);
  assert.ok(warnings.length);
});
it('Figma avoids references to unsupported variables', () => {
  const { files } = fromFigmaVariables({
    variableCollections: { c: core },
    variables: {
      gap,
      bad: {
        ...gap,
        id: 'bad',
        name: 'bad',
        resolvedType: 'STRING',
        scopes: ['FONT_FAMILY'],
        valuesByMode: { a: { type: 'VARIABLE_ALIAS', id: 'other' } },
      },
      other: {
        ...gap,
        id: 'other',
        name: 'other',
        resolvedType: 'STRING',
        valuesByMode: { a: 'text' },
      },
    },
  });
  assert.deepEqual(Object.keys(files.base), ['gap']);
});
it('Figma detects duplicate token paths after normalisation', () => {
  assert.throws(
    () =>
      fromFigmaVariables({
        variableCollections: { c: core },
        variables: { gap: { ...gap, name: 'a.b' }, other: { ...gap, id: 'other', name: 'a-b' } },
      }),
    /a-b/
  );
});
it('Figma detects duplicate collection filenames', () => {
  assert.throws(
    () =>
      fromFigmaVariables({
        variableCollections: { c: core, x: { ...core, id: 'x', name: 'Base!' } },
        variables: {
          gap,
          other: { ...gap, id: 'other', name: 'other', variableCollectionId: 'x' },
        },
      }),
    /base/
  );
});
it('Figma detects two modes overwriting one theme', () => {
  assert.throws(
    () =>
      fromFigmaVariables({
        variableCollections: {
          c: { ...core, modes: [...core.modes, { modeId: 'b', name: 'Light!' }] },
        },
        variables: { gap: { ...gap, valuesByMode: { a: 8, b: 12 } } },
      }),
    /light/
  );
});

const diff: TokenDiff = {
  format: 1,
  date: '2026-03-01',
  from: { title: 'A', count: 1 },
  to: { title: 'B', count: 0 },
  added: [],
  removed: [
    {
      id: 'size',
      type: 'number',
      cssVar: '--size',
      values: { default: { css: '2' } },
      replaces: 'hidden.old',
    },
  ],
  changed: [],
};
it('changelog checks calendar dates', async () => {
  for (const date of ['2026-02-29', '2026-13-01', 'tomorrow']) {
    const config = await resolvedConfig({ 'tokenbook-changes/change.json': { ...diff, date } });
    await assert.rejects(loadChangelog(config), /not a tokenbook diff/);
  }
});
it('keeps the diff date without a release name', () =>
  assert.match(formatDiffMarkdown(diff), /2026-03-01/));
it('omits hidden previous ids from removed tokens', () => {
  const entries = visibleChangelog([{ ...diff, id: 'release' }], ['hidden'], new Set());
  assert.doesNotMatch(JSON.stringify(entries), /hidden.old/);
});
it('does not use a comment as a Figma token', () => {
  assert.deepEqual(parseEnvFile('FIGMA_TOKEN= # configure later\nA="#abc"'), { A: '#abc' });
});
it('exports 1.001s as 1001ms', () => assert.equal(yaml.motion.slow.duration, '1001ms'));
it('keeps indented overview code in DESIGN.md', () => assert.match(doc, /\n    \{motion.slow\}/));
it('neutralizes YAML example fences with spaces and mixed case', () =>
  assert.match(doc, /~~~text\nexample/));
it('includes breakpoint values in the layout section', () =>
  assert.match(doc, /breakpoint.wide.*900px/));
it('includes opacity values alongside their rules', () =>
  assert.match(doc, /opacity.disabled.*0\.4/));
it('keeps the themed primary key for the actual primary', () => {
  assert.equal(yaml.colors['dark-primary'], '#0000ff');
  assert.ok(Object.values(yaml.colors).includes('#00ff00'));
});
