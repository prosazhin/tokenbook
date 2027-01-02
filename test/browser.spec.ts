import { createServer } from 'node:http';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { chromium } from 'playwright';
import { initFiles } from '../src/core/init.ts';
import { startOnboarding } from '../src/core/onboarding.ts';
import { cli, fixture, px, startTokenbook } from './helpers.ts';

it(
  'shows a context sync warning after a successful settings save',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Context sync',
        source: ['tokens.json'],
        locale: 'en',
        locales: ['en'],
        context: { dir: '.' },
      },
      'tokens.json': { gap: { $type: 'number', $value: 4 } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());

    const page = await browser.newPage();
    const pageErrors: Error[] = [];
    page.on('pageerror', (error) => pageErrors.push(error));
    await page.goto(`${origin}/settings/#bad%`);
    await page.locator('dialog[aria-label="Search"]').first().waitFor({ state: 'attached' });
    const title = page.getByRole('textbox', { name: 'Title', exact: true });
    await title.fill('Saved title');
    assert.equal(await page.getByLabel('Language name', { exact: true }).count(), 0);
    const uploads = page.locator('input[type=file][accept*=".svg"]');
    const logo = {
      name: 'mark.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>'),
    };
    const pending = Promise.withResolvers<void>();
    let started = 0;
    await page.route('**/tokenbook-api/files**', async (route) => {
      const request = route.request();
      if (request.method() === 'POST' && request.postDataJSON().action === 'logo') {
        if (++started === 2) pending.resolve();
        await pending.promise;
      }
      await route.continue();
    });
    await Promise.all([uploads.nth(0).setInputFiles(logo), uploads.nth(1).setInputFiles(logo)]);
    await page.getByText('tokenbook-logo.svg', { exact: true }).waitFor();
    await page.getByText('tokenbook-logo-dark.svg', { exact: true }).waitFor();
    const settingsPath = join(dir, 'tokenbook.config.json');
    writeFileSync(
      settingsPath,
      JSON.stringify({
        ...JSON.parse(readFileSync(settingsPath, 'utf8')),
        brand: { name: 'Updated outside Tokenbook' },
      })
    );
    await page.locator('summary', { hasText: 'Compare with file' }).click({ timeout: 15000 });
    await page.getByRole('button', { name: 'Continue with my edits' }).click();
    assert.equal(await title.inputValue(), 'Saved title');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const warning = page
      .getByRole('status')
      .filter({ hasText: 'Context copies could not be updated' });
    await warning.waitFor();
    assert.match(await warning.innerText(), /inside the config folder/);
    assert.equal(
      JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8')).title,
      'Saved title'
    );
    const savedBrand = JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8')).brand;
    assert.equal(savedBrand.name, 'Updated outside Tokenbook');
    assert.equal(savedBrand.logo, 'tokenbook-logo.svg');
    assert.equal(savedBrand.logoDark, 'tokenbook-logo-dark.svg');
    await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
    await warning.waitFor({ state: 'hidden' });
    assert.deepEqual(pageErrors, []);
    await page.unroute('**/tokenbook-api/files**');
    // Дождаться обработки якоря клиентом до ввода в управляемое поле.
    await page.goto(`${origin}/ai/#tasks`);
    await page.locator('[role="tabpanel"]#mcp').waitFor();
    assert.equal(await page.locator('[data-page-tab]').count(), 2);
    const task = page.locator('#mcp #tasks details').first();
    await task.locator('summary').click();
    await task.locator('code').waitFor();
    await page.getByRole('tab').first().click();
    const folder = page.getByRole('textbox', { name: 'Folder for the copies' });
    await folder.fill('unsaved');
    const config = join(dir, 'tokenbook.config.json');
    writeFileSync(
      config,
      JSON.stringify({
        ...JSON.parse(readFileSync(config, 'utf8')),
        title: 'External change',
        brand: { ...savedBrand, name: 'External change' },
      })
    );
    await page
      .getByText('External change', { exact: true })
      .first()
      .waitFor({ state: 'attached', timeout: 8000 });
    assert.equal(await folder.inputValue(), 'unsaved');
    await folder.fill('copies');
    await page.getByRole('button', { name: 'Update copies', exact: true }).click();
    const result = page.getByRole('status').filter({ hasText: 'copies/tokens.json' });
    await result.waitFor();
    // Новое имя в меню подтверждает, что серверные данные уже применились в браузере.
    const updated = JSON.parse(readFileSync(config, 'utf8'));
    assert.equal(updated.context.dir, 'copies');
    updated.brand.name = 'Copies saved';
    writeFileSync(config, JSON.stringify(updated));
    await page
      .getByText('Copies saved', { exact: true })
      .first()
      .waitFor({ state: 'attached', timeout: 8000 });
    assert.equal(await result.isVisible(), true);
    assert.equal(await folder.inputValue(), 'copies');
    const copies = join(dir, 'copies/tokens.json');
    const contents = readFileSync(copies, 'utf8');
    assert.equal(
      JSON.parse(contents).tokens.find((token: { id: string }) => token.id === 'gap').values.default
        .value,
      4
    );
    const before = readFileSync(config, 'utf8');
    await folder.fill('tokens.json');
    await page.getByRole('button', { name: 'Update copies', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'ENOTDIR' }).waitFor();
    assert.equal(readFileSync(config, 'utf8'), before);
    await folder.fill('../outside');
    await result.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Update copies', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'inside the config folder' }).waitFor();
    assert.equal(await result.count(), 0);
    assert.equal(readFileSync(copies, 'utf8'), contents);
    await folder.fill('draft');
    updated.context.dir = 'external';
    writeFileSync(config, JSON.stringify(updated));
    await page.locator('summary', { hasText: 'Compare with file' }).click({ timeout: 8000 });
    assert.equal(await folder.inputValue(), 'draft');
    const update = page.getByRole('button', { name: 'Update copies', exact: true });
    assert.ok(await update.isDisabled());
    await page.getByRole('button', { name: 'Replace draft with file version' }).click();
    assert.equal(await folder.inputValue(), 'external');
    assert.ok(await update.isEnabled());
    assert.equal(existsSync(join(dir, 'draft')), false);
  }
);

it('uses search and token cards in the published site', { timeout: 90_000 }, async (t) => {
  const dir = await fixture({
    'tokenbook.config.json': {
      title: 'Browser test',
      source: ['tokens.json'],
      locale: 'en',
      locales: ['en', 'ru'],
      basePath: '/docs',
    },
    'tokens.json': {
      space: {
        $type: 'dimension',
        small: { $value: px(4) },
        medium: { $value: px(8) },
        large: { $value: px(16) },
      },
    },
  });
  const build = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--no-mcp');
  assert.equal(build.status, 0, build.stderr || build.stdout);
  assert.deepEqual(globSync('**/button-*.webp', { cwd: join(dir, 'tokenbook-static') }), []);
  const origin = await startTokenbook(t, dir, 'start', '--host', '127.0.0.1', '--no-mcp');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());

  await t.test('retries search in the open dialog without losing the query', async () => {
    for (const ru of [false, true]) {
      const page = await browser.newPage({ viewport: { width: ru ? 375 : 1280, height: 800 } });
      try {
        let requests = 0;
        await page.route('**/tokenbook-search/**', (route) =>
          ++requests === 1 ? route.fulfill({ status: 503 }) : route.continue()
        );
        await page.goto(`${origin}/docs/${ru ? 'ru/' : ''}tokens/`);
        const name = ru ? 'Поиск' : 'Search';
        await page.locator(`dialog[aria-label="${name}"]`).first().waitFor({ state: 'attached' });
        await page.keyboard.press('/');
        const search = page.getByRole('dialog', { name });
        const field = search.getByRole('combobox');
        await field.fill('space');
        await search.getByRole('alert').waitFor({ timeout: 5000 });
        assert.equal(await search.getByText(ru ? 'Ничего не найдено' : 'Nothing found').count(), 0);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        assert.equal(await field.inputValue(), '');
        assert.equal(await field.evaluate((input) => document.activeElement === input), true);
        await field.fill('space.medium');
        assert.equal(requests, 1);
        if (ru) await page.keyboard.press('Enter');
        else await search.getByRole('button', { name: 'Retry' }).click();
        await search.getByRole('option', { selected: true }).waitFor();
        assert.equal(requests, 2);
        assert.equal(await field.inputValue(), 'space.medium');
        assert.equal(await field.evaluate((input) => document.activeElement === input), true);
        await page.keyboard.press('Enter');
        await page
          .locator('dialog#tb-token')
          .getByRole('heading', { name: 'space.medium' })
          .waitFor();
      } finally {
        await page.close();
      }
    }
  });

  await t.test('focuses search and opens the result selected with the keyboard', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await page.goto(`${origin}/docs/`);
      await page.locator('dialog[aria-label="Search"]').first().waitFor({ state: 'attached' });
      await page.keyboard.press('/');
      const search = page.getByRole('dialog', { name: 'Search' });
      const field = search.getByRole('combobox');
      await field.waitFor();
      await page.waitForFunction(() => document.activeElement?.matches('input[role="combobox"]'));
      assert.equal(await field.inputValue(), '');

      const selected = search.getByRole('option', { selected: true });
      const clear = search.getByRole('button', { name: 'Clear search' });
      const initialUrl = page.url();
      for (const key of ['Enter', 'Space']) {
        await page.keyboard.type('space');
        await selected.waitFor();
        await page.keyboard.press('Tab');
        assert.equal(await clear.evaluate((button) => document.activeElement === button), true);
        await page.keyboard.press(key);
        assert.equal(await search.isVisible(), true);
        assert.equal(await field.inputValue(), '');
        assert.equal(await field.evaluate((input) => document.activeElement === input), true);
        assert.equal(page.url(), initialUrl);
      }
      await field.fill('5px');
      await selected.getByText('space.small', { exact: true }).waitFor();
      assert.match(await selected.innerText(), /4px \(−1px\)/);
      await field.fill('0.5rem');
      await selected.getByText('space.medium', { exact: true }).waitFor();
      assert.equal(await search.getByRole('option').count(), 1);
      await field.fill('space');
      await search.getByRole('option').nth(2).waitFor();
      const first = await selected.getAttribute('id');
      assert.ok(first);
      await page.keyboard.press('ArrowDown');
      await page.waitForFunction(
        (id) =>
          document.querySelector('dialog[open] [role="option"][aria-selected="true"]')?.id !== id,
        first
      );
      const second = await selected.getAttribute('id');
      assert.ok(second && second !== first);
      const text = await selected.innerText();
      await page.keyboard.press('Enter');

      await page.waitForURL(
        (url) => url.pathname === '/docs/tokens/' && url.searchParams.has('token')
      );
      const id = new URL(page.url()).searchParams.get('token')!;
      assert.ok(text.includes(id), text);
      await page
        .locator('dialog#tb-token')
        .getByRole('heading', { name: id, exact: true })
        .waitFor();
      await page
        .locator('dialog#tb-token')
        .getByText(/^(4|8|16)px$/)
        .first()
        .waitFor();
    } finally {
      await page.close();
    }
  });

  await t.test('navigates and closes a localized deep link on mobile', async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      const url = `${origin}/docs/ru/tokens/`;
      await page.goto(`${url}?from=browser&token=space.medium#space`);
      const card = page.locator('dialog#tb-token');
      await card.getByRole('heading', { name: 'space.medium', exact: true }).waitFor();
      await card.getByText('8px', { exact: true }).first().waitFor();
      await page.keyboard.press('ArrowRight');
      await card.getByRole('heading', { name: 'space.large', exact: true }).waitFor();
      await card.getByText('16px', { exact: true }).first().waitFor();
      await page.keyboard.press('ArrowLeft');
      await card.getByRole('heading', { name: 'space.medium', exact: true }).waitFor();
      await card.evaluate((dialog) => {
        const observer = new MutationObserver(() => {
          if (dialog.querySelector('h2')?.textContent !== 'space.large') return;
          observer.disconnect();
          dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
          dialog.setAttribute('data-return-key-sent', '');
        });
        observer.observe(dialog, { childList: true, characterData: true, subtree: true });
      });
      await page.keyboard.press('ArrowRight');
      await page.locator('dialog#tb-token[data-return-key-sent]').waitFor();
      await card.getByRole('heading', { name: 'space.medium', exact: true }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('token'), 'space.medium');
      await page.keyboard.press('Escape');
      await card.waitFor({ state: 'hidden' });
      assert.equal(page.url(), `${url}?from=browser#space`);
      const { clientWidth, scrollWidth } = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      assert.equal(clientWidth, 390);
      assert.equal(scrollWidth, clientWidth);
    } finally {
      await page.close();
    }
  });

  await t.test('preserves the token and anchor when a link selects another language', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(`${origin}/docs/tokens/?lang=ru&from=browser&token=space.medium#space`);
      await page.waitForURL((url) => url.pathname === '/docs/ru/tokens/');
      const current = new URL(page.url());
      assert.equal(current.searchParams.has('lang'), false);
      assert.equal(current.searchParams.get('token'), 'space.medium');
      assert.equal(current.searchParams.get('from'), 'browser');
      assert.equal(current.hash, '#space');
      await page
        .locator('dialog#tb-token')
        .getByRole('heading', { name: 'space.medium', exact: true })
        .waitFor();
    } finally {
      await page.close();
    }
  });

  await t.test('loads card data on demand and can retry a failed request', async () => {
    const page = await browser.newPage();
    try {
      let requests = 0;
      await page.route('**/tokenbook-cards/**', (route) => {
        requests += 1;
        return requests === 1 ? route.abort() : route.continue();
      });
      await page.goto(`${origin}/docs/tokens/`);
      const card = page.locator('dialog#tb-token');
      await card.waitFor({ state: 'attached' });
      assert.equal(requests, 0);
      await page.locator('a[href*="token=space.medium"]').first().click();
      await card.getByRole('button', { name: 'Retry' }).click();
      await card.getByText('8px', { exact: true }).first().waitFor();
      assert.equal(requests, 2);
    } finally {
      await page.close();
    }
  });

  await t.test(
    'reloads a stale page with the token and anchor intact when card JSON returns 404',
    async () => {
      const page = await browser.newPage();
      try {
        let requests = 0;
        await page.route('**/tokenbook-cards/**', (route) => {
          requests += 1;
          return requests === 1 ? route.fulfill({ status: 404 }) : route.continue();
        });
        const url = `${origin}/docs/tokens/?from=browser&token=space.medium#space`;
        await page.goto(url);
        const card = page.locator('dialog#tb-token');
        const navigation = page.waitForEvent('framenavigated', {
          predicate: (frame) => frame === page.mainFrame(),
        });
        await card.getByRole('button', { name: 'Reload page' }).click();
        await navigation;
        await card.getByText('8px', { exact: true }).first().waitFor();
        assert.equal(page.url(), url);
        assert.equal(requests, 2);
      } finally {
        await page.close();
      }
    }
  );
});

it(
  'opens the token theme menu below the trigger and grows to the left',
  { timeout: 90000 },
  async (t) => {
    const theme = 'dark-with-extra-high-contrast';
    const dir = await fixture({
      'tokenbook.config.json': {
        locale: 'en',
        source: ['tokens.json'],
        themes: { light: ['tokens.json'], [theme]: ['dark.json'] },
      },
      'tokens.json': { color: { text: { primary: { $type: 'color', $value: '#111111' } } } },
      'dark.json': { color: { text: { primary: { $type: 'color', $value: '#ffffff' } } } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.goto(`${origin}/tokens/`);
    const trigger = page.getByRole('button', { name: 'Themes: Light', exact: true });
    const menu = page.getByRole('dialog', { name: 'Themes', exact: true });
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await trigger.press('Enter');
      await menu.waitFor();
      const button = await trigger.boundingBox();
      const panel = await menu.boundingBox();
      assert.ok(button && panel);
      assert.ok(panel.y >= button.y + button.height);
      assert.ok(Math.abs(panel.x + panel.width - button.x - button.width) < 1);
      assert.ok(panel.x >= 0 && panel.width > 208 && panel.width <= width - 32);
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
    }
    await trigger.click();
    await menu.getByRole('button', { name: theme }).click();
    await page.getByRole('button', { name: `Themes: ${theme}` }).waitFor();
  }
);

it(
  'refreshes CSS previews when paths and selected formats change',
  { timeout: 90000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locale: 'en',
        locales: ['en'],
        generate: [
          { format: 'css', path: 'styles/' },
          { format: 'css', path: 'other.css' },
          { format: 'scss' },
        ],
      },
      'tokens.json': { gap: { $type: 'number', $value: 4 } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.goto(`${origin}/css/`);
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await save.waitFor();
    const labels = await page.getByRole('tab').allTextContents();
    const inputs = page.getByRole('textbox', { name: 'Save to' });
    await save.click();
    const result = page.getByText(/CSS variables: (updated|unchanged|same)/i).first();
    await result.waitFor({ timeout: 8000 });
    const config = join(dir, 'tokenbook.config.json');
    const before = readFileSync(config, 'utf8');
    await inputs.first().fill('tokens.json');
    const stale = await result.isVisible();
    await save.click();
    await page.getByRole('alert').filter({ hasText: 'project input' }).waitFor();
    assert.equal(readFileSync(config, 'utf8'), before);
    await inputs.first().fill('');
    await inputs.nth(1).fill('');
    await page.getByRole('tab', { name: '_tokens.scss' }).click();
    await page.getByText('SCSS variables', { exact: true }).click();
    const actions: string[] = [];
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('tokenbook-api/files'))
        actions.push(req.postDataJSON().action);
    });
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('tokenbook-api/files') && r.request().method() === 'POST'
      ),
      save.click(),
    ]);
    await page
      .getByRole('tab', { name: '_tokens.scss' })
      .waitFor({ state: 'hidden', timeout: 5000 })
      .catch(() => {});
    assert.deepEqual(
      {
        labels,
        stale,
        actions,
        errors: errors.map((e) => e.message),
        tabs: await page.getByRole('tab').count(),
      },
      {
        labels: ['tokens.css', 'other.css', '_tokens.scss'],
        stale: false,
        actions: ['settings-patch'],
        errors: [],
        tabs: 0,
      }
    );
    assert.deepEqual(
      JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8')).generate,
      undefined
    );

    // Снятие последнего флажка возвращает CSS по умолчанию. Сохраняем ещё раз без перезагрузки.
    assert.equal(await inputs.count(), 1);
    await page.getByText('CSS variables', { exact: true }).click();
    assert.equal(await inputs.count(), 0);
    await save.click();
    await inputs.first().waitFor({ timeout: 5000 });
    assert.equal(await inputs.first().inputValue(), '');
    await inputs.first().fill('reset.css');
    for (const [label, path] of [
      ['SwiftUI (iOS)', 'src/styles/tokens.swift'],
      ['Android resources (XML)', 'src/styles/tokens.xml'],
    ]) {
      await page.getByText(label, { exact: true }).click();
      const field = page.getByPlaceholder(path, { exact: true });
      assert.equal(await field.inputValue(), '');
      await field.fill('custom/' + path);
      await field.clear();
      assert.equal(await field.inputValue(), '');
    }
    await save.click();
    await result.waitFor({ timeout: 8000 });
    assert.match(readFileSync(join(dir, 'reset.css'), 'utf8'), /--gap:\s*4/);
    assert.deepEqual(JSON.parse(readFileSync(config, 'utf8')).generate, [
      { format: 'css', path: 'reset.css' },
      { format: 'swift' },
      { format: 'android' },
    ]);
    assert.ok(!existsSync(join(dir, 'src/styles/tokens.swift')));
    assert.ok(!existsSync(join(dir, 'src/styles/tokens.xml')));
  }
);

