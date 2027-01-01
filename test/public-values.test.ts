import assert from 'node:assert/strict';
import { it } from 'node:test';
import * as api from '../src/index.ts';
import { androidFile, swiftFile } from '../src/core/native.ts';
import { modelFrom, px, srgb } from './helpers.ts';

it('keeps alpha when expanding short hex and editing a color as JSON', () => {
  const color = api.parseInput('color', '#0f08', undefined);
  assert.deepEqual(color, { ...srgb(0, 1, 0, 0.533), hex: '#00ff00' });
  const input = api.valueInput('color', color);
  assert.equal(input.json, true);
  assert.deepEqual(api.parseInput('color', input.text, color), color);
  const opaque = { ...srgb(0, 1, 0, 1), hex: '#00ff00' };
  assert.deepEqual(api.valueInput('color', opaque), { text: opaque.hex, json: false });
  assert.equal(api.parseInput('color', opaque.hex, opaque), opaque);
});

it('preserves units and aliases when switching between literal and referenced values', () => {
  assert.deepEqual(api.parseInput('dimension', '2', undefined), px(2));
  assert.deepEqual(api.parseInput('duration', '150', undefined), { value: 150, unit: 'ms' });
  assert.deepEqual(api.parseInput('duration', '.5', { value: 1, unit: 's' }), {
    value: 0.5,
    unit: 's',
  });
  assert.equal(api.parseInput('dimension', ' {gap} ', px(2)), '{gap}');
  assert.equal(api.parseInput('fontWeight', '600', 400), 600);
  assert.equal(api.parseInput('strokeStyle', 'solid', {}), 'solid');
  assert.throws(() => api.parseInput('dimension', '', undefined), { code: 'unreadable-value' });
  assert.throws(() => api.parseInput('number', '1e999', 0), /Expected a number/);
  assert.throws(() => api.parseInput('duration', '2px', undefined), /ms/);
});

it('round trips simple lists and preserves quotes and commas in family names', () => {
  const curve = [0, 0.1, 1, 1];
  assert.deepEqual(api.valueInput('cubicBezier', curve), { text: '0, 0.1, 1, 1', json: false });
  assert.throws(() => api.parseInput('cubicBezier', '0,,1,1', curve), /empty/);
  assert.deepEqual(api.valueInput('fontFamily', ['A', 'B']), { text: 'A, B', json: false });
  const list = api.parseInput('fontFamily', '"A, B", \'C\', serif', []);
  assert.deepEqual(list, ['A, B', 'C', 'serif']);
  assert.equal(api.valueInput('fontFamily', list).json, true);
  assert.throws(() => api.parseInput('fontFamily', '"A, B', []), /quotes/);
});

it('keeps the SVG stroke pattern even when CSS reduces the border to dots', () => {
  const style = { dashArray: [px(2), px(4)], lineCap: 'round' };
  assert.equal(api.formatStrokeStyle(style), 'dotted');
  assert.deepEqual(api.strokeFields('border', { style, width: px(1), color: '#fff' }), {
    dashArray: '2px 4px',
    lineCap: 'round',
    width: '1px',
    color: '#fff',
  });
  assert.deepEqual(api.strokeFields('border', { style: { dashArray: [px(3)] } }), {
    dashArray: '3px',
  });
  assert.equal(api.formatStrokeStyle({}), 'dashed');
  assert.equal(api.formatStrokeStyle({ dashArray: ['2px'] }), 'dashed');
});

it('keeps CSS strings from legacy tokens readable in compound formats', () => {
  for (const [format, text] of [
    [api.formatShadow, 'none'],
    [api.formatGradient, 'linear-gradient(red, blue)'],
    [api.formatBorder, '1px solid red'],
    [api.formatTransition, 'opacity 1s'],
    [api.formatCubicBezier, 'ease'],
    [api.formatFontWeight, 'inherit'],
  ] as const)
    assert.equal(format(text), text);
  assert.equal(api.formatGradient(['red', 'blue']), 'linear-gradient(90deg, red, blue)');
  assert.deepEqual(api.formatTypographyFields('inherit'), {});
  assert.equal(api.formatDimension({ value: 2 }), '2');
});

it('converts linear and wide gamut CSS and rejects ambiguous alpha values', () => {
  assert.deepEqual(api.parseColor('color(srgb-linear none 1 0)'), [0, 255, 0, 1]);
  assert.deepEqual(api.parseColor('color(rec2020 0 1 0 / 50%)'), [0, 255, 0, 0.5]);
  assert.deepEqual(api.parseColor('hsl(none 100% 50%)'), [255, 0, 0, 1]);
  for (const text of ['color(foo 1 0 0)', 'hsl(0 1 1 / .2 / .5)', 'rgb(1 2 3 / 1 / .5)'])
    assert.equal(api.parseColor(text), null);
  assert.equal(api.luminance('var(--paper)'), null);
  assert.equal(api.colorAlpha('custom(1 0 1 / 20%)'), 0.2);
  assert.equal(api.colorAlpha('custom(1 0 1 / 2)'), 1);
  assert.equal(api.colorAlpha('currentColor'), 1);
});

it('matches only one contrast pair for repeated component siblings', async () => {
  const model = await modelFrom({
    'tokens/base.json': {
      button: { $type: 'color', fg: { $value: srgb(0, 0, 0) }, bg: { $value: srgb(1, 1, 1) } },
    },
  });
  const tokens = api.modelTokens(model).map(({ token }) => token);
  assert.deepEqual(api.contrastPairs([...tokens, ...tokens], {}), [
    { text: 'button.fg', background: 'button.bg' },
  ]);
});

it('exports numeric names, typography and milliseconds consistently across native formats', async () => {
  const model = await modelFrom({
    'tokens/base.json': {
      '2xl': { $type: 'dimension', $value: px(32) },
      short: { $type: 'duration', $value: { value: 90, unit: 'ms' } },
      long: { $type: 'duration', $value: { value: 0.75, unit: 's' } },
      title: {
        $type: 'typography',
        $value: {
          fontFamily: 'A & B',
          fontSize: px(24),
          fontWeight: 700,
          lineHeight: 1.5,
          letterSpacing: px(1),
        },
      },
    },
  });
  const swift = swiftFile(model),
    xml = androidFile(model);
  assert.match(swift, /let _2xl/);
  assert.ok(swift.includes('Font.custom("A & B", size: 24).weight(.bold)'));
  assert.ok(xml.includes('<dimen name="_2xl">32dp</dimen>'));
  assert.ok(xml.includes('<integer name="short">90</integer>'));
  assert.ok(xml.includes('<integer name="long">750</integer>'));
});
