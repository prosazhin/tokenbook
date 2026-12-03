import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { it } from 'node:test';
import { promisify } from 'node:util';
import type { ContextJson } from '../src/core/context.ts';
import { fixture, px } from './helpers.ts';

const run = promisify(execFile);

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