it(
  'compares a working tree with Git, filters changes and opens a token without saved history',
  { timeout: 90000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locale: 'en',
        locales: ['en', 'ru'],
        themes: { light: ['light.json'], dark: ['dark.json'] },
        contrast: [{ text: 'text', background: 'button.bg' }],
      },
      'tokens.json': {
        $type: 'color',
        brand: { $value: '#000000' },
        text: { $value: '#ffffff' },
        button: { bg: { $value: '{brand}' } },
      },
      'light.json': {},
      'dark.json': { button: { bg: { $value: '#000000' } } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.goto(origin + '/changelog/');
    await page.getByText(/Git is unavailable/).waitFor();
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir });
    git('init', '-q');
    git('add', 'tokens.json', 'tokenbook.config.json', 'light.json', 'dark.json');
    git('commit', '-qm', 'base');
    const ref = page.getByRole('textbox', { name: 'Git branch, tag or commit' });
    await ref.fill('missing');
    await ref.press('Enter');
    await page.getByText(/Version or config not found/).waitFor();
    await ref.fill('HEAD');
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await page.getByText('Token values and definitions match.').waitFor();
    const file = join(dir, 'tokens.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace('#000000', '#ffffff'));
    await page.getByText('Depends on brand', { exact: true }).waitFor();
    await page
      .locator('strong')
      .filter({ hasText: 'Low text contrast' })
      .getByText('Light', { exact: true })
      .waitFor();
    assert.equal(await ref.isVisible(), false);
    await page.getByText('Change version', { exact: true }).click();
    await ref.waitFor();
    await page.getByText('Change version', { exact: true }).click();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('checkbox', { name: 'Only with violations' }).check();
    assert.equal(await page.locator('article section:visible').count(), 1);
    const filters = page.locator('article');
    await filters.getByRole('combobox', { name: 'Change', exact: true }).click();
    await page.getByText('Via reference', { exact: true }).last().click();
    await filters.getByRole('combobox', { name: 'Theme', exact: true }).click();
    await page.getByText('Dark', { exact: true }).last().click();
    await page.getByText('No changes match these filters.').waitFor();
    await page.getByRole('button', { name: 'Reset filters' }).click();
    assert.equal(
      await page.getByRole('checkbox', { name: 'Only with violations' }).isChecked(),
      false
    );
    await page.getByText('Depends on brand', { exact: true }).waitFor();
    await page.getByRole('tab', { name: 'History', exact: true }).click();
    await page.getByText('No saved entries yet.').waitFor();
    await page.getByRole('tab', { name: 'Working tree' }).click();
    await page.locator('article section:visible').getByRole('link', { name: 'button.bg' }).click();
    await page.waitForURL(/tokens.*token=button.bg/);
    await page.goto(origin + '/ru/changelog/');
    await page.getByText('Через ссылку', { exact: true }).first().waitFor();
  }
);

it(
  'refreshes external edits without losing a token draft, including broken JSON and conflicts',
  { timeout: 90000 },
  async (t) => {
    const config = { title: 'Live', locale: 'en', locales: ['en'], source: ['tokens.json'] };
    const initial = {
      color: { $type: 'color', brand: { $value: '#123456' } },
      space: { $type: 'dimension', gap: { $value: px(4) } },
    };
    const dir = await fixture({ 'tokenbook.config.json': config, 'tokens.json': initial });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    const errors: Error[] = [];
    page.on('pageerror', (e) => errors.push(e));
    await page.goto(origin + '/tokens/?edit=space.gap');
    const dialog = page.getByRole('dialog', { name: /Edit token/ });
    const value = dialog.getByRole('textbox', { name: /^Value/ });
    await value.fill('12px');
    const file = join(dir, 'tokens.json');
    writeFileSync(file, '{"color":');
    await dialog.getByText(/Could not read the project/).waitFor();
    assert.equal(await value.inputValue(), '12px');
    for (const color of ['#333333', '#abcdef']) {
      initial.color.brand.$value = color;
      writeFileSync(file, JSON.stringify(initial));
    }
    await page.waitForFunction(() =>
      document.querySelector('article')?.textContent?.toLowerCase().includes('#abcdef')
    );
    assert.equal(await value.inputValue(), '12px');
    await dialog.getByText(/Could not read the project/).waitFor({ state: 'hidden' });
    assert.equal(await dialog.getByText('My draft', { exact: true }).count(), 0);
    let interrupted = false;
    await page.route('**/tokenbook-api/files**', async (route) => {
      if (
        !interrupted &&
        new URL(route.request().url()).searchParams.get('token') === 'space.gap'
      ) {
        interrupted = true;
        return route.abort();
      }
      await route.continue();
    });
    initial.space.gap.$value = px(8);
    writeFileSync(file, JSON.stringify(initial));
    await dialog.getByText('My draft', { exact: true }).waitFor();
    await dialog.getByText('12px', { exact: true }).waitFor();
    await dialog.getByText('In file', { exact: true }).waitFor();
    await dialog.getByText('8px', { exact: true }).waitFor();
    assert.ok(interrupted);
    assert.equal(await value.inputValue(), '12px');
    const save = dialog.getByRole('button', { name: 'Save', exact: true });
    assert.ok(await save.isDisabled());
    await page.setViewportSize({ width: 375, height: 812 });
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await dialog.getByText('Keep my edits').click();
    assert.equal(await value.inputValue(), '12px');
    await save.click();
    await dialog.waitFor({ state: 'hidden' });
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(saved.space.gap.$value.value, 12);
    assert.equal(saved.color.brand.$value, '#abcdef');
    assert.deepEqual(errors, []);
  }
);

it(
  'keeps the live comparison, context and MCP on the same revision across a Git switch',
  { timeout: 90000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens.json'], locale: 'en', locales: ['en'] },
      'tokens.json': { space: { $type: 'dimension', gap: { $value: px(4) } } },
    });
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        cwd: dir,
        encoding: 'utf8',
      }).trim();
    git('init', '-q', '-b', 'base');
    git('add', '.');
    git('commit', '-qm', 'base');
    git('switch', '-qc', 'other');
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(origin + '/changelog/');
    const empty = page.getByText('Token values and definitions match.');
    await empty.waitFor();
    writeFileSync(
      join(dir, 'tokens.json'),
      JSON.stringify({ space: { $type: 'dimension', gap: { $value: px(8) } } })
    );
    await page.getByText('8px', { exact: true }).waitFor();
    const context = await fetch(origin + '/tokens.json');
    const comparison = await fetch(origin + '/tokenbook-api/files/?impact=HEAD', {
      headers: { 'x-tokenbook-edit': '1' },
    });
    const mcp = await fetch(origin + '/mcp/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'get_token', arguments: { id: 'space.gap' } },
      }),
    });
    const version = context.headers.get('x-tokenbook-revision');
    assert.ok(version);
    assert.equal(comparison.headers.get('x-tokenbook-revision'), version);
    assert.equal(mcp.headers.get('x-tokenbook-revision'), version);
    for (const response of [context, comparison, mcp]) assert.match(await response.text(), /8px/);
    const impact = await fetch(origin + '/mcp/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'get_impact' },
      }),
    });
    const report = JSON.parse((await impact.json()).result.content[0].text);
    assert.equal(report.modelRevision, version);
    assert.equal(report.items[0].after.css, '8px');
    git('add', 'tokens.json');
    git('commit', '-qm', 'next');
    await empty.waitFor();
    await page.getByText(new RegExp(git('rev-parse', 'HEAD').slice(0, 8))).waitFor();
    git('switch', '-q', 'base');
    await page.getByText(new RegExp(git('rev-parse', 'HEAD').slice(0, 8))).waitFor();
    assert.match(await (await fetch(origin + '/tokens.json')).text(), /4px/);
    await page.goto(origin + '/changelog/?base=other');
    await page.getByText(new RegExp(git('rev-parse', 'other').slice(0, 8))).waitFor();
    await page.waitForResponse((response) => response.url().includes('revision=1'));
    await page.getByText('8px', { exact: true }).waitFor();
    git('branch', '-f', 'other', 'HEAD');
    await empty.waitFor();
  }
);

it(
  'isolates the two real Button previews and applies the same revision to a registered local route',
  { timeout: 90000 },
  async (t) => {
    const route = 'http://127.0.0.1:6109/cart?fixture=empty';
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locale: 'en',
        locales: ['en', 'ru', 'de', 'es', 'fr', 'pt', 'zh'],
        usage: ['src'],
        playground: {
          button: true,
          pages: [
            { title: 'Cart', url: route },
            { title: 'Untrusted', url: 'https://example.com/' },
          ],
        },
      },
      'src/main.css': '',
      'tokens.json': {
        color: {
          $type: 'color',
          primary: { 300: { $value: '#123456' } },
          text: { contrast: { $value: '#ffffff' } },
        },
      },
    });
    for (const args of [
      ['init', '-q'],
      ['add', '.'],
      ['commit', '-qm', 'base'],
    ])
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(origin + '/changelog/?width=320&long=1');
    const block = page.locator('[data-playground]');
    await block.locator('summary').click();
    const revision = await block.getAttribute('data-revision');
    assert.ok(revision);
    assert.ok(await block.getAttribute('data-base'));
    const buttons = block.locator('iframe');
    const before = buttons.first().contentFrame().getByRole('button');
    const after = buttons.last().contentFrame().getByRole('button');
    await after.waitFor();
    assert.equal(await before.textContent(), 'Save changes and continue');
    assert.equal(await before.evaluate((el) => el.ownerDocument.documentElement.clientWidth), 320);
    const shell = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--theme-color-primary-300')
    );
    writeFileSync(
      join(dir, 'tokens.json'),
      readFileSync(join(dir, 'tokens.json'), 'utf8').replace('#123456', '#abcdef')
    );
    await page.waitForFunction(
      () =>
        getComputedStyle(
          document
            .querySelectorAll<HTMLIFrameElement>('[data-playground] iframe')[1]
            ?.contentDocument?.querySelector('button') ?? document.body
        ).backgroundColor === 'rgb(171, 205, 239)'
    );
    assert.equal(
      await before.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(18, 52, 86)'
    );
    assert.equal(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--theme-color-primary-300')
      ),
      shell
    );
    assert.notEqual(await block.getAttribute('data-revision'), revision);
    assert.equal(await block.getAttribute('data-stale'), 'false');
    const references = page.locator('summary').filter({ hasText: 'Files scanned' });
    await references.click();
    await page.getByText('No references found in the scanned files.').waitFor();
    writeFileSync(
      join(dir, 'src/main.css'),
      'a { color:var(--color-primary-300); background:#abcdef; }'
    );
    await page.getByText('Matching literals', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Copy src/main.css:1' }).first().waitFor();
    assert.ok((await references.locator('..').innerText()).includes('src/main.css:1'));
    assert.equal((await block.getAttribute('open')) !== null, true);
    await page.setViewportSize({ width: 375, height: 844 });
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1280, height: 960 });
    const data = await fetch(origin + '/tokenbook-api/files/?impact=HEAD', {
      headers: { 'x-tokenbook-edit': '1' },
    });
    assert.equal((await data.json()).playground.pages.length, 1);
    const bridge = readFileSync('dist/preview.js', 'utf8');
    await page.route(route, (request) =>
      request.fulfill({
        contentType: 'text/html',
        body: `<button style="background:var(--color-primary-300)">Cart</button><script type="module">${bridge}\nsetTimeout(()=>connectTokenbook('${origin}'),400)</script>`,
      })
    );
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'change'], {
      cwd: dir,
    });
    const shots = join(dir, 'shots');
    const capture = cli(
      'snapshots',
      origin + '/changelog/?base=' + base + '&preview=1&example=button&width=320&long=1',
      '--out',
      shots
    );
    assert.equal(capture.status, 0, capture.stderr);
    const report = JSON.parse(readFileSync(join(shots, 'report.json'), 'utf8'));
    assert.equal(report.selection.base, base);
    assert.equal(report.selection.ref, base);
    assert.deepEqual(
      report.versions.map((v: { verified: boolean }) => v.verified),
      [true, true]
    );
    for (const name of ['before.png', 'after.png'])
      assert.equal(readFileSync(join(shots, name)).readUInt32BE(16), 320);
    assert.notDeepEqual(
      readFileSync(join(shots, 'before.png')),
      readFileSync(join(shots, 'after.png'))
    );
    await page.goto(origin + '/changelog/?base=' + base + '&example=' + encodeURIComponent(route));
    await block.locator('summary').click();
    await block.locator('iframe[data-verified=true]').nth(1).waitFor();
    assert.equal(
      await after.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(171, 205, 239)'
    );
    assert.equal(
      await before.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(18, 52, 86)'
    );
    await before.evaluate((el) => {
      el.ownerDocument.location.href = 'about:blank';
    });
    await block.locator('iframe[data-verified=false]').first().waitFor();
    assert.equal(await buttons.last().getAttribute('data-verified'), 'true');
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.setViewportSize({ width: 320, height: 820 });
    for (const [lang, heading] of Object.entries({
      ru: 'Сравнить на компонентах',
      de: 'Komponenten vergleichen',
      fr: 'Comparer les composants',
      es: 'Comparar componentes',
      pt: 'Comparar componentes',
      zh: '比较组件',
    })) {
      await page.goto(
        origin +
          '/' +
          lang +
          '/changelog/?base=' +
          base +
          '&preview=1&mode=default&width=320&long=1&previewLang=ru'
      );
      await page.locator('[data-playground] summary, [role=alert]').first().waitFor();
      assert.equal(
        await block
          .locator('summary')
          .textContent({ timeout: 3000 })
          .catch(() => null),
        heading,
        (await page.locator('body').innerText()).slice(0, 600)
      );
      await after.waitFor();
      assert.equal(await block.getAttribute('data-base'), base);
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), lang);
      if (lang === 'de') {
        for (const width of [320, 768, 1024, 1280]) {
          await page.setViewportSize({ width, height: 820 });
          const boxes = await block
            .locator('[data-preview-controls] > div')
            .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
          assert.equal(boxes.length, 4);
          assert.equal(await block.getByText('Thema', { exact: true }).count(), 0);
          assert.ok(boxes[0] >= 220 && Math.min(...boxes) >= 96, JSON.stringify({ width, boxes }));
        }
        await page.setViewportSize({ width: 320, height: 820 });
      }
      if (lang === 'ru')
        await block.getByText('Кнопка не помещается в выбранную ширину.').first().waitFor();
    }
    assert.deepEqual(pageErrors, []);
  }
);

