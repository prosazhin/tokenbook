import assert from 'node:assert/strict';
import { it } from 'node:test';
import { compareVariables } from '../src/core/figma-variables.ts';
import { fromCss } from '../src/core/import-css.ts';
import { fromFigmaVariables, fromTokensStudio } from '../src/index.ts';
import { modelFrom, px, srgb } from './helpers.ts';

const collection = {
  id: 'c',
  name: 'Web',
  defaultModeId: 'l',
  modes: [
    { name: 'Light', modeId: 'l' },
    { name: 'Dark', modeId: 'd' },
  ],
};
const gap = {
  id: 'g',
  name: 'gap',
  resolvedType: 'FLOAT',
  scopes: ['GAP'],
  variableCollectionId: 'c',
  valuesByMode: { l: 8, d: 16 },
};

it('matches Figma modes by name across collections and preserves string and number values', () => {
  const input = {
    variableCollections: {
      c: collection,
      alt: {
        name: '!!!',
        defaultModeId: 'base',
        modes: [
          { name: 'Light', modeId: 'base' },
          { name: 'Dark', modeId: 'night' },
        ],
      },
    },
    variables: {
      gap,
      shadow: {
        ...gap,
        id: 's',
        name: 'alias',
        variableCollectionId: 'alt',
        valuesByMode: {
          base: { type: 'VARIABLE_ALIAS', id: 'g' },
          night: { type: 'VARIABLE_ALIAS', id: 'g' },
        },
      },
      font: {
        ...gap,
        id: 'font',
        name: 'family',
        resolvedType: 'STRING',
        scopes: ['FONT_FAMILY'],
        valuesByMode: { l: 'Inter', d: 'Georgia' },
      },
      count: { ...gap, id: 'n', name: 'count', scopes: [] },
    },
  };
  const result = fromFigmaVariables(input);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.files.variables.alias, { $type: 'dimension', $value: '{gap}' });
  assert.deepEqual(result.themes.dark.family, { $type: 'fontFamily', $value: 'Georgia' });
  assert.deepEqual(result.themes.dark.count, { $type: 'number', $value: 16 });
  assert.deepEqual(result.themes.dark.gap, { $type: 'dimension', $value: px(16) });
});

it('rejects duplicate Figma ids and warns about incomplete variables and names', () => {
  assert.deepEqual(fromFigmaVariables({}), { files: {}, themes: {}, warnings: [] });
  const result = fromFigmaVariables({ variables: { gap, bad: null, named: { id: 'b' } } });
  assert.deepEqual(result.warnings, [
    'gap: collection not found, skipped',
    'Variable: invalid variable, skipped',
    'b: invalid variable, skipped',
  ]);
  assert.throws(
    () =>
      fromFigmaVariables({
        variableCollections: { c: collection },
        variables: { gap, other: { ...gap, name: 'other' } },
      }),
    /Duplicate variable ID g/
  );
  const modes = [
    { modeId: '!', name: '' },
    { modeId: 'd', name: '!' },
  ];
  const output = fromFigmaVariables({
    variableCollections: { c: { ...collection, defaultModeId: '!', modes } },
    variables: { gap: { ...gap, valuesByMode: { '!': 2, d: 4 } } },
  });
  assert.deepEqual(Object.keys(output.themes), ['mode', 'd']);
});

it('checks ids, values and modes before comparing a local Figma export', async () => {
  const model = await modelFrom({
    'tokens/base.json': { gap: { $type: 'dimension', $value: px(8) } },
  });
  const source = { variableCollections: { c: collection }, variables: { gap } };
  assert.throws(() => compareVariables({}, model), /Expected variables/);
  for (const ancestor of [
    {},
    { variables: { gap, other: gap } },
    { variables: { broken: { id: 'id' } } },
  ])
    assert.throws(() => compareVariables(source, model, {}, [], ancestor), /Invalid original/);
  for (const modes of [
    null,
    [{}],
    [{ modeId: '1', name: 2 }],
    [collection.modes[0], collection.modes[0]],
  ])
    assert.throws(
      () =>
        compareVariables(
          { ...source, variableCollections: { c: { ...collection, modes } } },
          model
        ),
      /Invalid Figma modes/
    );
  for (const bad of [
    null,
    { ...gap, name: '' },
    { ...gap, id: '' },
    { ...gap, valuesByMode: [] },
    gap,
  ])
    assert.throws(
      () => compareVariables({ ...source, variables: { gap, bad } }, model),
      /Missing or duplicate/
    );
  assert.deepEqual(
    compareVariables(source, model).rows.map((r) => r.status),
    ['missing-theme', 'missing-theme']
  );
  const conflict = compareVariables(
    {
      ...source,
      variableCollections: {
        c: { ...collection, modes: [collection.modes[0], { name: 'LIGHT!', modeId: 'b' }] },
      },
    },
    model
  );
  assert.ok(conflict.rows.every((r) => r.status === 'ambiguous'));
  assert.throws(() => compareVariables(source, model, {}, ['g']), /Resolve missing/);
});

