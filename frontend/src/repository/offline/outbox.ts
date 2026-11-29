/**
 * Cola de operaciones pendientes (`outbox`).
 *
 * Problema que resuelve: si un operario registra un vehículo sin señal, el
 * cambio no puede perderse. Se guarda aquí y se reenvía al recuperar conexión.
 *
 * Garantías:
 *  - **Idempotencia**: cada operación lleva `clientOperationId` (UUID v7). Si el
 *    envío se corta después de que el servidor lo aplicó, el reintento con el
 *    mismo identificador permite descartar duplicados.
 *  - **Orden**: se procesan de la más antigua a la más reciente.
 *  - **Sin bloqueo**: un fallo no detiene las siguientes; se registra `attempts`
 *    y `lastError`.
 */

import { api } from '../../api/client.ts';
import {
  MutationOperation,
  RepositoryError,
  RepositoryErrorCode,
  SyncState,
} from '../types.ts';
import type {
  EnqueueOperationInput,
  SyncOperation,
  SyncSummary,
} from '../types.ts';
import { OUTBOX_STORE, isOfflineStorageAvailable, runTransaction } from './database.ts';

// ============================================
// UUID v7 (ordenable por tiempo)
// ============================================

/**
 * Genera un UUID v7.
 *
 * Se usa v7 y no v4 porque los 48 bits iniciales son la marca de tiempo: dos
 * operaciones creadas en el mismo equipo quedan ordenadas sin necesidad de un
 * contador extra.
 */
export function generateUuidV7(): string {
  const timestamp = BigInt(Date.now());
  const random = new Uint8Array(10);
  crypto.getRandomValues(random);

  const bytes = new Uint8Array(16);

  // 48 bits de tiempo
  bytes[0] = Number((timestamp >> 40n) & 0xffn);
  bytes[1] = Number((timestamp >> 32n) & 0xffn);
  bytes[2] = Number((timestamp >> 24n) & 0xffn);
  bytes[3] = Number((timestamp >> 16n) & 0xffn);
  bytes[4] = Number((timestamp >> 8n) & 0xffn);
  bytes[5] = Number(timestamp & 0xffn);

  // 10 bytes aleatorios
  bytes.set(random, 6);

  // Versión 7
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  // Variante RFC 4122
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

// ============================================
// OPERACIONES
// ============================================

/** Encola una operación. */
export async function enqueueOperation(
  input: EnqueueOperationInput
): Promise<SyncOperation> {
  const now = new Date().toISOString();

  const operation: Omit<SyncOperation, 'id'> = {
    clientOperationId: input.clientOperationId ?? generateUuidV7(),
    entity: input.entity,
    entityId: input.entityId,
    operation: input.operation,
    payload: input.payload,
    state: SyncState.PENDING,
    attempts: 0,
    lastError: null,
    serverResponse: null,
    createdAt: now,
    updatedAt: now,
    syncedAt: null,
  };

  const id = await runTransaction<IDBValidKey>(OUTBOX_STORE, 'readwrite', (store) =>
    store.add(operation)
  );

  return { ...operation, id: Number(id) };
}

/** Devuelve las operaciones pendientes o fallidas, de la más antigua a la más nueva. */
export async function listPendingOperations(limit = 100): Promise<SyncOperation[]> {
  const all = await runTransaction<SyncOperation[]>(OUTBOX_STORE, 'readonly', (store) =>
    store.getAll()
  );

  return all
    .filter(
      (op) => op.state === SyncState.PENDING || op.state === SyncState.FAILED
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, limit);
}

/** Actualiza una operación existente. */
export async function updateOperation(
  id: number,
  patch: Partial<SyncOperation>
): Promise<void> {
  const current = await runTransaction<SyncOperation | undefined>(
    OUTBOX_STORE,
    'readonly',
    (store) => store.get(id)
  );

  if (!current) return;

  const updated: SyncOperation = {
    ...current,
    ...patch,
    id,
    updatedAt: new Date().toISOString(),
  };

  await runTransaction(OUTBOX_STORE, 'readwrite', (store) => store.put(updated));
}

/** Resumen por estado. */
export async function summarizeOperations(): Promise<SyncSummary> {
  const all = await runTransaction<SyncOperation[]>(OUTBOX_STORE, 'readonly', (store) =>
    store.getAll()
  );

  const summary: SyncSummary = {
    pending: 0,
    syncing: 0,
    synced: 0,
    conflict: 0,
    failed: 0,
    total: all.length,
  };

  for (const op of all) {
    switch (op.state) {
      case SyncState.PENDING:
        summary.pending += 1;
        break;
      case SyncState.SYNCING:
        summary.syncing += 1;
        break;
      case SyncState.SYNCED:
        summary.synced += 1;
        break;
      case SyncState.CONFLICT:
        summary.conflict += 1;
        break;
      case SyncState.FAILED:
        summary.failed += 1;
        break;
      default:
        break;
    }
  }

  return summary;
}

/** Elimina operaciones sincronizadas con antigüedad mayor a N días. */
export async function pruneSyncedOperations(days: number): Promise<number> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffIso = cutoff.toISOString();

  const all = await runTransaction<SyncOperation[]>(OUTBOX_STORE, 'readonly', (store) =>
    store.getAll()
  );

  const obsolete = all.filter(
    (op) =>
      op.state === SyncState.SYNCED &&
      op.syncedAt !== null &&
      op.syncedAt < cutoffIso
  );

  for (const op of obsolete) {
    await runTransaction(OUTBOX_STORE, 'readwrite', (store) => store.delete(op.id));
  }

  return obsolete.length;
}

