import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, type TestContext } from 'node:test';
import { buildModel } from '../src/core/load.ts';
import type { ResolvedConfig, TokenbookConfig } from '../src/core/types.ts';

const fixtures = new Set<string>();
after(async () => {
  await Promise.all([...fixtures].map((dir) => rm(dir, { recursive: true, force: true })));
});

/** Раскладывает файлы во временную папку, удаляемую после тестов. */
export async function fixture(files: Record<string, unknown>, parent = tmpdir()): Promise<string> {
  await mkdir(parent, { recursive: true });
  const dir = await mkdtemp(join(parent, 'tokenbook-test-'));
  fixtures.add(dir);
  for (const [name, content] of Object.entries(files)) {
    const file = join(dir, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
  return dir;
}

export async function resolvedConfig(
  files: Record<string, unknown>,
  config: Partial<TokenbookConfig> = {}
): Promise<ResolvedConfig> {
  const rootDir = await fixture(files);
  return { source: ['tokens/*.json'], ...config, rootDir, locale: config.locale ?? 'en' };
}

/** Модель из набора файлов: `{ 'tokens/a.json': {...} }`. */
export async function modelFrom(
  files: Record<string, unknown>,
  config: Partial<TokenbookConfig> = {}
) {
  return buildModel(await resolvedConfig(files, config));
}

export const px = (value: number) => ({ value, unit: 'px' });

export const srgb = (r: number, g: number, b: number, alpha?: number) => ({
  colorSpace: 'srgb',
  components: [r, g, b],
  ...(alpha === undefined ? {} : { alpha }),
});

/** Запуск CLI из корня репозитория. */
export const cli = (...args: string[]) =>
  spawnSync(process.execPath, ['bin/tokenbook.mjs', ...args], { encoding: 'utf8' });

/** Ждёт готовности локального сервера и завершает его даже при упавшей проверке. */
export async function startTokenbook(
  t: TestContext,
  cwd: string,
  command: 'dev' | 'start' | 'mcp',
  ...args: string[]
) {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as { port: number };
  await new Promise<void>((done, reject) =>
    probe.close((error) => (error ? reject(error) : done()))
  );
  const origin = `http://127.0.0.1:${port}`;
  const ready = command === 'dev' ? /\bReady in\b/ : /\[tokenbook\] (?:Site|MCP): http:\/\//;
  const child = spawn(
    process.execPath,
    [resolve('bin/tokenbook.mjs'), command, '--port', String(port), ...args],
    { cwd, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  t.after(
    async () => {
      if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
      const closed = once(child, 'close');
      child.kill('SIGTERM');
      await closed;
    },
    { timeout: 10_000 }
  );
  let output = '';
  await new Promise<void>((done, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`tokenbook ${command} did not start\n${output}`)),
      20_000
    );
    const onExit = (code: number | null) => {
      clearTimeout(timer);
      reject(new Error(`tokenbook ${command} exited (${code})\n${output}`));
    };
    const onError = (error: Error) => {
      clearTimeout(timer);
      reject(error);
    };
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      if (!ready.test(output)) return;
      clearTimeout(timer);
      child.off('exit', onExit);
      child.off('error', onError);
      child.stdout.off('data', onData);
      child.stderr.off('data', onData);
      child.stdout.resume();
      child.stderr.resume();
      done();
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', onExit);
    child.once('error', onError);
  });
  return origin;
}
