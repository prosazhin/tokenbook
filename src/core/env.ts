// Переменные окружения проекта: процесс и файлы `.env`, `.env.local` рядом с конфигом.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export type Env = Record<string, string | undefined>;

/** Разбор `.env`: `KEY=value`, `export KEY=value`, кавычки и комментарии после значения. */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    let value = match[2];
    const quote = /^(["'])(.*?)\1(?:\s+#.*)?$/.exec(value);
    value = quote ? quote[2] : value.replace(/(?:^|\s+)#.*$/, '');
    if (value) out[match[1]] = value;
  }
  return out;
}

/** Окружение процесса и `.env.local`, `.env` рядом с конфигом (первое главнее): ключ не нужно экспортировать в оболочку. */
export async function environment(rootDir: string, env: Env = process.env): Promise<Env> {
  const files: Env[] = await Promise.all(
    ['.env', '.env.local'].map((name) =>
      readFile(join(rootDir, name), 'utf8')
        .then(parseEnvFile)
        .catch(() => ({}))
    )
  );
  const result = { ...files[0], ...files[1], ...env };
  // Адрес из одного источника не должен получить ключ из другого.
  const ai = [env, files[1], files[0]].find((layer) => layer.AI_API_KEY || layer.AI_BASE_URL);
  if (ai) {
    // При раздельной настройке ключа и адреса не отправляем ключ и на сервер по умолчанию.
    result.AI_API_KEY = !ai.AI_BASE_URL && result.AI_BASE_URL ? undefined : ai.AI_API_KEY;
    result.AI_BASE_URL = ai.AI_BASE_URL;
  }
  return result;
}
