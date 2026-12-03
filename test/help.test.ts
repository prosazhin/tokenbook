import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AUDIT_CHECKS } from '../src/core/features.ts';
import { initFiles, parseHex } from '../src/core/init.ts';
import { getHelpMessages, HELP_TOPICS } from '../src/i18n-help.ts';

describe('help', () => {
  it('has every topic in both languages with unique block ids', () => {
    for (const locale of ['ru', 'en']) {
      const help = getHelpMessages(locale);
      for (const topic of HELP_TOPICS) {
        const { title, lead, blocks } = help.topics[topic];
        assert.ok(title && lead && blocks.length > 0, `${locale}/${topic}`);
        const ids = blocks.map((block) => block.id);
        assert.equal(new Set(ids).size, ids.length, `${locale}/${topic}: repeated block id`);
      }
    }
  });

  it('describes every audit check under its own anchor', () => {
    for (const locale of ['ru', 'en']) {
      const ids = getHelpMessages(locale).topics.audit.blocks.map((block) => block.id);
      for (const check of AUDIT_CHECKS) assert.ok(ids.includes(check), `${locale}: ${check}`);
    }
  });

  it('keeps help anchors for the settings topics', () => {
    const ids = getHelpMessages('en').topics.settings.blocks.map((block) => block.id);
    for (const topic of ['project', 'show', 'import', 'agents']) assert.ok(ids.includes(topic));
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
