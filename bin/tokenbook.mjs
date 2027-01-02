#!/usr/bin/env node
// CLI: собирает из конфига временное Next.js-приложение в .tokenbook/ и запускает его.
//   tokenbook dev   [--config tokenbook.config.json] [--port 3000] [--mcp | --no-mcp]
//   tokenbook build [--config tokenbook.config.json] [--out tokenbook-static] [--check [--strict]] [--mcp | --no-mcp]
//   tokenbook check [--config tokenbook.config.json] [--json] [--strict]
//   tokenbook audit [--config tokenbook.config.json] [--json]
//   tokenbook import (tokens-studio <file|dir> | figma-variables <file> | css <file|dir> | yaml <file|dir>) [--out tokens]
//   tokenbook start [--config tokenbook.config.json] [--port 3000] [--no-mcp]
//   tokenbook mcp   [--config tokenbook.config.json] [--port 3000]   (пробный запуск на localhost)
//   tokenbook init  [--github] [--yes]
//   tokenbook usage [paths…] [--config tokenbook.config.json] [--json]
//   tokenbook context [--config tokenbook.config.json] [--out tokenbook-static]
//   tokenbook --version
//   tokenbook diff  (--git <ref> | --from <dir|config> [--to <dir|config>]) [--name v] [--impact] [--json] [--out file | --record]

import { spawn, spawnSync } from 'node:child_process';
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { globSync } from 'tinyglobby';
import { canPublishSite, publishSite, recoverSite } from './site-publication.mjs';

const HELP = `tokenbook — сайт-документация из дизайн-токенов (DTCG)

Команды
  tokenbook init     создать конфиг и стартовые файлы, запустить настройку на сайте
                     --terminal для вопросов в терминале, --yes для стандартных ответов
  tokenbook dev      запустить локальный редактор токенов, правил и настроек
  tokenbook check    проверить конфиг, типы, значения и ссылки во всех темах
  tokenbook audit    проверить контраст, палитру, шкалы, сетку и состояния
                     при нарушениях контраста команда возвращает код 1
  tokenbook usage    найти CSS-переменные и значения, заданные вручную
                     укажите пути после команды, иначе проверяются пути из usage или текущая папка
  tokenbook import   преобразовать файлы в JSON DTCG без изменения конфига
                     укажите формат и путь, например tokenbook import css ./styles --out tokens
                     tokens-studio, css и yaml принимают файл или папку, figma-variables — один файл
  tokenbook diff     сравнить токены с версией из Git (--git HEAD) или другим проектом (--from)
  tokenbook roles    проверить ссылки токенов по правилам roles
  tokenbook migrate  --from <id> --to <имя> или --remove, --code <файл.css>, --apply <версия>, --undo <запись>
  tokenbook migrate  --from <id> --source <файл токенов> --value <значение> [--apply <версия>]
  tokenbook figma-diff <файл.json> [--git HEAD] [--ancestor <файл>] [--select <id> --out <копия.json>]
  tokenbook snapshots <локальный URL журнала> --out <новая папка>
  tokenbook build    собрать статический сайт
                     с --check проверить токены, контраст и сборку во временной папке
  tokenbook start    запустить собранный сайт и MCP на Node.js. Сначала выполните tokenbook build
  tokenbook context  сохранить llms.txt, llms-full.txt, tokens.md, tokens.json и DESIGN.md
  tokenbook mcp      запустить MCP на localhost для проверки без сборки сайта

Опции
  -c, --config <путь>     конфиг, по умолчанию tokenbook.config.json
  -o, --out <путь>        build, context: папка, по умолчанию из конфига или tokenbook-static;
                          import: папка, по умолчанию tokens. Для diff укажите файл отчёта
  -p, --port <порт>       dev, start, mcp: порт, по умолчанию 3000 (для start — ещё переменная PORT)
      --base-path <путь>  build, dev, start: basePath вместо ключа в конфиге, например /v1.2.0 для версии сайта
      --mcp, --no-mcp     dev, build, start: переопределить настройку mcp для этой команды
      --host <адрес>      start: адрес, по умолчанию 0.0.0.0 (все интерфейсы)
      --json              check, audit, usage, diff: вывод в JSON
      --strict            check, build --check: вернуть код 1 и при предупреждениях о токенах
      --git <ref>         diff: сравнить конфиг из git (коммит, ветку, тег) с текущим
      --from <путь>       diff: старая версия — конфиг или папка с конфигом того же имени
      --to <путь>         diff: новая версия, по умолчанию --config
      --name <имя>        diff: название версии для журнала на сайте, например 1.4.0
      --impact           build --git <ref>: опубликовать сравнение без путей к файлам
                          diff: показать цепочки ссылок, места в коде и результаты аудита
      --fail-on-new-warnings  diff --impact: вернуть код 1 при новых предупреждениях аудита
      --record           diff: добавить изменения в журнал проекта
      --terminal          init: вопросы в терминале вместо настройки на сайте
      --github            init: добавить .github/workflows/tokenbook.yml и basePath для GitHub Pages
  -y, --yes               init: без вопросов, со стандартными ответами
  -v, --version           версия tokenbook
  -h, --help              эта справка
`;

const fail = (message) => {
  console.error(`[tokenbook] ${message}`);
  process.exit(1);
};

/**
 * Выход, когда вывод уже дописан. При выводе в канал (`check --json | jq`) запись в stdout идёт
 * асинхронно, и `process.exit` сразу после неё обрезал бы большой отчёт на 64 КБ.
 */
