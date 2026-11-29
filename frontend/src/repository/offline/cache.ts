/**
 * Caché de lecturas para trabajar sin conexión.
 *
 * Estrategia: *network first, cache fallback*.
 *  1. Se pide al servidor.
 *  2. Si responde, se guarda una copia con marca de tiempo.
 *  3. Si falla por red, se devuelve la última copia y se marca `stale`.
 *
 * Es deliberadamente simple: la política de conflictos solo es necesaria para
 * escrituras, no para lecturas.
 */

import { CACHE_STORE, isOfflineStorageAvailable, runTransaction } from './database.ts';

export interface CacheEntry<T> {
  key: string;
  value: T;
  updatedAt: string;
}

/** Guarda una copia de la respuesta. Falla en silencio si no hay IndexedDB. */
export async function writeCache<T>(key: string, value: T): Promise<void> {
  if (!isOfflineStorageAvailable()) return;

  const entry: CacheEntry<T> = {
    key,
    value,
    updatedAt: new Date().toISOString(),
  };

  try {
    await runTransaction(CACHE_STORE, 'readwrite', (store) => store.put(entry));
  } catch {
    // La caché es un extra: si falla, la app sigue funcionando en línea.
  }
}

/** Recupera una copia previa, o `null` si no existe. */
export async function readCache<T>(key: string): Promise<CacheEntry<T> | null> {
  if (!isOfflineStorageAvailable()) return null;

  try {
    const entry = await runTransaction<CacheEntry<T> | undefined>(
      CACHE_STORE,
      'readonly',
      (store) => store.get(key)
    );
    return entry ?? null;
  } catch {
    return null;
  }
}

/** Borra toda la caché (por ejemplo al cerrar sesión). */
export async function clearCache(): Promise<void> {
  if (!isOfflineStorageAvailable()) return;

  try {
    await runTransaction(CACHE_STORE, 'readwrite', (store) => store.clear());
  } catch {
    // Sin caché no pasa nada.
  }
}

/**
 * Ejecuta una lectura contra el servidor con respaldo en caché.
 *
 * @param key  Clave estable de la consulta (ej. `vehicles:page=1&limit=20`).
 * @param fetcher  Función que consulta el servidor.
 * @returns Los datos y si vienen de la caché.
 */
export async function readWithFallback<T>(
  key: string,
  fetcher: () => Promise<T>
): Promise<{ data: T; fromCache: boolean }> {
  try {
    const data = await fetcher();
    await writeCache(key, data);
    return { data, fromCache: false };
  } catch (error) {
    const cached = await readCache<T>(key);
    if (cached) {
      return { data: cached.value, fromCache: true };
    }
    throw error;
  }
}
