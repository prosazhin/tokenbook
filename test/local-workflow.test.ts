import assert from 'node:assert/strict';
import {
  renameSync,
  symlinkSync,
  unlinkSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { cli, fixture } from './helpers.ts';

it('previews changes, migrates selected code safely and undoes only intact patches', async () => {
  const config = {
    source: ['tokens.json'],
    usage: ['src'],
    roles: [{ token: 'action', allowed: ['color.blue'] }],
    figmaIds: { v1: 'color.blue' },
  };
  const original = {
    color: { $type: 'color', blue: { $value: '#123456' } },
    action: { $type: 'color', $value: '{color.blue}' },
  };
  const style = 'a{ color:var(--color-blue) } /* var(--color-blue) */';
  const dir = await fixture({
    'tokenbook.config.json': config,
    'tokens.json': original,
    'src/a.css': style,
    'src/b.css': style,
    'rules/color.blue.md': 'Use {color.blue}.',
  });
  const run = (...args: string[]) =>
    cli('migrate', '--config', join(dir, 'tokenbook.config.json'), ...args);
  const args = ['--from', 'color.blue', '--to', 'brand', '--code', 'src/a.css'];
  const before = run(...args);
  assert.equal(before.status, 0, before.stderr + before.stdout);
  const plan = JSON.parse(before.stdout);
  assert.ok(plan.patch.length >= 4);
  assert.equal(plan.locations.length, 2);
  assert.equal(readFileSync(join(dir, 'src/a.css'), 'utf8'), style);
  assert.equal(run('--from', 'color.blue', '--remove').status, 1);
  writeFileSync(join(dir, 'src/a.css'), style + ' ');
  assert.equal(run(...args, '--apply', plan.revision).status, 1);
  writeFileSync(join(dir, 'src/a.css'), style);
  const applied = run(...args, '--apply', plan.revision);
  assert.equal(applied.status, 0, applied.stderr);
  const { receipt } = JSON.parse(applied.stdout);
  assert.equal(
    readFileSync(join(dir, 'src/a.css'), 'utf8'),
    style.replace('--color-blue', '--color-brand')
  );
  assert.equal(readFileSync(join(dir, 'src/b.css'), 'utf8'), style);
  assert.equal(
    readFileSync(join(dir, 'rules/color.brand.md'), 'utf8').trim(),
    'Use {color.brand}.'
  );
  assert.equal(
    JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8')).figmaIds.v1,
    'color.brand'
  );
  assert.equal(run(...args, '--apply', plan.revision).status, 1);
  const current = readFileSync(join(dir, 'tokens.json'), 'utf8');
  writeFileSync(join(dir, 'tokens.json'), current + ' ');
  assert.equal(run('--undo', receipt).status, 1);
  writeFileSync(join(dir, 'tokens.json'), current);
  const path = join(dir, 'src/a.css');
  renameSync(path, path + '.backup');
  symlinkSync('a.css.backup', path);
  assert.equal(run('--undo', receipt).status, 1);
  assert.match(readFileSync(path, 'utf8'), /--color-brand/);
  unlinkSync(path);
  renameSync(path + '.backup', path);
  const undone = run('--undo', receipt);
  assert.equal(undone.status, 0, undone.stderr);
  assert.equal(readFileSync(join(dir, 'src/a.css'), 'utf8'), style);
  assert.equal(readFileSync(join(dir, 'tokens.json'), 'utf8'), JSON.stringify(original));
  assert.equal(existsSync(join(dir, 'rules/color.brand.md')), false);
  assert.equal(run('--undo', receipt).status, 1);
});

it('distinguishes a wrong reference, a matching literal and an unknown role', async () => {
  const dir = await fixture({
    'tokenbook.config.json': {
      source: ['tokens.json'],
      roles: ['correct', 'wrong', 'raw', 'missing'].map((token) => ({ token, allowed: ['brand'] })),
    },
    'tokens.json': {
      $type: 'color',
      brand: { $value: '#112233' },
      other: { $value: '#112233' },
      correct: { $value: '{brand}' },
      wrong: { $value: '{other}' },
      raw: { $value: '#112233' },
    },
  });
  const result = cli('roles', '--config', join(dir, 'tokenbook.config.json'));
  assert.equal(result.status, 1);
  assert.deepEqual(
    JSON.parse(result.stdout).map((row: { result: string }) => row.result),
    ['pass', 'violation', 'suspect', 'unknown']
  );
});

it('maps renamed variables by id, exports selected changes once and detects conflicts', async () => {
  const figma = {
    variableCollections: {
      c: { id: 'c', name: 'Colors', defaultModeId: 's', modes: [{ name: 'Value', modeId: 's' }] },
    },
    variables: {
      v: {
        id: 'v',
        name: 'old/red',
        variableCollectionId: 'c',
        resolvedType: 'COLOR',
        valuesByMode: { s: { r: 0, g: 0, b: 0, a: 1 } },
      },
      link: {
        id: 'link',
        name: 'alias',
        variableCollectionId: 'c',
        resolvedType: 'COLOR',
        valuesByMode: { s: { type: 'VARIABLE_ALIAS', id: 'v' } },
      },
    },
  };
  const dir = await fixture({
    'variables.json': figma,
    'tokenbook.config.json': { source: ['tokens.json'], figmaIds: { v: 'renamed' } },
    'tokens.json': {
      $type: 'color',
      renamed: { $value: '#ff0000' },
      alias: { $value: '{renamed}' },
    },
  });
  const run = (name: string, ...args: string[]) =>
    cli('figma-diff', join(dir, name), '--config', join(dir, 'tokenbook.config.json'), ...args);
  const output = join(dir, 'copy.json');
  const result = run('variables.json', '--select', 'v', '--out', output);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).rows[0].matchedBy, 'id');
  assert.equal(JSON.parse(run('copy.json').stdout).rows[0].status, 'same');
  assert.equal(JSON.parse(run('copy.json').stdout).rows[1].status, 'same');
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'variables.json'), 'utf8')), figma);
  assert.equal(run('variables.json', '--select', 'v', '--out', output).status, 1);
  const proposal = run('variables.json', '--ancestor', output);
  assert.equal(proposal.status, 0, proposal.stderr);
  const review = JSON.parse(proposal.stdout);
  assert.equal(review.rows[0].status, 'figma-changed');
  assert.equal(review.projectProposals.length, 1);
  assert.equal(review.projectProposals[0].token.$value.hex, '#000000');
  assert.equal(review.projectProposals[0].id, 'renamed');
  assert.equal(
    run('variables.json', '--ancestor', output, '--select', 'v', '--out', join(dir, 'ignore.json'))
      .status,
    1
  );
  assert.equal(existsSync(join(dir, 'ignore.json')), false);
  assert.equal(
    JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')).renamed.$value,
    '#ff0000'
  );
  figma.variables.v.valuesByMode.s.b = 1;
  writeFileSync(join(dir, 'base.json'), JSON.stringify(figma));
  assert.equal(
    JSON.parse(run('variables.json', '--ancestor', join(dir, 'base.json')).stdout).rows[0].status,
    'conflict'
  );
});

