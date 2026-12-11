#!/usr/bin/env node
// CLI: собирает из конфига временное Next.js-приложение в .tokenbook/ и запускает его.
//   tokenbook dev   [--config tokenbook.config.json] [--port 3000] [--mcp | --no-mcp]
//   tokenbook build [--config tokenbook.config.json] [--out tokenbook-static] [--mcp | --no-mcp]
//   tokenbook check [--config tokenbook.config.json] [--json] [--strict]
//   tokenbook audit [--config tokenbook.config.json] [--json]
//   tokenbook import (tokens-studio <file|dir> | figma-variables <file> | css <file|dir> | yaml <file|dir>) [--out tokens]
//   tokenbook start [--config tokenbook.config.json] [--port 3000] [--no-mcp]
//   tokenbook mcp   [--config tokenbook.config.json] [--port 3000]   (пробный запуск на localhost)
//   tokenbook init  [--github] [--yes]
//   tokenbook usage [paths…] [--config tokenbook.config.json] [--json]
//   tokenbook context [--config tokenbook.config.json] [--out tokenbook-static]
//   tokenbook --version
//   tokenbook diff  (--git <ref> | --from <dir|config> [--to <dir|config>]) [--name v] [--json] [--out file | --record]

import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  accessSync,
  closeSync,
  constants,
  cpSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  watch,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { globSync } from 'tinyglobby';

