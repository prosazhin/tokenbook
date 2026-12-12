import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { auditTokens } from '../src/core/audit.ts';
import { checkTokens } from '../src/core/check.ts';
import {
  contrastLevel,
  contrastRatio,
  parseColor,
  relativeLuminance,
  wcag,
} from '../src/core/contrast.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { modelFrom, resolvedConfig, srgb } from './helpers.ts';

describe('contrast math', () => {
  it('parses hex and rgb()', () => {
    assert.deepEqual(parseColor('#fff'), [255, 255, 255, 1]);
    assert.deepEqual(parseColor('#00000080'), [0, 0, 0, 128 / 255]);
    assert.deepEqual(parseColor('#f008'), [255, 0, 0, 136 / 255]);
    assert.deepEqual(parseColor('rgb(255 0 0 / 0.5)'), [255, 0, 0, 0.5]);
    assert.deepEqual(parseColor('rgba(0, 0, 255, 50%)'), [0, 0, 255, 0.5]);
    assert.deepEqual(parseColor('color(display-p3 1 0 0)'), [255, 0, 0, 1]);
  });

  it('puts a pair into the best level it passes', () => {
    const level = (ratio: number | null) =>
      contrastLevel({ text: '', background: '', ratio, ...(ratio === null ? {} : wcag(ratio)) });
    assert.deepEqual([21, 7, 6.99, 4.5, 4.49, 3, 2.99, null].map(level), [
      'aaa',
      'aaa',
      'aa',
      'aa',
      'large',
      'large',
      'fail',
      'unknown',
    ]);
  });

  it('accepts percentage RGB channels and rejects malformed RGB and alpha values', () => {
    assert.deepEqual(parseColor('rgb(100% 0% 50% / 25%)'), [255, 0, 127.5, 0.25]);
    assert.equal(contrastRatio('rgb(0%, 0%, 0%)', '#fff'), 21);
    assert.equal(contrastRatio('rgb(. 0 0)', '#fff'), null);
    assert.equal(contrastRatio('rgb(0 0 0 0.5)', '#fff'), null);
    assert.equal(contrastRatio('oklab(0.5 0 0 / invalid)', '#fff'), null);
  });

  it('reads hue angles with units and alpha in legacy HSL syntax', () => {
    assert.deepEqual(parseColor('hsl(0.5turn 100% 50%)'), [0, 255, 255, 1]);
    assert.deepEqual(parseColor('hsla(200grad, 100%, 50%, 0.3)'), [0, 255, 255, 0.3]);
    assert.deepEqual(parseColor('oklch(0.5 0.1 0.5turn)'), parseColor('oklch(0.5 0.1 180)'));
    assert.equal(parseColor('hsl(1invalid 100% 50%)'), null);
  });

  it('matches WCAG reference values', () => {
    assert.equal(relativeLuminance([255, 255, 255]), 1);
    assert.equal(contrastRatio('#000000', '#ffffff'), 21);
    assert.equal(contrastRatio('#ffffff', '#ffffff'), 1);
    assert.equal(contrastRatio('#767676', '#ffffff')!.toFixed(2), '4.54');
    assert.equal(contrastRatio('#ffffff', '#767676')!.toFixed(2), '4.54');
    assert.ok(Math.abs(contrastRatio('color(display-p3 1 0 0)', '#fff')! - 4) < 0.01);
  });

  it('composites translucent colors', () => {
    // 50% чёрного на белом — канал 127.5, между #7f7f7f и #808080.
    const half = contrastRatio('rgb(0 0 0 / 0.5)', '#ffffff')!;
    assert.ok(
      half > contrastRatio('#808080', '#ffffff')! && half < contrastRatio('#7f7f7f', '#ffffff')!
    );
    // Полупрозрачный фон кладётся на фон темы.
    assert.equal(contrastRatio('#ffffff', 'rgb(0 0 0 / 0)', '#000000'), 21);
  });

  it('maps ratios to levels', () => {
    assert.deepEqual(wcag(4.5), { aa: true, aaLarge: true, aaa: false, aaaLarge: true });
    assert.deepEqual(wcag(3), { aa: false, aaLarge: true, aaa: false, aaaLarge: false });
    assert.equal(wcag(7).aaa, true);
  });
});

describe('automatic pairs and translucent backgrounds', () => {
  const color = (r: number, alpha?: number) => ({ $type: 'color', $value: srgb(r, r, r, alpha) });
  it('pairs text and background of the same component and state', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        button: {
          primary: {
            fgColor: { rest: color(1), hover: color(1) },
            bgColor: { rest: color(0), hover: color(0.2) },
          },
          ghost: { fgColor: { rest: color(0) }, bgColor: { rest: color(1, 0) } },
        },
      },
    });
    const pairs = model.contrast.map((pair) => `${pair.text} / ${pair.background}`);
    assert.deepEqual(pairs.sort(), [
      'button.ghost.fgColor.rest / button.ghost.bgColor.rest',
      'button.primary.fgColor.hover / button.primary.bgColor.hover',
      'button.primary.fgColor.rest / button.primary.bgColor.rest',
    ]);
    // Прозрачный фон — «не проверено»: контраст зависит от того, что под кнопкой.
    const ghost = model.contrast.find((pair) => pair.text.startsWith('button.ghost'))!;
    assert.equal(ghost.results.default.ratio, null);
    assert.equal(ghost.results.default.translucent, true);
  });
});

