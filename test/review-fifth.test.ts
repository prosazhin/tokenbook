import assert from 'node:assert/strict';
import { it } from 'node:test';
import { message, templateError, cleanTranslations, pickMessages } from '../src/i18n-custom.ts';
import { checkLocaleCode } from '../src/core/translations.ts';
import { checkTokens, validateValue } from '../src/core/check.ts';
import { fixture, modelFrom, resolvedConfig, px } from './helpers.ts';
import { formatTypographyFields } from '../src/core/format.ts';
import { designMd } from '../src/core/design-md.ts';
import { parse } from 'yaml';
import { readSettings, writeSettings, type Settings } from '../src/core/settings.ts';
import { parseInput } from '../src/core/token-input.ts';
import { replaceValue, setMember } from '../src/core/json-edit.ts';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';

const english = {
  en: { items: message<[number]>(['count'], '{count, plural, one {# item} other {# items}}') },
};
it('keeps English plural rules for missing translations', () => {
  assert.equal(pickMessages('site', english, { locale: 'fr', strings: {} }).items(0), '0 items');
});
it('falls back on unknown placeholders even in nested options', () => {
  assert.equal(
    pickMessages('site', english, {
      locale: 'fr',
      strings: { 'site.items': '{count, plural, other {{cout} articles}}' },
    }).items(2),
    '2 items'
  );
});
it('uses the default select branch for inherited keys', () => {
  assert.equal(message(['value'], '{value, select, other {unknown}}')('constructor'), 'unknown');
});
it('rejects duplicate choices', () =>
  assert.ok(templateError('{x, select, a {A} a {B} other {C}}')));
it('rejects misspelled plural categories', () =>
  assert.ok(templateError('{x, plural, onn {A} other {C}}')));
it('does not count inherited keys as translations', () =>
  assert.deepEqual(cleanTranslations({ constructor: 'bad' }, {}), {}));
it('drops broken closing braces from translated messages', () =>
  assert.deepEqual(cleanTranslations({ title: 'name}' }, { title: '{name}' }), {}));
it('isolates cached dictionaries using the same strings', () => {
  const locale = { locale: 'de', strings: {} };
  pickMessages('site', { en: { title: 'first' } }, locale);
  assert.equal(pickMessages('site', { en: { title: 'next' } }, locale).title, 'next');
});
it('rejects malformed locale subtags', () =>
  assert.throws(() => checkLocaleCode('de-12'), /language code/));
it('detects region case variants when adding locales', () =>
  assert.throws(() => checkLocaleCode('pt-br', ['pt-BR']), /already/));

for (const [type, value] of [
  ['shadow', []],
  ['gradient', []],
  ['border', { width: px(-1) }],
  ['strokeStyle', { dashArray: [px(-2)], lineCap: 'round' }],
  ['shadow', { blur: px(-1) }],
  ['typography', { fontSize: px(-1), lineHeight: -1 }],
  ['transition', { duration: { value: -1, unit: 's' } }],
] as const)
  it('flags invalid ' + type + ' ' + JSON.stringify(value), () => {
    assert.ok(validateValue(type, value).errors.length);
    assert.deepEqual(validateValue('shadow', { offsetX: px(-5), spread: px(-8) }).errors, []);
    assert.deepEqual(validateValue('transition', { delay: { value: -2, unit: 's' } }).errors, []);
  });
it('detects collisions with generated typography fields', async () => {
  const report = await checkTokens(
    await resolvedConfig({
      'tokens/base.json': {
        body: { $type: 'typography', $value: { fontSize: px(12) } },
        'body-font-size': { $type: 'dimension', $value: px(18) },
      },
    })
  );
  assert.ok(
    report.errors.some(
      (e) => e.code === 'duplicate-css-var' && e.message.includes('--body-font-size')
    )
  );
});
it('handles custom typography field names without invoking inherited methods', () => {
  assert.deepEqual(formatTypographyFields({ hasOwnProperty: 'foo', constructor: 'bar' }), {
    hasOwnProperty: 'foo',
    constructor: 'bar',
  });
});
it('exports transitions to DESIGN.md motion', async () => {
  const doc = designMd(
    await modelFrom({
      'tokens/base.json': {
        motion: {
          fade: {
            $type: 'transition',
            $value: {
              duration: { value: 0.2, unit: 's' },
              delay: { value: 5, unit: 'ms' },
              timingFunction: [0, 0, 1, 1],
            },
          },
        },
      },
    })
  );
  assert.deepEqual(parse(doc.split('---\n')[1]).motion?.fade, {
    duration: '200ms',
    delay: '5ms',
    timingFunction: 'cubic-bezier(0, 0, 1, 1)',
  });
});

const files = {
  'tokenbook.config.json': { source: ['tokens.json'], pages: [] },
  'tokens.json': { a: { $type: 'number', $value: 1 } },
  'themes/a.json': {},
};
it('preserves explicit opt-out from pages after changing title', async () => {
  const file = join(await fixture(files), 'tokenbook.config.json');
  await writeSettings(file, { ...(await readSettings(file)), title: 'New' });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).pages, []);
});
it('saves non-Latin theme names produced by Figma import', async () => {
  const file = join(await fixture(files), 'tokenbook.config.json');
  await writeSettings(file, {
    ...(await readSettings(file)),
    themes: [{ name: 'тёмная', files: ['themes/a.json'], surface: '' }],
  });
  assert.equal((await readSettings(file)).themes[0].name, 'тёмная');
});
for (const [label, patch] of [
  [
    'repeated version address',
    {
      versions: [
        { name: 'old', url: '/v1' },
        { name: 'new', url: '/v1' },
      ],
    },
  ],
  ['missing version host', { versions: [{ name: 'old', url: 'https://' }] }],
  [
    'absolute translation path with whitespace',
    { translations: { fr: ' /tmp/translation.json ' } },
  ],
] satisfies [string, Partial<Settings>][])
  it('settings reject ' + label, async () => {
    const file = join(await fixture(files), 'tokenbook.config.json');
    const previous = await readFile(file, 'utf8');
    const settings = await readSettings(file);
    await assert.rejects(writeSettings(file, { ...settings, ...patch }));
    assert.equal(await readFile(file, 'utf8'), previous);
  });
it('keeps CRLF in inserted and replaced JSON', () => {
  const text = '{\r\n  "a": 1\r\n}\r\n';
  const value = Array.from({ length: 50 }, (_, i) => i);
  for (const changed of [setMember(text, [], 'b', value), replaceValue(text, ['a'], value)])
    assert.doesNotMatch(changed, /(?<!\r)\n/);
});
it('rejects empty coordinates in editor bezier input', () =>
  assert.throws(() => parseInput('cubicBezier', '0,,0,1,1', [])));
it('accepts fractional number shorthand when creating a token', () =>
  assert.equal(parseInput('number', '.5', undefined), 0.5));
it('preserves quoted commas in manually entered font lists', () => {
  assert.deepEqual(parseInput('fontFamily', '"A, B", Arial', []), ['A, B', 'Arial']);
  assert.deepEqual(parseInput('fontFamily', "'A, B', Arial", []), ['A, B', 'Arial']);
});
it('keeps extra dimension properties when editing a size', () => {
  assert.deepEqual(parseInput('dimension', '8px', { ...px(4), custom: 'x' }), {
    ...px(8),
    custom: 'x',
  });
});