it('compares typed Figma values across themes without converting unsupported or ambiguous values', async () => {
  const model = await modelFrom(
    {
      'tokens/base.json': {
        gap: { $type: 'dimension', $value: px(8) },
        rem: { $type: 'dimension', $value: { value: 1, unit: 'rem' } },
        font: { $type: 'fontFamily', $value: 'Inter' },
        stack: { $type: 'fontFamily', $value: ['A', 'B'] },
        n: { $type: 'number', $value: 2 },
        ink: { $type: 'color', $value: srgb(1, 0, 0) },
        paper: { $type: 'color', $value: '#ffffff' },
        alias: { $type: 'number', $value: '{n}' },
      },
      'dark.json': { gap: { $type: 'dimension', $value: px(12) } },
    },
    { themes: { light: [], dark: ['dark.json'] } }
  );
  const variables = Object.fromEntries(
    ['gap', 'rem', 'font', 'stack', 'n', 'ink', 'paper', 'alias', 'missing', 'other', 'bool'].map(
      (id) => [
        id,
        {
          ...gap,
          id,
          name: id,
          scopes: ['GAP'],
          valuesByMode: { l: 1 },
        },
      ]
    )
  );
  const font = { resolvedType: 'STRING', scopes: ['FONT_FAMILY'] };
  const source = {
    variableCollections: { c: { ...collection, modes: [collection.modes[0]] } },
    variables: {
      ...variables,
      other: { ...variables.other, variableCollectionId: 'absent' },
      bool: { ...variables.bool, resolvedType: 'BOOLEAN' },
      font: { ...variables.font, ...font },
      stack: { ...variables.stack, ...font },
      ink: {
        ...variables.ink,
        resolvedType: 'COLOR',
        valuesByMode: { l: { r: 0.999999, g: 0, b: 0 } },
      },
      paper: {
        ...variables.paper,
        resolvedType: 'COLOR',
        valuesByMode: { l: { r: 1, g: 1, b: 1 } },
      },
      n: { ...variables.n, scopes: [] },
      alias: { ...variables.alias, scopes: [] },
    },
  };
  const result = compareVariables({ meta: source }, model, { obsolete: 'old' }, ['font', 'alias']);
  assert.deepEqual(
    result.rows.map((r) => r.status),
    [
      'ambiguous',
      'unsupported',
      'different',
      'unsupported',
      'different',
      'same',
      'same',
      'different',
      'missing-token',
      'missing-collection',
      'missing-token',
    ]
  );
  assert.deepEqual(result.missingIds, ['obsolete']);
  assert.deepEqual(source.variables.alias.valuesByMode, { l: 1 });
  assert.partialDeepStrictEqual(result.copy, {
    meta: {
      variables: {
        alias: { valuesByMode: { l: { type: 'VARIABLE_ALIAS', id: 'n' } } },
        font: { valuesByMode: { l: 'Inter' } },
      },
    },
  });
  for (const [resolvedType, status] of [
    ['BOOLEAN', 'unsupported'],
    ['COLOR', 'type-mismatch'],
  ]) {
    const only = { ...source, variables: { gap: { ...gap, resolvedType } } };
    assert.equal(compareVariables(only, model).rows[0].status, status);
  }
  assert.equal(
    compareVariables({ ...source, variables: { alias: source.variables.alias } }, model).rows[0]
      .status,
    'unsupported'
  );
});

it('proposes only valid changed aliases and blocks a cycle across three-way edits', async () => {
  const model = await modelFrom({
    'tokens/base.json': {
      gap: { $type: 'dimension', $value: px(8) },
      pad: { $type: 'dimension', $value: px(6) },
    },
  });
  const variableCollections = { c: { ...collection, modes: [collection.modes[0]] } };
  const pad = { ...gap, id: 'p', name: 'pad', valuesByMode: { l: 6 } };
  const prior = { variableCollections, variables: { gap, pad } };
  const link = { ...gap, valuesByMode: { l: { type: 'VARIABLE_ALIAS', id: 'p' } } };
  const source = { variableCollections, variables: { gap: link, pad } };
  const { projectProposals } = compareVariables(source, model, {}, [], { meta: prior });
  assert.deepEqual(
    projectProposals.map((p) => p.token),
    [{ $type: 'dimension', $value: '{pad}' }]
  );
  for (const id of ['g', 'absent']) {
    const bad = {
      ...source,
      variables: { pad, gap: { ...gap, valuesByMode: { l: { type: 'VARIABLE_ALIAS', id } } } },
    };
    assert.deepEqual(compareVariables(bad, model, {}, [], prior).projectProposals, []);
  }
  const cycle = {
    ...source,
    variables: {
      gap: link,
      pad: { ...pad, valuesByMode: { l: { type: 'VARIABLE_ALIAS', id: 'g' } } },
    },
  };
  assert.throws(() => compareVariables(cycle, model, {}, [], prior), /Circular Figma alias/);
});

