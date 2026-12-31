/**
 * Contexto de actualizaciones de la aplicación (escritorio y web/PWA).
 *
 * - Escritorio (Tauri): consulta el endpoint configurado (`latest.json` del
 *   release), muestra versión/notas y solo descarga cuando la persona confirma.
 *   El plugin verifica la firma antes de instalar; aquí se muestra el progreso
 *   real, se permite cancelar antes de instalar y se reinicia al terminar.
 * - Web/PWA: detecta un despliegue nuevo comparando `version.json` (buildId) o
 *   el service worker en espera, y ofrece «Recargar para actualizar» sin
 *   reemplazar nada sin aviso.
 *
 * Nunca se fuerza una actualización ni se reinicia sin confirmación.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Update } from '@tauri-apps/plugin-updater';
import { getAppVersion, getUpdateRuntime } from '../utils/app-version.ts';
import { checkWebVersion, describeUpdateError } from '../utils/app-update.ts';
import { initPwaUpdates, type PwaUpdateController } from '../utils/pwa.ts';

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'up-to-date'
  | 'error';

export interface AppUpdateInfo {
  version: string;
  currentVersion: string;
  notes: string | null;
  date: string | null;
  source: 'desktop' | 'web' | 'pwa';
}

export interface UpdateProgress {
  downloaded: number;
  total: number | null;
}

export interface AppUpdateContextValue {
  runtime: 'desktop' | 'web';
  currentVersion: string;
  phase: UpdatePhase;
  info: AppUpdateInfo | null;
  progress: UpdateProgress | null;
  error: string | null;
  dismissed: boolean;
  dialogOpen: boolean;
  cancelling: boolean;
  lastCheckedAt: string | null;
  pwaReady: boolean;
  checkForUpdates: (options?: { manual?: boolean }) => Promise<void>;
  startUpdate: () => Promise<void>;
  installDownloaded: () => Promise<void>;
  cancelDownload: () => void;
  dismiss: () => void;
  openDialog: () => void;
  closeDialog: () => void;
  applyWebUpdate: () => void;
}

const UpdateContext = createContext<AppUpdateContextValue | null>(null);

export function useAppUpdate(): AppUpdateContextValue {
  const context = useContext(UpdateContext);
  if (!context) {
    throw new Error('useAppUpdate debe usarse dentro de <UpdateProvider>.');
  }
  return context;
}

const AUTO_CHECK_DELAY_MS = 3000;

export const UpdateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const runtime = useMemo(() => getUpdateRuntime(), []);
  const currentVersion = useMemo(() => getAppVersion(), []);

  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [info, setInfo] = useState<AppUpdateInfo | null>(null);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [pwaReady, setPwaReady] = useState(false);

  const phaseRef = useRef<UpdatePhase>('idle');
  const infoRef = useRef<AppUpdateInfo | null>(null);
  const desktopUpdateRef = useRef<Update | null>(null);
  const downloadedRef = useRef(false);
  const cancelRef = useRef(false);
  const checkingRef = useRef(false);
  const pwaRef = useRef<PwaUpdateController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const changePhase = useCallback((next: UpdatePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  /** Publica la información de una actualización disponible y reabre el aviso si es nueva. */
  const publishAvailable = useCallback((nextInfo: AppUpdateInfo, forceShow: boolean) => {
    const previous = infoRef.current;
    const isNew =
      !previous ||
      previous.version !== nextInfo.version ||
      previous.source !== nextInfo.source ||
      previous.date !== nextInfo.date;
    infoRef.current = nextInfo;
    setInfo(nextInfo);
    if (isNew || forceShow) setDismissed(false);
    setError(null);
  }, []);

  const runCheck = useCallback(
    async (manual: boolean) => {
      if (checkingRef.current) return;
      const currentPhase = phaseRef.current;
      if (
        !manual &&
        (currentPhase === 'downloading' ||
          currentPhase === 'downloaded' ||
          currentPhase === 'installing')
      ) {
        return;
      }

      checkingRef.current = true;
      if (manual) {
        setError(null);
        setDismissed(false);
        changePhase('checking');
      }

      try {
        if (runtime === 'desktop') {
          if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
            if (manual) {
              setError('Consulta las actualizaciones en la tienda o con la administración.');
              changePhase('error');
            }
            return;
          }
          const { check } = await import('@tauri-apps/plugin-updater');
          const update = await check();
          if (!mountedRef.current) {
            if (update) await update.close().catch(() => {});
            return;
          }
          if (update) {
            if (desktopUpdateRef.current && desktopUpdateRef.current !== update) {
              await desktopUpdateRef.current.close().catch(() => {});
            }
            desktopUpdateRef.current = update;
            downloadedRef.current = false;
            publishAvailable(
              {
                version: update.version,
                currentVersion: update.currentVersion,
                notes: update.body?.trim() || null,
                date: update.date ?? null,
                source: 'desktop',
              },
              manual
            );
            changePhase('available');
          } else {
            setError(null);
            changePhase(manual ? 'up-to-date' : 'idle');
          }
        } else {
          const result = await checkWebVersion();
          if (!mountedRef.current) return;

          if (result.status === 'update-available') {
            publishAvailable(
              {
                version: result.info.version,
                currentVersion: getAppVersion(),
                notes: null,
                date: result.info.builtAt ?? null,
                source: 'web',
              },
              manual
            );
            setPwaReady(false);
            changePhase('available');
          } else if (result.status === 'up-to-date') {
            setError(null);
            if (infoRef.current?.source === 'web') {
              // El servidor ya sirve esta misma compilación.
              infoRef.current = null;
              setInfo(null);
              setDismissed(false);
              changePhase(manual ? 'up-to-date' : 'idle');
            } else if (manual) {
              changePhase('up-to-date');
            } else if (phaseRef.current === 'error' || phaseRef.current === 'checking') {
              changePhase('idle');
            }
          } else if (manual) {
            const message =
              result.reason === 'development'
                ? 'La comprobación de versiones web solo está disponible en compilaciones de producción.'
                : result.reason === 'invalid'
                  ? 'El servidor devolvió información de versión no válida. Inténtalo más tarde.'
                  : 'No se pudo conectar con el servidor para comprobar actualizaciones. Revisa tu conexión e inténtalo de nuevo.';
            setError(message);
            changePhase('error');
          }
        }
      } catch (err) {
        // Las comprobaciones automáticas son silenciosas: si no hay red o el
        // canal aún no está publicado, la aplicación sigue funcionando igual.
        if (manual && mountedRef.current) {
          setError(describeUpdateError(err, runtime));
          setDismissed(false);
          changePhase('error');
        }
      } finally {
        checkingRef.current = false;
        if (mountedRef.current) setLastCheckedAt(new Date().toISOString());
      }
    },
    [runtime, changePhase, publishAvailable]
  );

  const applyWebUpdate = useCallback(() => {
    const handledByServiceWorker = pwaRef.current?.applyUpdate() ?? false;
    if (!handledByServiceWorker) window.location.reload();
  }, []);

  const startUpdate = useCallback(async () => {
    if (runtime === 'web') {
      applyWebUpdate();
      return;
    }

    const currentPhase = phaseRef.current;
    if (currentPhase === 'downloading' || currentPhase === 'installing') return;

    let update = desktopUpdateRef.current;
    if (!update) {
      // El recurso se liberó (p. ej. tras cancelar): se vuelve a consultar.
      await runCheck(true);
      update = desktopUpdateRef.current;
    }
    if (!update) return;

    cancelRef.current = false;
    setCancelling(false);
    downloadedRef.current = false;
    setError(null);
    setDialogOpen(true);
    setProgress({ downloaded: 0, total: null });
    changePhase('downloading');

    try {
      let total: number | null = null;
      await update.download((event) => {
        if (!mountedRef.current) return;
        if (event.event === 'Started') {
          total = event.data.contentLength ?? null;
          setProgress({ downloaded: 0, total });
        } else if (event.event === 'Progress') {
          setProgress((previous) => ({
            downloaded: (previous?.downloaded ?? 0) + event.data.chunkLength,
            total: previous?.total ?? total,
          }));
        } else if (event.event === 'Finished') {
          setProgress((previous) =>
            previous ? { ...previous, downloaded: previous.total ?? previous.downloaded } : previous
          );
        }
      });

      if (cancelRef.current) {
        // La persona canceló antes de instalar: se descarta lo descargado y no
        // se toca la aplicación.
        await update.close().catch(() => {});
        if (desktopUpdateRef.current === update) desktopUpdateRef.current = null;
        setCancelling(false);
        setProgress(null);
        setDialogOpen(false);
        setDismissed(false);
        changePhase('available');
        return;
      }

      downloadedRef.current = true;
      setProgress((previous) =>
        previous ? { ...previous, downloaded: previous.total ?? previous.downloaded } : previous
      );
      changePhase('downloaded');
    } catch (err) {
      downloadedRef.current = false;
      setCancelling(false);
      if (cancelRef.current) {
        // Cancelar a mitad de la descarga puede hacer fallar la promesa:
        // se trata como cancelación normal, no como error.
        await update.close().catch(() => {});
        if (desktopUpdateRef.current === update) desktopUpdateRef.current = null;
        setProgress(null);
        setDialogOpen(false);
        setDismissed(false);
        changePhase('available');
        return;
      }
      setError(describeUpdateError(err, 'desktop'));
      changePhase('error');
    }
  }, [runtime, applyWebUpdate, runCheck, changePhase]);

  const installDownloaded = useCallback(async () => {
    const update = desktopUpdateRef.current;
    if (!update || !downloadedRef.current) return;

    setError(null);
    changePhase('installing');
    try {
      // En Windows esto lanza el instalador y cierra la app; en macOS/Linux
      // reemplaza el paquete y hay que relanzar.
      await update.install();
    } catch (err) {
      if (mountedRef.current) {
        setError(describeUpdateError(err, 'desktop'));
        changePhase('downloaded');
      }
      return;
    }

    downloadedRef.current = false;
    desktopUpdateRef.current = null;
    infoRef.current = null;
    try {
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    } catch {
      if (mountedRef.current) {
        setError(
          'La actualización se instaló, pero no se pudo reiniciar automáticamente. Cierra la aplicación y vuelve a abrirla.'
        );
        changePhase('error');
      }
    }
  }, [changePhase]);

  const cancelDownload = useCallback(() => {
    if (phaseRef.current !== 'downloading') return;
    cancelRef.current = true;
    setCancelling(true);
  }, []);

  const dismiss = useCallback(() => {
    setDismissed(true);
    setDialogOpen(false);
    if (phaseRef.current === 'error') {
      setError(null);
      changePhase(infoRef.current ? 'available' : 'idle');
    }
  }, [changePhase]);

  const openDialog = useCallback(() => setDialogOpen(true), []);
  const closeDialog = useCallback(() => {
    if (phaseRef.current === 'installing') return;
    setDialogOpen(false);
  }, []);

  // PWA: aviso cuando el service worker deja una versión nueva en espera.
  useEffect(() => {
    if (runtime !== 'web') return;
    const controller = initPwaUpdates(() => {
      if (!mountedRef.current) return;
      const currentPhase = phaseRef.current;
      if (
        currentPhase === 'downloading' ||
        currentPhase === 'downloaded' ||
        currentPhase === 'installing'
      ) {
        return;
      }
      setPwaReady(true);
      // Si ya hay una versión web nueva detectada, esa información es más rica.
      if (infoRef.current?.source === 'web') {
        setDismissed(false);
        changePhase('available');
        return;
      }
      const pwaInfo: AppUpdateInfo = {
        version: getAppVersion(),
        currentVersion: getAppVersion(),
        notes: null,
        date: null,
        source: 'pwa',
      };
      infoRef.current = pwaInfo;
      setInfo(pwaInfo);
      setDismissed(false);
      setError(null);
      changePhase('available');
    });
    pwaRef.current = controller;
    return () => {
      pwaRef.current = null;
    };
  }, [runtime, changePhase]);

  // Comprobación al iniciar y al recuperar la conexión (nunca en cada vista).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runCheck(false);
    }, AUTO_CHECK_DELAY_MS);

    const onOnline = () => {
      const currentPhase = phaseRef.current;
      // Si ya hay una actualización detectada no hace falta volver a consultar;
      // el aviso sigue visible o pospuesto según la elección de la persona.
      if (currentPhase === 'idle' || currentPhase === 'error' || currentPhase === 'up-to-date') {
        void runCheck(false);
      }
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [runCheck]);

  const value = useMemo<AppUpdateContextValue>(
    () => ({
      runtime,
      currentVersion,
      phase,
      info,
      progress,
      error,
      dismissed,
      dialogOpen,
      cancelling,
      lastCheckedAt,
      pwaReady,
      checkForUpdates: (options) => runCheck(Boolean(options?.manual)),
      startUpdate,
      installDownloaded,
      cancelDownload,
      dismiss,
      openDialog,
      closeDialog,
      applyWebUpdate,
    }),
    [
      runtime,
      currentVersion,
      phase,
      info,
      progress,
      error,
      dismissed,
      dialogOpen,
      cancelling,
      lastCheckedAt,
      pwaReady,
      runCheck,
      startUpdate,
      installDownloaded,
      cancelDownload,
      dismiss,
      openDialog,
      closeDialog,
      applyWebUpdate,
    ]
  );

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
};
