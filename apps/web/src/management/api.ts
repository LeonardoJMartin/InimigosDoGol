export class CreationConflict extends Error {
  readonly matchId: number;
  constructor(message: string, matchId: number) {
    super(message);
    this.matchId = matchId;
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + path, {
    method, signal, credentials: 'same-origin', ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    if (response.status === 409 && typeof error.matchId === 'number') throw new CreationConflict(error.message, error.matchId);
    throw new Error(error.message ?? 'Não foi possível concluir a operação.');
  }
  return response.json() as Promise<T>;
}

// Uma leitura por vez. Uma atualização solicitada durante a leitura fica na fila.
export function poll(interval: number, read: (signal: AbortSignal) => Promise<void>, event?: string) {
  let timer: number | undefined;
  let reading = false;
  let queued = false;
  const lifetime = new AbortController();
  async function refresh() {
    if (reading) { queued = true; return; }
    window.clearTimeout(timer);
    reading = true;
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(15000)]);
    try {
      await read(signal);
    } finally {
      reading = false;
      if (!lifetime.signal.aborted) timer = window.setTimeout(refresh, queued ? 0 : interval);
      queued = false;
    }
  }
  void refresh();
  window.addEventListener('focus', refresh);
  if (event) window.addEventListener(event, refresh);
  return () => {
    lifetime.abort();
    window.clearTimeout(timer);
    window.removeEventListener('focus', refresh);
    if (event) window.removeEventListener(event, refresh);
  };
}

export function message(error: unknown) { return error instanceof Error ? error.message : 'Falha inesperada.'; }