it('reports explicit application prefixes and protects a deletion until usage is clear', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'], usage: ['src'], usagePrefixes: ['theme-'] },
    'tokens.json': { brand: { $type: 'color', $value: '#000000' } },
    'src/a.css': 'a{color:var(--theme-brand)}',
    'rules/index.md': '@role {brand} → {missing}\n\n```\n@role {demo} → {missing}\n```',
  });
  const file = join(dir, 'tokenbook.config.json');
  const roles = JSON.parse(cli('roles', '--config', file).stdout);
  assert.deepEqual(
    roles.map((r: { token: string }) => r.token),
    ['brand']
  );
  const args = ['migrate', '--config', file, '--from', 'brand', '--remove'];
  const refused = cli(...args);
  assert.equal(refused.status, 1);
  assert.equal(JSON.parse(refused.stdout).locations[0].variable, '--theme-brand');
  writeFileSync(join(dir, 'src/a.css'), '');
  writeFileSync(join(dir, 'rules/index.md'), '');
  const plan = JSON.parse(cli(...args).stdout);
  assert.ok(plan.revision, plan.blocked);
  const result = cli(...args, '--apply', plan.revision);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')).brand, undefined);
  assert.equal(
    cli('migrate', '--config', file, '--undo', JSON.parse(result.stdout).receipt).status,
    0
  );
});

