import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  contextFile,
  contextFiles,
  llmsTxt,
  publishedModel,
  tokensJsonData,
  tokensJson,
  tokensMarkdown,
} from '../src/core/context.ts';
import { buildModel, loadTokenbook } from '../src/core/load.ts';
import { cssFile } from '../src/core/css.ts';
import { allTokens } from '../src/core/tree.ts';
import { cssUsage, cssVarLabel } from '../src/core/usage.ts';
import { cli, fixture, modelFrom, px, resolvedConfig, srgb } from './helpers.ts';

const files = {
  'tokens/a.json': {
    color: {
      $type: 'color',
      white: { $value: { ...srgb(1, 1, 1), hex: '#ffffff' } },
      black: { $value: { ...srgb(0, 0, 0), hex: '#000000' } },
    },
    font: {
      size: { $type: 'dimension', 16: { $value: px(16) } },
      body: {
        $type: 'typography',
        $value: { fontSize: '{font.size.16}', fontWeight: 400, lineHeight: 1.5 },
      },
    },
  },
  'themes/light.json': { color: { bg: { $value: '{color.white}' } } },
  'themes/dark.json': { color: { bg: { $value: '{color.black}' } } },
};
const config = {
  title: 'Demo',
  description: 'Demo tokens',
  themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] },
  links: [{ title: 'GitHub', url: 'https://github.com/x/y' }],
};

describe('usage', () => {
  it('uses var() for plain tokens and declarations for typography', async () => {
    const model = await modelFrom(files, config);
    const tokens = model.sections.flatMap((s) =>
      s.groups.flatMap((g) => [...g.tokens, ...g.groups.flatMap((c) => c.tokens)])
    );
    const bg = tokens.find((t) => t.id === 'color.bg')!;
    const body = tokens.find((t) => t.id === 'font.body')!;
    assert.equal(cssUsage(bg), 'var(--color-bg)');
    assert.equal(cssVarLabel(bg), '--color-bg');
    assert.equal(
      cssUsage(body),
      'font-size: var(--font-body-font-size);\nfont-weight: var(--font-body-font-weight);\nline-height: var(--font-body-line-height);'
    );
    assert.equal(cssVarLabel(body), '--font-body-*');
  });
});

