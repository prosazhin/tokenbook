import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { normalizeTokens } from '../src/core/normalize.ts';
import { modelTokens } from '../src/core/tree.ts';
import { modelFrom, resolvedConfig } from './helpers.ts';

const ids = async (files: Record<string, unknown>, config = {}) =>
  modelTokens(await modelFrom(files, config)).map(({ token }) => token.id);

describe('foreign token files', () => {
  it('reads Style Dictionary files: value, type and comment', async () => {
    const files = {
      'tokens/a.json': {
        color: {
          brand: { primary: { value: '#2563eb', type: 'color', comment: 'Main color' } },
          text: { value: '{color.brand.primary.value}' },
        },
        size: { base: { value: '16px', type: 'dimension' } },
      },
    };
    const model = await modelFrom(files);
    const byId = Object.fromEntries(modelTokens(model).map(({ token }) => [token.id, token]));
    assert.equal(byId['color.brand.primary'].modes.default.css, '#2563eb');
    assert.equal(byId['color.brand.primary'].description, 'Main color');
    assert.equal(byId['size.base'].modes.default.css, '16px');
    // Цвет стал объектом DTCG: аудит и контраст с ним работают.
    assert.equal(typeof byId['color.brand.primary'].modes.default.value, 'object');
  });

  it('turns hex colors and px/rem sizes in DTCG files into DTCG values', () => {
    const tree = normalizeTokens({
      $type: 'color',
      a: { $value: '#fff' },
      b: { $value: '#11223380' },
      c: { $type: 'dimension', $value: '1.5rem' },
      d: { $value: '{a}' },
    });
    assert.deepEqual(tree.a, {
      $value: { colorSpace: 'srgb', components: [1, 1, 1], hex: '#ffffff' },
    });
    assert.deepEqual((tree.b as { $value: { alpha: number } }).$value.alpha, 0.502);
    assert.deepEqual((tree.c as { $value: unknown }).$value, { value: 1.5, unit: 'rem' });
    assert.deepEqual(tree.d, { $value: '{a}' });
    // Нечего менять — то же дерево, без копии.
    const plain = { a: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 0] } } };
    assert.equal(normalizeTokens(plain), plain);
  });

  it('keeps a group token ($root) next to the tokens of its group', async () => {
    const list = await ids({
      'tokens/a.json': {
        color: {
          $type: 'color',
          text: {
            $root: { $value: '#111111' },
            subtle: { $value: '#666666' },
          },
        },
      },
    });
    assert.deepEqual(list, ['color.text', 'color.text.subtle']);
    const model = await modelFrom({
      'tokens/a.json': { color: { $type: 'color', text: { $root: { $value: '#111111' } } } },
    });
    assert.equal(modelTokens(model)[0].token.cssVar, '--color-text');
  });

  it('splits flat names by nameSeparator and rewrites references', async () => {
    const files = {
      'tokens/a.json': {
        'button-primary-bg': { $type: 'color', $value: '#2563eb' },
        'button-primary-hover': { $type: 'color', $value: '{button-primary-bg}' },
        'button-primary-active': { $ref: '#/button-primary-bg/$value' },
      },
    };
    const config = { nameSeparator: '-' };
    assert.deepEqual(await ids(files, config), [
      'button.primary.bg',
      'button.primary.hover',
      'button.primary.active',
    ]);
    const model = await modelFrom(files, config);
    const hover = modelTokens(model).find(({ token }) => token.id === 'button.primary.hover')!;
    assert.equal(hover.token.cssVar, '--button-primary-hover');
    assert.equal(hover.token.modes.default.css, '#2563eb');
    assert.equal(
      modelTokens(model).find(({ token }) => token.id === 'button.primary.active')?.token.modes
        .default.css,
      '#2563eb'
    );
    assert.equal((await checkTokens(await resolvedConfig(files, config))).errors.length, 0);
    // Без ключа токены остаются плоскими.
    assert.deepEqual(await ids(files), [
      'button-primary-bg',
      'button-primary-hover',
      'button-primary-active',
    ]);
  });

  it('keeps a flat token that also becomes a group and preserves its pointers', async () => {
    const entries = [
      ['button-gap', { $type: 'dimension', $value: '8px' }],
      ['button-gap-small', { $type: 'dimension', $value: '4px' }],
      ['layout-gap', { $ref: '#/button-gap' }],
      ['layout-value', { $type: 'number', $ref: '#/button-gap/$value/value' }],
    ];
    for (const definitions of [entries, [...entries].reverse()]) {
      const model = await modelFrom(
        { 'tokens/a.json': Object.fromEntries(definitions) },
        { nameSeparator: '-' }
      );
      assert.deepEqual(
        Object.fromEntries(
          modelTokens(model).map(({ token }) => [token.id, token.modes.default.css])
        ),
        {
          'button.gap': '8px',
          'button.gap.small': '4px',
          'layout.gap': '8px',
          'layout.value': '8',
        }
      );
    }
  });

  it('splits a wrapper group (core, semantic) into sections', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        core: {
          color: { $type: 'color', blue: { $value: '#0000ff' }, red: { $value: '#ff0000' } },
          spacing: {
            $type: 'dimension',
            s: { $value: { value: 4, unit: 'px' } },
            m: { $value: { value: 8, unit: 'px' } },
          },
        },
        radius: { $type: 'dimension', s: { $value: { value: 2, unit: 'px' } } },
      },
    });
    const sections = model.sections.map((section) => [section.id, section.view]);
    assert.deepEqual(sections, [
      ['core-color', 'color'],
      ['core-spacing', 'scale'],
      ['radius', 'radius'],
    ]);
    assert.equal(model.sections[0].title.length > 0, true);
  });
});

describe('normalization edge cases', () => {
  it('inherits legacy group types and trims colors', () => {
    assert.deepEqual(normalizeTokens({ sizes: { type: 'dimension', gap: { value: '4px' } } }), {
      sizes: { $type: 'dimension', gap: { $value: { value: 4, unit: 'px' } } },
    });
    assert.deepEqual(
      normalizeTokens({ a: { $value: ' #fff ' } }),
      normalizeTokens({ a: { $value: '#fff' } })
    );
  });
  it('splits references consistently without rewriting prose or extensions', () => {
    const data = {
      $description: 'Use {a--b}',
      $extensions: { vendor: '{a--b}' },
      $value: '{a--b}',
    };
    const tree = normalizeTokens({ 'a--b': { $value: 1 }, alias: data }, { nameSeparator: '-' });
    assert.deepEqual(tree.alias, { ...data, $value: '{a.b}' });
  });
  it('reports lost names and collisions instead of overwriting tokens', () => {
    assert.throws(
      () => normalizeTokens({ '---': { $value: 1 } }, { nameSeparator: '-' }),
      /Empty token/
    );
    assert.throws(
      () =>
        normalizeTokens({ 'a-b': { $value: 1 }, a: { b: { $value: 2 } } }, { nameSeparator: '-' }),
      /Duplicate token/
    );
  });
});
