import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { CONTEXT_FILES } from '../src/core/features.ts';
import { fromCss } from '../src/core/import-css.ts';
import { writeContext } from '../src/core/project-assets.ts';
import { fixture, cli, modelFrom, px } from './helpers.ts';
import { generateFile } from '../src/core/css.ts';
import { formatFontFamily, formatTypography, toPixels } from '../src/core/format.ts';
import { extractFromCode, extractedTree } from '../src/core/onboarding.ts';
import { scanUsage } from '../src/core/scan.ts';
import { handleMcpMessage } from '../src/core/mcp.ts';

it('keeps handwritten copies when disabling a previously published file', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['base.json'], output: 'site' },
    'base.json': { x: { $type: 'number', $value: 1 } },
  });
  const config = join(dir, 'tokenbook.config.json');
  const design = join(dir, 'site/DESIGN.md');
  const first = cli('build', '--config', config);
  assert.equal(first.status, 0, first.stderr);
  writeFileSync(design, 'Edited');
  writeFileSync(
    config,
    JSON.stringify({
      source: ['base.json'],
      output: 'site',
      context: { files: { 'DESIGN.md': false } },
    })
  );
  await writeContext(config, { automatic: true });
  const disabled = JSON.parse(readFileSync(config, 'utf8'));
  disabled.context.files = Object.fromEntries(CONTEXT_FILES.map((file) => [file, false]));
  writeFileSync(config, JSON.stringify(disabled));
  await writeContext(config, { automatic: true });
  const second = cli('build', '--config', config);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(readFileSync(design, 'utf8'), 'Edited');
});

it('tracks explicit exports to the configured output and rejects broken manifests', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['base.json'], output: 'site' },
    'base.json': { x: { $type: 'number', $value: 1 } },
  });
  const file = join(dir, 'tokenbook.config.json');
  await writeContext(file, { out: join(dir, 'site') });
  writeFileSync(join(dir, 'base.json'), JSON.stringify({ x: { $type: 'number', $value: 2 } }));
  await writeContext(file, { automatic: true });
  const marker = join(dir, 'site/.tokenbook-context');
  writeFileSync(marker, 'tokenbook context\n[]');
  await assert.rejects(writeContext(file), /Unexpected file/);
});

it('avoids losing CSS variables that collapse to the same token', () => {
  assert.throws(() => fromCss([':root {--a-b:4px;--a--b:6px}']), /a--b/);
});

it('keeps CSS numbers finite and respects declaration priority', () => {
  const [tree] = fromCss([
    ':root {--x:1e999px;--y:1e999;--z:4px !important;--z:2px;--a: 5px ! important}',
  ]).bases;
  assert.deepEqual(tree.x, { $value: '1e999px' });
  assert.deepEqual(tree.y, { $value: '1e999' });
  assert.deepEqual(tree.z, { $type: 'dimension', $value: { value: 4, unit: 'px' } });
  assert.deepEqual(tree.a, { $type: 'dimension', $value: { value: 5, unit: 'px' } });
});

it('recognizes media whitespace, filters scoped declarations and negated themes', () => {
  const result = fromCss([
    '@media (prefers-color-scheme : dark){:root{--x:4px}.box{--x:8px}} .dark .card {--y:2px} :root:not(.dark){--z:3px}',
  ]);
  assert.deepEqual(result.themes, {
    dark: { x: { $type: 'dimension', $value: { value: 4, unit: 'px' } } },
  });
});

it('keeps font properties distinct and decodes escaped quotes in family names', () => {
  const [tree] = fromCss([
    String.raw`:root{--font-style:italic;--font-family:'O\'Neil', serif;--font-feature-settings:"liga" 1}`,
  ]).bases;
  assert.deepEqual(tree.font, {
    style: { $value: 'italic' },
    family: { $type: 'fontFamily', $value: ["O'Neil", 'serif'] },
    feature: { settings: { $value: '"liga" 1' } },
  });
});

it('exports changes to tracking even when the typography shorthand stays identical', async () => {
  const model = await modelFrom(
    {
      'tokens/base.json': {
        gap: { $type: 'dimension', $value: px(1) },
        body: { $type: 'typography', $value: { fontSize: px(14), letterSpacing: '{gap}' } },
        caption: { $type: 'typography', $value: { fontSize: px(16) } },
      },
      'light.json': {},
      'dark.json': {
        gap: { $value: px(2) },
        caption: { $value: { fontSize: px(14), letterSpacing: px(2) } },
      },
    },
    { themes: { light: ['light.json'], dark: ['dark.json'] } }
  );
  assert.match(generateFile(model, 'css'), /data-theme="dark"[^}]*--body-letter-spacing: 2px/);
  for (const format of ['scss', 'less'] as const)
    assert.match(generateFile(model, format), /caption-letter-spacing/);
});

