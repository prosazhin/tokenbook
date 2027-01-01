import type { TokenEdit } from '../core/edit.ts';
import { editRequest } from './edit-request.ts';

/** Сколько секунд данные, прочитанные заранее (при наведении на кнопку), считаются свежими. */
const FRESH_MS = 10_000;

const cache = new Map<string, { at: number; promise: Promise<TokenEdit>; value?: TokenEdit }>();

const keyOf = (endpoint: string, id: string) => `${endpoint}\n${id}`;

/** Данные токена для окна правки; пока данные свежие, повторный вызов использует их. */
export function loadTokenEdit(endpoint: string, id: string): Promise<TokenEdit> {
  const key = keyOf(endpoint, id);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.promise;
  const entry: { at: number; promise: Promise<TokenEdit>; value?: TokenEdit } = {
    at: Date.now(),
    promise: editRequest<TokenEdit>(endpoint, undefined, { token: id }).then(
      (value) => {
        entry.value = value;
        return value;
      },
      (error: unknown) => {
        if (cache.get(key) === entry) cache.delete(key);
        throw error;
      }
    ),
  };
  cache.set(key, entry);
  return entry.promise;
}

/** Уже прочитанные данные: окно открывается сразу с ними, без пустого кадра. */
export function peekTokenEdit(endpoint: string, id: string): TokenEdit | undefined {
  const hit = cache.get(keyOf(endpoint, id));
  return hit && Date.now() - hit.at < FRESH_MS ? hit.value : undefined;
}

/** Забыть данные токена: после записи или закрытия окна файлы могли поменяться. */
export function forgetTokenEdit(endpoint: string, id: string) {
  cache.delete(keyOf(endpoint, id));
}

/** После внешней правки данные, загруженные при наведении, больше не актуальны. */
export function clearTokenEdits() {
  cache.clear();
}