describe('contrast pairs', () => {
  const black = { ...srgb(0, 0, 0), hex: '#000000' };
  const white = { ...srgb(1, 1, 1), hex: '#ffffff' };
  const gray = { ...srgb(0.6, 0.6, 0.6), hex: '#999999' };
  const files = {
    'tokens/a.json': {
      color: {
        $type: 'color',
        black: { $value: black },
        white: { $value: white },
        gray: { $value: gray },
      },
    },
    'themes/light.json': {
      color: {
        bg: { $value: '{color.white}' },
        text: {
          primary: { $value: '{color.black}' },
          muted: { $value: '{color.gray}' },
          contrast: { $value: '{color.white}' },
        },
      },
    },
    'themes/dark.json': {
      color: {
        bg: { $value: '{color.black}' },
        text: {
          primary: { $value: '{color.white}' },
          muted: { $value: '{color.gray}' },
          contrast: { $value: '{color.black}' },
        },
      },
    },
  };
  const themes = { light: ['themes/light.json'], dark: ['themes/dark.json'] };

  it('detects text tokens on theme surfaces automatically', async () => {
    const model = await modelFrom(files, {
      themes,
      themeSurface: { light: 'color.bg', dark: 'color.bg' },
    });
    assert.deepEqual(
      model.contrast.map((pair) => `${pair.text}/${pair.background}`),
      ['color.text.primary/color.bg', 'color.text.muted/color.bg']
    );
    const muted = model.contrast[1];
    assert.equal(muted.results.light.ratio!.toFixed(2), '2.85');
    assert.equal(muted.results.light.aa, false);
    assert.equal(muted.results.dark.ratio!.toFixed(2), '7.37');
    assert.equal(muted.results.dark.aaa, true);
  });

  it('falls back to bg/background groups without themeSurface', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        color: {
          $type: 'color',
          background: { page: { $value: white } },
          foreground: { body: { $value: black } },
        },
      },
    });
    assert.deepEqual(
      model.contrast.map((pair) => pair.results.default.ratio),
      [21]
    );
  });

  it('uses explicit pairs from the config only', async () => {
    const model = await modelFrom(files, {
      themes,
      themeSurface: { light: 'color.bg', dark: 'color.bg' },
      contrast: [
        { text: '{color.text.contrast}', background: 'color.text.primary', label: 'Button' },
      ],
    });
    assert.equal(model.contrast.length, 1);
    assert.equal(model.contrast[0].label, 'Button');
    assert.equal(model.contrast[0].results.light.ratio, 21);
  });

  it('audits colors near AA before rounding the ratio for display', async () => {
    const model = await modelFrom({
      'tokens/a.json': {
        $type: 'color',
        bg: { $value: white },
        text: {
          hsl: { $value: { colorSpace: 'hsl', components: [0, 0, 46.51] } },
          p3: { $value: { colorSpace: 'display-p3', components: [0.4651, 0.4651, 0.4651] } },
          below: { $value: { colorSpace: 'hsl', components: [0, 0, 46.55] } },
        },
      },
    });
    const results = Object.fromEntries(
      auditTokens(model).text!.pairs.map(({ text, results }) => [
        text,
        [results.default.ratio?.toFixed(2), results.default.aa],
      ])
    );
    assert.deepEqual(results, {
      'text.hsl': ['4.50', true],
      'text.p3': ['4.50', true],
      'text.below': ['4.50', false],
    });
  });

  it('reports unknown tokens in contrast pairs via check', async () => {
    const config = await resolvedConfig(files, {
      themes,
      themeSurface: { light: 'color.bg', dark: '#000' },
      contrast: [{ text: 'color.nope', background: 'color.bg' }],
    });
    const report = await checkTokens(config);
    assert.deepEqual(
      report.errors.map((issue) => issue.code),
      ['unknown-config-token']
    );
  });

  it('computes the pbstyles example pairs', async () => {
    const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
    assert.equal(model.contrast.length, 8);
    const warning = model.contrast.find((pair) => pair.background === 'color.warning.300')!;
    assert.equal(warning.results.light.aaLarge, false);
    assert.equal(warning.results.dark.aaa, true);
  });
});

it('skips malformed colors instead of reporting a contrast ratio', () => {
  for (const css of ['color(srgb 1 0 0 1)', 'color(srgb 1 0 0 / )', 'oklab(50x% 0 0)']) {
    assert.equal(parseColor(css), null, css);
  }
});
