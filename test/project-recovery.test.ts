import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { initFiles } from '../src/core/init.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { startOnboarding } from '../src/core/onboarding.ts';
import { cli, fixture } from './helpers.ts';

const edit = new URL('../src/core/edit.ts', import.meta.url).href;
const load = new URL('../src/core/load.ts', import.meta.url).href;
const importer = new URL('../src/core/import.ts', import.meta.url).href;
const onboarding = new URL('../src/core/onboarding.ts', import.meta.url).href;

const config = {
  source: ['tokens/a.json'],
  themes: { dark: ['tokens/dark.json'] },
  themeSurface: { dark: '{color.original}' },
};
const original = {
  'tokenbook.config.json': JSON.stringify(config),
  'tokens/a.json': '{"color":{"original":{"$type":"color","$value":"#ffffff"}}}',
  'tokens/dark.json': '{"color":{"original":{"$value":"#000000"}}}',
  'rules/color.original.md': 'Original rule',
  'pages/intro.md': 'Use {color.original}.',
};

async function stopChild(rootDir: string, phase: string, external?: string) {
  const script = `
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    import { basename, dirname, join } from 'node:path';

    const [root, phase, external] = process.argv.slice(1);
    const config = join(root, 'tokenbook.config.json');
    const { link, mkdir, rename, writeFile } = fs;
    const output = phase === 'import-readonly' ? external : join(root, 'converted');
    const pause = async () => {
      process.on('message', () => {});
      process.send('paused');
      await new Promise(() => {});
    };
    fs.rename = async (from, to) => {
      if (phase === 'late-editor' && to.endsWith('.tokenbook.displaced') && from === join(root, 'tokens/a.json')) await writeFile(from, external);
      await rename(from, to);
      if (phase === 'late-editor' && to.endsWith('.tokenbook.displaced') && from === join(root, 'tokens/a.json')) await pause();
      if (phase === 'external-directory' && basename(to) === 'plan') {
        await fs.mkdir(join(root, 'tokens/themes'));
        await pause();
      }
      if (phase === 'import-reattach' && to === join(root, '.tokenbook/import.lock')) {
        await writeFile(config, JSON.stringify({source:['tokens/a.json', 'converted/*.json']}));
      }
      if (to.endsWith('.tokenbook.prior')) {
        if (phase === 'rule' && from === join(root, 'rules/color.original.md')) await pause();
        if (phase === 'starter' && from === join(root, 'tokens/themes/dark.json')) await pause();
        if (phase === 'publish-external' && from === join(root, 'tokens/a.json')) await pause();
      }
    };
    fs.mkdir = async (folder, ...args) => {
      const result = await mkdir(folder, ...args);
      if (phase === 'directory-replaced' && folder === join(root, 'tokens/themes')) {
        await rename(folder, join(root, 'original-themes-dir'));
        await mkdir(folder);
        await pause();
      }
      return result;
    };
    fs.link = async (from, to) => {
      await link(from, to);
      if ((phase === 'recovery' || phase === 'restored-external') && String(from).endsWith('.tokenbook.restore')
        && to === join(root, 'tokens/a.json')) await pause();
      if (phase === 'tokens' && to === join(root, 'tokens/a.json')) await pause();
      if (to === join(output, 'dependent.json')) {
        if (phase === 'import-late' || phase === 'import-readonly') {
          await writeFile(config, JSON.stringify({source:['tokens/a.json', join(output,'*.json')]}));
        }
        await pause();
      }
      if (['changelog', 'import-changelog'].includes(phase) && dirname(to) === join(root, 'tokenbook-changes')) await pause();
    };
    fs.writeFile = async (file, ...args) => {
      await writeFile(file, ...args);
      if (phase === 'staging' && String(file).endsWith('.tokenbook.bak')) await pause();
      if (['committed', 'import-committed'].includes(phase) && basename(file) === 'committed') await pause();
      if (phase === 'publish-external' && file === join(root, '.tokenbook/write-transaction/0')) {
        await writeFile(join(root, 'tokens/a.json'), external);
      }
    };
    syncBuiltinESMExports();
    if (['recovery', 'restored-external', 'late-editor'].includes(phase)) {
      const { loadTokenbook } = await import(${JSON.stringify(load)});
      await loadTokenbook(config);
    } else if (['import-changelog', 'import-committed'].includes(phase)) {
      const { runImport } = await import(${JSON.stringify(importer)});
      await runImport(config, {
        format: 'css', from: 'files', files: [{name: 'new.css', text: ':root { --space-small: 4px; }'}],
        write: true, connect: true, out: 'converted',
      });
    } else if (['import-reattach', 'import-late', 'import-readonly'].includes(phase)) {
      const { writeImport } = await import(${JSON.stringify(importer)});
      await writeImport({outputs:{
        'dependent.json': {dependent: {$type:'number', $value:'{other}'}},
        'other.json': {other: {$type:'number', $value:7}}
      }, themes:[], warnings:[]}, output, config);
    } else if (phase === 'external-directory' || phase === 'directory-replaced') {
      const { createStarterTokens } = await import(${JSON.stringify(onboarding)});
      await createStarterTokens(config, { color: '#2563eb', dark: true, locale: 'en' });
    } else if (phase === 'starter') {
      const { createStarterTokens } = await import(${JSON.stringify(onboarding)});
      await createStarterTokens(config, { color: '#2563eb', dark: false, locale: 'en' });
    } else {
      const { updateToken } = await import(${JSON.stringify(edit)});
      await updateToken(config, 'color.original', 'color', {
        name: 'renamed', values: { 'tokens/a.json': '#dce4ec', 'tokens/dark.json': '#102030' },
      });
    }
    process.disconnect();
  `;
  const child = spawn(
    process.execPath,
    [
      '--disable-warning=ExperimentalWarning',
      '--input-type=module',
      '--eval',
      script,
      rootDir,
      phase,
      ...(external === undefined ? [] : [external]),
    ],
    { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] }
  );
  let stderr = '';
  child.stderr?.setEncoding('utf8').on('data', (text: string) => {
    stderr += text;
  });
  const exit = once(child, 'exit');
  try {
    assert.equal(
      await Promise.race([
        once(child, 'message', { signal: AbortSignal.timeout(10_000) }).then(
          ([message]) => message
        ),
        exit.then(([code, signal]) => `exited (${code ?? signal}): ${stderr}`),
      ]),
      'paused'
    );
    assert.equal(child.kill('SIGKILL'), true);
    assert.deepEqual(await exit, [null, 'SIGKILL']);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exit;
  }
}