const finish = async (code) => {
  await new Promise((done) => process.stdout.write('', done));
  process.exit(code);
};

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: 'string', short: 'c', default: 'tokenbook.config.json' },
      out: { type: 'string', short: 'o' },
      port: { type: 'string', short: 'p' },
      json: { type: 'boolean' },
      check: { type: 'boolean' },
      strict: { type: 'boolean' },
      version: { type: 'boolean', short: 'v' },
      mcp: { type: 'boolean' },
      'no-mcp': { type: 'boolean' },
      host: { type: 'string' },
      github: { type: 'boolean' },
      yes: { type: 'boolean', short: 'y' },
      // Мастер с вводом из канала (тесты и скрипты): без терминала он по умолчанию не запускается.
      wizard: { type: 'boolean' },
      // Настройка вопросами в терминале вместо интерфейса.
      terminal: { type: 'boolean' },
      'base-path': { type: 'string' },
      git: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      name: { type: 'string' },
      impact: { type: 'boolean' },
      'fail-on-new-warnings': { type: 'boolean' },
      record: { type: 'boolean' },
      apply: { type: 'string' },
      source: { type: 'string' },
      value: { type: 'string' },
      undo: { type: 'string' },
      remove: { type: 'boolean' },
      code: { type: 'string', multiple: true },
      select: { type: 'string', multiple: true },
      ancestor: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
} catch (error) {
  console.error(`[tokenbook] ${error.message}\n`);
  console.log(HELP);
  process.exit(1);
}
const { values: args, positionals } = parsed;
// --mcp включает, --no-mcp выключает; без флага решает конфиг (`args.mcp` остаётся неопределённым).
if (args['no-mcp'] && args.mcp === true) fail('Use either --mcp or --no-mcp, not both');
if (args['no-mcp']) args.mcp = false;

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (args.version) {
  console.log(JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')).version);
  process.exit(0);
}

const COMMANDS = [
  'dev',
  'build',
  'check',
  'audit',
  'import',
  'init',
  'mcp',
  'start',
  'usage',
  'context',
  'diff',
  'roles',
  'migrate',
  'figma-diff',
  'snapshots',
];

/** Расстояние Левенштейна: сколько букв отличает опечатку от команды. */
const distance = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
};

const command = positionals[0];
if (args.help || command === undefined) {
  console.log(HELP);
  process.exit(args.help ? 0 : 1);
}
if (!COMMANDS.includes(command)) {
  const [close] = COMMANDS.map((name) => [distance(command.toLowerCase(), name), name])
    .filter(([steps]) => steps <= 2)
    .sort((a, b) => a[0] - b[0]);
  fail(
    `Unknown command: ${command}.${close ? ` Did you mean "${close[1]}"?` : ''} Run tokenbook --help to see all commands`
  );
}
if (args.check && command !== 'build') fail('Use --check with `tokenbook build`');

if (command === 'build' && args.strict && !args.check)
  fail('Use --strict with `tokenbook build --check`');
if ((args.source !== undefined || args.value !== undefined) && command !== 'migrate')
  fail('Use --source and --value with migrate.');
if (args['fail-on-new-warnings'] && !args.impact)
  fail('Use --fail-on-new-warnings with diff --impact');
if (args.impact && command !== 'diff' && command !== 'build')
  fail('--impact requires diff or build');
if (command === 'build' && args.impact && !args.git) fail('Use build --impact with --git <ref>');
if (command === 'build' && args['fail-on-new-warnings'])
  fail('--fail-on-new-warnings requires diff');
if (args.impact && args.record) fail('Use --out instead of --record with --impact');
if (command === 'build' && positionals.length > 1)
  fail(`Unexpected build argument: ${positionals[1]}`);
if (
  args.port !== undefined &&
  (!/^\d+$/.test(args.port) || Number(args.port) < 1 || Number(args.port) > 65535)
)
  fail('Use a port between 1 and 65535');

if (command === 'snapshots') {
  if (!positionals[1] || !args.out)
    fail('Use snapshots <local changelog URL> --out <new directory>');
  const { snapshots } = await import('./snapshots.mjs');
  console.log(
    JSON.stringify(
      await snapshots(positionals[1], args.out).catch((error) => fail(error.message)),
      null,
      2
    )
  );
  await finish(0);
}
const cwd = process.cwd();
const configPath = resolve(cwd, args.config);
const configDir = dirname(configPath);

/** Конфиг текущей версии: diff с --from и --to обходится без него. */
const needsConfig =
  !['init', 'import'].includes(command) && !(command === 'diff' && args.from && args.to);
if (needsConfig) {
  const { recoverProject } = await loadCore();
  await recoverProject(configDir).catch((error) => fail(error.message));
}
if (needsConfig && !existsSync(configPath))
  fail(`Config not found: ${configPath}. Run \`tokenbook init\` or pass --config <path>`);
let config = {};
if (needsConfig) {
  try {
    config = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (error) {
    fail(`Invalid JSON in ${configPath}: ${error.message}. Fix the file and run the command again`);
  }
}
if (!config || typeof config !== 'object' || Array.isArray(config))
  fail(`${configPath} must be a JSON object`);
if (config.basePath != null && typeof config.basePath !== 'string')
  fail('basePath must be a string');
if (config.output != null && typeof config.output !== 'string') fail('output must be a string');
const workRoot = join(cwd, '.tokenbook', command);
const basePath = (args['base-path'] ?? config.basePath ?? '').replace(/\/+$/, '');
const outDir = resolve(args.out ? cwd : configDir, args.out ?? config.output ?? 'tokenbook-static');
const outside = (path) => path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path);

/** Путь для сообщений: относительный внутри cwd, иначе абсолютный. */
const shown = (path) => {
  const rel = relative(cwd, path);
  return rel === '' ? '.' : outside(rel) ? path : rel;
};

const toImport = (from, file) => {
  const path = relative(from, file).split(sep).join('/');
  return path.startsWith('.') ? path : `./${path}`;
};

const commonRoot = (a, b) => {
  const left = a.split(sep);
  const right = b.split(sep);
  let index = 0;
  while (index < left.length && left[index] === right[index]) index += 1;
  return left.slice(0, index).join(sep) || sep;
};

/** Ядро пакета из dist/ — для команд без Next.js. */
async function loadCore() {
  const entry = join(packageRoot, 'dist', 'index.js');
  if (!existsSync(entry)) {
    console.error(
      '[tokenbook] dist/ not found — run `npm run build` in the tokenbook package first'
    );
    process.exit(1);
  }
  return import(pathToFileURL(entry).href);
}

// ─── Проверка ────────────────────────────────────────────────────────────────

if (command === 'roles' || command === 'migrate') {
  const { checkRoles, migrate } = await import('../dist/core/migrate.js');
  const result = await (
    command === 'roles' ? checkRoles(configPath) : migrate(configPath, args)
  ).catch((error) => fail(error.message));
  console.log(JSON.stringify(result, null, 2));
  await finish(
    command === 'roles'
      ? Number(result.some((row) => row.result === 'violation' && !row.exception))
      : Number(!!result.blocked)
  );
}

