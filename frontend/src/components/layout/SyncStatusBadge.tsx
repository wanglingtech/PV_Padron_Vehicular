import React, { useCallback, useEffect, useState } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { getRepository } from '../../repository/index.ts';
import type { SyncSummary } from '../../repository/index.ts';

/**
 * Indicador de conexión y de cola de sincronización.
 *
 * En la web conectada no se muestra: sería ruido. Aparece cuando:
 *  - la app corre en modo local (escritorio/móvil o `?offline=1`),
 *  - el navegador pierde la conexión, o
 *  - hay operaciones pendientes en la cola.
 *
 * El contador se refresca cada 15 s y al volver la conexión. Si hay pendientes,
 * el botón intenta vaciar la cola (`sync.flush`).
 */
export const SyncStatusBadge: React.FC = () => {
  const repository = getRepository();
  const supportsSync = repository.capabilities.sync;

  const [online, setOnline] = useState<boolean>(
    () => typeof navigator === 'undefined' || navigator.onLine !== false
  );
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [flushing, setFlushing] = useState(false);

  const refresh = useCallback(async () => {
    if (!supportsSync) return;
    try {
      setSummary(await repository.sync.summary());
    } catch {
      // La cola puede no estar disponible (por ejemplo, IndexedDB bloqueado).
      setSummary(null);
    }
  }, [repository, supportsSync]);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!supportsSync) return;

    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    return () => window.clearInterval(timer);
  }, [refresh, supportsSync]);

  const pending =
    (summary?.pending ?? 0) +
    (summary?.syncing ?? 0) +
    (summary?.conflict ?? 0) +
    (summary?.failed ?? 0);

  if (supportsSync && online && pending === 0) {
    // Todo en orden y con red: no ocupa espacio en la barra.
    return null;
  }

  const handleFlush = async () => {
    if (!supportsSync || flushing) return;
    setFlushing(true);
    try {
      setSummary(await repository.sync.flush());
    } catch {
      // Se reintentará en el siguiente ciclo.
    } finally {
      setFlushing(false);
    }
  };

  const label = !online
    ? 'Sin conexión: se muestran los datos guardados'
    : pending > 0
      ? `${pending} cambio${pending === 1 ? '' : 's'} pendiente${pending === 1 ? '' : 's'} de sincronizar`
      : 'Sincronizado';

  const tone = !online
    ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
    : pending > 0
      ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
      : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300';

  const Icon = !online ? CloudOff : Cloud;

  return (
    <button
      type="button"
      onClick={handleFlush}
      disabled={!online || pending === 0 || flushing}
      title={label}
      aria-label={label}
      aria-live="polite"
      className={`flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2 text-[11px] font-semibold shadow-2xs transition-colors sm:h-10 ${tone} ${
        online && pending > 0 ? 'hover:brightness-95' : 'cursor-default'
      }`}
    >
      {flushing ? (
        <RefreshCw size={15} className="animate-spin" />
      ) : (
        <Icon size={15} />
      )}
      <span className="hidden max-w-[10rem] truncate sm:inline">
        {!online ? 'Sin conexión' : pending > 0 ? `${pending} pendiente${pending === 1 ? '' : 's'}` : 'Sincronizado'}
      </span>
    </button>
  );
};
