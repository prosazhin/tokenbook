import { it, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { writeFile, readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import {
  AppRouterContext,
  type AppRouterInstance,
} from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { fixture, px } from './helpers.ts';
import { createEditRoute } from '../src/next/edit-route.ts';
import { createModelReader } from '../src/next/model.ts';

// Подключаем собранную точку входа без запуска HTTP-сервера Next.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(
      /^next\/(navigation|link|dynamic)$/.test(specifier) ? specifier + '.js' : specifier,
      context
    );
  },
  load(url, context, next) {
    return url.endsWith('.css')
      ? { shortCircuit: true, source: '', format: 'module' }
      : next(url, context);
  },
});
const { createTokenbook } = (await import(
  new URL('../dist/next/index.js', import.meta.url).href
)) as typeof import('../src/next/index.tsx');
hooks.deregister();
const original = process.env;
process.env = { ...original, NODE_ENV: 'production' };
delete process.env.TOKENBOOK_MCP;
after(() => {
  process.env = original;
});
const config = 'tokenbook.config.json';
const files = {
  [config]: {
    title: 'Studio',
    locale: 'en',
    locales: ['en', 'ru'],
    source: ['tokens.json'],
    mcp: 'public',
  },
  'tokens.json': { space: { $type: 'dimension', sm: { $value: px(4) }, md: { $value: px(8) } } },
};

it('handles MCP preflight, exact byte limits, split UTF-8, cancellation failure and broken request streams', async () => {
  const cwd = await fixture(files);
  const { mcpRoute } = createTokenbook({ cwd, config });
  const cors = (response: Response, status: number) => {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.equal(response.headers.get('access-control-allow-methods'), 'POST, OPTIONS');
    assert.match(
      response.headers.get('access-control-allow-headers') ?? '',
      /mcp-protocol-version/
    );
  };
  const options = await mcpRoute.OPTIONS();
  cors(options, 204);
  assert.equal(options.body, null);
  const post = (body: BodyInit | null) =>
    mcpRoute.POST(
      new Request('http://localhost/mcp', { method: 'POST', body, duplex: 'half' } as RequestInit)
    );
  const text = JSON.stringify({ jsonrpc: '2.0', id: 'запрос', method: 'ping' });
  const bytes = new TextEncoder().encode(text);
  const limit = 1024 * 1024;
  const split = bytes.findIndex((x) => x > 127) + 1;
  const exact = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, split));
      controller.enqueue(bytes.slice(split));
      controller.enqueue(new Uint8Array(limit - bytes.length).fill(32));
      controller.close();
    },
  });
  const success = await post(exact);
  cors(success, 200);
  assert.equal((await success.json()).id, 'запрос');
  assert.equal(exact.locked, false);
  let cancelled = false;
  const oversized = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.enqueue(new Uint8Array(limit - bytes.length + 1));
    },
    cancel() {
      cancelled = true;
      throw new Error('disconnected');
    },
  });
  cors(await post(oversized), 413);
  assert.equal(cancelled, true);
  assert.equal(oversized.locked, false);
  const broken = new ReadableStream({
    pull(controller) {
      controller.error(new Error('private details'));
    },
  });
  for (const body of [null, '{', broken]) {
    const failure = await post(body);
    cors(failure, 400);
    assert.deepEqual(await failure.json(), {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' },
    });
  }
  assert.equal(broken.locked, false);
  const notification = await post('{"method":"notifications/initialized"}');
  cors(notification, 202);
  assert.equal(notification.body, null);
  const locked = new Request('http://localhost/mcp', { method: 'POST', body: text });
  const reader = locked.body!.getReader();
  try {
    cors(await mcpRoute.POST(locked), 400);
    assert.equal(locked.body!.locked, true);
  } finally {
    reader.releaseLock();
  }
});

