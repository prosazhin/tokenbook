import { it } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile, symlink, stat, chmod, readlink, readdir } from 'node:fs/promises';
import { checkTokens, formatCheckReport, validateValue } from '../src/core/check.ts';
import {
  writeAtomic,
  updateToken,
  deleteToken,
  createToken,
  readRule,
  writeRule,
  readToken,
} from '../src/core/edit.ts';
import { fixture, resolvedConfig } from './helpers.ts';

it('reports malformed composite fields at the right level, including nested array paths', () => {
  for (const [type, value, pattern] of [
    ['gradient', {}, /array of stops/],
    ['gradient', [false], /\[0\] expected an object/],
    ['shadow', [{ inset: 'yes' }], /\[0\] inset: expected a boolean/],
    ['strokeStyle', { dashArray: '2px', lineCap: 'round' }, /dashArray: expected an array/],
    ['color', { colorSpace: 'srgb', components: [0, null, 0] }, /components must be/],
    ['color', { colorSpace: 'srgb', components: [0, 0] }, /components must be/],
  ] as const)
    assert.match(validateValue(type, value).errors.join(' '), pattern);
});

it('collects errors in role exceptions, prefixes, group metadata, pages and empty translations in one report', async () => {
  const config = await resolvedConfig(
    {
      'tokens/bad.json': {
        $type: 'nonsense',
        $deprecated: 0,
        $root: false,
        invalid: 0,
        child: { $type: 'number', $value: 7, note: 8 },
      },
      'pages/---.md': '# Example',
      'xx.json': { unrelated: 'ignored' },
    },
    {
      designMd: { primary: 'child' },
      roles: [{ token: 'child', allowed: ['other'], exception: { owner: 'QA', reason: ' ' } }],
      usagePrefixes: [''],
      translations: { xx: 'xx.json' },
    }
  );
  const report = await checkTokens(config);
  for (const code of [
    'invalid-roles',
    'invalid-usage-prefixes',
    'unknown-type',
    'invalid-deprecated',
    'invalid-root',
    'invalid-node',
    'invalid-page-id',
  ]) {
    assert.ok(
      report.errors.some((i) => i.code === code),
      code
    );
  }
  assert.ok(report.warnings.some((i) => i.code === 'translation-empty'));
  assert.ok(report.warnings.some((i) => i.code === 'design-md-primary'));
  const formatted = formatCheckReport(report, config.rootDir);
  assert.match(formatted, /\(config\)/);
  assert.match(formatted, /Page file name has no letters/);
  assert.doesNotMatch(formatted, /invalid\.note|child\.note/);
  for (const role of [
    { token: 'x', allowed: [] },
    { token: 'x', allowed: [' '] },
    { token: 'x', allowed: ['y'], exception: { owner: '', reason: 'ok' } },
  ]) {
    assert.ok(
      (await checkTokens({ ...config, roles: [role] })).errors.some(
        (i) => i.code === 'invalid-roles'
      )
    );
  }
});

it('preserves mode bits, links, exact newlines and removes temporary files after a failed atomic replacement', async () => {
  const root = await fixture({ 'sub/a': 'x' });
  const file = join(root, 'sub/a'),
    link = join(root, 'alias');
  await chmod(file, 0o750);
  await symlink('sub/a', link);
  await writeAtomic(link, 'text');
  assert.equal(await readlink(link), 'sub/a');
  assert.equal((await stat(file)).mode & 0o777, 0o750);
  assert.equal(await readFile(file, 'utf8'), 'text\n');
  await writeAtomic(file, 'exact', { trailingNewline: false });
  assert.equal(await readFile(file, 'utf8'), 'exact');
  await writeAtomic(join(root, 'empty'), '');
  await assert.rejects(writeAtomic(join(root, 'sub'), 'cannot replace directory'));
  assert.deepEqual((await readdir(root)).sort(), ['alias', 'empty', 'sub']);
});