it(
  'connects the assistant in settings, previews a fix, applies and undoes it',
  { timeout: 90000 },
  async (t) => {
    const requests: string[] = [];
    const delayed = Promise.withResolvers<void>();
    let delay = true;
    const provider = createServer(async (req, res) => {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      if (req.headers.authorization !== 'Bearer test-local-only') {
        res.writeHead(401).end();
        return;
      }
      requests.push(req.url ?? '');
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/models')
        return res.end(JSON.stringify({ data: [{ id: 'local/test' }, { id: 'another/model' }] }));
      const body = JSON.parse(raw);
      const { context, prompt } = JSON.parse(body.messages.at(-1).content);
      if (prompt === 'Delay' && delay) {
        delay = false;
        delayed.resolve();
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 3000);
          res.once('close', () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
      const content =
        context.task === 'description'
          ? 'Readable text.'
          : context.task === 'rule'
            ? 'Use for labels.'
            : JSON.stringify({
                answer: 'Improve contrast',
                suggestions: [{ id: 'text', mode: null, value: '#111111' }],
              });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
    provider.listen(0, '127.0.0.1');
    await once(provider, 'listening');
    t.after(() => {
      provider.close();
    });
    const base = 'http://127.0.0.1:' + (provider.address() as { port: number }).port + '/v1';
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locale: 'en',
        contrast: [{ text: 'text', background: 'bg' }],
      },
      'tokens.json': {
        text: { $type: 'color', $value: '#eeeeee' },
        bg: { $type: 'color', $value: '#ffffff' },
      },
      '.env.local': '',
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const env = process.env;
    process.env = { ...env };
    delete process.env.AI_API_KEY;
    delete process.env.AI_BASE_URL;
    delete process.env.OPENAI_API_KEY;
    let origin: string;
    try {
      origin = await startTokenbook(t, dir, 'dev');
    } finally {
      process.env = env;
    }
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const file = join(dir, 'tokens.json');
    const original = readFileSync(file, 'utf8');
    try {
      await page.goto(origin + '/settings/#ai');
      const panel = page.locator('[data-page-tab]#ai');
      const settings = page.getByRole('dialog', { name: 'AI settings', exact: true });
      const configure = panel.getByRole('button', { name: 'Configure', exact: true });
      const connect = panel.getByRole('button', { name: 'Connect AI', exact: true });
      await connect.click();
      await settings.waitFor();
      const company = settings.getByRole('combobox', { name: 'Company', exact: true });
      for (const [name, key] of [
        ['Anthropic', 'ANTHROPIC_API_KEY'],
        ['Mistral AI', 'MISTRAL_API_KEY'],
        ['xAI', 'XAI_API_KEY'],
        ['DeepSeek', 'DEEPSEEK_API_KEY'],
        ['OpenRouter', 'OPENROUTER_API_KEY'],
        ['Google Gemini', 'GEMINI_API_KEY'],
        ['Groq', 'GROQ_API_KEY'],
        ['OpenAI', 'OPENAI_API_KEY'],
      ]) {
        await company.click();
        await page.getByText(name, { exact: true }).last().click();
        await settings.getByText(key).filter({ visible: true }).first().waitFor();
      }
      await settings.getByText('API key not found', { exact: true }).waitFor();
      await settings.getByText('OPENAI_API_KEY=', { exact: true }).waitFor();
      const check = settings.getByRole('button', { name: 'Check connection', exact: true });
      assert.equal(await check.count(), 0);
      let catalogs = 0;
      const loading = Promise.withResolvers<void>();
      const finishCatalog = Promise.withResolvers<void>();
      await page.route('**/tokenbook-api/files**', async (route) => {
        const request = route.request();
        if (request.method() !== 'POST' || request.postDataJSON().targetCompany !== 'openai')
          return route.continue();
        assert.equal(request.postDataJSON().action, 'ai-models');
        catalogs++;
        if (catalogs === 1) {
          loading.resolve();
          await finishCatalog.promise;
          return route.fulfill({ json: { models: ['gpt-6-luna'] } });
        }
        if (catalogs === 2) return route.fulfill({ status: 502, json: { error: 'provider' } });
        if (catalogs === 3) return route.fulfill({ json: { models: [] } });
        await route.fulfill({ json: { models: ['gpt-6.1-terra', 'gpt-6.3-astra'] } });
      });
      const cancel = settings.getByRole('button', { name: 'Cancel', exact: true });
      try {
        writeFileSync(join(dir, '.env.local'), 'OPENAI_API_KEY=test-only-openai');
        await loading.promise;
        assert.doesNotMatch(await settings.innerText(), /test-only-openai/);
        await cancel.click();
        await settings.waitFor({ state: 'hidden' });
        await connect.click();
        await settings.getByRole('alert').waitFor();
      } finally {
        finishCatalog.resolve();
      }
      await settings.getByText('API key found', { exact: true }).waitFor();
      assert.equal(catalogs, 2);
      assert.equal(await settings.getByRole('textbox', { name: 'Model ID' }).count(), 0);
      const retryList = settings.getByRole('button', { name: 'Retry', exact: true });
      await retryList.click();
      await settings.getByText(/No chat models available/).waitFor();
      await retryList.click();
      const model = settings.getByRole('combobox', { name: 'Model', exact: true });
      await model.click();
      await settings.getByRole('option', { name: 'Astra GPT-6.3', exact: true }).waitFor();
      await settings.getByRole('option', { name: 'Terra GPT-6.1', exact: true }).click();
      const effort = settings.getByRole('slider', { name: 'Reasoning effort' });
      await effort.waitFor();
      assert.doesNotMatch(await settings.innerText(), /gpt-6\.1-terra/);
      const list = settings.getByRole('listbox');
      await company.focus();
      assert.equal(await list.count(), 0);
      await page.keyboard.press('ArrowDown');
      await list.waitFor();
      await page.keyboard.press('Tab');
      await list.waitFor({ state: 'hidden' });
      await page.keyboard.press('Shift+Tab');
      assert.ok(await company.evaluate((el) => el === document.activeElement));
      assert.equal(await list.count(), 0);
      await model.press('Enter');
      await list.waitFor();
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Enter');
      assert.equal(await model.inputValue(), 'Astra GPT-6.3');
      await model.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      assert.equal(await model.inputValue(), 'Terra GPT-6.1');
      await effort.press('End');
      assert.equal(await effort.getAttribute('aria-valuetext'), 'Auto');
      await effort.press('Home');
      assert.equal(await effort.getAttribute('aria-valuetext'), 'No reasoning');
      writeFileSync(join(dir, '.env.local'), 'OPENAI_API_KEY=replaced-openai');
      await effort.waitFor({ state: 'hidden' });
      await model.and(page.locator(':enabled')).waitFor();
      assert.equal(await model.inputValue(), '');
      assert.equal(catalogs, 5);
      assert.deepEqual(requests, []);
      writeFileSync(join(dir, '.env.local'), 'AI_API_KEY=test-local-only\nAI_BASE_URL=' + base);
      await settings.getByText('API key not found', { exact: true }).waitFor();
      await page.unroute('**/tokenbook-api/files**');
      await company.click();
      await page.getByText('Custom or local server', { exact: true }).last().click();
      await model.click();
      await settings.getByText('Server URL set', { exact: true }).waitFor();
      await page.getByText('local/test', { exact: true }).last().click();
      const save = settings.getByRole('button', { name: 'Save', exact: true });
      await save.click();
      await settings.waitFor({ state: 'hidden' });
      await configure.waitFor();
      const launcher = button('Ask AI');
      await launcher.click();
      const drawer = page.getByRole('dialog', { name: 'AI assistant' });
      const oversized = 'A'.repeat(4000) + 'tail';
      await drawer.getByRole('textbox').fill(oversized);
      await drawer.getByRole('textbox').press('Enter');
      await drawer.getByRole('alert').waitFor();
      assert.equal(await drawer.getByRole('textbox').inputValue(), oversized);
      assert.equal(await button('Send').isEnabled(), false);
      await drawer.getByRole('textbox').fill('Keep this draft');
      await page.mouse.click(100, 160);
      await drawer.waitFor({ state: 'hidden' });
      assert.ok(await launcher.evaluate((el) => el === document.activeElement));
      await launcher.press('Enter');
      await drawer.waitFor();
      assert.equal(await drawer.getByRole('textbox').inputValue(), 'Keep this draft');
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
      assert.equal(await panel.getByRole('button', { name: 'Ask AI' }).count(), 0);
      assert.equal(await panel.getByText('What does the model receive?').count(), 0);
      assert.doesNotMatch(readFileSync(join(dir, '.tokenbook/ai.json'), 'utf8'), /test-local-only/);
      await page.goto(origin + '/audit/');
      await button('Suggest a fix').first().click();
      await button('Send').click();
      await button('Check edit').click();
      await button('Apply edit').waitFor();
      await page
        .getByText(/Resolved/)
        .first()
        .waitFor();
      assert.equal(readFileSync(file, 'utf8'), original);
      const releaseRefresh = Promise.withResolvers<void>();
      const edits: string[] = [];
      await page.route('**/*', async (route) => {
        const req = route.request();
        if (req.headers().rsc) await releaseRefresh.promise;
        if (req.method() === 'POST' && req.url().includes('/tokenbook-api/files')) {
          const action = req.postDataJSON().action;
          if (action === 'ai-apply' || action === 'ai-undo') edits.push(action);
        }
        await route.continue();
      });
      try {
        await button('Apply edit').click();
        await button('Undo edit').waitFor();
        assert.equal(JSON.parse(readFileSync(file, 'utf8')).text.$value, '#111111');
        await button('Undo edit').click();
        await page.getByText('Edit undone', { exact: true }).waitFor();
        assert.deepEqual(edits, ['ai-apply', 'ai-undo']);
      } finally {
        releaseRefresh.resolve();
        await page.unrouteAll({ behavior: 'wait' });
      }
      assert.equal(readFileSync(file, 'utf8'), original);
      await page.setViewportSize({ width: 375, height: 812 });
      assert.ok(
        await page
          .getByRole('dialog', { name: 'AI assistant' })
          .evaluate((d) => d.scrollWidth <= d.clientWidth)
      );
      const assistantHeader = page.getByRole('dialog', { name: 'AI assistant' }).locator('header');
      assert.ok(
        await assistantHeader.evaluate((header) => {
          const title = header.querySelector('h2')!.getBoundingClientRect();
          const button = header.querySelector('button')!.getBoundingClientRect();
          return title.right <= button.left || title.bottom <= button.top;
        })
      );
      await page.goto(origin + '/tokens/?token=text');
      await page.getByRole('dialog').getByRole('button', { name: 'Ask AI', exact: true }).click();
      const chat = page.getByRole('dialog', { name: 'AI assistant' });
      await chat.getByRole('textbox').waitFor();
      await page.keyboard.press('Escape');
      await chat.waitFor({ state: 'hidden' });
      const fromCard = page.locator('#tb-token').getByRole('button', { name: 'Ask AI' });
      assert.ok(await fromCard.evaluate((el) => el === document.activeElement));
      await fromCard.press('Enter');
      await chat.getByRole('textbox').fill('Why?');
      await chat.getByRole('textbox').press('Enter');
      await chat.getByText('Improve contrast', { exact: true }).waitFor();
      await button('Copy response').waitFor();
      await button('Regenerate response').click();
      await button('Edit question').waitFor();
      assert.equal(await chat.getByText('Why?', { exact: true }).count(), 1);
      await button('Edit question').click();
      const input = chat.getByRole('textbox');
      assert.equal(await input.inputValue(), 'Why?');
      await input.fill('Delay');
      await input.press('Enter');
      await delayed.promise;
      await input.fill('Next question');
      await button('Stop').click();
      await chat.getByText('Request stopped').waitFor();
      await button('Retry request').click();
      await button('Copy response').last().waitFor();
      await button('Send').waitFor();
      assert.equal(await input.inputValue(), 'Next question');
      await button('Remove from request').click();
      await chat.getByRole('button', { name: 'New chat' }).click();
      await chat.getByText('Improve contrast', { exact: true }).waitFor({ state: 'hidden' });
      await page.goto(origin + '/tokens/?edit=text');
      await button('Suggest a description').click();
      await button('Insert into form').waitFor();
      const description = page.getByRole('textbox', { name: 'Description' });
      await description.fill('Newer draft');
      await button('Insert into form').waitFor({ state: 'hidden' });
      assert.equal(await description.inputValue(), 'Newer draft');
      await button('Suggest a description').click();
      await button('Insert into form').click();
      assert.equal(
        await page.getByRole('textbox', { name: 'Description' }).inputValue(),
        'Readable text.'
      );
      await button('Restore my text').click();
      assert.equal(await description.inputValue(), 'Newer draft');
      assert.equal(readFileSync(file, 'utf8'), original);
      await page.goto(origin + '/rules/');
      const addRule = page.getByText('Add rule', { exact: true }).first();
      const started = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const delivered = Promise.withResolvers<void>();
      await page.route(
        /\?rule=/,
        async (route) => {
          started.resolve();
          await release.promise;
          await route.fulfill({
            json: { exists: true, file: 'index.md', content: 'Late response' },
          });
          delivered.resolve();
        },
        { times: 1 }
      );
      await addRule.click();
      await started.promise;
      await addRule.click();
      const rule = page.locator('textarea:visible').first();
      await rule.fill('Preserve this draft');
      release.resolve();
      await delivered.promise;
      await page.waitForLoadState('networkidle');
      assert.equal(await rule.inputValue(), 'Preserve this draft');
      await rule.fill('');
      await button('Suggest a template').click();
      await button('Insert into form').click();
      await button('Restore my text').waitFor();
      await page.goto(origin + '/settings/#ai');
      const toggle = panel.getByRole('switch', { name: 'AI assistant' });
      assert.ok(
        await configure.evaluate((el) => {
          const card = el.parentElement!;
          const model = card.querySelector('strong')!.parentElement!.getBoundingClientRect();
          const control = card.querySelector('[role=switch]')!.getBoundingClientRect();
          const button = el.getBoundingClientRect();
          return (
            model.right <= control.left &&
            control.right < button.left &&
            Math.abs(model.top + model.height / 2 - control.top - control.height / 2) < 1 &&
            Math.abs(button.top + button.height / 2 - control.top - control.height / 2) < 1
          );
        })
      );
      await toggle.press('Tab');
      assert.ok(await configure.evaluate((el) => el === document.activeElement));
      await page.keyboard.press('Shift+Tab');
      assert.ok(await toggle.evaluate((el) => el === document.activeElement));
      await configure.click();
      await model.waitFor();
      assert.equal(await model.inputValue(), 'local/test');
      assert.equal(await save.isEnabled(), false);
      assert.equal(await settings.getByRole('button', { name: 'Disconnect' }).count(), 0);
      await company.press('Enter');
      await list.waitFor();
      await page.keyboard.press('Escape');
      await list.waitFor({ state: 'hidden' });
      assert.ok(await company.evaluate((el) => el === document.activeElement));
      await page.keyboard.press('Escape');
      await settings.waitFor({ state: 'hidden' });
      await configure.press('Enter');
      await settings.waitFor();
      const saved = readFileSync(join(dir, '.tokenbook/ai.json'), 'utf8');
      await company.click();
      await page.getByText('OpenAI', { exact: true }).last().click();
      await settings.getByText('API key not found', { exact: true }).waitFor();
      assert.equal(await settings.getByRole('button', { name: 'Disconnect' }).count(), 0);
      await cancel.click();
      await settings.waitFor({ state: 'hidden' });
      await configure.click();
      await model.click();
      await settings.getByText('another/model', { exact: true }).click();
      assert.equal(await settings.getByRole('button', { name: 'Disconnect' }).count(), 0);
      await cancel.click();
      await settings.waitFor({ state: 'hidden' });
      assert.equal(readFileSync(join(dir, '.tokenbook/ai.json'), 'utf8'), saved);
      await configure.click();
      await model.click();
      assert.equal(await model.inputValue(), 'local/test');
      await settings.getByText('another/model', { exact: true }).click();
      await save.click();
      await settings.waitFor({ state: 'hidden' });
      await panel.getByText('another/model', { exact: true }).waitFor();
      await page.route('**/tokenbook-api/files**', (route) => {
        if (route.request().postDataJSON()?.action === 'ai-select')
          return route.fulfill({ status: 500, json: { error: 'write' } });
        return route.continue();
      });
      await toggle.click();
      await panel.getByRole('alert').waitFor();
      assert.ok(await toggle.isChecked());
      await page.unroute('**/tokenbook-api/files**');
      const other = await context.newPage();
      await other.goto(origin + '/tokens/?token=text');
      await other.locator('#tb-token').getByRole('button', { name: 'Ask AI' }).click();
      const otherChat = other.getByRole('dialog', { name: 'AI assistant' });
      await otherChat.getByRole('textbox').fill('Discard this draft');
      await toggle.press('Space');
      await panel.getByText('Off', { exact: true }).waitFor();
      await button('Ask AI').waitFor({ state: 'hidden' });
      await otherChat.waitFor({ state: 'hidden' });
      await other.keyboard.press('Escape');
      assert.equal(await other.getByRole('button', { name: 'Ask AI' }).count(), 0);
      await page.reload();
      await panel.getByText('another/model', { exact: true }).waitFor();
      assert.equal(await toggle.isChecked(), false);
      assert.equal(await button('Ask AI').count(), 0);
      await configure.click();
      await model.click();
      await settings.getByText('local/test', { exact: true }).click();
      await save.click();
      await settings.waitFor({ state: 'hidden' });
      await panel.getByText('local/test', { exact: true }).waitFor();
      assert.equal(await toggle.isChecked(), false);
      await toggle.click();
      await launcher.waitFor();
      await other.locator('.tb-assistant-launcher button').click();
      assert.equal(await otherChat.getByRole('textbox').inputValue(), '');
      await other.close();
      await button('Help').first().click();
      await page.getByRole('link', { name: 'Connect and use the assistant' }).click();
      await page.waitForURL('**/help/#ai-assistant');
      await page.getByRole('heading', { name: 'Connect the AI assistant' }).waitFor();
      assert.deepEqual(requests.slice(0, 9), [
        '/v1/models',
        ...Array(8).fill('/v1/chat/completions'),
      ]);
      assert.ok(requests.slice(9).every((path) => path === '/v1/models'));
    } catch (e) {
      console.error((await page.locator('body').innerText()).slice(-1800));
      throw e;
    }
  }
);

it('selects chat model and reasoning independently without losing the draft', async (t) => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['tokens.json'], locale: 'en', locales: ['en'] },
    'tokens.json': { gap: { $type: 'number', $value: 4 } },
  });
  symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
  const origin = await startTokenbook(t, dir, 'dev');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
  page.setDefaultTimeout(10000);
  const company = { company: 'anthropic', provider: 'mock', ready: true };
  const actions: string[] = [];
  const catalog = Promise.withResolvers<void>();
  await page.route('**/tokenbook-api/files**', async (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return route.continue();
    const body = req.postDataJSON();
    if (body.action === 'ai-status')
      return route.fulfill({
        json: { ...company, companies: [company], model: 'claude-sonnet-4-6', effort: 'low' },
      });
    actions.push(body.action);
    if (body.action === 'ai-models') {
      await catalog.promise;
      return route.fulfill({ json: { models: ['claude-opus-4-7', 'claude-haiku-4-5'] } });
    }
    if (body.action === 'ai-chat' && actions.filter((a) => a === 'ai-chat').length === 2)
      return route.fulfill({ status: 503, json: { error: 'provider' } });
    return route.fulfill({
      json: {
        answer:
          body.chatEffort === 'none'
            ? '**Done**\n\n- Use `gap`\n- [Guide](https://example.com/guide)\n\n<button>Example</button>'
            : 'Done',
        suggestions: [],
      },
    });
  });
  await page.goto(origin + '/settings/#ai');
  await page.getByRole('button', { name: 'Configure', exact: true }).click();
  const slider = page.getByRole('slider', { name: 'Reasoning effort' });
  try {
    await slider.waitFor();
    assert.equal(await slider.getAttribute('aria-valuetext'), 'Low');
    assert.ok(await page.getByRole('combobox', { name: 'Model', exact: true }).isDisabled());
  } finally {
    catalog.resolve();
  }
  await page.keyboard.press('Escape');
  await slider.waitFor({ state: 'hidden' });
  actions.length = 0;
  await page.goto(origin + '/');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  const chat = page.getByRole('dialog', { name: 'AI assistant' });
  const input = chat.getByRole('textbox');
  const model = chat.getByRole('button', { name: /^Model:/ });
  const effort = chat.getByRole('button', { name: /^Reasoning effort:/ });
  for (const trigger of [model, effort]) {
    await trigger.hover();
    assert.equal((await trigger.boundingBox())?.height, 30);
  }
  assert.ok(
    (await effort.boundingBox())!.x -
      (await model.boundingBox())!.x -
      (await model.boundingBox())!.width >=
      4
  );
  assert.equal(
    (await chat.getByRole('button', { name: 'Send', exact: true }).boundingBox())?.height,
    36
  );
  assert.equal(
    (await chat.getByRole('button', { name: 'Close', exact: true }).locator('svg').boundingBox())
      ?.width,
    24
  );
  const starter = chat.getByRole('button', { name: 'How do I find a token by value?' });
  await starter.waitFor();
  const gap = await chat.evaluate((el) => {
    const last = el.querySelector('.tb-chat-empty button:last-child')!;
    return (
      el.querySelector('.tb-chat-input')!.getBoundingClientRect().top -
      last.getBoundingClientRect().bottom
    );
  });
  assert.ok(gap >= 32 && gap <= 40);
  await starter.press('Enter');
  assert.equal(await input.inputValue(), 'How do I find a token by value?');
  assert.ok(await input.evaluate((el) => el === document.activeElement));
  assert.ok(await starter.isDisabled());
  assert.deepEqual(actions, []);
  // Клавиатура телефона уменьшает видимую область без изменения высоты документа.
  await input.focus();
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport!, 'height', { configurable: true, value: 320 });
    window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  await input.fill('a'.repeat(4100));
  await chat.getByRole('alert').waitFor();
  assert.ok(
    await chat.locator('footer').evaluate((el) => el.getBoundingClientRect().bottom <= 320)
  );
  assert.ok(
    await input.evaluate((el) => {
      const line = parseFloat(getComputedStyle(el).lineHeight);
      return el.scrollHeight > el.clientHeight && el.clientHeight % line === 0;
    })
  );
  await input.evaluate((el) => (el.scrollTop = 67));
  assert.equal(await input.evaluate((el) => el.scrollTop), 67);
  await input.fill('Which spacing?');
  await input.press('Shift+Enter');
  await page.keyboard.type('On a button');
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await input.press('Tab');
  assert.ok(await model.evaluate((el) => el === document.activeElement));
  await page.keyboard.press('Tab');
  assert.ok(await effort.evaluate((el) => el === document.activeElement));
  assert.equal(await chat.getByRole('radiogroup').count(), 0);
  await page.keyboard.press('Space');
  await chat.getByRole('radio', { name: 'Medium', exact: true }).waitFor();
  await page.keyboard.press('Home');
  assert.ok(
    await chat
      .getByRole('radio')
      .first()
      .evaluate(
        (el) =>
          el.getBoundingClientRect().top >=
          el.closest('.tb-chat')!.querySelector('header')!.getBoundingClientRect().bottom
      )
  );
  await page.keyboard.press('Escape');
  assert.ok(await effort.evaluate((el) => el === document.activeElement));
  assert.deepEqual(actions, []);
  await model.press('Enter');
  await chat
    .getByRole('radio', { name: 'Claude Sonnet 4.6', exact: true, checked: true })
    .waitFor();
  await chat.getByRole('radio', { name: 'Claude Opus 4.7', exact: true }).click();
  await effort.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.deepEqual(actions, ['ai-models']);
  assert.equal(await input.inputValue(), 'Which spacing?\nOn a button');
  const request = page.waitForRequest((req) => req.postData()?.includes('ai-chat') === true);
  await input.press('Enter');
  const body = (await request).postDataJSON();
  assert.equal(body.chatModel, 'claude-opus-4-7');
  assert.equal(body.chatEffort, 'medium');
  await chat.getByText('Done', { exact: true }).waitFor();
  await model.click();
  await chat.getByRole('radio', { name: /Haiku/ }).click();
  assert.equal(await effort.count(), 0);
  await chat.getByText(/Fixed effort No reasoning/).waitFor();
  await input.fill('Keep this draft');
  await model.click();
  await chat.getByRole('radio', { name: 'Claude Sonnet 4.6', exact: true }).click();
  await input.press('Enter');
  assert.equal(await input.inputValue(), 'Keep this draft');
  await effort.click();
  await chat.getByRole('radio', { name: 'No reasoning', exact: true }).click();
  const offRequest = page.waitForRequest((req) => req.postData()?.includes('ai-chat') === true);
  await input.press('Enter');
  const sent = (await offRequest).postDataJSON();
  assert.equal(sent.chatEffort, 'none');
  assert.equal(sent.history.length, 2);
  const retry = chat.getByRole('button', { name: 'Retry request' });
  await retry.waitFor();
  await input.fill('My next question');
  const repeated = page.waitForRequest((req) => req.postData()?.includes('ai-chat') === true);
  await retry.click();
  assert.deepEqual((await repeated).postDataJSON(), sent);
  await chat.locator('strong').filter({ hasText: 'Done' }).waitFor();
  assert.equal(await input.inputValue(), 'My next question');
  assert.equal(await chat.getByText('Keep this draft', { exact: true }).count(), 1);
  assert.equal(await chat.locator('li code').innerText(), 'gap');
  assert.equal(
    await chat.getByRole('link', { name: 'Guide' }).getAttribute('href'),
    'https://example.com/guide'
  );
  await chat.getByText('<button>Example</button>').waitFor();
  assert.equal(await chat.getByRole('button', { name: 'Example' }).count(), 0);
  assert.ok(await chat.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await chat.getByRole('button', { name: 'New chat' }).click();
  await starter.waitFor();
  assert.ok(await starter.isEnabled());
  assert.equal(await input.inputValue(), '');
  assert.equal(await chat.getByRole('log').evaluate((el) => el.scrollTop), 0);
  await input.fill('Keep this question');
  await page.keyboard.press('Escape');
  await chat.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1280, height: 812 });
  await page.locator('a[href$="/css/"]:visible').first().click();
  await page.waitForURL('**/css/');
  await page.getByRole('button', { name: 'Ask AI' }).click();
  const css = chat.getByRole('button', { name: 'How do I save CSS files?' });
  await css.waitFor();
  assert.equal(await input.inputValue(), 'Keep this question');
  assert.ok(await css.isDisabled());
  assert.equal(actions.filter((action) => action === 'ai-chat').length, 3);
  await page.reload();
  await page.getByRole('button', { name: 'Ask AI' }).click();
  assert.equal(await input.inputValue(), '');
  assert.ok(await css.isEnabled());
});