describe('context files', () => {
  it('writes llms.txt with sections and file links', async () => {
    const model = await modelFrom(files, config);
    const text = llmsTxt(model, { baseUrl: 'https://example.com/tokens/' });
    assert.match(text, /^# Demo\n\n> Demo tokens\n/);
    assert.match(text, /- \[tokens\.md\]\(https:\/\/example\.com\/tokens\/tokens\.md\)/);
    assert.match(text, /- \[Colors\]\(https:\/\/example\.com\/tokens\/tokens\/#color\): 3 tokens/);
    assert.match(text, /## Optional\n\n- \[GitHub\]\(https:\/\/github\.com\/x\/y\)/);
    assert.match(llmsTxt(model), /\(\/llms\.txt\)|\(\/tokens\.json\)/);
  });

  it('writes tokens.md with rules, themed and plain tables, text styles', async () => {
    const model = await modelFrom(files, config);
    const md = tokensMarkdown(model);
    assert.match(md, /Style only with these CSS variables: `color: var\(--color-bg\)`/);
    assert.match(md, /\| Token \| CSS variable \| light \| dark \|/);
    assert.match(
      md,
      /\| color\.bg \| `--color-bg` \| `#ffffff` ← color\.white \| `#000000` ← color\.black \|/
    );
    assert.match(md, /\| color\.white \| `--color-white` \| `#ffffff` \| {2}\|/);
    assert.match(md, /\| font\.size\.16 \| `--font-size-16` \| `16px` \| {2}\|/);
    assert.match(
      md,
      /- `font\.body` \(400 16px\/1\.5\): `font-size: var\(--font-body-font-size\); font-weight: var\(--font-body-font-weight\); line-height: var\(--font-body-line-height\);`/
    );
  });

  it('writes a flat, versioned tokens.json', async () => {
    const model = await modelFrom(files, config);
    const json = JSON.parse(tokensJson(model));
    assert.deepEqual(json, JSON.parse(JSON.stringify(tokensJsonData(model))));
    assert.equal(json.format, 1);
    assert.equal(json.version, model.version);
    assert.deepEqual(json.modes, ['light', 'dark']);
    assert.deepEqual(
      json.tokens.map((t: { id: string }) => t.id),
      ['color.white', 'color.black', 'color.bg', 'font.body', 'font.size.16']
    );
    const bg = json.tokens.find((t: { id: string }) => t.id === 'color.bg');
    assert.equal(bg.section, 'color');
    assert.equal(bg.themed, true);
    assert.deepEqual(bg.values.dark.aliases, ['color.black']);
    assert.equal(bg.values.light.css, '#ffffff');
    const body = json.tokens.find((t: { id: string }) => t.id === 'font.body');
    assert.deepEqual(body.references, ['font.size.16']);
    assert.deepEqual(
      json.tokens.find((t: { id: string }) => t.id === 'font.size.16').referencedBy,
      ['font.body']
    );
    assert.equal(contextFile(model, 'tokens.json'), tokensJson(model));
  });

  it('writes llms-full.txt as one file with the whole reference', async () => {
    const model = await modelFrom(files, config);
    const text = contextFile(model, 'llms-full.txt', { baseUrl: 'https://example.com/tokens/' });
    assert.match(text, /^# Demo\n\n> Demo tokens\n/);
    assert.match(text, /\| color\.bg \| `--color-bg` \|/);
    assert.match(text, /## Optional\n\n- \[GitHub\]\(https:\/\/github\.com\/x\/y\)/);
    assert.match(
      llmsTxt(model, { baseUrl: 'https://example.com/tokens/' }),
      /\(https:\/\/example\.com\/tokens\/llms-full\.txt\)/
    );
  });

  it('leaves out what is not published, even in the edit preview', async () => {
    const hidden = {
      ...config,
      sections: [{ id: 'font', tokens: ['font'], hidden: true }],
      publish: { rules: false },
    };
    const model = await modelFrom(files, hidden);
    const preview = await buildModel(await resolvedConfig(files, hidden), { preview: true });
    assert.equal(
      model.sections.some((s) => s.id === 'font'),
      false
    );
    assert.equal(
      preview.sections.some((s) => s.id === 'font'),
      true
    );
    assert.deepEqual(contextFiles(preview), contextFiles(model));
    assert.deepEqual(
      JSON.parse(contextFile(model, 'tokens.json')).tokens.map((t: { id: string }) => t.id),
      ['color.white', 'color.black', 'color.bg']
    );
  });

  it('keeps the ids of hidden tokens out of references', async () => {
    const linked = {
      'tokens/a.json': {
        palette: { $type: 'color', ink: { $value: { colorSpace: 'srgb', components: [0, 0, 0] } } },
        color: { $type: 'color', text: { $value: '{palette.ink}' } },
      },
    };
    const hidden = {
      sections: [
        { id: 'palette', tokens: ['palette'], hidden: true },
        { id: 'color', tokens: ['color'] },
      ],
    };
    for (const model of [
      await modelFrom(linked, hidden),
      await buildModel(await resolvedConfig(linked, hidden), { preview: true }),
    ]) {
      const [token] = JSON.parse(contextFile(model, 'tokens.json')).tokens;
      assert.equal(token.id, 'color.text');
      assert.equal(JSON.stringify(token).includes('palette.ink'), false);
      const published = publishedModel(model).sections[0].groups.flatMap(allTokens)[0];
      assert.deepEqual(published.references, []);
      assert.deepEqual(published.modes.default.aliases, []);
    }
  });

  it('keeps the rule text of a hidden section out of tokens.json', async () => {
    const rules = { 'rules/font.md': 'Secret font rule', 'rules/color.md': 'Color rule' };
    const hidden = { ...config, sections: [{ id: 'font', tokens: ['font'], hidden: true }] };
    for (const model of [
      await modelFrom({ ...files, ...rules }, hidden),
      await buildModel(await resolvedConfig({ ...files, ...rules }, hidden), { preview: true }),
    ]) {
      const json = JSON.parse(contextFile(model, 'tokens.json'));
      assert.deepEqual(Object.keys(json.rules), ['color']);
      assert.doesNotMatch(contextFiles(model)['tokens.md'], /Secret font rule/);
    }
  });

  it('keeps hidden data and disabled options out of both the exports and the public helpers', async () => {
    const model = await buildModel(
      await resolvedConfig(
        {
          ...files,
          'tokens/private.json': { private: { $type: 'color', ink: { $value: srgb(0, 0, 0) } } },
          'rules/color.md': 'Color rule',
        },
        {
          ...config,
          code: [{ label: 'SCSS', template: '${path}' }],
          sections: [{ id: 'private', tokens: ['private'], hidden: true }],
          contrast: [{ text: 'private.ink', background: 'color.white' }],
          context: {
            files: { 'tokens.json': false },
            include: { rules: false, code: false, links: false },
          },
        }
      ),
      { preview: true }
    );
    const options = { baseUrl: '/exports', siteUrl: '/docs/system' };
    const result = contextFiles(model, options);
    assert.equal(tokensJson(model, options), result['tokens.json']);
    assert.equal(tokensMarkdown(model, options), result['tokens.md']);
    assert.equal(llmsTxt(model, options), result['llms.txt']);
    assert.match(result['llms.txt'], /\(\/exports\/DESIGN\.md\)/);
    assert.match(result['llms.txt'], /\(\/docs\/system\/tokens\/#color\)/);
    assert.equal(tokensJsonData(model, options).sections[0].url.startsWith('/docs/system/'), true);
    for (const content of Object.values(result)) {
      assert.doesNotMatch(content, /private\.ink|Color rule|\bSCSS\b|github\.com\/x\/y/);
    }
    for (const file of ['llms.txt', 'llms-full.txt', 'tokens.md'] as const) {
      assert.doesNotMatch(result[file], /\/exports\/tokens\.json/);
    }
  });

  it('keeps typography values and extra CSS declarations in their own theme', async () => {
    const model = await modelFrom(
      {
        ...files,
        'themes/dark.json': {
          font: { body: { $value: { fontSize: px(20), letterSpacing: px(1) } } },
        },
      },
      config
    );
    const text = tokensMarkdown(model);
    assert.match(text, /- light \(400 16px\/1\.5\)/);
    assert.match(
      text,
      /- dark \(20px\): `font-size: var\(--font-body-font-size\); letter-spacing: var\(--font-body-letter-spacing\);`/
    );
    const body = tokensJsonData(model).tokens.find((token) => token.id === 'font.body')!;
    assert.match(body.values.dark.usage ?? '', /letter-spacing: var\(--font-body-letter-spacing\)/);
    assert.match(cssFile(model), /--font-body-letter-spacing: 1px;/);
  });

  it('escapes table cells', async () => {
    const model = await modelFrom({ 'tokens/a.json': { x: { $value: 'a|b' } } });
    assert.match(tokensMarkdown(model), /`a\\\|b`/);
  });

  it('covers every token of the pbstyles example', async () => {
    const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
    const result = contextFiles(model);
    const json = JSON.parse(result['tokens.json']);
    assert.equal(json.tokens.length, 293);
    assert.equal(new Set(json.tokens.map((t: { id: string }) => t.id)).size, 293);
    for (const token of json.tokens)
      assert.ok(
        result['tokens.md'].includes(`\`${token.id}\``) ||
          result['tokens.md'].includes(`| ${token.id}${token.deprecated ? ' (*устарел*' : ' |'}`),
        token.id
      );
  });
});

describe('cli context', () => {
  it('uses the configured context directory when --out is absent', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens/*.json'], context: { dir: 'ai-context' } },
      'tokens/a.json': { space: { $type: 'dimension', $value: px(4) } },
    });
    const result = cli('context', '--config', join(dir, 'tokenbook.config.json'));
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(join(dir, 'ai-context/tokens.json')));
    assert.match(result.stdout, /ai-context/);
  });

  it('writes all enabled files without Next.js', () => {
    const out = join(mkdtempSync(join(tmpdir(), 'tokenbook-ctx-')), 'out');
    const result = cli(
      'context',
      '--config',
      'examples/pbstyles/tokenbook.config.json',
      '--out',
      out
    );
    assert.equal(result.status, 0, result.stderr);
    for (const file of ['llms.txt', 'llms-full.txt', 'tokens.md', 'tokens.json', 'DESIGN.md'])
      assert.ok(existsSync(join(out, file)), file);
    assert.equal(JSON.parse(readFileSync(join(out, 'tokens.json'), 'utf8')).tokens.length, 293);
  });

  it('writes service text in the locale of the docs', async () => {
    const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
    const files = contextFiles(model);
    assert.match(
      files['llms.txt'],
      /Дизайн-токены в формате DTCG: 293 токена, 12 разделов, темы: light, dark\./
    );
    assert.match(files['llms.txt'], /## Разделы/);
    // «Optional» — ключевое слово llms.txt.
    assert.match(files['llms.txt'], /## Optional/);
    assert.match(files['tokens.md'], /^# pbstyles — дизайн-токены/);
    assert.match(files['tokens.md'], /## Правила\n\n- Стилизуйте только этими CSS-переменными/);
    assert.match(files['tokens.md'], /\| Токен \| CSS-переменная \| light \| dark \|/);
    assert.match(files['tokens.md'], /## Правила проекта\n/);
    assert.match(
      files['tokens.md'],
      /## Имена в коде\n\n- SCSS: `@include \{name\}`, например `@include h64`/
    );
    assert.match(files['tokens.md'], /## Контраст \(WCAG 2\.x\)/);
    assert.doesNotMatch(files['tokens.md'], /Themed tokens|Text styles —/);
  });
});
