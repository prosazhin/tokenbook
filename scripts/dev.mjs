// Dev-режим пакета: сайт Next.js собирается из dist/, поэтому правки в src/ видны только после
// пересборки. Один раз собираем, потом держим tsc и tailwind в watch рядом с `tokenbook dev`.
// Аргументы (--config, --port, --edit) уходят в CLI как есть.
import { spawn, spawnSync } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const bin = (name) => new URL(`../node_modules/.bin/${name}`, import.meta.url).pathname;

const build = spawnSync(npm, ['run', 'build'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const children = [
  spawn(bin('tsc'), ['-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput'], {
    stdio: 'inherit',
  }),
  spawn(
    bin('tailwindcss'),
    ['-i', './src/styles/index.css', '-o', './dist/tokenbook.css', '--minify', '--watch=always'],
    { stdio: 'inherit' }
  ),
  spawn(process.execPath, ['./bin/tokenbook.mjs', 'dev', ...process.argv.slice(2)], {
    stdio: 'inherit',
  }),
];

const stop = () => children.forEach((child) => child.kill('SIGINT'));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// Закрылся любой из процессов — гасим остальные.
children.forEach((child) =>
  child.on('exit', (code) => {
    stop();
    process.exit(code ?? 0);
  })
);
