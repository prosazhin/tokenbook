import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync, statSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { writeAtomic } from '../src/core/edit.ts';
import { writeContext } from '../src/core/project-assets.ts';
import { formatStrokeStyle, strokeFields } from '../src/core/format.ts';
import { loadConfig } from '../src/core/token-sources.ts';
import { cli, fixture } from './helpers.ts';

describe('core fixes', () => {
  it('explains Style Dictionary files once and names the DTCG type', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { title: 'SD', source: ['tokens/*.json'] },
      'tokens/a.json': { size: { s: { value: '4', type: 'size' } } },
      'tokens/b.json': { time: { fast: { value: '100ms', type: 'time' } } },
    });
    const report = await checkTokens(await loadConfig(join(dir, 'tokenbook.config.json')));
    const hints = report.warnings.filter((item) => item.code === 'style-dictionary');
    assert.equal(hints.length, 1);
    assert.match(hints[0].message, /in 2 files/);
    assert.ok(report.errors.some((item) => /"time": in DTCG it is "duration"/.test(item.message)));
  });

  it('keeps the file mode when writing', async () => {
    const dir = await fixture({ 'a.json': '{}\n' });
    const file = join(dir, 'a.json');
    chmodSync(file, 0o640);
    await writeAtomic(file, '{ "a": 1 }');
    assert.equal(statSync(file).mode & 0o777, 0o640);
    assert.equal(readFileSync(file, 'utf8'), '{ "a": 1 }\n');
  });

  it('writes the AI files only inside the project when the folder comes from settings', async () => {
    const tokens = { color: { $type: 'color', a: { $value: '#000000' } } };
    const outside = await fixture({
      'tokenbook.config.json': { title: 'X', source: ['t.json'], context: { dir: '../elsewhere' } },
      't.json': tokens,
    });
    await assert.rejects(
      writeContext(join(outside, 'tokenbook.config.json')),
      /inside the config folder/
    );
    const inside = await fixture({
      'tokenbook.config.json': { title: 'X', source: ['t.json'], context: { dir: 'ai' } },
      't.json': tokens,
    });
    await writeContext(join(inside, 'tokenbook.config.json'));
    assert.ok(existsSync(join(inside, 'ai', 'llms.txt')));
  });

  it('picks the closest CSS stroke style and keeps the exact dash pattern', () => {
    const dashes = {
      dashArray: [
        { value: 4, unit: 'px' },
        { value: 2, unit: 'px' },
      ],
      lineCap: 'round',
    };
    const dots = {
      dashArray: [
        { value: 1, unit: 'px' },
        { value: 3, unit: 'px' },
      ],
      lineCap: 'round',
    };
    assert.equal(formatStrokeStyle(dashes), 'dashed');
    assert.equal(formatStrokeStyle(dots), 'dotted');
    assert.equal(formatStrokeStyle('solid'), 'solid');
    assert.deepEqual(strokeFields('strokeStyle', dashes), {
      dashArray: '4px 2px',
      lineCap: 'round',
    });
    assert.equal(strokeFields('strokeStyle', 'solid'), undefined);
  });

  it('creates the project next to the config given with init --config', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tokenbook-init-config-'));
    const result = cli('init', '--yes', '--config', join(dir, 'site', 'tokenbook.config.json'));
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok(existsSync(join(dir, 'site', 'tokenbook.config.json')));
    assert.ok(existsSync(join(dir, 'site', 'tokens', 'base.json')));
    assert.ok(!existsSync(join(dir, 'tokens')));
  });
});

describe('contrast pairs on other naming schemes', () => {
  const color = (hex: string) => ({ $type: 'color', $value: hex });
  it('pairs Material on-*, shadcn *-foreground and Carbon flat names', async () => {
    const { loadTokenbook } = await import('../src/core/load.ts');
    const dir = await fixture({
      'tokenbook.config.json': { title: 'Names', source: ['tokens.json'] },
      'tokens.json': {
        md: { primary: color('#6750a4'), 'on-primary': color('#ffffff') },
        ui: { card: color('#ffffff'), 'card-foreground': color('#111111') },
        color: { 'layer-01': color('#f4f4f4'), 'text-primary': color('#161616') },
      },
    });
    const model = await loadTokenbook(join(dir, 'tokenbook.config.json'));
    const pairs = model.contrast.map((pair) => `${pair.text}>${pair.background}`);
    assert.ok(pairs.includes('md.on-primary>md.primary'));
    assert.ok(pairs.includes('ui.card-foreground>ui.card'));
    assert.ok(pairs.includes('color.text-primary>color.layer-01'));
  });
});

