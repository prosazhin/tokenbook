import assert from 'node:assert/strict';
import { readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { chromium } from 'playwright';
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
    assert.equal(savedBrand.logo, 'tokenbook-logo.svg');
    assert.equal(savedBrand.logoDark, 'tokenbook-logo-dark.svg');
    await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
    await warning.waitFor({ state: 'hidden' });
    assert.deepEqual(pageErrors, []);
    await page.unroute('**/tokenbook-api/files**');
    // Дождаться обработки якоря клиентом до ввода в управляемое поле.
    await page.goto(`${origin}/ai/#mcp`);
    await page.locator('[role="tabpanel"]#mcp').waitFor();
    await page.getByRole('tab').first().click();
    const folder = page.getByRole('textbox', { name: 'Folder for the copies' });
    await folder.fill('unsaved');
    const config = join(dir, 'tokenbook.config.json');
    writeFileSync(
      config,
      JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), title: 'External change' })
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
  const origin = await startTokenbook(t, dir, 'start', '--host', '127.0.0.1', '--no-mcp');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  t.after(() => browser.close());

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

      await page.keyboard.type('space');
      const selected = search.getByRole('option', { selected: true });
      await selected.waitFor();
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
    await save.click();
    await result.waitFor({ timeout: 8000 });
    assert.match(readFileSync(join(dir, 'reset.css'), 'utf8'), /--gap:\s*4/);
    assert.deepEqual(JSON.parse(readFileSync(config, 'utf8')).generate, [
      { format: 'css', path: 'reset.css' },
    ]);
  }
);