if (command === 'figma-diff') {
  if (!positionals[1] || !!args.out !== !!args.select?.length)
    fail(
      'Use figma-diff <export.json>. To write a new copy, specify --select <variable id> and --out <new file>.'
    );
  const { compareVariables } = await import('../dist/core/figma-variables.js');
  const { gitSnapshot } = await import('../dist/core/git-snapshot.js');
  const core = await loadCore();
  let snapshot, error;
  try {
    if (args.git) snapshot = await gitSnapshot(configPath, args.git);
    const source = await core.loadConfig(snapshot?.file ?? configPath);
    const { copy, ...report } = compareVariables(
      JSON.parse(readFileSync(positionals[1], 'utf8')),
      await core.buildModel(source, { preview: true, skipChangelog: true }),
      source.figmaIds,
      args.select,
      args.ancestor ? JSON.parse(readFileSync(args.ancestor, 'utf8')) : undefined
    );
    if (args.out) writeFileSync(args.out, JSON.stringify(copy, null, 2) + '\n', { flag: 'wx' });
    console.log(JSON.stringify({ base: snapshot?.sha ?? 'working tree', ...report }, null, 2));
  } catch (e) {
    error = e;
  } finally {
    if (snapshot) rmSync(snapshot.dir, { recursive: true, force: true });
  }
  if (error) fail(error.message);
  await finish(0);
}

if (command === 'check' || args.check) {
  const core = await loadCore();
  const resolvedConfig = await core.loadConfig(configPath);
  const report = await core
    .checkTokens(resolvedConfig)
    .catch((error) => fail(error.message.replace(/^\[tokenbook\] /, '')));
  console.log(
    command === 'check' && args.json
      ? JSON.stringify(report, null, 2)
      : core.formatCheckReport(report, cwd)
  );
  const failing = report.errors.length > 0 || (args.strict && report.warnings.length > 0);
  if (failing || command === 'check') await finish(failing ? 1 : 0);

  const model = await core
    .buildModel(resolvedConfig)
    .catch((error) => fail(error.message.replace(/^\[tokenbook\] /, '')));
  const audit = core.auditTokens(model);
  if (core.auditFails(model, audit)) {
    console.log(core.formatAuditReport(model, audit));
    await finish(1);
  }
}

// ─── Аудит ───────────────────────────────────────────────────────────────────

if (command === 'audit') {
  const core = await loadCore();
  const { loadProjectModel } = await import('../dist/core/load.js');
  const { config, model } = await loadProjectModel(configPath).catch((error) =>
    fail(error.message.replace(/^\[tokenbook\] /, ''))
  );
  const { scanConfiguredUsage } = await import('../dist/core/scan.js');
  const usage = await scanConfiguredUsage(model, config).catch((error) => fail(error.message));
  const audit = core.auditTokens(model, usage);
  const failing = core.auditFails(model, audit);
  console.log(
    args.json
      ? JSON.stringify(
          {
            failing,
            score: core.auditScore(audit)?.score ?? null,
            textContrast: core.textContrastIssues(model),
            ...audit,
          },
          null,
          2
        )
      : core.formatAuditReport(model, audit)
  );
  await finish(failing ? 1 : 0);
}

// ─── Импорт ──────────────────────────────────────────────────────────────────

/** Входные файлы импорта: Figma — один файл, Tokens Studio — файл или папка наборов (по файлу на набор). */
function readImportParts(format, input) {
  const read = (file) => {
    try {
      return JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      return fail(
        `Invalid JSON in ${file}: ${error.message}. Fix the file and run the command again`
      );
    }
  };
  if (format === 'figma-variables') {
    return [{ name: basename(input).replace(/\.json$/, ''), json: read(input) }];
  }
  // CSS и YAML — текстом: каждый файл (или файлы папки) разбирается отдельно.
  if (format === 'css' || format === 'yaml') {
    const pattern = format === 'css' ? /\.css$/i : /\.ya?ml$/i;
    const files = statSync(input).isDirectory()
      ? readdirSync(input)
          .filter((name) => pattern.test(name))
          .map((name) => join(input, name))
      : [input];
    return files.map((file) => ({
      name: basename(file).replace(pattern, ''),
      json: {},
      text: readFileSync(file, 'utf8'),
    }));
  }
  // Папка (формат «несколько файлов»): набор на файл, `$metadata.json` и `$themes.json` — служебные.
  return (
    statSync(input).isDirectory()
      ? readdirSync(input)
          .filter((name) => name.endsWith('.json'))
          .map((name) => [name.replace(/\.json$/, ''), join(input, name)])
      : [[basename(input).replace(/\.json$/, ''), input]]
  ).map(([name, file]) => ({ name, json: read(file) }));
}

if (command === 'import') {
  const [, format, source] = positionals;
  if (!['tokens-studio', 'figma-variables', 'css', 'yaml'].includes(format) || !source) {
    fail(
      'Usage: tokenbook import (tokens-studio <file|dir> | figma-variables <file> | css <file|dir> | yaml <file|dir>) [--out tokens]'
    );
  }
  const input = resolve(cwd, source);
  if (!existsSync(input)) fail(`File or folder not found: ${input}. Check the path`);
  const core = await loadCore();
  const parts = readImportParts(format, input);
  let plan;
  try {
    plan = core.planImport(format, parts);
  } catch (error) {
    fail(error.message.replace(/^\[tokenbook\] /, ''));
  }
  const target = resolve(cwd, args.out ?? 'tokens');
  const { written, skipped } = await core
    .writeImport(plan, target, existsSync(configPath) ? configPath : undefined)
    .catch((error) => fail(error.message.replace(/^\[tokenbook\] /, '')));
  for (const file of skipped) console.log(`[tokenbook] skipped ${shown(file)} (already exists)`);
  for (const file of written) console.log(`[tokenbook] created ${shown(file)}`);
  for (const warning of plan.warnings) console.log(`  ⚠ ${warning}`);
  const folder = relative(configDir, target).split(sep).join('/');
  const prefix = folder ? folder + '/' : '';
  console.log(
    `\nIn ${shown(configPath)}, include ${JSON.stringify(prefix + '*.json')} in "source".`
  );
  if (plan.themes.length) {
    console.log('Add these entries to "themes" in the same file.');
    console.log(
      `{ ${plan.themes.map((name) => `${JSON.stringify(name)}: [${JSON.stringify(prefix + 'themes/' + name + '.json')}]`).join(', ')} }`
    );
  }
  console.log('Run tokenbook check with this configuration.');
  process.exit(0);
}

