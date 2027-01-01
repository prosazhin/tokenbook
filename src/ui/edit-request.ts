export class EditRequestError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly ref?: string;

  constructor(message: string, status: number, code?: string, ref?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.ref = ref;
  }
}

const warnings = new Map<string, string>();
const listeners = new Set<() => void>();

export const contextSyncWarnings = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get(endpoint: string) {
    return warnings.get(endpoint);
  },
  set(endpoint: string, warning: string | null) {
    if (warning === null) warnings.delete(endpoint);
    else warnings.set(endpoint, warning);
    for (const listener of listeners) listener();
  },
};

/** Запрос к route handler; сообщение об ошибке сервера становится текстом исключения. */
export async function editRequest<T = Record<string, unknown>>(
  endpoint: string,
  body?: Record<string, unknown>,
  query?: Record<string, string>,
  signal?: AbortSignal
): Promise<T> {
  const url = query ? `${endpoint}?${new URLSearchParams(query)}` : endpoint;
  const response = await fetch(
    url,
    body
      ? {
          method: 'POST',
          signal,
          headers: { 'content-type': 'application/json', 'x-tokenbook-edit': '1' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store', signal: signal ?? AbortSignal.timeout(15000) }
  );
  const data = (await response.json().catch(() => null)) as T & {
    ok?: boolean;
    receipt?: unknown;
    answer?: unknown;
    suggestions?: unknown;
    error?: string;
    code?: string;
    ref?: string;
    contextSyncWarning?: string | null;
  };
  if (!response.ok) {
    throw new EditRequestError(
      data?.error ?? `${response.status} ${response.statusText}`,
      response.status,
      data?.code,
      data?.ref
    );
  }
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    (body && !String(body.action).startsWith('ai-') && data.ok !== true) ||
    (body?.action === 'ai-undo' && data.ok !== true) ||
    (body?.action === 'ai-apply' && (typeof data.receipt !== 'string' || !data.receipt)) ||
    (body?.action === 'ai-chat' &&
      (typeof data.answer !== 'string' || !Array.isArray(data.suggestions)))
  )
    throw new EditRequestError('Invalid response', response.status);
  if (body && data.contextSyncWarning !== undefined) {
    contextSyncWarnings.set(endpoint, data.contextSyncWarning);
  }
  return data;
}
