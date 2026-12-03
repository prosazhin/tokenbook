// Проверка мастера `tokenbook init` на чистой временной папке: создаёт пустую папку, запускает в ней
// мастер из этого репозитория (из dist/) и после выхода удаляет её.
//   npm run init:try              мастер, затем — предложение открыть сайт
//   npm run init:try -- --keep    оставить папку после выхода
//   npm run init:try -- --github  остальные аргументы уходят в `tokenbook init`
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const keep = args.includes('--keep');
const initArgs = args.filter((arg) => arg !== '--keep');

// Мастер работает из dist/: если пакет ещё не собирали, собираем.
if (!existsSync(join(root, 'dist', 'index.js'))) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const build = spawnSync(npm, ['run', 'build'], { cwd: root, stdio: 'inherit' });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const dir = mkdtempSync(join(realpathSync(tmpdir()), 'tokenbook-init-'));
// Сайт запускается из папки проекта и ищет next и react рядом: даём ему зависимости репозитория.
symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
console.log(`Пустая папка: ${dir}\n`);
const result = spawnSync(
  process.execPath,
  [join(root, 'bin', 'tokenbook.mjs'), 'init', ...initArgs],
  { cwd: dir, stdio: 'inherit' }
);

if (keep) {
  console.log(`\nПапка осталась: ${dir}`);
} else {
  // Удаляем только то, что создали сами: временная папка с нашим префиксом.
  if (dir.startsWith(realpathSync(tmpdir())) && dir.includes('tokenbook-init-')) {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log('\nВременная папка удалена. Чтобы разобрать результат, запустите с --keep.');
}
process.exit(result.status ?? 0);
