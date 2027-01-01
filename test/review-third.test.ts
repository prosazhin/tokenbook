import assert from 'node:assert/strict';
import { codeNames } from '../src/core/usage.ts';
import {
  colorAlpha,
  formatColor,
  formatStrokeStyle,
  formatTransition,
} from '../src/core/format.ts';
import { formatColor as swatch } from '../src/core/color-format.ts';
import { formatDiffMarkdown, type TokenDiff } from '../src/core/diff.ts';
import { handleMcpMessage } from '../src/core/mcp.ts';
import { it } from 'node:test';
import { modelFrom, px } from './helpers.ts';
import { parseColor } from '../src/core/contrast.ts';
import { parseInput, valueInput } from '../src/core/token-input.ts';
import { renderPage } from '../src/ui/markdown.ts';
import { replaceReferences, setHeadingLevel } from '../src/core/rules.ts';
import { searchIndex, searchTokens } from '../src/core/search.ts';
import { toPx } from '../src/core/nearest.ts';

it('keeps literal heading suffixes and leading code indentation', async () => {
  const model = await modelFrom({
    'tokens/base.json': { gap: { $type: 'number', $value: 1 } },
    'pages/a.md': '# C#\n\n    {gap}\n',
    'pages/b.md': '    # Example\n',
    'rules/gap.md': '\n    {gap}\n',
  });
  assert.equal(model.pages[0].title, 'C#');
  assert.equal(model.pages[0].markdown, '    {gap}');
  assert.equal(model.pages[1].title, 'b');
  assert.equal(model.rules.gap, '    {gap}');
  assert.match(renderPage(model.pages[0].markdown, model, ''), /<pre><code>\{gap\}/);
});
it('leaves escaped, indented and multiline code references intact', () => {
  for (const literal of [
    '\\{gap}',
    '    {gap}',
    '\t{gap}',
    '`line\n{gap}`',
    '``line\n{gap} `end``',
  ]) {
    assert.equal(
      replaceReferences(literal + '\n\n{gap}', () => 'X'),
      literal + '\n\nX'
    );
  }
  assert.equal(setHeadingLevel('  # Title\n   ## Child', 3), '  ### Title\n   #### Child');
});
it('links tokens containing unmatched parentheses', async () => {
  const model = await modelFrom({ 'tokens/a.json': { 'a)': { $type: 'number', $value: 1 } } });
  assert.match(renderPage('{a)}', model, ''), /href="\/tokens\?token=a%29"/);
});
it('shows missing themes and escapes cells in diff tables', () => {
  const diff: TokenDiff = {
    format: 1,
    from: { title: 'a', count: 0 },
    to: { title: 'b', count: 2 },
    changed: [],
    removed: [],
    added: [
      { id: 'a|b', cssVar: '--a|b', type: 'number', values: { light: { css: '1' } } },
      { id: 'c', cssVar: '--c', type: 'number', values: { constructor: { css: '2', ref: 'x|y' } } },
    ],
  };
  const text = formatDiffMarkdown(diff);
  assert.match(text, /CSS variable \| light \| constructor/);
  assert.ok(text.includes('a\\|b | `--a\\|b` | `1` | —'));
  assert.ok(text.includes('— | `2` ← x\\|y'));
  diff.added[1].values.other = { css: '3' };
  assert.doesNotThrow(() => formatDiffMarkdown(diff));
});

const sample = await modelFrom(
  {
    'tokens/a.json': {
      space: { $type: 'dimension', gap: { $value: px(14) }, small: { $value: px(2) } },
      font: { body: { $type: 'typography', $value: { fontSize: px(14) } } },
    },
    'themes/light.json': {},
    'themes/dark.json': {
      space: { gap: { $value: px(4) } },
      font: { body: { $value: { fontSize: px(16), letterSpacing: px(1) } } },
    },
    'rules/index.md': 'All',
    'rules/space.md': 'Space',
  },
  {
    themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] },
    sections: [
      { id: 'one', tokens: ['space'] },
      { id: 'two', tokens: ['space'] },
      { id: 'type', tokens: ['font'] },
    ],
    code: [{ label: 'Utility', template: 'p-{name}', tokens: ['space'] }],
  }
);
const index = searchIndex(sample);
it('searches pasted var expressions with fallbacks', () =>
  assert.equal(searchTokens(index, 'var( --space-gap, 8px )')[0]?.id, 'space.gap'));
it('prefers the exact theme value', () =>
  assert.equal(searchTokens(index, '4px').find((t) => t.id === 'space.gap')?.matchedValue, '4px'));
it('indexes variables from typography overrides', () =>
  assert.equal(searchTokens(index, '--font-body-letter-spacing')[0]?.id, 'font.body'));