async function assertOriginal(dir: string) {
  for (const [file, text] of Object.entries(original)) {
    assert.equal(await fs.readFile(join(dir, file), 'utf8'), text, file);
  }
  assert.deepEqual(await fs.readdir(join(dir, 'rules')), ['color.original.md']);
  const changelog = join(dir, 'tokenbook-changes');
  assert.deepEqual(
    await fs.readdir(changelog).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return [];
    }),
    []
  );
}

describe('project recovery after SIGKILL', { skip: process.platform === 'win32' }, () => {
  for (const phase of ['import-changelog', 'import-committed']) {
    it(`recovers imported tokens, configuration and history together at ${phase}`, async () => {
      const root = await fs.realpath(await fixture(original));
      await stopChild(root, phase);
      const configFile = join(root, 'tokenbook.config.json');
      const recovered = await loadTokenbook(configFile);
      const committed = phase === 'import-committed';
      assert.equal(recovered.count, committed ? 2 : 1);
      assert.equal(recovered.changelog.length, committed ? 1 : 0);
      assert.equal(recovered.changelog[0]?.added[0]?.id, committed ? 'space.small' : undefined);
      assert.deepEqual(
        JSON.parse(await fs.readFile(configFile, 'utf8')).source,
        committed ? ['tokens/a.json', 'converted/*.json'] : ['tokens/a.json']
      );
    });
  }
  it('restores a deleted theme symlink at its original path', async () => {
    const starter = initFiles({
      title: 'Starter',
      locale: 'en',
      tokens: 'starter',
      dark: true,
      color: '#2563eb',
    });
    const root = await fs.realpath(await fixture(starter));
    const dark = join(root, 'tokens/themes/dark.json');
    const target = join(root, 'shared-dark.json');
    await fs.rename(dark, target);
    await fs.symlink('../../shared-dark.json', dark);
    await startOnboarding(
      root,
      Object.keys(starter).filter((file) => file.startsWith('tokens/'))
    );
    await stopChild(root, 'starter');
    await assert.rejects(fs.lstat(dark), { code: 'ENOENT' });
    const restarted = cli('check', '--config', join(root, 'tokenbook.config.json'));
    assert.equal(restarted.status, 0, restarted.stderr || restarted.stdout);
    assert.equal(await fs.readlink(dark), '../../shared-dark.json');
    assert.equal(await fs.readFile(target, 'utf8'), starter['tokens/themes/dark.json']);
    assert.deepEqual(
      (await fs.readdir(join(root, '.tokenbook'))).filter((file) => file !== 'write-revision'),
      ['onboarding.json']
    );
  });

  it('keeps new external content and the original backup when they conflict after restart', async () => {
    const root = await fs.realpath(await fixture(original));
    const tokens = join(root, 'tokens/a.json');
    await stopChild(root, 'tokens');
    const external = '{"color":{"external":{"$type":"color","$value":"#ffffff"}}}';
    await fs.writeFile(tokens, external);
    const restarted = cli('check', '--config', join(root, 'tokenbook.config.json'));
    assert.equal(restarted.status, 1, restarted.stderr || restarted.stdout);
    assert.match(restarted.stderr, /could not be restored/);
    const backup = restarted.stderr.match(/\(backup: ([^)]+\.tokenbook\.bak)\)/)?.[1];
    assert.ok(backup);
    assert.equal(await fs.readFile(backup, 'utf8'), original['tokens/a.json']);
    assert.equal(await fs.readFile(tokens, 'utf8'), external);
  });

  it('keeps an external save captured during rollback after a second SIGKILL', async () => {
    const root = await fs.realpath(await fixture(original));
    const file = join(root, 'tokens/a.json');
    const external = '{"color":{"original":{"$type":"color","$value":"#aabbcc"}}}';
    await stopChild(root, 'tokens');
    await stopChild(root, 'late-editor', external);
    await assert.rejects(fs.lstat(file), { code: 'ENOENT' });

    const restarted = cli('check', '--config', join(root, 'tokenbook.config.json'));
    assert.equal(restarted.status, 1, restarted.stderr || restarted.stdout);
    assert.equal(await fs.readFile(file, 'utf8'), external);
    const backup = restarted.stderr.match(/\(backup: ([^)]+\.tokenbook\.bak)\)/)?.[1];
    assert.ok(backup, restarted.stderr);
    assert.equal(await fs.readFile(backup, 'utf8'), original['tokens/a.json']);
  });

  it('finishes interrupted rollback after an external editor atomically replaces a restored file', async () => {
    const root = await fs.realpath(await fixture(original));
    const file = join(root, 'tokens/a.json');
    const external = '{"color":{"original":{"$type":"color","$value":"#aabbcc"}}}';
    await stopChild(root, 'changelog');
    await stopChild(root, 'restored-external');
    assert.equal(await fs.readFile(file, 'utf8'), original['tokens/a.json']);
    const plan = JSON.parse(
      await fs.readFile(join(root, '.tokenbook/write-transaction/plan'), 'utf8')
    );
    const entry = plan.entries.find(({ target }: { target: string }) => target === file);
    const backup = join(root, 'tokens', `.${entry.id}.tokenbook.bak`);
    await fs.writeFile(join(root, 'tokens/editor.tmp'), external);
    await fs.rename(join(root, 'tokens/editor.tmp'), file);
    assert.equal(await fs.readFile(backup, 'utf8'), original['tokens/a.json']);
    const restarted = cli('check', '--config', join(root, 'tokenbook.config.json'));
    assert.equal(restarted.status, 0, restarted.stderr || restarted.stdout);
    assert.equal(await fs.readFile(file, 'utf8'), external);
    assert.deepEqual(
      (await fs.readdir(join(root, '.tokenbook'))).filter((file) => file !== 'write-revision'),
      []
    );
  });

  it('retains a directory created externally while staging is interrupted', async () => {
    const starter = initFiles({
      title: 'Starter',
      locale: 'en',
      tokens: 'starter',
      dark: false,
      color: '#2563eb',
    });
    const root = await fs.realpath(await fixture(starter));
    await startOnboarding(root, ['tokens/base.json']);
    await stopChild(root, 'external-directory');

    const restarted = cli('check', '--config', join(root, 'tokenbook.config.json'));
    assert.equal(restarted.status, 0, restarted.stderr || restarted.stdout);
    assert.deepEqual(await fs.readdir(join(root, 'tokens/themes')), []);
    assert.deepEqual(
      (await fs.readdir(join(root, '.tokenbook'))).filter((file) => file !== 'write-revision'),
      ['onboarding.json']
    );
  });

  it('recovers a CLI import that became attached while acquiring the project lock', async () => {
    const root = await fs.realpath(
      await fixture({
        'tokenbook.config.json': { source: ['tokens/a.json'] },
        'tokens/a.json': original['tokens/a.json'],
      })
    );
    await stopChild(root, 'import-reattach');
    assert.ok(await fs.stat(join(root, '.tokenbook/write-transaction')));
    await assert.rejects(fs.stat(join(root, 'converted/.tokenbook/write-transaction')), {
      code: 'ENOENT',
    });

    const restarted = cli('check', '--config', join(root, 'tokenbook.config.json'));
    assert.equal(restarted.status, 0, restarted.stderr || restarted.stdout);
    assert.deepEqual(await fs.readdir(join(root, 'converted')), []);
    assert.deepEqual(
      (await fs.readdir(join(root, '.tokenbook'))).filter((file) => file !== 'write-revision'),
      []
    );
  });

  it('restores a late external save captured during publication', async () => {
    const root = await fs.realpath(await fixture(original));
    const file = join(root, 'tokens/a.json');
    const external = '{"color":{"original":{"$type":"color","$value":"#aabbcc"}}}';
    await stopChild(root, 'publish-external', external);
    await assert.rejects(fs.lstat(file), { code: 'ENOENT' });

    const restarted = cli('check', '--config', join(root, 'tokenbook.config.json'));
    assert.equal(restarted.status, 0, restarted.stderr || restarted.stdout);
    assert.equal(await fs.readFile(file, 'utf8'), external);
    assert.equal(
      await fs.readFile(join(root, 'tokens/dark.json'), 'utf8'),
      original['tokens/dark.json']
    );
    assert.deepEqual(
      (await fs.readdir(join(root, '.tokenbook'))).filter((file) => file !== 'write-revision'),
      []
    );
  });

  it('leaves a replacement directory untouched when interrupted after mkdir', async () => {
    const starter = initFiles({
      title: 'Starter',
      locale: 'en',
      tokens: 'starter',
      dark: false,
      color: '#2563eb',
    });
    const root = await fs.realpath(await fixture(starter));
    await startOnboarding(root, ['tokens/base.json']);
    await stopChild(root, 'directory-replaced');

    const restarted = cli('check', '--config', join(root, 'tokenbook.config.json'));
    assert.equal(restarted.status, 0, restarted.stderr || restarted.stdout);
    assert.deepEqual(await fs.readdir(join(root, 'tokens/themes')), []);
    assert.deepEqual(await fs.readdir(join(root, 'original-themes-dir')), []);
    assert.deepEqual(
      (await fs.readdir(join(root, '.tokenbook'))).filter((file) => file !== 'write-revision'),
      ['onboarding.json']
    );
  });

  for (const readOnly of [false, true]) {
    it(
      `recovers an import attached after its first publication (read-only project: ${readOnly})`,
      {
        skip: readOnly && (process.platform === 'win32' || process.getuid?.() === 0),
      },
      async () => {
        const root = await fs.realpath(
          await fixture({
            'project/tokenbook.config.json': { source: ['tokens/a.json'] },
            'project/tokens/a.json': original['tokens/a.json'],
          })
        );
        const project = join(root, 'project');
        const output = readOnly ? join(root, 'converted') : join(project, 'converted');
        if (readOnly) await fs.chmod(project, 0o555);
        try {
          await stopChild(project, readOnly ? 'import-readonly' : 'import-late', output);
          const owner = readOnly ? output : project;
          assert.ok(await fs.stat(join(owner, '.tokenbook/write-transaction')));
          assert.ok(await fs.stat(join(output, 'dependent.json')));
          await assert.rejects(fs.stat(join(output, 'other.json')), { code: 'ENOENT' });

          const restarted = cli('check', '--config', join(project, 'tokenbook.config.json'));
          assert.equal(restarted.status, 0, restarted.stderr || restarted.stdout);
          await assert.rejects(fs.stat(join(output, 'dependent.json')), { code: 'ENOENT' });
          assert.deepEqual(
            (await fs.readdir(join(owner, '.tokenbook'))).filter(
              (file) => file !== 'write-revision'
            ),
            []
          );
          if (readOnly)
            await assert.rejects(fs.stat(join(project, '.tokenbook')), { code: 'ENOENT' });
        } finally {
          if (readOnly) await fs.chmod(project, 0o755);
        }
      }
    );
  }

  for (const phase of ['staging', 'tokens', 'rule', 'changelog', 'committed', 'recovery']) {
    it(`recovers on the next CLI launch after interruption at ${phase}`, async () => {
      const root = await fs.realpath(await fixture(original));
      await stopChild(root, phase === 'recovery' ? 'changelog' : phase);
      const configPath = join(root, 'tokenbook.config.json');
      const tokens = join(root, 'tokens/a.json');
      if (phase === 'staging') {
        assert.equal(await fs.readFile(tokens, 'utf8'), original['tokens/a.json']);
      } else {
        assert.match(await fs.readFile(tokens, 'utf8'), /renamed/);
      }
      if (phase === 'tokens') {
        assert.equal(
          await fs.readFile(join(root, 'tokens/dark.json'), 'utf8'),
          original['tokens/dark.json']
        );
      }
      if (phase === 'recovery') await stopChild(root, 'recovery');

      const restarted = cli('check', '--config', configPath);
      assert.equal(restarted.status, 0, restarted.stderr || restarted.stdout);
      if (phase === 'committed') {
        assert.match(await fs.readFile(tokens, 'utf8'), /renamed/);
        assert.match(await fs.readFile(join(root, 'tokens/dark.json'), 'utf8'), /renamed/);
        assert.match(await fs.readFile(configPath, 'utf8'), /color.renamed/);
        assert.deepEqual(await fs.readdir(join(root, 'rules')), ['color.renamed.md']);
        assert.equal(
          await fs.readFile(join(root, 'pages/intro.md'), 'utf8'),
          'Use {color.renamed}.\n'
        );
        assert.equal((await fs.readdir(join(root, 'tokenbook-changes'))).length, 1);
      } else {
        await assertOriginal(root);
      }
      assert.deepEqual(
        (await fs.readdir(join(root, '.tokenbook'))).filter((file) => file !== 'write-revision'),
        []
      );
      assert.deepEqual((await fs.readdir(join(root, 'tokens'))).sort(), ['a.json', 'dark.json']);
    });
  }
});
