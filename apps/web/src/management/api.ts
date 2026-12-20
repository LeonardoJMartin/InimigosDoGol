export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, {
    method, credentials: 'same-origin', ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message ?? 'Não foi possível concluir a operação.');
  }
  return response.json() as Promise<T>;
}

export function message(error: unknown) { return error instanceof Error ? error.message : 'Falha inesperada.'; }
