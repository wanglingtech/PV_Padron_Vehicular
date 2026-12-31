import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  Rocket,
  ShieldCheck,
} from 'lucide-react';
import { useAppUpdate } from '../../context/UpdateContext.tsx';
import { computeProgressPercent, formatBytes } from '../../utils/app-update.ts';

function formatCheckedAt(value: string | null): string {
  if (!value) return 'Aún no comprobada';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Aún no comprobada';
  try {
    return date.toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return date.toISOString();
  }
}

/**
 * Tarjeta de «Configuración → Aplicación y actualizaciones».
 *
 * Muestra la versión instalada, el estado de la última comprobación y la
 * acción visible «Buscar actualizaciones». Solo tras una comprobación manual
 * sin novedades se afirma «La aplicación está actualizada».
 */
export const AppUpdatesCard: React.FC = () => {
  const {
    runtime,
    currentVersion,
    phase,
    info,
    progress,
    error,
    lastCheckedAt,
    checkForUpdates,
    startUpdate,
    installDownloaded,
    openDialog,
  } = useAppUpdate();

  const busy = phase === 'checking' || phase === 'downloading' || phase === 'installing';
  const percent = progress ? computeProgressPercent(progress.downloaded, progress.total) : null;
  const versionLabel = info?.version ? `v${info.version}` : '';
  const isDesktop = runtime === 'desktop';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
          <RefreshCw size={20} />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Aplicación y actualizaciones
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Versión instalada y búsqueda de nuevas versiones
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Versión instalada
          </dt>
          <dd className="mt-1 font-mono text-sm font-bold text-slate-800 dark:text-slate-100">
            v{currentVersion}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Plataforma
          </dt>
          <dd className="mt-1 font-semibold text-slate-800 dark:text-slate-100">
            {isDesktop ? 'Escritorio (Tauri)' : 'Web / PWA'}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Última comprobación
          </dt>
          <dd className="mt-1 font-semibold text-slate-800 dark:text-slate-100">
            {formatCheckedAt(lastCheckedAt)}
          </dd>
        </div>
      </dl>

      <div aria-live="polite" className="space-y-3">
        {phase === 'idle' && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            La aplicación comprueba si hay actualizaciones al iniciar y al recuperar la conexión.
            También puedes buscarlas ahora.
          </p>
        )}

        {phase === 'checking' && (
          <p className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
            <RefreshCw size={14} className="animate-spin text-blue-600" />
            Comprobando actualizaciones…
          </p>
        )}

        {phase === 'up-to-date' && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <CheckCircle2 size={15} className="shrink-0" />
            La aplicación está actualizada.
          </p>
        )}

        {phase === 'available' && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-100">
            <p className="font-semibold">
              Actualización disponible
              {info?.version && info.version !== info.currentVersion ? `: ${versionLabel}` : ''}
            </p>
            <p className="mt-1 leading-relaxed text-blue-800/90 dark:text-blue-200/90">
              {isDesktop
                ? 'Revisa las notas de la versión y confirma la descarga; la firma se verifica antes de instalar.'
                : 'Hay una versión más reciente publicada en el servidor. Recarga cuando te convenga.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {isDesktop ? (
                <button
                  type="button"
                  onClick={openDialog}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Download size={14} />
                  Actualizar ahora
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startUpdate()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <RefreshCw size={14} />
                  Recargar para actualizar
                </button>
              )}
            </div>
          </div>
        )}

        {phase === 'downloading' && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-100">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">Descargando actualización…</span>
              <span className="font-mono text-[11px]">{percent !== null ? `${percent} %` : '—'}</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-200 dark:bg-blue-900">
              <div
                className={`h-full rounded-full bg-blue-600 transition-all duration-300 ${
                  percent === null ? 'w-1/3 animate-pulse' : ''
                }`}
                style={percent === null ? undefined : { width: `${percent}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-blue-800/90 dark:text-blue-200/90">
              {formatBytes(progress?.downloaded) || '0 B'} descargados
              {progress?.total ? ` de ${formatBytes(progress.total)}` : ''}
            </p>
            <button
              type="button"
              onClick={openDialog}
              className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
            >
              Ver progreso
            </button>
          </div>
        )}

        {phase === 'downloaded' && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-100">
            <p className="font-semibold">
              Descarga completada{versionLabel ? ` (${versionLabel})` : ''}. Lista para instalar.
            </p>
            <button
              type="button"
              onClick={() => void installDownloaded()}
              className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Rocket size={14} />
              Instalar y reiniciar
            </button>
          </div>
        )}

        {phase === 'installing' && (
          <p className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
            <RefreshCw size={14} className="animate-spin text-blue-600" />
            Instalando actualización… La aplicación se reiniciará automáticamente.
          </p>
        )}

        {phase === 'error' && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error || 'No se pudo comprobar si hay actualizaciones.'}</span>
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-600" />
          {isDesktop
            ? 'Las actualizaciones de escritorio están firmadas y solo se descargan tras tu confirmación.'
            : 'La aplicación web avisa cuando hay una nueva compilación; nunca recarga sin tu confirmación.'}
        </p>
        <button
          type="button"
          onClick={() => void checkForUpdates({ manual: true })}
          disabled={busy}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <RefreshCw size={15} className={phase === 'checking' ? 'animate-spin' : ''} />
          Buscar actualizaciones
        </button>
      </div>
    </div>
  );
};
