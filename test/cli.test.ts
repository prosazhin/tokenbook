import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { promisify } from 'node:util';
import { writeContext } from '../src/core/project-assets.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { modelTokens } from '../src/core/tree.ts';
import type { ContextJson } from '../src/core/context.ts';
import type { SearchIndex } from '../src/core/search.ts';
import type { TokenCardData } from '../src/ui/TokenDialog.tsx';
import { cli, fixture, px, startTokenbook } from './helpers.ts';

const CONFIG = 'examples/pbstyles/tokenbook.config.json';

describe('cli', () => {
  it(
    'converts tokens into an independent folder from a read-only project',
    { skip: process.platform === 'win32' || process.getuid?.() === 0 },
    async () => {
      const dir = await fixture({
        'project/tokenbook.config.json': { source: ['tokens/*.json'] },
        'project/tokens/base.json': { space: { $type: 'dimension', base: { $value: px(4) } } },
        'input.yaml': 'space: { new: { $type: dimension, $value: { value: 8, unit: px } } }',
      });
      const project = join(dir, 'project');
      chmodSync(project, 0o555);
      try {
        const result = cli(
          'import',
          'yaml',
          join(dir, 'input.yaml'),
          '--config',
          join(project, 'tokenbook.config.json'),
          '--out',
          join(dir, 'converted')
        );
        assert.equal(result.status, 0, result.stderr || result.stdout);
        assert.match(result.stdout, /"\.\.\/converted\/\*\.json"/);
        assert.ok(existsSync(join(dir, 'converted/input.json')));
        assert.equal(existsSync(join(project, '.tokenbook')), false);
      } finally {
        chmodSync(project, 0o755);
      }
    }
  );

  it('validates import output outside the project when an existing source glob includes it', async () => {
    const dir = await fixture({
      'project/tokenbook.config.json': { source: ['base.json', '../shared/*.json'] },
      'project/base.json': { space: { $type: 'dimension', base: { $value: px(4) } } },
      'input.yaml': 'space: { invalid: { $value: "{space.missing}" } }',
    });
    const result = cli(
      'import',
      'yaml',
      join(dir, 'input.yaml'),
      '--config',
      join(dir, 'project/tokenbook.config.json'),
      '--out',
      join(dir, 'shared')
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown reference \{space\.missing\}/);
    assert.equal(existsSync(join(dir, 'shared/input.json')), false);
  });

  it('prints help', () => {
    const result = cli('--help');
    assert.equal(result.status, 0);
    assert.match(result.stdout, /tokenbook build/);
  });

  it('prints the version and names a mistyped command', () => {
    const version = cli('--version');
    assert.equal(version.status, 0);
    assert.equal(version.stdout.trim(), JSON.parse(readFileSync('package.json', 'utf8')).version);
    const typo = cli('biuld');
    assert.equal(typo.status, 1);
    assert.match(typo.stderr, /Unknown command: biuld\. Did you mean "build"\?/);
    const unknown = cli('nonsense');
    assert.equal(unknown.status, 1);
    assert.doesNotMatch(unknown.stderr, /Did you mean/);
    assert.equal(cli().status, 1);
  });

  it('refuses to start a folder with only automatic context copies', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['base.json'] },
      'base.json': { x: { $type: 'number', $value: 1 } },
    });
    const config = join(dir, 'tokenbook.config.json');
    await writeContext(config, { automatic: true });
    const result = spawnSync(
      process.execPath,
      ['bin/tokenbook.mjs', 'start', '--host', '127.0.0.1', '--config', config],
      { encoding: 'utf8', timeout: 5000 }
    );
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.match(result.stderr, /No built site.*tokenbook build/);
    assert.ok(existsSync(join(dir, 'tokenbook-static/tokens.json')));
  });

  it('builds after context generation and preserves unrelated files', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['base.json'] },
      'base.json': { x: { $type: 'number', $value: 1 } },
    });
    const config = join(dir, 'tokenbook.config.json');
    assert.equal(cli('context', '--config', config).status, 0);
    const index = join(dir, 'tokenbook-static/index.html');
    writeFileSync(index, 'Manual');
    const blocked = cli('build', '--config', config);
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /manual file/);
    assert.equal(readFileSync(index, 'utf8'), 'Manual');
    renameSync(index, join(dir, 'tokenbook-static/notes.txt'));
    writeFileSync(join(dir, 'base.json'), JSON.stringify({ x: { $type: 'number', $value: 2 } }));
    const build = cli('build', '--config', config);
    assert.equal(build.status, 0, build.stderr);
    assert.equal(readFileSync(join(dir, 'tokenbook-static/notes.txt'), 'utf8'), 'Manual');
    assert.ok(existsSync(join(dir, 'tokenbook-static/index.html')));
    writeFileSync(join(dir, 'base.json'), JSON.stringify({ x: { $type: 'number', $value: 3 } }));
    const updated = await writeContext(config, { automatic: true });
    assert.ok(updated.files.some((item) => item.file === 'tokens.json' && item.changed));
  });

  it('rejects invalid command arguments before starting the server or publishing', () => {
    assert.match(cli('build', '--strict').stderr, /--check/);
    assert.match(cli('build', 'check').stderr, /Unexpected build argument/);
    assert.match(cli('start', '--port', 'oops').stderr, /65535/);
  });

  it('reports invalid config fields without a Node stack trace', async () => {
    const dir = await fixture({});
    const file = join(dir, 'tokenbook.config.json');
    for (const config of [null, [], { basePath: 1 }, { output: 2 }]) {
      writeFileSync(file, JSON.stringify(config));
      const result = cli('build', '--check', '--config', file);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /must be a/);
      assert.doesNotMatch(result.stderr, /TypeError/);
    }
  });

  it('fails check on warnings only with --strict', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], locale: 'en' },
      'tokens.json': {
        color: {
          $type: 'color',
          old: { $value: '#000000', $deprecated: true },
          text: { $value: '{color.old}' },
        },
      },
    });
    const config = join(dir, 'tokenbook.config.json');
    const plain = cli('check', '--config', config);
    assert.match(plain.stdout, /0 errors, [1-9]\d* warnings?/);
    assert.equal(plain.status, 0);
    assert.equal(cli('check', '--strict', '--config', config).status, 1);
    assert.equal(cli('build', '--check', '--strict', '--config', config).status, 1);
  });

  it('checks contrast and the static build without publishing the site', async () => {
    const config = {
      source: ['tokens.json'],
      themes: { dark: ['dark.json'] },
      contrast: [{ text: 'color.foreground', background: 'color.background' }],
      output: 'site',
    };
    const dir = await fixture(
      {
        'tokenbook.config.json': config,
        'tokens.json': {
          color: {
            $type: 'color',
            foreground: { $value: '#000000' },
            background: { $value: '#ffffff' },
          },
        },
        'dark.json': { color: { foreground: { $value: '#ffffff' } } },
        'site/index.html': 'Existing site',
      },
      '.tokenbook'
    );
    const run = () =>
      spawnSync(process.execPath, [resolve('bin/tokenbook.mjs'), 'build', '--check'], {
        cwd: dir,
        encoding: 'utf8',
      });

    const contrastFailure = run();
    assert.equal(contrastFailure.status, 1, contrastFailure.stderr || contrastFailure.stdout);
    assert.match(contrastFailure.stdout, /✖ Text contrast/);
    assert.match(contrastFailure.stdout, /dark/);
    assert.equal(existsSync(join(dir, '.tokenbook/build')), false);

    writeFileSync(
      join(dir, 'dark.json'),
      '{"color":{"background":{"$value":"#000000"},"foreground":{"$value":"#ffffff"}}}'
    );
    writeFileSync(
      join(dir, 'tokenbook.config.json'),
      JSON.stringify({ ...config, css: ['./broken.css'] })
    );
    writeFileSync(join(dir, 'broken.css'), '@import "./missing.css";');
    const buildFailure = run();
    assert.equal(buildFailure.status, 1, buildFailure.stderr || buildFailure.stdout);
    assert.match(buildFailure.stderr, /missing\.css/);
    assert.deepEqual(readdirSync(join(dir, '.tokenbook/build')), []);

    writeFileSync(join(dir, 'broken.css'), ':root { color-scheme: light dark; }');
    const success = run();
    assert.equal(success.status, 0, success.stderr || success.stdout);
    assert.match(success.stdout, /Static site build passed/);
    assert.deepEqual(readdirSync(join(dir, '.tokenbook/build')), []);
    assert.deepEqual(readdirSync(join(dir, 'site')), ['index.html']);
    assert.equal(readFileSync(join(dir, 'site/index.html'), 'utf8'), 'Existing site');
  });

  it('audits tokens and exits with 1 on WCAG failures', () => {
    const result = cli('audit', '--config', CONFIG);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /✖ Text contrast/);
    assert.match(result.stdout, /\d+ failing, \d+ to review, \d+ checks/);
    const json = JSON.parse(cli('audit', '--json', '--config', CONFIG).stdout);
    assert.equal(json.failing, true);
    assert.ok(json.nonText.items.length > 0);
  });

  it('audits usage relative to the config folder and respects the usage toggle', async () => {
    const config = { source: ['tokens.json'], usage: ['src'] };
    const dir = await fixture({
      'project/tokenbook.config.json': config,
      'project/tokens.json': { space: { $type: 'dimension', gap: { $value: px(4) } } },
      'project/src/app.css': 'main { gap: var(--space-gap); padding: 4px; }',
      'project/other/ignored.css': 'main { gap: 4px; }',
    });
    const path = join(dir, 'project/tokenbook.config.json');
    const result = cli('audit', '--config', path, '--json');
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const { usage } = JSON.parse(result.stdout);
    assert.equal(usage.level, 'info');
    assert.equal(usage.report.files, 1);
    assert.deepEqual(usage.report.used, [{ id: 'space.gap', uses: 1, files: 1 }]);
    assert.deepEqual(usage.report.hardcoded, [
      { file: join('src', 'app.css'), line: 1, value: '4px', token: 'space.gap' },
    ]);

    writeFileSync(path, JSON.stringify({ ...config, audit: { usage: false } }));
    const disabled = cli('audit', '--config', path, '--json');
    assert.equal(disabled.status, 0, disabled.stderr || disabled.stdout);
    assert.equal(JSON.parse(disabled.stdout).usage, null);
  });

  it(
    'serves the static site and current MCP data below a base path',
    { timeout: 60_000 },
    async (t) => {
      const dir = await fixture({
        'tokenbook.config.json': {
          source: ['tokens.json'],
          locales: ['en'],
          locale: 'en',
          basePath: '/docs',
        },
        'tokens.json': { space: { $type: 'dimension', 1: { $value: px(4) } } },
        'private/note.txt': 'Unpublished fixture\n',
      });
      const config = join(dir, 'tokenbook.config.json');
      const out = join(dir, 'site');
      const build = cli('build', '--config', config, '--out', out);
      assert.equal(build.status, 0, build.stderr || build.stdout);
      const serve = (...flags: string[]) =>
        startTokenbook(t, dir, 'start', '--host', '127.0.0.1', '--out', out, ...flags);
      const on = await serve();
      const off = await serve('--no-mcp');
      const get = (origin: string, path: string) =>
        fetch(`${origin}${path}`, { signal: AbortSignal.timeout(10_000) });
      const post = (origin: string, path: string) =>
        fetch(`${origin}${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name: 'get_token', arguments: { id: 'space.1' } },
          }),
          signal: AbortSignal.timeout(10_000),
        });

      const ai = await get(on, '/docs/ai/');
      assert.equal(ai.status, 200);
      assert.match(await ai.text(), /claude mcp add --transport http tokenbook \/docs\/mcp/);
      assert.equal((await get(on, '/docsai/')).status, 404);
      const readToken = async (path: string) => {
        const response = await post(on, path);
        assert.equal(response.status, 200, path);
        const { id, result } = await response.json();
        assert.equal(id, 1);
        assert.equal(result.isError, undefined);
        return JSON.parse(result.content[0].text);
      };
      assert.equal((await readToken('/docs/mcp')).values.default.css, '4px');
      const oversized = await fetch(`${on}/docs/mcp`, {
        method: 'POST',
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'ping',
          params: { text: 'аб'.repeat(270_000) },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      assert.equal(oversized.status, 413);
      writeFileSync(
        join(dir, 'tokens.json'),
        JSON.stringify({ space: { $type: 'dimension', 1: { $value: px(8) } } })
      );
      assert.equal((await readToken('/mcp')).values.default.css, '8px');
      assert.equal((await post(off, '/docs/mcp')).status, 404);
      assert.equal((await post(off, '/mcp')).status, 404);
      assert.equal((await get(off, '/docs/')).status, 200);
      const missing = await get(on, '/docs/missing/');
      assert.equal(missing.status, 404);
      assert.match(await missing.text(), /Page not found/);

      symlinkSync('tokens.json', join(out, 'internal.json'));
      symlinkSync('../private/note.txt', join(out, 'outside.txt'));
      symlinkSync('../private', join(out, 'linked'), 'dir');
      const inside = await get(off, '/docs/internal.json');
      assert.equal(inside.status, 200);
      assert.equal((await inside.json()).generator, 'tokenbook');
      for (const path of ['/docs/outside.txt', '/docs/linked/note.txt']) {
        const outside = await get(off, path);
        assert.equal(outside.status, 404);
        assert.match(await outside.text(), /Page not found/);
      }
      unlinkSync(join(out, '404.html'));
      symlinkSync('../private/note.txt', join(out, '404.html'));
      const unsafeFallback = await get(off, '/docs/missing/');
      assert.equal(unsafeFallback.status, 404);
      assert.equal(await unsafeFallback.text(), 'Not found');
      assert.equal((await get(off, '/docs/%')).status, 400);
    }
  );

  it('prints a large check report in full when piped', async () => {
    const tokens = Object.fromEntries(
      Array.from({ length: 1500 }, (_, i) => [`t${i}`, { $type: 'mystery', $value: i }])
    );
    const dir = await fixture({
      'tokenbook.config.json': { title: 'Demo', source: ['tokens/*.json'] },
      'tokens/a.json': { many: tokens },
    });
    const result = cli('check', '--config', join(dir, 'tokenbook.config.json'), '--json');
    assert.equal(result.status, 1);
    assert.ok(result.stdout.length > 65536);
    assert.ok(JSON.parse(result.stdout).errors.length > 0);
  });

  it('does not wipe a folder with other files on build --out', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { title: 'Demo', source: ['tokens/*.json'] },
      'tokens/a.json': { space: { $type: 'dimension', 4: { $value: px(4) } } },
      'src/app.ts': 'export {};\n',
    });
    const result = cli(
      'build',
      '--config',
      join(dir, 'tokenbook.config.json'),
      '--out',
      join(dir, 'src')
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /not empty/);
    assert.ok(existsSync(join(dir, 'src', 'app.ts')));
  });

  it('protects a theme source excluded only from the base token patterns', async () => {
    const theme = '{"gap":{"$value":42}}\n';
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json', '!site/tokens.json'],
        themes: { dark: ['site/tokens.json'] },
        output: 'site',
        locales: ['en'],
      },
      'tokens.json': { gap: { $type: 'number', $value: 4 } },
      'site/.tokenbook-site':
        'tokenbook static site\n["index.html","tokens.json","_next/asset.js"]\n',
      'site/index.html': 'old site',
      'site/_next/asset.js': 'old asset',
      'site/tokens.json': theme,
    });

    const result = cli('build', '--config', join(dir, 'tokenbook.config.json'));
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Refusing to overwrite/);
    assert.equal(readFileSync(join(dir, 'site/tokens.json'), 'utf8'), theme);
    assert.equal(readFileSync(join(dir, 'site/index.html'), 'utf8'), 'old site');
  });

  it('preserves a Next.js site built outside Tokenbook', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], output: 'site' },
      'tokens.json': { gap: { $type: 'number', $value: 4 } },
      'site/_next/asset.js': 'asset',
      'site/index.html': '<main>Another Next.js site</main>',
    });
    const result = cli('build', '--config', join(dir, 'tokenbook.config.json'));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Choose an empty folder/);
    assert.equal(
      readFileSync(join(dir, 'site/index.html'), 'utf8'),
      '<main>Another Next.js site</main>'
    );
    assert.equal(readFileSync(join(dir, 'site/_next/asset.js'), 'utf8'), 'asset');
  });

  it(
    'carries manual files across builds and rejects a collision with a generated page',
    { timeout: 60_000 },
    async () => {
      const dir = await fixture({
        'tokenbook.config.json': {
          source: ['tokens.json'],
          locales: ['en'],
          output: 'site',
          context: { files: { 'DESIGN.md': false } },
        },
        'tokens.json': { gap: { $type: 'number', $value: 4 } },
        'pages/intro.md': '# Introduction\n',
        'external/asset.txt': 'External file\n',
        'site/.tokenbook-site': 'tokenbook static site\n',
        'site/_next/obsolete.js': 'obsolete',
        'site/CNAME': 'docs.example.test\n',
        'site/DESIGN.md': '# Handwritten guide\n',
      });
      const build = () => cli('build', '--config', join(dir, 'tokenbook.config.json'));
      const site = join(dir, 'site');
      const first = build();
      assert.equal(first.status, 0, first.stderr);
      assert.equal(readFileSync(join(site, 'CNAME'), 'utf8'), 'docs.example.test\n');
      assert.equal(readFileSync(join(site, 'DESIGN.md'), 'utf8'), '# Handwritten guide\n');
      assert.equal(existsSync(join(site, '_next/obsolete.js')), false);
      assert.ok(existsSync(join(site, 'intro/index.html')));
      writeFileSync(join(site, 'intro/manual.txt'), 'Keep this file\n');
      symlinkSync('CNAME', join(site, 'host.txt'));
      symlinkSync('../external', join(site, 'linked'), 'dir');
      unlinkSync(join(dir, 'pages/intro.md'));
      const second = build();
      assert.equal(second.status, 0, second.stderr);
      assert.equal(readFileSync(join(site, 'CNAME'), 'utf8'), 'docs.example.test\n');
      assert.equal(readFileSync(join(site, 'host.txt'), 'utf8'), 'docs.example.test\n');
      assert.equal(readlinkSync(join(site, 'linked')), '../external');
      assert.equal(readFileSync(join(dir, 'external/asset.txt'), 'utf8'), 'External file\n');
      assert.equal(readFileSync(join(site, 'intro/manual.txt'), 'utf8'), 'Keep this file\n');
      assert.equal(existsSync(join(site, 'intro/index.html')), false);
      assert.equal(existsSync(join(site, 'intro/index.txt')), false);

      writeFileSync(join(site, 'intro/index.html'), 'Manual page\n');
      writeFileSync(join(dir, 'pages/intro.md'), '# Returning introduction\n');
      const third = build();
      assert.equal(third.status, 1);
      assert.match(third.stderr, /would overwrite a manual file: .*intro[/\\]index.html/);
      assert.equal(readFileSync(join(site, 'intro/index.html'), 'utf8'), 'Manual page\n');
      assert.equal(readFileSync(join(site, 'CNAME'), 'utf8'), 'docs.example.test\n');
    }
  );

  it(
    'upgrades a legacy site when its context files match and preserves changed files',
    { timeout: 60_000 },
    async () => {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens.json'], locales: ['en'], output: 'site' },
        'tokens.json': { gap: { $type: 'number', $value: 4 } },
      });
      const build = () => cli('build', '--config', join(dir, 'tokenbook.config.json'));
      const first = build();
      assert.equal(first.status, 0, first.stderr);
      const marker = join(dir, 'site/.tokenbook-site');
      const design = join(dir, 'site/DESIGN.md');
      const generated = readFileSync(design);
      writeFileSync(marker, 'tokenbook static site\n');

      const migrated = build();
      assert.equal(migrated.status, 0, migrated.stderr);
      assert.deepEqual(readFileSync(design), generated);
      assert.match(readFileSync(marker, 'utf8'), /"DESIGN\.md"/);

      writeFileSync(marker, 'tokenbook static site\n');
      writeFileSync(design, '# Handwritten guide\n');
      const collision = build();
      assert.equal(collision.status, 1);
      assert.match(collision.stderr, /would overwrite a manual file: .*DESIGN\.md/);
      assert.equal(readFileSync(design, 'utf8'), '# Handwritten guide\n');
    }
  );

  it(
    'preserves a source connected during publication, including during the directory swap',
    { timeout: 60_000 },
    async () => {
      const config = { source: ['tokens.json'], locales: ['en'], output: 'delivery/site' };
      const addedSource = '{"kept":{"$type":"number","$value":42}}\n';
      const dir = await fixture({
        'tokenbook.config.json': config,
        'tokens.json': { gap: { $type: 'number', $value: 4 } },
        'delivery/site/.tokenbook-site':
          'tokenbook static site\n["index.html","tokens.json","_next/asset.js"]\n',
        'delivery/site/index.html': 'old site',
        'delivery/site/_next/asset.js': 'old asset',
        'delivery/site/tokens.json': addedSource,
        'connect-during-publication.cjs': `
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { basename, dirname, join } = require('node:path');
const { writeFileSync, renameSync } = fs;
function connect() {
  const file = join(__dirname, 'tokenbook.config.json');
  assert.ok(fs.existsSync(join(__dirname, '.tokenbook/import.lock')));
  assert.ok(fs.existsSync(join(__dirname, 'delivery/.tokenbook/import.lock')));
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  writeFileSync(file + '.tmp', JSON.stringify({ ...config, source: ['delivery/site/tokens.json'] }));
  renameSync(file + '.tmp', file);
}
fs.writeFileSync = (file, ...args) => {
  writeFileSync(file, ...args);
  if (process.env.TOKENBOOK_CONNECT_PHASE === 'staging' &&
      basename(file) === '.tokenbook-site' && basename(dirname(file)) === 'next') connect();
};
fs.renameSync = (from, to) => {
  renameSync(from, to);
  if (process.env.TOKENBOOK_CONNECT_PHASE === 'swap' &&
      basename(to) === 'previous' && basename(dirname(to)).startsWith('.tokenbook-publish-')) connect();
};
require('node:module').syncBuiltinESMExports();
`,
      });
      const file = join(dir, 'tokenbook.config.json');
      for (const phase of ['staging', 'swap']) {
        writeFileSync(file, JSON.stringify(config));
        const result = spawnSync(
          process.execPath,
          [
            '--require',
            join(dir, 'connect-during-publication.cjs'),
            'bin/tokenbook.mjs',
            'build',
            '--config',
            file,
          ],
          { encoding: 'utf8', env: { ...process.env, TOKENBOOK_CONNECT_PHASE: phase } }
        );
        assert.equal(result.status, 1, result.stderr);
        assert.match(
          result.stderr,
          phase === 'staging' ? /Refusing to overwrite/ : /configuration changed during publication/
        );
        assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).source, [
          'delivery/site/tokens.json',
        ]);
        assert.equal(readFileSync(join(dir, 'delivery/site/tokens.json'), 'utf8'), addedSource);
        assert.equal(readFileSync(join(dir, 'delivery/site/index.html'), 'utf8'), 'old site');
        assert.ok(
          !readdirSync(join(dir, 'delivery')).some((name) => name.startsWith('.tokenbook-publish-'))
        );
      }
    }
  );

  it('restores the published site if the final rename fails', { timeout: 60_000 }, async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], locales: ['en'] },
      'tokens.json': { space: { $type: 'dimension', base: { $value: px(4) } } },
      'site/_next/asset.js': 'old asset',
      'site/.tokenbook-site': 'tokenbook static site\n',
      'site/index.html': 'old site',
      'fail-rename.cjs': `
const fs = require('node:fs');
const path = require('node:path');
const rename = fs.renameSync;
fs.renameSync = (from, to) => {
  if (path.basename(from) === 'next' && path.basename(path.dirname(from)).startsWith('.tokenbook-publish-')) {
    throw new Error('test publication failure');
  }
  return rename(from, to);
};
require('node:module').syncBuiltinESMExports();
`,
    });
    const result = spawnSync(
      process.execPath,
      [
        '--require',
        join(dir, 'fail-rename.cjs'),
        'bin/tokenbook.mjs',
        'build',
        '--config',
        join(dir, 'tokenbook.config.json'),
        '--out',
        join(dir, 'site'),
      ],
      { encoding: 'utf8' }
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /test publication failure/);
    assert.equal(readFileSync(join(dir, 'site/index.html'), 'utf8'), 'old site');
    assert.equal(readFileSync(join(dir, 'site/_next/asset.js'), 'utf8'), 'old asset');
    assert.ok(!readdirSync(dir).some((file) => file.startsWith('.tokenbook-publish-')));
  });

  it(
    'publishes repeatedly and serves a read-only site when publication cleanup fails',
    { timeout: 60_000 },
    async (t) => {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens.json'], locales: ['en'], output: 'site' },
        'tokens.json': { gap: { $type: 'number', $value: 4 } },
        'site/.tokenbook-site': 'tokenbook static site\n',
        'site/_next/asset.js': 'old asset',
        'site/index.html': 'old site',
        'fail-publication-cleanup.cjs': `
const fs = require('node:fs');
const { basename } = require('node:path');
const { rmSync } = fs;
fs.rmSync = (file, ...args) => {
  const name = basename(file);
  if (name.startsWith('.tokenbook-publish-') && name.includes('-cleanup') && fs.existsSync(file)) {
    throw Object.assign(new Error('test publication cleanup failure'), { code: 'EACCES' });
  }
  return rmSync(file, ...args);
};
if (process.argv.includes('start')) {
  const { mkdtemp } = fs.promises;
  fs.promises.mkdtemp = async (prefix, ...args) => {
    if (basename(prefix) === 'import-lock-') {
      throw Object.assign(new Error('test publication directory is read-only'), { code: 'EACCES' });
    }
    return mkdtemp(prefix, ...args);
  };
}
require('node:module').syncBuiltinESMExports();
`,
      });
      const preload = join(dir, 'fail-publication-cleanup.cjs');
      for (let gap = 4; gap <= 6; gap++) {
        writeFileSync(
          join(dir, 'tokens.json'),
          JSON.stringify({ gap: { $type: 'number', $value: gap } })
        );
        const build = spawnSync(
          process.execPath,
          [
            '--require',
            preload,
            'bin/tokenbook.mjs',
            'build',
            '--config',
            join(dir, 'tokenbook.config.json'),
          ],
          { encoding: 'utf8' }
        );
        assert.equal(build.status, 0, build.stderr || build.stdout);
        assert.match(
          build.stderr,
          /Could not clean up publication files: test publication cleanup failure/
        );
        assert.match(build.stdout, /Static site:/);
      }
      const remaining = readdirSync(dir).filter((name) => name.startsWith('.tokenbook-publish-'));
      assert.equal(remaining.length, 3);
      assert.ok(remaining.every((name) => name.includes('-cleanup-')));
      assert.ok(
        remaining.some(
          (name) => readFileSync(join(dir, name, 'previous/index.html'), 'utf8') === 'old site'
        )
      );

      const nodeOptions = process.env.NODE_OPTIONS;
      process.env.NODE_OPTIONS = `${nodeOptions ?? ''} --require ${JSON.stringify(preload)}`.trim();
      const origin = await startTokenbook(
        t,
        dir,
        'start',
        '--host',
        '127.0.0.1',
        '--no-mcp'
      ).finally(() => {
        if (nodeOptions === undefined) delete process.env.NODE_OPTIONS;
        else process.env.NODE_OPTIONS = nodeOptions;
      });
      const response = await fetch(`${origin}/tokens.json`);
      assert.equal(response.status, 200);
      const token = (await response.json()).tokens[0];
      assert.equal(token.id, 'gap');
      assert.equal(token.values.default.value, 6);
      assert.ok(remaining.every((name) => existsSync(join(dir, name))));

      const writableOrigin = await startTokenbook(
        t,
        dir,
        'start',
        '--host',
        '127.0.0.1',
        '--no-mcp'
      );
      assert.equal((await fetch(`${writableOrigin}/tokens.json`)).status, 200);
      assert.ok(remaining.every((name) => !existsSync(join(dir, name))));
    }
  );

  it(
    'serves the completed site when the publication journal could not be retired',
    { timeout: 60_000 },
    async (t) => {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens.json'], locales: ['en'], output: 'site' },
        'tokens.json': { gap: { $type: 'number', $value: 6 } },
        'site/.tokenbook-site': 'tokenbook static site\n',
        'site/_next/asset.js': 'old asset',
        'site/index.html': 'old site',
        'fail-publication-retirement.cjs': `
const fs = require('node:fs');
const { basename } = require('node:path');
const { renameSync } = fs;
fs.renameSync = (from, to) => {
  const name = basename(from);
  if (name.startsWith('.tokenbook-publish-') && basename(to).startsWith(name + '-cleanup-')) {
    throw Object.assign(new Error('test publication retirement failure'), { code: 'EPERM' });
  }
  return renameSync(from, to);
};
if (process.argv.includes('start')) {
  const { mkdtemp } = fs.promises;
  fs.promises.mkdtemp = async (prefix, ...args) => {
    if (basename(prefix) === 'import-lock-') {
      throw Object.assign(new Error('test publication directory is read-only'), { code: 'EACCES' });
    }
    return mkdtemp(prefix, ...args);
  };
}
require('node:module').syncBuiltinESMExports();
`,
      });
      const preload = join(dir, 'fail-publication-retirement.cjs');
      const run = (command: string) =>
        spawnSync(
          process.execPath,
          [
            '--require',
            preload,
            'bin/tokenbook.mjs',
            command,
            '--config',
            join(dir, 'tokenbook.config.json'),
          ],
          { encoding: 'utf8', timeout: 20_000 }
        );
      const build = run('build');
      assert.equal(build.status, 0, build.stderr || build.stdout);
      assert.match(
        build.stderr,
        /Could not clean up publication files: test publication retirement failure/
      );
      const journal = readdirSync(dir).find((name) => name.startsWith('.tokenbook-publish-'));
      assert.ok(journal);
      assert.equal(existsSync(join(dir, journal, 'next')), false);
      assert.equal(readFileSync(join(dir, journal, 'previous/index.html'), 'utf8'), 'old site');

      const site = join(dir, 'site');
      const saved = join(dir, 'saved-site');
      renameSync(site, saved);
      try {
        const interrupted = run('start');
        assert.equal(interrupted.status, 1, interrupted.stderr);
        assert.match(interrupted.stderr, /test publication directory is read-only/);
      } finally {
        renameSync(saved, site);
      }

      const nodeOptions = process.env.NODE_OPTIONS;
      process.env.NODE_OPTIONS = `${nodeOptions ?? ''} --require ${JSON.stringify(preload)}`.trim();
      const origin = await startTokenbook(
        t,
        dir,
        'start',
        '--host',
        '127.0.0.1',
        '--no-mcp'
      ).finally(() => {
        if (nodeOptions === undefined) delete process.env.NODE_OPTIONS;
        else process.env.NODE_OPTIONS = nodeOptions;
      });
      const response = await fetch(`${origin}/tokens.json`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).tokens[0].values.default.value, 6);
      assert.equal(readFileSync(join(dir, journal, 'previous/index.html'), 'utf8'), 'old site');
    }
  );

  it(
    'serves the previous site after SIGKILL during publication and again during recovery',
    {
      timeout: 60_000,
      skip: process.platform === 'win32',
    },
    async (t) => {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens.json'], locales: ['en'], output: 'site' },
        'tokens.json': { space: { $type: 'dimension', base: { $value: px(4) } } },
        'site/_next/asset.js': 'old asset',
        'site/.tokenbook-site': 'tokenbook static site\n',
        'site/index.html': 'old site',
        'stop-publication.cjs': `
const fs = require('node:fs');
const { basename } = require('node:path');
const rename = fs.renameSync;
fs.renameSync = (from, to) => {
  rename(from, to);
  if ([basename(from), basename(to)].includes('previous')) process.kill(process.pid, 'SIGKILL');
};
require('node:module').syncBuiltinESMExports();
`,
      });
      const run = (command: string) =>
        spawnSync(
          process.execPath,
          [
            '--require',
            join(dir, 'stop-publication.cjs'),
            'bin/tokenbook.mjs',
            command,
            '--config',
            join(dir, 'tokenbook.config.json'),
          ],
          { encoding: 'utf8' }
        );
      const build = run('build');
      assert.equal(build.signal, 'SIGKILL', build.stderr || build.stdout);
      assert.equal(existsSync(join(dir, 'site')), false);
      const recovery = run('start');
      assert.equal(recovery.signal, 'SIGKILL', recovery.stderr || recovery.stdout);
      assert.equal(readFileSync(join(dir, 'site/index.html'), 'utf8'), 'old site');
      const origin = await startTokenbook(t, dir, 'start', '--host', '127.0.0.1', '--no-mcp');
      const page = await fetch(origin);
      assert.equal(page.status, 200);
      assert.equal(await page.text(), 'old site');
      assert.equal(readFileSync(join(dir, 'site/_next/asset.js'), 'utf8'), 'old asset');
      assert.ok(!readdirSync(dir).some((file) => file.startsWith('.tokenbook-publish-')));
    }
  );

  it('fails on missing config', () => {
    const result = cli('build', '--config', 'missing.json');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Config not found/);
  });

  it(
    'publishes custom pages and filters hidden tokens from HTML, search and context',
    { timeout: 60_000 },
    async () => {
      const dir = await fixture({
        'tokenbook.config.json': {
          source: ['tokens.json'],
          locales: ['en'],
          locale: 'en',
          sections: [{ id: 'internal', tokens: ['private'], hidden: true }],
          publish: { rules: false },
          context: { files: { 'llms-full.txt': false } },
        },
        'tokens.json': {
          space: {
            $type: 'dimension',
            base: { $value: '{private.gap}' },
            gap: { $ref: '#/space/base' },
          },
          layout: { $extends: '{space}' },
          private: {
            $type: 'dimension',
            gap: { $value: px(4) },
            back: { $value: '{space.base}' },
          },
        },
        'pages/01-start.md': '# Start here\n\nUse {space.gap}.\n\n## Step\n\nText.\n',
        'rules/index.md': 'Internal rules only.',
      });
      const out = join(dir, 'site');
      const result = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--out', out);
      assert.equal(result.status, 0, result.stderr || result.stdout);
      const page = readFileSync(join(out, 'start/index.html'), 'utf8');
      assert.match(page, /<title>Start here — Tokenbook<\/title>/);
      assert.match(page, /<h1[^>]*>Start here<\/h1>/);
      assert.match(page, /<h2>Step<\/h2>/);
      assert.match(page, /href="\/tokens\/\?token=space\.gap"/);
      assert.match(
        readFileSync(join(out, 'index.html'), 'utf8'),
        /href="\/start\/"[^>]*>Start here</
      );
      assert.match(readFileSync(join(out, 'llms.txt'), 'utf8'), /\[Start here\]\(\/start\/\)/);
      // Страница «Контекст для ИИ» рассказывает, как подключить MCP-сервер.
      assert.match(
        readFileSync(join(out, 'ai/index.html'), 'utf8'),
        /claude mcp add --transport http tokenbook/
      );
      const html = readFileSync(join(out, 'tokens/index.html'), 'utf8');
      assert.match(html, /href="\/tokens\/\?token=layout\.gap"/);
      assert.doesNotMatch(html, /private\.gap|Internal rules only/);
      assert.match(html, /\/tokenbook-cards\/en/);
      const cardDir = join(out, 'tokenbook-cards/en');
      const cards = readdirSync(cardDir).flatMap((file) => {
        const text = readFileSync(join(cardDir, file), 'utf8');
        assert.doesNotMatch(text, /private\.(gap|back)/);
        return Object.values((JSON.parse(text) as TokenCardData).tokens);
      });
      assert.deepEqual(cards.map(({ id }) => id).sort(), [
        'layout.base',
        'layout.gap',
        'space.base',
        'space.gap',
      ]);
      const base = cards.find(({ id }) => id === 'space.base')!;
      assert.equal(base.modes.default.css, '4px');
      assert.deepEqual(base.modes.default.aliases, []);
      assert.deepEqual(base.references, []);
      assert.ok(base.referencedBy.includes('layout.gap'));
      const linked = cards.find(({ id }) => id === 'layout.gap')!;
      assert.deepEqual(linked.references, ['space.base']);
      assert.deepEqual(linked.modes.default.aliases, ['space.base']);
      assert.equal(existsSync(join(out, 'rules')), false);
      assert.equal(existsSync(join(out, 'llms-full.txt')), false);
      const search = JSON.parse(
        readFileSync(join(out, 'tokenbook-search/en.json'), 'utf8')
      ) as SearchIndex;
      assert.deepEqual(search.tokens.map(([id]) => id).sort(), [
        'layout.base',
        'layout.gap',
        'space.base',
        'space.gap',
      ]);
      const context = JSON.parse(readFileSync(join(out, 'tokens.json'), 'utf8')) as ContextJson;
      assert.deepEqual(
        context.tokens.map(({ id }) => id).sort(),
        search.tokens.map(([id]) => id).sort()
      );
      assert.deepEqual(context.tokens.find(({ id }) => id === 'layout.gap')?.values.default, {
        css: '4px',
        aliases: ['space.base'],
        value: px(4),
      });
    }
  );

  it(
    'manages tokens through the dev API and refreshes search and context',
    { timeout: 60_000 },
    async (t) => {
      const dir = await fixture({
        'tokenbook.config.json': {
          source: ['tokens*.json'],
          locale: 'en',
          locales: ['en'],
          context: { dir: 'exports', sync: false },
        },
        'tokens.json': { space: { $type: 'dimension', base: { $value: px(4) } } },
        'rules/index.md': 'Original overview rule.',
      });
      symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
      const origin = await startTokenbook(t, dir, 'dev');
      const path = '/tokenbook-api/files';
      const get = (url: string) =>
        fetch(`${origin}${url}`, { signal: AbortSignal.timeout(20_000) });
      const request = (body: Record<string, unknown>, headers: Record<string, string>) =>
        fetch(`${origin}${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(20_000),
        });
      const allowed = { origin, 'x-tokenbook-edit': '1' };
      const initial = await get(`${path}?token=space.base`);
      assert.equal(initial.status, 200);
      const opened = await initial.json();
      assert.equal(opened.sources[0].input.text, '4px');
      const write = (values: Record<string, string>, headers: Record<string, string>) =>
        request({ action: 'token', id: 'space.base', values, revision: opened.revision }, headers);
      const before = readFileSync(join(dir, 'tokens.json'), 'utf8');
      const values = { 'tokens.json': '8px' };
      assert.equal((await write(values, { origin })).status, 403);
      assert.equal(
        (await write(values, { ...allowed, origin: 'http://example.test' })).status,
        403
      );
      assert.equal(readFileSync(join(dir, 'tokens.json'), 'utf8'), before);
      assert.equal(existsSync(join(dir, 'exports')), false);

      const failed = await write({ 'tokens.json': '{space.missing}' }, allowed);
      assert.equal(failed.status, 400);
      assert.match((await failed.json()).error, /Unknown reference \{space\.missing\}/);
      assert.equal(readFileSync(join(dir, 'tokens.json'), 'utf8'), before);

      const saved = await write(values, allowed);
      assert.equal(saved.status, 200);
      assert.deepEqual(await saved.json(), {
        ok: true,
        id: 'space.base',
        contextSyncWarning: null,
      });
      assert.ok(existsSync(join(dir, 'exports/tokens.json')));
      const updated = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8'));
      assert.deepEqual(updated.space.base.$value, px(8));
      assert.equal((await write({ 'tokens.json': '12px' }, allowed)).status, 409);
      assert.equal(
        (
          await request(
            { action: 'token-delete', id: 'space.base', revision: opened.revision },
            allowed
          )
        ).status,
        409
      );
      assert.equal(
        (await request({ action: 'token-delete', id: 'space.base' }, allowed)).status,
        400
      );
      assert.deepEqual(JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')), updated);
      const { revision: baseRevision } = await (await get(`${path}?token=space.base`)).json();
      const index = await get('/tokenbook-search/en.json');
      assert.equal(index.status, 200);
      assert.deepEqual((await index.json()).tokens, [['space.base', 0, 'dimension', '8px', 1]]);
      const context = await get('/tokens.json');
      assert.equal(context.status, 200);
      assert.match(context.headers.get('content-type') ?? '', /^application\/json/);
      const exported = JSON.parse(
        readFileSync(join(dir, 'exports/tokens.json'), 'utf8')
      ) as ContextJson;
      assert.equal(exported.tokens[0].values.default.css, '8px');
      assert.deepEqual((await context.json()).tokens, exported.tokens);
      const log = join(dir, 'tokenbook-changes');
      const entries = readdirSync(log);
      assert.equal(entries.length, 1);
      assert.equal(
        JSON.parse(readFileSync(join(log, entries[0]), 'utf8')).changed[0].id,
        'space.base'
      );

      const options = await get(`${path}?token-create=1`);
      assert.deepEqual((await options.json()).files, [{ path: 'tokens.json', mode: null }]);
      const create = {
        action: 'token-create',
        id: 'space.gap',
        type: 'dimension',
        file: 'tokens.json',
        value: '{space.base}',
      };
      assert.equal((await request(create, { origin })).status, 403);
      const competing = await Promise.all([request(create, allowed), request(create, allowed)]);
      assert.deepEqual(competing.map((response) => response.status).sort(), [200, 400]);
      const duplicate = await competing.find((response) => response.status === 400)!.json();
      assert.match(duplicate.error, /Token already exists: space.gap/);
      assert.equal(duplicate.code, 'token-exists');
      assert.equal(
        (
          await request(
            { action: 'token-delete', id: 'space.base', revision: baseRevision },
            allowed
          )
        ).status,
        400
      );
      const { revision: gapRevision } = await (await get(`${path}?token=space.gap`)).json();
      const remove = { action: 'token-delete', id: 'space.gap', revision: gapRevision };
      assert.equal((await request(remove, { origin })).status, 403);
      assert.equal((await request(remove, allowed)).status, 200);
      assert.deepEqual((await (await get('/tokenbook-search/en.json')).json()).tokens, [
        ['space.base', 0, 'dimension', '8px', 1],
      ]);
      assert.deepEqual(
        JSON.parse(readFileSync(join(dir, 'exports/tokens.json'), 'utf8')).tokens,
        exported.tokens
      );
      const changes = readdirSync(log).map((file) =>
        JSON.parse(readFileSync(join(log, file), 'utf8'))
      );
      assert.deepEqual(
        changes.flatMap(({ added }) => added.map(({ id }: { id: string }) => id)),
        ['space.gap']
      );
      assert.deepEqual(
        changes.flatMap(({ removed }) => removed.map(({ id }: { id: string }) => id)),
        ['space.gap']
      );

      writeFileSync(
        join(dir, 'tokens-extra.json'),
        JSON.stringify({
          space: { $type: 'dimension', extra: { $value: px(32) } },
        })
      );
      const afterExternalCreate = (await (
        await get('/tokenbook-search/en.json')
      ).json()) as SearchIndex;
      assert.ok(
        afterExternalCreate.tokens.some(
          ([id, , , value]) => id === 'space.extra' && value === '32px'
        )
      );
      writeFileSync(
        join(dir, 'tokens-extra.json'),
        JSON.stringify({
          space: { $type: 'dimension', extra: { $value: px(64) } },
        })
      );
      const afterExternalEdit = (await (
        await get('/tokenbook-search/en.json')
      ).json()) as SearchIndex;
      assert.ok(
        afterExternalEdit.tokens.some(([id, , , value]) => id === 'space.extra' && value === '64px')
      );
      assert.equal(
        (await (await get('/tokens.json')).json()).rules.index,
        'Original overview rule.'
      );
      writeFileSync(join(dir, 'rules/index.md'), 'Updated overview rule.');
      assert.equal(
        (await (await get('/tokens.json')).json()).rules.index,
        'Updated overview rule.'
      );

      const contextCopy = join(dir, 'exports/tokens.json');
      const lastCopy = readFileSync(contextCopy, 'utf8');
      const failedSync = await request(
        { action: 'settings-patch', patch: { title: 'Saved with a warning', contextDir: '.' } },
        allowed
      );
      assert.equal(failedSync.status, 200);
      assert.match((await failedSync.json()).contextSyncWarning, /inside the config folder/);
      assert.equal(
        JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8')).title,
        'Saved with a warning'
      );
      assert.equal(readFileSync(contextCopy, 'utf8'), lastCopy);
      const recoveredSync = await request(
        { action: 'settings-patch', patch: { contextDir: 'exports' } },
        allowed
      );
      assert.deepEqual(await recoveredSync.json(), { ok: true, contextSyncWarning: null });
      const refreshed = JSON.parse(readFileSync(contextCopy, 'utf8')) as ContextJson;
      assert.equal(refreshed.rules.index, 'Updated overview rule.');
      assert.equal(
        refreshed.tokens.find(({ id }) => id === 'space.extra')?.values.default.css,
        '64px'
      );

      await t.test('updates copies in output without a context folder', async () => {
        const response = await request(
          { action: 'settings-patch', patch: { contextDir: '' } },
          allowed
        );
        assert.equal((await response.json()).contextSyncWarning, null);
        assert.ok(existsSync(join(dir, 'tokenbook-static/tokens.json')));
        const restored = await request({ action: 'context', dir: 'exports' }, allowed);
        assert.equal((await restored.json()).dir, 'exports');
      });

      await t.test('syncs context copies only when the import is saved', async () => {
        const input = {
          action: 'import',
          format: 'css',
          from: 'files',
          files: [{ name: 'theme.css', text: ':root { --space-imported: 12px; }' }],
          connect: true,
        };
        const beforeImport = readFileSync(contextCopy, 'utf8');
        const preview = await request({ ...input, write: false }, allowed);
        assert.equal(preview.status, 200);
        const plan = await preview.json();
        assert.equal(Object.hasOwn(plan, 'contextSyncWarning'), false);
        assert.equal(readFileSync(contextCopy, 'utf8'), beforeImport);

        const saved = await request({ ...input, write: true }, allowed);
        assert.equal(saved.status, 200);
        const imported = await saved.json();
        assert.equal(imported.connected?.source, true);
        assert.equal(imported.contextSyncWarning, null);
        const synced = JSON.parse(readFileSync(contextCopy, 'utf8')) as ContextJson;
        assert.equal(
          synced.tokens.find(({ id }) => id === 'space.imported')?.values.default.css,
          '12px'
        );
      });
    }
  );

  it('builds two site versions in parallel from the same directory', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locale: 'en',
        locales: ['en'],
        versions: [
          { name: 'latest', url: '/' },
          { name: '1.0.0', url: '/v1.0.0/' },
        ],
      },
      'tokens.json': { space: { $type: 'dimension', 1: { $value: px(4) } } },
    });
    const bin = join(process.cwd(), 'bin/tokenbook.mjs');
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const run = promisify(execFile);
    const builds = await Promise.allSettled([
      run(process.execPath, [bin, 'build', '--out', 'old', '--base-path', '/v1.0.0', '--no-mcp'], {
        cwd: dir,
      }),
      run(process.execPath, [bin, 'build', '--out', 'latest'], { cwd: dir }),
    ]);
    for (const build of builds) {
      assert.equal(
        build.status,
        'fulfilled',
        build.status === 'rejected' ? build.reason.stderr || build.reason.message : undefined
      );
    }
    const oldHtml = readFileSync(join(dir, 'old/tokens/index.html'), 'utf8');
    assert.match(oldHtml, /href="\/v1\.0\.0\/tokens\/#space"/);
    // Версия — пункт меню с поповером: в HTML кнопка с текущей версией.
    assert.match(oldHtml, /aria-label="Version: 1\.0\.0"/);
    const ai = readFileSync(join(dir, 'old/ai/index.html'), 'utf8');
    assert.match(ai, /\/v1\.0\.0\/llms\.txt/);
    assert.doesNotMatch(ai, /claude mcp add --transport http tokenbook/);
    assert.match(
      readFileSync(join(dir, 'latest/index.html'), 'utf8'),
      /aria-label="Version: latest"/
    );
    assert.deepEqual(readdirSync(join(dir, '.tokenbook', 'build')), []);
  });

  it('creates a starter project that passes check, without overwriting', async () => {
    const dir = await fixture({ '.gitignore': 'node_modules' });
    const bin = join(process.cwd(), 'bin/tokenbook.mjs');
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: 'utf8' });
    const init = run('init', '--github');
    assert.equal(init.status, 0, init.stderr || init.stdout);
    assert.ok(existsSync(join(dir, 'tokens/base.json')));
    assert.ok(existsSync(join(dir, 'rules/index.md')));
    const workflow = readFileSync(join(dir, '.github/workflows/tokenbook.yml'), 'utf8');
    assert.match(workflow, /actions\/upload-pages-artifact@v5\n/);
    assert.match(workflow, /actions\/deploy-pages@v5\n/);
    const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
    const install = `npm install --no-save --package-lock=false tokenbook@${version}`;
    assert.ok(workflow.includes(`${install}\n      - run: npm exec -- tokenbook check\n`));
    assert.ok(workflow.includes(`${install}\n      - run: npm exec -- tokenbook build --no-mcp\n`));
    assert.match(
      readFileSync(join(dir, 'tokenbook.config.json'), 'utf8'),
      /"basePath": "\/tokenbook-test-/
    );
    assert.equal(
      readFileSync(join(dir, '.gitignore'), 'utf8'),
      'node_modules\n.tokenbook/\ntokenbook-static/\n'
    );
    const check = run('check');
    assert.equal(check.status, 0, check.stderr || check.stdout);
    assert.match(check.stdout, /0 errors, 0 warnings/);
    assert.equal(run('init').status, 1);
  });

  for (const mode of ['--yes', '--terminal']) {
    it(`uses an existing base without starter dependencies during init ${mode}`, async () => {
      const base = JSON.stringify({ gap: { $type: 'dimension', $value: px(8) } });
      const dir = await fixture({
        'tokens/base.json': base,
        ...(mode === '--terminal' ? { 'rules/index.md': 'Use {gap}.' } : {}),
      });
      const bin = join(process.cwd(), 'bin/tokenbook.mjs');
      const init = spawnSync(process.execPath, [bin, 'init', mode], {
        cwd: dir,
        encoding: 'utf8',
        input: mode === '--terminal' ? '1\nn\nSite\n1\n#123456\ny\n1\ny\nn\ny\n' : '',
      });
      assert.equal(init.status, 0, init.stderr || init.stdout);
      assert.match(init.stdout, /skipped tokens\/base.json/);
      const check = spawnSync(process.execPath, [bin, 'check'], { cwd: dir, encoding: 'utf8' });
      assert.equal(check.status, 0, check.stderr || check.stdout);
      assert.match(check.stdout, /0 errors, 0 warnings/);
      const config = join(dir, 'tokenbook.config.json');
      const raw = JSON.parse(readFileSync(config, 'utf8'));
      for (const key of ['contrast', 'themes', 'themeSurface']) assert.ok(!(key in raw));
      assert.equal(readFileSync(join(dir, 'tokens/base.json'), 'utf8'), base);
      assert.deepEqual(readdirSync(join(dir, 'tokens')), ['base.json']);
      const rules = join(dir, 'rules/index.md');
      if (mode === '--terminal') {
        assert.equal(readFileSync(rules, 'utf8'), 'Use {gap}.');
        assert.match(readFileSync(join(dir, 'styles/tokens.css'), 'utf8'), /--gap: 8px/);
      } else assert.ok(!existsSync(rules));
      const model = await loadTokenbook(config);
      assert.equal(model.count, 1);
      assert.equal(modelTokens(model)[0].token.modes.default.css, '8px');
    });
  }

  it('walks through the init wizard and builds a working project', async () => {
    const dir = await fixture({});
    const bin = join(process.cwd(), 'bin/tokenbook.mjs');
    // Язык — русский, второй язык — да, название, стартовый набор, цвет, тёмная тема, CSS и Tailwind, ИИ выключен, без GitHub, создать.
    const answers = ['1', 'y', 'Мои токены', '1', '#e11d48', 'y', '1,2', 'n', 'n', 'y', ''].join(
      '\n'
    );
    const init = spawnSync(process.execPath, [bin, 'init', '--wizard'], {
      cwd: dir,
      input: `${answers}\n`,
      encoding: 'utf8',
    });
    assert.equal(init.status, 0, init.stderr || init.stdout);
    assert.match(init.stdout, /Шаг 7 из 7/);
    const config = JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8'));
    assert.equal(config.title, 'Мои токены');
    assert.deepEqual(config.locales, ['ru', 'en']);
    assert.deepEqual(Object.keys(config.themes), ['light', 'dark']);
    assert.equal(config.mcp, 'off');
    assert.deepEqual(
      config.generate.map((item: { format: string }) => item.format),
      ['css', 'tailwind']
    );
    // Файлы стилей собраны сразу, основной цвет попал в палитру.
    assert.match(readFileSync(join(dir, 'styles/tokens.css'), 'utf8'), /--color-action-default/);
    assert.match(readFileSync(join(dir, 'tokens/base.json'), 'utf8'), /"hex": "#e11d48"/);
    assert.ok(existsSync(join(dir, 'styles/theme.css')));
    const check = spawnSync(process.execPath, [bin, 'check'], { cwd: dir, encoding: 'utf8' });
    assert.equal(check.status, 0, check.stderr || check.stdout);
    // Отказ на последнем шаге: файлов нет, код 130.
    const empty = await fixture({});
    const stopped = spawnSync(process.execPath, [bin, 'init', '--wizard'], {
      cwd: empty,
      input: ['1', 'n', '', '1', '', 'y', '', 'y', 'n', 'n'].join('\n') + '\n',
      encoding: 'utf8',
    });
    assert.equal(stopped.status, 130);
    assert.ok(!existsSync(join(empty, 'tokenbook.config.json')));
  });

  it('reports token usage in code', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], locales: ['en'] },
      'tokens.json': {
        color: { $type: 'color', red: { $value: { colorSpace: 'srgb', components: [1, 0, 0] } } },
      },
      'src/a.css': '.a { color: var(--color-red); background: #ff0000; }',
    });
    const result = cli(
      'usage',
      join(dir, 'src'),
      '--config',
      join(dir, 'tokenbook.config.json'),
      '--json'
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.files, 1);
    assert.equal(report.used[0].id, 'color.red');
    assert.equal(report.hardcoded[0].token, 'color.red');
  });

  it('builds mixed typography groups and safely quotes CSS import paths', async () => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locales: ['en'],
        basePath: '/docs',
        css: ["./fonts/o'font.css"],
        themes: { light: ['themes/light.json'], dark: ['themes/dark.json'] },
      },
      "fonts/o'font.css": 'body { --review-font: 1; }',
      'themes/light.json': {},
      'themes/dark.json': {
        color: { night: { $value: { colorSpace: 'srgb', components: [0, 0, 0] } } },
      },
      'tokens.json': {
        color: { $type: 'color', white: { $value: { colorSpace: 'srgb', components: [1, 1, 1] } } },
        font: {
          body: {
            $type: 'typography',
            $value: {
              fontFamily: 'Inter',
              fontSize: px(16),
              fontWeight: 400,
              letterSpacing: px(0),
              lineHeight: 1.5,
            },
          },
          weight: { $type: 'fontWeight', $value: 600 },
        },
      },
    });
    const out = join(dir, 'site');
    const result = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--out', out);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const html = readFileSync(join(out, 'tokens/index.html'), 'utf8');
    assert.match(html, /href="\/docs\/tokens\/\?token=font\.body"/);
    assert.match(html, /href="\/docs\/tokens\/\?token=font\.weight"/);
    assert.match(html, /href="\/docs\/tokens\/\?token=color\.night"/);
    assert.ok(existsSync(join(out, 'tokens.json')));
  });

  it('builds the example into a static site', { timeout: 300_000 }, async () => {
    const out = join(await fixture({}), 'site');
    const result = cli('build', '--config', CONFIG, '--out', out);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const html = readFileSync(join(out, 'index.html'), 'utf8');
    assert.match(html, /pbstyles/);
    // Все токены — на одной странице, разделы — якоря; карточки — диалоги на ней, отдельных страниц нет.
    assert.ok(existsSync(join(out, 'tokens', 'index.html')));
    assert.ok(!existsSync(join(out, 'colors')));
    const section = readFileSync(join(out, 'tokens', 'index.html'), 'utf8');
    assert.match(section, /id="colors"/);
    assert.match(section, /href="\/tokens\/\?token=color\.primary\.300"/);
    // Файлы для ИИ — на отдельной странице: ссылки «открыть» и содержимое.
    const agents = readFileSync(join(out, 'ai', 'index.html'), 'utf8');
    assert.match(agents, /href="\/llms\.txt"/);
    assert.match(agents, /pbstyles — дизайн-токены/);
    assert.match(html, /href="\/ai\/"/);
    // Правила — своя страница; на обзоре — карточки «Правила» и «Контекст для ИИ», а не текст правил.
    const rules = readFileSync(join(out, 'rules', 'index.html'), 'utf8');
    assert.match(rules, /href="\/tokens\/#colors"/);
    assert.match(html, /href="\/rules\/"/);
    // «Помощь» — только в dev: страниц в сборке нет, ссылок на них тоже.
    assert.ok(!existsSync(join(out, 'help')));
    assert.ok(!existsSync(join(out, 'settings')));
    assert.ok(!existsSync(join(out, 'tokenbook-api')));
    assert.doesNotMatch(html, /href="\/help\//);
    const audit = readFileSync(join(out, 'audit', 'index.html'), 'utf8');
    assert.doesNotMatch(audit, /href="\/help\//);
    assert.match(audit, /id="check-apca"/);
    assert.match(audit, /data-tb-mode-item="light"/);
    assert.match(audit, /data-tb-mode-item="dark"/);
    assert.doesNotMatch(audit, /Показать остальные|<details\b/);
    // Код правки (режим dev) в статичный сайт не попадает: ни запросы к серверу правки, ни редакторы.
    const chunks = join(out, '_next', 'static', 'chunks');
    for (const name of readdirSync(chunks).filter((file) => file.endsWith('.js'))) {
      assert.doesNotMatch(
        readFileSync(join(chunks, name), 'utf8'),
        /x-tokenbook-edit|tokenbook-api|ai-chat|ai-select|AI_API_KEY/
      );
    }
    // Порядок меню: обзор, разделы, правила, для ИИ.
    const menu = [
      ...section.matchAll(/<a[^>]*href="(\/[^"]*)"[^>]*>(?:Обзор|Контекст для ИИ|Правила|Цвета)</g),
    ].map((match) => match[1]);
    assert.deepEqual(menu.slice(0, 4), ['/', '/tokens/#colors', '/rules/', '/ai/']);
    // Без шапки и подвала: логотип и настройки — в левой колонке, ссылки из конфига — на обзоре; вторая копия — на английском.
    assert.match(html, /href="https:\/\/github\.com\/prosazhin\/pbstyles"/);
    assert.doesNotMatch(section, /href="https:\/\/github\.com\/prosazhin\/pbstyles"/);
    // Язык и тема — в меню настроек (Popover рендерится по клику), рядом с поиском.
    assert.match(section, /aria-label="Тема: /);
    const en = readFileSync(join(out, 'en', 'tokens', 'index.html'), 'utf8');
    assert.match(en, /<title>Tokens — pbstyles<\/title>/);
    assert.match(en, /href="\/en\/tokens\/\?token=color\.primary\.300"/);
    assert.ok(existsSync(join(out, 'en', 'ai', 'index.html')));
    for (const page of ['getting-started', 'workflows', 'audit', 'css', 'changelog']) {
      assert.ok(existsSync(join(out, page, 'index.html')), page);
    }
    assert.match(section, /href="\/tokens\/\?token=component\.button\.fill"/);
    // Неизвестный адрес: 404.html в каркасе документации — с меню и ссылками, без активного пункта.
    const missing = readFileSync(join(out, '404.html'), 'utf8');
    assert.match(missing, /Страница не найдена/);
    assert.match(missing, /<meta name="robots" content="noindex"/);
    assert.match(missing, /href="\/tokens\/#colors"/);
    assert.doesNotMatch(missing, /aria-current="page"/);
    // 404 несёт тексты всех языков сайта: язык выбирается в браузере по адресу.
    assert.match(missing, /Page not found/);
    assert.match(missing, /<title>Страница не найдена — pbstyles<\/title>/);
    // Ссылки без предзагрузки: файлов сегментов рядом со страницами нет, переход берёт index.txt.
    assert.ok(existsSync(join(out, 'tokens', 'index.txt')));
    assert.deepEqual(
      readdirSync(join(out, 'tokens')).filter((file) => file.startsWith('__next.')),
      []
    );
    // В браузер не уходят словари: ни второй язык, ни правка.
    for (const name of readdirSync(chunks).filter((file) => file.endsWith('.js'))) {
      assert.doesNotMatch(
        readFileSync(join(chunks, name), 'utf8'),
        /Смысловые цвета|Semantic colors/
      );
    }
    for (const file of ['llms.txt', 'llms-full.txt', 'tokens.md', 'tokens.json', 'DESIGN.md']) {
      assert.ok(existsSync(join(out, file)), file);
    }
    assert.equal(JSON.parse(readFileSync(join(out, 'tokens.json'), 'utf8')).tokens.length, 293);
    // Выбор темы доступен с клавиатуры.
    assert.match(section, /Тёмная/);
    assert.match(section, /<button[^>]*aria-label="Темы: Светлая"[^>]*aria-haspopup="dialog"/);
    assert.match(section, /href="\/tokens\/#colors"/);
    // Ссылка из правила `color.text`: basePath нет, слэш перед `?token=`.
    assert.match(section, /href="\/tokens\/\?token=color\.success\.300"/);
  });
});

it(
  'keeps the tokens section title distinct from the help topic in the ribbon',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locale: 'en',
        sections: [{ id: 'tokens', title: 'Brand sizes', tokens: ['private'] }],
      },
      'tokens.json': { private: { gap: { $type: 'number', $value: 7 } } },
    });
    const build = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--no-mcp');
    assert.equal(build.status, 0, build.stderr || build.stdout);
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const published = readFileSync(join(dir, 'tokenbook-static/index.html'), 'utf8');
    const dev = await (await fetch(origin)).text();
    for (const html of [published, dev]) {
      const ribbon = html.match(/<nav[^>]*tb-ribbon[^>]*>(.*?)<\/nav>/s)?.[1] ?? '';
      assert.match(ribbon, /href="\/tokens\/#tokens"[^>]*>Brand sizes<\/a>/);
      if (html === dev) assert.match(ribbon, /href="\/help\/#tokens"[^>]*>Help · Tokens<\/a>/);
      else assert.doesNotMatch(ribbon, /Help ·/);
    }
  }
);
