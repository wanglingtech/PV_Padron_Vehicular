/**
 * Punto de entrada de la capa de repositorio.
 *
 * La UI pide SIEMPRE el repositorio por aquí:
 *
 *   const repo = getRepository();
 *   const { vehicles } = await repo.vehicles.list({ page: 1, limit: 20 });
 *
 * El repositorio se elige una vez, según el entorno:
 *  - Navegador (Express + PostgreSQL)  → `WebRepository`  (solo lectura offline
 *    si el Service Worker está activo, pero siempre escribe contra la API).
 *  - App empaquetada / modo offline    → `LocalRepository` (caché + cola).
 *
 * `?offline=1` fuerza el modo local en el navegador. Sirve para probar el
 * comportamiento sin conexión y para los tests E2E de la Fase 2.
 */

import type { Repository } from './contracts.ts';
import { webRepository } from './web.ts';
import { localRepository } from './local.ts';

export type {
  Repository,
  VehicleDocumentFilter,
  VehicleLifeFilter,
  VehicleQuery,
} from './contracts.ts';
export * from './types.ts';

/** `true` cuando la app corre dentro de Tauri (escritorio o móvil). */
export function isDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** `true` si se pidió el modo offline por URL. */
export function isOfflineRequested(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('offline') === '1';
  } catch {
    return false;
  }
}

let activeRepository: Repository | null = null;

/**
 * Devuelve el repositorio activo (singleton).
 *
 * Es síncrono a propósito: la UI lo usa en render y en manejadores de eventos,
 * y no queremos `await` en cada llamada.
 */
export function getRepository(): Repository {
  if (activeRepository) return activeRepository;

  activeRepository =
    import.meta.env.VITE_DEMO_MODE !== 'true' && (isDesktopRuntime() || isOfflineRequested()) ? localRepository : webRepository;

  return activeRepository;
}

/**
 * Fuerza un repositorio concreto. Pensado para pruebas.
 */
export function setRepository(repository: Repository | null): void {
  activeRepository = repository;
}

/** Modo del repositorio activo, útil para el indicador de conexión. */
export function getRepositoryMode(): 'web' | 'local' {
  return getRepository().mode;
}