it(
  'requires a current import preview after changing the output folder',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['base.json'], locale: 'en', locales: ['en', 'ru'] },
      'base.json': { a: { $type: 'number', $value: 1 } },
      'other/tokens.json': {},
      '.env.local': 'FIGMA_TOKEN=test-only',
      '.tokenbook/figma.json': { fileKey: 'test' },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());

    for (const [width, ru] of [
      [1280, false],
      [375, true],
      [375, false],
      [1280, true],
    ] as const) {
      const page = await browser.newPage({ viewport: { width, height: 850 } });
      await page.goto(origin + (ru ? '/ru/settings/#import' : '/settings/#import'));
      await page.locator('dialog[aria-label]').first().waitFor({ state: 'attached' });
      page.setDefaultTimeout(6000);
      page.setDefaultNavigationTimeout(30000);
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      const preview = button(ru ? 'Показать результат' : 'Preview import');
      const refresh = button(ru ? 'Обновить результат' : 'Refresh preview');
      const write = button(ru ? 'Записать файлы' : 'Write files');
      const nothing = button(ru ? 'Новых файлов нет' : 'No new files');
      const folder = page.getByLabel(ru ? 'Папка для файлов' : 'Folder for the files', {
        exact: true,
      });
      await page.locator('#import').getByText('CSS', { exact: true }).click();
      await page
        .getByLabel(ru ? 'Или вставьте содержимое файла' : 'Or paste the file contents')
        .fill(':root { --size: 8px; }');
      await preview.click();
      await write.waitFor();
      await folder.fill('other');
      assert.equal(await write.isVisible(), false);
      assert.equal(
        await page.locator('#import').getByText('tokens.json', { exact: true }).isVisible(),
        false
      );
      await refresh.click();
      await nothing.waitFor();
      assert.equal(await nothing.isDisabled(), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await folder.fill('tokens');
      assert.equal(await nothing.isVisible(), false);

      const waiting = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const requests: string[] = [];
      await page.route('**/tokenbook-api/files**', async (route) => {
        const request = route.request();
        const body = request.method() === 'POST' && request.postDataJSON();
        if (body.action !== 'import') return route.continue();
        requests.push(`${body.from}:${body.out}:${body.write}`);
        if (body.from === 'figma') {
          return route.fulfill({
            json: {
              ok: true,
              files: [{ path: 'figma.json', tokens: 1, exists: false }],
              warnings: [],
            },
          });
        }
        waiting.resolve();
        await release.promise;
        await route.continue();
      });
      await refresh.click();
      await waiting.promise;
      await folder.fill('other');
      release.resolve();
      await refresh.click();
      await nothing.waitFor();
      assert.equal(await write.isVisible(), false);
      await folder.fill('tokens');
      await refresh.click();
      await write.waitFor();
      await button(ru ? 'Получить из Figma' : 'Get from Figma').click();
      await page.getByText('figma.json', { exact: true }).waitFor();
      await folder.fill('figma-out');
      assert.equal(await write.isVisible(), false);
      await refresh.click();
      await write.waitFor();
      assert.deepEqual(requests, [
        'files:tokens:false',
        'files:other:false',
        'files:tokens:false',
        'figma:tokens:false',
        'figma:figma-out:false',
      ]);
      await page.close();
    }
  }
);

it('keeps the result of a delayed import write', { timeout: 90_000 }, async (t) => {
  const dir = await fixture({
    'tokenbook.config.json': { source: ['base.json'], locale: 'en', locales: ['en'] },
    'base.json': { a: { $type: 'number', $value: 1 } },
  });
  symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
  const origin = await startTokenbook(t, dir, 'dev');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());

  for (const fail of [true, false]) {
    const page = await browser.newPage({ viewport: { width: fail ? 1280 : 375, height: 800 } });
    await page.goto(origin + '/settings/#import');
    await page.locator('dialog[aria-label]').first().waitFor({ state: 'attached' });
    page.setDefaultTimeout(8000);
    page.setDefaultNavigationTimeout(30000);
    const form = page.locator('#import');
    const folder = form.getByLabel('Folder for the files');
    const paste = form.getByLabel('Or paste the file contents');
    const upload = form.locator('input[accept*=".css"]');
    const write = form.getByRole('button', { name: 'Write files' });
    await form.getByText('CSS', { exact: true }).click();
    await upload.setInputFiles({
      name: 'spacing.css',
      mimeType: 'text/css',
      buffer: Buffer.from(':root { --gap: 4px; }'),
    });
    await form.getByRole('button', { name: 'Remove files' }).waitFor();
    await paste.fill(':root { --size: 8px; }');
    await form.getByRole('button', { name: 'Preview import' }).click();
    await write.waitFor();
    await folder.fill('fresh');
    await form.getByRole('button', { name: 'Refresh preview' }).click();
    await write.waitFor();

    const waiting = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    await page.route('**/tokenbook-api/files**', async (route) => {
      const request = route.request();
      const body = request.method() === 'POST' && request.postDataJSON();
      if (body.action !== 'import' || !body.write) return route.continue();
      const response = fail ? undefined : await route.fetch();
      waiting.resolve();
      await release.promise;
      if (fail) return route.fulfill({ status: 400, json: { error: 'Import rejected' } });
      await route.fulfill({ response });
    });
    await write.click();
    await waiting.promise;
    try {
      assert.equal(await folder.isEditable(), false);
      assert.equal(await paste.isEditable(), false);
      assert.equal(await upload.isDisabled(), true);
      const drop = form.getByRole('button', { name: /Token files:/ });
      assert.equal(await drop.isDisabled(), true);
      await drop.evaluate((target) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File([':root { --other: 1px; }'], 'other.css'));
        target.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));
      });
      assert.equal(await form.getByRole('button', { name: 'Remove files' }).isDisabled(), true);
      assert.equal(await form.locator('input[type=radio]').first().isDisabled(), true);
      assert.equal(await form.getByRole('checkbox', { name: /Add to project/ }).isDisabled(), true);
    } finally {
      release.resolve();
    }
    if (fail) {
      await form.getByRole('alert').filter({ hasText: 'Import rejected' }).waitFor();
      assert.equal(await folder.isEditable(), true);
      assert.equal(await write.isVisible(), false);
    } else {
      await form
        .getByRole('status')
        .filter({ hasText: 'Files written: 2. Config updated' })
        .waitFor();
      assert.equal(
        JSON.parse(readFileSync(join(dir, 'fresh/tokens.json'), 'utf8')).size.$value.value,
        8
      );
    }
    assert.equal(await paste.isEditable(), true);
    await page.close();
  }
});

it(
  'discards unreadable import selections and allows retry without losing pasted text',
  { timeout: 60_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['base.json'], locale: 'en', locales: ['en', 'ru'] },
      'base.json': { a: { $type: 'number', $value: 1 } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());

    for (const ru of [false, true]) {
      const page = await browser.newPage({ viewport: { width: ru ? 1280 : 375, height: 800 } });
      const errors: Error[] = [];
      page.on('pageerror', (error) => errors.push(error));
      await page.addInitScript(() => {
        const read = File.prototype.text;
        File.prototype.text = function () {
          if (this.name === 'broken.css')
            throw new DOMException('Cannot read file', 'NotReadableError');
          return read.call(this);
        };
      });
      await page.goto(origin + (ru ? '/ru/settings/#import' : '/settings/#import'));
      await page.locator('dialog[aria-label]').first().waitFor({ state: 'attached' });
      page.setDefaultTimeout(5000);
      page.setDefaultNavigationTimeout(30000);
      const form = page.locator('#import');
      await form.getByText('CSS', { exact: true }).click();
      const upload = form.locator('input[accept*=".css"]');
      const paste = form.getByLabel(
        ru ? 'Или вставьте содержимое файла' : 'Or paste the file contents'
      );
      const preview = form.getByRole('button', {
        name: ru ? 'Показать результат' : 'Preview import',
      });
      const write = form.getByRole('button', { name: ru ? 'Записать файлы' : 'Write files' });
      const original = {
        name: 'original.css',
        mimeType: 'text/css',
        buffer: Buffer.from(':root { --gap: 4px; }'),
      };
      const broken = { ...original, name: 'broken.css' };
      await upload.setInputFiles(original);
      await preview.click();
      await write.waitFor();
      await upload.setInputFiles(broken);
      const alert = form.getByRole('alert');
      await alert.waitFor();
      assert.match(
        await alert.innerText(),
        ru ? /broken\.css.*[Вв]ыберите/ : /broken\.css.*[Cc]hoose/
      );
      assert.equal(await preview.isDisabled(), true);
      assert.equal(await write.isVisible(), false);
      assert.equal(await form.getByText(/original\.(css|json)/).count(), 0);

      await paste.fill(':root { --size: 8px; }');
      await upload.setInputFiles([original, broken]);
      await alert.waitFor();
      assert.equal(await paste.inputValue(), ':root { --size: 8px; }');
      await preview.click();
      await write.waitFor();
      assert.equal(await form.getByText(/original\.(css|json)/).count(), 0);
      await upload.setInputFiles(original);
      await form.getByText('original.css', { exact: true }).waitFor();
      assert.equal(await alert.isVisible(), false);
      await preview.click();
      await form.getByText('original.json', { exact: true }).waitFor();
      assert.equal(await form.getByText('tokens.json', { exact: true }).isVisible(), true);
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
);

it('applies starter options once before completing onboarding', { timeout: 90_000 }, async (t) => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());
  for (const locale of ['en', 'ru'] as const) {
    const ru = locale === 'ru';
    const files = initFiles({ title: 'Starter', locale, tokens: 'starter' });
    const dir = await fixture(files);
    await startOnboarding(dir, Object.keys(files), files);
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const page = await browser.newPage({ viewport: { width: ru ? 1280 : 375, height: 812 } });
    let requests = 0;
    await page.route('**/tokenbook-api/files**', async (route) => {
      const request = route.request();
      if (request.method() === 'POST' && request.postDataJSON().action === 'onboarding-starter') {
        requests++;
        if (!ru && requests === 1)
          return route.fulfill({ status: 400, json: { error: 'Starter rejected' } });
      }
      await route.continue();
    });
    await page.goto(origin + '/welcome/');
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(30000);
    const next = page.getByRole('button', { name: ru ? 'Дальше' : 'Next', exact: true });
    const back = page.getByRole('button', { name: ru ? 'Назад' : 'Back', exact: true });
    const color = page.getByLabel(ru ? 'Основной цвет' : 'Main color');
    const open = page.getByRole('button', { name: ru ? 'Открыть сайт' : 'Open the site' });
    const title = page.getByRole('textbox', { name: ru ? 'Название сайта' : 'Site name' });
    await title.fill('   ');
    await title.press('Enter');
    await page
      .getByRole('alert')
      .filter({ hasText: ru ? /Введите название/ : /Enter a site name/ })
      .waitFor();
    assert.ok(await title.evaluate((input) => input === document.activeElement));
    await title.fill('Starter');
    await title.press('Enter');
    await color.waitFor();
    await next.click();
    await open.waitFor();
    assert.equal(requests, 0);
    await back.click();
    await color.fill('invalid');
    await next.click();
    await page.getByRole('alert').filter({ hasText: /hex/i }).waitFor();
    assert.equal(requests, 0);
    await color.fill('#cc2277');
    const dark = page.getByText(ru ? 'Добавить тёмную тему' : 'Add a dark theme', { exact: true });
    if (ru) {
      await dark.click();
      await page.getByRole('button', { name: 'Создать набор' }).click();
      await page.getByRole('status').filter({ hasText: 'Подключено' }).waitFor();
    } else {
      await next.click();
      await page.getByRole('alert').filter({ hasText: 'Starter rejected' }).waitFor();
      assert.equal(await color.inputValue(), '#cc2277');
    }
    await next.click();
    await open.waitFor();
    await page.waitForURL('**/welcome/?step=3');
    await page.reload();
    await back.click();
    assert.equal(await color.inputValue(), '#cc2277');
    await next.click();
    await open.waitFor();
    assert.equal(requests, ru ? 1 : 2);
    await back.click();
    if (ru) await color.fill('#2277cc');
    else await dark.click();
    await next.click();
    await open.waitFor();
    assert.equal(requests, ru ? 2 : 3);
    const config = JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8'));
    assert.deepEqual(Object.keys(config.themes), ['light', 'dark']);
    const expected = ru ? '#2277cc' : '#cc2277';
    assert.ok(readFileSync(join(dir, 'tokens/base.json'), 'utf8').includes(expected));
    await open.click();
    await page.waitForURL(origin + '/');
    await page.goto(origin + '/tokens/?token=color.action.default');
    await page.locator('dialog#tb-token').getByText(expected, { exact: true }).first().waitFor();
    await page.close();
  }
});

