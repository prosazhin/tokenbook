import { it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fixture } from './helpers.ts';

const { recoverSite, publishSite } = await import(
  new URL('../bin/site-publication.mjs', import.meta.url).href
);
const shown = (path: string) => path;
const staging =
  '.tokenbook-publish-' + createHash('sha256').update('site').digest('hex').slice(0, 20);
const config = 'tokenbook.config.json';
const bin = resolve('bin/tokenbook.mjs');
const wizard = '2\nn\nDemo\n2\nfile.json\n0\nn\nn\ny\n';
const studio = { gap: { type: 'dimension', value: '8px' } };

it('uses the isolated Next installation instead of the host application', async () => {
  const cwd = await fixture({
    [config]: { source: ['tokens.json'] },
    'tokens.json': { x: { $type: 'number', $value: 1 } },
    'node_modules/next/dist/bin/next.js': 'process.exit(42)',
    '.tokenbook/node_modules/next/dist/bin/next.js': 'console.log("isolated", process.argv[2])',
  });
  const result = spawnSync(process.execPath, [bin, 'dev'], {
    cwd,
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /isolated dev/);
});

it('allows a fresh init after fixing invalid, empty or unresolved Tokens Studio input', async () => {
  const cwd = await fixture({ 'notes.txt': 'keep' });
  for (const [input, message] of [
    ['{', /Invalid JSON/],
    ['{}', /no tokens/i],
    [JSON.stringify({ gap: { type: 'dimension', value: '{other}' } }), /Unknown reference/],
  ] as const) {
    writeFileSync(join(cwd, 'file.json'), input);
    const result = spawnSync(process.execPath, [bin, 'init', '--wizard'], {
      cwd,
      input: wizard,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
    assert.doesNotMatch(result.stdout, /Done\.|\[tokenbook\] created/);
    for (const name of [config, 'tokens', '.gitignore', '.tokenbook/write-revision'])
      assert.equal(existsSync(join(cwd, name)), false, name);
    assert.equal(readFileSync(join(cwd, 'file.json'), 'utf8'), input);
  }
  writeFileSync(join(cwd, 'file.json'), JSON.stringify(studio));
  const init = spawnSync(process.execPath, [bin, 'init', '--terminal'], {
    cwd,
    input: wizard.replace('file.json', 'missing.json\nfile.json'),
    encoding: 'utf8',
  });
  assert.equal(init.status, 0, init.stderr);
  assert.match(init.stdout, /no such path/);
  assert.match(init.stdout, /Done\./);
  assert.equal(existsSync(join(cwd, 'tokenbook-changes')), false);
  assert.equal(JSON.parse(readFileSync(join(cwd, config), 'utf8')).title, 'Demo');
  assert.deepEqual(JSON.parse(readFileSync(join(cwd, 'tokens/file.json'), 'utf8')).gap.$value, {
    value: 8,
    unit: 'px',
  });
  assert.equal(readFileSync(join(cwd, 'notes.txt'), 'utf8'), 'keep');
  const check = spawnSync(process.execPath, [bin, 'check'], { cwd, encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /1 token/);
});

it('does not silently connect a different file under the requested import name', async () => {
  const cwd = await fixture({ 'file.json': studio, 'tokens/file.json': '{}' });
  const result = spawnSync(process.execPath, [bin, 'init', '--wizard'], {
    cwd,
    input: wizard,
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /overwrite.*file.json/);
  assert.equal(readFileSync(join(cwd, 'tokens/file.json'), 'utf8'), '{}');
  assert.equal(existsSync(join(cwd, config)), false);
});

it('imports YAML files from a directory and preserves edits when repeated', async () => {
  const cwd = await fixture({
    'in/a.YML': 'gap: {type: dimension, value: 8px}',
    'in/b.yaml': 'count: {$type: number, $value: 2}',
    'in/ignore.json': '{',
    'in/a.css': ':root { --gap: 16px; }',
  });
  for (const [format, out] of [
    ['yaml', 'data'],
    ['css', 'styles'],
  ]) {
    const args = [bin, 'import', format, 'in', '--out', out];
    const init = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
    assert.equal(init.status, 0, init.stderr);
    assert.match(init.stdout, /created .*a.json/);
    assert.equal(existsSync(join(cwd, out, 'ignore.json')), false);
    assert.equal(existsSync(join(cwd, out, 'b.json')), format === 'yaml');
    const file = join(cwd, out, 'a.json');
    assert.match(readFileSync(file, 'utf8'), format === 'yaml' ? /8px/ : /16/);
    writeFileSync(file, '{}');
    const repeat = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
    assert.equal(repeat.status, 0, repeat.stderr);
    assert.match(repeat.stdout, /skipped .*a.json/);
    assert.equal(readFileSync(file, 'utf8'), '{}');
  }
});

it('rejects incompatible CLI flags before changing a project', async () => {
  const cwd = await fixture({ [config]: '{}', 'site/index.html': 'old' });
  for (const [args, error] of [
    ['build --mcp --no-mcp', /either --mcp/],
    ['build --impact', /with --git/],
    ['build --impact --git HEAD --fail-on-new-warnings', /requires diff/],
    ['build accidental', /Unexpected build argument/],
    ['audit --impact', /requires diff or build/],
    ['diff --fail-on-new-warnings', /with diff --impact/],
    ['diff --impact --record', /instead of --record/],
    ['check --check', /with .tokenbook build/],
    ['check --source src', /with migrate/],
    ['snapshots', /local changelog URL/],
    ['import css absent', /File or folder not found/],
  ] as const) {
    const result = spawnSync(process.execPath, [bin, ...args.split(' ')], {
      cwd,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1, args);
    assert.match(result.stderr, error);
    assert.equal(readFileSync(join(cwd, config), 'utf8'), '{}');
    assert.equal(readFileSync(join(cwd, 'site/index.html'), 'utf8'), 'old');
    assert.equal(existsSync(join(cwd, '.tokenbook')), false);
  }
});

it('refuses to recover over foreign files and resumes once the destination is free', async () => {
  for (const foreign of [staging, staging + '/notes.txt']) {
    const cwd = await fixture({ [foreign]: 'keep' });
    await assert.rejects(() => recoverSite(join(cwd, 'site'), { shown }), /Invalid|Unrecognized/);
    assert.equal(readFileSync(join(cwd, foreign), 'utf8'), 'keep');
  }
  const cwd = await fixture({
    [staging + '/tokenbook-site']: '',
    [staging + '/previous/index.html']: 'old',
    [staging + '/next/index.html']: 'pending',
    'site/index.html': 'manual',
  });
  const out = join(cwd, 'site');
  await assert.rejects(() => recoverSite(out, { shown }), /appeared during publication/);
  assert.equal(readFileSync(join(cwd, staging, 'next/index.html'), 'utf8'), 'pending');
  renameSync(out, join(cwd, 'manual'));
  await recoverSite(out, { shown });
  await recoverSite(out, { shown });
  assert.equal(readFileSync(join(out, 'index.html'), 'utf8'), 'old');
  assert.equal(readFileSync(join(cwd, 'manual/index.html'), 'utf8'), 'manual');
  assert.equal(existsSync(join(cwd, staging)), false);
});

it('restores the previous site if a manual file changes during local replacement', async () => {
  const cwd = await fixture({
    [config]: '{}',
    'site/.tokenbook-site': 'tokenbook static site\n["index.html"]\n',
    'site/index.html': 'old',
    'site/CNAME': 'original',
    'site/_next/old.js': 'old',
    'export/index.html': 'next',
  });
  const out = join(cwd, 'site');
  await assert.rejects(
    () =>
      publishSite(out, {
        configPath: join(cwd, config),
        exportDir: join(cwd, 'export'),
        shown,
        contextFiles: [],
        verifyCurrentOutput() {
          writeFileSync(join(out, 'CNAME'), 'updated');
          return '{}';
        },
      }),
    /changed while copying manual files/
  );
  assert.equal(readFileSync(join(out, 'index.html'), 'utf8'), 'old');
  assert.equal(readFileSync(join(out, 'CNAME'), 'utf8'), 'updated');
  assert.equal(existsSync(join(cwd, staging)), false);
});

it('reports missing project inputs and recovers after the files are restored', async () => {
  const cwd = await fixture({
    [config]: {
      title: 'Demo',
      source: ['tokens.json'],
      usage: ['app.css'],
      audit: { usage: true },
    },
    'tokens.json': { gap: { $type: 'number', $value: 4 } },
    'tokenbook-static/index.html': 'old',
    'tokenbook-static/_next/old.js': 'old',
    'tokenbook-static/.tokenbook-site': 'tokenbook static site\n["index.html"]\n',
  });
  const result = spawnSync(process.execPath, [bin, 'build', '--impact', '--git', 'HEAD'], {
    cwd,
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Not a git repository/);
  assert.deepEqual(readdirSync(join(cwd, '.tokenbook/build')), []);
  assert.equal(readFileSync(join(cwd, 'tokenbook-static/index.html'), 'utf8'), 'old');
  for (const command of ['usage', 'audit']) {
    const args = [bin, command, '--json'];
    const missing = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /ENOENT.*app.css/);
    writeFileSync(join(cwd, 'app.css'), '.a { gap: var(--gap); }');
    const restored = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
    assert.equal(restored.status, 0, restored.stderr);
    assert.ok(JSON.parse(restored.stdout));
    renameSync(join(cwd, 'app.css'), join(cwd, command + '.css'));
  }
});

it('initializes both Figma modes next to a nested config from a local export', async () => {
  const cwd = await fixture({
    'figma.json': {
      variableCollections: {
        c: {
          id: 'c',
          name: 'Web',
          defaultModeId: 'l',
          modes: [
            { name: 'Light', modeId: 'l' },
            { name: 'Dark', modeId: 'd' },
          ],
        },
      },
      variables: {
        gap: {
          id: 'gap',
          name: 'gap',
          resolvedType: 'FLOAT',
          scopes: ['GAP'],
          variableCollectionId: 'c',
          valuesByMode: { l: 8, d: 16 },
        },
      },
    },
  });
  const result = spawnSync(
    process.execPath,
    [bin, 'init', '--wizard', '--config', 'docs/demo.json'],
    {
      cwd,
      input: '1\nn\nПроект\n3\nfigma.json\n1\nn\nn\ny\n',
      encoding: 'utf8',
    }
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(join(cwd, 'tokens')), false);
  const css = readFileSync(join(cwd, 'docs/styles/tokens.css'), 'utf8');
  assert.match(css, /--gap: 8px/);
  assert.match(css, /--gap: 16px/);
  const check = spawnSync(process.execPath, [bin, 'check', '--config', 'docs/demo.json'], {
    cwd,
    encoding: 'utf8',
  });
  assert.equal(check.status, 0, check.stderr || check.stdout);
});

it('records only the new definitions on init over an existing set, after successful validation', async () => {
  const base = JSON.stringify({ count: { $type: 'number', $value: 2 } });
  const cwd = await fixture({
    'tokens/base.json': base,
    'file.json': { gap: { type: 'dimension', value: '{missing}' } },
  });
  const args = [bin, 'init', '--wizard'];
  const failed = spawnSync(process.execPath, args, { cwd, input: wizard, encoding: 'utf8' });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Unknown reference/);
  assert.deepEqual(readdirSync(join(cwd, 'tokens')), ['base.json']);
  for (const name of [config, 'tokenbook-changes'])
    assert.equal(existsSync(join(cwd, name)), false);
  writeFileSync(join(cwd, 'file.json'), JSON.stringify(studio));
  const ok = spawnSync(process.execPath, args, { cwd, input: wizard, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(readFileSync(join(cwd, 'tokens/base.json'), 'utf8'), base);
  const changes = join(cwd, 'tokenbook-changes');
  const files = readdirSync(changes);
  assert.equal(files.length, 1);
  const entry = JSON.parse(readFileSync(join(changes, files[0]), 'utf8'));
  assert.deepEqual(
    entry.added.map((token: { id: string }) => token.id),
    ['gap']
  );
  assert.deepEqual(entry.changed, []);
  assert.deepEqual(entry.removed, []);
});