it('validates untyped edit requests, protects shared section rules, and prevents deleting either end of a role', async () => {
  const original = { a: { $type: 'number', $value: 4 }, b: { $type: 'number', $value: 6 } };
  const root = await fixture({ 'base.json': original, 'rules/a.md': 'Shared {a}' });
  const config = {
    source: ['base.json'],
    sections: [{ id: 'a', tokens: ['a', 'b'] }],
    roles: [{ token: 'a', allowed: ['b'] }],
  };
  for (const [patch, pattern] of [
    [{ values: { 'base.json': 1 } }, /Values/],
    [{ description: false }, /Description/],
    [{ deprecated: 1 }, /Deprecated/],
    [{ name: 'first' }, /split the rule/],
  ] as const)
    await assert.rejects(
      updateToken(config, 'a', 'number', patch as Parameters<typeof updateToken>[3], root),
      pattern
    );
  for (const id of ['a', 'b'])
    await assert.rejects(deleteToken(config, id, root), /roles or figmaIds/);
  const input = { id: 'bad-key', file: 'base.json', value: '7', type: 'number' };
  await assert.rejects(createToken({ ...config, nameSeparator: '-' }, input, root), /Use dots/);
  await assert.rejects(
    createToken(config, { ...input, type: 'weird' }, root),
    /Unknown token type/
  );
  await assert.rejects(readRule({ ...config, rules: ['rules/a.md'] }, 'b', root), /plain folder/);
  await assert.rejects(
    readRule({ ...config, rules: ['../rules/*.md'] }, 'b', root),
    /Invalid rule key/
  );
  await assert.rejects(
    writeRule({ ...config, locale: 'ru', rules: [] }, 'b', 'text', root),
    /Настройка rules/
  );
  assert.equal(await readFile(join(root, 'base.json'), 'utf8'), JSON.stringify(original));
  assert.deepEqual(await readdir(join(root, 'rules')), ['a.md']);
});

it('preserves legacy metadata, page references and code samples through creation and rename', async () => {
  const root = await fixture({
    'base.json': {
      space: {
        sm: { type: 'dimension', value: '4px' },
        md: { type: 'dimension', value: '{space.sm.value}' },
      },
    },
    'pages/intro.md': 'Use {space.sm} with {space.md}. `{space.sm}`',
  });
  const config = { source: ['base.json'] };
  const file = join(root, 'base.json');
  const input = {
    id: 'space',
    file: 'base.json',
    type: 'dimension',
    value: '8px',
    description: '  note  ',
  };
  await assert.rejects(createToken(config, input, root), /group already occupies/);
  await createToken(config, { ...input, id: 'space.lg' }, root);
  await createToken(config, { ...input, id: 'space.xl', description: '' }, root);
  await updateToken(config, 'space.sm', 'dimension', { name: 'xs', deprecated: '   ' }, root);
  const tree = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(tree.space.lg.comment, 'note');
  assert.equal(Object.hasOwn(tree.space.xl, 'comment'), false);
  assert.equal(tree.space.md.value, '{space.xs.value}');
  assert.equal(
    await readFile(join(root, 'pages/intro.md'), 'utf8'),
    'Use {space.xs} with {space.md}. `{space.sm}`\n'
  );
});

it('records inferred type when replacing an untyped alias with a literal and keeps group roots editable', async () => {
  const root = await fixture({
    'base.json': {
      n: { $type: 'number', $value: 7 },
      alias: { $value: '{n}' },
      size: { $root: { $type: 'number', $value: 4 }, other: { $type: 'number', $value: 5 } },
    },
  });
  const config = { source: ['base.json'] };
  await updateToken(config, 'alias', 'number', { values: { 'base.json': '9' } }, root);
  assert.deepEqual(JSON.parse(await readFile(join(root, 'base.json'), 'utf8')).alias, {
    $type: 'number',
    $value: 9,
  });
  const original = await readToken(config, 'size', 'number', root);
  assert.equal(original.sources[0].input.text, '4');
  await assert.rejects(
    updateToken(config, 'size', 'number', { name: 'gap', revision: original.revision }, root),
    /Rename the group/
  );
  await updateToken(
    config,
    'size',
    'number',
    { values: { 'base.json': '8' }, revision: original.revision },
    root
  );
  const tree = JSON.parse(await readFile(join(root, 'base.json'), 'utf8'));
  assert.equal(tree.size.$root.$value, 8);
  assert.equal(tree.size.other.$value, 5);
});
