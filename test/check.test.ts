import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkTokens, formatCheckReport, validateValue } from '../src/core/check.ts';
import { loadConfig } from '../src/core/token-sources.ts';
import type { CheckReport } from '../src/core/check.ts';
import { cli, fixture, px, resolvedConfig, srgb } from './helpers.ts';

const codes = (report: CheckReport, level: 'errors' | 'warnings') =>
  report[level].map((issue) => `${issue.code}:${issue.token ?? ''}`).sort();

describe('validateValue', () => {
  it('accepts valid DTCG values and aliases', () => {
    const ok = (type: string, value: unknown) =>
      assert.deepEqual(validateValue(type, value), { errors: [], warnings: [] }, type);
    ok('color', { ...srgb(1, 0, 0, 0.5), hex: '#ff0000' });
    ok('color', { colorSpace: 'oklch', components: [0.5, 'none', 120] });
    ok('dimension', { value: 1.5, unit: 'rem' });
    ok('duration', { value: 200, unit: 'ms' });
    ok('fontWeight', 'semi-bold');
    ok('fontFamily', ['Inter', 'sans-serif']);
    ok('cubicBezier', [0.4, 0, 0.2, 1.5]);
    ok('strokeStyle', { dashArray: [px(2), '{space.1}'], lineCap: 'round' });
    ok('border', { color: '{color.a}', width: px(1), style: 'solid' });
    ok('transition', {
      duration: { value: 1, unit: 's' },
      delay: { value: 0, unit: 'ms' },
      timingFunction: [0, 0, 1, 1],
    });
    ok('gradient', [
      { color: '{color.a}', position: 0 },
      { color: '{color.b}', position: 1 },
    ]);
    ok('shadow', [
      {
        color: '{color.a}',
        offsetX: px(0),
        offsetY: px(1),
        blur: px(2),
        spread: px(0),
        inset: true,
      },
    ]);
    ok('anything', { whatever: true });
    ok('color', '{color.a}');
  });

  it('rejects wrong shapes', () => {
    const errors = (type: string, value: unknown) => validateValue(type, value).errors;
    assert.match(errors('color', '#ff0000')[0], /expected \{ colorSpace, components \}/);
    assert.match(errors('color', { colorSpace: 'rgb', components: [1, 0, 0] })[0], /colorSpace/);
    assert.match(errors('color', { ...srgb(1, 0, 0, 2) })[0], /alpha/);
    assert.match(errors('color', { ...srgb(1, 0, 0), hex: '#f00' })[0], /hex/);
    assert.match(errors('dimension', '16px')[0], /unit: px \| rem/);
    assert.match(errors('dimension', { value: 1, unit: 'em' })[0], /unit/);
    assert.match(errors('duration', { value: 1, unit: 'px' })[0], /ms \| s/);
    assert.match(errors('number', '1')[0], /number/);
    assert.match(errors('fontWeight', 1200)[0], /1–1000/);
    assert.match(errors('cubicBezier', [2, 0, 0, 1])[0], /x in 0–1/);
    assert.match(errors('strokeStyle', 'wavy')[0], /stroke style/);
    assert.match(
      errors('shadow', [
        { color: '{c}', offsetX: '1px', offsetY: px(0), blur: px(0), spread: px(0) },
      ])[0],
      /\[0\] offsetX/
    );
    assert.match(errors('gradient', [{ color: '{c}', position: 2 }])[0], /position/);
  });

  it('warns about missing composite fields', () => {
    const result = validateValue('typography', {
      fontSize: px(16),
      fontWeight: 400,
      lineHeight: 1.5,
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings, ['missing fontFamily, letterSpacing (required by DTCG)']);
  });
});

describe('checkTokens', () => {
  const red = { ...srgb(1, 0, 0), hex: '#ff0000' };

  it('validates the definition of a $root token', async () => {
    const config = await resolvedConfig({
      'tokens/base.json': {
        space: { $root: { $type: 'size', $value: px(4), $deprecated: 1 } },
        color: { $root: { light: { $type: 'color', $value: red } } },
      },
    });
    assert.deepEqual(codes(await checkTokens(config), 'errors'), [
      'invalid-deprecated:space',
      'invalid-root:color',
      'unknown-type:space',
    ]);
  });

  it('reports a clean set without issues', async () => {
    const report = await checkTokens(
      await resolvedConfig({ 'tokens/a.json': { color: { $type: 'color', red: { $value: red } } } })
    );
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.warnings, []);
    assert.equal(report.tokens, 1);
    assert.match(formatCheckReport(report), /0 errors, 0 warnings · 1 token in 1 file/);
  });

  it('finds errors and warnings with file paths', async () => {
    const config = await resolvedConfig(
      {
        'tokens/a.json': {
          color: {
            $type: 'color',
            red: { $value: red },
            hex: { $value: 'red' },
            broken: { $value: '{color.nope}' },
            loopA: { $value: '{color.loopB}' },
            loopB: { $value: '{color.loopA}' },
            viaLoop: { $value: '{color.loopA}' },
          },
          size: { $type: 'dimension', md: { $value: '{color.red}' }, 'a-b': { $value: px(1) } },
          'size-a': { b: { $type: 'dimension', $value: px(2) } },
          odd: { $type: 'colour', x: { $value: 1 } },
          bad: { $value: 1, child: { $value: 2 } },
          'we.ird': { $type: 'number', $value: 1 },
          loose: { $value: 'auto' },
          notAToken: 5,
        },
        'tokens/b.json': { color: { red: { $value: red } } },
        'themes/light.json': { theme: { $type: 'color', bg: { $value: '{color.red}' } } },
        'themes/dark.json': { theme: { $type: 'color', fg: { $value: '{color.red}' } } },
      },
      { themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] } }
    );
    const report = await checkTokens(config);
    assert.deepEqual(codes(report, 'errors'), [
      'circular-reference:color.loopA',
      'duplicate-css-var:size.a-b',
      'invalid-name:we.ird',
      'invalid-node:notAToken',
      'invalid-value:color.hex',
      'token-has-children:bad',
      'type-mismatch:size.md',
      'unknown-reference:color.broken',
      'unknown-type:odd',
    ]);
    assert.deepEqual(codes(report, 'warnings'), [
      'duplicate:color.red',
      'missing-in-theme:theme.bg',
      'missing-in-theme:theme.fg',
      'missing-type:bad',
      'missing-type:loose',
    ]);
    const broken = report.errors.find((issue) => issue.code === 'unknown-reference')!;
    assert.ok(broken.file?.endsWith('tokens/a.json'));
    assert.deepEqual(broken.modes, ['light', 'dark']);
    const partial = report.warnings.find((issue) => issue.token === 'theme.bg')!;
    assert.ok(partial.file?.endsWith('themes/light.json'));
    assert.deepEqual(partial.modes, ['dark']);

    const text = formatCheckReport(report, config.rootDir);
    assert.match(text, /^tokens\/a\.json$/m);
    assert.match(text, /✖ color\.broken {2}Unknown reference \{color\.nope\} \[light, dark\]/);
    assert.match(text, /9 errors, 5 warnings/);
  });

  it('reports unreadable files instead of throwing', async () => {
    const report = await checkTokens(await resolvedConfig({ 'tokens/a.json': '{ nope' }));
    assert.equal(report.errors[0].code, 'read');
    assert.match(report.errors[0].message, /Invalid JSON in .*a\.json/);
    const empty = await checkTokens(await resolvedConfig({}, { source: ['none/*.json'] }));
    assert.match(empty.errors[0].message, /No token files match/);
  });

  it('passes the pbstyles example without errors', async () => {
    const report = await checkTokens(await loadConfig('examples/pbstyles/tokenbook.config.json'));
    assert.equal(report.errors.length, 0);
    assert.equal(report.tokens, 293);
  });
});