it('keeps documented exceptions visible and rejects ambiguous variable exports', async () => {
  const config = {
    source: ['tokens.json'],
    roles: [
      { token: 'wrong', allowed: ['brand'], exception: { owner: 'team', reason: 'Legacy link' } },
    ],
  };
  const variable = {
    variableCollectionId: 'c',
    name: 'brand',
    resolvedType: 'COLOR',
    valuesByMode: { m: { r: 0, g: 0, b: 0, a: 1 } },
  };
  const dir = await fixture({
    'tokenbook.config.json': config,
    'tokens.json': {
      $type: 'color',
      brand: { $value: '#123456' },
      other: { $value: '#123456' },
      wrong: { $value: '{other}' },
    },
    'input.json': {
      variableCollections: { c: { name: 'Theme', modes: [{ modeId: 'm', name: 'Default' }] } },
      variables: { a: { ...variable, id: 'a' }, b: { ...variable, id: 'b' } },
    },
  });
  const file = join(dir, 'tokenbook.config.json');
  const roles = cli('roles', '--config', file);
  assert.equal(roles.status, 0);
  assert.equal(JSON.parse(roles.stdout)[0].result, 'violation');
  const args = ['figma-diff', join(dir, 'input.json'), '--config', file];
  assert.equal(JSON.parse(cli(...args).stdout).rows[0].status, 'ambiguous');
  assert.equal(cli(...args, '--out', join(dir, 'draft.json'), '--select', 'a').status, 1);
  assert.ok(!existsSync(join(dir, 'draft.json')));
});

it('rejects a cycle introduced only by a partial Figma export and accepts the complete selection', async () => {
  const template = { variableCollectionId: 'c', resolvedType: 'COLOR' };
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { $type: 'color', a: { $value: '{b}' }, b: { $value: '#123456' } },
    'input.json': {
      variableCollections: {
        c: { name: 'Theme', defaultModeId: 'm', modes: [{ modeId: 'm', name: 'Default' }] },
      },
      variables: {
        a: { ...template, id: 'a', name: 'a', valuesByMode: { m: { r: 1, g: 0, b: 0 } } },
        b: {
          ...template,
          id: 'b',
          name: 'b',
          valuesByMode: { m: { type: 'VARIABLE_ALIAS', id: 'a' } },
        },
      },
    },
  });
  const output = join(dir, 'copy.json');
  const args = [
    'figma-diff',
    join(dir, 'input.json'),
    '--config',
    join(dir, 'tokenbook.config.json'),
    '--select',
    'a',
    '--out',
    output,
  ];
  const partial = cli(...args);
  assert.equal(partial.status, 1);
  assert.match(partial.stderr, /Circular Figma alias/);
  assert.equal(existsSync(output), false);
  const both = cli(...args, '--select', 'b');
  assert.equal(both.status, 0, both.stderr);
  assert.equal(JSON.parse(readFileSync(output, 'utf8')).variables.a.valuesByMode.m.id, 'b');
});

it('renames Unicode CSS variables only in direct var() references', async () => {
  const ignored = 'a{content:"var(--color-синий)";x:other-var(--color-синий)}';
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'], usage: ['src'] },
    'tokens.json': { color: { $type: 'color', синий: { $value: '#123456' } } },
    'src/a.css': ignored + 'b{color:var(--color-синий, red)}',
    'src/b.css': ignored,
  });
  const args = [
    'migrate',
    '--config',
    join(dir, 'tokenbook.config.json'),
    '--from',
    'color.синий',
    '--to',
    'brand',
    '--code',
  ];
  const plan = cli(...args, 'src/a.css');
  assert.equal(plan.status, 0, plan.stdout + plan.stderr);
  assert.equal(
    JSON.parse(plan.stdout).patch.find((entry: { path: string }) => entry.path === 'src/a.css')
      .after,
    ignored + 'b{color:var(--color-brand, red)}'
  );
  assert.equal(cli(...args, 'src/b.css').status, 1);
});

it('reviews one value and its impact, rejects stale approval and restores the original files', async () => {
  const config = {
    source: ['base.json'],
    themes: { dark: ['dark.json'], light: ['light.json'] },
    usage: ['src'],
    contrast: [{ text: 'text', background: 'button' }],
  };
  const data = {
    $type: 'color',
    brand: { $value: '#123456' },
    button: { $value: '{brand}' },
    text: { $value: '#ffffff' },
  };
  const dir = await fixture({
    'tokenbook.config.json': config,
    'base.json': data,
    'light.json': {},
    'dark.json': { brand: { $type: 'color', $value: '#000000' } },
    'src/ui.css': 'a{color:var(--button)}',
  });
  const run = (...args: string[]) =>
    cli('migrate', '--config', join(dir, 'tokenbook.config.json'), ...args);
  const args = ['--from', 'brand', '--source', 'base.json', '--value', '#eeeeee'];
  const plan = JSON.parse(run(...args).stdout);
  assert.deepEqual(plan.summary, { tokens: 2, pairs: 2, files: 1, newWarnings: 1 }, plan.blocked);
  assert.deepEqual(
    plan.changes.map((item: { mode: string }) => item.mode),
    ['light', 'light']
  );
  assert.equal(plan.patch.length, 1);
  assert.equal(readFileSync(join(dir, 'base.json'), 'utf8'), JSON.stringify(data));
  assert.equal(run(...args, '--remove').status, 1);
  assert.equal(run(...args, '--code', 'src/ui.css').status, 1);
  assert.equal(run(...args.slice(0, 3), '../base.json', '--value', '#eeeeee').status, 1);
  assert.equal(run(...args.slice(0, -1), '{button}').status, 1);
  writeFileSync(join(dir, 'src/ui.css'), '');
  assert.equal(run(...args, '--apply', plan.revision).status, 1);
  writeFileSync(join(dir, 'src/ui.css'), 'a{color:var(--button)}');
  const result = run(...args, '--apply', plan.revision);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(readFileSync(join(dir, 'base.json'), 'utf8')).brand.$value, '#eeeeee');
  assert.equal(JSON.parse(run(...args).stdout).unchanged, true);
  assert.equal(run(...args, '--apply', plan.revision).status, 1);
  assert.equal(run('--undo', JSON.parse(result.stdout).receipt).status, 0);
  assert.equal(readFileSync(join(dir, 'base.json'), 'utf8'), JSON.stringify(data));
});

