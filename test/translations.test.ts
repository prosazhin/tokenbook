import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { llmsTxt } from '../src/core/context.ts';
import { readTranslationData, saveTranslation } from '../src/core/project-assets.ts';
import { buildModel } from '../src/core/load.ts';
import { loadConfig } from '../src/core/token-sources.ts';
import { readSettings, writeSettings } from '../src/core/settings.ts';
import { checkLocaleCode, localeTemplate } from '../src/core/translations.ts';
import { cleanTranslations, reviveMessages, translationsFor } from '../src/i18n-custom.ts';
import bundled from '../src/locales/index.ts';
import { getEditMessages } from '../src/i18n-edit.ts';
import { getMessages } from '../src/i18n.ts';
import { clientText, type ClientText } from '../src/ui/client-text.ts';
import { fixture } from './helpers.ts';

const files = {
  'tokenbook.config.json': JSON.stringify({
    title: 'Demo',
    locale: 'en',
    source: ['tokens/*.json'],
  }),
  'tokens/a.json': {
    space: { $type: 'dimension', 4: { $value: { value: 4, unit: 'px' } } },
  },
};

describe('translations', () => {
  it('covers the published interface and editor in each bundled language', () => {
    const template = localeTemplate();
    const shared = new Set([
      'site.agentsMcp.clients.claude.title',
      'site.agentsMcp.clients.cursor.title',
      'site.agentsMcp.clients.codex.title',
      'site.cssPage',
      'ui.languageNames.ru',
      'ui.languageNames.en',
      'ui.brandLabel',
      'audit.checks.text.levels.aaa',
      'audit.checks.text.levels.aa',
      'audit.checks.text.levels.unknown',
    ]);
    for (const [locale, strings] of Object.entries(bundled)) {
      const valid = cleanTranslations(strings, template);
      for (const key of Object.keys(template)) {
        if (/^(site|ui|audit|edit)\./.test(key) && !shared.has(key)) {
          assert.ok(valid[key], `${locale}: ${key}`);
        }
      }
    }
  });

  it('builds the template from the English dictionaries', () => {
    const template = localeTemplate();
    assert.equal(template['site.theme'], 'Theme');
    assert.equal(typeof template['edit.settingsPage.save'], 'string');
    assert.equal(
      Object.keys(template).some((key) => key.startsWith('audit.')),
      true
    );
  });

  it('puts translated strings over English and keeps the rest', () => {
    const de = getMessages({ locale: 'de', strings: { 'site.theme': 'Thema' } });
    assert.equal(de.theme, 'Thema');
    assert.equal(de.language, getMessages('en').language);
    assert.equal(getMessages('ru').theme, 'Тема');
    assert.equal(getMessages('xx').theme, 'Theme');
  });

  it('keeps the same locale isolated across projects in server and client text', async () => {
    const dir = await fixture({
      ...files,
      'a.json': { locale: 'de', source: ['tokens/*.json'], translations: { de: 'de-a.json' } },
      'b.json': { locale: 'de', source: ['tokens/*.json'], translations: { de: 'de-b.json' } },
      'de-a.json': {
        'site.overview': 'Übersicht A',
        'site.copy': 'Kopieren A',
        'edit.settingsPage.save': 'Speichern A',
        'context.tokensHeading': 'Token A',
      },
      'de-b.json': {
        'site.overview': 'Übersicht B',
        'site.copy': 'Kopieren B',
        'edit.settingsPage.save': 'Speichern B',
        'context.tokensHeading': 'Token B',
      },
    });
    const configs = await Promise.all(
      ['a.json', 'b.json'].map((file) => loadConfig(join(dir, file)))
    );
    const [a, b, bundled] = await Promise.all([
      buildModel(configs[0]),
      buildModel(configs[1]),
      buildModel({ ...configs[0], translations: undefined }),
    ]);
    assert.equal(getMessages(a).overview, 'Übersicht A');
    assert.equal(getMessages(b).overview, 'Übersicht B');
    assert.equal(getMessages(bundled).overview, 'Übersicht');
    assert.equal(getMessages(a).overview, 'Übersicht A');
    for (const [model, name] of [
      [a, 'A'],
      [b, 'B'],
    ] as const) {
      assert.ok(llmsTxt(model).includes(`## Token ${name}\n`));
      const text = reviveMessages(clientText(model)) as ClientText;
      assert.equal(text.site.copy, `Kopieren ${name}`);
      const strings = translationsFor(model.strings, ['site', 'edit']);
      assert.equal(
        getEditMessages({ locale: model.locale, strings }).settingsPage.save,
        `Speichern ${name}`
      );
    }
  });

  it('accepts only language codes that are not built in', () => {
    assert.equal(checkLocaleCode('pt-BR'), 'pt-BR');
    assert.throws(() => checkLocaleCode('ru'), /built in/);
    assert.throws(() => checkLocaleCode('Deutsch'), /language code/);
    assert.throws(() => checkLocaleCode('de', ['de']), /already/);
  });

  it('adds to a translation file that is not in the config yet and keeps a broken one', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    await saveTranslation(source, { code: 'de', strings: { 'site.theme': 'Thema' } });
    const next = await saveTranslation(source, {
      code: 'de',
      strings: { 'site.language': 'Sprache' },
    });
    assert.equal(next.done, 2);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'locales/de.json'), 'utf8')), {
      'site.theme': 'Thema',
      'site.language': 'Sprache',
    });

    writeFileSync(join(dir, 'locales/de.json'), '{ oops');
    await assert.rejects(
      saveTranslation(source, { code: 'de', strings: { 'site.theme': 'Thema' } }),
      /Cannot read the translation/
    );
    assert.equal(readFileSync(join(dir, 'locales/de.json'), 'utf8'), '{ oops');
  });

  it('merges concurrent saves and never rewrites a token file as a translation', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    await Promise.all([
      saveTranslation(source, { code: 'de', strings: { 'site.theme': 'Thema' } }),
      saveTranslation(source, { code: 'de', strings: { 'site.language': 'Sprache' } }),
    ]);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'locales/de.json'), 'utf8')), {
      'site.theme': 'Thema',
      'site.language': 'Sprache',
    });

    const tokenPath = 'tokens.json';
    const original = '{"size":{"$type":"number","$value":1}}\n';
    writeFileSync(join(dir, tokenPath), original);
    writeFileSync(source, JSON.stringify({ source: [tokenPath], translations: { de: tokenPath } }));
    await assert.rejects(
      saveTranslation(source, { code: 'de', strings: { 'site.theme': 'Thema' } }),
      /output would overwrite or become a project input/
    );
    assert.equal(readFileSync(join(dir, tokenPath), 'utf8'), original);
  });

  it('saves a translation next to the config, merges later parts and loads it', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    const first = await saveTranslation(source, {
      code: 'de',
      strings: { 'site.theme': 'Thema', 'nope.key': 'x', 'site.language': '' },
    });
    assert.equal(first.path, 'locales/de.json');
    assert.equal(first.done, 1);
    await assert.rejects(
      saveTranslation(source, { code: 'de', strings: { 'nope.key': 'x' } }),
      /no strings/
    );
    const saved = JSON.parse(readFileSync(join(dir, 'locales/de.json'), 'utf8'));
    assert.deepEqual(saved, { 'site.theme': 'Thema' });

    // Файл подключается из конфига; пока язык не в конфиге, данных для скачивания нет.
    assert.deepEqual((await readTranslationData(source, 'de')).translation, {});
    await writeSettings(source, {
      ...(await readSettings(source)),
      translations: { de: 'locales/de.json' },
      locale: 'de',
      locales: ['de', 'ru', 'en'],
    });
    const config = JSON.parse(readFileSync(source, 'utf8'));
    assert.deepEqual(config.translations, { de: 'locales/de.json' });
    assert.equal(config.locale, 'de');
    const model = await buildModel(await loadConfig(source));
    assert.equal(model.locale, 'de');
    assert.deepEqual(model.locales, ['de', 'ru', 'en']);
    assert.equal(getMessages(model).theme, 'Thema');
    assert.deepEqual((await readTranslationData(source, 'de')).translation, {
      'site.theme': 'Thema',
    });
    const more = await saveTranslation(source, {
      code: 'de',
      strings: { 'site.language': 'Sprache' },
    });
    assert.equal(more.done, 2);
    const updated = await buildModel(await loadConfig(source));
    assert.equal(getMessages(updated).language, 'Sprache');
    assert.equal(getMessages(model).language, 'Language');
  });

  it('check: reports a missing translation file and a wrong code', async () => {
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': JSON.stringify({
        source: ['tokens/*.json'],
        locale: 'en',
        translations: { de: 'locales/missing.json', Deutsch: 'x.json' },
      }),
    });
    const config = await loadConfig(join(dir, 'tokenbook.config.json'));
    const codes = (await checkTokens(config)).errors.map((issue) => issue.code).sort();
    assert.deepEqual(codes, ['translation-code', 'translation-file']);
  });
});
