import assert from 'node:assert/strict';
import { join } from 'node:path';
import { it } from 'node:test';
import { chromium } from 'playwright';
import { cli, fixture, px, startTokenbook } from './helpers.ts';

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
      await page.keyboard.press('ArrowRight');
      await card.getByRole('heading', { name: 'space.large', exact: true }).waitFor();
      await page.keyboard.press('ArrowLeft');
      await card.getByRole('heading', { name: 'space.medium', exact: true }).waitFor();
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
});
