import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir, symlink } from 'node:fs/promises';
import { loadConfig } from '../src/core/token-sources.ts';
import { join, relative } from 'node:path';
import { fixture } from './helpers.ts';
import { readSettings, writeSettings, type Settings } from '../src/core/settings.ts';
import {
  saveLogo,
  writeContext,
  readTranslationData,
  saveTranslation,
  writeGenerated,
} from '../src/core/project-assets.ts';
import {
  runImport,
  writeImport,
  planImport,
  importTarget,
  fetchFigmaVariables,
  saveFigma,
  figmaStatus,
  type ImportRequest,
} from '../src/core/import.ts';
import {
  detectTokenFiles,
  connectExistingTokens,
  codeFolders,
  extractFromCode,
} from '../src/core/onboarding.ts';

const config = { source: ['base.json'], themeSurface: { default: '#fff' } };
const base = {
  'base.json': { gap: { $type: 'number', $value: 4 } },
  'tokenbook.config.json': config,
};

it('validates paths, languages, themes, links and output formats before committing any changes', async () => {
  const cwd = await fixture(base);
  const file = join(cwd, 'tokenbook.config.json');
  const previous = await readSettings(file);
  const light = { name: 'light', files: [], surface: '' };
  await assert.rejects(writeSettings(config, previous, cwd), /read-only/);
  for (const [patch, pattern] of [
    [{ basePath: 12 }, /site path/],
    [{ translations: { es: '../secret.json' } }, /translation/],
    [{ locale: 'unknown' }, /Unknown language/],
    [{ themes: [{ ...light, name: 'bad name' }] }, /Theme name/],
    [{ themes: [light, light] }, /listed twice/],
    [{ themes: [light, { ...light, name: 'dark' }] }, /needs at least one/],
    [{ links: [{ url: '', title: 'Help' }] }, /both a title/],
    [{ brand: { ...previous.brand, logoDark: '../icon.png' } }, /logo/],
    [{ brand: { ...previous.brand, logo: '/outside.svg' } }, /logo/],
    [{ generate: [{ format: 'unknown', path: '' }] }, /Unknown format/],
    [{ generate: [{ format: 'css', path: 'x/../y.css' }] }, /inside the config/],
  ] as const) {
    await assert.rejects(writeSettings(file, { ...previous, ...patch } as Settings), pattern);
    assert.equal(await readFile(file, 'utf8'), JSON.stringify(config));
  }
  const item = { format: 'css' as const, path: 'css/a.css' };
  await writeSettings(file, {
    ...previous,
    generate: [item, { ...item, path: ' css/a.css ' }, { format: 'swift', path: '' }],
    brand: { ...previous.brand, logo: 'assets/icon.png' },
  });
  const saved = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(saved.generate, [item, { format: 'swift' }]);
  assert.deepEqual(saved.themeSurface, config.themeSurface);
  assert.equal(saved.brand.logo, 'assets/icon.png');
});

