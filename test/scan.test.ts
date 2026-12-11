import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { auditEntries, auditTokens, formatAuditReport } from '../src/core/audit.ts';
import { formatUsageReport, scanUsage } from '../src/core/scan.ts';
import { fixture, modelFrom, px, srgb } from './helpers.ts';

const model = () =>
  modelFrom({
    'tokens/a.json': {
      color: {
        $type: 'color',
        blue: { 600: { $value: srgb(37 / 255, 99 / 255, 235 / 255) } },
        red: { 600: { $value: srgb(1, 0, 0) } },
        primary: { $value: '{color.blue.600}' },
        accent: { $value: '{color.primary}' },
      },
      space: {
        $type: 'dimension',
        4: { $value: px(4) },
        old: { $value: px(5), $deprecated: 'Use space.4' },
      },
      font: {
        body: {
          $type: 'typography',
          $value: { fontFamily: 'Inter', fontSize: px(16), fontWeight: 400, lineHeight: 1.5 },
        },
      },
    },
  });

describe('scanUsage', () => {
  it('does not take link anchors for colours and reads #rgba', async () => {
    const cwd = await fixture({
      'src/a.tsx': [
        '<a href="#add">Add</a>',
        "<use href={'#fade'} />",
        '.mask { mask: url(#bed); }',
        "document.querySelector('#cafe');",
        '.b { color: #F00F; }',
      ].join('\n'),
    });
    const report = await scanUsage(await model(), { cwd, paths: ['src'] });
    assert.deepEqual(report.hardcoded, [
      { file: 'src/a.tsx', line: 5, value: '#F00F', token: undefined },
    ]);
  });

  it('finds tokens used through var(), follows aliases and ignores declarations', async () => {
    const cwd = await fixture({
      'src/a.css': '.a { color: var(--color-accent); font-size: var(--font-body-font-size); }',
      'src/b.tsx': "const x = 'var(--space-old)'; // var(--color-red-600)",
      'src/c.css': ':root { --color-red-600: #f00; }',
      'node_modules/pkg/d.css': '.d { color: var(--color-red-600); }',
    });
    const report = await scanUsage(await model(), { cwd, paths: ['src'] });
    assert.equal(report.files, 3);
    assert.deepEqual(report.used.map((item) => item.id).sort(), [
      'color.accent',
      'color.red.600',
      'font.body',
      'space.old',
    ]);
    // blue.600 и primary используются через accent.
    assert.deepEqual(report.unused, ['space.4']);
    assert.deepEqual(report.deprecated, [{ id: 'space.old', files: 1 }]);
  });

  it('reports hex and px that match a token, skips comments and unknown px', async () => {
    const cwd = await fixture({
      'a.css': [
        '.a { color: #2563EB; margin: 4px; padding: 3px; border-color: #ABCDEF; }',
        '/* #2563eb 4px */',
        '.b { color: #f00; width: 0px; }',
      ].join('\n'),
    });
    const report = await scanUsage(await model(), { cwd, paths: ['.'] });
    // Одно значение у токена и его алиасов: подсказка — первый из них.
    assert.match(report.hardcoded[0].token ?? '', /^color\.(blue\.600|primary|accent)$/);
    assert.deepEqual(report.hardcoded.slice(1), [
      { file: 'a.css', line: 1, value: '#ABCDEF', token: undefined },
      { file: 'a.css', line: 1, value: '4px', token: 'space.4' },
      { file: 'a.css', line: 3, value: '#f00', token: 'color.red.600' },
    ]);
    assert.match(formatUsageReport(report), /a\.css:1 {2}#2563EB {2}→ color\./);
  });

  it('accepts a single file', async () => {
    const cwd = await fixture({ 'a.css': '.a { color: var(--color-red-600); }', 'b.css': '' });
    const report = await scanUsage(await model(), { cwd, paths: ['a.css'] });
    assert.equal(report.files, 1);
    assert.equal(report.used.length, 1);
  });

  it('counts each file once and keeps findings attached to their source across batches', async () => {
    const files = Array.from({ length: 65 }, (_, index) => `src/file-${index}.css`);
    const cwd = await fixture(
      Object.fromEntries(
        files.map((file, index) => [
          file,
          `${'\n'.repeat(index)}.a { margin: 4px; padding: var(--space-old); }`,
        ])
      )
    );
    const report = await scanUsage(await model(), { cwd, paths: ['src', files[0]] });
    assert.equal(report.files, files.length);
    assert.deepEqual(report.used, [{ id: 'space.old', uses: files.length, files: files.length }]);
    assert.deepEqual(report.deprecated, [{ id: 'space.old', files: files.length }]);
    assert.deepEqual(
      report.hardcoded.toSorted((a, b) => a.line - b.line),
      files.map((file, index) => ({ file, line: index + 1, value: '4px', token: 'space.4' }))
    );
  });
});

describe('usage in the audit', () => {
  it('is absent without a scan and becomes a review item with findings', async () => {
    const tokens = await model();
    assert.equal(auditTokens(tokens).usage, null);

    const cwd = await fixture({ 'a.css': '.a { color: #2563eb; margin: var(--space-old); }' });
    const report = await scanUsage(tokens, { cwd, paths: ['.'] });
    const audit = auditTokens(tokens, report);
    assert.equal(audit.usage?.level, 'info');
    assert.ok(auditEntries(audit).some((entry) => entry.id === 'usage'));
    const text = formatAuditReport(tokens, audit);
    assert.match(text, /Token usage in code/);
    assert.match(text, /space\.old {2}deprecated/);
    assert.match(text, /a\.css:1 {2}#2563eb → /);
  });

  it('is fine when every token is in the code and nothing is hand-written', async () => {
    const tokens = await modelFrom({
      'tokens/a.json': { space: { $type: 'dimension', 4: { $value: px(4) } } },
    });
    const cwd = await fixture({ 'a.css': '.a { margin: var(--space-4); }' });
    const audit = auditTokens(tokens, await scanUsage(tokens, { cwd, paths: ['.'] }));
    assert.equal(audit.usage?.level, 'ok');
  });
});