it(
  'requires explicit project file connection before finishing onboarding',
  { timeout: 90_000 },
  async (t) => {
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    for (const locale of ['en', 'ru'] as const) {
      const ru = locale === 'ru';
      const files = initFiles({ title: 'Project', locale, tokens: 'starter' });
      const own = JSON.stringify({ size: { $type: 'number', $value: 7 } });
      const file = ru ? 'dist/brand.json' : 'design/sizes.json';
      const dir = await fixture({ ...files, [file]: own });
      await startOnboarding(dir, Object.keys(files), files);
      symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
      const origin = await startTokenbook(t, dir, 'dev');
      const page = await browser.newPage({ viewport: { width: ru ? 1280 : 375, height: 812 } });
      const actions: string[] = [];
      page.on('request', (req) => {
        if (req.method() === 'POST' && req.url().includes('tokenbook-api/files')) {
          const { action } = req.postDataJSON();
          if (['onboarding-source', 'onboarding-starter'].includes(action)) actions.push(action);
        }
      });
      await page.goto(origin + '/welcome/');
      page.setDefaultTimeout(7000);
      page.setDefaultNavigationTimeout(30000);
      const next = page.getByRole('button', { name: ru ? 'Дальше' : 'Next', exact: true });
      const back = page.getByRole('button', { name: ru ? 'Назад' : 'Back', exact: true });
      const connect = page.getByRole('button', {
        name: ru ? 'Подключить' : 'Connect',
        exact: true,
      });
      const path = page.getByLabel(ru ? 'Путь к файлам токенов' : 'Path to the token files');
      const alert = page.getByRole('article').getByRole('alert');
      await page.getByRole('button', { name: ru ? 'К выбору токенов' : 'Choose tokens' }).click();
      if (ru) {
        await page.getByLabel('Основной цвет').waitFor();
        await page.getByText('Файлы проекта', { exact: true }).click();
        assert.equal(await path.inputValue(), '');
        await path.fill(file);
      } else {
        assert.equal(await path.inputValue(), 'design/*.json');
      }
      await next.click();
      await alert.filter({ hasText: ru ? /Подключить/ : /Connect/ }).waitFor();
      await path.fill('');
      await next.click();
      await alert.filter({ hasText: ru ? /Укажите путь/ : /Enter a path/ }).waitFor();
      assert.deepEqual(actions, []);
      await path.fill('absent/*.json');
      await connect.click();
      await alert.filter({ hasText: ru ? /Проверьте путь/ : /Check the path/ }).waitFor();
      assert.ok(!(await alert.innerText()).includes(dir));
      await next.click();
      assert.equal(await path.isVisible(), true);
      assert.equal(readFileSync(join(dir, 'tokens/base.json'), 'utf8'), files['tokens/base.json']);
      await path.fill(file);
      await connect.click();
      await page.getByRole('status').filter({ hasText: /: 1\./ }).waitFor();
      await next.click();
      await page.waitForURL('**/welcome/?step=3');
      await page.reload();
      await back.click();
      assert.equal(await path.inputValue(), file);
      if (ru) assert.equal(await page.getByText(/Файлы токенов не найдены/).count(), 0);
      assert.equal(await connect.isDisabled(), true);
      await next.click();
      await back.click();
      await page.getByText(ru ? 'Стартовый набор' : 'Starter set', { exact: true }).click();
      await next.click();
      await alert.waitFor();
      assert.deepEqual(actions, ['onboarding-source', 'onboarding-source']);
      await page.getByRole('button', { name: ru ? 'Создать набор' : 'Create the set' }).click();
      await page
        .getByRole('status')
        .filter({ hasText: /: 48\./ })
        .waitFor();
      await page.getByText(ru ? 'Файлы проекта' : 'Project files', { exact: true }).click();
      await next.click();
      await alert.waitFor();
      await connect.click();
      await page.getByRole('status').filter({ hasText: /: 1\./ }).waitFor();
      await next.click();
      await page.getByRole('button', { name: ru ? 'Открыть сайт' : 'Open the site' }).click();
      await page.waitForURL(origin + '/');
      assert.deepEqual(actions.slice(2), ['onboarding-starter', 'onboarding-source']);
      assert.equal(readFileSync(join(dir, file), 'utf8'), own);
      assert.deepEqual(
        JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8')).source,
        [file]
      );
      await page.close();
    }
  }
);

it(
  'finishes onboarding only after an import reaches the catalog',
  { timeout: 90_000 },
  async (t) => {
    const files = initFiles({ title: 'Import', locale: 'en', tokens: 'starter' });
    const dir = await fixture(files);
    await startOnboarding(dir, Object.keys(files), files);
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await page.goto(origin + '/welcome/');
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(30000);
    const next = page.getByRole('button', { name: 'Next', exact: true });
    const paste = page.getByLabel('Or paste the file contents');
    const preview = page.getByRole('button', { name: 'Preview import' });
    const write = page.getByRole('button', { name: 'Write files' });
    const alert = page.getByRole('article').getByRole('alert');
    await page.getByRole('button', { name: 'Choose tokens', exact: true }).click();
    await page.getByText('Figma or Tokens Studio', { exact: true }).click();
    await page.getByText('CSS', { exact: true }).click();
    await paste.fill('body {}');
    await preview.click();
    await alert.first().waitFor();
    await next.click();
    assert.equal(await paste.inputValue(), 'body {}');
    await paste.fill(':root { --promo: 9px; }');
    await preview.click();
    await write.waitFor();
    await next.click();
    assert.equal(await write.isVisible(), true);
    await page.getByLabel('Folder for the files').fill('detached');
    await page.getByRole('button', { name: 'Refresh preview' }).click();
    await write.waitFor();
    await page.getByText('Add to project', { exact: true }).click();
    await write.click();
    await page.getByText(/Files written: 1/).waitFor();
    await next.click();
    await alert.filter({ hasText: /Project files/ }).waitFor();
    assert.match(readFileSync(join(dir, 'detached/tokens.json'), 'utf8'), /promo/);
    await preview.click();
    await page.getByLabel('Folder for the files').fill('tokens');
    await page.getByRole('button', { name: 'Refresh preview' }).click();
    await write.waitFor();
    await page.getByText('Add to project', { exact: true }).click();
    const waiting = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    await page.route('**/tokenbook-api/files**', async (route) => {
      const req = route.request();
      if (req.method() !== 'POST' || !req.postDataJSON().write) return route.continue();
      const response = await route.fetch();
      waiting.resolve();
      await release.promise;
      await route.fulfill({ response });
    });
    await write.click();
    await waiting.promise;
    try {
      assert.equal(await next.isDisabled(), true);
      assert.equal(
        await page.getByRole('button', { name: 'Back', exact: true }).isDisabled(),
        true
      );
    } finally {
      release.resolve();
    }
    await next.click();
    await page.getByText(/Tokens on the site: 49\./).waitFor();
    await page.getByRole('button', { name: 'Open the site' }).click();
    await page.waitForURL(origin + '/');
    await page.goto(origin + '/tokens/?token=promo');
    await page.locator('dialog#tb-token').getByText('9px', { exact: true }).first().waitFor();
  }
);

it(
  'keeps a completed onboarding import across unchanged previews',
  { timeout: 90_000 },
  async (t) => {
    const files = initFiles({ title: 'Preview', locale: 'en', tokens: 'starter' });
    const dir = await fixture(files);
    await startOnboarding(dir, Object.keys(files), files);
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.goto(origin + '/welcome/');
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(30000);
    let writes = 0;
    page.on('request', (req) => {
      if (
        req.method() === 'POST' &&
        req.url().includes('tokenbook-api/files') &&
        req.postDataJSON().write
      )
        writes++;
    });
    const next = page.getByRole('button', { name: 'Next', exact: true });
    const paste = page.getByLabel('Or paste the file contents');
    const preview = page.getByRole('button', { name: 'Preview import' });
    const skipped = page.getByRole('button', { name: 'No new files' });
    const write = page.getByRole('button', { name: 'Write files' });
    const folder = page.getByLabel('Folder for the files');
    const alert = page.getByRole('article').getByRole('alert');
    await page.getByRole('button', { name: 'Choose tokens', exact: true }).click();
    await page.getByText('Figma or Tokens Studio', { exact: true }).click();
    await page.getByText('CSS', { exact: true }).click();
    await paste.fill(':root { --promo: 9px; }');
    await preview.click();
    await write.click();
    await page.getByText(/Files written: 1/).waitFor();
    await preview.click();
    await skipped.waitFor();
    await folder.fill('other');
    await next.click();
    await alert.waitFor();
    await paste.fill(':root { --promo: 10px; }');
    await preview.click();
    await folder.fill('tokens');
    await page.getByRole('button', { name: 'Refresh preview' }).click();
    await skipped.waitFor();
    await next.click();
    await alert.waitFor();
    await folder.fill('other');
    await page.getByRole('button', { name: 'Refresh preview' }).click();
    await write.click();
    await page.getByText(/Files written: 1/).waitFor();
    for (let i = 0; i < 2; i++) {
      await preview.click();
      await skipped.waitFor();
    }
    await next.click();
    await page.getByText(/Tokens on the site: 49\./).waitFor();
    assert.equal(writes, 2);
  }
);

it(
  'requires explicit creation from the current code scan during onboarding',
  { timeout: 90_000 },
  async (t) => {
    const files = initFiles({ title: 'Extract', locale: 'en', tokens: 'starter' });
    const css = '.x { color:#dc3322; padding:8px; border-radius:6px; font-size:15px }';
    const dir = await fixture({ ...files, 'src/a.css': css, 'empty/a.css': '.x {}' });
    await startOnboarding(dir, Object.keys(files), files);
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await page.goto(origin + '/welcome/');
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(30000);
    const next = page.getByRole('button', { name: 'Next', exact: true });
    const path = page.getByLabel('Code folders');
    const scan = page.getByRole('button', { name: 'Find values' });
    const create = page.getByRole('button', { name: 'Create the tokens' });
    const alert = page.getByRole('article').getByRole('alert');
    const done = page.getByText(/Tokens on the site: 4\./);
    await page.getByRole('button', { name: 'Choose tokens', exact: true }).click();
    await page.getByText('Styles in code', { exact: true }).click();
    await scan.click();
    await create.waitFor();
    await next.click();
    await alert.filter({ hasText: /Create the tokens/ }).waitFor();
    assert.equal(readFileSync(join(dir, 'tokens/base.json'), 'utf8'), files['tokens/base.json']);
    await path.fill('');
    assert.equal(await scan.isDisabled(), true);
    assert.equal(await create.isVisible(), false);
    await next.click();
    await alert.filter({ hasText: /Find values/ }).waitFor();
    await path.fill('empty');
    await scan.click();
    await page.getByText(/No matching values/).waitFor();
    await next.click();
    assert.equal(await path.isVisible(), true);
    await path.fill('src');
    let attempts = 0;
    const waiting = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    await page.route('**/tokenbook-api/files**', async (route) => {
      const req = route.request();
      const action = req.method() === 'POST' && req.postDataJSON().action;
      if (action === 'onboarding-scan') {
        waiting.resolve();
        await release.promise;
      }
      if (action === 'onboarding-extract' && ++attempts === 1) {
        return route.fulfill({ status: 400, json: { error: 'Write failed' } });
      }
      await route.continue();
    });
    await scan.click();
    await waiting.promise;
    try {
      assert.equal(await path.isEditable(), false);
      assert.equal(await page.getByRole('button', { name: 'Back' }).isDisabled(), true);
    } finally {
      release.resolve();
    }
    await create.click();
    await alert.waitFor();
    await next.click();
    assert.equal(await path.inputValue(), 'src');
    await create.click();
    await page.getByRole('status').filter({ hasText: /: 4\./ }).waitFor();
    await next.click();
    await done.waitFor();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await next.click();
    await done.waitFor();
    assert.equal(attempts, 2);
    await page.getByRole('button', { name: 'Open the site' }).click();
    await page.waitForURL(origin + '/');
    assert.equal(readFileSync(join(dir, 'src/a.css'), 'utf8'), css);
    assert.match(readFileSync(join(dir, 'tokens/extracted.json'), 'utf8'), /dc3322/);
    await page.goto(origin + '/tokens/?token=space.8');
    await page.locator('dialog#tb-token').getByText('8px', { exact: true }).first().waitFor();
  }
);

it(
  'centers the selected mobile section without moving the page',
  { timeout: 90_000 },
  async (t) => {
    const ids = ['colors', 'spacing', 'sizes', 'radius', 'type', 'shadows', 'components', 'other'];
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Ribbon',
        locale: 'en',
        source: ['tokens.json'],
        sections: ids.map((id) => ({
          id,
          title: 'Section ' + id,
          tokens: [id === 'components' ? 'component' : id],
        })),
      },
      'tokens.json': Object.fromEntries(
        ids.map((id) => {
          const sizes = {
            $type: 'dimension',
            small: { $value: px(4) },
            medium: { $value: px(8) },
            large: { $value: px(16) },
          };
          return id === 'components'
            ? ['component', { frame: sizes, banner: sizes, button: sizes }]
            : [id, sizes];
        })
      ),
    });
    const build = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--no-mcp');
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const origin = await startTokenbook(t, dir, 'start', '--host', '127.0.0.1', '--no-mcp');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(30000);
    const ribbon = page.locator('.tb-ribbon');
    const current = ribbon.locator('[aria-current]');
    await page.goto(origin + '/');
    await ribbon.locator('[aria-current="page"][href="/"]').waitFor();
    await page.locator('main a[href$="#shadows"]').first().press('Enter');
    await ribbon.locator('[aria-current="location"][href$="#shadows"]').waitFor();
    await page.waitForFunction(
      () => Math.abs(document.getElementById('shadows')!.getBoundingClientRect().top - 32) < 2
    );
    await page.goto(origin + '/tokens/#components');
    await ribbon.locator('[aria-current="location"][href$="#components"]').waitFor();
    await page.goto(origin + '/tokens/#component-banner');
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await page.waitForFunction(
        () =>
          Math.abs(document.getElementById('component-banner')!.getBoundingClientRect().top - 32) <
          2
      );
      await ribbon.locator('[aria-current="location"][href$="#components"]').waitFor();
      await page.waitForFunction(() => {
        const rect = document.querySelector('.tb-ribbon [aria-current]')!.getBoundingClientRect();
        return rect.left >= 16 && rect.right <= innerWidth - 24;
      });
      assert.equal(await current.count(), 1);
      assert.ok(await current.evaluate((link) => link.classList.contains('tb:bg-secondary-100')));
    }
    await ribbon.evaluate((nav) => {
      nav.scrollLeft = 20;
    });
    await page.setViewportSize({ width: 390, height: 812 });
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
    assert.equal(await ribbon.evaluate((nav) => nav.scrollLeft), 20);
    await ribbon.locator('a[href$="#radius"]').click();
    await ribbon.locator('[aria-current="location"][href$="#radius"]').waitFor();
    await page.waitForURL('**/tokens/#radius');
    await page.goBack();
    await page.waitForURL('**/tokens/#component-banner');
    await ribbon.locator('[aria-current="location"][href$="#components"]').waitFor();
    for (const hash of ['unknown', 'bad%']) {
      await page.goto(origin + '/tokens/#' + hash);
      await ribbon.locator('[aria-current="location"][href$="#colors"]').waitFor();
    }
    await ribbon.locator('a[href$="/css/"]').click();
    await ribbon.locator('[aria-current="page"][href$="/css/"]').waitFor();
    await page.setViewportSize({ width: 1280, height: 812 });
    await page.goto(origin + '/tokens/#shadows');
    await page.locator('nav:not(.tb-ribbon) [aria-current="location"][href$="#shadows"]').waitFor();
  }
);

