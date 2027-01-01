import { pathToFileURL } from 'node:url';
import { createRequire, registerHooks } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
const dir = process.env.TB_COUNTERS;
// Keep the public Next bundle pristine for production assertions. Instrument only Node imports during this suite.
if (basename(dir) === 'node') {
  const compiled = pathToFileURL(join(dir, '../instrumented') + '/');
  const root = pathToFileURL(join(dir, '../work/dist') + '/').href;
  registerHooks({
    load(url, context, nextLoad) {
      if (url.startsWith(root) && url.endsWith('.js'))
        return {
          format: 'module',
          source: readFileSync(new URL(url.slice(root.length), compiled)),
          shortCircuit: true,
        };
      return nextLoad(url, context);
    },
  });
}
const save = (kind, id, data) => {
  if (data && Object.keys(data).length)
    writeFileSync(join(dir, kind + '-' + id + '.json'), JSON.stringify(data));
};
const id = randomUUID();
process.on('exit', () => save('node', id, globalThis.__coverage__));
// start and mcp can stop before the first timer tick. Preserve termination by signal.
if (process.argv[1]?.endsWith('/bin/tokenbook.mjs') && ['start', 'mcp'].includes(process.argv[2])) {
  process.once('SIGTERM', () => {
    save('node', id, globalThis.__coverage__);
    process.kill(process.pid, 'SIGTERM');
  });
}
// Серверы тестовых проектов завершаются по SIGTERM, не всегда через exit.
if (process.argv.includes('dev') || process.argv[1]?.includes('next/dist/'))
  setInterval(() => save('node', id, globalThis.__coverage__), 1500).unref();
const snapshots = process.argv.includes('snapshots');
if (snapshots || process.argv[1]?.endsWith('browser.spec.ts')) {
  const { chromium } = createRequire(process.argv[1])('playwright');
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (options) => {
    const browser = await launch(options);
    const flush = async (page) => {
      for (const frame of page.frames()) {
        if (frame.isDetached()) continue;
        try {
          save('chromium', randomUUID(), await frame.evaluate(() => globalThis.__coverage__));
        } catch (error) {
          if (frame.isDetached() || page.isClosed()) continue;
          if (!String(error).includes('Execution context was destroyed')) throw error;
          // The dev server may refresh the route between listing frames and reading them.
          await frame.waitForLoadState('domcontentloaded');
          save('chromium', randomUUID(), await frame.evaluate(() => globalThis.__coverage__));
        }
      }
    };
    const closeBrowser = browser.close.bind(browser);
    browser.close = async (...args) => {
      try {
        for (const context of browser.contexts())
          for (const page of context.pages()) if (!page.isClosed()) await flush(page);
      } finally {
        await closeBrowser(...args);
      }
    };
    const tracked = new WeakSet();
    for (const name of ['newPage', 'newContext']) {
      const create = browser[name].bind(browser);
      browser[name] = async (...args) => {
        const obj = await create(...args);
        const context = name === 'newPage' ? obj.context() : obj;
        if (tracked.has(context)) return obj;
        tracked.add(context);
        await context.exposeFunction('__saveTokenbookCoverage', (data) =>
          save('chromium', randomUUID(), data)
        );
        // Playwright serializes callback bodies without their module scope.
        if (snapshots) {
          const init = readFileSync(join(dirname(process.argv[1]), 'snapshots.mjs'), 'utf8').match(
            /^function (cov_\w+)\(\) \{[\s\S]*?\n\}\ncov_\w+\(\);/
          );
          if (!init) throw Error('Missing snapshot counters');
          await context.addInitScript({
            content: init[0] + '\nglobalThis.' + init[1] + ' = ' + init[1] + ';',
          });
        }
        await context.addInitScript(() => {
          const collect = () => {
            if (globalThis.__coverage__)
              void globalThis.__saveTokenbookCoverage(globalThis.__coverage__);
          };
          window.addEventListener('pagehide', collect);
          if (window.parent !== window) window.addEventListener('load', collect);
        });
        const attach = (page) => {
          // A pagehide binding can be destroyed with the frame before the payload arrives.
          for (const action of ['goto', 'reload', 'goBack', 'goForward', 'close']) {
            const perform = page[action].bind(page);
            page[action] = async (...args) => {
              if (!page.isClosed() && page.url() !== 'about:blank') await flush(page);
              return perform(...args);
            };
          }
        };
        if (name === 'newPage') attach(obj);
        else context.on('page', attach);
        return obj;
      };
    }
    return browser;
  };
}
