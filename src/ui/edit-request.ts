export class EditRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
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
  query?: Record<string, string>
): Promise<T> {
  const url = query ? `${endpoint}?${new URLSearchParams(query)}` : endpoint;
  const response = await fetch(
    url,
    body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-tokenbook-edit': '1' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' }
  );
  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    contextSyncWarning?: string | null;
  };
  if (!response.ok) {
    throw new EditRequestError(
      data.error ?? `${response.status} ${response.statusText}`,
      response.status
    );
  }
  if (body && data.contextSyncWarning !== undefined) {
    contextSyncWarnings.set(endpoint, data.contextSyncWarning);
  }
  return data;
}
