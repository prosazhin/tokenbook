import assert from 'node:assert/strict';
import { tokensJsonData } from '../src/core/context.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { handleMcpHttp } from '../src/core/mcp.ts';
import { impactView } from '../src/core/impact-view.ts';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import type { buildImpact } from '../src/core/impact.ts';
import { cli, fixture, srgb, startTokenbook } from './helpers.ts';

type Impact = Awaited<ReturnType<typeof buildImpact>>;
const impact = (...args: string[]): Impact => {
  const result = cli('diff', ...args, '--impact', '--json');
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};

const config = {
  source: ['tokens.json'],
  themes: { light: ['light.json'], dark: ['dark.json'] },
  usage: ['src'],
  generate: [{ format: 'css', path: 'src/generated.css' }],
  contrast: [{ text: 'text', background: 'button.bg' }],
};
const tokens = (color: string) => ({
  $type: 'color',
  brand: { 500: { $value: color }, 300: { $value: '#a5b4fc' } },
  action: { primary: { $value: '{brand.500}' } },
  button: { bg: { $value: '{action.primary}' } },
  card: { bg: { $value: '#6366f1' } },
  text: { $value: srgb(1, 1, 1) },
});
const project = (color: string) => ({
  'tokenbook.config.json': config,
  'tokens.json': tokens(color),
  'light.json': {},
  'dark.json': { action: { primary: { $value: '{brand.300}' } } },
  'src/Button.css': '/* button */\na { background:var(--button-bg); color:#6366f1 }',
  'src/generated.css': 'a { background: var(--button-bg) }',
});

it('preserves the original diff format and theme coverage for directories and Git', async () => {
  const from = await fixture(project('#6366f1'));
  const to = await fixture(project('#6366f1'));
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: to,
      encoding: 'utf8',
    });
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'base');
  writeFileSync(join(to, 'tokens.json'), JSON.stringify(tokens('#8b5cf6')));
  const status = git('status', '--porcelain');
  for (const args of [
    ['--from', from, '--to', to],
    ['--git', 'HEAD', '--config', join(to, 'tokenbook.config.json')],
  ]) {
    const result = cli('diff', ...args, '--json');
    assert.equal(result.status, 0, result.stderr);
    const diff = JSON.parse(result.stdout);
    assert.equal(diff.format, 1);
    assert.deepEqual(
      diff.changed
        .flatMap((token: { id: string; changes: { mode: string }[] }) =>
          token.changes.map((c) => token.id + '/' + c.mode)
        )
        .sort(),
      ['action.primary/light', 'brand.500/dark', 'brand.500/light', 'button.bg/light']
    );
    assert.deepEqual(diff.changed.find((t: { id: string }) => t.id === 'button.bg').changes[0], {
      mode: 'light',
      before: { css: '#6366f1', ref: 'action.primary' },
      after: { css: '#8b5cf6', ref: 'action.primary' },
    });
    const report = impact(...args);
    assert.equal(report.format, 1);
    assert.equal(report.kind, 'impact');
    assert.deepEqual(report.summary, { tokens: 3, pairs: 4, files: 1, newWarnings: 0 });
    assert.deepEqual(
      report.changes.map((c) => [c.mode, c.id, c.kind]),
      [
        ['light', 'action.primary', 'indirect'],
        ['light', 'brand.500', 'direct'],
        ['light', 'button.bg', 'indirect'],
        ['dark', 'brand.500', 'direct'],
      ]
    );
    assert.deepEqual(report.changes[2].after?.paths, [
      ['button.bg', 'action.primary', 'brand.500'],
    ]);
    assert.deepEqual(report.usage.locations, [
      { id: 'button.bg', variable: '--button-bg', file: 'src/Button.css', line: 2 },
    ]);
    assert.deepEqual(report.usage.literals, [
      { file: 'src/Button.css', line: 2, value: '#6366f1' },
    ]);
    assert.equal(report.usage.scanned, 1);
    assert.equal(JSON.stringify(report).includes(to), false);
  }
  assert.equal(git('status', '--porcelain'), status);
});

