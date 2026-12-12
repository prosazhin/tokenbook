import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fixture, modelFrom, px, resolvedConfig } from './helpers.ts';
import { generateFile } from '../src/core/css.ts';
import { tokensJsonData } from '../src/core/context.ts';
import { checkTokens } from '../src/core/check.ts';
import { normalizeTokens } from '../src/core/normalize.ts';
import { fromFigmaVariables } from '../src/core/figma-variables.ts';
import { figmaFileKey } from '../src/core/import.ts';
import { fromTokensStudio } from '../src/core/tokens-studio.ts';
import { handleMcpMessage } from '../src/core/mcp.ts';
import { searchIndex, searchTokens, nearTokens } from '../src/core/search.ts';
import { readSettings, writeSettings } from '../src/core/settings.ts';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';

it('keeps the base type and generates declarations for the type in each mode', async () => {
  const model = await modelFrom(
    {
      'tokens/a.json': {
        body: { $type: 'typography', $description: 'Base', $value: { fontSize: px(12) } },
        gap: { $type: 'dimension', $value: px(8) },
      },
      'light.json': {},
      'dark.json': {
        body: { $type: 'number', $value: 5, $description: 'Dark' },
        gap: { $type: 'typography', $value: { fontSize: px(14) } },
      },
    },
    { themes: { light: ['light.json'], dark: ['dark.json'] } }
  );
  const body = tokensJsonData(model).tokens.find((t) => t.id === 'body')!;
  assert.equal(body.type, 'typography');
  assert.equal(body.description, 'Dark');
  assert.partialDeepStrictEqual(body.values.dark, { type: 'number', usage: 'var(--body)' });
  const css = generateFile(model, 'css');
  assert.match(css, /--body-font-size: 12px;/);
  assert.match(css, /--gap-font-size: 14px;/);
  assert.match(generateFile(model, 'swift'), /let gap: CGFloat = 8/);
  for (const format of ['scss', 'less'] as const) {
    const text = generateFile(model, format);
    assert.match(text, /var\(--body\)/);
    assert.match(text, /var\(--gap-font-size\)/);
  }
});
it('reports two fields that produce the same CSS variable on a single token', async () => {
  const report = await checkTokens(
    await resolvedConfig({
      'tokens/base.json': {
        body: { $type: 'typography', $value: { fontSize: px(12), 'font-size': '16px' } },
      },
    })
  );
  assert.ok(
    report.errors.some(
      (e) => e.code === 'duplicate-css-var' && e.message.includes('--body-font-size')
    )
  );
});

it('leaves literal text inside values alone when normalizing references', () => {
  assert.deepEqual(
    normalizeTokens(
      { font: { $type: 'fontFamily', $value: 'Studio {type-face}' } },
      { nameSeparator: '-' }
    ).font,
    { $type: 'fontFamily', $value: 'Studio {type-face}' }
  );
  assert.deepEqual(
    normalizeTokens({ font: { type: 'fontFamily', value: 'Studio {brand.value}' } }).font,
    { $type: 'fontFamily', $value: 'Studio {brand.value}' }
  );
});
it('does not turn a split token name into metadata', () => {
  for (const key of ['size-$value', 'size-$type', 'size-$root'])
    assert.throws(
      () => normalizeTokens({ [key]: { $value: 1 } }, { nameSeparator: '-' }),
      /reserved/i
    );
});
it('retains a typed legacy child called value under a typed group', () => {
  assert.deepEqual(
    normalizeTokens({ space: { type: 'dimension', value: { type: 'dimension', value: '4px' } } }),
    { space: { $type: 'dimension', value: { $type: 'dimension', $value: px(4) } } }
  );
});
it('normalizes signed shorthand units consistently without storing Infinity', () => {
  const huge = '9'.repeat(320) + 'px';
  const result = normalizeTokens({
    gap: { $type: 'dimension', $value: '+1e1PX' },
    early: { $type: 'duration', $value: '-20ms' },
    bad: { $type: 'dimension', $value: huge },
  });
  assert.partialDeepStrictEqual(result, {
    gap: { $value: px(10) },
    early: { $value: { value: -20, unit: 'ms' } },
    bad: { $value: huge },
  });
});

