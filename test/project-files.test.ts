import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { updateToken } from '../src/core/edit.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { commitProjectFiles } from '../src/core/project-files.ts';
import { withProjectLock } from '../src/core/project-lock.ts';
import { modelTokens } from '../src/core/tree.ts';
import { fixture } from './helpers.ts';

describe('project file transaction', () => {
  it('retries a model read when a complete save happens between reading the base and theme', async (t) => {
    const dir = await fs.realpath(
      await fixture({
        'tokenbook.config.json': {
          source: ['base.json'],
          themes: { light: ['light.json'], dark: ['dark.json'] },
        },
        'base.json': { gap: { $type: 'number', $value: 1 } },
        'light.json': {},
        'dark.json': { gap: { $value: 2 } },
      })
    );
    const config = join(dir, 'tokenbook.config.json');
    const baseRead = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const { readFile } = fs;
    let paused = false;
    const mock = t.mock.method(fs, 'readFile', async (...args: Parameters<typeof readFile>) => {
      const contents = await readFile(...args);
      if (!paused && args[0] === join(dir, 'base.json')) {
        paused = true;
        baseRead.resolve();
        await resume.promise;
      }
      return contents;
    });
    syncBuiltinESMExports();
    const pending = loadTokenbook(config);
    try {
      await Promise.race([baseRead.promise, pending]);
      assert.ok(paused);
      await updateToken(config, 'gap', 'number', {
        values: { 'base.json': '3', 'dark.json': '4' },
      });
      resume.resolve();
      const { light, dark } = modelTokens(await pending)[0].token.modes;
      assert.deepEqual([light.css, dark.css], ['3', '4']);
    } finally {
      resume.resolve();
      mock.mock.restore();
      syncBuiltinESMExports();
      await pending.catch(() => undefined);
    }
  });

  it('keeps a successful save readable when cleanup of the committed journal fails', async (t) => {
    const dir = await fs.realpath(
      await fixture({
        'tokenbook.config.json': { source: ['tokens.json'] },
        'tokens.json': { gap: { $type: 'number', $value: 1 } },
      })
    );
    const config = join(dir, 'tokenbook.config.json');
    const cleanup = join(dir, '.tokenbook', 'write-transaction-cleanup');
    const { rm } = fs;
    const cleanupMock = t.mock.method(fs, 'rm', async (...args: Parameters<typeof rm>) => {
      if (
        args[0] === cleanup &&
        (await fs.stat(join(cleanup, 'committed')).catch(() => undefined))
      ) {
        throw Object.assign(new Error('injected cleanup failure'), { code: 'EACCES' });
      }
      return rm(...args);
    });
    const warning = t.mock.method(console, 'warn', () => {});
    syncBuiltinESMExports();
    try {
      await updateToken(config, 'gap', 'number', { values: { 'tokens.json': '2' } });
      assert.match(
        String(warning.mock.calls[0].arguments[0]),
        /Changes saved.*injected cleanup failure/
      );
      const current = await loadTokenbook(config);
      assert.equal(modelTokens(current)[0].token.modes.default.css, '2');
      assert.ok(await fs.stat(cleanup));
    } finally {
      cleanupMock.mock.restore();
      warning.mock.restore();
      syncBuiltinESMExports();
    }
    await updateToken(config, 'gap', 'number', { values: { 'tokens.json': '3' } });
    assert.deepEqual(
      (await fs.readdir(join(dir, '.tokenbook'))).filter((file) => file !== 'write-revision'),
      []
    );
    assert.equal(modelTokens(await loadTokenbook(config))[0].token.modes.default.css, '3');
  });

  for (const phase of ['backup', 'stage', 'before', 'replace', 'create', 'delete', 'after']) {
    it(`restores the original state when ${phase} fails`, async (t) => {
      const dir = await fs.realpath(await fixture({ 'a.json': 'before', 'b.json': 'removed' }));
      const replaced = join(dir, 'a.json');
      const removed = join(dir, 'b.json');
      const added = join(dir, 'nested/c.json');
      const failure = new Error(`injected ${phase} failure`);
      const { writeFile, rename, link } = fs;
      const mocks = [
        t.mock.method(fs, 'writeFile', async (...args: Parameters<typeof writeFile>) => {
          const file = String(args[0]);
          if (phase === 'backup' && file.endsWith('.tokenbook.bak')) throw failure;
          if (phase === 'stage' && dirname(file) === dirname(added)) throw failure;
          return writeFile(...args);
        }),
        t.mock.method(fs, 'rename', async (...args: Parameters<typeof rename>) => {
          if (phase === 'delete' && args[0] === removed && String(args[1]).endsWith('.prior'))
            throw failure;
          return rename(...args);
        }),
        t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
          if (
            (phase === 'create' && args[1] === added) ||
            (phase === 'replace' && args[1] === replaced && String(args[0]).endsWith('.tmp'))
          )
            throw failure;
          return link(...args);
        }),
      ];
      syncBuiltinESMExports();
      try {
        await assert.rejects(
          withProjectLock(dir, () =>
            commitProjectFiles(
              [
                { file: replaced, before: 'before', after: 'after' },
                { file: added, before: null, after: 'added' },
                { file: removed, before: 'removed', after: null },
              ],
              {
                verifyBefore: async () => {
                  if (phase === 'before') throw failure;
                },
                verifyAfter: async () => {
                  if (phase === 'after') throw failure;
                },
              }
            )
          ),
          (error) => error === failure
        );
      } finally {
        for (const { mock } of mocks) mock.restore();
        syncBuiltinESMExports();
      }
      assert.deepEqual((await fs.readdir(dir)).sort(), [
        '.tokenbook',
        'a.json',
        'b.json',
        ...(phase === 'backup' ? [] : ['nested']),
      ]);
      if (phase !== 'backup') assert.deepEqual(await fs.readdir(dirname(added)), []);
      assert.deepEqual(
        (await fs.readdir(join(dir, '.tokenbook'))).filter((file) => file !== 'write-revision'),
        []
      );
      assert.equal(await fs.readFile(replaced, 'utf8'), 'before');
      assert.equal(await fs.readFile(removed, 'utf8'), 'removed');
    });
  }
});
