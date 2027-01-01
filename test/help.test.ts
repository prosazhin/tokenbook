import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { AUDIT_CHECKS } from '../src/core/features.ts';
import { initFiles, parseHex } from '../src/core/init.ts';
import { getHelpMessages, HELP_TOPICS, helpAnchor, type HelpTopic } from '../src/i18n-help.ts';
import { BUILT_IN_LOCALES, BUNDLED_LOCALES } from '../src/i18n-locales.ts';
import { resolvedConfig } from './helpers.ts';

describe('help', () => {
  it('has every topic in every bundled language with unique block ids', () => {
    const english = getHelpMessages('en');
    for (const locale of [...BUILT_IN_LOCALES, ...BUNDLED_LOCALES]) {
      const help = getHelpMessages(locale);
      if (locale !== 'en') assert.notEqual(help.title, english.title);
      for (const topic of HELP_TOPICS) {
        const { title, lead, blocks } = help.topics[topic];
        assert.ok(title && lead && blocks.length > 0, `${locale}/${topic}`);
        const ids = blocks.map((block) => block.id);
        assert.equal(new Set(ids).size, ids.length, `${locale}/${topic}: repeated block id`);
        assert.deepEqual(
          ids,
          english.topics[topic].blocks.map((block) => block.id)
        );
      }
    }
  });

  it('links related instructions to existing sections in every bundled language', () => {
    for (const locale of [...BUILT_IN_LOCALES, ...BUNDLED_LOCALES]) {
      const { topics } = getHelpMessages(locale);
      const anchors = new Set<string>(HELP_TOPICS);
      for (const topic of HELP_TOPICS) {
        const { blocks }: HelpTopic = topics[topic];
        for (const { id, related } of blocks) {
          const anchor = helpAnchor(topic, id);
          assert.ok(!anchors.has(anchor), anchor);
          anchors.add(anchor);
          if (!related) continue;
          assert.ok(related.label.trim(), anchor);
          assert.ok(
            topics[related.topic].blocks.some((b) => b.id === related.block),
            anchor
          );
        }
      }
    }
  });

  it('uses a token format example that passes check in every bundled language', async () => {
    for (const locale of [...BUILT_IN_LOCALES, ...BUNDLED_LOCALES]) {
      const example = getHelpMessages(locale).topics.tokens.blocks.find(
        ({ id }) => id === 'format'
      );
      assert.ok(example?.code, locale);
      const config = await resolvedConfig({ 'tokens/example.json': example.code }, { locale });
      const report = await checkTokens(config);
      assert.equal(report.tokens, 1, locale);
      assert.deepEqual(report.errors, [], locale);
      assert.deepEqual(report.warnings, [], locale);
    }
  });

  it('describes every audit check under its own anchor', () => {
    for (const locale of [...BUILT_IN_LOCALES, ...BUNDLED_LOCALES]) {
      const ids = getHelpMessages(locale).topics.audit.blocks.map((block) => block.id);
      for (const check of AUDIT_CHECKS) assert.ok(ids.includes(check), `${locale}: ${check}`);
    }
  });

  it('keeps help anchors for the settings topics', () => {
    const ids = getHelpMessages('en').topics.settings.blocks.map((block) => block.id);
    for (const topic of ['project', 'generate', 'show', 'import', 'agents'])
      assert.ok(ids.includes(topic));
  });
});

describe('initFiles', () => {
  it('parses colors', () => {
    assert.deepEqual(parseHex('#2563eb'), [37, 99, 235]);
    assert.deepEqual(parseHex('f00'), [255, 0, 0]);
    assert.equal(parseHex('blue'), null);
  });

  it('adds themes only with a dark theme', () => {
    const plain = initFiles({ title: 'x', locale: 'en' });
    assert.ok(!('tokens/themes/dark.json' in plain));
    assert.ok(!JSON.parse(plain['tokenbook.config.json']).themes);
    const dark = initFiles({ title: 'x', locale: 'en', dark: true });
    assert.ok('tokens/themes/dark.json' in dark);
    assert.ok(!JSON.parse(dark['tokens/base.json']).color.bg);
  });

  it('skips starter tokens when they are imported', () => {
    const files = initFiles({ title: 'x', locale: 'en', tokens: 'none' });
    assert.deepEqual(Object.keys(files), ['tokenbook.config.json']);
  });

  it('switches AI off', () => {
    const config = JSON.parse(
      initFiles({ title: 'x', locale: 'en', ai: false })['tokenbook.config.json']
    );
    assert.equal(config.mcp, 'off');
    assert.equal(config.publish.agents, false);
  });
});
