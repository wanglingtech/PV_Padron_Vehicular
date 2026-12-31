/**
 * Registro del service worker (PWA) y aviso de nuevas versiones.
 *
 * El service worker (`dist/sw.js`, generado por `scripts/generate-pwa.mjs`)
 * precachea el shell de la aplicación. Cuando hay un despliegue nuevo, el
 * navegador deja al worker nuevo en estado `waiting`; aquí se avisa a la
 * persona para que decida cuándo recargar (`SKIP_WAITING` → `controllerchange`
 * → recarga). Nunca se recarga la app automáticamente.
 */

export interface PwaUpdateController {
  /** `true` si el navegador soporta service workers y estamos en producción web. */
  supported: boolean;
  /** Fuerza una comprobación de actualización del service worker (sin recargar). */
  checkForUpdate: () => Promise<void>;
  /**
   * Aplica la actualización pendiente: pide al worker en espera que tome el
   * control y recarga al cambiar el controlador. Devuelve `false` si no hay
   * worker esperando (la persona puede recargar manualmente).
   */
  applyUpdate: () => boolean;
}

const UPDATE_CHECK_THROTTLE_MS = 5 * 60 * 1000;
const NOOP_CONTROLLER: PwaUpdateController = {
  supported: false,
  checkForUpdate: async () => {},
  applyUpdate: () => false,
};

export function initPwaUpdates(onUpdateReady: () => void): PwaUpdateController {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    typeof import.meta === 'undefined' ||
    !import.meta.env?.PROD
  ) {
    return NOOP_CONTROLLER;
  }

  let registration: ServiceWorkerRegistration | null = null;
  let waitingWorker: ServiceWorker | null = null;
  let reloadWhenControlled = false;
  let lastCheckAt = 0;

  const notifyIfReady = (worker: ServiceWorker | null | undefined) => {
    if (!worker) return;
    // En la primera instalación no hay controlador previo: no es una actualización.
    if (!navigator.serviceWorker.controller) return;
    waitingWorker = worker;
    onUpdateReady();
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadWhenControlled) window.location.reload();
  });

  const checkForUpdate = async () => {
    if (!registration) return;
    const now = Date.now();
    if (now - lastCheckAt < UPDATE_CHECK_THROTTLE_MS) return;
    lastCheckAt = now;
    try {
      await registration.update();
    } catch {
      // Sin red o servidor caído: se reintentará en la próxima comprobación.
    }
  };

  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      registration = reg;
      if (reg.waiting) notifyIfReady(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed') notifyIfReady(installing);
        });
      });
    } catch (error) {
      console.warn('[pwa] No se pudo registrar el service worker:', error);
    }
  };
  void register();

  // Al volver a la pestaña se busca un despliegue nuevo, como mucho cada 5 min.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  });

  return {
    supported: true,
    checkForUpdate,
    applyUpdate: () => {
      if (!waitingWorker) return false;
      reloadWhenControlled = true;
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      return true;
    },
  };
}
