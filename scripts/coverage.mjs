// Покрытие измеряется в одноразовой копии. Рабочие src, dist и тестовые данные не меняются.
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  constants,
  writeFileSync,
} from 'node:fs';
import { join, resolve, basename, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import istanbul from 'istanbul-lib-instrument';
import ts from 'typescript';

const [phase, output = '.tokenbook/coverage', ...args] = process.argv.slice(2);
const out = resolve(output),
  work = join(out, 'work');
const write = (file, content) => writeFileSync(join(out, file), content);
const read = (file) => readFileSync(file, 'utf8');
if (phase === 'prepare') {
  if (existsSync(work)) throw Error('Use a fresh coverage directory');
  const source = resolve(args[0] ?? '.');
  mkdirSync(work, { recursive: true });
  for (const name of [
    'test',
    'src',
    'bin',
    'scripts',
    'examples',
    'dist',
    'package.json',
    'README.md',
    'README.ru.md',
    'LICENSE',
    'tsconfig.json',
  ]) {
    const from = ['src', 'bin', 'test'].includes(name) ? join(source, name) : name;
    cpSync(from, join(work, name), {
      recursive: true,
      filter: (f) => !/^([.]env|[.]tokenbook|node_modules$|tokenbook-static)/.test(basename(f)),
    });
  }
  // Turbopack does not follow symlinks outside the temporary project root.
  cpSync('node_modules', join(work, 'node_modules'), {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
    verbatimSymlinks: true,
    filter: (f) => basename(f) !== '.cache',
  });
  cpSync(join(work, 'dist'), join(out, 'instrumented'), { recursive: true });
  const files = globSync(['src/**/*.{ts,tsx}', 'bin/**/*.mjs'], { cwd: work })
    .filter((f) => !f.endsWith('.d.ts'))
    .sort();
  const maps = {},
    deps = new Map(),
    clients = new Set();
  for (const file of files) {
    const src = read(join(work, file));
    const instrument = istanbul.createInstrumenter({
      esModules: true,
      compact: false,
      coverageGlobalScope: 'globalThis',
      coverageGlobalScopeFunc: false,
      parserPlugins: ['typescript', ...(file.endsWith('.tsx') ? ['jsx'] : [])],
    });
    let code = instrument.instrumentSync(src, file);
    const map = instrument.lastFileCoverage();
    maps[file] = map;
    // Оставляем карту координат на диске, в бандл попадают только числовые счётчики.
    const { s, f, b } = map;
    const compact = code.replace(
      /var coverageData = \{[\s\S]*?\n  \};\n  var coverage =/,
      'var coverageData = { ...' + JSON.stringify({ s, f, b }) + ',hash };\n  var coverage ='
    );
    if (compact === code) throw Error('Missing Istanbul initializer: ' + file);
    code = compact;
    if (file.startsWith('src/')) {
      const compile = (source, rewriteRelativeImportExtensions) =>
        ts.transpileModule(source, {
          fileName: file,
          compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ESNext,
            jsx: ts.JsxEmit.ReactJSX,
            verbatimModuleSyntax: true,
            rewriteRelativeImportExtensions,
            removeComments: true,
          },
        }).outputText;
      const js = compile(code, true);
      writeFileSync(
        join(out, file.replace(/^src\//, 'instrumented/').replace(/\.tsx?$/, '.js')),
        js
      );
      const native = compile(src, false);
      if (/^['"]use client['"]/.test(native) || file === 'src/preview.ts') clients.add(file);
      deps.set(
        file,
        ts
          .preProcessFile(native, true, true)
          .importedFiles.filter((x) => x.fileName.startsWith('.'))
          .map((x) => join(dirname(file), x.fileName))
      );
    }
    writeFileSync(join(work, file), code);
  }
  for (const file of clients)
    for (const dep of deps.get(file) ?? []) if (maps[dep]) clients.add(dep);
  clients.add('bin/snapshots.mjs');
  write('map.json', JSON.stringify({ maps, clients: [...clients] }));
  console.log(files.length, 'modules,', clients.size, 'client graph');
} else if (phase === 'node' || phase === 'browser') {
  const dest = join(out, phase);
  mkdirSync(dest);
  if (phase === 'browser')
    cpSync(join(out, 'instrumented'), join(work, 'dist'), { recursive: true });
  const env = {
    ...process.env,
    TB_COUNTERS: dest,
    NODE_OPTIONS: '--import=' + new URL('./coverage-hooks.mjs', import.meta.url).href,
    NEXT_TELEMETRY_DISABLED: '1',
  };
  let run;
  try {
    run = spawnSync(
      process.execPath,
      [
        '--disable-warning=ExperimentalWarning',
        '--test',
        ...args,
        phase === 'browser' ? 'test/browser.spec.ts' : 'test/**/*.test.ts',
      ],
      { cwd: work, env, stdio: 'inherit' }
    );
  } finally {
    if (phase === 'browser') cpSync('dist', join(work, 'dist'), { recursive: true });
  }
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
  if (run.status === 0 && !args.length) write(phase + '/complete', 'ok');
} else if (phase === 'report') {
  const { report } = await import('./coverage-report.mjs');
  report(out, args);
} else throw Error('Use prepare, node, browser or report');
