import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { contrastRatio } from '../dist/core/contrast.js';

export async function snapshots(address, output) {
  const url = new URL(address);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password
  )
    throw new Error('Pass the local changelog URL to snapshots.');
  // Старые ссылки на снимки передавали язык примера через параметр языка всего сайта.
  if (url.searchParams.has('lang') && !url.searchParams.has('previewLang')) {
    url.searchParams.set('previewLang', url.searchParams.get('lang'));
    url.searchParams.delete('lang');
  }
  const { chromium } = createRequire(join(process.cwd(), 'package.json'))('playwright');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TOKENBOOK_TEST_CHROMIUM,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
      reducedMotion: 'reduce',
    });
    await page.goto(url.href);
    const block = page.locator('[data-playground]');
    const summary = block.locator('summary');
    await summary.waitFor({ timeout: 15000 });
    if (!(await block.evaluate((el) => el.open))) await summary.click();
    await block.locator('iframe').first().waitFor({ timeout: 10000 });
    // Первый рендер может ещё показывать сравнение до проверки Git и файлов.
    await page
      .locator('[data-playground][data-stale="false"]')
      .waitFor({ state: 'visible', timeout: 15000 })
      .catch(() => {
        throw new Error('Wait for the comparison to refresh and try again.');
      });
    const report = {
      url: url.href,
      chromium: browser.version(),
      platform: process.platform,
      viewport: page.viewportSize(),
      selection: await block.evaluate((el) => ({ ...el.dataset })),
      versions: [],
    };
    if (url.searchParams.has('base') && report.selection.ref !== url.searchParams.get('base'))
      throw new Error('The preview did not load the requested Git revision.');
    if (url.searchParams.has('long') && report.selection.long !== 'true')
      throw new Error('The preview did not apply the long label.');
    for (const [key, value] of url.searchParams)
      if (
        ['mode', 'state', 'example', 'width', 'previewLang'].includes(key) &&
        report.selection[key === 'previewLang' ? 'lang' : key] !== value
      )
        throw new Error('Unknown preview selection: ' + key);
    if ((await block.locator('iframe').count()) !== 2)
      throw new Error('Both versions must include the selected theme.');
    if (!report.selection.revision || !report.selection.base || report.selection.stale !== 'false')
      throw new Error('Wait for the comparison to refresh and try again.');
    const images = [];
    // Раскрываем горизонтальную прокрутку только на время снимка. Ширина iframe остаётся прежней.
    if (Number(report.selection.width) > 0)
      await block.evaluate((el) => {
        for (const frame of el.querySelectorAll('iframe')) {
          frame.parentElement.style.overflow = 'visible';
          frame.parentElement.parentElement.style.overflow = 'visible';
          frame.parentElement.parentElement.parentElement.style.gridTemplateColumns = 'max-content';
        }
      });
    for (const frame of await block.locator('iframe').elementHandles()) {
      const child = await frame.contentFrame();
      if (!child) continue;
      await frame.waitForElementState('visible');
      // Chromium округляет границы снимка наружу. Фиксируем границы по целым пикселям.
      await frame.evaluate((el) => {
        const { left, top } = el.getBoundingClientRect();
        el.style.translate = Math.round(left) - left + 'px ' + (Math.round(top) - top) + 'px';
      });
      await page
        .waitForFunction((el) => el.dataset.verified === 'true', frame, { timeout: 5000 })
        .catch(() => {});
      if (report.selection.example === 'button') await child.locator('button').waitFor();
      // Storybook подтверждает переменные до монтирования самой истории.
      if (await child.locator('#storybook-root').count())
        await child
          .locator('#storybook-root > *')
          .first()
          .waitFor({ state: 'attached', timeout: 10000 });
      await child.evaluate(() => document.fonts.ready);
      const name = report.versions.length ? 'after.png' : 'before.png';
      const metrics = await child.evaluate(() => {
        const result = [];
        for (const el of document.querySelectorAll(
          'body, button, a[href], [role=button], [data-tokenbook-check]'
        )) {
          const box = el.getBoundingClientRect();
          if (!box.width || !box.height) continue;
          const style = getComputedStyle(el);
          const overflow = [el, ...el.querySelectorAll('span')].some(
            (item) =>
              item.clientWidth > 0 &&
              (item.scrollWidth > item.clientWidth + 1 || item.scrollHeight > item.clientHeight + 1)
          );
          result.push({
            element: el.getAttribute('data-tokenbook-check') || el.tagName,
            overflow,
            clipped:
              box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight,
            foreground: style.color,
            background: style.backgroundColor,
            disabled: el.matches(':disabled, [aria-disabled=true]'),
          });
        }
        return { width: innerWidth, height: innerHeight, result };
      });
      for (const item of metrics.result) {
        item.contrast =
          item.disabled || !/^rgb\(/.test(item.background)
            ? null
            : contrastRatio(item.foreground, item.background);
        item.below45 = item.contrast === null ? null : item.contrast < 4.5;
      }
      const verified = (await frame.getAttribute('data-verified')) === 'true';
      const png = await frame.screenshot({ animations: 'disabled' });
      if (
        Number(report.selection.width) &&
        (png.readUInt32BE(16) !== Number(report.selection.width) ||
          metrics.width !== Number(report.selection.width))
      )
        throw new Error('The rendered width differs from the requested width. Retry capture.');
      images.push(png);
      report.versions.push({
        name,
        title: await frame.getAttribute('title'),
        verified: verified && (await frame.getAttribute('data-verified')) === 'true',
        ...metrics,
      });
    }
    if (report.versions.length !== 2)
      throw new Error('Both versions must include the selected theme.');
    if (
      !(await block.evaluate(
        (el, selection) => JSON.stringify(el.dataset) === JSON.stringify(selection),
        report.selection
      ))
    )
      throw new Error('Comparison changed during capture. Run snapshots again.');
    await mkdir(output);
    for (const [index, image] of images.entries())
      await writeFile(join(output, report.versions[index].name), image);
    await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    return report;
  } finally {
    await browser.close();
  }
}