it(
  'tracks short desktop groups after anchor navigation and manual scrolling',
  { timeout: 90_000 },
  async (t) => {
    const groups = [
      'primary',
      'secondary',
      'success',
      'danger',
      ...Array.from({ length: 28 }, (_, i) => 'shade' + i),
    ];
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locale: 'en',
        sections: [{ id: 'colors', tokens: ['color'] }],
      },
      'tokens.json': {
        color: {
          $type: 'color',
          ...Object.fromEntries(groups.map((id) => [id, { base: { $value: '#123456' } }])),
        },
      },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 812 } });
    const menu = page.locator('.tb-scroll-y');
    await page.goto(origin + '/tokens/#color-primary');
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(30000);
    await menu.locator('a[href="#color-primary"][aria-current="location"]').waitFor();
    await menu.locator('a[href="#color-secondary"]').click();
    await menu.locator('a[href="#color-secondary"][aria-current="location"]').waitFor();
    await menu.locator('a[href="#color-success"]').press('Enter');
    await menu.locator('a[href="#color-success"][aria-current="location"]').waitFor();
    await page.waitForFunction(
      () => Math.abs(document.getElementById('color-success')!.getBoundingClientRect().top - 32) < 2
    );
    await page.evaluate(() => document.getElementById('color-shade20')!.scrollIntoView());
    await menu.locator('a[href="#color-shade20"][aria-current="location"]').waitFor();
    await page.waitForFunction(() => document.querySelector('.tb-scroll-y')!.scrollTop > 0);
    assert.ok(
      Math.abs(
        (await page.locator('#color-shade20').evaluate((el) => el.getBoundingClientRect().top)) - 32
      ) < 2
    );
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await menu.locator('a[href="#color-shade27"][aria-current="location"]').waitFor();
    await menu.locator('a[href="#color-shade26"]').click();
    await page.waitForURL('**/tokens/#color-shade26');
    await page.setViewportSize({ width: 1290, height: 812 });
    await menu.locator('a[href="#color-shade26"][aria-current="location"]').waitFor();
    await page.reload();
    await menu.locator('a[href="#color-shade26"][aria-current="location"]').waitFor();
  }
);

it(
  'preserves the section, group and query when switching languages',
  { timeout: 90_000 },
  async (t) => {
    const groups = Object.fromEntries(
      ['frame', 'banner', 'button', 'card', 'dialog', 'input', 'link', 'tile'].map((name) => [
        name,
        { gap: { $type: 'dimension', $value: px(8) } },
      ])
    );
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Languages',
        locale: 'ru',
        locales: ['ru', 'en'],
        basePath: '/docs',
        source: ['tokens.json'],
        sections: [
          { id: 'layout', tokens: ['layout'] },
          { id: 'components', tokens: ['component'] },
        ],
      },
      'tokens.json': { layout: groups, component: groups },
    });
    const build = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--no-mcp');
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const origin = await startTokenbook(t, dir, 'start', '--host', '127.0.0.1', '--no-mcp');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 812 } });
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(30000);
    const ru = page.getByRole('button', { name: 'Язык: Русский' });
    const en = page.getByRole('button', { name: 'Language: English' });
    const menu = page.locator('.tb-scroll-y');
    for (const id of ['components', 'component-banner']) {
      const path = '/tokens/?from=browser&tag=a&tag=b#' + id;
      await page.goto(origin + '/docs' + path.replace('?', '?lang=ru&'));
      await menu.locator('[aria-current="location"][href$="#' + id + '"]').waitFor();
      await ru.click();
      await page.getByText('English', { exact: true }).click();
      await en.waitFor();
      assert.equal(page.url(), origin + '/docs/en' + path);
      await page.waitForFunction(
        (id) => Math.abs(document.getElementById(id)!.getBoundingClientRect().top - 32) < 2,
        id
      );
      await menu.locator('[aria-current="location"][href$="#' + id + '"]').waitFor();
      await en.click();
      await page.getByText('Русский', { exact: true }).click();
      await ru.waitFor();
      assert.equal(page.url(), origin + '/docs' + path);
      await page.goBack();
      await en.waitFor();
      assert.equal(page.url(), origin + '/docs/en' + path);
      await menu.locator('[aria-current="location"][href$="#' + id + '"]').waitFor();
      await page.waitForFunction(
        (id) => Math.abs(document.getElementById(id)!.getBoundingClientRect().top - 32) < 2,
        id
      );
    }
  }
);

it(
  'opens the first token from the empty overview only in edit mode',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Studio',
        source: ['tokens.json'],
        locale: 'ru',
        locales: ['ru', 'en'],
      },
      'tokens.json': {},
    });
    const build = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--no-mcp');
    assert.equal(build.status, 0, build.stderr || build.stdout);
    for (const locale of ['', 'en']) {
      const html = readFileSync(join(dir, 'tokenbook-static', locale, 'index.html'), 'utf8');
      assert.doesNotMatch(
        html,
        /href="(?:\/en)?\/(?:css|tokens)\/?(?:\?|")|Создать токен|Create token/
      );
    }
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    page.setDefaultNavigationTimeout(30000);
    for (const en of [true, false]) {
      const home = origin + (en ? '/en/' : '/');
      const label = en ? 'Create token' : 'Создать токен';
      await page.setViewportSize({ width: en ? 1280 : 375, height: 812 });
      await page.goto(home, { timeout: 30000 });
      assert.equal(await page.locator('a[href$="/css/"]').count(), 0);
      const nav = page.locator(en ? '.tb-scroll-y' : '.tb-ribbon');
      await nav.getByRole('link', { name: en ? 'Tokens' : 'Токены', exact: true }).click();
      await page.waitForURL(home + 'tokens/');
      await page.locator('main').getByRole('button', { name: label }).waitFor();
      await page.goBack();
      await page.locator('main').getByRole('link', { name: label }).click();
      const dialog = page.locator('dialog#tb-token-create');
      await dialog.getByLabel(en ? 'Token path' : 'Путь токена').fill('space.gap');
      if (en) {
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        continue;
      }
      await dialog.getByRole('combobox').first().click();
      await page.getByText('dimension', { exact: true }).last().click();
      await dialog.getByLabel('Значение').fill('8px');
      await dialog.getByRole('button', { name: label }).click();
      await page.locator('dialog#tb-token').getByText('8px', { exact: true }).first().waitFor();
    }
    assert.deepEqual(
      JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')).space.gap.$value,
      px(8)
    );
    for (const en of [false, true]) {
      await page.setViewportSize({ width: en ? 1280 : 375, height: 812 });
      await page.goto(origin + (en ? '/en/' : '/'));
      assert.equal(await page.locator('a[href*="new-token"]').count(), 0);
      await page.locator('main a[href*="/tokens/#"]').waitFor();
      await page.locator('main a[href$="/css/"]').click();
      await page.waitForURL('**/css/');
      assert.equal((await page.reload())?.status(), 200);
    }
  }
);

it('starts each linked token card at the top', { timeout: 90_000 }, async (t) => {
  const $description = 'Long token description. '.repeat(120);
  const dir = await fixture({
    'tokenbook.config.json': { title: 'Cards', source: ['tokens.json'] },
    'tokens.json': {
      color: {
        $type: 'color',
        primary: { 300: { $value: '{color.blue.600}', $description } },
        blue: {
          600: { $value: '#2563eb', $description },
          700: { $value: '#123456', $description },
        },
      },
    },
  });
  symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
  const origin = await startTokenbook(t, dir, 'dev');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());

  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 812 } });
    page.setDefaultTimeout(6000);
    page.setDefaultNavigationTimeout(30000);
    await page.goto(origin + '/tokens/?from=check&token=color.primary.300#color-primary');
    const card = page.locator('dialog#tb-token');
    const link = card.locator('a[href*="token=color.blue.600"]').last();
    await link.scrollIntoViewIfNeeded();
    const background = await page.evaluate(() => window.scrollY);
    const offset = await card.evaluate((dialog) =>
      Math.max(...Array.from(dialog.querySelectorAll('div'), (el) => el.scrollTop))
    );
    assert.ok(offset > 0);
    await page.evaluate(() =>
      history.replaceState(null, '', location.href.replace('check', 'same'))
    );
    await page.waitForTimeout(200);
    assert.equal(
      await card.evaluate((dialog) =>
        Math.max(...Array.from(dialog.querySelectorAll('div'), (el) => el.scrollTop))
      ),
      offset
    );
    for (const [id, navigate] of [
      ['color.blue.600', () => link.press('Enter')],
      ['color.primary.300', () => page.goBack()],
      ['color.blue.600', () => page.goForward()],
      ['color.blue.700', () => page.keyboard.press('ArrowRight')],
    ] as const) {
      await navigate();
      await card.getByRole('heading', { name: id, exact: true }).waitFor();
      await page.waitForTimeout(350);
      assert.equal(
        await card.evaluate((dialog) =>
          Math.max(...Array.from(dialog.querySelectorAll('div'), (el) => el.scrollTop))
        ),
        0
      );
      assert.ok(await card.evaluate((dialog) => dialog.contains(document.activeElement)), id);
      assert.equal(await page.evaluate(() => window.scrollY), background);
      assert.equal(new URL(page.url()).hash, '#color-primary');
      assert.equal(new URL(page.url()).searchParams.get('from'), 'same');
      await card.evaluate((dialog) => {
        for (const el of dialog.querySelectorAll('div')) el.scrollTop = el.scrollHeight;
      });
    }
    await page.close();
  }
});

it('copies only generated CSS from token cards', { timeout: 90_000 }, async (t) => {
  const longName = 'longName'.repeat(10);
  const dir = await fixture({
    'tokenbook.config.json': {
      title: 'Card CSS',
      source: ['tokens.json'],
      code: [{ label: 'Utility', template: 'use-{path}' }],
    },
    'tokens.json': {
      font: {
        h32: {
          $type: 'typography',
          $value: { fontSize: px(32), lineHeight: 1.2, fontWeight: 600 },
        },
      },
      space: {
        gap: { $type: 'dimension', $value: px(8) },
        [longName]: { $type: 'dimension', $value: px(8) },
      },
    },
  });
  symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());
  for (const mode of ['dev', 'start'] as const) {
    if (mode === 'start') {
      const build = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--no-mcp');
      assert.equal(build.status, 0, build.stderr || build.stdout);
    }
    const origin = await startTokenbook(t, dir, mode, '--host', '127.0.0.1', '--no-mcp');
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: (value: string) => sessionStorage.setItem('copied', value) },
      });
    });
    const rows = page.locator('dialog#tb-token dl');
    for (const [id, value, copy] of [
      [
        'font.h32',
        'font-size: var(--font-h32-font-size);\nline-height: var(--font-h32-line-height);\nfont-weight: var(--font-h32-font-weight);',
      ],
      ['space.gap', '--space-gap', 'var(--space-gap)'],
      [`space.${longName}`, `--space-${longName}`, `var(--space-${longName})`],
    ]) {
      await page.goto(origin + '/tokens/?token=' + id);
      await rows.waitFor();
      assert.deepEqual(await rows.locator('code').allTextContents(), [
        value,
        'use-' + id.replace('.', '-'),
      ]);
      assert.ok(
        await rows.evaluate((list) =>
          Array.from(list.querySelectorAll('code, button')).every((el) => {
            const rect = el.getBoundingClientRect();
            return rect.left >= 0 && rect.right <= innerWidth && el.scrollWidth <= el.clientWidth;
          })
        ),
        id
      );
      for (const [index, expected] of [copy ?? value, 'use-' + id.replace('.', '-')].entries()) {
        await rows.locator('button').nth(index).click();
        assert.equal(await page.evaluate(() => sessionStorage.getItem('copied')), expected);
      }
    }
    await page.close();
  }
});

it(
  'reports clipboard failures and allows retry in a narrow card',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Copy',
        source: ['tokens.json'],
        locale: 'ru',
        locales: ['ru', 'en'],
      },
      'tokens.json': { space: { gap: { $type: 'dimension', $value: px(8) } } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(30000);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        get: () =>
          sessionStorage.getItem('missing')
            ? undefined
            : {
                writeText: async (value: string) => {
                  if (sessionStorage.getItem('denied'))
                    throw new DOMException('Denied', 'NotAllowedError');
                  sessionStorage.setItem('copied', value);
                },
              },
      });
    });
    for (const en of [false, true]) {
      // Проверка буфера начинается после загрузки страницы и карточки. Холодная сборка dev может идти дольше проверки клика.
      await page.goto(origin + (en ? '/en' : '') + '/tokens/?token=space.gap', {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      const button = page.locator('dialog#tb-token dl button').first();
      const success = page.getByText(en ? 'Copied' : 'Скопировано', { exact: true });
      const error = page
        .getByRole('alert')
        .filter({ hasText: en ? 'Could not copy' : 'Не удалось скопировать' });
      await button.press('Enter');
      await success.waitFor();
      for (const reason of ['denied', 'missing']) {
        await page.evaluate((key) => {
          sessionStorage.setItem(key, '1');
          sessionStorage.removeItem('copied');
        }, reason);
        await button.press('Space');
        await error.waitFor();
        await success.waitFor({ state: 'hidden' });
        await page.waitForTimeout(250);
        assert.ok(
          await error.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return (
              rect.left >= 0 &&
              rect.right <= innerWidth &&
              el.contains(
                document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
              )
            );
          })
        );
        assert.ok(await button.evaluate((el) => el === document.activeElement));
        assert.equal(await page.evaluate(() => sessionStorage.getItem('copied')), null);
        await page.evaluate((key) => sessionStorage.removeItem(key), reason);
        await page.keyboard.press('Enter');
        await success.waitFor();
        await error.waitFor({ state: 'hidden' });
        assert.equal(
          await page.evaluate(() => sessionStorage.getItem('copied')),
          'var(--space-gap)'
        );
      }
    }
  }
);

it(
  'explains unavailable token links without disclosing hidden tokens',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Links',
        source: ['tokens.json'],
        locale: 'ru',
        locales: ['ru', 'en'],
        sections: [{ id: 'internal', tokens: ['private'], hidden: true }],
      },
      'tokens.json': {
        space: { sm: { $type: 'dimension', $value: px(4) } },
        private: { gap: { $type: 'dimension', $value: px(731) } },
      },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    for (const mode of ['start', 'dev'] as const) {
      if (mode === 'start') {
        const build = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--no-mcp');
        assert.equal(build.status, 0, build.stderr || build.stdout);
      }
      const origin = await startTokenbook(t, dir, mode, '--host', '127.0.0.1', '--no-mcp');
      const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
      page.setDefaultTimeout(6000);
      page.setDefaultNavigationTimeout(30000);
      const card = page.locator('dialog#tb-token');
      const url = origin + (mode === 'dev' ? '' : '/en') + '/tokens/?from=email';
      let requests = 0;
      await page.route('**/tokenbook-cards/**', (route) => {
        requests++;
        return requests === 1 ? route.abort() : route.continue();
      });
      for (const id of mode === 'dev' ? ['space.old'] : ['space.old', 'private.gap']) {
        await page.goto(url + '&token=' + id + '#space');
        await card
          .getByText(
            mode === 'dev'
              ? 'Токен по этой ссылке недоступен.'
              : 'The token at this link is unavailable.'
          )
          .waitFor();
        assert.doesNotMatch(await card.innerText(), /space\.old|private\.gap|731px/);
        assert.equal(requests, 0);
        if (mode === 'dev') await page.keyboard.press('Escape');
        else await card.getByRole('button', { name: 'Close' }).first().click();
        await card.waitFor({ state: 'hidden' });
        assert.equal(page.url(), url + '#space');
      }
      await page.locator('a[href*="token=space.sm"]').first().click();
      if (mode === 'start') await card.getByRole('button', { name: 'Retry' }).click();
      await card.getByText('4px', { exact: true }).first().waitFor();
      if (mode === 'dev') {
        await page.goto(url + '&token=space.sm&edit=space.sm#space');
        const field = page.locator('dialog[open] input[value="4px"]').first();
        await field.fill('12px');
        writeFileSync(
          join(dir, 'tokens.json'),
          JSON.stringify({ space: { md: { $type: 'dimension', $value: px(8) } } })
        );
        await page.locator('a[href*="token=space.md"]').first().waitFor({ state: 'attached' });
        await card.waitFor({ state: 'hidden' });
        assert.equal(await page.locator('dialog[open] input[value="12px"]').count(), 1);
      }
      await page.close();
    }
  }
);