it('separates equivalent rewiring from value changes and handles no changes', async () => {
  const from = await fixture(project('#6366f1'));
  const data = project('#6366f1');
  data['tokens.json'].action.primary.$value = '{card.bg}';
  const to = await fixture(data);
  const report = impact('--from', from, '--to', to);
  assert.equal(report.summary.tokens, 0);
  assert.equal(report.changes.length, 1);
  assert.equal(report.changes[0].kind, 'definition-only');
  assert.deepEqual(report.changes[0].after?.paths, [['action.primary', 'card.bg']]);
  assert.deepEqual(impact('--from', to, '--to', to).changes, []);
  const md = cli('diff', '--from', from, '--to', to, '--impact');
  assert.match(md.stdout, /definition-only/);
  assert.doesNotMatch(md.stdout, /var\(--button-bg\)/);
});

it('keeps old variable names for removals and reports partial or skipped scans', async () => {
  const from = await fixture(project('#6366f1'));
  const data = project('#6366f1');
  const to = await fixture({
    ...data,
    'tokens.json': { ...data['tokens.json'], card: undefined, newColor: { $value: '#123456' } },
    'src/old.css': 'b{color:var(--card-bg)}',
    'tokenbook.config.json': {
      ...config,
      usage: ['src', 'missing'],
      themes: { light: ['light.json'] },
    },
  });
  const report = impact('--from', from, '--to', to);
  assert.equal(report.usage.status, 'partial');
  assert.deepEqual(report.usage.unavailable, ['missing']);
  assert.ok(report.usage.locations.some((item) => item.id === 'card.bg'));
  assert.ok(report.changes.some((c) => c.kind === 'removed'));
  assert.ok(report.changes.some((c) => c.kind === 'added'));
  assert.ok(report.changes.some((c) => c.kind === 'mode-removed'));
  const skipped = await fixture({ ...data, 'tokenbook.config.json': { ...config, usage: [] } });
  assert.equal(impact('--from', from, '--to', skipped).usage.status, 'skipped');
});

it('compares measurements per pair and theme without treating missing checks as fixes', async () => {
  const from = await fixture(project('#000000'));
  const to = await fixture(project('#ffffff'));
  const report = impact('--from', from, '--to', to);
  assert.equal(report.summary.newWarnings, 1);
  assert.deepEqual(
    report.audit.findings.filter((f) => f.check === 'text').map((f) => [f.mode, f.status]),
    [
      ['dark', 'existing'],
      ['light', 'new'],
    ]
  );
  assert.ok(
    impact('--from', to, '--to', from).audit.findings.some(
      (f) => f.check === 'text' && f.status === 'resolved'
    )
  );
  const disabled = await fixture({
    ...project('#ffffff'),
    'tokenbook.config.json': { ...config, audit: { text: false } },
  });
  const result = impact('--from', to, '--to', disabled);
  assert.ok(result.audit.settingsChanged);
  assert.ok(result.audit.findings.some((f) => f.check === 'text' && f.status === 'uncompared'));
});

it('fails on invalid references, cycles, an absent baseline or --record', async () => {
  const from = await fixture(project('#6366f1'));
  for (const ref of ['{button.bg}', '{missing}']) {
    const data = project('#6366f1');
    data['tokens.json'].action.primary.$value = ref;
    const to = await fixture(data);
    const result = cli('diff', '--from', from, '--to', to, '--impact');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /missing|action.primary|button.bg/);
  }
  assert.equal(cli('diff', '--from', from + '/missing', '--to', from, '--impact').status, 1);
  assert.equal(cli('diff', '--from', from, '--to', from, '--impact', '--record').status, 1);
});

it('only blocks new warnings on request and still saves the report', async () => {
  const from = await fixture(project('#000000'));
  const to = await fixture(project('#ffffff'));
  const args = ['diff', '--impact', '--fail-on-new-warnings', '--from', from, '--to'];
  const file = join(to, 'report.md');
  const result = cli(...args, to, '--out', file);
  assert.equal(result.status, 1);
  assert.match(readFileSync(file, 'utf8'), /button.bg ← action.primary ← brand.300/);
  assert.equal(cli(...args, from).status, 0);
});

it('follows changed fields of compound values and skips unrelated branches', async () => {
  const data = (color: string) => ({
    ...project(color),
    'tokens.json': {
      ...tokens(color),
      width: { $type: 'dimension', $value: { value: 1, unit: 'px' } },
      outline: {
        $type: 'border',
        $value: { color: '{action.primary}', width: '{width}', style: 'solid' },
      },
    },
  });
  const from = await fixture(data('#000000'));
  const to = await fixture(data('#ffffff'));
  const report = impact('--from', from, '--to', to);
  assert.deepEqual(report.changes.find((c) => c.id === 'outline')?.after?.paths, [
    ['outline', 'action.primary', 'brand.500'],
  ]);
});

