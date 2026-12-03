export class EditRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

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
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new EditRequestError(
      data.error ?? `${response.status} ${response.statusText}`,
      response.status
    );
  }
  return data;
}
