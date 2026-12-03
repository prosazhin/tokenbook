import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { promisify } from 'node:util';
import type { ContextJson } from '../src/core/context.ts';
import type { SearchIndex } from '../src/core/search.ts';
import { cli, fixture, px, startTokenbook } from './helpers.ts';

const CONFIG = 'examples/pbstyles/tokenbook.config.json';

describe('cli', () => {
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
  });

  it('audits tokens and exits with 1 on WCAG failures', () => {
    const result = cli('audit', '--config', CONFIG);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /✖ Text contrast/);
    assert.match(result.stdout, /\d+ failing, \d+ to review · \d+ checks/);
    const json = JSON.parse(cli('audit', '--json', '--config', CONFIG).stdout);
    assert.equal(json.failing, true);
    assert.ok(json.nonText.items.length > 0);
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
      const readToken = async (path: string) => {
        const response = await post(on, path);
        assert.equal(response.status, 200, path);
        const { id, result } = await response.json();
        assert.equal(id, 1);
        assert.equal(result.isError, undefined);
        return JSON.parse(result.content[0].text);
      };
      assert.equal((await readToken('/docs/mcp')).values.default.css, '4px');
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
          space: { $type: 'dimension', base: { $value: px(4) }, gap: { $ref: '#/space/base' } },
          layout: { $extends: '{space}' },
          private: { $type: 'dimension', gap: { $value: px(77) } },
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
          source: ['tokens.json'],
          locale: 'en',
          locales: ['en'],
          context: { dir: 'exports', sync: true },
        },
        'tokens.json': { space: { $type: 'dimension', base: { $value: px(4) } } },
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
      assert.deepEqual(await saved.json(), { ok: true, id: 'space.base' });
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
      assert.deepEqual((await index.json()).tokens, [['space.base', 0, 'dimension', '8px']]);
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
      assert.match(
        (await competing.find((response) => response.status === 400)!.json()).error,
        /Token already exists: space.gap/
      );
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
        ['space.base', 0, 'dimension', '8px'],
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
    assert.doesNotMatch(readFileSync(join(out, 'audit', 'index.html'), 'utf8'), /href="\/help\//);
    // Код правки (режим dev) в статичный сайт не попадает: ни запросы к серверу правки, ни редакторы.
    const chunks = join(out, '_next', 'static', 'chunks');
    for (const name of readdirSync(chunks).filter((file) => file.endsWith('.js'))) {
      assert.doesNotMatch(
        readFileSync(join(chunks, name), 'utf8'),
        /x-tokenbook-edit|tokenbook-api/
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
    assert.match(section, /aria-label="Темы"[^>]*role="combobox"/);
    assert.match(section, /href="\/tokens\/#colors"/);
    // Ссылка из правила `color.text`: basePath нет, слэш перед `?token=`.
    assert.match(section, /href="\/tokens\/\?token=color\.success\.300"/);
  });
});
