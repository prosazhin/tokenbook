import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { contextFiles } from '../src/core/context.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { modelTokens } from '../src/core/tree.ts';
import { codeNames } from '../src/core/usage.ts';
import { modelFrom, px, resolvedConfig, srgb } from './helpers.ts';

const token = { id: 'color.text.primary', path: ['color', 'text', 'primary'], type: 'color' };

describe('code names', () => {
  it('fills {path}, {name} and {id}', () => {
    assert.deepEqual(
      codeNames(token, [
        { label: 'SCSS', template: '${path}' },
        { label: 'Tailwind', template: 'text-{name}' },
        { label: 'JS', template: "tokens['{id}']" },
      ]),
      [
        { label: 'SCSS', name: '$color-text-primary' },
        { label: 'Tailwind', name: 'text-text-primary' },
        { label: 'JS', name: "tokens['color.text.primary']" },
      ]
    );
  });

  it('uses the first matching template per label, by id prefix and type', () => {
    const templates = [
      { label: 'Tailwind', template: 'text-{name}', tokens: ['color.text'] },
      { label: 'Tailwind', template: 'bg-{name}', tokens: ['color'] },
      { label: 'Tailwind', template: 'p-{name}', types: ['dimension'] },
    ];
    assert.deepEqual(codeNames(token, templates), [
      { label: 'Tailwind', name: 'text-text-primary' },
    ]);
    assert.deepEqual(
      codeNames({ id: 'color.bg', path: ['color', 'bg'], type: 'color' }, templates),
      [{ label: 'Tailwind', name: 'bg-bg' }]
    );
    // `color.textual` — не группа `color.text`.
    assert.equal(
      codeNames({ id: 'color.textual', path: ['color', 'textual'], type: 'color' }, templates)[0]
        .name,
      'bg-textual'
    );
    assert.deepEqual(codeNames({ id: 'gap', path: ['gap'], type: 'number' }, templates), []);
  });

  it('adds names to the model and the context', async () => {
    const model = await modelFrom(
      {
        'tokens/a.json': {
          color: { $type: 'color', red: { $value: { ...srgb(1, 0, 0), hex: '#ff0000' } } },
          space: { $type: 'dimension', 4: { $value: px(4) } },
        },
      },
      { code: [{ label: 'Tailwind', template: 'bg-{name}', tokens: ['color'] }] }
    );
    const [red, space] = modelTokens(model).map((item) => item.token);
    assert.deepEqual(red.code, [{ label: 'Tailwind', name: 'bg-red' }]);
    assert.deepEqual(space.code, []);
    const files = contextFiles(model);
    assert.match(
      files['tokens.md'],
      /## Names in code\n\n- Tailwind: `bg-\{name\}`, e\.g\. `bg-red` — for color/
    );
    const json = JSON.parse(files['tokens.json']);
    assert.deepEqual(json.tokens[0].code, { Tailwind: 'bg-red' });
    assert.equal(json.tokens[1].code, undefined);
  });

  it('checks templates in the config', async () => {
    const config = await resolvedConfig(
      { 'tokens/a.json': { size: { $type: 'number', 1: { $value: 1 } } } },
      {
        code: [
          { label: 'A', template: 'x-{name}', tokens: ['size', 'colour'] },
          { label: 'B', template: 'static' },
        ],
      }
    );
    const report = await checkTokens(config);
    assert.deepEqual(
      report.errors.map((issue) => `${issue.code}:${issue.token}`),
      ['unknown-config-token:colour']
    );
    assert.deepEqual(
      report.warnings.map((issue) => issue.code),
      ['static-code-template']
    );
  });

  it('matches real pbstyles names', async () => {
    const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
    const names = Object.fromEntries(
      modelTokens(model).map(({ token }) => [
        token.id,
        Object.fromEntries(token.code.map((item) => [item.label, item.name])),
      ])
    );
    assert.deepEqual(names['color.primary.300'], {
      SCSS: '$color-primary-300',
      LESS: '@color-primary-300',
      Tailwind: 'bg-primary-300',
    });
    assert.deepEqual(names['font.h32'], {
      SCSS: '@include h32',
      LESS: '.h32()',
      Tailwind: 'text-h32',
    });
    assert.equal(names['color.text.primary'].Tailwind, 'text-text-primary');
    assert.equal(names['rounded.12'].Tailwind, 'rounded-12');
    assert.equal(names['size.16'].Tailwind, undefined);
  });
});