it('exports only current public tokens, without the working tree or Git details', async () => {
  const data = project('#000000');
  const dir = await fixture(data);
  const file = join(dir, 'tokenbook.config.json');
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir });
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'base');
  writeFileSync(
    join(dir, 'tokens.json'),
    JSON.stringify({ ...tokens('#ffffff'), card: undefined })
  );
  const report = await impactView(file, 'HEAD', false);
  assert.ok(report.changes.some((c) => c.id === 'button.bg'));
  assert.ok(report.warnings.length);
  assert.doesNotMatch(JSON.stringify(report), /card.bg|src\/|usage|sha|Button.css/);
  const page = { title: 'Example', url: 'http://127.0.0.1:8080/view' };
  writeFileSync(
    file,
    JSON.stringify({
      ...config,
      playground: {
        button: true,
        pages: [
          page,
          { title: 'Remote', url: 'https://remote.invalid/' },
          { title: 'Broken', url: '?' },
        ],
      },
    })
  );
  const current = await loadTokenbook(file);
  const local = await impactView(file, 'HEAD', true, current);
  assert.deepEqual(local.playground?.pages, [page]);
  assert.equal(local.playground?.versions[0].light['--button-bg'], '#000000');
  assert.equal(local.playground?.versions[1].light['--button-bg'], '#ffffff');
  const message = {
    id: 1,
    method: 'tools/call',
    params: { name: 'get_impact', arguments: { part: 'usage' } },
  };
  writeFileSync(file, JSON.stringify({ ...config, usage: ['src', '..'] }));
  const batch = await handleMcpHttp(async () => current, [message, { ...message, id: 2 }], {
    config: file,
    host: 'localhost:8080',
  });
  assert.ok(Array.isArray(batch.body));
  const pages = batch.body.map((row) =>
    JSON.parse((row as { result: { content: { text: string }[] } }).result.content[0].text)
  );
  assert.equal(pages[0].diagnostics.excluded, 1);
  assert.equal(pages[0].coverage.usage, 'partial');
  assert.equal(pages[0].items[0].file, 'src/Button.css');
  assert.deepEqual(pages[0], pages[1]);
  const remote = await handleMcpHttp(async () => current, message, {
    config: file,
    host: 'localhost',
    origin: 'https://remote.invalid',
  });
  assert.match(JSON.stringify(remote), /Unknown tool/);
  writeFileSync(file, JSON.stringify({ ...config, publish: { changelog: false } }));
  await assert.rejects(impactView(file, 'HEAD', false), /publish.changelog/);
});