it('limits native base resources to the main theme and preserves fractional seconds', async () => {
  const model = await modelFrom(
    {
      'tokens/base.json': { tap: { $type: 'duration', $value: { value: 0.5, unit: 'ms' } } },
      'light.json': {},
      'dark.json': { extra: { $type: 'dimension', $value: px(12) } },
    },
    { themes: { light: ['light.json'], dark: ['dark.json'] } }
  );
  assert.doesNotMatch(generateFile(model, 'swift'), /let extra/);
  assert.doesNotMatch(generateFile(model, 'android'), /name="extra"/);
  assert.match(generateFile(model, 'swift'), /Double = 0\.0005/);
});

it('exports original family names and extreme font weights', async () => {
  const model = await modelFrom({
    'tokens/base.json': {
      fontFamily: { $type: 'fontFamily', $value: ["O'Neil, Text", 'serif'] },
      body: {
        $type: 'typography',
        $value: { fontFamily: '{fontFamily}', fontSize: px(12), fontWeight: 'extra-black' },
      },
      fontSize: { s: { $type: 'dimension', $value: px(14) } },
    },
  });
  const swift = generateFile(model, 'swift');
  assert.ok(swift.includes(`Font.custom("O'Neil, Text", size: 12).weight(.black)`), swift);
  const android = generateFile(model, 'android');
  assert.ok(android.includes("O\\'Neil, Text"), android);
  assert.match(android, /14sp/);
});

it('keeps CSS strings valid and avoids garbage in incomplete typography', () => {
  assert.equal(formatFontFamily('A\\B\nC'), "'A\\\\B\\a C'");
  assert.equal(formatFontFamily('SANS-SERIF'), 'SANS-SERIF');
  assert.doesNotMatch(formatTypography({ lineHeight: 1.5 }), /undefined/);
  assert.equal(toPixels('1..2px'), null);
});

it('keeps translucent colors separate when extracting CSS and isolates style properties', async () => {
  const cwd = await fixture({
    'src/a.tsx': `const style = { padding: '4px', borderRadius: '6px', fontSize: '18px' };
.a{color:#abcd;background:#aabbccdd;border-color:#abc}`,
  });
  const found = await extractFromCode(cwd, ['src']);
  assert.deepEqual(found.colors, [{ value: '#aabbccdd', count: 2 }]);
  assert.match(JSON.stringify(extractedTree(found)), /"alpha":0.867/);
  assert.deepEqual(found.space, [{ value: 4, count: 1 }]);
  assert.deepEqual(found.radius, [{ value: 6, count: 1 }]);
  assert.deepEqual(found.fontSize, [{ value: 18, count: 1 }]);
});

it('treats literal route directories as paths during extraction and scanning', async () => {
  const cwd = await fixture({ 'app/[id]/a.css': 'a{color:#fff}', 'app/i/a.css': 'a{color:#000}' });
  const model = await modelFrom({
    'tokens/base.json': { gap: { $type: 'dimension', $value: px(4) } },
  });
  assert.deepEqual((await extractFromCode(cwd, ['app/[id]'])).colors, [
    { value: '#ffffff', count: 1 },
  ]);
  const report = await scanUsage(model, { cwd, paths: ['app/[id]'] });
  assert.equal(report.hardcoded[0].value, '#fff');
});

it('scans universal selectors, Unicode variables, alpha colors and signed lengths', async () => {
  const cwd = await fixture({
    'src/a.css': `* {margin:-4px; padding:.5PX; color:#abcd; background:var(--фон)}`,
  });
  const model = await modelFrom({
    'tokens/base.json': {
      фон: { $type: 'color', $value: '#abcd' },
      offset: { $type: 'dimension', $value: px(-4) },
      tiny: { $type: 'dimension', $value: px(0.5) },
    },
  });
  const report = await scanUsage(model, { cwd, paths: ['src'] });
  assert.deepEqual(report.used, [{ id: 'фон', uses: 1, files: 1 }]);
  assert.deepEqual(
    report.hardcoded.map((item) => item.token),
    ['фон', 'offset', 'tiny']
  );
});

it('does not invent missing theme values for MCP contrast and nearest matches', async () => {
  const model = await modelFrom(
    {
      'tokens/base.json': {},
      'light.json': {},
      'dark.json': { ink: { $type: 'color', $value: '#000' } },
    },
    { themes: { light: ['light.json'], dark: ['dark.json'] } }
  );
  for (const [name, args] of [
    ['nearest_token', { value: '#000', mode: 'light' }],
    ['check_contrast', { foreground: 'ink', background: '#fff' }],
  ] as const) {
    const response = (await handleMcpMessage(async () => model, {
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    })) as { result: { content: { text: string }[] } };
    const result = JSON.parse(response.result.content[0].text);
    if (name === 'nearest_token') assert.deepEqual(result, []);
    else {
      assert.ok(result.light.error);
      assert.equal(result.dark.ratio, 21);
    }
  }
});