// ─── MCP-сервер и start ──────────────────────────────────────────────────────
// MCP только публичный: по HTTP на вашем домене (`tokenbook start`). Команда `mcp` — пробный запуск
// на localhost, чтобы проверить сервер до выкладки. Порт выбирает разработчик (--port).

/** MCP включён: флаг --mcp / --no-mcp сильнее ключа `mcp` в конфиге. */
const mcpEnabled = args.mcp ?? config.mcp !== 'off';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.xml': 'application/xml',
};

/**
 * HTTP-сервер: собранный сайт (если задана `staticDir`) и MCP на `/mcp` и под `basePath`.
 * Токены для MCP читаются из исходных файлов на каждый запрос — правки видны без перезапуска.
 */
async function serve({ host, port, staticDir, mcp }) {
  const core = await loadCore();
  const { createServer } = await import('node:http');
  const getModel = async () =>
    staticDir
      ? core.loadTokenbook(configPath)
      : core.buildModel(await core.loadConfig(configPath), { includeReferences: true });
  const mcpPath = `${staticDir ? basePath : ''}/mcp`;
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, mcp-protocol-version, mcp-session-id',
  };
  const json = (response, status, body) =>
    response
      .writeHead(status, { ...cors, 'content-type': 'application/json' })
      .end(JSON.stringify(body));

  const handleMcp = async (request, response) => {
    const limit = 1024 * 1024;
    const chunks = [];
    let bytes = 0;
    try {
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        bytes += chunk.length;
        if (bytes > limit) {
          return response.writeHead(413, { ...cors, connection: 'close' }).end();
        }
        chunks.push(chunk);
      }
    } catch {
      // Клиент оборвал запрос на середине тела: отвечать некому.
      return response.destroy();
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
    } catch {
      return json(response, 400, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      });
    }
    try {
      const model = await getModel();
      if (model.mcp === 'off' && args.mcp !== true) return response.writeHead(404, cors).end();
      const result = await core.handleMcpHttp(
        async () => model,
        body,
        staticDir
          ? undefined
          : {
              config: configPath,
              host: request.headers.host,
              origin: request.headers.origin,
            }
      );
      response.writeHead(result.status, { ...cors, 'content-type': 'application/json' });
      response.end(result.body === undefined ? undefined : JSON.stringify(result.body));
    } catch (error) {
      json(response, 500, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32603, message: error.message },
      });
    }
  };

  const serveFile = (url, response) => {
    let path;
    try {
      path = decodeURIComponent(url.split('?')[0]);
    } catch {
      return response.writeHead(400).end('Invalid path');
    }
    if (path.includes('\0')) return response.writeHead(400).end('Invalid path');
    if (basePath && (path === basePath || path.startsWith(`${basePath}/`))) {
      path = path.slice(basePath.length) || '/';
    }
    let root;
    try {
      root = realpathSync(staticDir);
    } catch {
      return response.writeHead(404, { 'content-type': TYPES['.html'] }).end('Not found');
    }
    const rootPrefix = root.endsWith(sep) ? root : root + sep;
    const readAsset = (path) => {
      const file = resolve(root, `.${path.startsWith('/') ? path : `/${path}`}`);
      if (!file.startsWith(rootPrefix) && file !== root) return undefined;
      try {
        const target = realpathSync(file);
        if (!target.startsWith(rootPrefix)) return undefined;
        const before = statSync(target, { bigint: true });
        if (!before.isFile()) return undefined;
        const fd = openSync(
          target,
          constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
        );
        try {
          // Отдаём открытый файл после повторной проверки пути на случай замены сайта или ссылки.
          const opened = fstatSync(fd, { bigint: true });
          if (
            before.dev !== opened.dev ||
            before.ino !== opened.ino ||
            realpathSync(target) !== target
          ) {
            return undefined;
          }
          return readFileSync(fd);
        } finally {
          closeSync(fd);
        }
      } catch {
        return undefined;
      }
    };
    const candidates = [path, `${path.replace(/\/+$/, '')}/index.html`, `${path}.html`];
    for (const candidate of candidates) {
      const contents = readAsset(candidate);
      if (contents !== undefined) {
        response.writeHead(200, {
          'content-type': TYPES[extname(candidate).toLowerCase()] ?? 'application/octet-stream',
        });
        return response.end(contents);
      }
    }
    response.writeHead(404, { 'content-type': TYPES['.html'] });
    response.end(readAsset('/404.html') ?? 'Not found');
  };

  createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0].replace(/\/+$/, '');
    if (mcp && (path === mcpPath || path === '/mcp' || (!staticDir && path === ''))) {
      if (request.method === 'OPTIONS') return response.writeHead(204, cors).end();
      if (request.method === 'POST') return void handleMcp(request, response);
      return response.writeHead(405, { ...cors, allow: 'POST, OPTIONS' }).end();
    }
    if (staticDir && (request.method === 'GET' || request.method === 'HEAD')) {
      return serveFile(request.url ?? '/', response);
    }
    response.writeHead(404, cors).end();
  }).listen(port, host, () => {
    const where = `http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`;
    if (staticDir) console.error(`[tokenbook] Site: ${where}${basePath}/`);
    if (mcp) console.error(`[tokenbook] MCP: ${where}${mcpPath}`);
    else console.error('[tokenbook] MCP is off (--no-mcp or "mcp": "off" in the config)');
  });
  await new Promise(() => {});
}

if (command === 'mcp') {
  if (!mcpEnabled) {
    console.error('[tokenbook] The MCP server is switched off ("mcp": "off" in the config)');
    process.exit(1);
  }
  console.error(
    '[tokenbook] Test run on localhost only. To publish the server on your domain, use `tokenbook start`.'
  );
  await serve({ host: '127.0.0.1', port: Number(args.port) || 3000, mcp: true });
}

if (command === 'start') {
  await recoverSite(outDir, { shown, allowReadOnly: true }).catch((error) => fail(error.message));
  if (
    !statSync(join(outDir, 'index.html'), { throwIfNoEntry: false })?.isFile() ||
    !statSync(join(outDir, '_next'), { throwIfNoEntry: false })?.isDirectory()
  )
    fail(`No built site in ${outDir}. Run \`tokenbook build\` first`);
  const port = Number(args.port ?? process.env.PORT) || 3000;
  await serve({
    host: args.host ?? process.env.HOST ?? '0.0.0.0',
    port,
    staticDir: outDir,
    mcp: mcpEnabled,
  });
}