it('reads the CLI impact through a cold local MCP server and rejects mixed revisions', async (t) => {
  const dir = await fixture(project('#6366f1'));
  const file = join(dir, 'tokenbook.config.json');
  for (const args of [
    ['init', '-q'],
    ['add', '.'],
    ['commit', '-qm', 'base'],
  ])
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir });
  const contextBefore = tokensJsonData(await loadTokenbook(file));
  writeFileSync(join(dir, 'tokens.json'), JSON.stringify(tokens('#eeeeee')));
  const contextAfter = tokensJsonData(await loadTokenbook(file));
  const origin = await startTokenbook(t, dir, 'mcp');
  const request = async (args?: Record<string, unknown>, browser = false) => {
    const response = await fetch(origin + '/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(browser ? { origin: 'https://example.com' } : {}),
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: args ? 'tools/call' : 'tools/list',
        params: { name: 'get_impact', arguments: args },
      }),
    });
    assert.equal(response.status, 200);
    const { result } = await response.json();
    return args
      ? result.isError
        ? result.content[0].text
        : JSON.parse(result.content[0].text)
      : result.tools.map((tool: { name: string }) => tool.name);
  };
  assert.ok((await request()).includes('get_impact'));
  assert.ok(!(await request(undefined, true)).includes('get_impact'));
  assert.match(await request({}, true), /Unknown tool/);
  const expected = impact('--git', 'HEAD', '--config', file);
  const first = await request({ limit: 2 });
  assert.equal(first.nextOffset, 2);
  assert.equal(first.total, 4);
  const { revision } = first;
  const last = await request({ offset: first.nextOffset, revision });
  assert.equal(last.nextOffset, null);
  assert.deepEqual([...first.items, ...last.items], expected.changes);
  const gold = ['dark/brand.500', 'light/action.primary', 'light/brand.500', 'light/button.bg'];
  const contextChanges = contextAfter.tokens.flatMap((token) =>
    Object.entries(token.values)
      .filter(
        ([mode, value]) =>
          contextBefore.tokens.find((old) => old.id === token.id)?.values[mode].css !== value.css
      )
      .map(([mode]) => mode + '/' + token.id)
  );
  assert.deepEqual(contextChanges.sort(), gold);
  assert.deepEqual(
    expected.changes
      .filter((row) => row.valueChanged)
      .map((row) => row.mode + '/' + row.id)
      .sort(),
    gold
  );
  assert.deepEqual(
    [...first.items, ...last.items]
      .filter((row) => row.valueChanged)
      .map((row) => row.mode + '/' + row.id)
      .sort(),
    gold
  );
  assert.deepEqual((await request({ part: 'checks', revision })).items, expected.audit.findings);
  assert.deepEqual((await request({ part: 'usage', revision })).items, expected.usage.locations);
  assert.deepEqual((await request({ part: 'unchanged', revision })).items, expected.unchanged);
  assert.deepEqual(
    (await request({ mode: 'dark', revision })).items,
    expected.changes.filter((row) => row.mode === 'dark')
  );
  for (const args of [
    { path: '../tokens.json' },
    { command: 'git status' },
    { limit: 101 },
    { offset: 1 },
    { part: 'bad' },
  ])
    assert.match(await request(args), /Invalid get_impact/);
  writeFileSync(join(dir, 'tokens.json'), JSON.stringify(tokens('#6366f1')));
  assert.match(await request({ revision, offset: 2 }), /stale_revision/);
  assert.equal((await request({})).total, 0);
  writeFileSync(file, JSON.stringify({ ...config, usage: ['..'], mcpTools: { get_audit: false } }));
  assert.equal((await request({})).diagnostics.excluded, 1);
  assert.match(await request({ part: 'checks' }), /disabled/);
  writeFileSync(file, JSON.stringify({ ...config, mcpTools: { get_impact: false } }));
  assert.ok(!(await request()).includes('get_impact'));
  assert.match(await request({}), /switched off/);
  writeFileSync(file, JSON.stringify({ ...config, mcp: 'off' }));
  assert.equal(
    (await fetch(origin + '/mcp', { method: 'POST', body: '{"id":1,"method":"tools/list"}' }))
      .status,
    404
  );
  const off = cli('mcp', '--config', file);
  assert.equal(off.status, 1);
  assert.match(off.stderr, /switched off/);
});

it('flags advisory contrast changes and empty scans without failing the PR', async () => {
  const from = await fixture(project('#000000'));
  const to = await fixture({
    ...project('#888888'),
    'src/Button.css': 'a{color:var(--theme-button-bg)}',
  });
  const md = cli('diff', '--impact', '--fail-on-new-warnings', '--from', from, '--to', to);
  assert.equal(md.status, 0, md.stderr);
  assert.match(md.stdout, /New warnings: 0\n- New contrast advisories: 1/);
  assert.match(md.stdout, /usagePrefixes/);
  const control = cli('diff', '--impact', '--from', from, '--to', from);
  assert.equal(control.status, 0, control.stderr);
  assert.doesNotMatch(control.stdout, /usagePrefixes|New contrast advisories/);
});

it('distinguishes an empty scan from a scan with no matching references', async () => {
  const from = await fixture(project('#000000'));
  const to = await fixture({
    ...project('#888888'),
    'tokenbook.config.json': { ...config, usage: ['src/generated.css'] },
  });
  const md = cli('diff', '--impact', '--from', from, '--to', to);
  assert.equal(md.status, 0, md.stderr);
  assert.match(md.stdout, /No files scanned/);
  assert.doesNotMatch(md.stdout, /usagePrefixes|No references in scanned files/);
});

