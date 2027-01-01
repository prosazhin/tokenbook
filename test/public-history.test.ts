import assert from 'node:assert/strict';
import { join } from 'node:path';
import { it } from 'node:test';
import { parse } from 'yaml';
import * as api from '../src/index.ts';
import { designMd } from '../src/core/design-md.ts';
import { tokenHistory, visibleChangelog } from '../src/core/history.ts';
import { coverage, loadTranslations, localeTemplate } from '../src/core/translations.ts';
import { modelFrom, px, resolvedConfig, srgb } from './helpers.ts';

const side = { title: 'Old', count: 1 };
const type = { before: 'number', after: 'dimension' };
const token = {
  id: 'gap',
  type: 'dimension',
  cssVar: '--gap',
  replaces: 'internal.old',
  values: { dark: { css: '8px', ref: 'internal.base' } },
};
const diff = {
  format: 1,
  from: side,
  to: { title: 'New', count: 1 },
  added: [],
  removed: [],
  changed: [
    {
      id: 'gap',
      cssVar: '--gap',
      type,
      changes: [{ mode: 'dark', type, before: { css: '8' }, after: { css: '8px' } }],
    },
  ],
};

it('reads type changes by mode and rejects malformed snapshots with the filename', async () => {
  const config = await resolvedConfig({
    'valid.json': diff,
    'broken.json': {
      ...diff,
      changed: [
        { ...diff.changed[0], changes: [{ mode: 'dark', type: { before: 'number', after: 0 } }] },
      ],
    },
    'broken-root.json': {
      ...diff,
      changed: [{ ...diff.changed[0], type: { before: 0, after: 'dimension' } }],
    },
  });
  assert.deepEqual(await api.readChangelogFile(join(config.rootDir, 'valid.json')), diff);
  for (const name of ['broken.json', 'broken-root.json'])
    await assert.rejects(
      api.readChangelogFile(join(config.rootDir, name)),
      (e: Error) => e.message.includes(name) && e.message.includes('not a tokenbook diff')
    );
});

it('keeps history ordered and removes private names from both sides of renames', async () => {
  const config = await resolvedConfig({
    'tokenbook-changes/first.json': {
      ...diff,
      changed: [],
      added: [{ ...token, deprecated: true }],
      removed: [{ ...token, id: 'former', deprecated: 'Use gap' }],
    },
    'tokenbook-changes/latest.json': {
      ...diff,
      date: '2026-03-01',
      recordedAt: '2026-03-01T10:20:30.000+01:00',
    },
  });
  const original = await api.loadChangelog(config);
  const cleaned = visibleChangelog(original, ['internal'], new Set(['gap']));
  assert.doesNotMatch(JSON.stringify(cleaned), /internal/);
  assert.equal(tokenHistory(original).gap[1].renamedFrom, 'internal.old');
  const history = tokenHistory(cleaned);
  assert.deepEqual(
    history.gap.map((x) => x.title),
    ['10:20:30', 'Old → New']
  );
  assert.deepEqual(history.gap[0].changes[0].type, type);
  assert.deepEqual(history.gap[1].addedByMode, { dark: { css: '8px' } });
  assert.equal(history.former, undefined);
});

it('provides unique anchors for unnamed entries and respects disabled publication', async () => {
  const model = await modelFrom({
    'tokens/base.json': { gap: { $type: 'dimension', $value: px(8) } },
    'tokenbook-changes/a.json': { ...diff, name: '' },
    'tokenbook-changes/b.json': diff,
    'tokenbook-changes/c.json': diff,
  });
  assert.deepEqual(
    model.changelog.map((x) => x.id),
    ['c', 'b', 'changes']
  );
  assert.deepEqual(
    api.publishedModel({ ...model, publish: { ...model.publish, changelog: false } }).changelog,
    []
  );
  model.context.include.changelog = false;
  assert.deepEqual(api.tokensJsonData(model).changelog, undefined);
  assert.equal(model.changelog.length, 3);
});

it('retains the Markdown fence around a value containing backticks and a pipe', async () => {
  const model = await modelFrom({
    'tokens/base.json': { literal: { $type: 'string', $value: 'a`b|c' } },
    'rules/index.md': 'Read {literal} and {missing}.',
  });
  model.sections[0].description = 'Literal text';
  assert.match(api.llmsTxt(model), /Literal text/);
  const md = api.llmsFullTxt(model);
  assert.ok(md.includes('`` a`b\\|c ``'));
  assert.ok(md.includes('Read `var(--literal)` and {missing}.'));
  assert.match(md, /Literal text/);
  assert.ok(designMd(model).includes('Read `literal` and {missing}.'));
});

it('exports variant-specific colors, spacing and typography without empty YAML entries', async () => {
  const model = await modelFrom(
    {
      'tokens/base.json': {
        color: {
          $type: 'color',
          primary: { $value: srgb(0, 0, 0) },
          色: { $value: { colorSpace: 'display-p3', components: [1, 0, 0], alpha: 0.5 } },
        },
        space: {
          $type: 'dimension',
          none: { $value: '0' },
          gap: { $value: px(4) },
          fluid: { $value: '50%' },
        },
        title: {
          $type: 'typography',
          $value: { lineHeight: '24px', fontWeight: 'custom', fontFamily: 'Mono' },
        },
        empty: { $type: 'typography', $value: {} },
        invalid: { $type: 'duration', $value: 'slow' },
      },
      'themes/light.json': {},
      'themes/dark.json': {
        color: { primary: { $value: srgb(1, 1, 1) } },
        space: { gap: { $value: px(6) } },
      },
    },
    { themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] } }
  );
  const yaml = parse(designMd(model).split('---\n')[1]);
  assert.equal(yaml.colors['dark-primary'], '#ffffff');
  assert.equal(yaml.colors.token, 'rgb(255 0 0 / 0.5)');
  assert.equal(yaml.spacing['dark-gap'], '6px');
  assert.equal(yaml.spacing.none, '0px');
  assert.equal(yaml.spacing.fluid, undefined);
  assert.equal(yaml.typography.title.lineHeight, '24px');
  assert.equal(yaml.typography.empty, undefined);
  assert.equal(yaml.motion, undefined);
});

it('loads absolute locale paths and falls back on missing files without inflating coverage', async () => {
  const config = await resolvedConfig({ 'de.json': { 'site.cssPage': 'Stile', invalid: 'No' } });
  const custom = await loadTranslations({
    ...config,
    locale: 'de',
    translations: { de: join(config.rootDir, 'de.json') },
  });
  assert.deepEqual(custom, { 'site.cssPage': 'Stile' });
  assert.deepEqual(coverage(custom!), { done: 1, total: Object.keys(localeTemplate()).length });
  assert.ok(
    await loadTranslations({ ...config, locale: 'de', translations: { de: 'absent.json' } })
  );
  assert.equal(
    await loadTranslations({ ...config, locale: 'xy', translations: { xy: 'absent.json' } }),
    undefined
  );
});
