import assert from 'node:assert/strict';
import { existsSync, lstatSync, readFileSync, statSync, symlinkSync, utimesSync } from 'node:fs';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { checkTokens } from '../src/core/check.ts';
import { environment, parseEnvFile } from '../src/core/env.ts';
import {
  createToken,
  deleteToken,
  readRule,
  readToken,
  RuleRevisionError,
  tokenCreateOptions,
  updateToken,
  writeRule,
} from '../src/core/edit.ts';
import {
  findValue,
  formatJson,
  removeMember,
  replaceValue,
  setMember,
} from '../src/core/json-edit.ts';
import { generateFile } from '../src/core/css.ts';
import { buildModel, loadTokenbook } from '../src/core/load.ts';
import {
  saveLogo,
  saveTranslation,
  writeContext,
  writeGenerated,
} from '../src/core/project-assets.ts';
import { loadConfig } from '../src/core/token-sources.ts';
import {
  patchSettings,
  readSettings,
  SettingsRevisionError,
  writeSettings,
} from '../src/core/settings.ts';
import { parseInput, valueInput } from '../src/core/token-input.ts';
import { modelTokens } from '../src/core/tree.ts';
import { renderPage } from '../src/ui/markdown.ts';
import { fixture, modelFrom } from './helpers.ts';

const tokens = `{
  "color": {
    "$type": "color",
    "white": { "$value": { "colorSpace": "srgb", "components": [1, 1, 1], "hex": "#ffffff" } },
    "black": {
      "$value": { "colorSpace": "srgb", "components": [0, 0, 0], "hex": "#000000" },
      "$description": "Text"
    }
  },
  "space": {
    "$type": "dimension",
    "4": { "$value": { "value": 4, "unit": "px" } }
  }
}
`;
const config = `{
  "title": "Demo",
  "locale": "en",
  "source": ["tokens/*.json"],
  "rules": ["rules/*.md"]
}
`;
const files = {
  'tokenbook.config.json': config,
  'tokens/a.json': tokens,
  'rules/index.md': 'Use {color.black}.',
};
const read = (dir: string, name: string) => readFileSync(join(dir, name), 'utf8');

describe('json-edit', () => {
  it('replaces one value and keeps the rest of the text', () => {
    const next = replaceValue(tokens, ['space', '4', '$value', 'value'], 8);
    assert.equal(next, tokens.replace('"value": 4', '"value": 8'));
    assert.deepEqual(findValue(tokens, ['nope']), null);
  });

  it('adds and removes members next to the others', () => {
    const added = setMember(tokens, ['space', '4'], '$description', 'Gap');
    assert.deepEqual(JSON.parse(added).space['4'].$description, 'Gap');
    assert.equal(removeMember(added, ['space', '4'], '$description'), tokens);
    assert.equal(removeMember(tokens, ['space', '4'], 'missing'), tokens);
  });

  it('formats like prettier: short values inline, long ones stacked', () => {
    assert.equal(formatJson({ a: [1, 2], b: { c: 1 } }), '{ "a": [1, 2], "b": { "c": 1 } }');
    assert.equal(formatJson({ a: 1 }, { expand: true }), '{\n  "a": 1\n}');
  });

  it('writes the example config back byte for byte', () => {
    const text = readFileSync('examples/pbstyles/tokenbook.config.json', 'utf8');
    assert.equal(`${formatJson(JSON.parse(text), { expand: true })}\n`, text);
  });
});

describe('token input', () => {
  it('shows simple values as one line and keeps complex ones as JSON', () => {
    assert.deepEqual(
      valueInput('color', { colorSpace: 'srgb', components: [1, 1, 1], hex: '#fff' }),
      {
        text: '#fff',
        json: false,
      }
    );
    assert.equal(valueInput('dimension', { value: 16, unit: 'px' }).text, '16px');
    assert.equal(valueInput('color', '{color.white}').text, '{color.white}');
    assert.equal(valueInput('shadow', { offsetX: 0 }).json, true);
  });

  it('reads colors, dimensions and aliases back into DTCG', () => {
    assert.deepEqual(parseInput('color', '#2563EB', {}), {
      colorSpace: 'srgb',
      components: [0.1451, 0.3882, 0.9216],
      hex: '#2563eb',
    });
    assert.deepEqual(parseInput('dimension', '1.5rem', { value: 1, unit: 'px' }), {
      value: 1.5,
      unit: 'rem',
    });
    assert.deepEqual(parseInput('dimension', '12', { value: 1, unit: 'rem' }), {
      value: 12,
      unit: 'rem',
    });
    assert.equal(parseInput('color', '{color.black}', {}), '{color.black}');
    assert.deepEqual(parseInput('dimension', '{"$ref":"#/space/4"}', undefined), {
      $ref: '#/space/4',
    });
    assert.deepEqual(parseInput('strokeStyle', '{"dashArray":[],"lineCap":"round"}', undefined), {
      dashArray: [],
      lineCap: 'round',
    });
    assert.deepEqual(parseInput('dimension', '12px', '{space.4}'), { value: 12, unit: 'px' });
    assert.equal(parseInput('string', 'abc', 'x'), 'abc');
  });

  it('explains what is wrong', () => {
    assert.throws(() => parseInput('color', '#12', {}), /#rgb/);
    assert.throws(() => parseInput('dimension', 'wide', { value: 1, unit: 'px' }), /Cannot read/);
  });

  it('keeps a string value valid, but lets a broken one be edited', () => {
    assert.equal(parseInput('strokeStyle', 'dashed', 'solid'), 'dashed');
    assert.throws(() => parseInput('strokeStyle', 'banana', 'solid'), /unknown stroke style/);
    assert.equal(parseInput('color', 'banana', '#fff'), 'banana');
  });
});

describe('rules', () => {
  it('reads, edits and creates rule files', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    assert.deepEqual(await readRule(source, 'index'), {
      content: 'Use {color.black}.',
      exists: true,
      file: 'rules/index.md',
    });
    assert.equal((await readRule(source, 'color')).exists, false);

    const created = await writeRule(source, 'color', '## Do\n\n- Use {color.white}\n\n');
    assert.deepEqual(created, { file: 'rules/color.md', created: true });
    assert.equal(read(dir, 'rules/color.md'), '## Do\n\n- Use {color.white}\n');
    const model = await loadTokenbook(source);
    assert.match(model.rules.color, /color\.white/);
  });

  for (const rules of [['rules/*.md', '!rules/space.sm.md'], []]) {
    it(`rejects hidden rule writes with rules = ${JSON.stringify(rules)}`, async () => {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens.json'], rules },
        'tokens.json': tokens,
      });
      const source = join(dir, 'tokenbook.config.json');
      const original = await readRule(source, 'space.sm');
      assert.equal(original.exists, false);
      await assert.rejects(
        writeRule(source, 'space.sm', 'Use 8px', undefined, original),
        /rules.*space\.sm\.md/
      );
      assert.equal(existsSync(join(dir, 'rules')), false);

      await fs.mkdir(join(dir, 'rules'));
      await fs.writeFile(join(dir, original.file), 'Hidden content');
      for (const expected of [await readRule(source, 'space.sm'), undefined]) {
        await assert.rejects(
          writeRule(source, 'space.sm', 'Replace', undefined, expected),
          /rules.*space\.sm\.md/
        );
        await assert.rejects(
          writeRule(source, 'space.sm', '', undefined, expected),
          /rules.*space\.sm\.md/
        );
        assert.equal(read(dir, original.file), 'Hidden content');
      }
    });
  }

  for (const rules of [undefined, ['rules/*.md'], ['rules/*.MD']]) {
    it(`creates and edits a visible rule with ${rules?.[0] ?? 'default settings'}`, async () => {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens.json'], rules },
        'tokens.json': tokens,
      });
      const source = join(dir, 'tokenbook.config.json');
      const original = await readRule(source, 'space.4');
      const created = await writeRule(source, 'space.4', 'First', undefined, original);
      assert.equal(created.created, true);
      const saved = await readRule(source, 'space.4');
      assert.deepEqual(saved, { file: original.file, exists: true, content: 'First\n' });
      const edited = await writeRule(source, 'space.4', 'Second', undefined, saved);
      assert.equal(edited.created, false);
      assert.equal((await readRule(source, 'space.4')).content, 'Second\n');
    });
  }

  it('does not create a file for a blank new rule', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    assert.equal((await writeRule(source, 'space', '  \n')).created, false);
    assert.equal((await readRule(source, 'space')).exists, false);
  });

  it('rejects a stale rule draft after a concurrent edit or creation', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    for (const key of ['index', 'new']) {
      const expected = await readRule(source, key);
      await writeRule(source, key, 'Saved in another tab', undefined, expected);
      await assert.rejects(
        writeRule(source, key, 'Stale draft', undefined, expected),
        RuleRevisionError
      );
      assert.equal(read(dir, `rules/${key}.md`), 'Saved in another tab\n');
    }
  });

  it('refuses keys that leave the rules folder', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    await assert.rejects(writeRule(source, '../outside', 'x'), /Invalid rule key/);
    await assert.rejects(writeRule(source, 'a/b', 'x'), /Invalid rule key/);
  });
});