// ─── Новый проект ────────────────────────────────────────────────────────────

if (command === 'init') {
  const core = await loadCore();
  // Проект создаётся рядом с конфигом: `--config site/tokenbook.config.json` пишет файлы в `site/`.
  const projectDir = configDir;
  const configName = basename(configPath);
  const name = basename(projectDir);
  const systemLocale = /^ru/i.test(process.env.LC_ALL || process.env.LANG || '') ? 'ru' : 'en';
  if (existsSync(configPath))
    fail(`${shown(configPath)} already exists. Edit it, or delete it to start over`);

  // Мастер — в терминале; с --yes и без терминала (CI, скрипты) — стандартные ответы.
  let answers = {
    locale: systemLocale,
    locales: [systemLocale],
    title: name,
    tokens: 'starter',
    dark: false,
    generate: [],
    ai: true,
    github: args.github === true,
    importSource: null,
  };
  // С терминала `init` не задаёт вопросов: создаёт проект с токенами по умолчанию и открывает сайт, где
  // настройка идёт по шагам (название и язык, токены, ИИ). Вопросы в терминале — по флагу --terminal;
  // без терминала (CI, скрипты) и с --yes остаются стандартные ответы.
  const terminal = args.terminal === true || args.wizard === true;
  const inBrowser = !args.yes && !terminal && Boolean(process.stdin.isTTY);
  if (!args.yes && (terminal || (process.stdin.isTTY && !inBrowser))) {
    const { runWizard } = await import('./init-wizard.mjs');
    const result = await runWizard({ cwd, folderName: name, github: args.github === true });
    if (result.cancelled) process.exit(130);
    answers = result;
  }

  // Темы, пары контраста и обзор стартового набора зависят от его палитры.
  if (
    answers.tokens === 'starter' &&
    lstatSync(join(projectDir, 'tokens/base.json'), { throwIfNoEntry: false })
  ) {
    answers.tokens = 'none';
    console.log('[tokenbook] skipped tokens/base.json (already exists)');
  }
  const files = core.initFiles({
    title: answers.title,
    locale: answers.locale,
    locales: answers.locales,
    github: answers.github ? name : undefined,
    color: answers.color,
    dark: answers.dark,
    generate: answers.generate,
    ai: answers.ai,
    tokens: answers.tokens,
  });
  console.log('');
  const created = [];
  if (answers.importSource) {
    const { format, path } = answers.importSource;
    const { initImport } = await import('../dist/core/import.js');
    try {
      const plan = core.planImport(format, readImportParts(format, resolve(cwd, path)));
      const result = await initImport(configPath, files['tokenbook.config.json'], plan);
      console.log(`[tokenbook] created ${shown(configPath)}`);
      for (const file of result.written) console.log(`[tokenbook] created ${shown(file)}`);
      for (const warning of [...plan.warnings, result.changelogError]) {
        if (warning) console.log(`  ⚠ ${warning.replace(/^\[tokenbook\] /, '')}`);
      }
    } catch (error) {
      fail(error.message.replace(/^\[tokenbook\] /, ''));
    }
  }
  for (const [file, content] of Object.entries(files)) {
    if (answers.importSource && file === 'tokenbook.config.json') continue;
    const target = file === 'tokenbook.config.json' ? configName : file;
    const path = join(projectDir, target);
    mkdirSync(dirname(path), { recursive: true });
    try {
      writeFileSync(path, content, { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      console.log(`[tokenbook] skipped ${file} (already exists)`);
      continue;
    }
    created.push(file);
    console.log(`[tokenbook] created ${file}`);
  }
  // Настройка в интерфейсе: метка «не закончена» ведёт сайт на страницу первого запуска.
  if (inBrowser) await core.startOnboarding(projectDir, created, files);

  // Файлы стилей собираем сразу: у человека есть результат, который можно подключить в код.
  if (answers.generate.length > 0) {
    try {
      // Свой файл стилей в проекте не перезаписываем: его можно собрать позже в «Настройках».
      const result = await core.writeGenerated(configPath, projectDir, { keepExisting: true });
      for (const file of result.files) console.log(`[tokenbook] created ${file.path}`);
      for (const file of result.kept) console.log(`[tokenbook] skipped ${file} (already exists)`);
    } catch (error) {
      console.log(`  ⚠ ${error.message.replace(/^\[tokenbook\] /, '')}`);
    }
  }

  const ignore = join(projectDir, '.gitignore');
  const text = existsSync(ignore) ? readFileSync(ignore, 'utf8') : '';
  const missing = ['.tokenbook/', 'tokenbook-static/'].filter(
    (line) => !text.split('\n').includes(line)
  );
  if (missing.length > 0) {
    writeFileSync(
      ignore,
      `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${missing.join('\n')}\n`
    );
    console.log(`[tokenbook] added ${missing.join(', ')} to .gitignore`);
  }

  const ru = answers.locale === 'ru';
  if (!inBrowser) console.log(`\n${ru ? 'Готово.' : 'Done.'}`);
  if (answers.ai && !inBrowser) {
    console.log(
      ru
        ? 'Откройте «Контекст для ИИ», чтобы выбрать файл для помощника или подключить MCP.'
        : 'Open AI context to choose a file for your assistant or connect MCP.'
    );
  }
  // После мастера предлагаем сразу открыть сайт: dev запускается этим же пакетом. В режиме интерфейса — без вопроса.
  if (!args.yes && process.stdin.isTTY) {
    let open = true;
    if (!inBrowser) {
      const { createInterface } = await import('node:readline/promises');
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const answer = (
        await rl.question(ru ? '\nОткрыть сайт сейчас? [Y/n] ' : '\nOpen the site now? [Y/n] ')
      ).trim();
      rl.close();
      open = answer === '' || /^(д|да|y|yes)$/i.test(answer);
    } else {
      console.log(
        ru
          ? '\nОткройте адрес из терминала в браузере, чтобы настроить проект.'
          : '\nOpen the URL printed in the terminal to set up your project.'
      );
    }
    if (open) {
      const child = spawn(
        process.execPath,
        [
          fileURLToPath(import.meta.url),
          'dev',
          '--config',
          configPath,
          '--port',
          args.port ?? '3000',
        ],
        { cwd: projectDir, stdio: 'inherit' }
      );
      process.on('SIGINT', () => child.kill('SIGINT'));
      child.on('exit', (code) => process.exit(code ?? 0));
      await new Promise(() => {});
    }
  }
  const commandPrefix =
    packageRoot === join(cwd, '.tokenbook/node_modules/tokenbook')
      ? 'npx --prefix .tokenbook tokenbook'
      : 'npx tokenbook';
  console.log(`\n${ru ? 'Дальше' : 'Next'}: ${commandPrefix} dev`);
  process.exit(0);
}

// ─── Использование ───────────────────────────────────────────────────────────

if (command === 'usage') {
  const core = await loadCore();
  const { loadProjectModel } = await import('../dist/core/load.js');
  const { config, model } = await loadProjectModel(configPath).catch((error) =>
    fail(error.message.replace(/^\[tokenbook\] /, ''))
  );
  const paths = positionals.slice(1);
  // Без путей — папки из ключа `usage` (от папки конфига), иначе текущая папка.
  const report = await core
    .scanUsage(
      model,
      paths.length > 0
        ? { cwd, paths }
        : config.usage?.length
          ? { cwd: config.rootDir, paths: config.usage }
          : { cwd, paths: ['.'] }
    )
    .catch((error) => fail(error.message));
  console.log(args.json ? JSON.stringify(report, null, 2) : core.formatUsageReport(report));
  await finish(0);
}

// ─── Журнал изменений ────────────────────────────────────────────────────────

/** Версия токенов по пути: конфиг или папка с конфигом того же имени, что и --config. */
const configAt = (path) => {
  const full = resolve(cwd, path);
  if (!existsSync(full)) throw new Error(`Not found: ${full}`);
  const file = statSync(full).isDirectory() ? join(full, basename(configPath)) : full;
  if (!existsSync(file)) throw new Error(`Config not found: ${file}`);
  return file;
};

if (command === 'diff') {
  if (!args.git && !args.from) fail('diff needs --git <ref> or --from <path>');
  if (args.record && args.out) fail('Use either --record or --out');
  const core = await loadCore();
  const { gitSnapshot } = await import('../dist/core/git-snapshot.js');
  const snapshot = args.git
    ? await gitSnapshot(configPath, args.git).catch((error) => fail(error.message))
    : null;
  let error;
  let exitCode = 0;
  try {
    const fromFile = snapshot ? snapshot.file : configAt(args.from);
    const toFile = args.to ? configAt(args.to) : configPath;
    const configs = await Promise.all([fromFile, toFile].map((file) => core.loadConfig(file)));
    const [from, to] = await Promise.all(
      configs.map((project) =>
        core.buildModel(project, {
          preview: args.record === true,
          skipChangelog: true,
          includeReferences: args.impact,
        })
      )
    );
    const diff = core.diffModels(from, to, {
      from: args.git ?? shown(fromFile),
      to: args.to ? shown(toFile) : args.git ? 'working tree' : shown(toFile),
      name: args.name,
      date: new Date().toISOString().slice(0, 10),
    });
    let report = diff;
    let format = core.formatDiffMarkdown;
    if (args.impact) {
      const impact = await import('../dist/core/impact.js');
      report = await impact.buildImpact(from, to, diff, configs[1], configs[0]);
      if (snapshot) {
        const cwd = dirname(toFile);
        const head = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd, encoding: 'utf8' });
        const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=normal'], {
          cwd,
          encoding: 'utf8',
        });
        report.git = {
          base: snapshot.sha,
          head: head.status === 0 ? head.stdout.trim() : null,
          dirty: status.status === 0 ? !!status.stdout : null,
        };
      }
      format = impact.formatImpactMarkdown;
      if (args['fail-on-new-warnings'] && report.summary.newWarnings) exitCode = 1;
    }
    const text = args.json ? JSON.stringify(report, null, 2) + '\n' : format(report);
    if (args.record) {
      const file = await core.writeChangelog(dirname(toFile), diff);
      if (file) console.error(`[tokenbook] Changelog entry saved to ${shown(file)}`);
    }
    if (args.out) {
      const file = resolve(cwd, args.out);
      const info = lstatSync(file, { throwIfNoEntry: false });
      if (info && (!info.isFile() || info.nlink > 1))
        throw new Error('Choose a regular report file without links: ' + file);
      const { projectTokenFiles } = await import('../dist/core/project-files.js');
      const output = await projectTokenFiles([{ file, before: null, after: text }]);
      await output.assertOutputs(configs[1], toFile);
      if (!snapshot) await output.assertOutputs(configs[0], fromFile);
      mkdirSync(dirname(file), { recursive: true });
      if (!info) writeFileSync(file, text, { flag: 'wx' });
      else {
        const temp = mkdtempSync(join(dirname(file), '.tokenbook-report-'));
        try {
          writeFileSync(join(temp, 'report'), text, { mode: info.mode });
          renameSync(join(temp, 'report'), file);
        } finally {
          rmSync(temp, { recursive: true, force: true });
        }
      }
      console.log(
        args.impact
          ? `[tokenbook] ${report.summary.tokens} affected tokens → ${args.out}`
          : `[tokenbook] ${diff.added.length} added, ${diff.removed.length} removed, ${diff.changed.length} changed → ${args.out}`
      );
    } else {
      process.stdout.write(text);
    }
  } catch (caught) {
    error = caught;
  }
  // Снимок убираем до выхода: process.exit внутри try не дал бы выполниться finally.
  if (snapshot) rmSync(snapshot.dir, { recursive: true, force: true });
  if (error) fail(error.message.replace(/^\[tokenbook\] /, ''));
  await finish(exitCode);
}