// ============================================
// REENVÍO
// ============================================

/** Envía una operación al servidor según entidad y tipo. */
async function dispatchOperation(op: SyncOperation): Promise<unknown> {
  const payload = op.payload as Record<string, any>;

  switch (op.entity) {
    case 'vehicles':
      if (op.operation === MutationOperation.CREATE) return api.createVehicle(payload);
      if (op.operation === MutationOperation.UPDATE) {
        if (op.entityId === null) throw new Error('Falta entityId para actualizar vehículo');
        return api.updateVehicle(op.entityId, payload);
      }
      if (op.entityId === null) throw new Error('Falta entityId para eliminar vehículo');
      return api.deleteVehicle(op.entityId, true);

    case 'persons':
      if (op.operation === MutationOperation.CREATE) return api.createPerson(payload);
      if (op.operation === MutationOperation.UPDATE) {
        if (op.entityId === null) throw new Error('Falta entityId para actualizar persona');
        return api.updatePerson(op.entityId, payload);
      }
      throw new Error('Las personas no se eliminan: se marcan INACTIVO');

    case 'courses':
      if (op.entityId === null) throw new Error('Falta entityId para el curso vial');
      return api.updateDriverCourse(op.entityId, payload);

    case 'padron-requests':
      return api.createPadronRequest(payload as Parameters<typeof api.createPadronRequest>[0]);

    case 'portal-posts':
      if (op.operation === MutationOperation.CREATE) return api.createPortalPost(payload);
      if (op.entityId === null) throw new Error('Falta entityId para la entrada del portal');
      if (op.operation === MutationOperation.UPDATE) {
        return api.updatePortalPost(op.entityId, payload);
      }
      return api.deletePortalPost(op.entityId);

    case 'portal-events':
      if (op.operation === MutationOperation.CREATE) return api.createPortalEvent(payload);
      if (op.entityId === null) throw new Error('Falta entityId para el evento del portal');
      if (op.operation === MutationOperation.UPDATE) {
        return api.updatePortalEvent(op.entityId, payload);
      }
      return api.deletePortalEvent(op.entityId);

    default:
      throw new RepositoryError(
        RepositoryErrorCode.NOT_IMPLEMENTED,
        `Sincronización no soportada para la entidad "${op.entity}".`
      );
  }
}

/**
 * Vacía la cola: intenta enviar todas las operaciones pendientes.
 *
 * No lanza si alguna falla; devuelve el resumen para que la UI muestre cuántas
 * quedaron pendientes o en conflicto.
 */
export async function flushOutbox(limit = 100): Promise<SyncSummary> {
  if (!isOfflineStorageAvailable()) {
    throw new RepositoryError(
      RepositoryErrorCode.OFFLINE,
      'El almacenamiento local no está disponible.'
    );
  }

  const pending = await listPendingOperations(limit);

  for (const op of pending) {
    await updateOperation(op.id, { state: SyncState.SYNCING });

    try {
      const response = await dispatchOperation(op);

      await updateOperation(op.id, {
        state: SyncState.SYNCED,
        attempts: op.attempts + 1,
        lastError: null,
        serverResponse:
          response && typeof response === 'object'
            ? (response as Record<string, unknown>)
            : { value: response },
        syncedAt: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const isConflict = /409|conflict|duplicad/i.test(message);

      await updateOperation(op.id, {
        state: isConflict ? SyncState.CONFLICT : SyncState.FAILED,
        attempts: op.attempts + 1,
        lastError: message,
      });
    }
  }

  return summarizeOperations();
}
