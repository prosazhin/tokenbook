import assert from 'node:assert/strict';
import { it } from 'node:test';
import { generateFile } from '../src/core/css.ts';
import { contextFiles } from '../src/core/context.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { scanUsage } from '../src/core/scan.ts';
import { modelTokens } from '../src/core/tree.ts';
import { modelFrom, px } from './helpers.ts';

const CONFIG = 'examples/pbstyles/tokenbook.config.json';

it('previews component tokens and resolves their values through both themes', async () => {
  const model = await loadTokenbook(CONFIG);
  const section = model.sections.find(({ id }) => id === 'components');
  assert.equal(section?.view, 'table');
  const tokens = new Map(modelTokens(model).map(({ token }) => [token.id, token]));
  const fill = tokens.get('component.button.fill');
  assert.deepEqual(fill?.references, ['color.primary.300']);
  assert.equal(fill?.modes.light.css, '#2563eb');
  assert.equal(fill?.modes.dark.css, '#60a5fa');
  assert.deepEqual(tokens.get('component.button.radius')?.references, ['rounded.8']);
  assert.equal(tokens.get('component.button.radius')?.modes.light.css, '8px');
  assert.equal(tokens.get('component.button.padding')?.modes.light.css, '0.75rem');
  assert.equal(tokens.get('component.button.outline')?.modes.light.css, '2px solid #2563eb');
  assert.equal(
    tokens.get('component.banner.background')?.modes.light.css,
    'linear-gradient(90deg, #2563eb 0%, color(display-p3 0.32 0.24 0.85) 100%)'
  );
  assert.equal(
    tokens.get('motion.transition.fade')?.modes.light.css,
    '180ms cubic-bezier(0.2, 0, 0, 1) 0ms'
  );
});

it('shows token usage in code and generates every configured style format', async () => {
  const model = await loadTokenbook(CONFIG);
  const report = await scanUsage(model, { cwd: 'examples/pbstyles', paths: ['src'] });
  assert.ok(report.used.some(({ id }) => id === 'component.button.radius'));
  assert.ok(report.hardcoded.some(({ value }) => value === '8px'));
  assert.deepEqual(
    model.generate.map(({ format }) => format),
    ['tailwind', 'css', 'scss', 'less', 'swift', 'android']
  );
  for (const { format } of model.generate) assert.ok(generateFile(model, format).trim());
});

it('generates context for a project without themes', async () => {
  const model = await modelFrom({
    'tokens/base.json': { space: { $type: 'dimension', gap: { $value: px(8) } } },
  });
  assert.deepEqual(model.modes, ['default']);
  const files = contextFiles(model);
  assert.doesNotMatch(files['tokens.md'], /Themed tokens/);
  assert.match(files['tokens.md'], /\| Token \| CSS variable \| Value \| References \|/);
  assert.equal(JSON.parse(files['tokens.json']).tokens[0].id, 'space.gap');
});