describe('token editing', () => {
  it('reads the metadata shown on the card and updates every direct definition', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['base.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'base.json': {
        size: { type: 'number', value: 1, description: 'Base description', $deprecated: true },
      },
      'light.json': {},
      'dark.json': {
        size: { $value: 2, $description: 'Dark description', $deprecated: 'Dark only' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    let data = await readToken(source, 'size', 'number');
    assert.equal(data.description, 'Dark description');
    assert.equal(data.deprecated, 'Dark only');
    await updateToken(source, 'size', 'number', {
      revision: data.revision,
      values: { 'dark.json': '3' },
    });
    assert.equal(JSON.parse(read(dir, 'base.json')).size.description, 'Base description');
    assert.equal(JSON.parse(read(dir, 'dark.json')).size.$description, 'Dark description');
    data = await readToken(source, 'size', 'number');
    await updateToken(source, 'size', 'number', {
      revision: data.revision,
      description: 'New description',
      deprecated: false,
    });
    const model = await loadTokenbook(source);
    const [{ token }] = modelTokens(model);
    assert.equal(token.description, 'New description');
    assert.equal(token.deprecated, undefined);
    assert.equal(token.modes.light.css, '1');
    assert.equal(token.modes.dark.css, '3');
    assert.equal(JSON.parse(read(dir, 'base.json')).size.description, 'New description');
    assert.deepEqual(JSON.parse(read(dir, 'dark.json')).size, {
      $value: 3,
      $description: 'New description',
      $deprecated: false,
    });
    assert.ok(
      model.changelog.some((entry) =>
        entry.changed.some(
          ({ description }) =>
            description?.before === 'Dark description' && description.after === 'New description'
        )
      )
    );
  });

  it('rejects a metadata edit when the displayed theme inherits it from a different token', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['base.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'base.json': { library: { size: { $type: 'number', $value: 1, $description: 'Inherited' } } },
      'light.json': { alias: { size: { $type: 'number', $value: 2, $description: 'Local' } } },
      'dark.json': { alias: { $extends: '{library}' } },
    });
    const source = join(dir, 'tokenbook.config.json');
    const before = read(dir, 'light.json');
    const data = await readToken(source, 'alias.size', 'number');
    assert.equal(data.description, 'Inherited');
    await assert.rejects(
      updateToken(source, 'alias.size', 'number', { revision: data.revision, description: 'New' }),
      /inherits its metadata in the displayed theme/
    );
    assert.equal(read(dir, 'light.json'), before);
  });

  it('changes font weight between numbers and names', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': { weight: { $type: 'fontWeight', $value: 400 } },
    });
    const source = join(dir, 'tokenbook.config.json');
    for (const [input, expected] of [
      ['bold', 'bold'],
      ['700', 700],
      ['"regular"', 'regular'],
    ] as const) {
      await updateToken(source, 'weight', 'fontWeight', { values: { 'tokens.json': input } });
      assert.equal(JSON.parse(read(dir, 'tokens.json')).weight.$value, expected);
    }
  });

  it('shows inherited deprecation and writes an explicit exception when clearing it', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        sizes: {
          $type: 'dimension',
          $deprecated: 'Use the new scale',
          small: { $value: '4px' },
          large: { $value: '8px', $deprecated: true },
        },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const opened = await readToken(source, 'sizes.small', 'dimension');
    assert.equal(opened.deprecated, 'Use the new scale');

    const edited = JSON.parse(read(dir, 'tokens.json'));
    edited.sizes.$deprecated = 'Use the compact scale';
    await fs.writeFile(join(dir, 'tokens.json'), JSON.stringify(edited));
    await assert.rejects(
      updateToken(source, 'sizes.small', 'dimension', {
        revision: opened.revision,
        deprecated: false,
      }),
      /changed after you opened/
    );
    const current = await readToken(source, 'sizes.small', 'dimension');
    await updateToken(source, 'sizes.small', 'dimension', {
      revision: current.revision,
      deprecated: false,
    });
    const model = modelTokens(await loadTokenbook(source)).map(({ token }) => [
      token.id,
      token.deprecated,
    ]);
    assert.deepEqual(model, [
      ['sizes.small', undefined],
      ['sizes.large', true],
    ]);
    assert.equal(JSON.parse(read(dir, 'tokens.json')).sizes.small.$deprecated, false);
    assert.equal((await readToken(source, 'sizes.small', 'dimension')).deprecated, '');
    await updateToken(source, 'sizes.large', 'dimension', { deprecated: false });
    assert.equal((await readToken(source, 'sizes.large', 'dimension')).deprecated, '');
  });

  it('keeps the contents of an existing group when renaming a flat token to its name', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], nameSeparator: '-' },
      'tokens.json': {
        'group-next-child': { $type: 'number', $value: 5 },
        'group-old': { $type: 'number', $value: 1 },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    await updateToken(source, 'group.old', 'number', { name: 'next' });
    const model = await buildModel(await loadConfig(source));
    const values = Object.fromEntries(
      modelTokens(model).map(({ token }) => [token.id, token.modes.default.css])
    );
    assert.deepEqual(values, { 'group.next': '1', 'group.next.child': '5' });
  });

  it('rejects a rename that would remove a token only in one theme', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
        nameSeparator: '-',
      },
      'tokens.json': { 'group-old': { $type: 'number', $value: 1 } },
      'light.json': {},
      'dark.json': { 'group-next-child': { $type: 'number', $value: 5 } },
    });
    const source = join(dir, 'tokenbook.config.json');
    const before = read(dir, 'tokens.json');
    await assert.rejects(
      updateToken(source, 'group.old', 'number', { name: 'next' }),
      /would remove group\.old from dark/
    );
    assert.equal(read(dir, 'tokens.json'), before);
  });

  it('renames a token without retargeting a differently themed group with the same id', async () => {
    const dark = {
      old: { child: { $type: 'number', $value: 2 } },
      next: { child: { $type: 'number', $value: 3 } },
      alias: { $type: 'number', $value: '{old.child}' },
      pointer: { $type: 'number', $value: { $ref: '#/old/child/$value' } },
    };
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['base.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'base.json': {},
      'light.json': { old: { $type: 'number', $value: 1 } },
      'dark.json': dark,
      'rules/index.md': 'Use {old} and {old.child}. Example: `{old}`.\n',
    });
    const source = join(dir, 'tokenbook.config.json');
    await updateToken(source, 'old', 'number', { name: 'next' });
    assert.deepEqual(JSON.parse(read(dir, 'dark.json')), dark);
    assert.equal(read(dir, 'rules/index.md'), 'Use {next} and {old.child}. Example: `{old}`.\n');
    const current = modelTokens(await loadTokenbook(source));
    for (const id of ['alias', 'pointer']) {
      assert.equal(current.find(({ token }) => token.id === id)?.token.modes.dark.value, 2);
    }
    assert.deepEqual((await checkTokens(await loadConfig(source))).errors, []);
  });

  it('protects code and section selectors that would move unrelated tokens during a rename', async () => {
    for (const selector of [
      { code: [{ label: 'CSS', template: '--{path}', tokens: ['old'] }] },
      { sections: [{ id: 'group', tokens: ['old'] }] },
    ]) {
      const dir = await fixture({
        'tokenbook.config.json': {
          source: ['base.json'],
          themes: { light: ['light.json'], dark: ['dark.json'] },
          ...selector,
        },
        'base.json': {},
        'light.json': { old: { $type: 'number', $value: 1 } },
        'dark.json': { old: { child: { $type: 'number', $value: 2 } } },
      });
      await assert.rejects(
        updateToken(join(dir, 'tokenbook.config.json'), 'old', 'number', { name: 'next' }),
        /would change which tokens match/
      );
      assert.ok(JSON.parse(read(dir, 'light.json')).old);
      assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
    }
  });

  it('rejects moving an attached rule that would also change another themed group', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['base.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'base.json': {},
      'light.json': { old: { $type: 'number', $value: 1 } },
      'dark.json': { old: { child: { $type: 'number', $value: 2 } } },
      'rules/old.md': 'Use for this group.',
    });
    await assert.rejects(
      updateToken(join(dir, 'tokenbook.config.json'), 'old', 'number', { name: 'next' }),
      /would change which tokens use rules\/old.md/
    );
    assert.ok(JSON.parse(read(dir, 'light.json')).old);
    assert.equal(read(dir, 'rules/old.md'), 'Use for this group.');
    assert.equal(existsSync(join(dir, 'rules/next.md')), false);
  });

  it('keeps vendor metadata with JSON Pointers out of the Style Dictionary token tree', async () => {
    const metadata = { vendor: { $ref: '#/vendor/small', sample: '{small.value}' } };
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        small: { type: 'dimension', value: '4px' },
        large: { type: 'dimension', value: '{small.value}', attributes: metadata },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    assert.deepEqual(
      modelTokens(await loadTokenbook(source)).map(({ token }) => token.id),
      ['small', 'large']
    );
    await updateToken(source, 'small', 'dimension', { name: 'next' });
    const saved = JSON.parse(read(dir, 'tokens.json'));
    assert.deepEqual(saved.large.attributes, metadata);
    assert.equal(saved.large.value, '{next.value}');
    assert.equal(
      modelTokens(await loadTokenbook(source)).find(({ token }) => token.id === 'large')?.token
        .modes.default.css,
      '4px'
    );
  });

  it('edits a Style Dictionary group that contains a token named value', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        sizing: { value: { type: 'dimension', value: '4px' } },
        standalone: { value: { value: 2, unit: 'px' } },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const initial = modelTokens(await loadTokenbook(source));
    assert.deepEqual(
      initial.map(({ token }) => token.id),
      ['sizing.value', 'standalone']
    );
    await createToken(source, {
      id: 'sizing.large',
      type: 'dimension',
      file: 'tokens.json',
      value: '8px',
    });
    await updateToken(source, 'sizing.value', 'dimension', { values: { 'tokens.json': '6px' } });
    const saved = JSON.parse(read(dir, 'tokens.json'));
    assert.equal(saved.sizing.value.value, '6px');
    assert.equal(saved.sizing.large.value.value, 8);
    assert.deepEqual(saved.standalone.value, { value: 2, unit: 'px' });

    const dtcg = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        sizing: { value: { $type: 'dimension', $value: '4px' } },
        palette: { value: { primary: { $type: 'color', $value: '#fff' } } },
      },
    });
    const dtcgSource = join(dtcg, 'tokenbook.config.json');
    assert.deepEqual(
      modelTokens(await loadTokenbook(dtcgSource)).map(({ token }) => token.id),
      ['sizing.value', 'palette.value.primary']
    );
    await updateToken(dtcgSource, 'sizing.value', 'dimension', {
      values: { 'tokens.json': '6px' },
    });
    assert.equal(JSON.parse(read(dtcg, 'tokens.json')).sizing.value.$value, '6px');
  });

  it('keeps Style Dictionary tokens when editing and creating JSON Pointer values', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        small: { type: 'dimension', value: '4px' },
        large: { type: 'dimension', value: '12px' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    await updateToken(source, 'large', 'dimension', {
      values: { 'tokens.json': '{"$ref":"#/small"}' },
    });
    await createToken(source, {
      id: 'medium',
      type: 'dimension',
      file: 'tokens.json',
      value: '{"$ref":"#/small"}',
    });
    const saved = JSON.parse(read(dir, 'tokens.json'));
    assert.deepEqual(saved.large, { type: 'dimension', value: { $ref: '#/small' } });
    assert.deepEqual(saved.medium, saved.large);
    const model = modelTokens(await loadTokenbook(source));
    assert.deepEqual(
      model.map(({ token }) => [token.id, token.modes.default.css]),
      [
        ['small', '4px'],
        ['large', '4px'],
        ['medium', '4px'],
      ]
    );
  });

  it('renames mixed aliases without rewriting descriptions or extensions', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], nameSeparator: '-' },
      'tokens.json': {
        'layout-space-small': { $type: 'dimension', $value: '8px' },
        alias: {
          $type: 'dimension',
          $value: '{layout-space.small}',
          $description: 'An example with {layout-space.small}',
          $extensions: { vendor: { sample: '{layout-space.small}', $ref: '#/layout-space-small' } },
        },
        font: { $type: 'fontFamily', $value: 'Studio {layout-space.small}' },
      },
      'rules/index.md': 'Use {layout.space-small}.',
    });
    await updateToken(join(dir, 'tokenbook.config.json'), 'layout.space.small', 'dimension', {
      name: 'large',
    });
    const saved = JSON.parse(read(dir, 'tokens.json'));
    assert.equal(saved.alias.$value, '{layout-space.large}');
    assert.equal(saved.alias.$description, 'An example with {layout-space.small}');
    assert.equal(saved.font.$value, 'Studio {layout-space.small}');
    assert.deepEqual(saved.alias.$extensions.vendor, {
      sample: '{layout-space.small}',
      $ref: '#/layout-space-small',
    });
    assert.equal(read(dir, 'rules/index.md'), 'Use {layout.space-large}.\n');
  });

  it('updates inherited references when renaming their source token', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        code: [{ label: 'CSS', template: '{name}', tokens: ['child.old'] }],
      },
      'tokens.json': {
        base: { old: { $type: 'number', $value: 1 } },
        child: { $extends: '{base}' },
        replica: { $ref: '#/child' },
        alias: { $value: '{child.old}' },
        pointer: { $ref: '#/replica/old/$value' },
      },
      'rules/index.md': 'Use {replica.old}.',
    });
    const source = join(dir, 'tokenbook.config.json');
    await updateToken(source, 'base.old', 'number', { name: 'next' });
    const saved = JSON.parse(read(dir, 'tokens.json'));
    assert.equal(saved.alias.$value, '{child.next}');
    assert.equal(saved.pointer.$ref, '#/replica/next/$value');
    assert.deepEqual(JSON.parse(read(dir, 'tokenbook.config.json')).code[0].tokens, ['child.next']);
    assert.equal(read(dir, 'rules/index.md'), 'Use {replica.next}.\n');
  });

  it('moves direct, extended and referenced rules together with their source token', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        rules: ['rules/*.md', './docs/child.old.MD'],
      },
      'tokens.json': {
        base: { old: { $type: 'number', $value: 1 } },
        child: { $extends: '{base}' },
        replica: { $ref: '#/child' },
      },
      'rules/base.old.md': 'Use {child.old}.',
      'docs/child.old.MD': 'Use {replica.old}.',
      'rules/replica.old.md': 'Use {base.old}.',
      'rules/index.md': 'Overview {child.old}.',
    });
    const source = join(dir, 'tokenbook.config.json');
    const { revision } = await readToken(source, 'base.old', 'number');
    await updateToken(source, 'base.old', 'number', { name: 'next', revision });
    assert.deepEqual((await loadConfig(source)).rules, ['rules/*.md', './docs/child.next.MD']);
    assert.deepEqual((await loadTokenbook(source)).rules, {
      'base.next': 'Use {child.next}.',
      'child.next': 'Use {replica.next}.',
      'replica.next': 'Use {base.next}.',
      index: 'Overview {child.next}.',
    });
    for (const file of ['rules/base.old.md', 'docs/child.old.MD', 'rules/replica.old.md']) {
      assert.equal(existsSync(join(dir, file)), false);
    }
    const report = await checkTokens(await loadConfig(source));
    assert.equal(
      report.warnings.some(({ code }) => code === 'unknown-rule-target'),
      false
    );
  });

  for (const conflict of ['file', 'theme', 'pattern']) {
    it(`leaves all files intact on an inherited rule conflict (${conflict})`, async () => {
      const project = {
        'tokenbook.config.json': {
          source: ['tokens.json'],
          rules: conflict === 'pattern' ? ['rules/*.md', '!rules/child.next.md'] : ['rules/*.md'],
          themes: conflict === 'theme' ? { light: ['light.json'], dark: ['dark.json'] } : undefined,
        },
        'tokens.json': {
          base: { old: { $type: 'number', $value: 1 } },
          child: { $extends: '{base}' },
        },
        'light.json': {},
        'dark.json': { child: { old: { $type: 'number', $value: 2 } } },
        'rules/base.old.md': 'Use {base.old}.',
        'rules/child.old.md': 'Child only.',
        'rules/index.md': 'Overview {base.old}.',
        ...(conflict === 'file' ? { 'rules/child.next.md': 'Existing.' } : {}),
      };
      const dir = await fixture(project);
      const source = join(dir, 'tokenbook.config.json');
      await assert.rejects(
        updateToken(source, 'base.old', 'number', { name: 'next' }),
        conflict === 'theme' ? /child\.old/ : /child\.next\.md/
      );
      for (const [file, value] of Object.entries(project)) {
        assert.equal(read(dir, file), typeof value === 'string' ? value : JSON.stringify(value));
      }
      assert.equal(existsSync(join(dir, 'rules/base.next.md')), false);
      assert.equal(existsSync(join(dir, 'rules/child.next.md')), conflict === 'file');
      assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
    });
  }

  it('does not retarget a shared inherited reference with a different local override', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'tokens.json': {
        base: { old: { $type: 'number', $value: 1 } },
        child: { $extends: '{base}' },
        alias: { $value: '{child.old}' },
      },
      'light.json': {},
      'dark.json': { child: { old: { $type: 'number', $value: 2 } } },
    });
    const source = join(dir, 'tokenbook.config.json');
    const before = read(dir, 'tokens.json');
    await assert.rejects(updateToken(source, 'base.old', 'number', { name: 'next' }), /child\.old/);
    assert.equal(read(dir, 'tokens.json'), before);
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);

    const saved = JSON.parse(before);
    delete saved.alias;
    await fs.writeFile(join(dir, 'tokens.json'), JSON.stringify(saved));
    const config = JSON.parse(read(dir, 'tokenbook.config.json'));
    config.code = [{ label: 'CSS', template: '{name}', tokens: ['child.old'] }];
    await fs.writeFile(source, JSON.stringify(config));
    await assert.rejects(
      updateToken(source, 'base.old', 'number', { name: 'next' }),
      /code\.0\.tokens\.0 references child\.old/
    );
    assert.equal(read(dir, 'tokens.json'), JSON.stringify(saved));
    assert.equal(read(dir, 'tokenbook.config.json'), JSON.stringify(config));
  });

  it('refuses stale edits and deletions after the token changes on disk', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    const { revision } = await readToken(source, 'color.black', 'color');
    const changed = tokens.replace('"Text"', '"External edit"');
    await fs.writeFile(join(dir, 'tokens/a.json'), changed);
    await assert.rejects(
      updateToken(source, 'color.black', 'color', { revision, description: 'Old draft' }),
      /changed after you opened/
    );
    await assert.rejects(
      deleteToken(source, 'color.black', undefined, revision),
      /changed after you opened/
    );
    assert.equal(read(dir, 'tokens/a.json'), changed);
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
    const refreshed = await readToken(source, 'color.black', 'color');
    await updateToken(source, 'color.black', 'color', {
      revision: refreshed.revision,
      description: 'New draft',
    });
    assert.equal(JSON.parse(read(dir, 'tokens/a.json')).color.black.$description, 'New draft');
  });

  it('rejects ambiguous normalized names instead of changing a shadowed token', async () => {
    for (const key of ['space-small', 'space--small']) {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens.json'], nameSeparator: '-' },
        'tokens.json': {
          space: { small: { $type: 'dimension', $value: '4px' } },
          [key]: { $type: 'dimension', $value: '8px' },
        },
      });
      const source = join(dir, 'tokenbook.config.json');
      const before = read(dir, 'tokens.json');
      const conflict = new RegExp(`defined more than once in tokens.json.*#/space/small.*#/${key}`);
      await assert.rejects(readToken(source, 'space.small', 'dimension'), conflict);
      await assert.rejects(
        updateToken(source, 'space.small', 'dimension', { values: { 'tokens.json': '12px' } }),
        conflict
      );
      await assert.rejects(deleteToken(source, 'space.small'), conflict);
      assert.equal(read(dir, 'tokens.json'), before);
    }
  });

  it('protects inline config references when renaming', async () => {
    const dir = await fixture({
      'tokens.json': {
        paint: { $type: 'color', $value: '#111' },
        paper: { $type: 'color', $value: '#fff' },
      },
    });
    const source = {
      source: ['tokens.json'],
      designMd: { primary: 'paint' },
      themeSurface: { default: 'paint' },
      contrast: [{ text: 'paint', background: 'paper' }],
    };
    const before = read(dir, 'tokens.json');
    await assert.rejects(
      updateToken(source, 'paint', 'color', { name: 'ink' }, dir),
      /designMd.primary, themeSurface.default, contrast.0.text in the inline config/
    );
    assert.equal(read(dir, 'tokens.json'), before);
    assert.deepEqual(
      await updateToken(source, 'paper', 'color', { description: 'Background' }, dir),
      { id: 'paper' }
    );
  });

  it('keeps the overview in place when renaming the root index token', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], rules: ['rules/index.md'] },
      'tokens.json': { index: { $type: 'number', $value: 1 } },
      'rules/index.md': 'Project overview {index}.',
    });
    const source = join(dir, 'tokenbook.config.json');
    const { revision } = await readToken(source, 'index', 'number');
    await updateToken(source, 'index', 'number', { name: 'xs', revision });
    assert.deepEqual((await loadConfig(source)).rules, ['rules/index.md']);
    assert.deepEqual((await loadTokenbook(source)).rules, { index: 'Project overview {xs}.' });
    assert.equal(existsSync(join(dir, 'rules/xs.md')), false);
    await updateToken(source, 'xs', 'number', { name: 'index' });
    assert.equal(read(dir, 'rules/index.md'), 'Project overview {index}.\n');
  });

  it('rejects turning a token rule into the project overview before writing', async () => {
    const settings = { source: ['tokens.json'] };
    const data = { size: { $type: 'number', $value: 1 } };
    const dir = await fixture({
      'tokenbook.config.json': settings,
      'tokens.json': data,
      'rules/size.md': 'Use {size}.',
    });
    const source = join(dir, 'tokenbook.config.json');
    await assert.rejects(
      updateToken(source, 'size', 'number', { name: 'index' }),
      /rules\/size\.md.*overview/
    );
    assert.equal(read(dir, 'tokenbook.config.json'), JSON.stringify(settings));
    assert.equal(read(dir, 'tokens.json'), JSON.stringify(data));
    assert.equal(read(dir, 'rules/size.md'), 'Use {size}.');
    assert.equal(existsSync(join(dir, 'rules/index.md')), false);
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
  });

  it('moves a nested index rule in both directions', async () => {
    const dir = await fixture({
      ...files,
      'rules/space.4.md': 'Use {space.4}.',
    });
    const source = join(dir, 'tokenbook.config.json');
    await updateToken(source, 'space.4', 'dimension', { name: 'index' });
    assert.equal(read(dir, 'rules/space.index.md'), 'Use {space.index}.\n');
    await updateToken(source, 'space.index', 'dimension', { name: 'xs' });
    assert.equal(read(dir, 'rules/space.xs.md'), 'Use {space.xs}.\n');
    assert.equal(read(dir, 'rules/index.md'), files['rules/index.md']);
  });

  for (const pattern of ['./rules/space.4.md', 'rules/space.4.MD', 'rules/*.Md']) {
    it(`keeps ${pattern} connected after renaming a token`, async () => {
      const text = config.replace('rules/*.md', pattern);
      const file = pattern.replace('./', '').replace('*', 'space.4');
      const dir = await fixture({
        ...files,
        'tokenbook.config.json': text,
        [file]: 'Use {space.4}.',
      });
      const source = join(dir, 'tokenbook.config.json');
      const { revision } = await readToken(source, 'space.4', 'dimension');
      await updateToken(source, 'space.4', 'dimension', { name: 'xs', revision });
      assert.equal(read(dir, 'tokenbook.config.json'), text.replace('space.4', 'space.xs'));
      assert.equal(existsSync(join(dir, file)), false);
      assert.deepEqual(await readRule(source, 'space.xs'), {
        exists: true,
        file: file.replace('space.4', 'space.xs'),
        content: 'Use {space.xs}.\n',
      });
      await readToken(source, 'space.xs', 'dimension');
    });
  }

  for (const ext of ['md', 'MD', 'Md']) {
    it(`refuses to disconnect a .${ext} rule through a glob or inline config before writing`, async () => {
      const file = `rules/space.4.${ext}`;
      for (const rules of [
        [`rules/space.4*.${ext}`],
        [`rules/*.${ext}`, `!rules/space.xs.${ext}`],
        [file],
      ]) {
        const inline = rules[0] === file;
        const settings = { source: ['tokens/*.json'], rules };
        const dir = await fixture({
          ...files,
          'tokenbook.config.json': settings,
          [file]: 'Use {space.4}.',
        });
        const source = inline ? settings : join(dir, 'tokenbook.config.json');
        await assert.rejects(
          updateToken(source, 'space.4', 'dimension', { name: 'xs' }, dir),
          inline ? /rules\.0 in the inline config/ : /rules.*space\.xs\.md/i
        );
        assert.equal(read(dir, 'tokens/a.json'), tokens);
        assert.equal(read(dir, 'tokenbook.config.json'), JSON.stringify(settings));
        assert.equal(read(dir, file), 'Use {space.4}.');
        assert.equal(existsSync(join(dir, `rules/space.xs.${ext}`)), false);
        assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
      }
    });
  }

  it('rejects renaming when the destination rule already exists', async () => {
    const dir = await fixture({
      ...files,
      'rules/color.black.md': 'Original rule',
      'rules/color.ink.md': 'Unrelated rule',
    });
    const file = join(dir, 'tokens/a.json');
    utimesSync(file, 1_577_836_800, 1_577_836_800);
    const modified = statSync(file).mtimeMs;
    await assert.rejects(
      updateToken(join(dir, 'tokenbook.config.json'), 'color.black', 'color', { name: 'ink' }),
      /A rule already exists at rules\/color\.ink\.md/
    );
    assert.equal(statSync(file).mtimeMs, modified);
    assert.equal(read(dir, 'tokens/a.json'), tokens);
    assert.equal(read(dir, 'rules/color.black.md'), 'Original rule');
    assert.equal(read(dir, 'rules/color.ink.md'), 'Unrelated rule');
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
  });

  for (const updated of ['color.black.md', 'color.ink.md']) {
    it(`keeps an external change to ${updated} during rule rollback`, async (t) => {
      const dir = await fixture({ ...files, 'rules/color.black.md': 'Original rule' });
      const journal = join(await fs.realpath(dir), 'tokenbook-changes');
      const link = fs.link;
      const mock = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
        if (dirname(String(args[1])) === journal) {
          await fs.writeFile(join(dir, 'rules', updated), 'External rule');
          throw new Error('Cannot write journal');
        }
        return link(...args);
      });
      syncBuiltinESMExports();
      try {
        await assert.rejects(
          updateToken(join(dir, 'tokenbook.config.json'), 'color.black', 'color', { name: 'ink' }),
          new RegExp(`Cannot write journal.*could not be restored.*${updated}`)
        );
      } finally {
        mock.mock.restore();
        syncBuiltinESMExports();
      }
      assert.equal(read(dir, `rules/${updated}`), 'External rule');
      if (updated === 'color.black.md') {
        assert.equal(existsSync(join(dir, 'rules/color.ink.md')), false);
      } else {
        assert.equal(read(dir, 'rules/color.black.md'), 'Original rule');
      }
      assert.equal(read(dir, 'tokens/a.json'), tokens);
    });
  }

  it('restores the moved rule and page references if writing the journal fails', async () => {
    const original = 'Use {color.black}.';
    const explicit = config.replace('rules/*.md', 'rules/color.black.md');
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': explicit,
      'rules/color.black.md': original,
      'pages/intro.md': original,
      'tokenbook-changes': 'Existing file',
    });
    await assert.rejects(
      updateToken(join(dir, 'tokenbook.config.json'), 'color.black', 'color', { name: 'ink' }),
      { code: 'ENOTDIR' }
    );
    assert.equal(read(dir, 'tokenbook.config.json'), explicit);
    assert.equal(read(dir, 'rules/color.black.md'), original);
    assert.equal(read(dir, 'pages/intro.md'), original);
    assert.equal(existsSync(join(dir, 'rules/color.ink.md')), false);
    assert.equal(read(dir, 'tokens/a.json'), tokens);
  });

  it('changes the value in the file and leaves other lines alone', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    const token = await readToken(source, 'color.white', 'color');
    assert.equal(token.sources[0].input.text, '#ffffff');

    await updateToken(source, 'color.white', 'color', {
      values: { 'tokens/a.json': '#f8fafc' },
      description: 'Page background',
    });
    const next = JSON.parse(read(dir, 'tokens/a.json'));
    assert.equal(next.color.white.$value.hex, '#f8fafc');
    assert.equal(next.color.white.$description, 'Page background');
    assert.equal(next.color.black.$description, 'Text');
  });

  it('does not write the base or theme file when a proposed edit fails to build', async () => {
    const dark = '{"color":{"white":{"$value":"#ddd"}}}';
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': { ...JSON.parse(config), themes: { dark: ['themes/dark.json'] } },
      'themes/dark.json': dark,
    });
    const source = join(dir, 'tokenbook.config.json');
    const touched = [join(dir, 'tokens/a.json'), join(dir, 'themes/dark.json')];
    for (const file of touched) utimesSync(file, 1_577_836_800, 1_577_836_800);
    const modified = touched.map((file) => statSync(file).mtimeMs);
    await assert.rejects(
      updateToken(source, 'color.white', 'color', {
        values: { 'tokens/a.json': '#f8fafc', 'themes/dark.json': '{color.nowhere}' },
      }),
      /Unknown reference \{color\.nowhere\}/
    );
    assert.equal(read(dir, 'tokens/a.json'), tokens);
    assert.equal(read(dir, 'themes/dark.json'), dark);
    assert.deepEqual(
      touched.map((file) => statSync(file).mtimeMs),
      modified
    );
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
  });

  it('restores every written file if the journal cannot be saved', async () => {
    const dark = '{"color":{"white":{"$value":"#ddd"}}}';
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': { ...JSON.parse(config), themes: { dark: ['themes/dark.json'] } },
      'themes/dark.json': dark,
      'tokenbook-changes': 'Existing file',
    });
    await assert.rejects(
      updateToken(join(dir, 'tokenbook.config.json'), 'color.white', 'color', {
        values: { 'tokens/a.json': '#f8fafc', 'themes/dark.json': '#eee' },
      }),
      { code: 'ENOTDIR' }
    );
    assert.equal(read(dir, 'tokens/a.json'), tokens);
    assert.equal(read(dir, 'themes/dark.json'), dark);
    assert.equal(read(dir, 'tokenbook-changes'), 'Existing file');
  });

  it('restores the original bytes even when another process writes through the old file descriptor', async (t) => {
    const dir = await fixture(files);
    const file = join(dir, 'tokens/a.json');
    const original = await fs.readFile(file);
    const handle = await fs.open(file, 'r+');
    const journal = join(await fs.realpath(dir), 'tokenbook-changes');
    const link = fs.link;
    const mock = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
      if (dirname(String(args[1])) === journal) {
        await handle.truncate(0);
        await handle.write('edited through an old descriptor');
        throw new Error('test journal failure');
      }
      return link(...args);
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        updateToken(join(dir, 'tokenbook.config.json'), 'space.4', 'dimension', {
          values: { 'tokens/a.json': '12px' },
        }),
        /test journal failure/
      );
    } finally {
      mock.mock.restore();
      syncBuiltinESMExports();
      await handle.close();
    }
    assert.deepEqual(await fs.readFile(file), original);
    const captured = (await fs.readdir(join(dir, 'tokens'))).find((name) =>
      name.endsWith('.tokenbook.prior')
    );
    assert.ok(captured);
    assert.equal(
      await fs.readFile(join(dir, 'tokens', captured), 'utf8'),
      'edited through an old descriptor'
    );
    assert.deepEqual(
      (await fs.readdir(join(dir, '.tokenbook'))).filter((file) => file !== 'write-revision'),
      []
    );
  });

  it('rolls back the edit and journal if a new glob match appears during journal publication', async (t) => {
    const dir = await fixture(files);
    const root = await fs.realpath(dir);
    const external = join(dir, 'tokens/new.json');
    const { link, writeFile } = fs;
    const mock = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
      await link(...args);
      if (dirname(String(args[1])) === join(root, 'tokenbook-changes')) {
        await writeFile(external, '{"extra":{"$type":"number","$value":1}}');
      }
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        updateToken(join(dir, 'tokenbook.config.json'), 'space.4', 'dimension', {
          values: { 'tokens/a.json': '12px' },
        }),
        /list of token files changed while saving/
      );
    } finally {
      mock.mock.restore();
      syncBuiltinESMExports();
    }
    assert.equal(read(dir, 'tokens/a.json'), tokens);
    assert.ok(existsSync(external));
    assert.deepEqual(await fs.readdir(join(dir, 'tokenbook-changes')), []);
  });

  it('rejects new errors in dependent tokens and allows existing unrelated errors', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'tokens.json': {
        opacity: { $type: 'number', $value: 0.5 },
        color: {
          $type: 'color',
          $value: { colorSpace: 'srgb', components: [0, 0, 0], alpha: '{opacity}' },
        },
        unrelated: {
          $type: 'color',
          $value: { colorSpace: 'srgb', components: [0, 0, 0], alpha: 3 },
        },
      },
      'light.json': {},
      'dark.json': { opacity: { $value: 0.2 } },
    });
    const source = join(dir, 'tokenbook.config.json');
    const before = read(dir, 'tokens.json');
    await assert.rejects(
      updateToken(source, 'opacity', 'number', { values: { 'tokens.json': '2' } }),
      /color in light: alpha/
    );
    assert.equal(read(dir, 'tokens.json'), before);
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
    await updateToken(source, 'opacity', 'number', { values: { 'tokens.json': '0.8' } });
    const report = await checkTokens(await loadConfig(source));
    assert.deepEqual(
      report.errors.map(({ token }) => token),
      ['unrelated']
    );
  });

  it('updates config references without changing matching text and guards DESIGN.md on deletion', async () => {
    const config = {
      title: 'paint',
      description: '{paint}',
      source: ['tokens.json'],
      designMd: { primary: 'paint' },
      contrast: [{ text: 'paint', background: '{paper}', label: 'paint' }],
      sections: [{ id: 'palette', title: 'paint', tokens: ['paint', 'paper'] }],
      code: [{ label: 'paint', template: '{name}', tokens: ['paint'] }],
      themeSurface: { default: '{paint}' },
    };
    const dir = await fixture({
      'tokenbook.config.json': config,
      'tokens.json': {
        paint: { $type: 'color', $value: '#111' },
        paper: { $type: 'color', $value: '#fff' },
        brand: { $type: 'color', $value: '#024' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    await updateToken(source, 'paint', 'color', { name: 'ink' });
    assert.deepEqual(JSON.parse(read(dir, 'tokenbook.config.json')), {
      ...config,
      designMd: { primary: 'ink' },
      contrast: [{ ...config.contrast[0], text: 'ink' }],
      sections: [{ ...config.sections[0], tokens: ['ink', 'paper'] }],
      code: [{ ...config.code[0], tokens: ['ink'] }],
      themeSurface: { default: '{ink}' },
    });
    const standalone = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], designMd: { primary: 'brand' } },
      'tokens.json': read(dir, 'tokens.json'),
    });
    await assert.rejects(
      deleteToken(join(standalone, 'tokenbook.config.json'), 'brand'),
      /primary color in DESIGN.md/
    );
    assert.equal(read(standalone, 'tokens.json'), read(dir, 'tokens.json'));
  });

  it('validates proposed changes through symlinks and preserves the links', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['first.json', 'second.json'] },
      'tokens.json': {
        palette: { $type: 'color', a: { $value: '#111' }, b: { $value: '#222' } },
        alias: { $ref: '#/palette/a' },
      },
    });
    for (const file of ['first.json', 'second.json']) symlinkSync('tokens.json', join(dir, file));
    const source = join(dir, 'tokenbook.config.json');
    await assert.rejects(
      updateToken(source, 'alias', 'color', { values: { 'first.json': '{"$ref":"#/palette"}' } }),
      /Choose a JSON Pointer/
    );
    await updateToken(source, 'alias', 'color', {
      values: { 'first.json': '{"$ref":"#/palette/b"}' },
    });
    assert.equal(JSON.parse(read(dir, 'tokens.json')).alias.$ref, '#/palette/b');
    assert.equal(lstatSync(join(dir, 'first.json')).isSymbolicLink(), true);
    assert.equal(lstatSync(join(dir, 'second.json')).isSymbolicLink(), true);
  });

  it('escapes token names in JSON references when renaming', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        'old"name': { $type: 'number', $value: 1 },
        alias: { $value: '{old"name}' },
      },
      'rules/index.md': 'Use {old"name}.',
    });
    await updateToken(join(dir, 'tokenbook.config.json'), 'old"name', 'number', {
      name: 'new"name',
    });
    assert.equal(JSON.parse(read(dir, 'tokens.json')).alias.$value, '{new"name}');
    assert.equal(read(dir, 'rules/index.md'), 'Use {new"name}.\n');
  });

  it('renames a token and follows its references and rule file', async () => {
    const alias = '{ "text": { "$type": "color", "main": { "$value": "{color.black}" } } }\n';
    const dir = await fixture({
      ...files,
      'tokens/b.json': alias,
      'rules/color.black.md': 'Only for text.',
    });
    const source = join(dir, 'tokenbook.config.json');
    const saved = await updateToken(source, 'color.black', 'color', { name: 'ink' });
    assert.equal(saved.id, 'color.ink');
    const next = JSON.parse(read(dir, 'tokens/a.json'));
    assert.equal(next.color.ink.$description, 'Text');
    assert.equal(next.color.black, undefined);
    assert.equal(JSON.parse(read(dir, 'tokens/b.json')).text.main.$value, '{color.ink}');
    assert.equal(read(dir, 'rules/index.md'), 'Use {color.ink}.\n');
    assert.equal(existsSync(join(dir, 'rules/color.ink.md')), true);
    assert.equal(existsSync(join(dir, 'rules/color.black.md')), false);
  });

  it('updates links on connected pages and leaves their code examples alone', async () => {
    const markdown = '# Guide\n\nUse {color.black}.\n\n`{color.black}`\n';
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': { ...JSON.parse(config), pages: ['guide/*.md'] },
      'guide/01-start.md': markdown,
      'pages/untouched.md': markdown,
    });
    const source = join(dir, 'tokenbook.config.json');
    await updateToken(source, 'color.black', 'color', { name: 'ink' });
    assert.equal(
      read(dir, 'guide/01-start.md'),
      markdown.replace('Use {color.black}', 'Use {color.ink}')
    );
    assert.equal(read(dir, 'pages/untouched.md'), markdown);
    const published = await loadTokenbook(source);
    assert.match(
      renderPage(published.pages[0].markdown, published, ''),
      /href="\/tokens\?token=color\.ink"/
    );
  });

  it('rejects an edit when the config switches token files during preparation', async (t) => {
    const dir = await fixture({ ...files, 'tokens/alternate.json': tokens });
    const source = join(dir, 'tokenbook.config.json');
    await fs.writeFile(source, JSON.stringify({ source: ['tokens/a.json'] }));
    const { revision } = await readToken(source, 'space.4', 'dimension');
    const realpath = fs.realpath;
    let reads = 0;
    const newConfig = JSON.stringify({ source: ['tokens/alternate.json'] });
    const mock = t.mock.method(fs, 'realpath', async (...args: Parameters<typeof realpath>) => {
      if (args[0] === source && ++reads === 2) await fs.writeFile(source, newConfig);
      return realpath(...args);
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        updateToken(source, 'space.4', 'dimension', {
          revision,
          values: { 'tokens/a.json': '12px' },
        }),
        /The file changed while saving: .*tokenbook.config.json/
      );
    } finally {
      mock.mock.restore();
      syncBuiltinESMExports();
    }
    assert.equal(read(dir, 'tokenbook.config.json'), newConfig);
    assert.equal(read(dir, 'tokens/a.json'), tokens);
    assert.equal(read(dir, 'tokens/alternate.json'), tokens);
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
  });

  for (const setting of [
    { themeSurface: { default: '  {color.white}  ' } },
    { contrast: [{ text: 'color.black', background: '  {color.white}  ' }] },
  ]) {
    it(`recognizes whitespace in ${Object.keys(setting)[0]} references when renaming and deleting`, async () => {
      const dir = await fixture({
        ...files,
        'tokenbook.config.json': { ...JSON.parse(config), ...setting },
      });
      const source = join(dir, 'tokenbook.config.json');
      await assert.rejects(deleteToken(source, 'color.white'), /theme background|contrast pair/);
      assert.equal(read(dir, 'tokens/a.json'), tokens);
      const renamed = await updateToken(source, 'color.white', 'color', { name: 'paper' });
      assert.equal(renamed.id, 'color.paper');
      assert.deepEqual((await checkTokens(await loadConfig(source))).errors, []);
      assert.match(read(dir, 'tokenbook.config.json'), /\{color\.paper\}/);
    });
  }

  it('updates JSON Pointer references when renaming a token', async () => {
    const dir = await fixture({
      ...files,
      'tokens/b.json': {
        text: {
          main: { $ref: '#/color/black/$value' },
          tested: {
            $type: 'color',
            $value: {
              colorSpace: 'srgb',
              components: [{ $ref: '#/color/black/$value/components/0' }, 0, 0],
            },
            $extensions: { vendor: { $ref: '#/color/black' } },
          },
        },
      },
    });
    await updateToken(join(dir, 'tokenbook.config.json'), 'color.black', 'color', { name: 'ink' });
    const { text } = JSON.parse(read(dir, 'tokens/b.json'));
    assert.equal(text.main.$ref, '#/color/ink/$value');
    assert.equal(text.tested.$value.components[0].$ref, '#/color/ink/$value/components/0');
    assert.equal(text.tested.$extensions.vendor.$ref, '#/color/black');
  });

  it('does not rename onto an existing token or to a bad name', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    await assert.rejects(updateToken(source, 'color.black', 'color', { name: 'white' }), /exists/);
    await assert.rejects(updateToken(source, 'color.black', 'color', { name: 'a.b' }), /Name/);
    assert.equal(read(dir, 'tokens/a.json'), tokens);
  });

  it('edits the token of a group ($root)', async () => {
    const group = `{
  "accent": {
    "$type": "color",
    "$root": { "$value": { "colorSpace": "srgb", "components": [0, 0, 1], "hex": "#0000ff" } },
    "light": { "$value": "{accent}" }
  }
}
`;
    const dir = await fixture({ ...files, 'tokens/b.json': group });
    const source = join(dir, 'tokenbook.config.json');
    const token = await readToken(source, 'accent', 'color');
    assert.equal(token.sources[0].input.text, '#0000ff');
    await updateToken(source, 'accent', 'color', {
      values: { 'tokens/b.json': '#ff0000' },
      description: 'Brand',
    });
    const next = JSON.parse(read(dir, 'tokens/b.json'));
    assert.equal(next.accent.$root.$value.hex, '#ff0000');
    assert.equal(next.accent.$root.$description, 'Brand');
    assert.equal(next.accent.light.$value, '{accent}');
    await assert.rejects(updateToken(source, 'accent', 'color', { name: 'brand' }), /group/);
  });

  it('edits and renames flat names (nameSeparator)', async () => {
    const flat = `{
  "button-primary-bg": { "$type": "color", "$value": "#0000ff" },
  "button-primary-text": { "$type": "color", "$value": "{button-primary-bg}" }
}
`;
    const dir = await fixture({
      'tokenbook.config.json': JSON.stringify({
        title: 'Flat',
        source: ['tokens/*.json'],
        nameSeparator: '-',
      }),
      'tokens/a.json': flat,
    });
    const source = join(dir, 'tokenbook.config.json');
    assert.equal(
      (await readToken(source, 'button.primary.bg', 'color')).sources[0].input.text,
      '#0000ff'
    );
    await updateToken(source, 'button.primary.bg', 'color', {
      values: { 'tokens/a.json': '#ff0000' },
      name: 'fill',
    });
    const next = JSON.parse(read(dir, 'tokens/a.json'));
    assert.equal(next['button-primary-fill'].$value, '#ff0000');
    assert.equal(next['button-primary-text'].$value, '{button-primary-fill}');
  });

  it('edits a flat token that also becomes a group', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], nameSeparator: '-' },
      'tokens.json': {
        'button-gap': { $type: 'dimension', $value: '8px' },
        'button-gap-small': { $type: 'dimension', $value: '4px' },
        alias: { $ref: '#/button-gap' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const token = await readToken(source, 'button.gap', 'dimension');
    await updateToken(source, 'button.gap', 'dimension', {
      revision: token.revision,
      values: { 'tokens.json': '12px' },
    });
    assert.equal(JSON.parse(read(dir, 'tokens.json'))['button-gap'].$value, '12px');
    assert.equal((await readToken(source, 'alias', 'dimension')).sources[0].input.json, true);
  });

  it('edits Style Dictionary files in their own format', async () => {
    const legacy = `{
  "color": {
    "brand": { "value": "#0000ff", "type": "color", "comment": "Main" }
  }
}
`;
    const dir = await fixture({ ...files, 'tokens/b.json': legacy });
    const source = join(dir, 'tokenbook.config.json');
    const token = await readToken(source, 'color.brand', 'color');
    assert.equal(token.sources[0].input.text, '#0000ff');
    assert.equal(token.description, 'Main');
    await updateToken(source, 'color.brand', 'color', {
      values: { 'tokens/b.json': '#ff0000' },
      description: 'Brand',
    });
    const next = JSON.parse(read(dir, 'tokens/b.json'));
    assert.deepEqual(next.color.brand, { value: '#ff0000', type: 'color', comment: 'Brand' });
  });

  it('reads and edits Style Dictionary descriptions and deprecation flags', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        size: { type: 'dimension', value: '4px', description: 'Original' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const original = await readToken(source, 'size', 'dimension');
    assert.equal(original.description, 'Original');
    await updateToken(source, 'size', 'dimension', {
      revision: original.revision,
      description: 'New description',
      deprecated: 'Use large',
    });
    const saved = JSON.parse(read(dir, 'tokens.json'));
    assert.equal(saved.size.description, 'New description');
    assert.equal(saved.size.comment, undefined);
    const [active] = modelTokens(await loadTokenbook(source));
    assert.equal(active.token.description, 'New description');
    assert.equal(active.token.deprecated, 'Use large');

    saved.size.comment = 'Preferred description';
    await fs.writeFile(join(dir, 'tokens.json'), JSON.stringify(saved));
    assert.equal(
      (await readToken(source, 'size', 'dimension')).description,
      'Preferred description'
    );
    await updateToken(source, 'size', 'dimension', { description: null, deprecated: null });
    assert.deepEqual(JSON.parse(read(dir, 'tokens.json')).size, {
      type: 'dimension',
      value: '4px',
    });
    const [cleared] = modelTokens(await loadTokenbook(source));
    assert.equal(cleared.token.description, undefined);
    assert.equal(cleared.token.deprecated, undefined);
  });

  it('refuses files that are not defined for the token', async () => {
    const dir = await fixture(files);
    await assert.rejects(
      updateToken(join(dir, 'tokenbook.config.json'), 'color.white', 'color', {
        values: { '../x.json': '#fff' },
      }),
      /not defined/
    );
  });
});

describe('token creation and deletion', () => {
  it('protects documentation links and attached rules when deleting a token', async () => {
    const dir = await fixture({
      ...files,
      'pages/guide.md': 'Use {space.4}.',
      'rules/space.md': 'Spacing rules.',
    });
    const source = join(dir, 'tokenbook.config.json');
    await assert.rejects(deleteToken(source, 'space.4'), /last token covered by rules\/space.md/);
    assert.equal(read(dir, 'tokens/a.json'), tokens);
    await fs.unlink(join(dir, 'rules/space.md'));
    await assert.rejects(deleteToken(source, 'space.4'), /referenced in pages\/guide.md/);
    await assert.rejects(deleteToken(source, 'color.black'), /referenced in rules\/index.md/);
    assert.equal(read(dir, 'tokens/a.json'), tokens);
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
    await fs.writeFile(join(dir, 'pages/guide.md'), 'Example: `{space.4}`.');
    await deleteToken(source, 'space.4');
    assert.equal(read(dir, 'pages/guide.md'), 'Example: `{space.4}`.');
  });

  it('rejects an edit when a new file under a source glob shadows the edited token', async (t) => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    const original = join(dir, 'tokens/a.json');
    const realpath = fs.realpath;
    let reads = 0;
    const mock = t.mock.method(fs, 'realpath', async (...args: Parameters<typeof realpath>) => {
      if (args[0] === source && ++reads === 2) {
        await fs.writeFile(
          join(dir, 'tokens/z.json'),
          '{"space":{"4":{"$value":{"value":8,"unit":"px"}}}}'
        );
      }
      return realpath(...args);
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        updateToken(source, 'space.4', 'dimension', { values: { 'tokens/a.json': '12px' } }),
        /list of token files changed/
      );
    } finally {
      mock.mock.restore();
      syncBuiltinESMExports();
    }
    assert.equal(await fs.readFile(original, 'utf8'), tokens);
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
  });

  for (const selector of ['space.4', 'space']) {
    it(`protects the last token matched by the code selector ${selector}`, async () => {
      const dir = await fixture({
        ...files,
        'tokenbook.config.json': {
          ...JSON.parse(config),
          code: [{ label: 'CSS', template: '--{path}', tokens: [selector] }],
        },
      });
      const source = join(dir, 'tokenbook.config.json');
      if (selector === 'space') {
        await createToken(source, {
          id: 'space.8',
          type: 'dimension',
          file: 'tokens/a.json',
          value: '8px',
        });
        await deleteToken(source, 'space.8');
      }
      assert.deepEqual((await checkTokens(await loadConfig(source))).errors, []);
      await assert.rejects(deleteToken(source, 'space.4'), /last token matching .* in code/);
      assert.ok(JSON.parse(read(dir, 'tokens/a.json')).space['4']);
    });
  }

  it('rejects duplicate JSON keys on token and group edit paths without changing the file', async () => {
    const raw =
      '{"group":{"name":{"$type":"number","$value":1},"n\\u0061me":{"$type":"number","$value":2}},"repeat":{},"repeat":{"item":{"$type":"number","$value":3}}}';
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': raw,
    });
    const source = join(dir, 'tokenbook.config.json');
    await assert.rejects(readToken(source, 'group.name', 'number'), /Duplicate JSON key/);
    await assert.rejects(
      updateToken(source, 'group.name', 'number', { name: 'other' }),
      /Duplicate JSON key/
    );
    await assert.rejects(deleteToken(source, 'group.name'), /Duplicate JSON key/);
    await assert.rejects(
      createToken(source, { id: 'repeat.new', type: 'number', file: 'tokens.json', value: '4' }),
      /Duplicate JSON key/
    );
    assert.equal(read(dir, 'tokens.json'), raw);
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
  });

  it('rejects a write if its unchanged dependency is retargeted after validation', async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json', 'dependency.json'] },
      'tokens.json': { current: { $type: 'number', $value: 1 } },
      'original.json': { other: { $type: 'number', $value: 2 } },
      'replacement.json': { other: { $type: 'fontFamily', $value: 'Inter' } },
    });
    const dependency = join(dir, 'dependency.json');
    symlinkSync('original.json', dependency);
    const before = read(dir, 'tokens.json');
    const realpath = fs.realpath;
    let reads = 0;
    const mock = t.mock.method(fs, 'realpath', async (...args: Parameters<typeof realpath>) => {
      if (args[0] === dependency && ++reads === 2) {
        await fs.unlink(dependency);
        symlinkSync('replacement.json', dependency);
      }
      return realpath(...args);
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        updateToken(join(dir, 'tokenbook.config.json'), 'current', 'number', {
          values: { 'tokens.json': '{other}' },
        }),
        /The file changed while saving: .*dependency.json/
      );
    } finally {
      mock.mock.restore();
      syncBuiltinESMExports();
    }
    assert.equal(read(dir, 'tokens.json'), before);
    assert.equal(read(dir, 'dependency.json'), read(dir, 'replacement.json'));
    assert.deepEqual(await fs.readdir(join(dir, 'tokenbook-changes')), []);
  });

  it('requires complete composite values for creation and protects previously complete tokens', async () => {
    const complete = {
      fontFamily: 'Inter',
      fontSize: { value: 16, unit: 'px' },
      fontWeight: 400,
      letterSpacing: { value: 0, unit: 'px' },
      lineHeight: 1.5,
    };
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        body: { $type: 'typography', $value: complete },
        imported: { $type: 'typography', $value: { fontFamily: 'Inter' } },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const before = read(dir, 'tokens.json');
    for (const value of ['{}', '{imported}']) {
      await assert.rejects(
        createToken(source, { id: 'label', type: 'typography', file: 'tokens.json', value }),
        /required by DTCG/
      );
    }
    await assert.rejects(
      updateToken(source, 'body', 'typography', {
        values: { 'tokens.json': '{"fontFamily":"Inter"}' },
      }),
      /required by DTCG/
    );
    await assert.rejects(
      updateToken(source, 'body', 'typography', {
        name: 'heading',
        values: { 'tokens.json': '{"fontFamily":"Inter"}' },
      }),
      /required by DTCG/
    );
    await assert.rejects(
      updateToken(source, 'imported', 'typography', {
        values: { 'tokens.json': '{"fontWeight":450}' },
      }),
      /required by DTCG/
    );
    assert.equal(read(dir, 'tokens.json'), before);
    await updateToken(source, 'imported', 'typography', {
      values: { 'tokens.json': JSON.stringify({ fontFamily: 'Inter', fontWeight: 450 }) },
    });
    assert.equal(JSON.parse(read(dir, 'tokens.json')).imported.$value.fontWeight, 450);
  });

  it('chooses storage format from real definitions instead of strings in metadata', async () => {
    const metadata = { vendor: { label: 'value', data: { value: 'sample' } } };
    const dir = await fixture({
      'tokenbook.config.json': { source: ['*.tokens.json'] },
      'empty.tokens.json': { $extensions: metadata },
      'legacy.tokens.json': '{"old":{"type":"number","\\u0076alue":1}}',
    });
    const source = join(dir, 'tokenbook.config.json');
    const report = await checkTokens(await loadConfig(source));
    assert.equal(
      report.warnings.find(({ code }) => code === 'style-dictionary')?.file,
      join(dir, 'legacy.tokens.json')
    );
    await createToken(source, {
      id: 'modern',
      type: 'number',
      file: 'empty.tokens.json',
      value: '2',
    });
    await createToken(source, {
      id: 'legacy',
      type: 'number',
      file: 'legacy.tokens.json',
      value: '3',
    });
    assert.deepEqual(JSON.parse(read(dir, 'empty.tokens.json')), {
      $extensions: metadata,
      modern: { $type: 'number', $value: 2 },
    });
    assert.deepEqual(JSON.parse(read(dir, 'legacy.tokens.json')).legacy, {
      type: 'number',
      value: 3,
    });
  });

  it('creates local tokens in a group referenced by JSON Pointer', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        base: { small: { $type: 'number', $value: 1 } },
        group: { $ref: '#/base' },
        alias: { $ref: '#/base/small' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    await createToken(source, {
      id: 'group.local',
      type: 'number',
      file: 'tokens.json',
      value: '2',
    });
    const saved = read(dir, 'tokens.json');
    assert.deepEqual(JSON.parse(saved).group, {
      $ref: '#/base',
      local: { $type: 'number', $value: 2 },
    });
    assert.deepEqual(
      modelTokens(await loadTokenbook(source))
        .map(({ token }) => token.id)
        .sort(),
      ['alias', 'base.small', 'group.local', 'group.small']
    );
    await assert.rejects(
      createToken(source, { id: 'alias.local', type: 'number', file: 'tokens.json', value: '3' }),
      /\$ref to a token cannot contain child tokens/
    );
    assert.equal(read(dir, 'tokens.json'), saved);
  });

  it('uses the type of the edited file and rejects invalid resolved values in its themes', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'tokens.json': {
        size: { $type: 'dimension', $value: { value: 4, unit: 'px' } },
        number: { $type: 'number', $value: 7 },
      },
      'light.json': {},
      'dark.json': { size: { $type: 'number', $value: 3 } },
    });
    const source = join(dir, 'tokenbook.config.json');
    const data = await readToken(source, 'size', 'number');
    assert.deepEqual(
      data.sources.map(({ input }) => input.text),
      ['4px', '3']
    );
    await updateToken(source, 'size', 'number', {
      values: { 'tokens.json': '8px', 'dark.json': '6' },
    });
    const base = read(dir, 'tokens.json');
    assert.deepEqual(JSON.parse(base).size.$value, { value: 8, unit: 'px' });
    assert.equal(JSON.parse(read(dir, 'dark.json')).size.$value, 6);
    await assert.rejects(
      updateToken(source, 'size', 'number', { values: { 'tokens.json': '{number}' } }),
      /number has type number in light/
    );
    assert.equal(read(dir, 'tokens.json'), base);
    assert.deepEqual((await checkTokens(await loadConfig(source))).errors, []);
  });

  it('does not overwrite an inherited token when renaming', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        base: { existing: { $type: 'number', $value: 1 } },
        child: { $extends: '{base}', own: { $type: 'number', $value: 2 } },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const before = read(dir, 'tokens.json');
    await assert.rejects(
      updateToken(source, 'child.own', 'number', { name: 'existing' }),
      /Choose a name without an existing token/
    );
    assert.equal(read(dir, 'tokens.json'), before);
    assert.equal(existsSync(join(dir, 'tokenbook-changes')), false);
  });

  it('rejects a rename that would split a flat token name into several segments', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], nameSeparator: '-' },
      'tokens.json': { 'space-medium': { $type: 'dimension', $value: '8px' } },
    });
    const source = join(dir, 'tokenbook.config.json');
    const before = read(dir, 'tokens.json');
    await assert.rejects(
      updateToken(source, 'space.medium', 'dimension', { name: 'large-xl' }),
      /configured separator/
    );
    assert.equal(read(dir, 'tokens.json'), before);
    assert.deepEqual(await updateToken(source, 'space.medium', 'dimension', { name: 'large' }), {
      id: 'space.large',
    });
  });

  it('updates both flat and split JSON Pointers when renaming a flat token', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], nameSeparator: '-' },
      'tokens.json': {
        'layout-space-small': { $type: 'dimension', $value: '8px' },
        flat: { $ref: '#/layout-space-small/$value' },
        split: { $ref: '#/layout/space/small/$value' },
        mixed: { $ref: '#/layout-space/small/$value' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    await updateToken(source, 'layout.space.small', 'dimension', { name: 'large' });
    const saved = JSON.parse(read(dir, 'tokens.json'));
    assert.equal(saved.flat.$ref, '#/layout-space-large/$value');
    assert.equal(saved.split.$ref, '#/layout/space/large/$value');
    assert.equal(saved.mixed.$ref, '#/layout-space/large/$value');
  });

  it('keeps an inferred type when replacing a reference with a literal', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        size: { $type: 'dimension', $value: '8px' },
        number: { $type: 'number', $value: 7 },
        pointer: { $ref: '#/size' },
        alias: { $value: '{size}' },
        inherited: { $type: 'dimension', alias: { $value: '{size}' } },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const before = read(dir, 'tokens.json');
    await assert.rejects(
      updateToken(source, 'pointer', 'dimension', {
        values: { 'tokens.json': '{"$ref":"#/number"}' },
      }),
      /number has type number/
    );
    assert.equal(read(dir, 'tokens.json'), before);
    for (const id of ['pointer', 'alias', 'inherited.alias']) {
      await updateToken(source, id, 'dimension', { values: { 'tokens.json': '12px' } });
    }
    const saved = JSON.parse(read(dir, 'tokens.json'));
    assert.equal(saved.pointer.$type, 'dimension');
    assert.equal(saved.alias.$type, 'dimension');
    assert.equal(saved.inherited.alias.$type, undefined);
    assert.deepEqual(saved.pointer.$value, { value: 12, unit: 'px' });
  });

  it('updates a JSON Pointer without turning a token into a group', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': {
        space: {
          $type: 'dimension',
          small: { $value: '4px' },
          big: { $value: '8px' },
        },
        group: { $type: 'dimension', $root: { $value: '16px' } },
        alias: { $ref: '#/space/small' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    await updateToken(source, 'alias', 'dimension', {
      values: { 'tokens.json': '{\n  "$ref": "#/space/big"\n}' },
    });
    const saved = read(dir, 'tokens.json');
    assert.deepEqual(JSON.parse(saved).alias, { $ref: '#/space/big' });
    for (const value of ['{"$ref":"#/space","$extensions":{}}', '{"$ref":"#/group"}']) {
      await assert.rejects(
        updateToken(source, 'alias', 'dimension', { values: { 'tokens.json': value } }),
        /Choose a JSON Pointer/
      );
      assert.equal(read(dir, 'tokens.json'), saved);
    }
  });

  it('uses the base pointer only in themes where it is active', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'tokens.json': {
        size: { $type: 'dimension', $value: '4px' },
        alias: { $ref: '#/size' },
      },
      'light.json': {},
      'dark.json': {
        size: { $type: 'dimension', small: { $value: '8px' } },
        alias: { $type: 'dimension', $value: '12px' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const { sources } = await readToken(source, 'alias', 'dimension');
    assert.deepEqual(
      sources.map(({ path }) => path),
      ['tokens.json', 'dark.json']
    );
    await deleteToken(source, 'alias');
    assert.equal(JSON.parse(read(dir, 'tokens.json')).alias, undefined);
    assert.equal(JSON.parse(read(dir, 'dark.json')).alias, undefined);
  });

  it('validates alias types in the theme that uses the alias', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
      },
      'tokens.json': {},
      'light.json': { weight: { $type: 'fontWeight', $value: 500 } },
      'dark.json': { weight: { $type: 'number', $value: 600 } },
    });
    const source = join(dir, 'tokenbook.config.json');
    const form = { id: 'my.weight', file: 'light.json', value: '{weight}' };
    const before = read(dir, 'light.json');
    await assert.rejects(createToken(source, { ...form, type: 'number' }), /fontWeight in light/);
    assert.equal(read(dir, 'light.json'), before);
    await createToken(source, { ...form, type: 'fontWeight' });
    assert.deepEqual((await checkTokens(await loadConfig(source))).errors, []);
  });

  it('creates a group token and removes it without touching its siblings', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    const { files: destinations } = await tokenCreateOptions(source);
    assert.deepEqual(destinations, [{ path: 'tokens/a.json', mode: null }]);
    const form = {
      id: 'color',
      type: 'color',
      file: 'tokens/a.json',
      value: '{color.black}',
      description: 'Default text',
    };
    await assert.rejects(createToken(source, { ...form, file: 'rules/index.md' }), /connected/);
    await assert.rejects(createToken(source, { ...form, id: 'color.black' }), /already exists/);
    await assert.rejects(createToken(source, { ...form, id: 'color.black.main' }), /occupies/);
    await assert.rejects(
      createToken(source, { ...form, value: '{space.4}' }),
      /space\.4 has type dimension/
    );
    assert.equal(read(dir, 'tokens/a.json'), tokens);
    assert.deepEqual(await createToken(source, form), { id: 'color' });
    assert.deepEqual(JSON.parse(read(dir, 'tokens/a.json')).color.$root, {
      $type: 'color',
      $value: '{color.black}',
      $description: 'Default text',
    });
    await deleteToken(source, 'color');
    assert.equal(read(dir, 'tokens/a.json'), tokens);
  });

  it('removes every definition, including flat legacy keys and theme overrides', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        themes: { dark: ['dark.json'] },
        nameSeparator: '-',
      },
      'tokens.json': { 'space-large': { value: '16px', type: 'dimension' } },
      'dark.json': {},
    });
    const source = join(dir, 'tokenbook.config.json');
    const base = { id: 'space.medium', type: 'dimension', file: 'tokens.json', value: '8px' };
    await createToken(source, base);
    await createToken(source, { ...base, id: 'space.small', file: 'dark.json' });
    assert.deepEqual(JSON.parse(read(dir, 'tokens.json'))['space-medium'], {
      type: 'dimension',
      value: { value: 8, unit: 'px' },
    });
    const dark = '{ "space-medium": { "$value": "12px", "$type": "dimension" } }';
    const themed = await fixture({
      'tokenbook.config.json': read(dir, 'tokenbook.config.json'),
      'tokens.json': read(dir, 'tokens.json'),
      'dark.json': dark,
    });
    await deleteToken(join(themed, 'tokenbook.config.json'), 'space.medium');
    assert.equal(JSON.parse(read(themed, 'tokens.json'))['space-medium'], undefined);
    assert.deepEqual(JSON.parse(read(themed, 'dark.json')), {});
  });

  it('keeps references and inherited groups valid during deletion', async () => {
    const tree = {
      size: {
        $type: 'dimension',
        $root: { $value: '8px' },
        main: { $value: '16px' },
      },
      alias: { $ref: '#/size/main' },
      group: { $ref: '#/size' },
      other: { $extends: '{size}', main: { $type: 'dimension', $value: '20px' } },
    };
    const dir = await fixture({
      'tokens.json': tree,
      'tokenbook.config.json': { source: ['tokens.json'] },
    });
    const source = join(dir, 'tokenbook.config.json');
    const before = read(dir, 'tokens.json');
    await assert.rejects(deleteToken(source, 'size.main'), /Unknown reference/);
    await assert.rejects(deleteToken(source, 'other.main'), /inherited/);
    await assert.rejects(deleteToken(source, 'group'), /No direct definition/);
    assert.equal(read(dir, 'tokens.json'), before);
    const data = await readToken(source, 'alias', 'dimension');
    assert.deepEqual(JSON.parse(data.sources[0].input.text), { $ref: '#/size/main' });
    await updateToken(source, 'alias', 'dimension', { values: { 'tokens.json': '{size.main}' } });
    assert.deepEqual(JSON.parse(read(dir, 'tokens.json')).alias, { $value: '{size.main}' });
    await deleteToken(source, 'alias');
    assert.equal(JSON.parse(read(dir, 'tokens.json')).alias, undefined);
    const direct = await fixture({
      'tokens.json': tree,
      'tokenbook.config.json': { source: ['tokens.json'] },
    });
    await deleteToken(join(direct, 'tokenbook.config.json'), 'alias');
    assert.equal(JSON.parse(read(direct, 'tokens.json')).alias, undefined);
  });
});

describe('settings', () => {
  it('keeps valid theme names that overlap with object properties when saving settings', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    await patchSettings(source, {
      themes: [
        { name: 'constructor', files: ['tokens/a.json'], surface: '' },
        { name: '__proto__', files: ['tokens/a.json'], surface: '#eee' },
      ],
    });
    const settings = await readSettings(source);
    assert.deepEqual(
      settings.themes.map(({ name, surface }) => [name, surface]),
      [
        ['constructor', ''],
        ['__proto__', '#eee'],
      ]
    );
    assert.equal((await loadTokenbook(source)).surfaces['__proto__'], '#eee');
  });

  it('rejects a stale form after a settings patch and returns the saved form for the next edit', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    const stale = await readSettings(source);
    await patchSettings(source, { title: 'Saved from another tab' });
    await assert.rejects(
      writeSettings(source, { ...stale, description: 'Draft description' }, undefined, stale),
      SettingsRevisionError
    );
    const current = await readSettings(source);
    assert.equal(current.title, 'Saved from another tab');
    assert.equal(current.description, '');
    const saved = await writeSettings(
      source,
      { ...current, description: ' Saved description ' },
      undefined,
      current
    );
    assert.deepEqual(saved, await readSettings(source));
    const next = await writeSettings(source, { ...saved, title: 'New title' }, undefined, saved);
    assert.equal(next.title, 'New title');
    assert.equal(next.description, 'Saved description');
  });

  it('rolls back the config when a validated theme is replaced during publication', async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'] },
      'tokens.json': { size: { $type: 'number', $value: 1 } },
      'dark.json': { size: { $value: 2 } },
    });
    const file = join(dir, 'tokenbook.config.json');
    const original = await fs.readFile(file);
    const target = await fs.realpath(file);
    const theme = join(dir, 'dark.json');
    const settings = await readSettings(file);
    const { link, writeFile } = fs;
    const mock = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
      await link(...args);
      if (args[1] === target && String(args[0]).endsWith('.tokenbook.tmp')) {
        await writeFile(theme, 'external edit');
      }
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        writeSettings(file, {
          ...settings,
          themes: [{ name: 'dark', files: ['dark.json'], surface: '' }],
        }),
        /The file changed while saving: .*dark.json/
      );
    } finally {
      mock.mock.restore();
      syncBuiltinESMExports();
    }
    assert.deepEqual(await fs.readFile(file), original);
    assert.equal(await fs.readFile(theme, 'utf8'), 'external edit');
  });

  it('reads the config as a form', async () => {
    const dir = await fixture(files);
    const settings = await readSettings(join(dir, 'tokenbook.config.json'));
    assert.equal(settings.title, 'Demo');
    assert.deepEqual(settings.locales, ['en', 'ru']);
    assert.deepEqual(settings.publish, {
      rules: true,
      changelog: true,
      agents: true,
      css: true,
      audit: true,
    });
  });

  it('keeps the MCP mode in the config only when it is not the default', async () => {
    const dir = await fixture(files);
    const file = join(dir, 'tokenbook.config.json');
    const settings = await readSettings(file);
    assert.equal(settings.mcp, 'public');
    await writeSettings(file, { ...settings, mcp: 'off' });
    assert.equal(JSON.parse(read(dir, 'tokenbook.config.json')).mcp, 'off');
    await writeSettings(file, { ...settings, mcp: 'public' });
    assert.equal(JSON.parse(read(dir, 'tokenbook.config.json')).mcp, undefined);
    await assert.rejects(writeSettings(file, { ...settings, mcp: 'everyone' as 'public' }));
  });

  it('saves a site path without changing the config on invalid input', async () => {
    const dir = await fixture(files);
    const file = join(dir, 'tokenbook.config.json');
    const settings = await readSettings(file);
    assert.equal(settings.basePath, '');
    await writeSettings(file, { ...settings, basePath: ' /docs/v1/ ' });
    assert.equal((await readSettings(file)).basePath, '/docs/v1/');

    const saved = read(dir, 'tokenbook.config.json');
    for (const basePath of [
      'docs',
      'https://example.com/docs',
      '//docs',
      '/docs/../other',
      '/a?b',
      '/доки',
      encodeURI('/доки'),
    ]) {
      await assert.rejects(writeSettings(file, { ...settings, basePath }), /site path/);
    }
    assert.equal(read(dir, 'tokenbook.config.json'), saved);

    await writeSettings(file, { ...settings, basePath: undefined });
    assert.equal((await readSettings(file)).basePath, '/docs/v1/');
    await writeSettings(file, { ...settings, basePath: '' });
    assert.equal(JSON.parse(read(dir, 'tokenbook.config.json')).basePath, undefined);
  });

  it('keeps the place of a hidden automatic section and cleans up when it comes back', async () => {
    const dir = await fixture(files);
    const file = join(dir, 'tokenbook.config.json');
    const order = async () =>
      (await buildModel(await loadConfig(file), { preview: true })).sections.map(
        (section) => section.id
      );
    const before = await order();
    assert.deepEqual(before, ['color', 'space']);
    const settings = await readSettings(file);
    await writeSettings(file, { ...settings, hidden: ['space'] });
    assert.deepEqual(await order(), before);
    await writeSettings(file, { ...(await readSettings(file)), hidden: [] });
    assert.deepEqual(await order(), before);
    assert.equal(JSON.parse(read(dir, 'tokenbook.config.json')).sections, undefined);
  });

  it('keeps a hidden subgroup private after saving visibility for another section', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        sections: [{ id: 'private', tokens: ['color.private'], hidden: true }],
      },
      'tokens.json': {
        color: {
          $type: 'color',
          private: { value: { $value: '#111' } },
          text: { $value: '#222' },
        },
        space: { $type: 'dimension', $value: '8px' },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const published = async () =>
      modelTokens(await loadTokenbook(source)).map(({ token }) => token.id);
    assert.deepEqual(await published(), ['color.text', 'space']);
    await writeSettings(source, { ...(await readSettings(source)), hidden: ['private', 'space'] });
    assert.deepEqual(await published(), ['color.text']);
    await writeSettings(source, { ...(await readSettings(source)), hidden: ['private'] });
    assert.deepEqual(await published(), ['color.text', 'space']);
  });

  it('writes only what changed and builds the site from it', async () => {
    const dir = await fixture(files);
    const file = join(dir, 'tokenbook.config.json');
    const settings = await readSettings(file);
    await writeSettings(file, {
      ...settings,
      hidden: ['space'],
      publish: { ...settings.publish, rules: false },
      links: [
        { title: 'Git', url: 'https://example.com' },
        { title: 'Old', url: 'https://old.example.com', hidden: true },
      ],
    });
    const next = JSON.parse(read(dir, 'tokenbook.config.json'));
    assert.deepEqual(next.publish, { rules: false });
    assert.deepEqual(next.links, [
      { title: 'Git', url: 'https://example.com' },
      { title: 'Old', url: 'https://old.example.com', hidden: true },
    ]);
    assert.equal(next.source[0], 'tokens/*.json');
    assert.equal(
      next.sections.find((section: { id: string }) => section.id === 'space').hidden,
      true
    );

    const model = await buildModel(await loadConfig(file));
    assert.deepEqual(model.rules, {});
    assert.equal(
      model.sections.some((section) => section.id === 'space'),
      false
    );
    assert.equal(model.count, 2);
    assert.deepEqual(model.links, [{ title: 'Git', url: 'https://example.com' }]);
    const preview = await buildModel(await loadConfig(file), { preview: true });
    assert.equal(
      preview.sections.some((section) => section.id === 'space'),
      true
    );
    assert.match(preview.rules.index, /color\.black/);
  });

  it('saves versions, pages and usage, and drops them when empty', async () => {
    const dir = await fixture(files);
    const file = join(dir, 'tokenbook.config.json');
    const settings = await readSettings(file);
    assert.deepEqual([settings.versions, settings.pages, settings.usage], [[], [], []]);
    await writeSettings(file, {
      ...settings,
      versions: [
        { name: 'latest', url: '/' },
        { name: '', url: '' },
      ],
      pages: ['docs/*.md', ''],
      usage: ['src'],
    });
    const next = JSON.parse(read(dir, 'tokenbook.config.json'));
    assert.deepEqual(next.versions, [{ name: 'latest', url: '/' }]);
    assert.deepEqual(next.pages, ['docs/*.md']);
    assert.deepEqual(next.usage, ['src']);
    await writeSettings(file, {
      ...(await readSettings(file)),
      versions: [],
      pages: [],
      usage: [],
    });
    const cleared = JSON.parse(read(dir, 'tokenbook.config.json'));
    assert.deepEqual(
      [cleared.versions, cleared.pages, cleared.usage],
      [undefined, undefined, undefined]
    );
    await assert.rejects(
      writeSettings(file, { ...settings, versions: [{ name: '1.0', url: 'v1.0/' }] }),
      /version needs a name/
    );
  });

  it('leaves the file as it was when the form is wrong', async () => {
    const dir = await fixture(files);
    const file = join(dir, 'tokenbook.config.json');
    const settings = await readSettings(file);
    await assert.rejects(
      writeSettings(file, {
        ...settings,
        themes: [{ name: 'dark', files: ['nope/*.json'], surface: '' }],
      })
    );
    await assert.rejects(writeSettings(file, { ...settings, locales: ['ru'] }), /default language/);
    assert.equal(read(dir, 'tokenbook.config.json'), config);
  });
});

describe('context files on disk', () => {
  it('keeps assets managed in settings inside the project even through symbolic links', async () => {
    const external = await fixture({ 'logo.svg': '<svg id="original"/>' });
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': {
        source: ['tokens/*.json'],
        context: { dir: 'linked/ai' },
        generate: [{ format: 'css', path: 'linked/styles.css' }],
        translations: { de: 'linked/de.json' },
      },
    });
    symlinkSync(external, join(dir, 'linked'), 'junction');
    symlinkSync(join(external, 'logo.svg'), join(dir, 'tokenbook-logo.svg'));
    const source = join(dir, 'tokenbook.config.json');
    const outside = /inside the config folder/;
    await assert.rejects(writeContext(source), outside);
    await assert.rejects(writeGenerated(source), outside);
    await assert.rejects(
      saveTranslation(source, { code: 'de', strings: { 'site.theme': 'Thema' } }),
      outside
    );
    await assert.rejects(
      saveLogo(source, {
        variant: 'light',
        name: 'mark.svg',
        data: Buffer.from('<svg/>').toString('base64'),
      }),
      outside
    );
    assert.deepEqual(await fs.readdir(external), ['logo.svg']);
    assert.equal(read(external, 'logo.svg'), '<svg id="original"/>');
    const kept = await writeGenerated(
      { source: ['tokens/*.json'], generate: [{ format: 'css', path: 'tokenbook-logo.svg' }] },
      dir,
      { keepExisting: true }
    );
    assert.deepEqual(kept.kept, ['tokenbook-logo.svg']);
    const explicit = await writeContext(source, { out: join(external, 'explicit') });
    assert.ok(explicit.files.some(({ file }) => file === 'tokens.json'));
    await fs.mkdir(join(dir, 'styles'));
    symlinkSync(join(dir, 'styles'), join(dir, 'local-link'), 'junction');
    await writeGenerated(
      { source: ['tokens/*.json'], generate: [{ format: 'css', path: 'local-link/tokens.css' }] },
      dir
    );
    assert.match(read(dir, 'styles/tokens.css'), /--color-white/);
  });

  it('refuses to publish over the source tokens and leaves the entire export untouched', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], output: '.' },
      'tokens.json': tokens,
      'llms.txt': 'Existing context\n',
    });
    await assert.rejects(
      writeContext(join(dir, 'tokenbook.config.json')),
      /output would overwrite or become a project input/
    );
    assert.equal(read(dir, 'tokens.json'), tokens);
    assert.equal(read(dir, 'llms.txt'), 'Existing context\n');
    assert.equal(existsSync(join(dir, 'llms-full.txt')), false);
  });

  it('rolls back context files already published when the next write fails', async (t) => {
    const dir = await fixture({ ...files, 'tokenbook-static/llms.txt': 'Existing context\n' });
    const blocked = join(await fs.realpath(dir), 'tokenbook-static', 'tokens.md');
    const { link } = fs;
    const mock = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
      if (args[1] === blocked) throw new Error('simulated write failure');
      return link(...args);
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        writeContext(join(dir, 'tokenbook.config.json')),
        /simulated write failure/
      );
    } finally {
      mock.mock.restore();
      syncBuiltinESMExports();
    }
    assert.equal(read(dir, 'tokenbook-static/llms.txt'), 'Existing context\n');
    assert.equal(existsSync(join(dir, 'tokenbook-static/llms-full.txt')), false);
    assert.equal(existsSync(join(dir, 'tokenbook-static/tokens.json')), false);
  });

  it('writes the files for AI and reports what changed', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    const first = await writeContext(source);
    assert.deepEqual(
      first.files.map((item) => item.file),
      ['llms.txt', 'llms-full.txt', 'tokens.md', 'tokens.json', 'DESIGN.md']
    );
    assert.ok(first.files.every((item) => item.changed));
    assert.match(read(dir, 'tokenbook-static/llms-full.txt'), /color\.white/);
    assert.ok(statSync(join(dir, first.dir, 'tokens.json')).size > 0);

    assert.ok((await writeContext(source)).files.every((item) => !item.changed));
    await writeRule(source, 'color', 'New rule');
    const third = await writeContext(source);
    assert.equal(third.files.find((item) => item.file === 'tokens.md')?.changed, true);
  });
});

describe('environment', () => {
  it('ignores quotes in comments after a quoted value', () => {
    assert.deepEqual(parseEnvFile('A="x # y" # "note"\nB=plain # "note"'), {
      A: 'x # y',
      B: 'plain',
    });
  });

  it('reads .env.local over .env next to the config', async () => {
    const dir = await fixture({
      ...files,
      '.env': 'DEEPSEEK_API_KEY=aaaa\nOPENAI_API_KEY=old',
      '.env.local': '# local\nexport OPENAI_API_KEY="bbbb"  \nBAD LINE',
    });
    const env = await environment(dir, {});
    assert.equal(env.DEEPSEEK_API_KEY, 'aaaa');
    assert.equal(env.OPENAI_API_KEY, 'bbbb');
    assert.deepEqual(parseEnvFile('A=1 # note\nB="x y"\n\nC='), { A: '1', B: 'x y' });
  });
});

describe('generated style files', () => {
  it('checks the whole export for source paths including symlinks and new glob matches', async () => {
    const dir = await fixture(files);
    const alias = join(dir, 'tokens.css');
    symlinkSync('tokens/a.json', alias);
    const baseConfig = JSON.parse(config);
    for (const path of ['tokens.css', 'tokens/new.json']) {
      await assert.rejects(
        writeGenerated(
          {
            ...baseConfig,
            generate: [
              { format: 'css', path: 'styles/valid.css' },
              { format: 'css', path },
            ],
          },
          dir
        ),
        /output would overwrite or become a project input/
      );
      assert.equal(read(dir, 'tokens/a.json'), tokens);
      assert.equal(existsSync(join(dir, 'styles/valid.css')), false);
      assert.equal(existsSync(join(dir, 'tokens/new.json')), false);
    }
    assert.equal(lstatSync(alias).isSymbolicLink(), true);
  });

  for (const [group, themed] of [
    ['size', false],
    ['size', true],
    ['spacing', true],
  ] as const) {
    it(`rejects conflicting Tailwind names for space and ${group} (themed: ${themed})`, async () => {
      const dir = await fixture({
        'tokenbook.config.json': {
          source: ['tokens.json'],
          themes: themed ? { light: ['light.json'], dark: ['dark.json'] } : undefined,
          generate: [
            { format: 'css', path: 'tokens.css' },
            { format: 'tailwind', path: 'theme.css' },
          ],
        },
        'tokens.json': {
          space: { $type: 'dimension', sm: { $value: { value: 8, unit: 'px' } } },
          [group]: { $type: 'dimension', sm: { $value: { value: 24, unit: 'px' } } },
        },
        'light.json': {},
        'dark.json': {},
        'theme.css': 'Original theme',
      });
      const source = join(dir, 'tokenbook.config.json');
      const config = await loadConfig(source);
      const model = await buildModel(config);
      const { errors } = await checkTokens(config);
      assert.equal(errors.length, 1);
      assert.equal(errors[0].code, 'duplicate-tailwind-var');
      for (const text of ['--spacing-sm', 'space.sm', `${group}.sm`]) {
        assert.ok(errors[0].message.includes(text));
      }
      assert.throws(() => generateFile(model, 'tailwind'), /--spacing-sm/);
      await assert.rejects(writeGenerated(source), /--spacing-sm/);
      assert.equal(read(dir, 'theme.css'), 'Original theme');
      assert.equal(existsSync(join(dir, 'tokens.css')), false);
      assert.match(generateFile(model, 'css'), /--space-sm: 8px/);
      assert.ok(generateFile(model, 'scss').includes(`$${group}-sm: var(--${group}-sm)`));
      assert.deepEqual(
        (await checkTokens({ ...config, generate: [{ format: 'css' }] })).errors,
        []
      );
      const hidden = { ...config, sections: [{ id: 'internal', tokens: [group], hidden: true }] };
      assert.deepEqual((await checkTokens(hidden)).errors, []);
      assert.match(generateFile(await buildModel(hidden), 'tailwind'), /--spacing-sm:/);
    });
  }

  it('uses the same Tailwind visibility in automatic sections, preview and saved files', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['base.json'],
        generate: [{ format: 'tailwind', path: 'theme.css' }],
        sections: [
          { id: 'secret', tokens: ['size.private'], hidden: true },
          { id: 'size', tokens: ['size'], automatic: true },
        ],
      },
      'base.json': {
        size: {
          $type: 'dimension',
          private: { sm: { $value: { value: 32, unit: 'px' } } },
          ok: { $value: { value: 8, unit: 'px' } },
        },
        space: { $type: 'dimension', private: { sm: { $value: { value: 4, unit: 'px' } } } },
      },
    });
    const source = join(dir, 'tokenbook.config.json');
    const config = await loadConfig(source);
    assert.deepEqual((await checkTokens(config)).errors, []);
    const preview = generateFile(await buildModel(config, { preview: true }), 'tailwind');
    await writeGenerated(source);
    assert.equal(read(dir, 'theme.css'), preview);
    assert.match(preview, /--spacing-private-sm: 4px;/);
    assert.match(preview, /--spacing-ok: 8px;/);
    assert.doesNotMatch(preview, /32px/);

    // Явный родитель включает и токены вложенного скрытого раздела.
    delete config.sections![1].automatic;
    assert.ok(
      (await checkTokens(config)).errors.some(({ code }) => code === 'duplicate-tailwind-var')
    );
    const visible = await buildModel(config);
    assert.throws(() => generateFile(visible, 'tailwind'), /--spacing-private-sm/);
  });

  it('builds Tailwind, SCSS and Less from the same tokens', async () => {
    const dir = await fixture(files);
    const model = await buildModel(await loadConfig(join(dir, 'tokenbook.config.json')));
    assert.match(generateFile(model, 'css'), /--color-white/);
    assert.match(generateFile(model, 'tailwind'), /@theme/);
    assert.match(generateFile(model, 'scss'), /\$color-white: var\(--color-white\)/);
    assert.match(generateFile(model, 'less'), /@color-white: var\(--color-white\)/);
  });

  it('builds SwiftUI and Android resource files with ready values', async () => {
    const model = await buildModel(await loadConfig('examples/pbstyles/tokenbook.config.json'));
    const swift = generateFile(model, 'swift');
    assert.match(swift, /^\/\/ Tokens from tokenbook: pbstyles\./);
    assert.match(swift, /\nimport SwiftUI\n/);
    assert.match(swift, /public enum Colors \{\n {4}public static let /);
    assert.match(
      swift,
      /public static let \w+ = Color\(red: [\d.]+, green: [\d.]+, blue: [\d.]+, opacity: 1\)/
    );
    assert.match(swift, /public static let componentButtonPadding: CGFloat = 12\n/);
    assert.match(swift, /Font\.custom\("Inter", size: 16\)\.weight\(\.regular\)/);
    // Цвет вне sRGB (display-p3) не теряется молча: он назван в комментарии.
    assert.match(swift, /Not converted \(not sRGB\): color\.demo\.vivid/);
    const android = generateFile(model, 'android');
    assert.match(android, /^<\?xml version="1\.0" encoding="utf-8"\?>\n/);
    assert.match(android, /<color name="component_button_fill">#FF2563EB<\/color>/);
    assert.match(android, /<dimen name="component_button_padding">12dp<\/dimen>/);
    assert.match(android, /<integer name="motion_duration_standard">180<\/integer>/);
  });

  it('exports colors that exist only in a secondary theme', async () => {
    const model = await modelFrom(
      {
        'tokens/base.json': {},
        'themes/light.json': {},
        'themes/dark.json': { color: { $type: 'color', accent: { $value: '#f00' } } },
      },
      { themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] } }
    );
    assert.match(generateFile(model, 'android'), /<color name="accent_dark">#FFFF0000<\/color>/);
    assert.match(generateFile(model, 'swift'), /public enum Dark \{\n\s+public static let accent/);
  });

  it('generates Swift for reserved names and multiline titles', async () => {
    const model = await modelFrom(
      {
        'tokens/base.json': { color: { $type: 'color', class: { $value: '#123' } } },
        'themes/any.json': { color: { class: { $value: '#456' } } },
      },
      { title: 'Brand\nKit', themes: { light: ['tokens/base.json'], Any: ['themes/any.json'] } }
    );
    const swift = generateFile(model, 'swift');
    assert.match(swift, /^\/\/ Tokens from tokenbook: Brand Kit\./);
    assert.ok(swift.includes('public static let `class`'));
    assert.ok(swift.includes('public enum `Any`'));
  });

  it('keeps native theme names unique and generates valid XML comments', async () => {
    const model = await modelFrom(
      {
        'tokens/base.json': {
          color: {
            $type: 'color',
            accent: { $value: '#000' },
            'accent-high-contrast': { $value: '#000' },
          },
        },
        'themes/light.json': {},
        'themes/contrast.json': { color: { accent: { $value: '#f00' } } },
      },
      {
        title: 'Brand -- refreshed',
        themes: {
          light: ['themes/light.json'],
          'high-contrast': ['themes/contrast.json'],
          'high contrast': ['themes/contrast.json'],
          '🌘': ['themes/contrast.json'],
        },
      }
    );
    const android = generateFile(model, 'android');
    const names = [...android.matchAll(/<color name="([^"]+)"/g)].map(([, name]) => name);
    assert.equal(new Set(names).size, names.length);
    for (const [, comment] of android.matchAll(/<!--(.*?)-->/g)) {
      assert.doesNotMatch(comment, /--/);
    }
    const swift = generateFile(model, 'swift');
    assert.equal(swift.match(/public enum HighContrast \{/g)?.length, 1);
    assert.match(swift, /public enum HighContrast2 \{/);
    assert.match(swift, /public enum Theme \{/);
  });

  it('escapes theme names inside CSS selectors', async () => {
    const model = await modelFrom(
      { 'tokens/base.json': {}, 'themes/contrast.json': {} },
      { themes: { light: ['tokens/base.json'], 'high "contrast"': ['themes/contrast.json'] } }
    );
    assert.ok(generateFile(model, 'css').includes(String.raw`[data-theme="high \"contrast\""]`));
  });

  it('exports inherited CSS variables that only exist in one theme', async () => {
    const model = await modelFrom(
      {
        'tokens/base.json': { source: { $type: 'color', accent: { $value: '#f00' } } },
        'themes/dark.json': { color: { $extends: '{source}' } },
      },
      { themes: { light: ['tokens/base.json'], dark: ['themes/dark.json'] } }
    );
    assert.match(
      generateFile(model, 'css'),
      /\[data-theme="dark"\] \{[^}]*--color-accent: #ff0000;/
    );
  });

  it('makes Tailwind follow the theme when its name differs from the token variable', async () => {
    const blue = (r: number) => ({
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [r, 0, 1] },
    });
    const model = await modelFrom(
      {
        'tokens/base.json': { palette: { blue: { 500: blue(0) } }, color: { primary: blue(0) } },
        'themes/light.json': {},
        'themes/dark.json': { palette: { blue: { 500: blue(1) } }, color: { primary: blue(1) } },
      },
      { themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] } }
    );
    const theme = generateFile(model, 'tailwind');
    // Имя совпало: значение светлой темы, тёмную переопределяет tokens.css.
    assert.match(theme, /@theme \{\n {2}--color-primary: #0000ff;/);
    // Имя не совпало: ссылка на переменную токена, иначе тёмная тема не дойдёт до утилиты.
    assert.match(theme, /@theme inline \{\n {2}--color-blue-500: var\(--palette-blue-500\);/);
    assert.match(generateFile(model, 'css'), /--palette-blue-500: #ff00ff;/);
  });

  it('writes only formats that have a path, a folder gets the default name', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    await assert.rejects(writeGenerated(source), /No file has a path/);
    const config = JSON.parse(read(dir, 'tokenbook.config.json'));
    config.generate = [{ format: 'css', path: 'styles/' }, { format: 'scss' }];
    const next = await fixture({ ...files, 'tokenbook.config.json': JSON.stringify(config) });
    const done = await writeGenerated(join(next, 'tokenbook.config.json'));
    assert.deepEqual(
      done.files.map((item) => item.path),
      ['styles/tokens.css']
    );
    assert.match(read(next, 'styles/tokens.css'), /--color-white/);
    assert.equal(
      (await writeGenerated(join(next, 'tokenbook.config.json'))).files[0].changed,
      false
    );
  });

  it('leaves a style file the project already has when asked (first run)', async () => {
    const config = JSON.parse(files['tokenbook.config.json']);
    config.generate = [{ format: 'css', path: 'styles/tokens.css' }];
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': JSON.stringify(config),
      'styles/tokens.css': ':root { --mine: 1px; }\n',
    });
    const source = join(dir, 'tokenbook.config.json');
    const done = await writeGenerated(source, undefined, { keepExisting: true });
    assert.deepEqual(done, { files: [], kept: ['styles/tokens.css'] });
    assert.equal(read(dir, 'styles/tokens.css'), ':root { --mine: 1px; }\n');
  });
});

describe('logo', () => {
  it('does not follow a logo link over the token source', async () => {
    const dir = await fixture(files);
    const logo = join(dir, 'tokenbook-logo.svg');
    symlinkSync('tokens/a.json', logo);
    await assert.rejects(
      saveLogo(join(dir, 'tokenbook.config.json'), {
        variant: 'light',
        name: 'mark.svg',
        data: Buffer.from('<svg/>').toString('base64'),
      }),
      /output would overwrite or become a project input/
    );
    assert.equal(read(dir, 'tokens/a.json'), tokens);
    assert.ok(lstatSync(logo).isSymbolicLink());
  });

  it('saves next to the config and rejects wrong types', async () => {
    const dir = await fixture(files);
    const source = join(dir, 'tokenbook.config.json');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');
    assert.deepEqual(await saveLogo(source, { variant: 'dark', name: 'My Logo.SVG', data: svg }), {
      path: 'tokenbook-logo-dark.svg',
    });
    assert.match(read(dir, 'tokenbook-logo-dark.svg'), /<svg/);
    await assert.rejects(
      saveLogo(source, { variant: 'light', name: 'x.exe', data: svg }),
      /svg, png/
    );
  });

  it('puts the logo into the model', async () => {
    const config = JSON.parse(files['tokenbook.config.json']);
    config.brand = { name: 'Acme', logo: 'logo.svg' };
    const dir = await fixture({
      ...files,
      'tokenbook.config.json': JSON.stringify(config),
      'logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
    const model = await buildModel(await loadConfig(join(dir, 'tokenbook.config.json')));
    assert.equal(model.brand.name, 'Acme');
    assert.match(model.brand.logo ?? '', /^data:image\/svg\+xml/);
  });
});

it('round trips family names containing commas and quoted names', () => {
  const fonts = ['A, B', '"Test"'];
  const input = valueInput('fontFamily', fonts);
  assert.deepEqual(parseInput('fontFamily', input.text, fonts), fonts);
});
