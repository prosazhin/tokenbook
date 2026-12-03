import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatColor as formatSwatch } from '../src/core/color-format.ts';
import {
  formatColor,
  formatCubicBezier,
  formatDimension,
  formatBorder,
  formatDuration,
  formatFontFamily,
  formatFontWeight,
  formatGradient,
  formatStrokeStyle,
  formatTransition,
  formatShadow,
  formatTypography,
  formatTypographyFields,
  formatValue,
  luminance,
  toPixels,
} from '../src/core/format.ts';
import { px, srgb } from './helpers.ts';

describe('color display formats', () => {
  it('converts translucent sRGB without dropping alpha', () => {
    const css = 'rgb(255 0 128 / 0.5)';
    assert.equal(formatSwatch(css, 'css'), css);
    assert.equal(formatSwatch(css, 'hex'), '#ff008080');
    assert.equal(formatSwatch('#ff008080', 'rgb'), css);
    assert.equal(formatSwatch(css, 'hsl'), 'hsl(330 100% 50% / 0.5)');
  });

  it('keeps colors outside sRGB in their original format', () => {
    const p3 = 'color(display-p3 1 0.5 0)';
    for (const format of ['hex', 'rgb', 'hsl'] as const) assert.equal(formatSwatch(p3, format), p3);
  });
});

describe('formatColor', () => {
  it('prefers lowercase hex for opaque srgb', () => {
    assert.equal(formatColor({ ...srgb(1, 0, 0), hex: '#FF0000' }), '#ff0000');
  });
  it('builds hex from components when hex is absent', () => {
    assert.equal(formatColor(srgb(0, 0.5, 1)), '#0080ff');
  });
  it('uses rgb() with alpha for translucent srgb', () => {
    assert.equal(formatColor({ ...srgb(1, 0, 0, 0.5), hex: '#ff0000' }), 'rgb(255 0 0 / 0.5)');
  });
  it('treats "none" components as 0', () => {
    assert.equal(formatColor({ colorSpace: 'srgb', components: ['none', 0, 0] }), '#000000');
  });
  it('keeps wide-gamut spaces as color()', () => {
    const p3 = { colorSpace: 'display-p3', components: [1, 0.5, 0] };
    assert.equal(formatColor(p3), 'color(display-p3 1 0.5 0)');
    assert.equal(formatColor({ ...p3, alpha: 0.25 }), 'color(display-p3 1 0.5 0 / 0.25)');
  });
  it('uses own CSS functions for polar and lab spaces', () => {
    assert.equal(
      formatColor({ colorSpace: 'oklch', components: [0.62, 0.19, 259.8] }),
      'oklch(0.62 0.19 259.8)'
    );
    assert.equal(
      formatColor({ colorSpace: 'hsl', components: [210, 50, 40], alpha: 0.5 }),
      'hsl(210 50% 40% / 0.5)'
    );
    assert.equal(formatColor({ colorSpace: 'lab', components: [50, 20, -30] }), 'lab(50 20 -30)');
  });
  it('passes strings through', () => {
    assert.equal(formatColor('#abc'), '#abc');
  });
});

describe('formatDimension / duration', () => {
  it('formats px and rem', () => {
    assert.equal(formatDimension(px(16)), '16px');
    assert.equal(formatDimension({ value: 1.5, unit: 'rem' }), '1.5rem');
    assert.equal(formatDimension({ value: 0.333333333, unit: 'rem' }), '0.3333rem');
  });
  it('formats durations', () => {
    assert.equal(formatDuration({ value: 200, unit: 'ms' }), '200ms');
    assert.equal(formatValue('duration', { value: 0.5, unit: 's' }), '0.5s');
  });
  it('converts to pixels', () => {
    assert.equal(toPixels('16px'), 16);
    assert.equal(toPixels('1.5rem'), 24);
    assert.equal(toPixels('50%'), null);
  });
});

describe('formatFontFamily', () => {
  it('quotes named families and keeps generic ones', () => {
    assert.equal(formatFontFamily(['Inter', 'sans-serif']), "'Inter', sans-serif");
    assert.equal(formatFontFamily('Inter'), "'Inter'");
    assert.equal(formatFontFamily(["O'Font"]), "'O\\'Font'");
  });
});