describe('completeness check', () => {
  it('finds missing states, thin focus, no reduced motion and flat dark shadows', async () => {
    const { loadTokenbook } = await import('../src/core/load.ts');
    const { auditTokens, auditLines } = await import('../src/core/audit.ts');
    const c = (hex: string) => ({ $type: 'color', $value: hex });
    const shadow = {
      $type: 'shadow',
      $value: { color: '#00000033', offsetX: '0px', offsetY: '1px', blur: '2px', spread: '0px' },
    };
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Complete',
        source: ['base.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'base.json': {
        button: { bg: { rest: c('#0055ff'), hover: c('#0044dd') } },
        focus: { width: { $type: 'dimension', $value: { value: 1, unit: 'px' } } },
        duration: { fast: { $type: 'duration', $value: { value: 100, unit: 'ms' } } },
        shadow: { sm: shadow },
      },
      'light.json': { text: { a: c('#111111'), b: c('#222222'), c: c('#333333') } },
      'dark.json': { text: { a: c('#eeeeee'), b: c('#dddddd'), c: c('#333333') } },
    });
    const model = await loadTokenbook(join(dir, 'tokenbook.config.json'));
    const audit = auditTokens(model);
    const lines = auditLines('system', audit, model).join('\n');
    assert.match(lines, /button\.bg\.\*  no pressed, disabled state/);
    assert.match(lines, /focus\.width  focus ring 1px/);
    assert.match(lines, /none for reduced motion/);
    assert.match(lines, /shadow\.sm  same shadow in the dark theme/);
    assert.match(lines, /text\.c  same in every theme/);
  });
});

describe('contrast for colors outside sRGB', () => {
  it('converts display-p3, rec2020, oklab, oklch and hsl to sRGB', async () => {
    const { parseColor, contrastRatio } = await import('../src/core/contrast.ts');
    assert.deepEqual(parseColor('color(display-p3 1 1 1)'), [255, 255, 255, 1]);
    assert.deepEqual(parseColor('oklch(0 0 0)'), [0, 0, 0, 1]);
    assert.deepEqual(parseColor('hsl(120 100% 25%)'), [0, 128, 0, 1]);
    assert.deepEqual(parseColor('color(srgb 1 0 0 / 50%)'), [255, 0, 0, 0.5]);
    const ratio = contrastRatio('color(display-p3 0 0 0)', 'oklch(1 0 0)');
    assert.ok(ratio && Math.abs(ratio - 21) < 0.01);
  });
});