it('preserves literal dollars in code templates', () =>
  assert.equal(
    codeNames({ id: 'c.a$&', path: ['c', 'a$&'], type: 'color' }, [
      { label: 'x', template: '{path}:{name}:{id}' },
    ])[0].name,
    'c-a$&:a$&:c.a$&'
  ));
it('compares valid CSS dimensions with signs, exponents and mixed case units', () => {
  assert.equal(toPx('+1.5REM'), 24);
  assert.equal(toPx('1e1PX'), 10);
  assert.equal(toPx('1e500px'), null);
});
for (const [name, args, expected] of [
  ['find_tokens', { query: 'p-gap' }, { value: '14px' }],
  ['find_tokens', { query: '0.25rem' }, { id: 'space.gap', value: '4px' }],
  ['list_tokens', { section: 'two' }, { items: [{ section: 'two' }, { section: 'two' }] }],
  ['list_tokens', { offset: 0.9, limit: 1.9 }, { offset: 0, items: [{ id: 'space.gap' }] }],
  ['list_rules', { section: 'two' }, [{ key: 'index' }, { key: 'space' }]],
  [
    'get_token',
    { id: 'font.body' },
    {
      values: {
        light: { usage: 'font-size: var(--font-body-font-size);' },
        dark: {
          usage:
            'font-size: var(--font-body-font-size);\nletter-spacing: var(--font-body-letter-spacing);',
        },
      },
    },
  ],
] as const) {
  it(`MCP ${name} ${JSON.stringify(args)}`, async () => {
    const response = (await handleMcpMessage(async () => sample, {
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    })) as { result: { content: { text: string }[] } };
    const result = JSON.parse(response.result.content[0].text);
    assert.partialDeepStrictEqual(name === 'find_tokens' ? result[0] : result, expected);
    if (name === 'list_tokens' && 'limit' in args) assert.equal(result.items.length, 1);
  });
}

it('round trips family arrays starting with JSON or alias syntax', () => {
  for (const families of [['[Demo]', 'Arial'], ['{font.body}']])
    assert.deepEqual(
      parseInput('fontFamily', valueInput('fontFamily', families).text, families),
      families
    );
});
it('keeps precise components when the displayed hex has not changed', () => {
  const raw = { colorSpace: 'srgb', components: [0.5, 0, 0], hex: '#800000', alpha: 1 };
  assert.deepEqual(parseInput('color', valueInput('color', raw).text, raw), raw);
});
it('reads back a small dimension in exponential notation', () => {
  const raw = px(1e-7);
  assert.deepEqual(parseInput('dimension', valueInput('dimension', raw).text, raw), raw);
});
it('shows actual swatch opacity for hex, rgba and percentages', () => {
  assert.equal(colorAlpha('#0008'), 8 / 15);
  assert.equal(colorAlpha('rgba(1,2,3,0.2)'), 0.2);
  assert.equal(colorAlpha('lab(50 0 0/25%)'), 0.25);
});
it('preserves all alpha bytes through RGB and HSL', () => {
  for (let byte = 0; byte <= 255; byte++) {
    const hex = '#000000' + byte.toString(16).padStart(2, '0');
    for (const format of ['rgb', 'hsl'] as const)
      assert.equal(Math.round(parseColor(swatch(hex, format))![3] * 255), byte);
  }
});
it('keeps HSL channels in gamut and handles numeric percentages', () => {
  assert.deepEqual(parseColor('hsl(0 150% 50%)'), [255, 0, 0, 1]);
  assert.deepEqual(parseColor('hsl(0 100 50)'), [255, 0, 0, 1]);
});
it('rejects broken channel separators before contrast calculation', () => {
  for (const css of [
    'hsl(0,,100%,50%)',
    'hsl(0, 100%, 50% / 50%)',
    'oklab(0.5,0,0)',
    'color(srgb,1,0,0)',
  ])
    assert.equal(parseColor(css), null);
});
it('renders malformed colors without throwing or producing NaN', () => {
  for (const value of [
    { components: {} },
    { components: [1, 0, 0], hex: 123 },
    { colorSpace: 'lab', components: [null, 1, 1] },
    { colorSpace: 'constructor', components: [0, 0, 0] },
  ])
    assert.doesNotMatch(formatColor(value), /NaN/);
});
it('renders an empty dash pattern as a solid line', () =>
  assert.equal(formatStrokeStyle({ dashArray: [], lineCap: 'round' }), 'solid'));
it('keeps a delay in the second time slot when duration is absent', () =>
  assert.equal(formatTransition({ delay: { value: 120, unit: 'ms' } }), '0ms 120ms'));