describe('formatShadow', () => {
  const layer = {
    color: { ...srgb(0, 0, 0, 0.1), hex: '#000000' },
    offsetX: px(0),
    offsetY: px(1),
    blur: px(2),
    spread: px(0),
  };
  it('formats a single layer', () => {
    assert.equal(formatShadow(layer), '0px 1px 2px 0px rgb(0 0 0 / 0.1)');
  });
  it('formats several layers and inset', () => {
    assert.equal(
      formatShadow([layer, { ...layer, inset: true }]),
      '0px 1px 2px 0px rgb(0 0 0 / 0.1), inset 0px 1px 2px 0px rgb(0 0 0 / 0.1)'
    );
  });
});

describe('typography', () => {
  const value = {
    fontFamily: ['Inter', 'sans-serif'],
    fontSize: px(16),
    fontWeight: 600,
    lineHeight: 1.5,
    letterSpacing: { value: -0.02, unit: 'em' },
  };
  it('formats fields', () => {
    assert.deepEqual(formatTypographyFields(value), {
      fontFamily: "'Inter', sans-serif",
      fontSize: '16px',
      fontWeight: '600',
      lineHeight: '1.5',
      letterSpacing: '-0.02em',
    });
  });
  it('formats shorthand', () => {
    assert.equal(formatTypography(value), "600 16px/1.5 'Inter', sans-serif");
    assert.equal(formatValue('typography', value), "600 16px/1.5 'Inter', sans-serif");
  });
});

describe('formatValue', () => {
  it('formats cubicBezier', () => {
    assert.equal(formatCubicBezier([0.4, 0, 0.2, 1]), 'cubic-bezier(0.4, 0, 0.2, 1)');
    assert.equal(formatValue('cubicBezier', [0, 0, 1, 1]), 'cubic-bezier(0, 0, 1, 1)');
  });
  it('formats primitives and unknown objects', () => {
    assert.equal(formatValue('number', 0.5), '0.5');
    assert.equal(formatValue('fontWeight', 700), '700');
    assert.equal(formatValue('unknown', px(4)), '4px');
    assert.equal(formatValue('unknown', { a: 1 }), '{"a":1}');
  });
});

describe('composite types', () => {
  it('maps DTCG font weight names to numbers', () => {
    assert.equal(formatFontWeight('semi-bold'), '600');
    assert.equal(formatFontWeight('extra-black'), '950');
    assert.equal(formatFontWeight(450), '450');
    assert.equal(formatTypographyFields({ fontWeight: 'medium' }).fontWeight, '500');
  });
  it('formats border, strokeStyle, transition and gradient', () => {
    const color = { ...srgb(0, 0, 1), hex: '#0000ff' };
    assert.equal(formatBorder({ color, width: px(1), style: 'solid' }), '1px solid #0000ff');
    assert.equal(formatStrokeStyle({ dashArray: [px(2)], lineCap: 'round' }), 'dotted');
    assert.equal(formatStrokeStyle({ dashArray: [px(4)], lineCap: 'round' }), 'dashed');
    assert.equal(formatValue('strokeStyle', 'dotted'), 'dotted');
    assert.equal(
      formatTransition({
        duration: { value: 200, unit: 'ms' },
        delay: { value: 0, unit: 'ms' },
        timingFunction: [0.2, 0, 0, 1],
      }),
      '200ms cubic-bezier(0.2, 0, 0, 1) 0ms'
    );
    assert.equal(
      formatGradient([
        { color, position: 0 },
        { color: { ...srgb(1, 1, 1), hex: '#ffffff' }, position: 0.5 },
      ]),
      'linear-gradient(90deg, #0000ff 0%, #ffffff 50%)'
    );
    assert.equal(
      formatValue('border', { color, width: px(2), style: 'dashed' }),
      '2px dashed #0000ff'
    );
  });
});

describe('luminance', () => {
  it('computes WCAG relative luminance', () => {
    assert.equal(luminance('#ffffff'), 1);
    assert.equal(luminance('#000000'), 0);
    assert.equal(luminance('rgb(255 255 255 / 0.5)'), 1);
    assert.equal(luminance('color(display-p3 1 1 1)'), 1);
  });
});