describe('cli check', () => {
  it('exits 0 for the example and 1 on errors', async () => {
    const ok = cli('check', '--config', 'examples/pbstyles/tokenbook.config.json');
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /0 errors/);

    const dir = await fixture({
      'tokenbook.config.json': { source: ['a.json'] },
      'a.json': { a: { $type: 'number', $value: '{b}' } },
    });
    const bad = cli('check', '--config', `${dir}/tokenbook.config.json`, '--json');
    assert.equal(bad.status, 1);
    assert.equal(JSON.parse(bad.stdout).errors[0].code, 'unknown-reference');
  });
});

describe('locales', () => {
  it('rejects unknown interface languages', async () => {
    const config = await resolvedConfig(
      { 'tokens/a.json': { x: { $type: 'number', $value: 1 } } },
      { locales: ['ru', 'xx' as 'ru'] }
    );
    assert.deepEqual(
      (await checkTokens(config)).errors.map((issue) => issue.code),
      ['unknown-locale']
    );
  });
});

it('rejects coerced strings and blank family names and ignores unknown inherited keys', () => {
  for (const [type, value] of [
    ['dimension', { unit: ['px'], value: 1 }],
    ['fontWeight', ['bold']],
    ['color', { ...srgb(0, 0, 0), hex: ['#000000'] }],
    ['color', { ...srgb(0, 0, 0), colorSpace: ['srgb'] }],
    ['strokeStyle', { dashArray: [], lineCap: ['round'] }],
    ['fontFamily', ['Inter', ' ']],
    ['fontFamily', ' '],
  ] as const)
    assert.ok(validateValue(type, value).errors.length);
  assert.deepEqual(validateValue('__proto__', 1).errors, []);
});