it('locks a saved token form until the refreshed card arrives', { timeout: 90_000 }, async (t) => {
  const dir = await fixture({
    'tokenbook.config.json': { title: 'Create', source: ['tokens.json'], locale: 'ru' },
    'tokens.json': { space: { sm: { $type: 'dimension', $value: px(4) } } },
  });
  symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
  const origin = await startTokenbook(t, dir, 'dev');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(10000);
  await page.goto(origin + '/tokens/?from=test#space');
  const create = page.locator('main').getByRole('button', { name: 'Создать токен' }).first();
  const dialog = page.locator('dialog#tb-token-create');
  const path = dialog.getByLabel('Путь токена');
  const save = dialog.getByRole('button', { name: 'Создать токен' });
  await create.click();
  await path.fill('space.sm');
  await dialog.getByRole('combobox').first().click();
  await page.getByText('dimension', { exact: true }).last().click();
  await dialog.getByLabel('Значение').fill('8px');
  await save.click();
  await dialog.getByRole('alert').waitFor();
  await path.fill('space.gap');
  let release = Promise.withResolvers<void>();
  let writes = 0;
  let refreshes = 0;
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (req.headers().rsc) {
      refreshes++;
      await release.promise;
    }
    if (req.method() === 'POST' && req.postData()?.includes('token-create')) writes++;
    await route.continue();
  });
  await save.click();
  await page.waitForURL(origin + '/tokens/?from=test&token=space.gap#space');
  await page.waitForTimeout(550);
  try {
    assert.ok(!(await path.isVisible()) || !(await path.isEditable()));
    await page.getByRole('status').filter({ hasText: 'Токен создан' }).waitFor();
    assert.equal(await page.getByText('Токен по этой ссылке недоступен.').isVisible(), false);
    await page.keyboard.press('Enter');
    assert.equal(writes, 1);
    assert.equal(refreshes, 1);
  } finally {
    release.resolve();
  }
  const card = page.locator('dialog#tb-token');
  await card.getByRole('heading', { name: 'space.gap' }).waitFor();
  await card.getByText('8px', { exact: true }).first().waitFor();
  assert.equal(writes, 1);
  assert.equal(page.url(), origin + '/tokens/?from=test&token=space.gap#space');
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'hidden' });
  await create.click();
  assert.equal(await path.inputValue(), '');
  assert.ok(await path.isEditable());

  await page.setViewportSize({ width: 1280, height: 812 });
  await path.fill('space.second');
  await dialog.getByRole('combobox').first().click();
  await page.getByText('dimension', { exact: true }).last().click();
  await dialog.getByLabel('Значение').fill('12px');
  release = Promise.withResolvers<void>();
  const refreshing = page.waitForRequest((request) => Boolean(request.headers().rsc));
  await save.click();
  await refreshing;
  try {
    await dialog.getByRole('status').filter({ hasText: 'Токен создан' }).waitFor();
    await page.waitForTimeout(500);
    await dialog.getByRole('button', { name: 'Закрыть' }).last().click();
    await dialog.waitFor({ state: 'hidden', timeout: 1500 });
    assert.equal(page.url(), origin + '/tokens/?from=test#space');
    // Удерживаем ответ дольше цикла проверки версии (1250 + 300 мс).
    await page.waitForTimeout(1700);
    assert.equal(refreshes, 2);
    assert.equal(page.url(), origin + '/tokens/?from=test#space');
  } finally {
    release.resolve();
  }
  await page.locator('a[href*="token=space.second"]').first().waitFor();
  assert.equal(page.url(), origin + '/tokens/?from=test#space');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(writes, 2);
  assert.equal(refreshes, 2);
  await page.locator('a[href*="token=space.second"]').first().click();
  await card.getByText('12px', { exact: true }).first().waitFor();
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'hidden' });
  await create.click();
  assert.equal(await path.inputValue(), '');
  assert.ok(await path.isEditable());
});

it(
  'explains create errors in the selected language and keeps the draft',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Create',
        source: ['tokens.json'],
        locale: 'ru',
        locales: ['ru', 'en'],
      },
      'tokens.json': { space: { sm: { $type: 'dimension', $value: px(4) } } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(8000);
    page.setDefaultNavigationTimeout(30000);
    const file = join(dir, 'tokens.json');
    for (const en of [false, true]) {
      const before = readFileSync(file, 'utf8');
      await page.goto(origin + (en ? '/en' : '') + '/tokens/?new-token=1');
      const dialog = page.locator('dialog#tb-token-create');
      const path = dialog.getByLabel(en ? 'Token path' : 'Путь токена');
      const value = dialog.getByLabel(en ? 'Value' : 'Значение');
      const save = dialog.getByRole('button', { name: en ? 'Create token' : 'Создать токен' });
      const error = dialog.getByRole('alert');
      await path.fill('space.sm');
      await dialog.getByRole('combobox').first().click();
      await page.getByText('dimension', { exact: true }).last().click();
      await value.fill('8px');
      await save.click();
      assert.match(await error.innerText(), en ? /different path/ : /другой путь/);
      assert.equal(await path.inputValue(), 'space.sm');
      assert.equal(await value.inputValue(), '8px');
      const id = en ? 'space.next' : 'space.gap';
      await path.fill(id);
      await value.fill('oops');
      await save.click();
      await error.filter({ hasText: en ? 'Enter a size' : 'Введите размер' }).waitFor();
      assert.match(await error.innerText(), /8px/);
      assert.equal(await path.inputValue(), id);
      assert.equal(await value.inputValue(), 'oops');
      assert.equal(readFileSync(file, 'utf8'), before);
      await value.fill('8px');
      await save.click();
      await page.locator('dialog#tb-token').getByRole('heading', { name: id }).waitFor();
      assert.deepEqual(
        JSON.parse(readFileSync(file, 'utf8')).space[id.split('.')[1]].$value,
        px(8)
      );
    }
  }
);

it('keeps both token drafts when a theme reference is unknown', { timeout: 90_000 }, async (t) => {
  const dir = await fixture({
    'tokenbook.config.json': {
      title: 'Theme links',
      source: ['base.json'],
      locale: 'ru',
      locales: ['ru', 'en'],
      themes: { light: ['light.json'], dark: ['dark.json'] },
    },
    'base.json': { space: { $type: 'dimension', sm: { $value: px(4) }, md: { $value: px(16) } } },
    'light.json': {},
    'dark.json': { space: { sm: { $value: px(8) } } },
  });
  symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
  const origin = await startTokenbook(t, dir, 'dev');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 812 } });
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(30000);
  const files = ['base.json', 'light.json', 'dark.json'].map((name) => join(dir, name));
  const before = files.map((path) => readFileSync(path, 'utf8'));
  const dialog = page.locator('dialog#tb-token-edit');
  for (const en of [false, true]) {
    await page.goto(origin + (en ? '/en' : '') + '/tokens/?edit=space.sm&token=space.sm');
    const base = dialog.getByRole('textbox', { name: en ? /^Value/ : /^Значение/ });
    const dark = dialog.getByRole('textbox', { name: en ? 'Dark' : 'Тёмная' });
    const save = dialog.getByRole('button', { name: en ? 'Save' : 'Сохранить', exact: true });
    await base.fill('6px');
    await dark.fill('{space.missing}');
    await save.click();
    const error = await dialog.getByRole('alert').innerText();
    assert.match(error, en ? /“space\.missing”/ : /\{space\.missing\}/);
    assert.match(error, en ? /existing token/ : /существующий токен/);
    assert.equal(await base.inputValue(), '6px');
    assert.equal(await dark.inputValue(), '{space.missing}');
    assert.deepEqual(
      files.map((path) => readFileSync(path, 'utf8')),
      before
    );
    if (!en) continue;
    await dark.fill('{space.md}');
    await save.click();
    await dialog.waitFor({ state: 'hidden' });
  }
  await page.reload();
  const card = page.locator('dialog#tb-token');
  for (const value of ['6px', '16px'])
    await card.getByText(value, { exact: true }).first().waitFor();
  assert.deepEqual(JSON.parse(readFileSync(files[0], 'utf8')).space.sm.$value, px(6));
  assert.equal(JSON.parse(readFileSync(files[2], 'utf8')).space.sm.$value, '{space.md}');
});

it('returns from rule editing to the current token card only', { timeout: 90_000 }, async (t) => {
  const dir = await fixture({
    'tokenbook.config.json': { title: 'Rules', source: ['tokens.json'], locale: 'ru' },
    'tokens.json': { space: { sm: { $type: 'dimension', $value: px(4) } } },
  });
  symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
  const origin = await startTokenbook(t, dir, 'dev');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(6000);
  page.setDefaultNavigationTimeout(30000);
  const url = origin + '/tokens/?from=test&token=space.sm#space';
  await page.goto(url);
  const card = page.locator('dialog#tb-token');
  const editor = page.locator('dialog#tb-rule');
  const add = card.getByRole('button', { name: 'Добавить правило: space.sm' });
  const edit = card.getByRole('button', { name: 'Редактировать правила: space.sm' });
  const file = join(dir, 'rules/space.sm.md');
  for (const [action, text] of [
    ['create', 'First rule'],
    ['cancel', 'Discard'],
    ['escape', 'Discard'],
    ['update', 'Updated rule'],
    ['clear', ''],
  ]) {
    await (action === 'create' ? add : edit).click();
    await editor.locator('textarea').first().fill(text);
    await card.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('dialog[open]').count(), 1);
    if (action === 'escape') await page.keyboard.press('Escape');
    else
      await editor
        .getByRole('button', { name: action === 'cancel' ? 'Отмена' : 'Сохранить', exact: true })
        .click();
    await editor.waitFor({ state: 'hidden' });
    await card.waitFor({ timeout: 3500 });
    assert.equal(page.url(), url);
    if (action === 'clear') {
      await add.waitFor();
      assert.equal(readFileSync(file, 'utf8'), '');
    } else {
      const expected = action === 'update' ? text : 'First rule';
      await card.getByText(expected, { exact: true }).waitFor();
      assert.equal(readFileSync(file, 'utf8').trim(), expected);
    }
    assert.ok(await card.evaluate((el) => el.contains(document.activeElement)), action);
  }
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'hidden' });
  await page
    .locator('main')
    .getByRole('button', { name: /Добавить правило/ })
    .first()
    .click();
  await editor.waitFor();
  await page.keyboard.press('Escape');
  await editor.waitFor({ state: 'hidden' });
  assert.equal(page.url(), origin + '/tokens/?from=test#space');
  assert.equal(await page.locator('dialog[open]').count(), 0);

  await page.locator('a[href*="token=space.sm"]').first().click();
  await add.click();
  await editor.waitFor();
  await page.goBack();
  await page.waitForURL(origin + '/tokens/?from=test#space');
  if (await editor.isVisible()) await page.keyboard.press('Escape');
  await editor.waitFor({ state: 'hidden' });
  assert.equal(page.url(), origin + '/tokens/?from=test#space');
  assert.equal(await page.locator('dialog[open]').count(), 0);
});

it(
  'opens a token once from either tile control without losing the URL',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Tile',
        locale: 'ru',
        source: ['tokens.json'],
        basePath: '/docs',
      },
      'tokens.json': { space: { gap: { $type: 'dimension', $value: px(8) } } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    for (const mode of ['dev', 'start'] as const) {
      if (mode === 'start') {
        const build = cli('build', '--config', join(dir, 'tokenbook.config.json'), '--no-mcp');
        assert.equal(build.status, 0, build.stderr || build.stdout);
      }
      const origin = await startTokenbook(t, dir, mode, '--host', '127.0.0.1', '--no-mcp');
      const page = await browser.newPage();
      page.setDefaultTimeout(7000);
      page.setDefaultNavigationTimeout(30000);
      const url = origin + '/docs/tokens/?from=guide&tag=a&tag=b#space';
      const card = page.locator('dialog#tb-token');
      const link = page.locator('main a[href*="token=space.gap"]').first();
      const button = page.getByRole('button', { name: 'Открыть токен: space.gap' });
      for (const width of [375, 1280]) {
        await page.setViewportSize({ width, height: 812 });
        await page.goto(url);
        await button.waitFor();
        for (const control of [link, button]) {
          await control.press('Enter');
          await card.getByText('8px', { exact: true }).first().waitFor();
          assert.equal(page.url(), url.replace('#space', '&token=space.gap#space'));
          await page.keyboard.press('Escape');
          await card.waitFor({ state: 'hidden' });
          assert.equal(page.url(), url);
          assert.ok(await control.evaluate((el) => el === document.activeElement));
        }
        await button.press('Enter');
        await card.waitFor();
        await page.goBack();
        await card.waitFor({ state: 'hidden' });
        assert.equal(page.url(), url);
        assert.ok(await button.evaluate((el) => el === document.activeElement));
      }
      await page.goto(origin + '/docs/');
      await page.locator('main a[href="/docs/tokens/#space"]').first().click();
      await button.press('Enter');
      await card.waitFor();
      await page.goBack();
      await card.waitFor({ state: 'hidden' });
      assert.equal(page.url(), origin + '/docs/tokens/#space');
      await page.goBack();
      await page.waitForURL(origin + '/docs/');
      await page.close();
    }
  }
);

it(
  'resets only the file scroll when switching CSS and context tabs',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Files',
        source: ['tokens.json'],
        locale: 'ru',
        generate: [{ format: 'tailwind' }, { format: 'css' }],
      },
      'tokens.json': {
        space: {
          $type: 'dimension',
          ...Object.fromEntries(
            Array.from({ length: 250 }, (_, n) => ['size' + n, { $value: px(n) }])
          ),
        },
      },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(30000);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: (text: string) => sessionStorage.setItem('copied', text) },
      });
    });
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 812 });
      for (const [path, first, second] of [
        ['css', 'theme.css', 'tokens.css'],
        ['ai', 'llms-full.txt', 'tokens.md'],
      ]) {
        const url = origin + '/' + path + '/?from=test';
        await page.goto(url);
        const tab = page.getByRole('tab', { name: first, exact: true });
        const next = page.getByRole('tab', { name: second, exact: true });
        const pre = page.locator('main pre').last();
        // Дожидаемся смены файла, иначе первая гидратация может заменить прокрученный pre.
        await page.locator('dialog[aria-label="Поиск"]').first().waitFor({ state: 'attached' });
        await next.click();
        await next.and(page.locator('[aria-selected="true"]')).waitFor();
        await tab.click();
        await tab.and(page.locator('[aria-selected="true"]')).waitFor();
        await tab.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await pre.evaluate((el) => (el.scrollTop = 3200));
        assert.equal(await pre.evaluate((el) => el.scrollTop), 3200);
        const before = await pre.textContent();
        const y = await page.evaluate(() => scrollY);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await next.and(page.locator('[aria-selected="true"]')).waitFor();
        assert.notEqual(await pre.textContent(), before);
        assert.equal(await pre.evaluate((el) => el.scrollTop), 0);
        assert.equal(await page.evaluate(() => scrollY), y);
        assert.ok(await next.evaluate((el) => el === document.activeElement));
        assert.equal(page.url(), url);
        await pre.evaluate((el) => (el.scrollTop = 1500));
        await pre
          .locator('..')
          .getByRole('button', { name: /Скопировать/ })
          .click();
        assert.equal(
          await page.evaluate(() => sessionStorage.getItem('copied')),
          await pre.textContent()
        );
        assert.equal(await pre.evaluate((el) => el.scrollTop), 1500);
      }
    }
  }
);

it('protects unsaved settings on links, Back and reload', { timeout: 90_000 }, async (t) => {
  const dir = await fixture({
    'tokenbook.config.json': {
      title: 'Studio',
      source: ['tokens.json'],
      locale: 'ru',
      locales: ['ru', 'en'],
    },
    'tokens.json': { space: { gap: { $type: 'dimension', $value: px(8) } } },
  });
  const file = join(dir, 'tokenbook.config.json');
  const before = readFileSync(file, 'utf8');
  symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
  const origin = await startTokenbook(t, dir, 'dev');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 812 } });
  page.setDefaultTimeout(7000);
  page.setDefaultNavigationTimeout(30000);
  const prompts: string[] = [];
  let leave = false;
  page.on('dialog', async (dialog) => {
    prompts.push(dialog.type() === 'beforeunload' ? dialog.type() : dialog.message());
    if (leave) await dialog.accept();
    else await dialog.dismiss();
  });
  await page.goto(origin + '/tokens/');
  await page.locator('a[href="/settings/"]:visible').first().click();
  const title = page.getByRole('textbox', { name: 'Название', exact: true });
  const tokens = page.locator('a[href="/tokens/"]:visible').first();
  await title.fill('Studio Draft');
  await page.getByRole('tab', { name: 'Импорт' }).click();
  await page.getByRole('tab', { name: 'Основное' }).click();
  assert.equal(await title.inputValue(), 'Studio Draft');
  assert.equal(prompts.length, 0);
  await tokens.press('Enter');
  assert.match(prompts.at(-1) ?? '', /несохранённые настройки/i);
  assert.equal(await title.inputValue(), 'Studio Draft');
  await page.evaluate(() => history.back());
  await page.waitForTimeout(350);
  assert.equal(prompts.length, 2);
  assert.equal(await title.inputValue(), 'Studio Draft');
  await page.reload().catch(() => {});
  assert.equal(prompts.at(-1), 'beforeunload');
  assert.equal(await title.inputValue(), 'Studio Draft');
  leave = true;
  await tokens.click();
  await page.waitForURL(origin + '/tokens/');
  assert.equal(prompts.length, 4);
  assert.equal(readFileSync(file, 'utf8'), before);
  await page.goBack();
  assert.equal(await title.inputValue(), 'Studio');
  await title.fill('Reset this');
  await page.getByRole('button', { name: 'Сбросить', exact: true }).click();
  await tokens.click();
  await page.waitForURL(origin + '/tokens/');
  assert.equal(prompts.length, 4);
  await page.goBack();
  await title.fill('Saved title');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.getByText('Сохранено', { exact: true }).waitFor();
  await tokens.click();
  await page.waitForURL(origin + '/tokens/');
  assert.equal(prompts.length, 4);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).title, 'Saved title');
  await page.goto(origin + '/settings/?from=test#general');
  await title.fill('Another draft');
  leave = false;
  await page.getByRole('button', { name: 'Язык: Русский' }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  assert.equal(prompts.length, 5);
  await page.keyboard.press('/');
  const search = page.locator('dialog[open]');
  await search.locator('input').fill('space.gap');
  await search.getByRole('option').first().click();
  assert.equal(prompts.length, 6);
  await page.keyboard.press('Escape');
  await search.waitFor({ state: 'hidden' });
  assert.equal(await title.inputValue(), 'Another draft');
  assert.equal(page.url(), origin + '/settings/?from=test#general');
  leave = true;
  await page.getByRole('button', { name: 'Язык: Русский' }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.waitForURL(origin + '/en/settings/?from=test#general');
  const english = page.getByRole('textbox', { name: 'Title', exact: true });
  await english.fill('English draft');
  leave = false;
  await page.goBack({ timeout: 1500 }).catch(() => {});
  assert.match(prompts.at(-1) ?? '', /Unsaved settings/);
  assert.equal(await english.inputValue(), 'English draft');
  leave = true;
  await page.goBack();
  await title.waitFor();
  assert.equal(await title.inputValue(), 'Saved title');
});

