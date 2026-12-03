import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parse } from 'yaml';
import { contextFiles } from '../src/core/context.ts';
import { designMd } from '../src/core/design-md.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { modelFrom, srgb } from './helpers.ts';

describe('DESIGN.md', () => {
  it('writes the token front matter and sections in the order of the format', async () => {
    const text = designMd(await loadTokenbook('examples/pbstyles/tokenbook.config.json'));
    assert.match(text, /^---\nversion: "alpha"\nname: "pbstyles"\n/);
    // `primary` обязателен по формату.
    assert.match(text, /\n {2}primary: "#2563eb"\n/);
    assert.match(
      text,
      /\ntypography:\n(?: {2,}.*\n)*? {2}component-button-typography:\n {4}fontFamily: /
    );
    assert.match(text, /\n {4}fontWeight: 400\n {4}lineHeight: 1\.5\n/);
    const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    const order = [
      'Overview',
      'Colors',
      'Typography',
      'Layout',
      'Elevation & Depth',
      'Shapes',
      'Motion',
    ];
    assert.deepEqual(
      headings.filter((title) => order.includes(title)),
      order.filter((title) => headings.includes(title))
    );
  });

  it('uses the configured brand color, exports themed values and includes scoped rules', async () => {
    const text = designMd(await loadTokenbook('examples/pbstyles/tokenbook.config.json'));
    const yaml = parse(text.split('---\n')[1]);
    assert.equal(yaml.colors.primary, '#2563eb');
    assert.equal(yaml.colors['primary-300'], yaml.colors.primary);
    assert.equal(yaml.colors['dark-basic-0'], '#0f172a');
    assert.match(text, /## Colors\n\n### `colors`\n\nСмысловые цвета/);
    assert.match(text, /Шкалы `basic`, `primary`/);
    assert.match(text, /\n### `color.text`\n\n#### Можно/);
    assert.doesNotMatch(text, /^## (Можно|Нельзя)$/m);
  });

  it('keeps colliding names and omits empty values for tokens defined in only one theme', async () => {
    const model = await modelFrom(
      {
        'tokens/a.json': {
          color: {
            $type: 'color',
            'action-fill': { $value: srgb(1, 0, 0) },
            action: { fill: { $value: srgb(0, 0, 255) } },
          },
          duration: { $type: 'duration', slow: { $value: { value: 0.25, unit: 's' } } },
        },
        'themes/light.json': {},
        'themes/dark.json': { color: { exclusive: { $value: srgb(0, 255, 0) } } },
        'rules/color.md': 'Example:\n\n~~~yaml\ncolors:\n  text: red\n~~~',
      },
      {
        themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] },
      }
    );
    const text = contextFiles(model)['DESIGN.md'];
    const yaml = parse(text.split('---\n')[1]);
    assert.deepEqual(yaml.colors, {
      'action-fill': '#ff0000',
      'action-fill-2': '#0000ff',
      'dark-exclusive': '#00ff00',
    });
    assert.equal(yaml.motion.slow.duration, '250ms');
    assert.match(text, /~~~text\ncolors:/);
  });

  it('is one of the files for AI', async () => {
    const files = contextFiles(await loadTokenbook('examples/pbstyles/tokenbook.config.json'));
    assert.ok(files['DESIGN.md'].startsWith('---\n'));
    assert.match(files['llms.txt'], /\[DESIGN\.md\]\(\/DESIGN\.md\)/);
  });
});
