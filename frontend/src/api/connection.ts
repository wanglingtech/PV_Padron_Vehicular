export type ConnectionState = 'connecting' | 'connected' | 'failed' | 'idle';
const listeners = new Set<(state: ConnectionState) => void>();
export function watchConnection(listener: (state: ConnectionState) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const notify = (state: ConnectionState) => listeners.forEach(fn => fn(state));
let pending = 0;
let failed = false;
let session = 0;

// No se reenvían escrituras, credenciales, archivos ni solicitudes de otra sesión.
export async function fetchWithRecovery(path: string, url: string, init?: RequestInit) {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method === 'POST' && /^\/api\/auth\/(login|logout|google)$/.test(path)) session++;
  const generation = session;
  const readable = method === 'GET' && !init?.body &&
    /^\/api\/(auth\/(me|providers)|vehicles(\/\d+)?|operator\/unit|persons|roles|portal\/(posts|events)|dashboard\/stats)(\?|$)/.test(path);
  const attempts = readable ? Math.min(2, Math.max(0, Math.floor(Number(import.meta.env.VITE_READ_RETRIES ?? 1)))) : 0;
  let visible = false;
  let state: ConnectionState = 'failed';
  const show = () => {
    if (visible || generation !== session || init?.signal?.aborted) return;
    visible = true;
    if (!pending++) {
      failed = false;
      notify('connecting');
    }
  };
  const timer = setTimeout(show, 900);
  try {
    for (let i = 0; ; i++) {
      const retry = () => i < attempts && generation === session &&
        !init?.signal?.aborted && navigator.onLine !== false;
      try {
        const response = await fetch(url, init);
        if (![502, 503, 504].includes(response.status) || !retry() || response.headers.has('Retry-After')) {
          if (response.ok && response.headers.get('content-type')?.includes('application/json')) state = 'connected';
          else if (response.status < 500) state = 'idle';
          return response;
        }
      } catch (error) {
        if (!(error instanceof TypeError) || !retry()) throw error;
      }
      show();
      await new Promise(resolve => setTimeout(resolve, 600 * 2 ** i + Math.random() * 250));
      if (generation !== session || init?.signal?.aborted || !navigator.onLine) {
        throw new DOMException('Solicitud cancelada', 'AbortError');
      }
    }
  } finally {
    clearTimeout(timer);
    if (visible) {
      if (init?.signal?.aborted || generation !== session) state = 'idle';
      failed ||= state === 'failed';
      if (!--pending) notify(failed ? 'failed' : state);
    }
  }
}
