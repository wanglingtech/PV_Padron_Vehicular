import React, { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppUpdate } from '../../context/UpdateContext.tsx';
import { computeProgressPercent, formatBytes } from '../../utils/app-update.ts';

function formatUpdateDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return date.toLocaleString('es-PE', { dateStyle: 'long', timeStyle: 'short' });
  } catch {
    return date.toISOString();
  }
}

/**
 * Diálogo de confirmación y progreso de la actualización.
 *
 * - Muestra versión nueva, versión actual, fecha, notas y plataforma.
 * - Solo descarga cuando la persona pulsa «Descargar e instalar».
 * - Durante la descarga muestra progreso real y permite cancelar antes de
 *   instalar; la instalación es un segundo paso explícito.
 */
export const UpdateDialog: React.FC = () => {
  const {
    runtime,
    phase,
    info,
    progress,
    error,
    dialogOpen,
    cancelling,
    checkForUpdates,
    startUpdate,
    installDownloaded,
    cancelDownload,
    dismiss,
    closeDialog,
  } = useAppUpdate();

  useEffect(() => {
    if (!dialogOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDialog();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dialogOpen, closeDialog]);

  if (!dialogOpen) return null;
  if (!info && !error && phase !== 'checking') return null;

  const isDesktop = runtime === 'desktop';
  const isWebUpdate = info?.source === 'web' || info?.source === 'pwa';
  const versionLabel = info?.version ? `v${info.version}` : '';
  const formattedDate = formatUpdateDate(info?.date);
  const percent = progress ? computeProgressPercent(progress.downloaded, progress.total) : null;
  const installing = phase === 'installing';
  const downloading = phase === 'downloading';

  const primaryButton =
    'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60';
  const secondaryButton =
    'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';

  const retry = () => {
    if (isDesktop) void startUpdate();
    else void checkForUpdates({ manual: true });
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-slate-950/70 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-dialog-title"
    >
      <div className="my-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              <Sparkles size={20} />
            </div>
            <div>
              <h3 id="update-dialog-title" className="text-base font-bold sm:text-lg">
                Actualización de la aplicación
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isDesktop ? 'Aplicación de escritorio' : 'Aplicación web'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeDialog}
            disabled={installing}
            aria-label="Cerrar diálogo de actualización"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X size={18} />
          </button>
        </div>

        {/* Actualización disponible: detalles antes de confirmar la descarga */}
        {phase === 'available' && info && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-700 dark:bg-slate-950/50 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Versión disponible
                </p>
                <p className="mt-0.5 text-sm font-bold text-blue-700 dark:text-blue-300">
                  {info.version !== info.currentVersion || !isWebUpdate
                    ? `v${info.version}`
                    : 'Nueva compilación'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Versión actual
                </p>
                <p className="mt-0.5 text-sm font-semibold">v{info.currentVersion}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Plataforma
                </p>
                <p className="mt-0.5 font-medium">
                  {isDesktop ? 'Escritorio (Windows, macOS o Linux)' : 'Navegador web / PWA'}
                </p>
              </div>
              {formattedDate && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Publicada
                  </p>
                  <p className="mt-0.5 font-medium">{formattedDate}</p>
                </div>
              )}
            </div>

            {isWebUpdate ? (
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Hay una versión más reciente publicada en el servidor. Al recargar se cargará la
                nueva compilación; guarda cualquier formulario abierto antes de continuar.
              </p>
            ) : (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Notas de la versión
                </p>
                <div className="mt-1.5 max-h-48 overflow-y-auto whitespace-pre-line rounded-xl border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-200">
                  {info.notes || 'Esta versión incluye mejoras y correcciones. No hay notas detalladas.'}
                </div>
                <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-600" />
                  La descarga se verifica con la firma digital antes de instalarse. No se descarga
                  nada hasta que confirmes.
                </p>
              </div>
            )}

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button type="button" onClick={dismiss} className={secondaryButton}>
                Más tarde
              </button>
              <button type="button" onClick={() => void startUpdate()} className={primaryButton}>
                {isWebUpdate ? (
                  <>
                    <RefreshCw size={16} />
                    Recargar para actualizar
                  </>
                ) : (
                  <>
                    <Download size={16} />
                    Descargar e instalar
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Descarga en curso con progreso real */}
        {downloading && (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Descargando la actualización. Puedes cancelar antes de que empiece la instalación.
            </p>
            <div className="space-y-2">
              <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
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
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {formatBytes(progress?.downloaded) || '0 B'} descargados
                  {progress?.total ? ` de ${formatBytes(progress.total)}` : ''}
                </span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {percent !== null ? `${percent} %` : 'Calculando…'}
                </span>
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={cancelDownload}
                disabled={cancelling}
                className={secondaryButton}
              >
                {cancelling ? 'Cancelando…' : 'Cancelar descarga'}
              </button>
            </div>
          </div>
        )}

        {/* Descarga completada: segundo paso explícito antes de instalar */}
        {phase === 'downloaded' && (
          <div className="mt-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
              <p className="leading-relaxed">
                Descarga completada y firma verificada. La versión {versionLabel || 'nueva'} se
                instalará al reiniciar la aplicación; tus datos locales se conservan.
              </p>
            </div>
            {error && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                {error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button type="button" onClick={closeDialog} className={secondaryButton}>
                Más tarde
              </button>
              <button
                type="button"
                onClick={() => void installDownloaded()}
                className={primaryButton}
              >
                <Rocket size={16} />
                Instalar y reiniciar
              </button>
            </div>
          </div>
        )}

        {/* Instalación en curso */}
        {installing && (
          <div className="mt-5 flex flex-col items-center gap-3 py-4 text-center">
            <RefreshCw size={28} className="animate-spin text-blue-600" />
            <p className="text-sm font-semibold">Instalando actualización…</p>
            <p className="max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              La aplicación se reiniciará automáticamente al terminar. No la cierres ni apagues el
              equipo.
            </p>
          </div>
        )}

        {/* Comprobación manual en curso */}
        {phase === 'checking' && (
          <div className="mt-5 flex flex-col items-center gap-3 py-4 text-center">
            <RefreshCw size={26} className="animate-spin text-blue-600" />
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Comprobando si hay actualizaciones…
            </p>
          </div>
        )}

        {/* Error visible con reintento */}
        {phase === 'error' && (
          <div className="mt-5 space-y-4">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <p className="leading-relaxed">
                {error || 'No se pudo completar la actualización. Inténtalo de nuevo.'}
              </p>
            </div>
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button type="button" onClick={closeDialog} className={secondaryButton}>
                Cerrar
              </button>
              <button type="button" onClick={retry} className={primaryButton}>
                <RefreshCw size={16} />
                Reintentar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
