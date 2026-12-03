import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { contextFile } from '../src/core/context.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { pageId } from '../src/core/pages.ts';
import { modelFrom, px, resolvedConfig } from './helpers.ts';

const FILES = {
  'tokens/a.json': { space: { 1: { $value: px(4), $type: 'dimension' } } },
  'pages/02-principles.md': 'Plain page without a heading.\n',
  'pages/01-Getting started.md': '# Getting started\n\nUse {space.1}.\n\n## Next\n\nText.\n',
};

describe('pages', () => {
  it('builds the address from the file name', () => {
    assert.equal(pageId('/x/01-Getting started.md'), 'getting-started');
    assert.equal(pageId('/x/принципы.md'), 'принципы');
    assert.equal(pageId('/x/--.md'), '');
  });

  it('loads pages in file order, with the title from the first heading', async () => {
    const { pages } = await modelFrom(FILES);
    assert.deepEqual(
      pages.map((page) => [page.id, page.title]),
      [
        ['getting-started', 'Getting started'],
        ['principles', 'principles'],
      ]
    );
    assert.equal(pages[0].markdown, 'Use {space.1}.\n\n## Next\n\nText.');
    assert.equal(pages[1].markdown, 'Plain page without a heading.');
  });

  it('lists pages in llms.txt and puts their text into llms-full.txt', async () => {
    const model = await modelFrom(FILES);
    assert.match(
      contextFile(model, 'llms.txt', { baseUrl: '/docs' }),
      /- \[Getting started\]\(\/docs\/getting-started\/\)/
    );
    const full = contextFile(model, 'llms-full.txt');
    assert.match(full, /## Getting started\n\nUse `var\(--space-1\)`\.\n\n### Next/);
  });

  it('loads pages in the example and allows projects without pages', async () => {
    assert.deepEqual((await modelFrom({ 'tokens/a.json': FILES['tokens/a.json'] })).pages, []);
    const model = await loadTokenbook('examples/pbstyles/tokenbook.config.json');
    assert.deepEqual(
      model.pages.map((page) => page.id),
      ['getting-started', 'workflows']
    );
  });
});

describe('pages check', () => {
  const issues = async (files: Record<string, unknown>, config = {}) => {
    const report = await checkTokens(await resolvedConfig(files, config));
    return [...report.errors, ...report.warnings].map((issue) => issue.code);
  };

  it('passes for valid pages', async () => {
    assert.deepEqual(await issues(FILES), []);
  });

  it('rejects addresses taken by a service page, a section or another page', async () => {
    assert.deepEqual(await issues({ ...FILES, 'pages/rules.md': '# Rules' }), ['invalid-page-id']);
    assert.deepEqual(await issues({ ...FILES, 'pages/space.md': '# Space' }), ['invalid-page-id']);
    assert.deepEqual(await issues({ ...FILES, 'pages/03-principles.md': '# Again' }), [
      'invalid-page-id',
    ]);
    assert.deepEqual(await issues({ ...FILES, 'pages/constructor.md': '# Ok' }), []);
  });

  it('warns when the configured globs match nothing', async () => {
    assert.deepEqual(
      await issues({ 'tokens/a.json': FILES['tokens/a.json'] }, { pages: ['docs/*.md'] }),
      ['no-pages']
    );
  });
});

describe('versions check', () => {
  const issues = async (versions: unknown) => {
    const report = await checkTokens(
      await resolvedConfig({ 'tokens/a.json': FILES['tokens/a.json'] }, { versions } as never)
    );
    return [...report.errors, ...report.warnings].map((issue) => issue.code);
  };

  it('accepts paths and addresses, rejects the rest and repeats', async () => {
    assert.deepEqual(
      await issues([
        { name: 'latest', url: '/' },
        { name: '1.2.0', url: '/v1.2.0/' },
        { name: '1.0.0', url: 'https://old.example.com/' },
      ]),
      []
    );
    assert.deepEqual(await issues([{ name: '1.0', url: 'v1.0/' }]), ['invalid-version']);
    assert.deepEqual(await issues([{ name: '', url: '/' }]), ['invalid-version']);
    assert.deepEqual(
      await issues([
        { name: 'a', url: '/' },
        { name: 'b', url: '/' },
      ]),
      ['invalid-version']
    );
  });
});

describe('usage check', () => {
  const issues = async (usage: unknown) => {
    const report = await checkTokens(
      await resolvedConfig({ 'tokens/a.json': FILES['tokens/a.json'], 'src/a.css': '.a {}' }, {
        usage,
      } as never)
    );
    return [...report.errors, ...report.warnings].map((issue) => issue.code);
  };

  it('warns about paths that do not exist', async () => {
    assert.deepEqual(await issues(['src']), []);
    assert.deepEqual(await issues(['src', 'app']), ['invalid-usage']);
    assert.deepEqual(await issues([5]), ['invalid-usage']);
  });
});
