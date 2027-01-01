import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { migrate, checkRoles } from '../src/core/migrate.ts';
import { impactPage } from '../src/core/mcp-impact.ts';
import { buildImpact } from '../src/core/impact.ts';
import { diffModels } from '../src/core/diff.ts';
import { buildModel } from '../src/core/load.ts';
import { fixture, px, resolvedConfig } from './helpers.ts';

const tokens = { space: { $type: 'dimension', sm: { $value: px(8) }, lg: { $value: px(24) } } };
const config = {
  source: ['base.json'],
  usage: ['app'],
  usagePrefixes: ['ui-'],
  generate: [{ format: 'tailwind', path: 'app/theme.css' }],
};

it('migrates selected prefixed CSS and Tailwind variables atomically and invalidates a used receipt', async () => {
  const css =
    '/* var(--space-sm) */\n.a{padding:var(--ui-spacing-sm, var(--space-sm));content:"var(--space-sm)"}\n';
  const cwd = await fixture({
    'tokenbook.config.json': config,
    'base.json': tokens,
    'app/a.css': css,
    'app/b.css': css,
    'app/theme.css': css,
    'app/quoted.css': '.a{content:"var(--space-sm)"}',
    'rules/space.sm.md': 'Gap {space.sm}.',
  });
  const file = join(cwd, 'tokenbook.config.json');
  const read = (name: string) => readFile(join(cwd, name), 'utf8');
  const rename = { from: 'space.sm', to: 'xs', code: ['app/a.css', 'app/a.css'] };
  for (const [name, reason] of [
    ['app/theme.css', /reported CSS file/],
    ['app/quoted.css', /No editable CSS/],
  ] as const) {
    assert.match(
      ((await migrate(file, { ...rename, code: [name] })) as { blocked: string }).blocked,
      reason
    );
  }
  const plan = (await migrate(file, rename)) as { revision: string };
  assert.match(plan.revision, /^[0-9a-f]{64}$/);
  assert.equal(await read('app/a.css'), css);
  await assert.rejects(migrate(file, { ...rename, apply: 'stale' }), /Stale migration/);
  assert.equal(await read('base.json'), JSON.stringify(tokens));
  const { receipt } = (await migrate(file, { ...rename, apply: plan.revision })) as {
    receipt: string;
  };
  const replaced = css.replace(
    '--ui-spacing-sm, var(--space-sm)',
    '--ui-spacing-xs, var(--space-xs)'
  );
  assert.equal(await read('app/a.css'), replaced);
  assert.equal(await read('app/b.css'), css);
  assert.equal(await read('app/theme.css'), css);
  assert.equal(await read('rules/space.xs.md'), 'Gap {space.xs}.\n');
  await writeFile(join(cwd, 'app/a.css'), replaced + '/* user edit */');
  await assert.rejects(migrate(file, { undo: receipt }), /Changed since migration/);
  assert.deepEqual(JSON.parse(await read('base.json')).space.xs.$value, px(8));
  assert.equal(await read('rules/space.xs.md'), 'Gap {space.xs}.\n');
  await writeFile(join(cwd, 'app/a.css'), replaced);
  assert.deepEqual(await migrate(file, { undo: receipt }), { undone: receipt });
  assert.equal(await read('app/a.css'), css);
  assert.equal(await read('rules/space.sm.md'), 'Gap {space.sm}.');
  assert.equal(await read('base.json'), JSON.stringify(tokens));
  await assert.rejects(migrate(file, { undo: receipt }), /Missing or changed/);
});

it('rejects ambiguous migration requests and blocks deletion when references cannot be ruled out', async () => {
  const cwd = await fixture({
    'tokenbook.config.json': config,
    'base.json':
      JSON.stringify(tokens).replace(JSON.stringify(px(8)), '{ "value": 8, "unit": "px" }') + '\n',
  });
  const file = join(cwd, 'tokenbook.config.json');
  const from = 'space.sm';
  for (const args of [
    { from, remove: true, code: ['app/a.css'] },
    { from, to: 'xs', remove: true },
    { from, value: '8px' },
    { from, source: 'base.json', remove: true },
  ])
    await assert.rejects(migrate(file, args), /Use migrate --from/);
  await assert.rejects(migrate(file, { undo: 'a'.repeat(64), code: ['app/a.css'] }), /--undo/);
  await assert.rejects(migrate(file, { from, to: 'sm' }), /Name unchanged/);
  await assert.rejects(migrate(file, { from: 'space.none', remove: true }), /Token not found/);
  const same = { from, source: 'base.json', value: '8px' };
  assert.equal(((await migrate(file, same)) as { unchanged: boolean }).unchanged, true);
  await assert.rejects(migrate(file, { ...same, apply: 'obsolete' }), /already set/);
  await assert.rejects(
    migrate(file, { from, remove: true, apply: 'obsolete' }),
    /unavailable usage/
  );
  await writeFile(join(cwd, 'app.css'), '.x{margin:var(--ui-space-sm)}');
  await writeFile(file, JSON.stringify({ ...config, usage: ['app.css'] }));
  await assert.rejects(
    migrate(file, { from, remove: true, apply: 'obsolete' }),
    /Replace the code/
  );
  assert.deepEqual(JSON.parse(await readFile(join(cwd, 'base.json'), 'utf8')), tokens);
});