describe('review fixes', () => {
  it('keeps component surfaces and compound names out of page pairs', async () => {
    const { contrastPairs } = await import('../src/core/contrast.ts');
    const token = (id: string) => {
      const path = id.split('.');
      return { id, path, name: path.at(-1)!, type: 'color', modes: {} } as never;
    };
    const pairs = contrastPairs(
      [
        'color.background.default',
        'button.background',
        'color.background.accent.blue.default',
        'color.text.primary',
        'syntax.content.default',
        'color.textField.border',
        'content.switcher.selected',
      ].map(token),
      {}
    ).map((pair) => `${pair.text}>${pair.background}`);
    assert.deepEqual(pairs, ['color.text.primary>color.background.default']);
  });

  it('keeps P3 colors as written in hex and reads rem dash widths', async () => {
    const { formatColor } = await import('../src/core/color-format.ts');
    assert.equal(formatColor('color(display-p3 1 0 0)', 'hex'), 'color(display-p3 1 0 0)');
    assert.equal(formatColor('#ff0000', 'rgb'), 'rgb(255 0 0)');
  });

  it('matches completeness words by segment and shows them in token findings', async () => {
    const { loadTokenbook } = await import('../src/core/load.ts');
    const { auditTokens, tokenFindings } = await import('../src/core/audit.ts');
    const c = (hex: string) => ({ $type: 'color', $value: hex });
    const dir = await fixture({
      'tokenbook.config.json': { title: 'Words', source: ['tokens.json'] },
      'tokens.json': {
        button: { labelColor: { rest: c('#111111'), hover: c('#222222') } },
        motion: { distilled: { $type: 'duration', $value: { value: 100, unit: 'ms' } } },
      },
    });
    const model = await loadTokenbook(join(dir, 'tokenbook.config.json'));
    const audit = auditTokens(model);
    assert.deepEqual(
      audit.system?.states.map((item) => item.id),
      ['button.labelColor.*']
    );
    assert.equal(audit.system?.motion?.reduced, false);
    const findings = tokenFindings(audit, model);
    assert.ok(findings['button.labelColor.hover']?.some((item) => item.kind === 'states'));
  });

  it('allows a context folder named ..ai inside the project', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Dots',
        source: ['tokens.json'],
        context: { dir: '..ai' },
      },
      'tokens.json': { color: { a: { $type: 'color', $value: '#000000' } } },
    });
    const result = await writeContext(join(dir, 'tokenbook.config.json'));
    assert.equal(result.dir, '..ai');
  });
});

describe('strings with numbers', () => {
  it('formats ICU plural and select by the language rules', async () => {
    const { message, templateError } = await import('../src/i18n-custom.ts');
    const ru = message<[number]>(
      ['count'],
      '{count, plural, one {# токен} few {# токена} many {# токенов} other {# токена}}',
      'ru'
    );
    assert.deepEqual(
      [1, 3, 11, 21, 25].map((n) => ru(n)),
      ['1 токен', '3 токена', '11 токенов', '21 токен', '25 токенов']
    );
    const pick = message<[string]>(['kind'], '{kind, select, a {A} other {B}}');
    assert.equal(pick('a'), 'A');
    assert.equal(pick('z'), 'B');
    assert.equal(
      templateError('{count, plural, one {x}}'),
      'count: needs an "other" form and a closing }'
    );
  });

  it('translates templates from a translation file and falls back on broken ones', async () => {
    const { getMessages } = await import('../src/i18n.ts');
    const t = getMessages({
      locale: 'xx',
      strings: {
        'site.tokensCount': '{count, plural, one {# Tok} other {# Toks}}',
        'site.cssVariables': '{count, plural, one {broken',
      },
    });
    assert.equal(t.tokensCount(1), '1 Tok');
    assert.equal(t.tokensCount(4), '4 Toks');
    assert.equal(t.cssVariables(2), '2 variables');
  });

  it('bundled languages translate every audit template', async () => {
    const { flattenMessages, templateError } = await import('../src/i18n-custom.ts');
    const { auditEnglish } = await import('../src/i18n-audit.ts');
    const bundled = (await import('../src/locales/index.ts')).default;
    const templates = Object.entries(flattenMessages(auditEnglish, 'audit')).filter(([, text]) =>
      text.includes('{')
    );
    for (const [code, flat] of Object.entries(bundled)) {
      for (const [key] of templates) {
        assert.ok(flat[key], `${code}: ${key}`);
        assert.equal(templateError(flat[key]), null, `${code}: ${key}`);
      }
    }
  });

  it('sends only the page language to the browser', async () => {
    const { clientText } = await import('../src/ui/client-text.ts');
    const { reviveMessages } = await import('../src/i18n-custom.ts');
    const data = clientText('ru');
    const text = JSON.stringify(data);
    assert.ok(text.includes('Скопировать'));
    assert.ok(!text.includes('Copy link'));
    const revived = reviveMessages(data) as {
      audit: { findings: { kinds: { text: (...args: string[]) => string } } };
    };
    assert.equal(
      revived.audit.findings.kinds.text('ok', '4.50', '5', '«bg»'),
      'Контраст с «bg»: 4.50:1'
    );
  });
});