it('round trips fractional Figma channels without proposing a color change', async () => {
  const { fromFigmaVariables } = await import('../src/core/figma-variables.ts');
  const color = { r: 0.123456, g: 0.5, b: 0.234567, a: 0.765432 };
  const figma = {
    variableCollections: {
      c: { id: 'c', name: 'Colors', defaultModeId: 's', modes: [{ name: 'Value', modeId: 's' }] },
    },
    variables: {
      v: {
        id: 'v',
        name: 'brand',
        variableCollectionId: 'c',
        resolvedType: 'COLOR',
        valuesByMode: { s: color },
      },
    },
  };
  const dir = await fixture({
    'variables.json': figma,
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': Object.values(fromFigmaVariables(figma).files)[0],
  });
  const compare = () =>
    JSON.parse(
      cli('figma-diff', join(dir, 'variables.json'), '--config', join(dir, 'tokenbook.config.json'))
        .stdout
    ).rows[0];
  assert.equal(compare().status, 'same');
  color.g += 1 / 255;
  writeFileSync(join(dir, 'variables.json'), JSON.stringify(figma));
  assert.equal(compare().status, 'different');
});

it('refuses migration through a symbolic link to a token file', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'original.json': { brand: { $type: 'color', $value: '#000000' } },
  });
  symlinkSync('original.json', join(dir, 'tokens.json'));
  const result = cli(
    'migrate',
    '--config',
    join(dir, 'tokenbook.config.json'),
    '--from',
    'brand',
    '--to',
    'primary'
  );
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr + result.stdout, /symbolic link/i);
});

it('reports malformed preview, role, usage and Figma settings together', async () => {
  const dir = await fixture({
    'tokenbook.config.json': {
      source: ['tokens.json'],
      playground: { pages: [{ title: 'Preview', url: 'https://example.com' }] },
      roles: [{ token: 'brand', allowed: 'brand' }],
      usagePrefixes: 'theme-',
      figmaIds: { v: 42 },
    },
    'tokens.json': { brand: { $type: 'color', $value: '#000000' } },
  });
  const result = cli('check', '--config', join(dir, 'tokenbook.config.json'), '--json');
  assert.equal(result.status, 1, result.stdout);
  assert.deepEqual(
    JSON.parse(result.stdout)
      .errors.map((e: { code: string }) => e.code)
      .sort(),
    ['invalid-figma-ids', 'invalid-playground', 'invalid-roles', 'invalid-usage-prefixes']
  );
});

it('blocks removal when a configured usage file is a symlink skipped by scanning', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'], usage: ['app.css'] },
    'tokens.json': { brand: { $type: 'color', $value: '#000000' } },
    'style.css': 'a{color:var(--brand)}',
  });
  symlinkSync('style.css', join(dir, 'app.css'));
  const result = cli(
    'migrate',
    '--config',
    join(dir, 'tokenbook.config.json'),
    '--from',
    'brand',
    '--remove'
  );
  assert.equal(result.status, 1, result.stdout);
  assert.deepEqual(JSON.parse(result.stdout).unavailable, ['app.css']);
});

