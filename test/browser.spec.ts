import assert from 'node:assert/strict';
import { readFileSync, symlinkSync } from 'node:fs';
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
        context: { dir: '.', sync: true },
      },
      'tokens.json': { gap: { $type: 'number', $value: 4 } },
    });
    symlinkSync(join(process.cwd(), 'node_modules'), join(dir, 'node_modules'), 'junction');
    const origin = await startTokenbook(t, dir, 'dev');
    const browser = await chromium.launch({ headless: true });
    t.after(() => browser.close());

    const page = await browser.newPage();
    await page.goto(`${origin}/settings/`);
    const title = page.getByRole('textbox', { name: 'Title', exact: true });
    await title.fill('Saved title');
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
    await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
    await warning.waitFor({ state: 'hidden' });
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
  const browser = await chromium.launch({ headless: true });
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