it(
  'syncs the help ribbon when switching from desktop to mobile',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Help',
        locale: 'ru',
        locales: ['ru', 'en'],
        source: ['tokens.json'],
      },
      'tokens.json': { space: { gap: { $type: 'dimension', $value: px(8) } } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 812 } });
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(30000);
    const images: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('.webp')) images.push(request.url());
    });
    await page.goto(origin + '/help/#settings');
    const ribbon = page.locator('.tb-ribbon');
    const desktop = page.locator('.tb-scroll-y');
    await ribbon.locator('[aria-current][href$="#settings"]').waitFor({ state: 'attached' });
    await desktop.locator('a[href$="#tokens"]').press('Enter');
    await page.waitForURL(origin + '/help/#tokens');
    await desktop.locator('[aria-current="location"][href$="#tokens"]').waitFor();
    await page.setViewportSize({ width: 375, height: 812 });
    await ribbon.locator('[aria-current="location"][href$="#tokens"]').waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => {
      const rect = document.querySelector('.tb-ribbon [aria-current]')!.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth;
    });
    assert.equal(await ribbon.locator('[aria-current]').count(), 1);
    await ribbon.evaluate((nav) => {
      nav.scrollLeft = 18;
    });
    await page.setViewportSize({ width: 390, height: 812 });
    await page.waitForTimeout(200);
    assert.equal(await ribbon.evaluate((nav) => nav.scrollLeft), 18);
    assert.equal(await page.evaluate(() => scrollY), 0);
    for (const en of [false, true]) {
      if (en) {
        await page.setViewportSize({ width: 1280, height: 812 });
        await page.goto(origin + '/en/help/#settings-versions');
        await page.locator('dialog[aria-label="Search"]').first().waitFor({ state: 'attached' });
      }
      const versions = page.locator('#settings-versions');
      assert.ok((await versions.innerText()).length > 100);
      assert.equal(await versions.locator('details').count(), 0);
      assert.equal(images.length, 0);
    }
  }
);

it(
  'restores keyboard focus to the originating Markdown token link on Back',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': { title: 'Guide', locale: 'ru', source: ['tokens.json'] },
      'tokens.json': {
        space: { $type: 'dimension', sm: { $value: px(4) }, md: { $value: px(8) } },
      },
      'pages/guide.md':
        '# Guide\n\n' +
        'Intro\n\n'.repeat(35) +
        '{space.sm} {space.sm} {space.md}\n\n' +
        'Outro\n\n'.repeat(35),
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    page.setDefaultNavigationTimeout(30000);
    const url = origin + '/guide/?from=check#read';
    const links = page.locator('main .tb-prose a');
    for (const [width, index] of [
      [375, 0],
      [1280, 1],
    ]) {
      await page.setViewportSize({ width, height: 812 });
      await page.goto(url);
      await page.locator('dialog').first().waitFor({ state: 'attached' });
      assert.equal(await page.locator('main .tb-prose a:focus').count(), 0);
      const link = links.nth(index);
      await link.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await link.focus();
      const y = await page.evaluate(() => scrollY);
      await page.keyboard.press('Enter');
      const card = page.locator('dialog#tb-token');
      await card.getByText('4px', { exact: true }).first().waitFor();
      if (width === 375) {
        await page.keyboard.press('Escape');
        await card.waitFor({ state: 'hidden' });
      }
      await page.goBack();
      await page.waitForURL(url);
      await link.and(page.locator(':focus')).waitFor({ timeout: 3000 });
      assert.equal(await page.evaluate(() => scrollY), y);
      await page.keyboard.press('Tab');
      assert.ok(await links.nth(index + 1).evaluate((el) => el === document.activeElement));
      await page.reload();
      await page.locator('dialog').first().waitFor({ state: 'attached' });
      assert.equal(await page.locator('main .tb-prose a:focus').count(), 0);
    }
  }
);

it(
  'localizes the 404 navigation and page title for nested links',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Studio',
        source: ['tokens.json'],
        locale: 'ru',
        locales: ['ru', 'en'],
      },
      'tokens.json': { space: { sm: { $type: 'dimension', $value: px(4) } } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(7500);
    for (const en of [true, false]) {
      const home = origin + (en ? '/en/' : '/');
      const title = en ? 'Page not found' : 'Страница не найдена';
      for (const overview of [false, true]) {
        const response = await page.goto(home + 'unknown/nested/');
        assert.equal(response?.status(), 404);
        await page.getByRole('heading', { name: title }).waitFor();
        const section = page.locator('.tb-ribbon a[href$="#space"]');
        assert.equal(
          new URL((await section.getAttribute('href'))!, origin).href,
          home + 'tokens/#space'
        );
        await page
          .getByRole('button', { name: en ? 'Language: English' : 'Язык: Русский' })
          .waitFor();
        await page.getByRole('button', { name: en ? /^Search/ : /^Поиск/ }).waitFor();
        await page.waitForFunction((expected) => document.title === expected, title + ' — Studio');
        assert.equal(await page.locator('head title').count(), 1);
        assert.equal(await page.locator('html').getAttribute('lang'), en ? 'en' : 'ru');
        if (overview)
          await page
            .getByRole('link', { name: en ? 'Back to overview' : 'К обзору' })
            .press('Enter');
        else await section.press('Enter');
        await page.waitForURL(overview ? home : home + 'tokens/#space');
        await page.getByRole('heading', { name: title }).waitFor({ state: 'hidden' });
        assert.doesNotMatch(await page.title(), /Page not found|Страница не найдена/);
      }
    }
  }
);

it(
  'offers rule conflict choices only when the file is available',
  { timeout: 90_000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        title: 'Rules',
        locale: 'ru',
        locales: ['ru', 'en'],
        source: ['tokens.json'],
      },
      'tokens.json': { space: { sm: { $type: 'dimension', $value: px(4) } } },
      'rules/space.sm.md': 'Start.\n',
    });
    const file = join(dir, 'rules/space.sm.md');
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    for (const en of [false, true]) {
      const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
      page.setDefaultTimeout(7500);
      const mine = en ? 'English draft.' : 'Mine.';
      const disk = en ? 'Disk EN.' : 'Disk RU.';
      let writes = 0;
      let unavailable = en;
      await page.route('**/tokenbook-api/files**', async (route) => {
        const req = route.request();
        if (req.method() === 'POST' && req.postDataJSON().action === 'rule' && ++writes === 1) {
          writeFileSync(file, disk + '\n');
        }
        if (writes && unavailable && new URL(req.url()).searchParams.has('rule')) {
          return route.fulfill({ status: 503, json: { error: 'Read failed' } });
        }
        await route.continue();
      });
      await page.goto(origin + (en ? '/en' : '') + '/tokens/?token=space.sm');
      await page
        .getByRole('button', {
          name: en ? 'Edit rules: space.sm' : 'Редактировать правила: space.sm',
        })
        .click();
      const editor = page.locator('dialog#tb-rule');
      const draft = editor.locator('textarea').first();
      const save = editor.getByRole('button', { name: en ? 'Save' : 'Сохранить', exact: true });
      await draft.fill(mine);
      const failed = page.waitForResponse(
        (response) => response.request().method() === 'POST' && response.status() === 409
      );
      await save.click();
      await failed;
      if (en) {
        await editor.getByText(/Read failed/).waitFor();
        assert.match(await editor.innerText(), /reopen the rule/);
        assert.equal(await draft.inputValue(), mine);
        unavailable = false;
        await save.click();
      }
      await editor.getByText(en ? /Compare with file/ : /Сравнить с файлом/).click();
      assert.doesNotMatch(
        await editor.innerText(),
        /откройте правило заново|reopen the rule|Read failed/
      );
      assert.ok(await save.isDisabled());
      assert.equal(await draft.inputValue(), mine);
      assert.match(await editor.innerText(), en ? /Choose a version/ : /Выберите версию/);
      assert.equal(await editor.locator('details pre').innerText(), disk + '\n');
      await editor
        .getByRole('button', {
          name: en ? 'Replace draft with file version' : 'Продолжить с моими правками',
        })
        .click();
      assert.equal(await draft.inputValue(), en ? disk : mine);
      assert.equal(readFileSync(file, 'utf8'), disk + '\n');
      if (en) await draft.fill(disk + ' Updated.');
      await save.click();
      await editor.waitFor({ state: 'hidden' });
      assert.equal(readFileSync(file, 'utf8'), (en ? disk + ' Updated.' : mine) + '\n');
      await page.close();
    }
  }
);

it(
  'persists project link edits and enables a code audit from the empty report',
  { timeout: 90000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locale: 'en',
        locales: ['en'],
        sections: [
          { id: 'spacing', title: 'Spacing', tokens: ['gap'] },
          { id: 'private', title: 'Internal sizes', tokens: ['internal'] },
        ],
      },
      'tokens.json': {
        gap: { $type: 'dimension', $value: px(8) },
        internal: { $type: 'dimension', $value: px(13) },
      },
      'src/card.css': 'div { padding:var(--gap); margin:8px; }',
      'ignored.css': 'div { gap:8px; }',
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    page.setDefaultNavigationTimeout(30000);
    const config = () => JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8'));
    await page.goto(origin + '/settings/');
    await page.locator('dialog[aria-label="Search"]').first().waitFor({ state: 'attached' });
    await page.getByRole('button', { name: 'Add link' }).click();
    const dialog = page.getByRole('dialog', { name: /^(Add|Edit) link$/ });
    const address = 'https://example.com/guide';
    await dialog.getByLabel('Title').fill('Guide');
    await dialog.getByLabel('Address').fill(address);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Edit link' }).click();
    await dialog.getByLabel('Title').fill('Handbook');
    await dialog.getByRole('button', { name: 'Save' }).click();
    assert.equal(config().links, undefined);
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await save.click();
    await page.getByText('Saved', { exact: true }).first().waitFor();
    assert.deepEqual(config().links, [{ title: 'Handbook', url: address, hidden: true }]);
    await page.goto(origin + '/');
    const link = page.getByRole('link', { name: 'Handbook' });
    assert.equal(await link.count(), 0);
    await page.goto(origin + '/settings/');
    await page.locator('dialog[aria-label="Search"]').first().waitFor({ state: 'attached' });
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    await save.click();
    await page.getByText('Saved', { exact: true }).first().waitFor();
    await page.goto(origin + '/');
    assert.equal(await link.getAttribute('href'), address);
    await page.goto(origin + '/audit/');
    const paths = page.getByRole('textbox', { name: 'Folders and files with code' });
    const scan = page.getByRole('button', { name: 'Turn the check on' });
    await paths.waitFor();
    assert.ok(await scan.isDisabled());
    await paths.fill('missing');
    await scan.click();
    await page.getByText('The code at these paths could not be read. Check the paths.').waitFor();
    assert.deepEqual(config().usage, ['missing']);
    await paths.fill('src');
    await scan.click();
    await paths.waitFor({ state: 'hidden' });
    assert.deepEqual(config().usage, ['src']);
    await page.reload();
    await page
      .getByText(/src\/card.css/)
      .first()
      .waitFor({ state: 'attached' });
    assert.doesNotMatch((await page.locator('main').textContent()) ?? '', /ignored\.css/);
    assert.equal(config().links[0].title, 'Handbook');
    await page.goto(origin + '/settings/#publishing');
    const section = page.locator('main').getByText('Internal sizes', { exact: true });
    await section.click();
    await save.click();
    await page.getByText('Saved', { exact: true }).first().waitFor();
    assert.equal(config().sections[1].hidden, true);
    const published = async () => {
      const response = await page.request.get(origin + '/tokens.json');
      assert.ok(response.ok());
      return (await response.json()).tokens.map((token: { id: string }) => token.id);
    };
    assert.deepEqual(await published(), ['gap']);
    await page.reload();
    await section.click();
    await save.click();
    await page.getByText('Saved', { exact: true }).first().waitFor();
    assert.deepEqual(await published(), ['gap', 'internal']);
    assert.deepEqual(config().usage, ['src']);
  }
);

it(
  'renames a token with its rule and history and blocks deletion while referenced',
  { timeout: 90000 },
  async (t) => {
    const dir = await fixture({
      'tokenbook.config.json': {
        source: ['tokens.json'],
        locale: 'en',
        locales: ['en'],
        rules: ['rules/space.sm.md'],
      },
      'tokens.json': {
        space: { $type: 'dimension', sm: { $value: px(8) }, card: { $value: '{space.sm}' } },
      },
      'rules/space.sm.md': 'Use {space.sm}.\n',
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(8000);
    page.setDefaultNavigationTimeout(30000);
    await page.goto(origin + '/tokens/?edit=space.sm&token=space.sm');
    const dialog = page.getByRole('dialog', { name: 'Edit token' });
    await dialog.getByRole('textbox', { name: /^Name/ }).fill('xs');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForURL(/token=space.xs/);
    await page.reload();
    await page.getByText('Change history', { exact: true }).waitFor();
    assert.match(await page.getByRole('dialog').innerText(), /Renamed\s+space\.sm\s*→\s*space\.xs/);
    const file = join(dir, 'tokens.json');
    const saved = readFileSync(file, 'utf8');
    assert.equal(JSON.parse(saved).space.card.$value, '{space.xs}');
    assert.equal(existsSync(join(dir, 'rules/space.sm.md')), false);
    assert.equal(readFileSync(join(dir, 'rules/space.xs.md'), 'utf8'), 'Use {space.xs}.\n');
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8')).rules, [
      'rules/space.xs.md',
    ]);
    await page.goto(origin + '/tokens/?edit=space.xs');
    const remove = page.getByRole('button', { name: 'Delete token', exact: true });
    await remove.click();
    await page
      .getByRole('dialog', { name: 'Delete token' })
      .getByRole('button', { name: 'Delete token' })
      .click();
    await page
      .getByRole('dialog', { name: 'Delete token' })
      .getByRole('alert')
      .filter({ hasText: /space\.card/ })
      .waitFor();
    assert.equal(readFileSync(file, 'utf8'), saved);
    await page.goto(origin + '/tokens/?edit=space.card');
    await remove.click();
    await page
      .getByRole('dialog', { name: 'Delete token' })
      .getByRole('button', { name: 'Delete token' })
      .click();
    await page.waitForURL('**/tokens/');
    await page.reload();
    await page.locator('a[href*="token=space.xs"]').first().waitFor({ state: 'attached' });
    assert.equal(await page.locator('a[href*="token=space.card"]').count(), 0);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, 'utf8')).space).sort(), [
      '$type',
      'xs',
    ]);
  }
);

it(
  'offers theme files with their base and remembers the selection on reload',
  { timeout: 90000 },
  async (t) => {
    const files = initFiles({ title: 'Themes', locale: 'ru', tokens: 'starter' });
    const dir = await fixture({
      ...files,
      'tokens/brand.json': { brand: { $type: 'number', $value: 1 } },
      'tokens/themes/light.json': { action: { $type: 'number', $value: '{brand}' } },
      'tokens/themes/dark.json': { action: { $type: 'number', $value: 2 } },
    });
    await startOnboarding(dir, Object.keys(files), files);
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await page.goto(origin + '/welcome/?step=2');
    page.setDefaultTimeout(10000);
    const connect = page.getByRole('button', { name: 'Подключить', exact: true });
    const config = () => JSON.parse(readFileSync(join(dir, 'tokenbook.config.json'), 'utf8'));
    const dark = page.getByText('dark', { exact: true });
    await dark.waitFor();
    assert.equal(await page.getByLabel('Путь к файлам токенов').inputValue(), 'tokens/*.json');
    await page.getByText('tokens/themes/light.json', { exact: true }).waitFor();
    await connect.click();
    await page.getByRole('status').filter({ hasText: /: 2\./ }).waitFor();
    assert.deepEqual(config().themes, {
      light: ['tokens/themes/light.json'],
      dark: ['tokens/themes/dark.json'],
    });
    assert.equal(existsSync(join(dir, 'rules/index.md')), false);
    await dark.click();
    await connect.click();
    await page.getByRole('status').filter({ hasText: /: 2\./ }).waitFor();
    assert.deepEqual(config().themes, { light: ['tokens/themes/light.json'] });
    await page.reload();
    await dark.waitFor();
    assert.equal(await connect.isDisabled(), true);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByRole('button', { name: 'Дальше', exact: true }).click();
    await page.getByRole('button', { name: 'Открыть сайт' }).waitFor();
  }
);