it('preserves spaces and backticks in distinct CSS paths in Markdown', async () => {
  const from = await fixture(project('#6366f1'));
  const to = await fixture({
    ...project('#8b5cf6'),
    'src/a b.css': 'a{color:var(--button-bg)}',
    'src/a`b.css': 'b{color:var(--button-bg)}',
  });
  const md = cli('diff', '--impact', '--from', from, '--to', to);
  assert.equal(md.status, 0, md.stderr);
  assert.equal(md.stdout.split('\n').filter((line) => line.includes(' uses ')).length, 3);
  assert.ok(md.stdout.includes('`src/a b.css:1`'));
  assert.ok(md.stdout.includes('`` src/a`b.css:1 ``'));
  assert.doesNotMatch(md.stdout, /× 2/);
});

it('counts repeated CSS references on one line in Markdown and keeps every JSON location', async () => {
  const from = await fixture(project('#6366f1'));
  const to = await fixture({
    ...project('#8b5cf6'),
    'src/Button.css':
      'a{color:var(--button-bg)}b{color:var(--button-bg)}\nc{color:var(--button-bg)}',
  });
  const args = ['--from', from, '--to', to];
  assert.equal(impact(...args).usage.locations.length, 3);
  const md = cli('diff', '--impact', ...args);
  assert.equal(md.status, 0, md.stderr);
  assert.deepEqual(
    md.stdout.split('\n').filter((line) => line.includes(' uses ')),
    [
      '- `button.bg` uses `--button-bg` in `src/Button.css:1` × 2',
      '- `button.bg` uses `--button-bg` in `src/Button.css:2`',
    ]
  );
});

it('compares three clean PR checkouts with their merge base in JSON and Markdown', async () => {
  const dir = await fixture(project('#6366f1'));
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  for (const [branch, color, count] of [
    ['safe', '#8b5cf6', 0],
    ['regression', '#ffffff', 1],
    ['rewire', '#6366f1', 0],
  ] as const) {
    git('switch', '-qc', branch, 'main');
    const data = tokens(color);
    if (branch === 'rewire') data.action.primary.$value = '{card.bg}';
    writeFileSync(join(dir, 'tokens.json'), JSON.stringify(data));
    git('commit', '-qam', branch);
    const args = [
      'diff',
      '--config',
      join(dir, 'tokenbook.config.json'),
      '--impact',
      '--git',
      git('merge-base', 'main', 'HEAD'),
      '--fail-on-new-warnings',
    ];
    const result = cli(...args, '--json');
    assert.equal(result.status, count, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(report.git, { base, head: git('rev-parse', 'HEAD'), dirty: false });
    assert.equal(report.summary.newWarnings, count);
    assert.equal(report.summary.tokens, branch === 'rewire' ? 0 : 3);
    const md = cli(...args);
    assert.equal(md.status, count, md.stderr);
    assert.ok(md.stdout.includes(base) && md.stdout.includes(report.git.head));
    assert.ok(md.stdout.includes(branch === 'rewire' ? 'definition-only' : 'indirect'));
    assert.ok(!md.stdout.includes(dir));
  }
});

it('reproduces all agent scenarios from context, CLI and the local MCP comparison', async () => {
  const root = await fixture({});
  const script = join(process.cwd(), 'scripts/agent-benchmark.mjs');
  for (const scenario of ['chain', 'theme', 'rewire']) {
    const dir = execFileSync(process.execPath, [script, '--scenario', scenario], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    const file = join(dir, 'tokenbook.config.json');
    const context = (stage: string) =>
      JSON.parse(readFileSync(join(dir, stage + '.json'), 'utf8')).tokens as ReturnType<
        typeof tokensJsonData
      >['tokens'];
    const before = context('before'),
      after = context('after');
    const mode = scenario === 'theme' ? 'dark' : 'light';
    const affected = after.flatMap((token) =>
      Object.entries(token.values)
        .filter(([key, v]) => before.find((old) => old.id === token.id)?.values[key].css !== v.css)
        .map(([key]) => key + '/' + token.id)
    );
    const id = scenario === 'rewire' ? 'action' : 'button';
    const chain = [id, ...after.find((t) => t.id === id)!.values[mode].aliases];
    const report = impact('--config', file, '--git', 'HEAD');
    const { readImpact, impactPage } = await import('../src/core/mcp-impact.ts');
    const current = await loadTokenbook(file);
    const mcp = await impactPage({}, () => readImpact(file, current), true);
    const answers = [{ channel: 'context', affected, chain }];
    for (const [channel, changes] of [
      ['cli', report.changes],
      ['mcp', mcp.items as Impact['changes']],
    ] as const) {
      const target = changes.find((row) => row.mode === mode && row.id === id)!;
      answers.push({
        channel,
        affected: changes.filter((row) => row.valueChanged).map((row) => row.mode + '/' + row.id),
        chain: target.after!.paths[0],
      });
    }
    const answerFile = join(root, 'answers.json');
    writeFileSync(
      answerFile,
      JSON.stringify(answers.map((row) => ({ ...row, editedLines: 0, corrections: 0 })))
    );
    const result = execFileSync(process.execPath, [script, '--scenario', scenario, answerFile], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(JSON.parse(result).length, 3);
  }
});

it('flags a changed contrast pair even when the audit switches stay enabled', async () => {
  const from = await fixture(project('#ffffff'));
  const to = await fixture({
    ...project('#ffffff'),
    'tokenbook.config.json': { ...config, contrast: [{ text: 'text', background: 'card.bg' }] },
  });
  assert.equal(impact('--from', from, '--to', to).audit.settingsChanged, true);
});

it('finds removed CSS variables by their previous application prefix in current code', async () => {
  const from = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'], usagePrefixes: ['old-'] },
    'tokens.json': tokens('#ffffff'),
  });
  const to = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'], usagePrefixes: ['new-'], usage: ['src'] },
    'tokens.json': { text: { $type: 'color', $value: '#ffffff' } },
    'src/card.css': 'a{color:var(--old-card-bg);background:var(--new-button-bg)}',
  });
  assert.deepEqual(
    impact('--from', from, '--to', to).usage.locations.map((row) => row.variable),
    ['--old-card-bg', '--new-button-bg']
  );
});

