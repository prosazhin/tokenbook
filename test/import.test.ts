import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, symlinkSync } from 'node:fs';
import fs, { mkdir, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { promisify } from 'node:util';
import {
  connectImport,
  fetchFigmaVariables,
  figmaFileKey,
  figmaStatus,
  importTarget,
  planImport,
  runImport,
  saveFigma,
  writeImport,
} from '../src/core/import.ts';
import { deleteToken } from '../src/core/edit.ts';
import { loadTokenbook } from '../src/core/load.ts';
import { fixture } from './helpers.ts';

const variables = {
  meta: {
    variableCollections: {
      'c:1': {
        id: 'c:1',
        name: 'Semantic',
        defaultModeId: 'm:1',
        modes: [
          { modeId: 'm:1', name: 'Light' },
          { modeId: 'm:2', name: 'Dark' },
        ],
      },
    },
    variables: {
      'v:1': {
        id: 'v:1',
        name: 'color/bg',
        resolvedType: 'COLOR',
        variableCollectionId: 'c:1',
        valuesByMode: {
          'm:1': { r: 1, g: 1, b: 1, a: 1 },
          'm:2': { r: 0, g: 0, b: 0, a: 1 },
        },
      },
    },
  },
};

const studio = { color: { primary: { value: '#2563EB', type: 'color' } } };

const project = () =>
  fixture({
    'tokenbook.config.json':
      '{\n  "title": "Demo",\n  "locale": "en",\n  "source": ["base/*.json"]\n}\n',
    'base/a.json': {
      color: { $type: 'color', black: { $value: { colorSpace: 'srgb', components: [0, 0, 0] } } },
    },
  });

describe('planImport', () => {
  it('turns Figma modes into theme files and Tokens Studio sets into files', () => {
    const figma = planImport('figma-variables', [{ name: 'x', json: variables }]);
    assert.deepEqual(Object.keys(figma.outputs).sort(), [
      'semantic.json',
      'themes/dark.json',
      'themes/light.json',
    ]);
    assert.deepEqual(figma.themes.sort(), ['dark', 'light']);

    const set = planImport('tokens-studio', [
      { name: '$metadata', json: { tokenSetOrder: [] } },
      { name: '$themes', json: [{ id: 'a' }] as never },
      { name: 'brand/core', json: studio },
    ]);
    assert.deepEqual(Object.keys(set.outputs), ['brand-core.json']);
    assert.match(set.warnings.join(' '), /\$themes/);
  });
});

describe('importTarget', () => {
  it('keeps the folder inside the project', () => {
    assert.equal(importTarget('/p', 'tokens/'), '/p/tokens');
    assert.equal(importTarget('/p', ''), '/p/tokens');
    assert.equal(importTarget('/p', '..design'), '/p/..design');
    for (const bad of ['../x', '/etc', '.', 'a/../../b']) {
      assert.throws(() => importTarget('/p', bad), /inside the project/, bad);
    }
  });
});

it('rejects import files whose names would overwrite one another in the plan', () => {
  assert.throws(
    () =>
      planImport('css', [
        { name: 'brand/core', json: {}, text: ':root { --ink: #000; }' },
        { name: 'brand-core', json: {}, text: ':root { --paper: #fff; }' },
      ]),
    /same output file.*brand-core\.json/
  );
});

describe('runImport', () => {
  for (const phase of ['CLI staging', 'CLI publication', 'editor staging']) {
    it(`rejects an import when an external edit changes the config during ${phase}`, async (t) => {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['old.json', 'incoming/*.json'] },
        'old.json': { space: { old: { $type: 'number', $value: 1 } } },
        'new.json': { space: { new: { $type: 'number', $value: 2 } } },
      });
      const root = await fs.realpath(dir);
      const config = join(dir, 'tokenbook.config.json');
      const switched = JSON.stringify({ source: ['new.json', 'incoming/*.json'] });
      const incoming = join(root, 'incoming');
      const { writeFile, link } = fs;
      const staging = t.mock.method(
        fs,
        'writeFile',
        async (...args: Parameters<typeof writeFile>) => {
          if (
            phase.endsWith('staging') &&
            String(args[0]).startsWith(incoming) &&
            String(args[0]).endsWith('.tokenbook.tmp')
          ) {
            await writeFile(config, switched);
          }
          return writeFile(...args);
        }
      );
      const publish = t.mock.method(fs, 'link', async (...args: Parameters<typeof link>) => {
        await link(...args);
        if (phase === 'CLI publication' && args[1] === join(incoming, 'overlay.json')) {
          await writeFile(config, switched);
        }
      });
      syncBuiltinESMExports();
      try {
        if (phase === 'editor staging') {
          const result = await runImport(config, {
            format: 'yaml',
            from: 'files',
            out: 'incoming',
            write: true,
            connect: true,
            files: [{ name: 'overlay.yaml', text: 'space: { alias: { $value: "{space.old}" } }' }],
          });
          assert.match(result.connectError ?? '', /configuration changed during import/);
        } else {
          await assert.rejects(
            writeImport(
              {
                outputs: { 'overlay.json': { space: { alias: { $value: '{space.old}' } } } },
                themes: [],
                warnings: [],
              },
              incoming,
              config
            ),
            /configuration changed during import/
          );
        }
      } finally {
        staging.mock.restore();
        publish.mock.restore();
        syncBuiltinESMExports();
      }
      assert.equal(readFileSync(config, 'utf8'), switched);
      assert.equal(existsSync(join(incoming, 'overlay.json')), false);
      assert.equal((await loadTokenbook(config)).count, 1);
    });
  }

  it(
    'prevents deleting a token while a CLI import is publishing a reference to it',
    { timeout: 5000 },
    async () => {
      const dir = await fixture({
        'tokenbook.config.json': { source: ['tokens/*.json'] },
        'tokens/base.json': {
          space: {
            $type: 'dimension',
            base: { $value: { value: 4, unit: 'px' } },
            other: { $value: { value: 8, unit: 'px' } },
          },
        },
      });
      const config = join(dir, 'tokenbook.config.json');
      const target = join(dir, 'tokens/overlay.json');
      const physicalTarget = join(await fs.realpath(join(dir, 'tokens')), 'overlay.json');
      const lock = join(dir, '.tokenbook/import.lock');
      const beforePublish = Promise.withResolvers<void>();
      const allowPublish = Promise.withResolvers<void>();
      const deleting = Promise.withResolvers<void>();
      const { link, rename } = fs;
      let publishing = false;
      fs.link = async (from, to) => {
        if (to === physicalTarget) {
          publishing = true;
          beforePublish.resolve();
          await allowPublish.promise;
        }
        await link(from, to);
      };
      fs.rename = async (from, to) => {
        if (to === lock && publishing) deleting.resolve();
        await rename(from, to);
      };
      syncBuiltinESMExports();
      const importing = writeImport(
        {
          outputs: { 'overlay.json': { space: { alias: { $value: '{space.base}' } } } },
          themes: [],
          warnings: [],
        },
        join(dir, 'tokens'),
        config
      );
      try {
        await Promise.race([beforePublish.promise, importing]);
        const deleteResult = deleteToken(config, 'space.base').then(
          () => null,
          (error: unknown) => error
        );
        await Promise.race([deleting.promise, deleteResult]);
        allowPublish.resolve();
        assert.deepEqual((await importing).written, [target]);
        const error = await deleteResult;
        assert.ok(error instanceof Error);
        assert.match(error.message, /space\.base/);
        assert.equal((await loadTokenbook(config)).count, 3);
      } finally {
        allowPublish.resolve();
        await importing.catch(() => undefined);
        fs.link = link;
        fs.rename = rename;
        syncBuiltinESMExports();
      }
    }
  );

  it('serializes imports from separate CLI and editor processes', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['tokens/*.json'] },
      'tokens/base.json': {
        space: {
          $type: 'dimension',
          first: { $value: { value: 1, unit: 'px' } },
          second: { $value: { value: 2, unit: 'px' } },
        },
      },
      'overlay-cli.yaml': 'space: { first: { $value: "{space.second}" } }',
    });
    const config = join(dir, 'tokenbook.config.json');
    const run = promisify(execFile);
    const exited = await run(process.execPath, ['-p', 'process.pid']);
    const staleLock = join(dir, '.tokenbook/import.lock');
    await mkdir(staleLock, { recursive: true });
    await writeFile(join(staleLock, `${exited.stdout.trim()}-import-lock-test`), '');
    const [cli, editor] = await Promise.allSettled([
      run(process.execPath, [
        'bin/tokenbook.mjs',
        'import',
        'yaml',
        join(dir, 'overlay-cli.yaml'),
        '--config',
        config,
        '--out',
        join(dir, 'tokens'),
      ]),
      run(process.execPath, [
        '--input-type=module',
        '-e',
        `
import { runImport } from './dist/index.js';
const result = await runImport(process.argv[1], {
  format: 'yaml',
  from: 'files',
  files: [{ name: 'overlay-editor.yaml', text: 'space: { second: { $value: "{space.first}" } }' }],
  write: true,
  connect: true,
});
if (result.connectError) {
  console.error(result.connectError);
  process.exitCode = 1;
}
`,
        config,
      ]),
    ]);
    assert.ok(cli.status !== editor.status, JSON.stringify([cli, editor]));
    const rejected = cli.status === 'rejected' ? cli : editor;
    assert.equal(rejected.status, 'rejected');
    assert.match(rejected.reason.stderr, /Circular reference/);
    assert.equal((await loadTokenbook(config)).count, 2);
    assert.equal(
      readdirSync(join(dir, '.tokenbook')).filter((file) => file !== 'write-revision').length,
      0
    );
  });

  it('shows the result first and writes only on request, never over existing files', async () => {
    const dir = await project();
    const config = join(dir, 'tokenbook.config.json');
    const request = {
      format: 'tokens-studio' as const,
      from: 'files' as const,
      files: [{ name: 'core.json', text: JSON.stringify(studio) }],
    };

    const preview = await runImport(config, request);
    assert.deepEqual(preview.files, [{ path: 'core.json', tokens: 1, exists: false }]);
    assert.equal(existsSync(join(dir, 'tokens/core.json')), false);

    const done = await runImport(config, { ...request, write: true, connect: true });
    assert.deepEqual(done.written, ['tokens/core.json']);
    assert.deepEqual(done.connected, { source: true, themes: [] });
    assert.deepEqual(JSON.parse(readFileSync(config, 'utf8')).source, [
      'base/*.json',
      'tokens/*.json',
    ]);

    const again = await runImport(config, { ...request, write: true, connect: true });
    assert.deepEqual(again.written, []);
    assert.deepEqual(again.skipped, ['tokens/core.json']);
    assert.deepEqual(again.connected, { source: false, themes: [] });
    const history = (await loadTokenbook(config)).changelog;
    assert.equal(history.length, 1);
    assert.equal(history[0].added.length, 1);
  });

  it('adds Figma modes to themes and leaves the config alone if the site would not build', async () => {
    const dir = await project();
    const config = join(dir, 'tokenbook.config.json');
    const done = await runImport(config, {
      format: 'figma-variables',
      from: 'files',
      files: [{ name: 'variables.json', text: JSON.stringify(variables) }],
      out: 'design',
      write: true,
      connect: true,
    });
    assert.deepEqual(done.connected?.themes.sort(), ['dark', 'light']);
    const saved = JSON.parse(readFileSync(config, 'utf8'));
    assert.deepEqual(saved.themes.dark, ['design/themes/dark.json']);

    const broken = await project();
    const brokenConfig = join(broken, 'tokenbook.config.json');
    const before = readFileSync(brokenConfig, 'utf8');
    const result = await runImport(brokenConfig, {
      format: 'tokens-studio',
      from: 'files',
      files: [
        {
          name: 'a.json',
          text: JSON.stringify({ color: { x: { value: '{nope.missing}', type: 'color' } } }),
        },
      ],
      write: true,
      connect: true,
    });
    assert.ok(result.connectError);
    assert.equal(readFileSync(brokenConfig, 'utf8'), before);
    assert.equal(existsSync(join(broken, 'tokens/a.json')), false);
  });

  it('validates new files against existing source globs even without connecting the folder', async () => {
    const dir = await fixture({
      'tokenbook.config.json': { source: ['collections/**/*.{json,dtcg}'] },
      'collections/base.json': {
        space: { $type: 'dimension', base: { $value: { value: 4, unit: 'px' } } },
      },
    });
    const config = join(dir, 'tokenbook.config.json');
    const request = {
      format: 'tokens-studio',
      from: 'files',
      out: 'collections/imported/nested',
      files: [
        { name: 'good.json', text: JSON.stringify(studio) },
        {
          name: 'broken.json',
          text: '{"color":{"broken":{"value":"{color.missing}","type":"color"}}}',
        },
      ],
      write: true,
    } as const;
    await assert.rejects(
      runImport(config, { ...request, files: [...request.files] }),
      /color\.missing/
    );
    assert.equal(existsSync(join(dir, 'collections/imported')), false);
    assert.equal((await loadTokenbook(config)).count, 1);
  });

  it('rejects bad input with a readable message', async () => {
    const config = join(await project(), 'tokenbook.config.json');
    const base = { format: 'tokens-studio' as const, from: 'files' as const };
    await assert.rejects(runImport(config, { ...base, files: [] }), /Paste JSON/);
    await assert.rejects(
      runImport(config, { ...base, files: [{ name: 'a.json', text: '{oops' }] }),
      /Invalid JSON in a\.json/
    );
    await assert.rejects(
      runImport(config, { ...base, files: [{ name: 'a', text: '{}' }], out: '../x' }),
      /inside the project/
    );
    await assert.rejects(
      runImport(config, { ...base, format: 'csv' as never, files: [{ name: 'a', text: '{}' }] }),
      /Unknown import format/
    );
  });

  it('refuses an output folder that is linked outside the project', async () => {
    const dir = await project();
    const external = await fixture({});
    symlinkSync(external, join(dir, 'link'), 'junction');
    await assert.rejects(
      runImport(join(dir, 'tokenbook.config.json'), {
        format: 'css',
        from: 'files',
        files: [{ name: 'a.css', text: ':root { --size: 4px; }' }],
        out: 'link',
        write: true,
      }),
      /inside the project/
    );
    assert.equal(existsSync(join(external, 'a.json')), false);
  });
});