// ─── Контекст для ИИ ─────────────────────────────────────────────────────────

if (command === 'context') {
  const core = await loadCore();
  const { dir, files } = await core
    .writeContext(configPath, { out: args.out ? outDir : undefined })
    .catch((error) => fail(error.message.replace(/^\[tokenbook\] /, '')));
  const written = files.map(({ file }) => file);
  console.log(
    `[tokenbook] ${written.join(', ') || 'no files: all of them are switched off in the config'} → ${shown(resolve(configDir, dir))}`
  );
  process.exit(0);
}

// ─── Временное приложение ────────────────────────────────────────────────────

function writeApp(workDir, { isBuild, contextFiles, impact, cardFiles = false }) {
  // В dev всегда включена правка (и «Настройки», «Помощь»); сборка — только сайт.
  const edit = !isBuild;
  const appDir = join(workDir, 'app');
  rmSync(join(workDir, 'app'), { recursive: true, force: true });
  mkdirSync(join(appDir, '[[...slug]]'), { recursive: true });
  // Файлы для ИИ-агентов — route handlers: в dev отдаются на лету, при export — файлы в корне.
  // `publish.agents: false` — файлов для ИИ в собранном сайте нет (в `dev` они остаются).
  const contextRoutes = Object.fromEntries(
    (edit
      ? contextFiles
      : config.publish?.agents === false
        ? []
        : contextFiles.filter((file) => config.context?.files?.[file] !== false)
    ).map((file) => [
      `app/${file}/route.js`,
      `import { tokenbook } from '../tokenbook.mjs';

export const dynamic = '${edit ? 'force-dynamic' : 'force-static'}';
export const GET = tokenbook.contextRoute('${file}');
`,
    ])
  );

  const searchFile = config.site?.search !== false;

  const entry = join(packageRoot, 'dist', 'next', 'index.js');
  if (!existsSync(entry)) {
    console.error(
      '[tokenbook] dist/ not found — run `npm run build` in the tokenbook package first'
    );
    process.exit(1);
  }

  // Относительные пути к CSS — от конфига; пакеты (@fontsource/...) — как есть.
  const cssImports = (config.css ?? [])
    .map((item) => (item.startsWith('.') || isAbsolute(item) ? resolve(configDir, item) : item))
    .map((item) =>
      isAbsolute(item) ? toImport(appDir, existsSync(item) ? realpathSync(item) : item) : item
    )
    .map((item) => `import ${JSON.stringify(item)};`)
    .join('\n');

  const files = {
    '.gitignore': '*\n',
    'next.config.mjs': `/** @type {import('next').NextConfig} */
export default {
  ${isBuild ? "output: 'export',\n  experimental: { globalNotFound: true }," : ''}
  env: { TOKENBOOK_BUILD: ${JSON.stringify(isBuild ? '1' : '')} },
  basePath: ${JSON.stringify(basePath)},
  trailingSlash: true,
  images: { unoptimized: true },
  devIndicators: false,
  agentRules: false,
  turbopack: { root: ${JSON.stringify(commonRoot(commonRoot(cwd, packageRoot), realpathSync(configDir)))} },
  outputFileTracingRoot: ${JSON.stringify(commonRoot(commonRoot(cwd, packageRoot), realpathSync(configDir)))},
};
`,
    'app/tokenbook.mjs': `import { createTokenbook } from ${JSON.stringify(toImport(appDir, entry))};

export const tokenbook = createTokenbook({
  config: ${JSON.stringify(configPath)},
  contextUrl: ${JSON.stringify(basePath)},${
    searchFile ? `\n  searchUrl: ${JSON.stringify(`${basePath}/tokenbook-search`)},` : ''
  }
  ${cardFiles ? `cardUrl: ${JSON.stringify(`${basePath}/tokenbook-cards`)},` : ''}
  basePath: ${JSON.stringify(basePath)},
  trailingSlash: true,
  edit: ${edit},
  ${impact ? `impact: ${JSON.stringify(impact)},` : ''}
});
`,
    'app/layout.jsx': `${cssImports}
import { tokenbook } from './tokenbook.mjs';

// Заголовок задаёт страница. У 404 он зависит от языка в адресе.
export async function generateMetadata() {
  const { description } = await tokenbook.generateMetadata({ params: Promise.resolve({}) });
  return { description };
}

export default function RootLayout({ children }) {
  return <tokenbook.Layout>{children}</tokenbook.Layout>;
}
`,
    'app/[[...slug]]/page.jsx': `import { tokenbook } from '../tokenbook.mjs';

export const dynamicParams = false;
export const generateStaticParams = tokenbook.generateStaticParams;
export const generateMetadata = tokenbook.generateMetadata;

export default tokenbook.Page;
`,
    // Неизвестный адрес: 404 в каркасе документации; при export из него получается 404.html.
    // В сборке это отдельная страница (`global-not-found`): обычный `not-found` Next кладёт в данные каждой
    // страницы целиком, вместе с меню, — около 100 КБ на страницу.
    ...(isBuild
      ? {
          'app/global-not-found.jsx': `${cssImports}
import { tokenbook } from './tokenbook.mjs';

export const generateMetadata = tokenbook.notFoundMetadata;

export default function GlobalNotFound() {
  return (
    <tokenbook.Layout>
      <tokenbook.NotFound />
    </tokenbook.Layout>
  );
}
`,
        }
      : {
          'app/not-found.jsx': `import { tokenbook } from './tokenbook.mjs';

export const generateMetadata = tokenbook.notFoundMetadata;

export default tokenbook.NotFound;
`,
        }),
    ...contextRoutes,
    ...(cardFiles
      ? {
          'app/tokenbook-cards/[locale]/[file]/route.js': `import { tokenbook } from '../../../tokenbook.mjs';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const generateStaticParams = tokenbook.cardRoute.generateStaticParams;
export const GET = tokenbook.cardRoute.GET;
`,
        }
      : {}),
    // Индекс поиска — файл на язык, а не копия в каждой странице: читается при первом открытии поиска.
    ...(searchFile
      ? {
          'app/tokenbook-search/[file]/route.js': `import { tokenbook } from '../../tokenbook.mjs';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const generateStaticParams = tokenbook.searchRoute.generateStaticParams;
export const GET = tokenbook.searchRoute.GET;
`,
        }
      : {}),
    // Публичный MCP по HTTP: в dev маршрут `/mcp`; статичная сборка его не содержит (нужен сервер: `tokenbook mcp --http`).
    ...(!isBuild && mcpEnabled
      ? {
          'app/mcp/route.js': `import { tokenbook } from '../tokenbook.mjs';

export const dynamic = 'force-dynamic';
export const POST = tokenbook.mcpRoute.POST;
export const OPTIONS = tokenbook.mcpRoute.OPTIONS;
`,
        }
      : {}),
    ...(edit
      ? {
          'app/tokenbook-api/files/route.js': `import { tokenbook } from '../../tokenbook.mjs';

export const dynamic = 'force-dynamic';
export const GET = tokenbook.editRoute.GET;
export const POST = tokenbook.editRoute.POST;
`,
        }
      : {}),
  };

  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(workDir, file)), { recursive: true });
    writeFileSync(join(workDir, file), content);
  }
}

