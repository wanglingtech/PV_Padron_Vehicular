import { useEffect, useState } from 'react';
import { watchConnection, type ConnectionState } from '../api/connection.ts';

export function ConnectionNotice() {
  const [state, setState] = useState<ConnectionState>('idle');
  useEffect(() => watchConnection(setState), []);
  useEffect(() => {
    if (state === 'connecting' || state === 'idle') return;
    const timeout = setTimeout(() => setState('idle'), state === 'failed' ? 4000 : 1800);
    return () => clearTimeout(timeout);
  }, [state]);
  if (state === 'idle') return null;
  return <div role="status" className="pointer-events-none fixed inset-x-3 top-4 z-[110] mx-auto w-fit rounded-xl bg-slate-900 px-4 py-3 text-center text-sm text-white shadow-lg">
    {state === 'connecting' ? 'Conectando con el servidor…' :
      state === 'connected' ? 'Conexión confirmada' : 'No se pudo confirmar la respuesta del servidor.'}
  </div>;
}