it('refuses partial Figma alias updates when the target mode is missing or ambiguous', async () => {
  const model = await modelFrom({
    'tokens/base.json': {
      pad: { $type: 'dimension', $value: px(6) },
      gap: { $type: 'dimension', $value: '{pad}' },
    },
  });
  const target = { ...gap, id: 'p', name: 'pad', variableCollectionId: 'other' };
  const source = {
    variableCollections: {
      c: { ...collection, modes: [collection.modes[0]] },
      other: {
        ...collection,
        defaultModeId: 'fallback',
        modes: [{ name: 'Any', modeId: 'fallback' }],
      },
    },
    variables: { gap, target },
  };
  assert.throws(() => compareVariables(source, model, {}, ['g']), /Missing Figma value for p/);
  source.variableCollections.other.modes = [
    { name: 'Light', modeId: 'a' },
    { name: 'LIGHT', modeId: 'b' },
  ];
  assert.throws(() => compareVariables(source, model, {}, ['g']), /Ambiguous Figma mode/);
  source.variableCollections.other.modes = [];
  assert.throws(() => compareVariables(source, model, {}, ['g']), /Invalid Figma alias/);
});

it('preserves alpha and color spaces while importing CSS and keeps malformed expressions intact', () => {
  const {
    bases: [base],
    themes,
    warnings,
  } = fromCss([
    `:root{
    --red:#ff000080;--h:hsl(180, 50%, 20%, .3);--lab:lab(50% 20% 10% / 25%);--ch:lch(80% 10% 1turn / .2);
    --bad:lab(1 2 3 / .5 / .1);--pair:hsl(20 30%);--alpha:oklch(0.7 .1 40 / x);--component:lab(2 x 4);
  } [data-theme="dark"] {--h:hsl(180, 50%, 20%, .3);} .a,.b,.c,.d,.e,.f {--ignore:0;} /* unfinished`,
  ]);
  assert.partialDeepStrictEqual(base, {
    red: { $value: { alpha: 0.502 } },
    h: { $value: { alpha: 0.3 } },
    lab: { $value: { components: [50, 25, 12.5], alpha: 0.25 } },
    ch: { $value: { components: [80, 15, 360], alpha: 0.2 } },
  });
  assert.deepEqual(base.bad, { $value: 'lab(1 2 3 / .5 / .1)' });
  assert.deepEqual(base.pair, { $value: 'hsl(20 30%)' });
  assert.deepEqual(base.alpha, { $value: 'oklch(0.7 .1 40 / x)' });
  assert.deepEqual(base.component, { $value: 'lab(2 x 4)' });
  assert.deepEqual(themes, {});
  assert.equal(warnings.length, 1);
});

it('converts only unambiguous Studio typography and complete shadow layers', () => {
  const layer = { x: 1, y: 2, color: '#000', type: 'innerShadow' };
  const {
    sets: { tokens },
    warnings,
  } = fromTokensStudio({
    title: { type: 'typography', value: { fontSize: '16px', lineHeight: '24px' } },
    ratio: { type: 'lineHeights', value: 1.75 },
    shadow: { type: 'boxShadow', value: [layer, { ...layer, type: 'dropShadow' }] },
    single: { type: 'boxShadow', value: layer },
    wrong: { type: 'typography', value: { fontSize: '16px', lineHeight: '1rem' } },
    duplicate: { type: 'typography', value: { fontFamily: 'A', fontFamilies: 'B' } },
    weight: { type: 'fontWeights', value: 'unknown' },
    opacity: { type: 'opacity', value: '' },
    broken: { type: 'boxShadow', value: [layer, null] },
    offset: { type: 'boxShadow', value: { ...layer, x: 'calc(1px)' } },
    border: { type: 'border', value: { width: '?', color: 42 } },
    empty: { foo: 'ignored' },
    compatible: { $type: 'number', $value: 5 },
  });
  assert.partialDeepStrictEqual(tokens, {
    title: { $value: { lineHeight: 1.5 } },
    ratio: { $value: 1.75 },
    shadow: { $value: [{ inset: true }, { offsetX: px(1) }] },
    single: { $value: { inset: true } },
    compatible: { $value: 5 },
  });
  assert.deepEqual(Object.keys(tokens), ['title', 'ratio', 'shadow', 'single', 'compatible']);
  assert.equal(warnings.length, 7);
  assert.match(warnings.join('\n'), /duplicate field fontFamily/);
});