// ─── Запуск Next.js ──────────────────────────────────────────────────────────

function nextBin() {
  // При установке в .tokenbook запускаем тот же Next, который видит временное приложение.
  for (const base of [join(workRoot, 'package.json'), join(packageRoot, 'package.json')]) {
    try {
      return createRequire(base).resolve('next/dist/bin/next');
    } catch {}
  }
  console.error(
    '[tokenbook] Package `next` is missing. Run npm install --prefix .tokenbook tokenbook next react@19 react-dom@19'
  );
  process.exit(1);
}

function runNext(workDir, nextArgs) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [nextBin(), ...nextArgs], {
      cwd: workDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        NEXT_TELEMETRY_DISABLED: '1',
        // Флаг --mcp / --no-mcp доходит до модели сайта через окружение.
        ...(args.mcp === undefined ? {} : { TOKENBOOK_MCP: args.mcp ? 'on' : 'off' }),
      },
    });
    const stop = () => child.kill('SIGINT');
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    child.on('exit', (code, signal) => done(code ?? (signal === 'SIGINT' ? 130 : 1)));
  });
}

if (command === 'dev') {
  const { CONTEXT_FILES } = await loadCore();
  writeApp(workRoot, { isBuild: false, contextFiles: CONTEXT_FILES });
  // dev пишет в файлы проекта: сервер слушает только этот компьютер, а не всю сеть.
  process.exit(
    await runNext(workRoot, ['dev', '--port', args.port ?? '3000', '--hostname', '127.0.0.1'])
  );
}