it('renames both direct and application-prefixed CSS references in selected files', async () => {
  const dir = await fixture({
    'tokenbook.config.json': {
      source: ['tokens.json'],
      usage: ['app.css'],
      usagePrefixes: ['theme-'],
    },
    'tokens.json': { brand: { $type: 'color', $value: '#000000' } },
    'app.css': 'a{color:var(--theme-brand, var(--brand))}/* var(--theme-brand) */',
  });
  const args = [
    'migrate',
    '--config',
    join(dir, 'tokenbook.config.json'),
    '--from',
    'brand',
    '--to',
    'primary',
    '--code',
    'app.css',
  ];
  const plan = JSON.parse(cli(...args).stdout);
  const applied = cli(...args, '--apply', plan.revision);
  assert.equal(applied.status, 0, applied.stderr);
  assert.equal(
    readFileSync(join(dir, 'app.css'), 'utf8'),
    'a{color:var(--theme-primary, var(--primary))}/* var(--theme-brand) */'
  );
});

it('rejects ambiguous application prefixes before touching CSS', async () => {
  for (const other of ['theme-brand', 'theme-primary']) {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        usage: ['app.css'],
        usagePrefixes: ['theme-'],
      },
      'tokens.json': {
        $type: 'color',
        brand: { $value: '#000000' },
        [other]: { $value: '#ffffff' },
      },
      'app.css': 'a{color:var(--theme-brand)}',
    });
    const result = cli(
      'migrate',
      '--config',
      join(dir, 'tokenbook.config.json'),
      '--from',
      'brand',
      '--to',
      'primary',
      '--code',
      'app.css'
    );
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stdout + result.stderr, /Multiple tokens share/);
    assert.equal(readFileSync(join(dir, 'app.css'), 'utf8'), 'a{color:var(--theme-brand)}');
  }
});

for (const [id, style, expected] of [
  [
    'palette.blue',
    'a{color:var(--palette-blue);background:var(/*theme*/ --theme-color-blue /*fallback*/,red)}',
    'a{color:var(--palette-sky);background:var(/*theme*/ --theme-color-sky /*fallback*/,red)}',
  ],
  [
    'font.body',
    'a{content:"/*";font-size:var(--font-body-font-size)} /* note */',
    'a{content:"/*";font-size:var(--font-sky-font-size)} /* note */',
  ],
]) {
  it('renames derived CSS variables and restores original bytes for ' + id, async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        generate: [{ format: 'tailwind', path: 'generated.css' }],
        usage: ['src'],
        usagePrefixes: ['theme-'],
      },
      'tokens.json': {
        palette: { $type: 'color', blue: { $value: '#123456' } },
        font: {
          body: {
            $type: 'typography',
            $value: {
              fontFamily: 'Inter',
              fontSize: { value: 16, unit: 'px' },
              fontWeight: 400,
              lineHeight: 1.5,
              letterSpacing: { value: 0, unit: 'px' },
            },
          },
        },
      },
      'src/ui.css': style,
    });
    const run = (...args: string[]) =>
      cli('migrate', '--config', join(dir, 'tokenbook.config.json'), ...args);
    const args = ['--from', id, '--to', 'sky', '--code', 'src/ui.css'];
    const before = run(...args);
    assert.equal(before.status, 0, before.stderr + before.stdout);
    const applied = run(...args, '--apply', JSON.parse(before.stdout).revision);
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(readFileSync(join(dir, 'src/ui.css'), 'utf8'), expected);
    assert.equal(run('--undo', JSON.parse(applied.stdout).receipt).status, 0);
    assert.equal(readFileSync(join(dir, 'src/ui.css'), 'utf8'), style);
  });
}

it('rejects cycles introduced by simultaneous Figma changes', async () => {
  const snapshot = (alias: boolean) => ({
    variableCollections: {
      c: { id: 'c', name: 'Colors', defaultModeId: 's', modes: [{ name: 'Value', modeId: 's' }] },
    },
    variables: Object.fromEntries(
      ['red', 'black'].map((id) => [
        id,
        {
          id,
          name: id,
          variableCollectionId: 'c',
          resolvedType: 'COLOR',
          valuesByMode: {
            s: alias
              ? { type: 'VARIABLE_ALIAS', id: id === 'red' ? 'black' : 'red' }
              : { r: id === 'red' ? 1 : 0, g: 0, b: 0, a: 1 },
          },
        },
      ])
    ),
  });
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'] },
    'tokens.json': { $type: 'color', red: { $value: '#ff0000' }, black: { $value: '#000000' } },
    'before.json': snapshot(false),
    'after.json': snapshot(true),
  });
  const result = cli(
    'figma-diff',
    join(dir, 'after.json'),
    '--config',
    join(dir, 'tokenbook.config.json'),
    '--ancestor',
    join(dir, 'before.json')
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr + result.stdout, /Circular Figma alias/);
});
