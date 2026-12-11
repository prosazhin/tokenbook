import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { it } from 'node:test';
import { promisify } from 'node:util';
import type { ContextJson } from '../src/core/context.ts';
import type { TokenCardData } from '../src/ui/TokenDialog.tsx';
import { fixture, px } from './helpers.ts';

const run = promisify(execFile);

it('retries a rejected production model after the config is fixed', async () => {
  const dir = await fixture({ 'tokenbook.config.json': '{', 'tokens.json': {} });
  await run(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    return next(/^next\\/(navigation|link|dynamic)$/.test(specifier) ? specifier + '.js' : specifier, context);
  },
  load(url, context, next) {
    return url.endsWith('.css')
      ? { shortCircuit: true, source: '', format: 'module' }
      : next(url, context);
  },
});
const { createTokenbook } = await import('./dist/next/index.js');
const config = process.argv[1];
const app = createTokenbook({ config });
await assert.rejects(app.getModel(), /Invalid JSON/);
await writeFile(config, JSON.stringify({ source: ['tokens.json'] }));
const model = await app.getModel();
assert.equal(model.count, 0);
assert.equal(await app.getModel(), model);
const post = (body) => app.mcpRoute.POST(new Request('http://localhost/mcp', { method: 'POST', body }));
const ping = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
assert.equal((await post(new Uint8Array(1024 * 1024 + 1))).status, 413);
assert.deepEqual(await (await post(ping)).json(), { jsonrpc: '2.0', id: 1, result: {} });
`,
      join(dir, 'tokenbook.config.json'),
    ],
    { env: { ...process.env, NODE_ENV: 'production' } }
  );
});

it('versions card URLs when the model changes', async () => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'], locales: ['en'] },
    'tokens.json': { space: { $type: 'dimension', base: { $value: px(4) } } },
  });
  await run(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    return next(/^next\\/(navigation|link|dynamic)$/.test(specifier) ? specifier + '.js' : specifier, context);
  },
  load(url, context, next) {
    return url.endsWith('.css') ? { shortCircuit: true, source: '', format: 'module' } : next(url, context);
  },
});
const { createTokenbook } = await import('./dist/next/index.js');
const dir = process.argv[1];
const options = { config: join(dir, 'tokenbook.config.json'), cardUrl: '/cards' };
const app = createTokenbook(options);
const [oldParams] = await app.cardRoute.generateStaticParams();
assert.deepEqual(await createTokenbook(options).cardRoute.generateStaticParams(), [oldParams]);
const get = (app, params) => app.cardRoute.GET(new Request('http://localhost'), { params: Promise.resolve(params) });
assert.equal((await (await get(app, oldParams)).json()).tokens['space.base'].modes.default.css, '4px');
await writeFile(join(dir, 'tokens.json'), JSON.stringify({ space: { $type: 'dimension', base: { $value: { value: 8, unit: 'px' } } } }));
const updated = createTokenbook(options);
const [newParams] = await updated.cardRoute.generateStaticParams();
assert.notEqual(newParams.file, oldParams.file);
assert.equal((await get(updated, oldParams)).status, 404);
assert.equal((await (await get(updated, newParams)).json()).tokens['space.base'].modes.default.css, '8px');
`,
      dir,
    ],
    { env: { ...process.env, NODE_ENV: 'production' } }
  );
});

