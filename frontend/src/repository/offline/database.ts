/**
 * Acceso a IndexedDB para el modo offline.
 *
 * Se usa IndexedDB (y no `localStorage`) porque:
 *  - permite guardar objetos y no solo texto,
 *  - tiene cuotas mucho mayores,
 *  - es asíncrono y no bloquea la interfaz.
 *
 * Dos almacenes:
 *  - `cache`  : última respuesta conocida de cada consulta (lectura offline).
 *  - `outbox` : operaciones de escritura pendientes de enviar al servidor.
 *
 * No se añade ninguna dependencia: la API nativa es suficiente y así el
 * paquete del frontend no crece.
 */

const DB_NAME = 'padron-vehicular-offline';
const DB_VERSION = 1;

export const CACHE_STORE = 'cache';
export const OUTBOX_STORE = 'outbox';

let dbPromise: Promise<IDBDatabase> | null = null;

/** `true` si el entorno actual puede usar IndexedDB. */
export function isOfflineStorageAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

/** Abre (y crea si hace falta) la base local. */
export function openOfflineDb(): Promise<IDBDatabase> {
  if (!isOfflineStorageAvailable()) {
    return Promise.reject(
      new Error('IndexedDB no está disponible en este entorno.')
    );
  }

  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(CACHE_STORE)) {
          db.createObjectStore(CACHE_STORE, { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
          const store = db.createObjectStore(OUTBOX_STORE, {
            keyPath: 'id',
            autoIncrement: true,
          });
          store.createIndex('by-state', 'state');
          store.createIndex('by-created', 'createdAt');
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  return dbPromise;
}

/** Ejecuta una operación dentro de una transacción y espera su resultado. */
export function runTransaction<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openOfflineDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const request = operation(tx.objectStore(storeName));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      })
  );
}
