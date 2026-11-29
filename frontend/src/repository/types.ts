/**
 * Tipos de infraestructura de la capa de repositorio (Fase 2).
 *
 * Aquí solo viven los tipos que **no** existen en `frontend/src/types/index.ts`:
 * paginación, cola de sincronización y errores.
 *
 * Los tipos de dominio (Vehicle, Person, ExpirationItem, ...) se importan
 * siempre desde `frontend/src/types/index.ts` para no duplicar el modelo.
 */

// ============================================
// PAGINACIÓN
// ============================================

export interface PaginationParams {
  page: number;
  limit: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ============================================
// COLA DE SINCRONIZACIÓN (outbox)
// ============================================

/** Estado de una operación pendiente de enviar al servidor. */
export const SyncState = {
  PENDING: 'PENDING',
  SYNCING: 'SYNCING',
  SYNCED: 'SYNCED',
  CONFLICT: 'CONFLICT',
  FAILED: 'FAILED',
} as const;

export type SyncState = (typeof SyncState)[keyof typeof SyncState];

/** Operación aplicada sobre una entidad. */
export const MutationOperation = {
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
} as const;

export type MutationOperation =
  (typeof MutationOperation)[keyof typeof MutationOperation];

/** Entidades que pueden viajar por la cola de sincronización. */
export type SyncEntity =
  | 'vehicles'
  | 'persons'
  | 'documents'
  | 'courses'
  | 'padron-requests'
  | 'portal-posts'
  | 'portal-events'
  | 'users'
  | 'roles';

/**
 * Una operación pendiente en la cola local.
 *
 * `clientOperationId` es un UUID v7 generado en el cliente: permite que el
 * servidor descarte duplicados si el envío se reintenta (idempotencia).
 */
export interface SyncOperation {
  id: number;
  clientOperationId: string;
  entity: SyncEntity;
  entityId: number | null;
  operation: MutationOperation;
  payload: Record<string, unknown>;
  state: SyncState;
  attempts: number;
  lastError: string | null;
  serverResponse: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
  syncedAt: string | null;
}

export interface SyncSummary {
  pending: number;
  syncing: number;
  synced: number;
  conflict: number;
  failed: number;
  total: number;
}

/** Datos necesarios para encolar una operación. */
export interface EnqueueOperationInput {
  entity: SyncEntity;
  entityId: number | null;
  operation: MutationOperation;
  payload: Record<string, unknown>;
  /** Si no se envía, el repositorio genera un UUID v7. */
  clientOperationId?: string;
}

// ============================================
// ERRORES
// ============================================

export const RepositoryErrorCode = {
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  VALIDATION: 'VALIDATION',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NETWORK: 'NETWORK',
  OFFLINE: 'OFFLINE',
  NOT_IMPLEMENTED: 'NOT_IMPLEMENTED',
  INTERNAL: 'INTERNAL',
} as const;

export type RepositoryErrorCode =
  (typeof RepositoryErrorCode)[keyof typeof RepositoryErrorCode];

/**
 * Error único de la capa de repositorio.
 *
 * Sirve tanto al backend REST (mapea 404/409/...) como al repositorio local
 * (mapea errores de SQLite), de modo que la UI distingue "sin conexión" de
 * "dato inválido" sin inspeccionar strings.
 */
export class RepositoryError extends Error {
  readonly code: RepositoryErrorCode;
  readonly cause?: unknown;

  constructor(code: RepositoryErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'RepositoryError';
    this.code = code;
    this.cause = cause;
  }

  /** `true` cuando el fallo es de conectividad y conviene reintentar luego. */
  get isRetryable(): boolean {
    return this.code === RepositoryErrorCode.NETWORK || this.code === RepositoryErrorCode.OFFLINE;
  }
}

// ============================================
// CAPACIDADES
// ============================================

/**
 * Lo que el repositorio activo sabe hacer.
 *
 * La UI consulta esto para decidir si muestra el indicador de "sin conexión"
 * o si bloquea acciones que requieren servidor (por ejemplo, importar Excel).
 */
export interface RepositoryCapabilities {
  /** `true` si los datos viven en el dispositivo y se puede trabajar sin red. */
  offline: boolean;
  /** `true` si existe cola de sincronización. */
  sync: boolean;
  /** `true` si puede subir/descargar archivos (adjuntos, Excel, respaldos). */
  attachments: boolean;
}