it('keeps existing outputs and rejects damaged markers, dangling translations and oversized logos', async () => {
  const cwd = await fixture({
    ...base,
    'docs/.tokenbook-context': 'unrelated',
    'styles/a.css': 'manual',
    'locales/bad.json': '{',
  });
  const source = { ...config, context: { dir: 'docs' }, translations: { xx: 'locales/bad.json' } };
  const { template, translation } = await readTranslationData(source, 'xx', cwd);
  assert.deepEqual(translation, {});
  await symlink('missing.json', join(cwd, 'locales/yy.json'));
  await assert.rejects(
    saveTranslation(
      config,
      { code: 'yy', strings: { [Object.keys(template)[0]]: 'Example' } },
      cwd
    ),
    /link has no target/
  );
  const asset = { name: 'mark.png', variant: 'dark' as const };
  await assert.rejects(saveLogo(config, { ...asset, data: '' }, cwd), /empty/);
  await assert.rejects(
    saveLogo(config, { ...asset, data: Buffer.alloc(204801).toString('base64') }, cwd),
    /larger/
  );
  const bytes = Buffer.alloc(204800, 5);
  const { path } = await saveLogo(config, { ...asset, data: bytes.toString('base64') }, cwd);
  assert.deepEqual(await readFile(join(cwd, path)), bytes);
  const context = { ...config, context: { dir: 'docs' } };
  await assert.rejects(writeContext(context, { cwd, expectedDir: 'previous' }), /changed/);
  await assert.rejects(writeContext(context, { cwd }), /Unexpected file/);
  assert.deepEqual(await readdir(join(cwd, 'docs')), ['.tokenbook-context']);
  const generated = await writeGenerated(
    {
      ...config,
      generate: [
        { format: 'css', path: 'styles/a.css' },
        { format: 'scss', path: 'styles/b.scss' },
      ],
    },
    cwd,
    { keepExisting: true }
  );
  assert.deepEqual(generated.kept, ['styles/a.css']);
  assert.equal(await readFile(join(cwd, 'styles/a.css'), 'utf8'), 'manual');
  assert.match(await readFile(join(cwd, 'styles/b.scss'), 'utf8'), /\$gap: var\(--gap\)/);
});

it('rejects malformed or empty imports before writing and reports a read-only config when connecting', async () => {
  const cwd = await fixture(base);
  assert.throws(() => importTarget(cwd, 'tokenbook-changes/x'), /changelog/);
  assert.throws(() => planImport('yaml', [{ name: 'a', json: {} }]), /not a map/);
  assert.deepEqual(planImport('css', [{ name: 'a', json: {} }]).outputs, {});
  const input = { from: 'files' as const, write: true, connect: true };
  for (const [format, text, message] of [
    ['tokens-studio', '42', /not an object/],
    ['tokens-studio', '{', /pasted text/],
    ['yaml', '- a', /not a map/],
    ['css', 'body{}', /Nothing to import/],
    ['css', 'body{--a:1px}', /other selectors/],
    ['css', '  ', /choose a file/],
  ] as const) {
    await assert.rejects(
      runImport(config, { ...input, format, files: [{ name: '', text }] }, cwd),
      message
    );
  }
  await assert.rejects(
    runImport(config, { format: 'css', from: 'figma' }, cwd),
    /Only Figma Variables/
  );
  const request: ImportRequest = {
    ...input,
    format: 'css',
    files: [{ name: '.css', text: ':root{--accent:#123456}' }],
  };
  const result = await runImport(config, request, cwd);
  assert.match(result.connectError ?? '', /read-only/);
  assert.deepEqual(result.written, []);
  assert.equal((await readdir(cwd)).includes('tokens'), false);
  const added = await runImport('tokenbook.config.json', request, cwd);
  assert.deepEqual(added.written, ['tokens/tokens.json']);
  assert.equal(added.catalogCount, 2);
});

it('reports import journal gaps when new definitions repair a previously unresolved reference', async () => {
  const cwd = await fixture({
    ...base,
    'base.json': { gap: { $type: 'dimension', $value: '{unit}' } },
  });
  const result = await runImport(
    'tokenbook.config.json',
    {
      from: 'files',
      format: 'css',
      files: [{ name: 'unit.css', text: ':root{--unit:4px}' }],
      write: true,
      connect: true,
    },
    cwd
  );
  assert.equal(result.catalogCount, 2);
  assert.match(result.changelogError ?? '', /Unknown reference/);
  assert.deepEqual(result.written, ['tokens/unit.json']);
});