describe('connectImport', () => {
  it('connects theme names that match inherited properties', async () => {
    const dir = await project();
    const config = join(dir, 'tokenbook.config.json');
    const result = await runImport(config, {
      format: 'css',
      from: 'files',
      files: [{ name: 'a.css', text: '[data-theme=constructor] { --space: 4px; }' }],
      out: 'design',
      write: true,
      connect: true,
    });
    assert.deepEqual(result.connected?.themes, ['constructor']);
    assert.deepEqual(JSON.parse(readFileSync(config, 'utf8')).themes, {
      constructor: ['design/themes/constructor.json'],
    });
  });

  it('adds the folder once and does nothing when the config already has it', async () => {
    const dir = await project();
    const config = join(dir, 'tokenbook.config.json');
    const plan = planImport('tokens-studio', [{ name: 'core', json: studio }]);
    assert.deepEqual(await connectImport(config, plan, 'base'), { source: false, themes: [] });
    assert.deepEqual(await connectImport(config, plan, 'design'), { source: true, themes: [] });
    assert.deepEqual(await connectImport(config, plan, 'design'), { source: false, themes: [] });
  });
});

describe('writeImport output paths', () => {
  it('rejects plan entries outside the output folder before writing anything', async () => {
    const dir = await fixture({});
    const target = join(dir, 'output');
    const tree = { size: { $type: 'number', $value: 1 } };
    for (const file of ['../other.json', join(dir, 'absolute.json'), 'linked/other.json']) {
      await mkdir(target, { recursive: true });
      if (file.startsWith('linked/')) symlinkSync(dir, join(target, 'linked'), 'junction');
      await assert.rejects(
        writeImport(
          { outputs: { 'good.json': tree, [file]: tree }, warnings: [], themes: [] },
          target
        ),
        /inside the .*folder/
      );
      assert.equal(existsSync(join(target, 'good.json')), false);
    }
  });
});