if (command === 'build') {
  const { CHANGELOG_DIR, CONTEXT_FILES, loadTokenbook } = await loadCore();
  // rmSync ниже стирает папку целиком — нельзя, чтобы это был проект или его родитель.
  // Проверяем до сборки, чтобы не ждать Next впустую.
  const inside = (parent, child) => !outside(relative(parent, child));
  const assertOutputSafe = (currentConfig) => {
    // Как при чтении проекта, исключения действуют только внутри своего набора шаблонов.
    const sources = [
      currentConfig.source ?? [],
      ...Object.values(currentConfig.themes ?? {}),
      currentConfig.rules ?? ['rules/*.md'],
      currentConfig.pages ?? ['pages/*.md'],
      currentConfig.changelog ?? [],
    ].flatMap((patterns) => globSync(patterns, { cwd: configDir, absolute: true }));
    const inputs = [
      cwd,
      configDir,
      configPath,
      workRoot,
      packageRoot,
      join(configDir, CHANGELOG_DIR),
      ...sources,
      ...(currentConfig.css ?? [])
        .filter((file) => file.startsWith('.') || isAbsolute(file))
        .map((file) => resolve(configDir, file)),
      ...[currentConfig.brand?.logo, currentConfig.brand?.logoDark]
        .filter((file) => typeof file === 'string')
        .map((file) => file.trim())
        .filter((file) => file && !/^(https?:\/\/|data:image\/)/.test(file))
        .map((file) => resolve(configDir, file)),
      ...Object.values(currentConfig.translations ?? {})
        .filter((file) => typeof file === 'string' && file !== '')
        .map((file) => resolve(configDir, file)),
    ];
    // Учитываем симлинки и ещё не созданные папки внутри них.
    const [realOut, realWorkRoot] = [outDir, workRoot].map((file) => {
      let parent = file;
      while (!existsSync(parent)) parent = dirname(parent);
      return resolve(realpathSync(parent), relative(parent, file));
    });
    const overlapsInput = inputs.some((file) => {
      if (inside(outDir, file)) return true;
      // Проверяем и цель, и пути к ней: удаление папки может убрать сам симлинк.
      for (let path = file; ; path = dirname(path)) {
        if (
          existsSync(path) &&
          inside(realOut, resolve(realpathSync(path), relative(path, file)))
        ) {
          return true;
        }
        if (path === dirname(path)) return false;
      }
    });
    if (overlapsInput || inside(realWorkRoot, realOut)) {
      throw new Error(`Refusing to overwrite ${outDir}: choose a dedicated output folder`);
    }
  };
  const verifyCurrentOutput = () => {
    const current = readFileSync(configPath, 'utf8');
    assertOutputSafe(JSON.parse(current));
    return current;
  };
  if (!args.check) {
    try {
      assertOutputSafe(config);
    } catch (error) {
      fail(error.message);
    }
    await recoverSite(outDir, { shown }).catch((error) => fail(error.message));
    // Папка с чужими файлами (например, `--out src`): в ней нет прошлой сборки — не стираем.
    if (!canPublishSite(outDir)) {
      fail(
        `${shown(outDir)} is not empty or is not a folder built by Tokenbook. Choose an empty folder.`
      );
    }
  }
  mkdirSync(workRoot, { recursive: true });
  const workDir = mkdtempSync(join(workRoot, 'run-'));
  process.once('exit', () => rmSync(workDir, { recursive: true, force: true }));
  let impact;
  if (args.impact) {
    const { impactView } = await import('../dist/core/impact-view.js');
    impact = await impactView(configPath, args.git, false).catch((error) => fail(error.message));
  }
  // Next не экспортирует динамический маршрут, если у него нет ни одного файла.
  const model = await loadTokenbook(configPath).catch((error) => fail(error.message));
  writeApp(workDir, {
    isBuild: true,
    contextFiles: CONTEXT_FILES,
    impact,
    cardFiles: model.sections.length > 0,
  });
  const code = await runNext(workDir, ['build']);
  if (code !== 0) process.exit(code);
  if (args.check) {
    console.log('\n[tokenbook] Static site build passed');
    await finish(0);
  }
  mkdirSync(dirname(outDir), { recursive: true });
  await publishSite(outDir, {
    configPath,
    exportDir: join(workDir, 'out'),
    shown,
    verifyCurrentOutput,
    contextFiles: CONTEXT_FILES,
  }).catch((error) => fail(error.message));
  console.log(`\n[tokenbook] Static site: ${shown(outDir)}`);
}