it('clears only the saved Figma file and preserves malformed local settings on error', async () => {
  const cwd = await fixture({ '.tokenbook/figma.json': { extra: 12, fileKey: 'mock' } });
  const file = join(cwd, '.tokenbook/figma.json');
  await assert.rejects(
    fetchFigmaVariables(cwd, { FIGMA_TOKEN: 'fixture' }, async () => {
      throw new Error('offline');
    }),
    /Cannot reach Figma: offline/
  );
  await saveFigma(cwd, {});
  assert.equal((await figmaStatus(cwd, {})).fileKey, 'mock');
  await saveFigma(cwd, { fileKey: '' });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { extra: 12 });
  for (const value of ['null', '[1]', '{']) {
    await writeFile(file, value);
    await assert.rejects(saveFigma(cwd, { fileKey: 'new' }), /Invalid Figma settings/);
    assert.equal(await readFile(file, 'utf8'), value);
  }
});

it('detects top-level sources and filters outliers and one-off values during extraction', async () => {
  const cwd = await fixture({
    ...base,
    'app/a.css':
      '.x{margin:0 6px 6px 4px 150px; border-radius: 6px 2px 100px; font-size: 4px 10px 24px 120px;color:#11223380}',
    'src/b.ts': '',
    'empty.json': {},
  });
  assert.deepEqual(await codeFolders(cwd), ['src', 'app']);
  assert.deepEqual(await codeFolders(join(cwd, 'missing')), []);
  assert.equal((await detectTokenFiles(cwd))[0].pattern, '*.json');
  const file = join(cwd, 'tokenbook.config.json');
  await assert.rejects(connectExistingTokens(file, []), /Choose at least/);
  await assert.rejects(connectExistingTokens(file, ['empty.json']), /No tokens found/);
  const found = await extractFromCode(cwd, ['app/a.css', 'missing', 'absent.js']);
  assert.deepEqual(
    found.space.map((s) => s.value),
    [6]
  );
  assert.deepEqual(
    found.radius.map((s) => s.value),
    [2, 6]
  );
  assert.deepEqual(
    found.fontSize.map((s) => s.value),
    [10, 24]
  );
  assert.match(found.colors[0].value, /80$/);
  assert.equal(await readFile(file, 'utf8'), JSON.stringify(config));
});

it('reports excluded base and theme paths in Russian without writing the import or configuration', async () => {
  for (const [rules, error] of [
    [{ source: ['base.json', '!out/a.json'] }, /Проверьте исключения в source/],
    [
      { source: ['base.json'], themes: { dark: ['dark.json', '!out/themes/dark.json'] } },
      /исключения в themes.dark/,
    ],
    [{ source: ['base.json', 'out/**/*.json'] }, /Исключите его из source/],
  ] as const) {
    const data = { locale: 'ru', ...rules };
    const cwd = await fixture({ ...base, 'tokenbook.config.json': data, 'dark.json': {} });
    const result = await runImport(
      'tokenbook.config.json',
      {
        from: 'files',
        format: 'css',
        files: [{ name: 'a.css', text: ':root {--unit:4px} [data-theme="dark"] {--unit:6px}' }],
        out: 'out',
        write: true,
        connect: true,
      },
      cwd
    );
    assert.match(result.connectError ?? '', error);
    assert.deepEqual(result.written, []);
    assert.equal((await readdir(cwd)).includes('out'), false);
    assert.equal(await readFile(join(cwd, 'tokenbook.config.json'), 'utf8'), JSON.stringify(data));
  }
});

it('reports relative paths consistently for a new import and a skipped repeat with a resolved project', async () => {
  const cwd = await fixture(base);
  const resolved = await loadConfig('tokenbook.config.json', cwd);
  const plan = planImport('css', [{ name: '...', json: {}, text: ':root{--accent:#123456}' }]);
  const out = relative(process.cwd(), join(cwd, 'generated'));
  const file = join(out, 'tokens.json');
  assert.deepEqual(await writeImport(plan, out, resolved), { written: [file], skipped: [] });
  await writeFile(file, '{}');
  assert.deepEqual(await writeImport(plan, out, resolved), { written: [], skipped: [file] });
  assert.equal(await readFile(file, 'utf8'), '{}');
});
