import React from 'react';
import { AlertTriangle, Download, RefreshCw, Rocket, X } from 'lucide-react';
import { useAppUpdate } from '../../context/UpdateContext.tsx';
import { computeProgressPercent, formatBytes } from '../../utils/app-update.ts';

/**
 * Aviso flotante de actualización disponible.
 *
 * Aparece en cualquier pantalla (incluido el login) cuando hay una versión
 * nueva, una descarga en curso o un error que la persona debe conocer. Nunca
 * tapa el contenido de forma permanente: «Más tarde» lo oculta y la tarjeta de
 * Configuración sigue mostrando el estado.
 */
export const UpdateBanner: React.FC = () => {
  const {
    runtime,
    phase,
    info,
    progress,
    error,
    dismissed,
    dialogOpen,
    checkForUpdates,
    startUpdate,
    installDownloaded,
    dismiss,
    openDialog,
  } = useAppUpdate();

  if (dialogOpen || dismissed) return null;

  const hasError = phase === 'error' && Boolean(error);
  const visible =
    phase === 'available' ||
    phase === 'downloading' ||
    phase === 'downloaded' ||
    phase === 'installing' ||
    hasError;
  if (!visible) return null;

  const isDesktop = runtime === 'desktop';
  const versionLabel = info?.version ? `v${info.version}` : '';
  const percent = progress ? computeProgressPercent(progress.downloaded, progress.total) : null;

  let title = '';
  let detail: string | null = null;
  if (phase === 'available') {
    if (isDesktop) {
      title = versionLabel ? `Nueva versión disponible: ${versionLabel}` : 'Nueva versión disponible';
      detail = info?.notes || 'Hay una actualización publicada para este equipo.';
    } else {
      const newerVersion =
        info && info.version && info.version !== info.currentVersion ? ` (${versionLabel})` : '';
      title = `Nueva versión disponible${newerVersion}`;
      detail =
        info?.source === 'web'
          ? 'Hay una versión más reciente publicada en el servidor. Recarga cuando te convenga para usarla.'
          : 'Hay una actualización publicada de la aplicación web. Recarga para usarla cuando te convenga.';
    }
  } else if (phase === 'downloading') {
    title = 'Descargando actualización…';
    detail = null;
  } else if (phase === 'downloaded') {
    title = 'Actualización lista para instalar';
    detail = versionLabel
      ? `La versión ${versionLabel} se instalará al reiniciar la aplicación.`
      : 'La actualización se instalará al reiniciar la aplicación.';
  } else if (phase === 'installing') {
    title = 'Instalando actualización…';
    detail = 'La aplicación se reiniciará automáticamente al terminar. No la cierres.';
  } else if (hasError) {
    title = 'No se pudo actualizar';
    detail = error;
  }

  const retry = () => {
    if (isDesktop) void startUpdate();
    else void checkForUpdates({ manual: true });
  };

  const primaryButton =
    'inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60';
  const secondaryButton =
    'inline-flex min-h-[38px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Actualización de la aplicación"
      className="fixed bottom-20 left-3 right-3 z-[70] rounded-2xl border border-slate-200 bg-white p-4 text-slate-800 shadow-2xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:bottom-5 sm:left-auto sm:right-5 sm:w-[25rem]"
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            hasError
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
              : phase === 'downloading' || phase === 'installing'
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
          }`}
        >
          {hasError ? (
            <AlertTriangle size={18} />
          ) : phase === 'downloading' || phase === 'installing' ? (
            <RefreshCw size={18} className="animate-spin" />
          ) : phase === 'downloaded' ? (
            <Rocket size={18} />
          ) : (
            <Download size={18} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-snug">{title}</p>
          {detail && (
            <p
              className={`mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 ${
                phase === 'available' && isDesktop ? 'line-clamp-2 whitespace-pre-line' : ''
              }`}
            >
              {detail}
            </p>
          )}

          {phase === 'downloading' && (
            <div className="mt-2.5 space-y-1.5">
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                role="progressbar"
                aria-label="Progreso de descarga de la actualización"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent ?? undefined}
              >
                <div
                  className={`h-full rounded-full bg-blue-600 transition-all duration-300 ${
                    percent === null ? 'w-1/3 animate-pulse' : ''
                  }`}
                  style={percent === null ? undefined : { width: `${percent}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {percent !== null ? `${percent} % · ` : ''}
                {formatBytes(progress?.downloaded) || '0 B'} descargados
                {progress?.total ? ` de ${formatBytes(progress.total)}` : ''}
              </p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={dismiss}
          disabled={phase === 'installing'}
          aria-label="Ocultar aviso de actualización"
          className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X size={16} />
        </button>
      </div>

      {phase !== 'installing' && (
        <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
          {phase === 'available' && isDesktop && (
            <>
              <button type="button" onClick={dismiss} className={secondaryButton}>
                Más tarde
              </button>
              <button type="button" onClick={openDialog} className={primaryButton}>
                <Download size={14} />
                Actualizar ahora
              </button>
            </>
          )}

          {phase === 'available' && !isDesktop && (
            <>
              <button type="button" onClick={dismiss} className={secondaryButton}>
                Más tarde
              </button>
              <button type="button" onClick={() => void startUpdate()} className={primaryButton}>
                <RefreshCw size={14} />
                Recargar para actualizar
              </button>
            </>
          )}

          {phase === 'downloading' && (
            <button type="button" onClick={openDialog} className={secondaryButton}>
              Ver progreso
            </button>
          )}

          {phase === 'downloaded' && (
            <>
              <button type="button" onClick={dismiss} className={secondaryButton}>
                Más tarde
              </button>
              <button
                type="button"
                onClick={() => void installDownloaded()}
                className={primaryButton}
              >
                <Rocket size={14} />
                Instalar y reiniciar
              </button>
            </>
          )}

          {hasError && (
            <>
              <button type="button" onClick={dismiss} className={secondaryButton}>
                Cerrar
              </button>
              <button type="button" onClick={retry} className={primaryButton}>
                <RefreshCw size={14} />
                Reintentar
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  );
};
