import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { it } from 'node:test';
import * as api from '../src/index.ts';
import { fixture, px } from './helpers.ts';

it('lists editable files relative to the project and rejects invalid replacements without writing', async () => {
  const cwd = await fixture({
    'docs/config.json': { source: ['tokens.json'], themes: { dark: ['dark.json'] } },
    'docs/tokens.json': '{}',
    'docs/dark.json': '{}',
    'docs/rules/index.md': 'Original',
    'docs/other.json': 'untouched',
  });
  const source = 'docs/config.json';
  assert.deepEqual(await api.editableFiles(source, cwd), [
    { path: 'tokens.json', kind: 'tokens' },
    { path: 'dark.json', kind: 'themes' },
    { path: 'rules/index.md', kind: 'rules' },
    { path: 'config.json', kind: 'config' },
  ]);
  await assert.rejects(api.writeEditable(source, 'tokens.json', '{', cwd), SyntaxError);
  assert.equal(await api.readEditable(source, 'tokens.json', cwd), '{}');
  await assert.rejects(api.readEditable(source, 'other.json', cwd), /Not an editable file/);
  await assert.rejects(api.writeEditable(source, 'other.json', '{}', cwd), /Not an editable file/);
  assert.equal(await readFile(join(cwd, 'docs/other.json'), 'utf8'), 'untouched');
  await api.writeEditable(source, 'rules/index.md', 'New', cwd);
  assert.equal(await api.readEditable(source, 'rules/index.md', cwd), 'New\n');
  await api.writeEditable(source, 'rules/index.md', '', cwd);
  assert.equal(await api.readEditable(source, 'rules/index.md', cwd), '');
  await api.writeEditable(source, 'dark.json', '{ }\n', cwd);
  assert.equal(await api.readEditable(source, 'dark.json', cwd), '{ }\n');
});

it('records only a non-empty public diff and recovers the project without duplicating history', async () => {
  const cwd = await fixture({ 'base.json': '{}' });
  const source = { source: ['base.json'] };
  const config = await api.loadConfig(source, cwd);
  const before = await api.loadTokenbook(source, cwd);
  assert.equal(await api.writeChangelog(cwd, api.diffModels(before, before)), undefined);
  assert.deepEqual(await api.changelogFiles(config), []);
  await api.writeEditable(
    source,
    'base.json',
    JSON.stringify({ gap: { $type: 'dimension', $value: px(8) } }),
    cwd
  );
  const after = await api.loadTokenbook(source, cwd);
  const diff = api.diffModels(before, after, { name: 'v1' });
  const file = await api.writeChangelog(cwd, diff);
  assert.ok(file);
  await api.recoverProject(cwd);
  assert.deepEqual(await api.changelogFiles(config, false), []);
  assert.deepEqual(await api.changelogFiles(config), [file]);
  const recorded = await api.readChangelogFile(file);
  assert.deepEqual(recorded.added, diff.added);
  assert.equal(recorded.added[0].id, 'gap');
  assert.match(recorded.recordedAt!, /T\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/);
  assert.deepEqual(
    (await api.loadChangelog(config)).map((entry) => entry.id),
    ['v1']
  );
});

it('keeps reference errors typed at the public entry point', async () => {
  const cwd = await fixture({ 'tokens.json': { alias: { $type: 'number', $value: '{missing}' } } });
  await assert.rejects(api.loadTokenbook({ source: ['tokens.json'] }, cwd), (error) => {
    assert.ok(error instanceof api.TokenReferenceError);
    assert.equal(error.kind, 'unknown');
    assert.equal(error.ref, 'missing');
    assert.deepEqual(error.chain, ['alias']);
    return true;
  });
});