it('reads complete Figma URLs without extracting partial keys from other text', () => {
  for (const bad of [
    'https://notfigma.com/design/abc',
    'https://figma.com/design/abc.xyz',
    'see figma.com/file/abc',
  ])
    assert.throws(() => figmaFileKey(bad));
  assert.equal(figmaFileKey('figma.com/design/abc?node-id=1'), 'abc');
});
const collection = {
  id: 'c',
  name: 'Base',
  defaultModeId: 'a',
  modes: [
    { modeId: 'a', name: 'Light' },
    { modeId: 'b', name: 'Dark' },
  ],
};
const source = { variableCollectionId: 'c', resolvedType: 'FLOAT' };
it('checks Figma references against usable values and cycles per mode', () => {
  const ref = { type: 'VARIABLE_ALIAS', id: 'a' };
  const result = fromFigmaVariables({
    variableCollections: { c: collection },
    variables: {
      a: {
        ...source,
        id: 'a',
        name: 'a',
        valuesByMode: { a: { type: 'VARIABLE_ALIAS', id: 'b' }, b: 5 },
      },
      b: { ...source, id: 'b', name: 'b', valuesByMode: { a: ref, b: ref } },
      broken: { ...source, id: 'broken', name: 'broken', valuesByMode: { a: 'oops', b: 7 } },
      alias: {
        ...source,
        id: 'alias',
        name: 'alias',
        valuesByMode: { a: { type: 'VARIABLE_ALIAS', id: 'broken' }, b: ref },
      },
    },
  });
  assert.deepEqual(result.files.base, {});
  assert.deepEqual(result.themes.light, {});
  assert.partialDeepStrictEqual(result.themes.dark, {
    a: { $value: 5 },
    b: { $value: '{a}' },
    alias: { $value: '{a}' },
  });
});
it('does not silently copy one Figma mode to a second mode with the same ID', () => {
  assert.throws(
    () =>
      fromFigmaVariables({
        variableCollections: {
          c: { ...collection, modes: [...collection.modes, { modeId: 'a', name: 'Copy' }] },
        },
        variables: { gap: { ...source, id: 'gap', name: 'gap', valuesByMode: { a: 4, b: 8 } } },
      }),
    /mode/i
  );
});
it('does not return invalid DTCG from Studio after conversion', () => {
  const { sets, warnings } = fromTokensStudio({
    bad: { type: 'border', value: { color: '#fff', width: 1, style: 'oops' } },
    font: { type: 'fontFamilies', value: ' ' },
    leading: { type: 'lineHeights', value: '9'.repeat(320) + '%' },
    shadow: { type: 'boxShadow', value: { color: '#fff', blur: -4 } },
  });
  assert.deepEqual(sets.tokens, {});
  assert.equal(warnings.length, 4);
});
it('writes accepted Studio typography fields under DTCG names', () => {
  const { sets } = fromTokensStudio({
    body: {
      type: 'typography',
      value: { fontSizes: '12', fontWeights: 'Bold', fontFamilies: 'Inter' },
    },
  });
  assert.deepEqual(sets.tokens.body, {
    $type: 'typography',
    $value: { fontSize: px(12), fontWeight: 'bold', fontFamily: 'Inter' },
  });
});

it('returns rules from every section that contains the requested token', async () => {
  const model = await modelFrom(
    {
      'tokens/base.json': { space: { gap: { $type: 'dimension', $value: px(4) } } },
      'rules/first.md': 'First',
      'rules/second.md': 'Second',
    },
    {
      sections: [
        { id: 'first', tokens: ['space'] },
        { id: 'second', tokens: ['space'] },
      ],
    }
  );
  const response = (await handleMcpMessage(async () => model, {
    id: 1,
    method: 'tools/call',
    params: { name: 'get_rules', arguments: { id: 'space.gap' } },
  })) as { result: { content: { text: string }[] } };
  assert.deepEqual(JSON.parse(response.result.content[0].text), [
    { key: 'first', markdown: 'First' },
    { key: 'second', markdown: 'Second' },
  ]);
});
it('does not render a nested group twice in one explicit section', async () => {
  const model = await modelFrom(
    {
      'tokens/base.json': {
        space: {
          small: { gap: { $type: 'dimension', $value: px(4) } },
          large: { $type: 'dimension', $value: px(16) },
        },
      },
    },
    { sections: [{ id: 'all', tokens: ['space.small', 'space', 'space'] }] }
  );
  assert.equal(model.sections[0].count, 2);
  assert.deepEqual(
    model.sections[0].groups.map((g) => g.id),
    ['space']
  );
});
it('prioritizes the literal id over the path shorthand', async () => {
  const index = searchIndex(
    await modelFrom({
      'tokens/base.json': {
        size: { Gap: { $type: 'number', $value: 1 } },
        'size-gap': { $type: 'number', $value: 2 },
      },
    })
  );
  assert.equal(searchTokens(index, 'size-gap')[0].id, 'size-gap');
});
it('does not split a multiline CSS value into different theme matches', async () => {
  const index = searchIndex(
    await modelFrom({ 'tokens/base.json': { label: { $value: 'first\nsecond' } } })
  );
  assert.equal(searchTokens(index, 'second')[0].value, 'first second');
});
it('does not interpret negative result limits as offsets from the end', async () => {
  const index = searchIndex(
    await modelFrom({
      'tokens/base.json': {
        space: { $type: 'dimension', a: { $value: px(1) }, b: { $value: px(2) } },
      },
    })
  );
  assert.deepEqual(searchTokens(index, 'space', -1), []);
  assert.deepEqual(nearTokens(index, '3px', -1)?.items, []);
});

for (const [name, extra] of [
  ['default theme surface', { themeSurface: { default: '#121212' } }],
  [
    'multiple paths for one format',
    {
      generate: [
        { format: 'css', path: 'a.css' },
        { format: 'css', path: 'b.css' },
      ],
    },
  ],
] as const)
  it('keeps ' + name + ' through unrelated settings edits', async () => {
    const file = join(
      await fixture({
        'tokenbook.config.json': { source: ['tokens.json'], ...extra },
        'tokens.json': { gap: { $type: 'number', $value: 4 } },
      }),
      'tokenbook.config.json'
    );
    await writeSettings(file, { ...(await readSettings(file)), title: 'Updated' });
    assert.partialDeepStrictEqual(JSON.parse(await readFile(file, 'utf8')), extra);
  });
