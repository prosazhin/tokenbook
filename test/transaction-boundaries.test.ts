import { it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdir,
  readFile,
  writeFile,
  symlink,
  readlink,
  realpath,
  readdir,
  unlink,
  stat,
} from 'node:fs/promises';
import { join } from 'node:path';
import { fixture } from './helpers.ts';
import {
  withProjectLock,
  lockedProjectRoot,
  readProjectSnapshot,
} from '../src/core/project-lock.ts';
import {
  recoverProjectJournal,
  hasProjectRecovery,
  fileFingerprint,
} from '../src/core/project-recovery.ts';
import {
  projectTokenFiles,
  planProjectChange,
  commitProjectFiles,
  snapshotProjectFile,
  verifyProjectFile,
} from '../src/core/project-files.ts';

it('rejects conflicting real paths, deleted snapshots and retargeted links without altering either source', async () => {
  const root = await realpath(await fixture({ 'a.json': 'one', 'b.json': 'two' }));
  const alias = join(root, 'alias.json'),
    a = join(root, 'a.json'),
    b = join(root, 'b.json');
  await symlink('a.json', alias);
  const first = await planProjectChange(alias, 'three', root);
  const other = await planProjectChange(a, 'four', root);
  const snapshot = await snapshotProjectFile(alias);
  await assert.rejects(projectTokenFiles([first, other]), /Multiple planned files/);
  await unlink(alias);
  await assert.rejects(verifyProjectFile(snapshot), /changed while saving/);
  await symlink('b.json', alias);
  await assert.rejects(projectTokenFiles([first]), /changed while saving/);
  await assert.rejects(
    withProjectLock(root, () => commitProjectFiles([first])),
    /changed while saving/
  );
  const removal = await planProjectChange<string>(a, null, root);
  const future = await projectTokenFiles([removal]);
  await assert.rejects(future.readTokenFile(a), /scheduled for removal/);
  assert.equal(await readFile(a, 'utf8'), 'one');
  assert.equal(await readFile(b, 'utf8'), 'two');
  assert.equal(await readlink(alias), 'b.json');
  assert.equal(await hasProjectRecovery(root), false);
});

it('preserves late files on optional creation and rolls back a replacement link after verification fails', async () => {
  const root = await realpath(await fixture({ original: 'one', other: 'two' }));
  const file = join(root, 'file'),
    alias = join(root, 'link');
  await symlink('original', alias);
  const entry = { file, before: null, after: 'generated', skipExisting: true };
  await withProjectLock(root, async () => {
    const result = await commitProjectFiles([entry], {
      verifyBefore: () => writeFile(file, 'user', { flag: 'wx' }),
    });
    assert.deepEqual(result, { written: [], skipped: [file] });
    await assert.rejects(
      commitProjectFiles([{ ...entry, skipExisting: false }]),
      /changed while saving/
    );
    const link = { file: alias, before: { link: 'original' }, after: { link: 'other' } };
    await assert.rejects(
      commitProjectFiles([link], {
        verifyAfter: async () => {
          assert.equal(await readlink(alias), 'other');
          throw new Error('failed check');
        },
      }),
      /failed check/
    );
    assert.equal(await readlink(alias), 'original');
    assert.equal(await readFile(file, 'utf8'), 'user');
    assert.equal(await hasProjectRecovery(root), false);
    await commitProjectFiles([link]);
    assert.equal(await readFile(alias, 'utf8'), 'two');
  });
  assert.equal(await readFile(join(root, 'original'), 'utf8'), 'one');
});

it('takes over an abandoned lock, keeps nested access and releases it even on rejection', async (t) => {
  const root = await realpath(
    await fixture({ '.tokenbook/import.lock/123456-import-lock-prior': '' })
  );
  assert.throws(lockedProjectRoot, /require a project lock/);
  const probe = t.mock.method(process, 'kill', (pid: number, signal: unknown) => {
    assert.equal(pid, 123456);
    assert.equal(signal, 0);
    throw Object.assign(new Error('gone'), { code: 'ESRCH' });
  });
  await assert.rejects(
    withProjectLock(root, () =>
      withProjectLock(root, async () => {
        assert.equal(lockedProjectRoot(), root);
        assert.equal(await readProjectSnapshot(root, async () => lockedProjectRoot()), root);
        throw new Error('write rejected');
      })
    ),
    /write rejected/
  );
  assert.equal(probe.mock.callCount(), 1);
  assert.deepEqual(await readdir(join(root, '.tokenbook')), []);
});

it('times out on a busy lock without removing the current owner or staged debris', async (t) => {
  const root = await fixture({ '.tokenbook/import.lock/not-owned': '' });
  let clock = 0;
  t.mock.method(performance, 'now', () => (clock += 31000));
  await assert.rejects(
    withProjectLock(root, async () => assert.fail()),
    /in progress/
  );
  assert.deepEqual(await readdir(join(root, '.tokenbook')), ['import.lock']);
  assert.deepEqual(await readdir(join(root, '.tokenbook/import.lock')), ['not-owned']);
});

it('rejects a torn recovery plan and inconsistent publication metadata before changing files', async () => {
  const root = await realpath(
    await fixture({ source: 'protected', '.tokenbook/write-transaction/temp': 'incomplete' })
  );
  const dir = join(root, '.tokenbook/write-transaction');
  await recoverProjectJournal(root);
  assert.equal(await hasProjectRecovery(root), false);
  assert.equal(await fileFingerprint(root, await stat(root)), undefined);
  for (const plan of [
    { version: 9, entries: [] },
    { version: 2, entries: [{ target: 'relative' }] },
    { version: 2, entries: [] },
  ]) {
    const path = join(root, 'source');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'plan'), JSON.stringify(plan));
    await writeFile(join(dir, 'publish'), '[{}]');
    await assert.rejects(recoverProjectJournal(root), /Invalid Tokenbook recovery journal/);
    assert.equal(await readFile(path, 'utf8'), 'protected');
    assert.equal(await hasProjectRecovery(root), true);
  }
});

it('refuses to return an inconsistent model after four competing saves', async () => {
  const root = await fixture({ '.tokenbook/write-revision': '0' });
  let attempt = 0;
  await assert.rejects(
    readProjectSnapshot(root, async () => {
      await writeFile(join(root, '.tokenbook/write-revision'), String(++attempt));
      return 'stale';
    }),
    /changed while reading/
  );
  assert.equal(attempt, 4);
});