it(
  'packs the public entry points and mounts the packaged app in Next.js',
  { timeout: 90_000 },
  async () => {
    const root = process.cwd();
    // Под корнем сборки Turbopack: зависимости Next и React уже установлены в репозитории.
    const project = await fixture(
      {
        'package.json': { name: 'tokenbook-next-fixture', private: true, type: 'module' },
        'next.config.mjs': `export default {
  output: 'export',
  basePath: '/docs',
  trailingSlash: true,
  turbopack: { root: ${JSON.stringify(root)} },
};\n`,
        'tokenbook.config.json': {
          title: 'Mounted docs',
          source: ['tokens.json'],
          locale: 'en',
          locales: ['en'],
        },
        'tokens.json': { space: { $type: 'dimension', base: { $value: px(8) } } },
        'app/layout.jsx': `export default function RootLayout({ children }) {
  return <html lang="en"><body><header>Host application</header>{children}</body></html>;
}\n`,
        'app/system/tokenbook.js': `import { createTokenbook } from 'tokenbook/next';
export const tokenbook = createTokenbook({
  config: 'tokenbook.config.json',
  route: '/system',
  contextUrl: '/docs/system',
  cardUrl: '/docs/system/card-files',
  basePath: '/docs',
  trailingSlash: true,
});\n`,
        'app/system/[[...slug]]/page.jsx': `import { tokenbook } from '../tokenbook.js';
export const dynamicParams = false;
export const generateStaticParams = tokenbook.generateStaticParams;
export const generateMetadata = tokenbook.generateMetadata;
export default tokenbook.Page;\n`,
        'app/system/tokens.json/route.js': `import { tokenbook } from '../tokenbook.js';
export const dynamic = 'force-static';
export const GET = tokenbook.contextRoute('tokens.json');\n`,
        'app/system/card-files/[locale]/[file]/route.js': `import { tokenbook } from '../../../tokenbook.js';
export const dynamic = 'force-static';
export const dynamicParams = false;
export const GET = tokenbook.cardRoute.GET;
export const generateStaticParams = tokenbook.cardRoute.generateStaticParams;\n`,
      },
      resolve('.tokenbook')
    );
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const { stdout } = await run(
      npm,
      [
        'pack',
        '--ignore-scripts',
        '--json',
        '--pack-destination',
        project,
        '--cache',
        join(project, '.npm-cache'),
      ],
      { env: { ...process.env, SKIP_INSTALL_SIMPLE_GIT_HOOKS: '1' } }
    );
    const report = stdout.match(/^\[\s*\{[\s\S]*\]\s*$/m);
    assert.ok(report, stdout);
    const [{ filename, files }] = JSON.parse(report[0]) as [
      { filename: string; files: { path: string }[] },
    ];
    const paths = new Set(files.map(({ path }) => path));
    for (const path of [
      'LICENSE',
      'README.md',
      'README.ru.md',
      'bin/tokenbook.mjs',
      'bin/init-wizard.mjs',
      'dist/index.js',
      'dist/index.d.ts',
      'dist/next/index.js',
      'dist/next/index.d.ts',
      'dist/tokenbook.css',
    ]) {
      assert.ok(paths.has(path), `Missing from npm package: ${path}`);
    }
    for (const path of paths) {
      assert.match(path, /^(?:dist\/|bin\/|LICENSE$|README(?:\.ru)?\.md$|package\.json$)/);
    }
    const installed = join(project, 'node_modules/tokenbook');
    await mkdir(installed, { recursive: true });
    await run('tar', ['-xzf', join(project, filename), '--strip-components=1', '-C', installed]);

    const { stdout: cliVersion } = await run(
      process.execPath,
      [join(installed, 'bin/tokenbook.mjs'), '--version'],
      { cwd: project }
    );
    const { version } = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
    assert.equal(cliVersion.trim(), version);

    await run(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
import assert from 'node:assert/strict';
import { loadTokenbook, tokensJsonData } from 'tokenbook';
const { tokens } = tokensJsonData(await loadTokenbook('tokenbook.config.json'));
assert.equal(tokens[0].values.default.css, '8px');
`,
      ],
      { cwd: project }
    );
    await run(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'build'], {
      cwd: project,
      timeout: 70_000,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    });
    const html = await readFile(join(project, 'out/system/tokens/index.html'), 'utf8');
    assert.match(html, /<title>Tokens — Mounted docs<\/title>/);
    assert.match(html, /<header>Host application<\/header>/);
    assert.match(html, /href="\/docs\/system\/tokens\/\?token=space\.base"/);
    assert.match(html, /\/docs\/system\/card-files\/en/);
    const cardsDir = join(project, 'out/system/card-files/en');
    const [cardsFile] = await readdir(cardsDir);
    assert.match(cardsFile, /^0-([a-f0-9]{20})\.json$/);
    assert.ok(html.includes(cardsFile.slice(2, -5)));
    const cards = JSON.parse(await readFile(join(cardsDir, cardsFile), 'utf8')) as TokenCardData;
    assert.equal(cards.tokens['space.base'].modes.default.css, '8px');
    const chunks = join(project, 'out/_next/static/chunks');
    const css = await Promise.all(
      (await readdir(chunks))
        .filter((name) => name.endsWith('.css'))
        .map((name) => readFile(join(chunks, name), 'utf8'))
    );
    assert.match(css.join(''), /\.tb\\:/);
    const context = JSON.parse(
      await readFile(join(project, 'out/system/tokens.json'), 'utf8')
    ) as ContextJson;
    assert.match(context.sections[0].url, /^\/docs\/system\/tokens\/#/);
    assert.equal(context.tokens[0].values.default.css, '8px');
  }
);