it('validates rule directives and derives role results per theme, ignoring examples', async () => {
  const cwd = await fixture({
    'tokenbook.config.json': {
      source: ['base.json'],
      themes: { light: ['light.json'], dark: ['dark.json'] },
    },
    'base.json': { ...tokens, gap: { $type: 'dimension', $value: '{space.sm}' } },
    'light.json': {},
    'dark.json': { gap: { $value: '{space.lg}' } },
    'rules/index.md': '@role {gap} → {space.sm}\n\n```\n@role {example} → {missing}\n```',
  });
  const file = join(cwd, 'tokenbook.config.json');
  assert.deepEqual(
    (await checkRoles(file)).map((r) => [r.mode, r.result]),
    [
      ['light', 'pass'],
      ['dark', 'violation'],
    ]
  );
  await writeFile(join(cwd, 'rules/index.md'), '@role {gap} = {space.sm}');
  await assert.rejects(checkRoles(file), /Invalid @role/);
  await writeFile(join(cwd, 'rules/index.md'), '@role {space.sm} → {gap}, {space.lg}');
  assert.deepEqual(
    (await checkRoles(file)).map((r) => r.result),
    ['suspect', 'unknown']
  );
  for (const [role, error] of [
    [{ allowed: [] }, /allowed token ids/],
    [{ allowed: ['gap'], exception: { reason: '  ', owner: 'QA' } }, /owner and reason/],
  ] as const) {
    await writeFile(
      file,
      JSON.stringify({ source: ['base.json'], roles: [{ token: 'gap', ...role }] })
    );
    await assert.rejects(checkRoles(file), error);
  }
});

it('paginates impact by theme and rejects stale or unsupported parts before returning data', async () => {
  const before = await resolvedConfig({ 'base.json': tokens }, { source: ['base.json'] });
  const after = await resolvedConfig(
    {
      'base.json': {
        space: { $type: 'dimension', sm: { $value: px(10) }, lg: { $value: px(32) } },
      },
      'app/a.css': '.x {padding:var(--space-sm); margin:8px}',
      'dark.json': {},
    },
    { ...config, generate: [], themes: { light: [], dark: ['dark.json'] } }
  );
  const a = await buildModel(before),
    b = await buildModel(after);
  const report = await buildImpact(a, b, diffModels(a, b), after, before);
  const read = async () => ({
    report,
    base: 'base',
    revision: 'current',
    modelRevision: 'model',
    excluded: 1,
  });
  const first = await impactPage({ mode: 'dark', limit: 1 }, read, true);
  assert.equal(first.total, 2);
  assert.equal(first.nextOffset, 1);
  assert.equal(first.coverage.usage, 'partial');
  const last = await impactPage(
    { mode: 'dark', offset: 1, limit: 1, revision: first.revision },
    read,
    true
  );
  assert.equal(last.nextOffset, null);
  assert.notDeepEqual(first.items, last.items);
  for (const [part, items] of Object.entries({
    checks: report.audit.findings,
    usage: report.usage.locations,
    literals: report.usage.literals,
    unchanged: report.unchanged,
  })) {
    assert.deepEqual((await impactPage({ part }, read, true)).items, items);
  }
  assert.equal(report.usage.locations[0].variable, '--space-sm');
  assert.equal(report.usage.literals[0].value, '8px');
  for (const args of [
    { part: 'usage', mode: 'dark' },
    { part: 'literals', mode: 'light' },
    { limit: 101 },
    { limit: 0 },
    { limit: 0.5 },
    { part: 'unknown' },
    { offset: 1 },
    { offset: -1 },
    { revision: 1 },
    { secret: true },
  ]) {
    await assert.rejects(impactPage(args, read, true), /Invalid get_impact/);
  }
  await assert.rejects(impactPage({ part: 'checks' }, read, false), /Audit is disabled/);
  await assert.rejects(impactPage({ mode: 'missing' }, read, true), /Unknown theme/);
  await assert.rejects(impactPage({ revision: 'old' }, read, true), /stale_revision/);
  await assert.rejects(
    impactPage(
      {},
      async () => {
        throw new Error('sensitive local path');
      },
      true
    ),
    /^Error: Cannot compare with HEAD[^/]+$/
  );
});