it('resolves rule and page paths, empty markdown and separate site and context bases', async () => {
  const cwd = await fixture({
    'tokens.json': { space: { gap: { $type: 'dimension', $value: px(8) } } },
    'rules/index.md': '\uFEFF\nUse {space.gap}.\n',
    'rules/space.md': '  \n',
    'pages/02-start.md': '# Start\n\nBody',
    'pages/01-!!!.md': 'No slug',
  });
  const source = { source: ['tokens.json'] };
  const config = await api.loadConfig(source, cwd);
  assert.equal((await api.ruleFiles(config)).get(api.OVERVIEW_RULE), join(cwd, 'rules/index.md'));
  assert.deepEqual(await api.loadRules(config), { index: 'Use {space.gap}.' });
  assert.deepEqual((await api.pageFiles(config)).map(api.pageId), ['', 'start']);
  assert.deepEqual(await api.loadPages(config), [
    { id: 'start', title: 'Start', markdown: 'Body' },
  ]);
  const model = await api.loadTokenbook(source, cwd);
  const urls = { baseUrl: '/assets///', siteUrl: 'https://example.org/docs/' };
  assert.equal(api.contextUrl('tokens.json', urls), '/assets/tokens.json');
  assert.equal(api.changelogUrl(urls), 'https://example.org/docs/changelog/');
  assert.equal(
    api.sectionUrl({ ...model.sections[0], id: 'a/b' }, urls),
    'https://example.org/docs/tokens/#a%2Fb'
  );
  const full = api.llmsFullTxt(model, urls);
  assert.match(full, /space\.gap/);
  assert.match(full, /8px/);
  assert.ok(full.includes('](/assets/tokens.json)'));
  assert.ok(full.includes('Use `var(--space-gap)`.'));
});

it('uses the same typography fields for CSS, token groups and public examples', async () => {
  const cwd = await fixture({
    'tokens.json': {
      font: {
        title: {
          $type: 'typography',
          $value: {
            fontFamily: 'Inter',
            fontSize: px(18),
            fontWeight: 500,
            lineHeight: 1.4,
            letterSpacing: px(1),
          },
        },
      },
    },
  });
  const model = await api.loadTokenbook({ source: ['tokens.json'] }, cwd);
  const group = model.sections[0].groups[0];
  const [token] = api.allTokens(group);
  assert.equal(api.countTokens(group), 1);
  assert.deepEqual(api.typographyFields(token, 'absent'), []);
  assert.equal(api.fieldVar(token, 'fontSize'), '--font-title-font-size');
  const [block] = api.cssBlocks(model);
  assert.equal(block.selector, ':root');
  assert.equal(block.count, 5);
  assert.ok(block.css.includes('--font-title-font-size: 18px;'));
  for (const field of api.typographyFields(token)) {
    const variable = api.fieldVar(token, field);
    assert.ok(block.css.includes(variable + ':'));
    assert.ok(api.cssUsage(token).includes('var(' + variable + ')'));
  }
});

it('distinguishes weak text from unavailable contrast and honors disabled audit checks', async () => {
  const cwd = await fixture({
    'tokens.json': {
      color: {
        $type: 'color',
        ink: { $value: '#fff' },
        paper: { $value: '#fff' },
        clear: { $value: '#ffffff80' },
      },
    },
  });
  const model = await api.loadTokenbook({ source: ['tokens.json'] }, cwd);
  const contrast = api.computeContrast(
    api.modelTokens(model).map((row) => row.token),
    ['default', 'absent'],
    {},
    {
      contrast: ['paper', 'clear', 'missing'].map((name) => ({
        text: 'color.ink',
        background: 'color.' + name,
      })),
    }
  );
  assert.equal(contrast.length, 2);
  assert.equal(contrast[1].results.default.translucent, true);
  assert.equal(contrast[1].results.default.ratio, null);
  assert.deepEqual(api.textContrastIssues({ ...model, contrast }), [
    { text: 'color.ink', background: 'color.paper', modes: ['default'], min: 1, level: 'warning' },
  ]);
  assert.deepEqual(
    api.textContrastIssues({ ...model, contrast, audit: { ...model.audit, text: false } }),
    []
  );
});