it('protects inputs on both sides of diff, including new files matched by a theme glob', async () => {
  const { linkSync, symlinkSync } = await import('node:fs');
  for (const target of [
    'tokens.json',
    'tokenbook.config.json',
    'light.json',
    'alias.md',
    'link.md',
    'light-new.json',
  ]) {
    const from = await fixture(project('#000000'));
    const to = await fixture({
      ...project('#ffffff'),
      'tokenbook.config.json': { ...config, themes: { ...config.themes, light: ['light*.json'] } },
    });
    symlinkSync('tokens.json', join(to, 'alias.md'));
    linkSync(join(to, 'dark.json'), join(to, 'link.md'));
    const file = join(target === 'tokens.json' ? from : to, target);
    const before = target === 'light-new.json' ? null : readFileSync(file, 'utf8');
    const result = cli('diff', '--impact', '--from', from, '--to', to, '--out', file);
    assert.equal(result.status, 1, target);
    assert.match(result.stderr, /input|link/i);
    if (before === null) assert.throws(() => readFileSync(file), { code: 'ENOENT' });
    else assert.equal(readFileSync(file, 'utf8'), before);
  }
});

it('compares the committed tokens even if Git export rules hide or rewrite files', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens/*.json'] },
    'tokens/base.json': { brand: { $type: 'color', $value: '#123456' } },
    'tokens/extra.json': { extra: { $type: 'color', $value: '#000000' } },
    'tokens/font.json': { font: { $type: 'fontFamily', $value: '$Format:%h$' } },
    '.gitattributes': 'tokens/extra.json export-ignore\ntokens/font.json export-subst\n',
  });
  for (const args of [
    ['init', '-q'],
    ['add', '.'],
    ['commit', '-qm', 'base'],
  ])
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir });
  const report = impact('--git', 'HEAD', '--config', join(dir, 'tokenbook.config.json'));
  assert.deepEqual(
    report.changes.map((row) => row.id),
    []
  );
});

it('updates a saved report repeatedly and keeps both projects readable', async () => {
  const from = await fixture(project('#000000'));
  const to = await fixture(project('#ffffff'));
  const file = join(to, 'reports', 'impact.json');
  for (const [a, b] of [
    [from, to],
    [to, from],
  ]) {
    const result = cli('diff', '--from', a, '--to', b, '--out', file, '--impact', '--json');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).summary.newWarnings, a === from ? 1 : 0);
  }
});