describe('Figma access', () => {
  it('keeps existing gitignore rules and refuses to replace corrupt Figma settings', async () => {
    const dir = await fixture({
      '.tokenbook/.gitignore': 'private-*\n',
      '.tokenbook/figma.json': '{ invalid',
    });
    await assert.rejects(saveFigma(dir, { fileKey: 'AbC123' }));
    assert.equal(readFileSync(join(dir, '.tokenbook/figma.json'), 'utf8'), '{ invalid');
    const other = await fixture({ '.tokenbook/.gitignore': 'private-*\n' });
    await saveFigma(other, { fileKey: 'AbC123' });
    assert.equal(readFileSync(join(other, '.tokenbook/.gitignore'), 'utf8'), 'private-*\n');
    assert.equal((await figmaStatus(other, {})).fileKey, 'AbC123');
  });

  it('reads the file key from an address and takes the token only from the environment', async () => {
    assert.equal(figmaFileKey('https://www.figma.com/design/AbC123/Name?node-id=1-2'), 'AbC123');
    assert.equal(figmaFileKey(' AbC-123 '), 'AbC-123');
    assert.throws(() => figmaFileKey('not a key!'), /file key/);

    const dir = await fixture({});
    assert.equal((await figmaStatus(dir, {})).configured, false);
    await saveFigma(dir, { fileKey: 'AbC123' });
    assert.equal(readFileSync(join(dir, '.tokenbook/.gitignore'), 'utf8'), '*\n');
    assert.equal(readFileSync(join(dir, '.tokenbook/figma.json'), 'utf8').includes('figd_'), false);
    const status = await figmaStatus(dir, { FIGMA_TOKEN: 'figd_envtoken1234567890' });
    assert.deepEqual(status, {
      configured: true,
      env: 'FIGMA_TOKEN',
      hint: '7890',
      fileKey: 'AbC123',
    });
    assert.equal(JSON.stringify(status).includes('figd_'), false);
  });

  it('calls the Variables API with the token and explains refusals', async () => {
    const dir = await fixture({});
    const env = { FIGMA_TOKEN: 'figd_1234567890abcdefghij' };
    await assert.rejects(fetchFigmaVariables(dir, {}), /FIGMA_TOKEN/);
    await assert.rejects(fetchFigmaVariables(dir, env), /file key/);
    await saveFigma(dir, { fileKey: 'AbC123' });

    const calls: { url: string; token: string | null }[] = [];
    const answer = (status: number) =>
      (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), token: new Headers(init?.headers).get('x-figma-token') });
        return new Response(JSON.stringify(variables), { status });
      }) as typeof fetch;

    assert.deepEqual(await fetchFigmaVariables(dir, env, answer(200)), variables);
    assert.deepEqual(calls, [
      {
        url: 'https://api.figma.com/v1/files/AbC123/variables/local',
        token: 'figd_1234567890abcdefghij',
      },
    ]);
    await assert.rejects(fetchFigmaVariables(dir, env, answer(403)), /Enterprise/);
    await assert.rejects(fetchFigmaVariables(dir, env, answer(404)), /not found/);
    await assert.rejects(fetchFigmaVariables(dir, env, answer(500)), /500/);
  });
});