it('keeps production editing and private documents closed and never consumes a disabled MCP request', async () => {
  const cwd = await fixture({
    ...files,
    [config]: {
      ...files[config],
      mcp: 'off',
      publish: { agents: false, audit: false, css: false, changelog: false },
    },
  });
  const app = createTokenbook({ config, cwd, edit: true });
  const request = new Request('http://localhost/mcp', { method: 'POST', body: '{}' });
  const response = await app.mcpRoute.POST(request);
  assert.equal(response.status, 404);
  assert.equal(response.body, null);
  assert.equal(request.bodyUsed, false);
  assert.equal(response.headers.has('access-control-allow-origin'), false);
  assert.equal((await app.editRoute.POST(request)).status, 404);
  assert.equal((await app.editRoute.GET(new Request('http://localhost/'))).status, 404);
  assert.equal((await app.contextRoute('tokens.json')()).status, 404);
  assert.deepEqual((await app.generateStaticParams()).map((p) => p.slug.join('/')).sort(), [
    '',
    'ru',
    'ru/tokens',
    'tokens',
  ]);
});

it('serves localized search and versioned cards, rejects wrong locales and exposes only enabled context formats', async () => {
  const cwd = await fixture({
    ...files,
    [config]: {
      ...files[config],
      publish: { changelog: false },
      context: { files: { 'tokens.md': false } },
    },
  });
  const app = createTokenbook({ config, cwd, route: '/system', basePath: '/docs' });
  const req = new Request('http://localhost/');
  assert.deepEqual(await app.searchRoute.generateStaticParams(), [
    { file: 'en.json' },
    { file: 'ru.json' },
  ]);
  for (const file of ['ru.json', 'en.json', 'de.json']) {
    const response = await app.searchRoute.GET(req, { params: Promise.resolve({ file }) });
    if (file === 'de.json') {
      assert.equal(response.status, 404);
      continue;
    }
    assert.match(response.headers.get('content-type') ?? '', /application\/json/);
    assert.equal((await response.json()).tokens[0][0], 'space.sm');
  }
  const params = await app.cardRoute.generateStaticParams();
  const card = (locale: string, file: string) =>
    app.cardRoute.GET(req, { params: Promise.resolve({ locale, file }) });
  for (const { locale, file } of params) {
    const result = await (await card(locale, file)).json();
    assert.equal(result.tokens['space.md'].modes.default.css, '8px');
    assert.equal((await card(locale, file)).status, 200);
    assert.equal((await card('de', file)).status, 404);
    assert.equal((await card(locale, '0' + file)).status, 404);
    assert.equal((await card(locale, file.replace(/^0-/, '99-'))).status, 404);
  }
  assert.equal((await app.contextRoute('tokens.md')()).status, 404);
  const json = await app.contextRoute('tokens.json')();
  assert.equal(json.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(json.headers.has('x-tokenbook-revision'), false);
  assert.match(await json.text(), /space.sm/);
  const meta = await app.generateMetadata({ params: Promise.resolve({ slug: ['ru', 'tokens'] }) });
  assert.match(String(meta.title), /Токены.*Studio/);
  assert.deepEqual(await app.notFoundMetadata(), { robots: { index: false } });
  const { variants } = (await app.NotFound()).props as {
    variants: { route: string; documentTitle: string }[];
  };
  assert.deepEqual(
    variants.map((v) => v.documentTitle),
    ['Page not found — Studio', 'Страница не найдена — Studio']
  );
  assert.deepEqual(
    variants.map((v) => v.route),
    ['/system', '/system/ru']
  );
});

it('separates editor model and code revisions across missing and changed files and recovers after invalid JSON', async () => {
  const cwd = await fixture({
    ...files,
    [config]: {
      ...files[config],
      usage: ['src', 'app.css', 'absent'],
      brand: { logo: 'brand.svg', logoDark: 'https://assets.invalid/brand.svg' },
      translations: { xx: 'xx.json' },
    },
    'src/a.css': 'a{}',
    'app.css': 'body{}',
    'xx.json': {},
  });
  const opts = { config, cwd };
  const reader = createModelReader(opts, { edit: true, development: true });
  const route = createEditRoute(opts, true, reader);
  const get = (query: string, marked = true) =>
    route.GET(
      new Request('http://localhost/files?' + query, {
        headers: { host: 'localhost', ...(marked ? { 'x-tokenbook-edit': '1' } : {}) },
      })
    );
  assert.equal((await get('revision', false)).status, 403);
  assert.equal((await get('impact=HEAD', false)).status, 403);
  assert.equal((await get('impact=HEAD..other')).status, 400);
  assert.deepEqual(await (await get('impact=HEAD')).json(), { error: 'git' });
  const first = await get('revision&git&base=../other');
  assert.equal(first.headers.get('cache-control'), 'no-store');
  const state = await first.json();
  assert.equal(state.head, null);
  assert.match(state.revision, /^[0-9a-f]{64}$/);
  assert.match(state.usageRevision, /^[0-9a-f]{64}$/);
  const model = await reader.getModel();
  assert.equal(await reader.getUsage(model), null);
  await writeFile(join(cwd, 'src/a.css'), '.x{margin:var(--space-sm)}');
  const updated = await (await get('revision&git&base=missing')).json();
  assert.notEqual(updated.usageRevision, state.usageRevision);
  assert.equal(updated.revision, state.revision);
  await writeFile(join(cwd, 'xx.json'), '{"extra":"new"}');
  const changed = await (await get('revision')).json();
  assert.notEqual(changed.revision, state.revision);
  await writeFile(join(cwd, 'tokens.json'), '{');
  const pending = await get('revision');
  assert.deepEqual(await pending.json(), { pending: true });
  assert.equal(pending.headers.get('cache-control'), 'no-store');
  assert.equal((await get('token=space.sm')).status, 503);
  await writeFile(join(cwd, 'tokens.json'), JSON.stringify(files['tokens.json']));
  assert.equal((await get('token=space.sm')).status, 200);
  assert.equal((await get('token=missing')).status, 404);
  assert.equal((await get('unknown')).status, 400);
  assert.equal((await get('translation=xx')).status, 200);
});

it('does not write on rejected or stale edits and invalidates caches after a successful retry', async () => {
  const cwd = await fixture(files);
  const opts = { config, cwd };
  const reader = createModelReader(opts, { edit: true, development: true });
  const route = createEditRoute(opts, true, reader);
  const post = (data: object, origin = 'http://localhost', host = 'localhost') =>
    route.POST(
      new Request('http://localhost/files', {
        method: 'POST',
        headers: { host, origin, 'x-tokenbook-edit': '1' },
        body: JSON.stringify(data),
      })
    );
  const model = await reader.getModel();
  const update = {
    action: 'token-create',
    id: 'space.lg',
    file: 'tokens.json',
    type: 'dimension',
    value: '16px',
    description: 'Large',
  };
  assert.equal((await post(update, 'http://other.invalid')).status, 403);
  assert.equal((await post(update, 'http://other.invalid', 'other.invalid')).status, 403);
  for (const body of [
    { action: 'invalid' },
    { action: 'settings' },
    { action: 'generate', items: {} },
    { action: 'rule', key: 'index', content: 'new', expected: { exists: false } },
    {
      action: 'rule',
      key: 'index',
      content: 'new',
      expected: { exists: false, file: 'rules/index.md' },
    },
  ]) {
    assert.equal((await post(body)).status, 400);
  }
  assert.equal((await post({ action: 'token', id: 'missing', revision: 'old' })).status, 409);
  assert.equal(
    await readFile(join(cwd, 'tokens.json'), 'utf8'),
    JSON.stringify(files['tokens.json'])
  );
  assert.equal(await reader.getModel(), model);
  const [first, repeat] = await Promise.all([post(update), post(update)]);
  assert.equal(first.status, 200);
  assert.equal(repeat.status, 400);
  assert.equal((await repeat.json()).code, 'token-exists');
  assert.equal((await reader.getModel()).count, 3);
  assert.deepEqual(JSON.parse(await readFile(join(cwd, 'tokens.json'), 'utf8')).space.lg, {
    $type: 'dimension',
    $value: px(16),
    $description: 'Large',
  });
});

it('serves revision headers in development and keeps editor-only metadata out of production', async () => {
  const cwd = await fixture({
    ...files,
    [config]: { ...files[config], publish: { agents: false } },
  });
  process.env = { ...process.env, NODE_ENV: 'development' };
  try {
    const app = createTokenbook({ config, cwd, edit: true });
    const revision = (await app.getModel()).devRevision;
    assert.ok(revision);
    const context = await app.contextRoute('llms.txt')();
    assert.equal(context.status, 200);
    assert.equal(context.headers.get('x-tokenbook-revision'), revision);
    assert.equal(context.headers.get('cache-control'), 'no-store');
    const result = await app.mcpRoute.POST(
      new Request('http://localhost/mcp', { method: 'POST', body: '{"id":1,"method":"ping"}' })
    );
    assert.equal(result.headers.get('x-tokenbook-revision'), revision);
    const pages = (await app.generateStaticParams()).map((p) => p.slug.join('/'));
    for (const slug of ['help', 'settings', 'welcome', 'ru/settings', 'ru/help', 'ru/welcome']) {
      assert.ok(pages.includes(slug), slug);
      const meta = await app.generateMetadata({
        params: Promise.resolve({ slug: slug.split('/') }),
      });
      assert.match(String(meta.title), /.+ — Studio/);
    }
  } finally {
    process.env = { ...process.env, NODE_ENV: 'production' };
  }
});

it('renders the public pbstyles catalog, audit and two-theme history and serves matching cards', async () => {
  process.env.TOKENBOOK_BUILD = '1';
  const app = createTokenbook({
    config: 'examples/pbstyles/tokenbook.config.json',
    route: '/docs',
  });
  const render = async (slug: string) => {
    const page = await app.Page({ params: Promise.resolve({ slug: [slug] }) });
    // На сервере Next предоставляет контексты навигации. Переходов при рендере нет.
    const tree = createElement(
      AppRouterContext.Provider,
      { value: {} as AppRouterInstance },
      createElement(SearchParamsContext.Provider, { value: new URLSearchParams() }, page)
    );
    const stream = await renderToReadableStream(tree);
    const html = await new Response(stream).text();
    const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1];
    assert.ok(main, slug);
    return { html: main, text: main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') };
  };
  const catalog = await render('tokens');
  const model = await app.getModel();
  assert.deepEqual(
    [...catalog.html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]),
    model.sections.map((s) => s.id)
  );
  assert.match(catalog.text, /8px --size-8/);
  assert.match(catalog.text, /h32 700 32 125% --font-h32-/);
  assert.match(catalog.text, /fill Светлая : #2563eb Тёмная : #60a5fa --component-button-fill/);
  assert.match(catalog.html, /href="\/docs\/tokens\?token=component\.button\.fill"/);
  const audit = await render('audit');
  assert.match(audit.text, /color\.text\.contrast \/ color\.primary\.300 .*?5\.17:1 AA/);
  assert.match(audit.text, /src\/button\.css : 7 8px есть токен : size\.8/);
  const history = await render('changelog');
  assert.match(
    history.text,
    /Добавлено .*?motion\.transition\.fade .*?Удалено .*?motion\.transition\.instant/
  );
  assert.match(
    history.text,
    /component\.button\.fill Светлая #bfdbfe \{color\.primary\.200\} #2563eb \{color\.primary\.300\}/
  );
  assert.match(
    history.text,
    /component\.button\.fill Тёмная #1e40af \{color\.primary\.200\} #60a5fa \{color\.primary\.300\}/
  );
  const context = await (await app.contextRoute('tokens.json')()).json();
  const ids = new Set<string>();
  for (const params of await app.cardRoute.generateStaticParams()) {
    if (params.locale !== 'ru') continue;
    const response = await app.cardRoute.GET(new Request('http://localhost/'), {
      params: Promise.resolve(params),
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    for (const id of Object.keys(data.tokens)) {
      assert.ok(!ids.has(id), id);
      ids.add(id);
      const token = data.tokens[id];
      assert.deepEqual(Object.keys(token.modes), ['light', 'dark'], id);
      for (const mode of model.modes) assert.ok(token.modes[mode].css, id);
      if (id === 'component.button.fill') {
        assert.deepEqual(token.references, ['color.primary.300']);
        assert.deepEqual(token.referencedBy, ['component.button.legacyFill']);
        assert.deepEqual(
          data.context.history[id][0].changes.map(
            (change: { mode: string; after: { css: string } }) => [change.mode, change.after.css]
          ),
          [
            ['light', token.modes.light.css],
            ['dark', token.modes.dark.css],
          ]
        );
      }
    }
  }
  assert.ok(ids.has('component.button.fill'));
  assert.equal(ids.size, model.count);
  assert.deepEqual(ids, new Set(context.tokens.map((token: { id: string }) => token.id)));
});
