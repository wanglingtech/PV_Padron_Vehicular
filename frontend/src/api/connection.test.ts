import { afterEach, expect, it, vi } from 'vitest';
import { fetchWithRecovery, watchConnection } from './connection.ts';

afterEach(() => vi.unstubAllGlobals());

it('confirma la recuperación solo tras una lectura válida', async () => {
  vi.stubGlobal('navigator', {onLine:true});
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null,{status:503}))
    .mockResolvedValueOnce(Response.json({ok:true}));
  vi.stubGlobal('fetch', fetch);
  const events: string[] = [];
  const stop = watchConnection(state => events.push(state));
  try {
    await fetchWithRecovery('/api/vehicles','/api/vehicles');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(events).toEqual(['connecting','connected']);
  } finally { stop(); }
});

it('no reenvía escrituras, errores de acceso ni respuestas con Retry-After', async () => {
  vi.stubGlobal('navigator', {onLine:true});
  for (const [method, status] of [['POST',503],['PUT',502],['GET',401],['GET',403],['GET',429],['GET',503]] as const) {
    const headers = method === 'GET' && status === 503 ? {'Retry-After':'10'} : undefined;
    const fetch = vi.fn().mockResolvedValue(new Response(null,{status,headers}));
    vi.stubGlobal('fetch', fetch);
    await fetchWithRecovery('/api/vehicles','/api/vehicles',{method});
    expect(fetch).toHaveBeenCalledTimes(1);
  }
});
