import assert from 'node:assert/strict';
import { it } from 'node:test';
import { buildImpact, formatImpactMarkdown } from '../src/core/impact.ts';
import { compareAudit, measurements } from '../src/core/impact-audit.ts';
import { buildModel, diffModels } from '../src/index.ts';
import { modelFrom, px, resolvedConfig } from './helpers.ts';

it('distinguishes weak borders from failures and missing measurements', async () => {
  const model = await modelFrom(
    {
      'second.json': { color: { border: { success: { $value: '#000' } } } },
      'tokens/base.json': {
        color: {
          $type: 'color',
          border: {
            input: { $value: '#eee' },
            default: { $value: '#eee' },
            strong: { $value: '#000' },
            success: { $value: 'var(--external)' },
          },
          bg: { $value: '#fff' },
        },
        duration: { $type: 'duration', fade: { $value: { value: 250, unit: 'ms' } } },
      },
    },
    {
      themes: { light: [], second: ['second.json'] },
      contrast: [{ text: 'color.border.success', background: 'color.bg' }],
    }
  );
  const results = [...measurements(model).values()];
  const borders = results.filter((item) => item.kind === 'nonText' && item.mode === 'light');
  assert.deepEqual(Object.fromEntries(borders.map((item) => [item.tokens[0], item.level])), {
    'color.border.default': 'info',
    'color.border.input': 'warning',
    'color.border.strong': 'ok',
    'color.border.success': 'unknown',
  });
  assert.ok(results.some((x) => x.kind === 'reducedMotion'));
  assert.equal(results.find((x) => x.kind === 'text')?.level, 'unknown');
  const report = compareAudit(model, model);
  assert.ok(
    report.findings
      .filter((x) => x.mode === 'light' && (x.kind === 'text' || x.kind === 'nonText'))
      .every(
        (x) => x.status === (x.tokens[0] === 'color.border.success' ? 'uncompared' : 'existing')
      )
  );
});

it('formats a change in themes and field types with explicit limits on audit and usage', async () => {
  const from = await modelFrom({
    'tokens/base.json': { size: { $type: 'dimension', $value: px(8) } },
  });
  const config = await resolvedConfig(
    {
      'tokens/base.json': {
        size: {
          $type: 'typography',
          $value: {
            fontFamily: 'Mono',
            fontSize: px(16),
            lineHeight: 1.5,
            fontWeight: 400,
            letterSpacing: px(0),
          },
        },
      },
      'dark.json': {},
    },
    { themes: { default: [], dark: ['dark.json'] }, audit: { grid: false } }
  );
  const to = await buildModel(config);
  const report = await buildImpact(from, to, diffModels(from, to), config);
  const md = formatImpactMarkdown({ ...report, git: { base: 'main', head: null, dirty: null } });
  assert.ok(md.includes('HEAD `unknown` (working tree status unknown)'));
  assert.ok(md.includes('Themes: `default` → `default, dark`'));
  assert.ok(md.includes('"fontSize":"16px"'));
  assert.ok(md.includes('Not scanned.'));
  assert.ok(md.includes('Audit settings changed.'));
  assert.ok(
    formatImpactMarkdown({ ...report, git: { base: 'main', head: 'abc', dirty: true } }).includes(
      '+ local changes'
    )
  );
});

it('shows a clean audit separately from an unscanned codebase', async () => {
  const config = await resolvedConfig({
    'tokens/a.json': { size: { $type: 'dimension', $value: px(8) } },
  });
  const model = await buildModel(config);
  const md = formatImpactMarkdown(
    await buildImpact(model, model, diffModels(model, model), config)
  );
  assert.match(md, /No findings in the compared checks/);
  assert.match(md, /No value or definition changes/);
  assert.match(md, /Not scanned/);
});
