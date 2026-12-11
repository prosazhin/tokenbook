import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { contextFiles } from '../src/core/context.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { replaceReferences, ruleKeysFor, setHeadingLevel } from '../src/core/rules.ts';
import { renderRule } from '../src/ui/markdown.ts';
import { modelFrom, px, resolvedConfig, srgb } from './helpers.ts';

const tokens = {
  'tokens/a.json': {
    color: {
      $type: 'color',
      text: { primary: { $value: { ...srgb(0, 0, 0), hex: '#000000' } } },
      bg: { $value: { ...srgb(1, 1, 1), hex: '#ffffff' } },
    },
    font: {
      body: {
        $type: 'typography',
        $value: {
          fontFamily: 'Inter',
          fontSize: px(16),
          lineHeight: 1.5,
          fontWeight: 400,
          letterSpacing: px(0),
        },
      },
    },
  },
};

const rules = {
  'rules/index.md': '# Principles\n\nUse {color.text.primary} for text.\n',
  'rules/color.md': 'Colors are semantic.',
  'rules/color.text.md':
    '## Do\n\n- {color.text.primary} on {color.bg}\n\n## Don’t\n\n- `{color.bg}` as text',
  'rules/font.body.md': 'Body copy: {font.body}.',
};

describe('rule helpers', () => {
  it('replaces references outside code only', () => {
    const text = 'Use {a.b} and `{a.b}`\n```\n{a.b}\n```\n{x}';
    const result = replaceReferences(text, (id) => (id === 'a.b' ? 'A' : null));
    assert.equal(result, 'Use A and `{a.b}`\n```\n{a.b}\n```\n{x}');
  });

  it('aligns headings to the top level, not inside code fences', () => {
    assert.equal(
      setHeadingLevel('## A\n```\n# b\n```\n### C', 4),
      '#### A\n```\n# b\n```\n##### C'
    );
    assert.equal(setHeadingLevel('# A\n###### B', 3), '### A\n###### B');
    assert.equal(setHeadingLevel('no headings', 3), 'no headings');
  });

  it('preserves code in tilde fences and longer backtick fences', () => {
    const code = [
      '   ~~~markdown',
      '# {a.b}',
      '   ~~~~',
      '````markdown',
      '```',
      '# {a.b}',
      '````',
    ].join('\n');
    const markdown = `## {a.b}\n${code}\n### {a.b}`;
    assert.equal(
      replaceReferences(markdown, () => 'A'),
      `## A\n${code}\n### A`
    );
    assert.equal(setHeadingLevel(markdown, 3), `### {a.b}\n${code}\n#### {a.b}`);
  });

  it('replaces references in quoted prose while preserving quoted fenced code', () => {
    const markdown = '> Use {a.b}\n> > ~~~json\n> > "{a.b}"\n> > ~~~\n\nUse {a.b}';
    assert.equal(
      replaceReferences(markdown, () => 'A'),
      '> Use A\n> > ~~~json\n> > "{a.b}"\n> > ~~~\n\nUse A'
    );
    assert.equal(
      replaceReferences('> ~~~\n> {a.b}\n\nUse {a.b}', () => 'A'),
      '> ~~~\n> {a.b}\n\nUse A'
    );
  });

  it('lists rule keys from group to token', () => {
    assert.deepEqual(ruleKeysFor(['color', 'text', 'primary']), [
      'color',
      'color.text',
      'color.text.primary',
    ]);
  });
});

describe('rules in the model', () => {
  it('reads rules/*.md by default and keys them by file name', async () => {
    const model = await modelFrom({ ...tokens, ...rules });
    assert.deepEqual(Object.keys(model.rules).sort(), [
      'color',
      'color.text',
      'font.body',
      'index',
    ]);
    assert.equal(model.rules.color, 'Colors are semantic.');
  });

  it('works without a rules folder and with a custom glob', async () => {
    assert.deepEqual((await modelFrom(tokens)).rules, {});
    const model = await modelFrom(
      { ...tokens, 'docs/guide/color.md': 'Custom.' },
      { rules: ['docs/guide/*.md'] }
    );
    assert.deepEqual(model.rules, { color: 'Custom.' });
  });

  it('renders rules for the site: links to token cards, do/don’t headings', async () => {
    const model = await modelFrom({ ...tokens, ...rules });
    const html = renderRule(model.rules['color.text'], model, '/docs');
    assert.match(html, /<h3 class="tb-rule-do">Do<\/h3>/);
    assert.match(html, /<h3 class="tb-rule-dont">Don’t<\/h3>/);
    assert.match(
      html,
      /<a href="\/docs\/tokens\?token=color\.text\.primary"><code>color\.text\.primary<\/code><\/a>/
    );
    // Обычные ссылки: basePath и слэш — как в next.config (next/link добавил бы их сам).
    assert.match(
      renderRule(model.rules['color.text'], model, '', { basePath: '/ds', trailingSlash: true }),
      /href="\/ds\/tokens\/\?token=color\.text\.primary"/
    );
    // В коде ссылка не подставляется.
    assert.match(html, /<code>\{color\.bg\}<\/code> as text/);
  });

  it('puts rules into tokens.md and tokens.json', async () => {
    const model = await modelFrom({ ...tokens, ...rules });
    const files = contextFiles(model);
    const md = files['tokens.md'];
    assert.match(
      md,
      /## Guidelines\n\n### Principles\n\nUse `var\(--color-text-primary\)` for text\./
    );
    assert.match(md, /## Colors\n\nColors are semantic\./);
    assert.match(md, /### Guidelines: `color\.text`\n\n#### Do/);
    // Стиль текста — по имени: у typography нет одной переменной.
    assert.match(md, /Body copy: `font\.body`\./);
    assert.match(files['llms.txt'], /usage rules and design guidelines/);
    assert.deepEqual(JSON.parse(files['tokens.json']).rules, model.rules);
  });
});

describe('rules in check', () => {
  it('warns about rule files that match nothing', async () => {
    const config = await resolvedConfig({ ...tokens, ...rules, 'rules/colour.md': 'Typo.' });
    const report = await checkTokens(config);
    assert.deepEqual(
      report.warnings.map((issue) => issue.code),
      ['unknown-rule-target']
    );
    assert.match(report.warnings[0].file!, /colour\.md$/);
  });

  it('accepts section ids and warns when an explicit glob matches nothing', async () => {
    const config = await resolvedConfig(
      { ...tokens, 'rules/colors.md': 'Section.' },
      { sections: [{ id: 'colors', tokens: ['color'] }] }
    );
    assert.deepEqual((await checkTokens(config)).warnings, []);
    const empty = await resolvedConfig(tokens, { rules: ['nope/*.md'] });
    assert.deepEqual(
      (await checkTokens(empty)).warnings.map((issue) => issue.code),
      ['no-rules']
    );
  });

  it('has global and component rules in the example', async () => {
    const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
    assert.ok(model.rules.index);
    assert.ok(model.rules['component.button']);
  });
});