const HELP = `tokenbook — сайт-документация из дизайн-токенов (DTCG)

Команды:
  tokenbook init     создать проект в текущей папке и открыть сайт: дальше настройка идёт по шагам там.
                     --terminal — вопросы в терминале, --yes — без вопросов, --github — публикация на GitHub Pages
  tokenbook dev      открыть сайт на своём компьютере: правка токенов и правил на страницах, «Настройки» и «Помощь»
  tokenbook build    собрать статичный сайт
  tokenbook start    запустить собранный сайт и MCP-сервер на своём домене. Сначала tokenbook build, затем
                     tokenbook start --port 8080 за вашим доменом (nginx, Docker, любой хостинг с Node)
  tokenbook check    проверить токены: ссылки, типы, значения, темы
  tokenbook audit    проверить значения: контраст, дальтонизм, шкалы, сетку, полноту.
                     Код выхода 1, если есть нарушения WCAG
  tokenbook usage    найти токены в коде: какие не используются и где значение написано вручную.
                     Папки берутся из ключа usage в конфиге, без него — текущая папка
  tokenbook import   перевести токены в DTCG: tokens-studio <файл|папка>, figma-variables <файл>,
                     css <файл|папка> или yaml <файл|папка>
  tokenbook context  собрать файлы для ИИ: llms.txt, llms-full.txt, tokens.md, tokens.json, DESIGN.md
  tokenbook diff     сравнить два состояния токенов (Markdown или JSON)
  tokenbook mcp      проверить MCP-сервер на localhost до публикации. Рабочий сервер — tokenbook start

Опции:
  -c, --config <путь>     конфиг, по умолчанию tokenbook.config.json
  -o, --out <путь>        build, context: папка, по умолчанию из конфига или tokenbook-static;
                          diff: файл, без него — вывод в терминал
  -p, --port <порт>       dev, start, mcp: порт, по умолчанию 3000 (для start — ещё переменная PORT)
      --base-path <путь>  build, dev, start: basePath вместо ключа в конфиге, например /v1.2.0 для версии сайта
      --mcp, --no-mcp     dev, build, start: включить или выключить MCP-сервер. Сильнее ключа mcp в конфиге
      --host <адрес>      start: адрес, по умолчанию 0.0.0.0 (все интерфейсы)
      --json              check, audit, usage, diff: вывод в JSON
      --strict            check: код выхода 1 и при предупреждениях — для CI
      --git <ref>         diff: сравнить конфиг из git (коммит, ветку, тег) с текущим
      --from <путь>       diff: старая версия — конфиг или папка с конфигом того же имени
      --to <путь>         diff: новая версия, по умолчанию --config
      --name <имя>        diff: название версии для журнала на сайте, например 1.4.0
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
      record: { type: 'boolean' },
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
const workRoot = join(cwd, '.tokenbook', command);
const basePath = (args['base-path'] ?? config.basePath ?? '').replace(/\/+$/, '');
const CONTEXT_FILES = ['llms.txt', 'llms-full.txt', 'tokens.md', 'tokens.json', 'DESIGN.md'];
const outDir = resolve(args.out ? cwd : configDir, args.out ?? config.output ?? 'tokenbook-static');

/** Путь для сообщений: относительный внутри cwd, иначе абсолютный. */
const shown = (path) => {
  const rel = relative(cwd, path);
  return rel === '' ? '.' : rel.startsWith('..') ? path : rel;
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

if (command === 'check') {
  const core = await loadCore();
  const report = await core
    .checkTokens(await core.loadConfig(configPath))
    .catch((error) => fail(error.message.replace(/^\[tokenbook\] /, '')));
  console.log(args.json ? JSON.stringify(report, null, 2) : core.formatCheckReport(report, cwd));
  const failing = report.errors.length > 0 || (args.strict && report.warnings.length > 0);
  await finish(failing ? 1 : 0);
}

// ─── Аудит ───────────────────────────────────────────────────────────────────

if (command === 'audit') {
  const core = await loadCore();
  const model = await core
    .loadTokenbook(configPath)
    .catch((error) => fail(error.message.replace(/^\[tokenbook\] /, '')));
  const config = await core.loadConfig(configPath);
  const usage =
    config.usage?.length && model.audit.usage
      ? await core
          .scanUsage(model, { cwd: config.rootDir, paths: config.usage })
          .catch((error) => fail(error.message))
      : null;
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
  let hint = 'add "tokens/*.json" to `source` in tokenbook.config.json, then tokenbook check';
  let plan;
  try {
    plan = core.planImport(format, parts);
  } catch (error) {
    fail(error.message.replace(/^\[tokenbook\] /, ''));
  }
  if (plan.themes.length > 0) {
    hint += `\nThemes: "themes": { ${plan.themes.map((name) => `"${name}": ["tokens/themes/${name}.json"]`).join(', ')} }`;
  }
  const target = resolve(cwd, args.out ?? 'tokens');
  const { written, skipped } = await core
    .writeImport(plan, target, existsSync(configPath) ? configPath : undefined)
    .catch((error) => fail(error.message.replace(/^\[tokenbook\] /, '')));
  for (const file of skipped) console.log(`[tokenbook] skipped ${shown(file)} (already exists)`);
  for (const file of written) console.log(`[tokenbook] created ${shown(file)}`);
  for (const warning of plan.warnings) console.log(`  ⚠ ${warning}`);
  console.log(`\nNext: ${hint}`);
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
  const getModel = () => core.loadTokenbook(configPath);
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
    let raw = '';
    try {
      for await (const chunk of request) {
        raw += chunk;
        if (raw.length > limit) return response.writeHead(413, cors).end();
      }
    } catch {
      // Клиент оборвал запрос на середине тела: отвечать некому.
      return response.destroy();
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(response, 400, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      });
    }
    try {
      const result = await core.handleMcpHttp(getModel, body);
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
    if (basePath && path.startsWith(basePath)) path = path.slice(basePath.length) || '/';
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

function sitePublication(out) {
  const parent = dirname(out);
  const hash = createHash('sha256').update(basename(out)).digest('hex').slice(0, 20);
  const staging = join(parent, `.tokenbook-publish-${hash}`);
  return {
    staging,
    next: join(staging, 'next'),
    previous: join(staging, 'previous'),
    cleanup: staging + '-cleanup',
  };
}

function cleanSitePublications(cleanup) {
  const parent = dirname(cleanup);
  const name = basename(cleanup);
  try {
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const retired =
        entry.name.startsWith(`${name}-`) &&
        /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(entry.name.slice(name.length + 1));
      if (entry.name !== name && !retired) continue;
      try {
        rmSync(join(parent, entry.name), { recursive: true, force: true });
      } catch (error) {
        console.warn(`[tokenbook] Could not clean up publication files: ${error.message}`);
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.warn(`[tokenbook] Could not clean up publication files: ${error.message}`);
    }
  }
}

function recoverSitePublication(out, { staging, next, previous, cleanup }) {
  const journal = lstatSync(staging, { throwIfNoEntry: false });
  if (journal) {
    if (!journal.isDirectory()) throw new Error(`Invalid publication directory: ${shown(staging)}`);
    const marker = join(staging, 'tokenbook-site');
    if (!existsSync(marker) && readdirSync(staging).length) {
      throw new Error(`Unrecognized publication directory: ${shown(staging)}`);
    }
    if (lstatSync(previous, { throwIfNoEntry: false })) {
      if (!lstatSync(out, { throwIfNoEntry: false })) renameSync(previous, out);
      else if (existsSync(next)) {
        throw new Error(`${out} appeared during publication. Previous site: ${shown(previous)}`);
      }
    }
    // У каждой завершённой публикации своя папка, чтобы освободить место для следующей сборки.
    try {
      renameSync(staging, `${cleanup}-${randomUUID()}`);
    } catch (error) {
      console.warn(`[tokenbook] Could not clean up publication files: ${error.message}`);
    }
  }
  cleanSitePublications(cleanup);
}

const SITE_MARKER = 'tokenbook static site\n';

function* siteEntries(root) {
  // Рекурсивный readdirSync в Node.js 22 заходит в симлинки на каталоги.
  const dirs = [root];
  for (const dir of dirs) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      yield entry;
      if (entry.isDirectory()) dirs.push(join(dir, entry.name));
    }
  }
}

function canPublishSite(out) {
  const info = lstatSync(out, { throwIfNoEntry: false });
  if (!info) return true;
  if (!info.isDirectory()) return false;
  if (!readdirSync(out).length) return true;
  if (!lstatSync(join(out, '_next'), { throwIfNoEntry: false })?.isDirectory()) return false;
  const marker = join(out, '.tokenbook-site');
  if (lstatSync(marker, { throwIfNoEntry: false })?.isFile()) {
    return readFileSync(marker, 'utf8').startsWith(SITE_MARKER);
  }
  // Сборки до появления метки можно обновить по признакам страницы Tokenbook.
  const index = join(out, 'index.html');
  if (!lstatSync(index, { throwIfNoEntry: false })?.isFile()) return false;
  const html = readFileSync(index, 'utf8');
  return (
    html.includes('class="tb-root"') && html.includes('https://github.com/prosazhin/tokenbook')
  );
}

async function withSitePublication(out, publish) {
  const transaction = sitePublication(out);
  if (!publish && !lstatSync(transaction.staging, { throwIfNoEntry: false })) {
    cleanSitePublications(transaction.cleanup);
    return;
  }
  const { withProjectLock } = await import('../dist/core/project-lock.js');
  const roots = [realpathSync(dirname(out))];
  if (publish) {
    const project = realpathSync(configDir);
    if (project !== roots[0]) {
      const state = join(project, '.tokenbook');
      try {
        accessSync(existsSync(state) ? state : project, constants.W_OK);
        roots.push(project);
      } catch (error) {
        // Tokenbook не может начать запись в проект только для чтения.
        if (!['EACCES', 'EPERM', 'EROFS'].includes(error.code)) throw error;
      }
    }
  }
  // Две сборки могут использовать папку проекта друг друга как родителя результата.
  roots.sort();
  let locked = false;
  const run = async () => {
    locked = true;
    recoverSitePublication(out, transaction);
    if (!publish) return;
    try {
      publish(transaction);
    } catch (error) {
      try {
        recoverSitePublication(out, transaction);
      } catch (recovery) {
        throw new Error(`${error.message}. ${recovery.message}`, { cause: error });
      }
      throw error;
    }
    recoverSitePublication(out, transaction);
  };
  try {
    await withProjectLock(roots[0], () => (roots[1] ? withProjectLock(roots[1], run) : run()));
  } catch (error) {
    if (
      locked ||
      command !== 'start' ||
      !['EACCES', 'EPERM', 'EROFS'].includes(error.code) ||
      !lstatSync(transaction.staging, { throwIfNoEntry: false })?.isDirectory() ||
      !lstatSync(join(transaction.staging, 'tokenbook-site'), {
        throwIfNoEntry: false,
      })?.isFile() ||
      lstatSync(transaction.next, { throwIfNoEntry: false }) ||
      !lstatSync(join(out, '.tokenbook-site'), { throwIfNoEntry: false })?.isFile() ||
      !canPublishSite(out)
    ) {
      throw error;
    }
    console.warn(`[tokenbook] Could not clean up publication files: ${error.message}`);
  }
}

if (command === 'start') {
  await withSitePublication(outDir).catch((error) => fail(error.message));
  if (!existsSync(outDir)) fail(`No built site in ${outDir}. Run \`tokenbook build\` first`);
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
  for (const [file, content] of Object.entries(files)) {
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

  // Свои токены: файл или папка из Tokens Studio / Figma становятся файлами в `tokens/`.
  if (answers.importSource) {
    const input = resolve(cwd, answers.importSource.path);
    const format = answers.importSource.format;
    const result = await core.runImport(configPath, {
      format,
      from: 'files',
      files: readImportParts(format, input).map(({ name, text, json }) => ({
        name: `${name}.${format === 'css' ? 'css' : format === 'yaml' ? 'yaml' : 'json'}`,
        text: text ?? JSON.stringify(json),
      })),
      write: true,
      connect: true,
    });
    for (const file of result.written ?? []) {
      console.log(`[tokenbook] created ${shown(resolve(projectDir, file))}`);
    }
    for (const warning of [...result.warnings, result.connectError, result.changelogError]) {
      if (warning) console.log(`  ⚠ ${warning.replace(/^\[tokenbook\] /, '')}`);
    }
  }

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
  console.log(`\n${ru ? 'Готово.' : 'Done.'}`);
  if (answers.ai) {
    console.log(
      ru
        ? 'ИИ: подключить помощника — запустите сервер на своём домене (tokenbook start), инструкция в разделе «Контекст для ИИ».'
        : 'AI: connect an assistant — run the server on your domain (tokenbook start), see the AI context page for steps.'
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
          ? '\nОткрываю сайт: настройка идёт там, по шагам.'
          : '\nOpening the site: the setup goes on there, step by step.'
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
  console.log(`\n${ru ? 'Дальше' : 'Next'}: npx tokenbook dev`);
  process.exit(0);
}

// ─── Использование ───────────────────────────────────────────────────────────

if (command === 'usage') {
  const core = await loadCore();
  const model = await core
    .loadTokenbook(configPath)
    .catch((error) => fail(error.message.replace(/^\[tokenbook\] /, '')));
  const config = await core.loadConfig(configPath);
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

/** Снимок репозитория на `ref` во временной папке — рабочее дерево и .git не меняются. */
function gitSnapshot(ref) {
  const git = (gitArgs, options = {}) =>
    spawnSync('git', gitArgs, { cwd: configDir, maxBuffer: 1 << 30, ...options });
  const top = git(['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (top.status !== 0)
    fail(`Not a git repository: ${configDir}. Use --from <path> instead of --git`);
  const root = top.stdout.trim();
  const archive = git(['archive', '--format=tar', ref, '--'], { cwd: root });
  if (archive.status !== 0) fail(`git archive ${ref} failed: ${String(archive.stderr).trim()}`);
  const dir = mkdtempSync(join(tmpdir(), 'tokenbook-diff-'));
  const tar = spawnSync('tar', ['-x', '-C', dir], { input: archive.stdout });
  if (tar.status !== 0) fail(`Cannot unpack ${ref}: ${String(tar.stderr).trim()}`);
  // git отдаёт корень без симлинков (/private/var на macOS) — сравниваем реальные пути.
  const inRepo = relative(root, realpathSync(configPath));
  const file = join(dir, inRepo);
  if (inRepo.startsWith('..') || !existsSync(file)) {
    rmSync(dir, { recursive: true, force: true });
    fail(`${inRepo} does not exist at ${ref}. Check the ref or the --config path`);
  }
  return { dir, file };
}

if (command === 'diff') {
  if (!args.git && !args.from) fail('diff needs --git <ref> or --from <path>');
  if (args.record && args.out) fail('Use either --record or --out');
  const core = await loadCore();
  const snapshot = args.git ? gitSnapshot(args.git) : null;
  let error;
  try {
    const fromFile = snapshot ? snapshot.file : configAt(args.from);
    const toFile = args.to ? configAt(args.to) : configPath;
    const [from, to] = await Promise.all(
      [fromFile, toFile].map(async (file) =>
        core.buildModel(await core.loadConfig(file), {
          preview: args.record === true,
          skipChangelog: true,
        })
      )
    );
    const diff = core.diffModels(from, to, {
      from: args.git ?? shown(fromFile),
      to: args.to ? shown(toFile) : args.git ? 'working tree' : shown(toFile),
      name: args.name,
      date: new Date().toISOString().slice(0, 10),
    });
    const text = args.json ? `${JSON.stringify(diff, null, 2)}\n` : core.formatDiffMarkdown(diff);
    if (args.record) {
      const file = await core.writeChangelog(dirname(toFile), diff);
      if (file) console.error(`[tokenbook] Changelog entry saved to ${shown(file)}`);
    }
    if (args.out) {
      const file = resolve(cwd, args.out);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
      console.log(
        `[tokenbook] ${diff.added.length} added, ${diff.removed.length} removed, ${diff.changed.length} changed → ${args.out}`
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
  await finish(0);
}

// ─── Контекст для ИИ ─────────────────────────────────────────────────────────

if (command === 'context') {
  const core = await loadCore();
  await core
    .writeContext(configPath, { out: outDir })
    .catch((error) => fail(error.message.replace(/^\[tokenbook\] /, '')));
  const written = CONTEXT_FILES.filter((file) => config.context?.files?.[file] !== false);
  console.log(
    `[tokenbook] ${written.join(', ') || 'no files: all of them are switched off in the config'} → ${shown(outDir)}`
  );
  process.exit(0);
}

// ─── Временное приложение ────────────────────────────────────────────────────

function writeApp(workDir, { isBuild }) {
  // В dev всегда включена правка (и «Настройки», «Помощь»); сборка — только сайт.
  const edit = !isBuild;
  const appDir = join(workDir, 'app');
  rmSync(join(workDir, 'app'), { recursive: true, force: true });
  mkdirSync(join(appDir, '[[...slug]]'), { recursive: true });
  // Файлы для ИИ-агентов — route handlers: в dev отдаются на лету, при export — файлы в корне.
  // `publish.agents: false` — файлов для ИИ в собранном сайте нет (в `dev` они остаются).
  const contextRoutes = Object.fromEntries(
    (edit
      ? CONTEXT_FILES
      : config.publish?.agents === false
        ? []
        : CONTEXT_FILES.filter((file) => config.context?.files?.[file] !== false)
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
    .map((item) => (isAbsolute(item) ? toImport(appDir, item) : item))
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
  ${isBuild ? `cardUrl: ${JSON.stringify(`${basePath}/tokenbook-cards`)},` : ''}
  basePath: ${JSON.stringify(basePath)},
  trailingSlash: true,
  edit: ${edit},
});
`,
    'app/reload.mjs': `export const RELOAD = ${Date.now()};\n`,
    'app/layout.jsx': `${cssImports}
import { RELOAD } from './reload.mjs';
import { tokenbook } from './tokenbook.mjs';

export const generateMetadata = () => tokenbook.generateMetadata({ params: Promise.resolve({}) });

export default function RootLayout({ children }) {
  return <tokenbook.Layout key={RELOAD}>{children}</tokenbook.Layout>;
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
    ...(isBuild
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
  for (const base of [join(cwd, 'package.json'), join(packageRoot, 'package.json')]) {
    try {
      return createRequire(base).resolve('next/dist/bin/next');
    } catch {}
  }
  console.error(
    '[tokenbook] Package `next` is not installed. Run: npm install next react react-dom'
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

// Неизменяемая часть глоба: `tokens/**/*.json` → `tokens`.
const globBase = (pattern) => {
  const parts = pattern.split('/');
  const index = parts.findIndex((part) => /[*?[\]{}!]/.test(part));
  return resolve(configDir, (index === -1 ? parts.slice(0, -1) : parts.slice(0, index)).join('/'));
};

/**
 * Следит за токенами, правилами и журналом: папки из глобов — рекурсивно (новые подпапки тоже),
 * папка конфига — без вложенных. Папки, которой ещё нет (`rules`), ждём в родительской.
 */
async function watchTokens() {
  const { CHANGELOG_DIR } = await loadCore();
  const patterns = [
    ...(config.source ?? []),
    ...Object.values(config.themes ?? {}).flat(),
    ...(config.rules ?? ['rules/*.md']),
    ...(config.pages ?? ['pages/*.md']),
    ...(config.changelog ?? []),
    `${CHANGELOG_DIR}/*.json`,
  ];
  let timer;
  const bump = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      writeFileSync(join(workRoot, 'app', 'reload.mjs'), `export const RELOAD = ${Date.now()};\n`);
    }, 100);
  };
  const relevant = (name) =>
    name &&
    /\.(json|md)$/i.test(name) &&
    !/(^|[\\/])(node_modules|\.tokenbook)([\\/]|$)/.test(name);
  const watched = new Set();
  const watchDir = (dir, recursive) => {
    const key = `${dir}|${recursive}`;
    if (watched.has(key)) return;
    watched.add(key);
    watch(dir, { recursive }, (_event, name) => {
      if (relevant(name)) bump();
    });
  };
  watchDir(configDir, false);
  for (const base of new Set(patterns.map(globBase))) {
    if (existsSync(base)) {
      watchDir(base, true);
      continue;
    }
    const parent = dirname(base);
    if (!existsSync(parent)) continue;
    watch(parent, (_event, name) => {
      if (name !== basename(base) || !existsSync(base)) return;
      watchDir(base, true);
      bump();
    });
  }
}

if (command === 'dev') {
  writeApp(workRoot, { isBuild: false });
  await watchTokens();
  // dev пишет в файлы проекта: сервер слушает только этот компьютер, а не всю сеть.
  process.exit(
    await runNext(workRoot, ['dev', '--port', args.port ?? '3000', '--hostname', '127.0.0.1'])
  );
}

if (command === 'build') {
  const { CHANGELOG_DIR } = await loadCore();
  // rmSync ниже стирает папку целиком — нельзя, чтобы это был проект или его родитель.
  // Проверяем до сборки, чтобы не ждать Next впустую.
  const inside = (parent, child) => {
    const path = relative(parent, child);
    return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
  };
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
  try {
    assertOutputSafe(config);
  } catch (error) {
    fail(error.message);
  }
  await withSitePublication(outDir).catch((error) => fail(error.message));
  // Папка с чужими файлами (например, `--out src`): в ней нет прошлой сборки — не стираем.
  if (!canPublishSite(outDir)) {
    fail(
      `${shown(outDir)} is not empty or is not a folder built by Tokenbook. Choose an empty folder.`
    );
  }
  mkdirSync(workRoot, { recursive: true });
  const workDir = mkdtempSync(join(workRoot, 'run-'));
  process.once('exit', () => rmSync(workDir, { recursive: true, force: true }));
  writeApp(workDir, { isBuild: true });
  const code = await runNext(workDir, ['build']);
  if (code !== 0) process.exit(code);
  mkdirSync(dirname(outDir), { recursive: true });
  await withSitePublication(outDir, ({ staging, next, previous }) => {
    mkdirSync(staging, { mode: 0o700 });
    writeFileSync(join(staging, 'tokenbook-site'), '', { flag: 'wx' });
    // Сегменты `__next.*.txt` нужны предзагрузке. Ссылки сайта используют `index.txt`.
    cpSync(join(workDir, 'out'), next, {
      recursive: true,
      filter: (source) => !/^__next\..*\.txt$/.test(basename(source)),
    });
    const generated = [...siteEntries(next)]
      .filter((entry) => !entry.isDirectory())
      .map((entry) => relative(next, join(entry.parentPath, entry.name)).split(sep).join('/'))
      .sort();
    writeFileSync(join(next, '.tokenbook-site'), SITE_MARKER + JSON.stringify(generated) + '\n', {
      flag: 'wx',
    });
    if (!canPublishSite(outDir)) {
      throw new Error(
        `${shown(outDir)} changed during the build. Choose a dedicated output folder`
      );
    }
    let checkedConfig;
    if (lstatSync(outDir, { throwIfNoEntry: false })) {
      const marker = join(outDir, '.tokenbook-site');
      const manifest = lstatSync(marker, { throwIfNoEntry: false })?.isFile()
        ? readFileSync(marker, 'utf8').slice(SITE_MARKER.length).trim()
        : '';
      const paths = manifest ? JSON.parse(manifest) : undefined;
      if (manifest && (!Array.isArray(paths) || paths.some((path) => typeof path !== 'string'))) {
        throw new Error(
          `Invalid Tokenbook build manifest: ${shown(join(outDir, '.tokenbook-site'))}`
        );
      }
      const owned = paths ? new Set(paths) : undefined;
      const entries = [...siteEntries(outDir)];
      const copied = new Map();
      for (const entry of entries) {
        if (entry.isDirectory()) continue;
        const source = join(entry.parentPath, entry.name);
        const path = relative(outDir, source).split(sep).join('/');
        if (path === '.tokenbook-site') continue;
        // У старых сборок узнаём служебные пути и страницы Next. Файлы контекста без списка сохраняем.
        const generatedBefore = owned
          ? owned.has(path)
          : path.startsWith('_next/') ||
            /^tokenbook-search\/[^/]+\.json$/.test(path) ||
            /^tokenbook-cards\/[^/]+\/\d+-[a-f0-9]{20}\.json$/.test(path) ||
            [
              'index.html',
              'index.txt',
              '404.html',
              '404/index.html',
              '_not-found/index.html',
              '_not-found/index.txt',
            ].includes(path) ||
            (['index.html', 'index.txt'].includes(entry.name) &&
              lstatSync(join(entry.parentPath, 'index.html'), {
                throwIfNoEntry: false,
              })?.isFile() &&
              lstatSync(join(entry.parentPath, 'index.txt'), { throwIfNoEntry: false })?.isFile() &&
              /class="tb-root"|NEXT_REDIRECT;replace;[^;]*\/audit\/?#check-/.test(
                readFileSync(join(entry.parentPath, 'index.html'), 'utf8')
              ));
        if (entry.isFile() && generatedBefore) continue;
        const destination = join(next, path);
        const info = lstatSync(source, { bigint: true });
        const generatedFile = lstatSync(destination, { bigint: true, throwIfNoEntry: false });
        if (generatedFile) {
          if (
            !owned &&
            CONTEXT_FILES.includes(path) &&
            info.isFile() &&
            generatedFile.isFile() &&
            info.size === generatedFile.size &&
            readFileSync(source).equals(readFileSync(destination))
          ) {
            copied.set(path, info);
            continue;
          }
          throw new Error(`The build would overwrite a manual file: ${shown(join(outDir, path))}`);
        }
        mkdirSync(dirname(destination), { recursive: true });
        copied.set(path, info);
        if (info.isSymbolicLink()) {
          const type =
            process.platform === 'win32' &&
            statSync(source, { throwIfNoEntry: false })?.isDirectory()
              ? 'dir'
              : 'file';
          symlinkSync(readlinkSync(source), destination, type);
        } else {
          cpSync(source, destination, {
            force: false,
            errorOnExist: true,
            preserveTimestamps: true,
          });
        }
      }
      checkedConfig = verifyCurrentOutput();
      renameSync(outDir, previous);
      const current = new Set(
        [...siteEntries(previous)].map((entry) =>
          relative(previous, join(entry.parentPath, entry.name))
        )
      );
      if (
        entries.length !== current.size ||
        entries.some(
          (entry) => !current.has(relative(outDir, join(entry.parentPath, entry.name)))
        ) ||
        [...copied].some(([path, before]) => {
          const after = lstatSync(join(previous, path), { bigint: true, throwIfNoEntry: false });
          return (
            !after ||
            before.dev !== after.dev ||
            before.ino !== after.ino ||
            before.mtimeNs !== after.mtimeNs ||
            before.ctimeNs !== after.ctimeNs
          );
        })
      ) {
        throw new Error(
          `${shown(outDir)} changed while copying manual files. Try the build again.`
        );
      }
    }
    checkedConfig ??= verifyCurrentOutput();
    if (checkedConfig !== readFileSync(configPath, 'utf8')) {
      throw new Error('The configuration changed during publication. Run the build again.');
    }
    renameSync(next, outDir);
  }).catch((error) => fail(error.message));
  console.log(`\n[tokenbook] Static site: ${shown(outDir)}`);
}
