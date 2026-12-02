/**
 * `WebRepository` — implementación conectada.
 *
 * No reimplementa lógica: delega en `api/client.ts` (Express + PostgreSQL) y
 * adapta las pocas firmas que la UI quiere más cómodas (por ejemplo `retire`
 * recibe la fecha suelta en vez de un objeto).
 *
 * Sirve como referencia exacta de lo que deberá cumplir `LocalRepository`.
 */

import { api } from '../api/client.ts';
import type { UserAccount } from '../types/index.ts';
import type {
  AuditRepository,
  DashboardRepository,
  DocumentRepository,
  DriverCourseRepository,
  ImportExportRepository,
  PortalRepository,
  PersonRepository,
  Repository,
  RoleRepository,
  SyncRepository,
  UserRepository,
  VehicleRepository,
} from './contracts.ts';
import { RepositoryError, RepositoryErrorCode } from './types.ts';
import { MutationOperation } from './types.ts';
import { enqueueOperation } from './offline/outbox.ts';
import type { SyncSummary } from './types.ts';

const EMPTY_SUMMARY: SyncSummary = {
  pending: 0,
  syncing: 0,
  synced: 0,
  conflict: 0,
  failed: 0,
  total: 0,
};

const esFalloDeRed = (error: any): boolean => {
  const mensaje = String(error?.message || '');
  return (
    error?.name === 'TypeError' ||
    /failed to fetch|networkerror|network error|load failed|fetch failed/i.test(mensaje)
  );
};

/**
 * Si la escritura falla por falta de red, la deja en la cola local en lugar de
 * perderla: se reenviará al recuperar conexión (last-write-wins con auditoría).
 */
async function encolarSiEsRed(
  entity: 'vehicles' | 'persons' | 'courses',
  entityId: number | null,
  operation: MutationOperation,
  payload: Record<string, unknown>,
  error: unknown
): Promise<boolean> {
  if (!esFalloDeRed(error)) return false;

  try {
    await enqueueOperation({ entity, entityId, operation, payload });
    return true;
  } catch {
    return false;
  }
}

// ============================================
// VEHÍCULOS
// ============================================

const vehicleRepository: VehicleRepository = {
  list: (query) =>
    api.getVehicles({
      search: query.search,
      status: query.status,
      lifeStatus: query.lifeStatus,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      page: query.page,
      limit: query.limit,
    }),

  get: (id) => api.getVehicleById(id),

  create: async (input) => {
    try {
      return await api.createVehicle(input);
    } catch (error) {
      if (await encolarSiEsRed('vehicles', null, MutationOperation.CREATE, { ...input }, error)) {
        throw new RepositoryError(
          RepositoryErrorCode.OFFLINE,
          'Sin conexión: la unidad quedó en cola y se enviará automáticamente al reconectar.'
        );
      }
      throw error;
    }
  },

  update: async (id, input) => {
    try {
      return await api.updateVehicle(id, input);
    } catch (error) {
      if (await encolarSiEsRed('vehicles', id, MutationOperation.UPDATE, { ...input }, error)) {
        throw new RepositoryError(
          RepositoryErrorCode.OFFLINE,
          'Sin conexión: los cambios quedaron en cola y se enviarán automáticamente al reconectar.'
        );
      }
      throw error;
    }
  },

  remove: (id, confirmed = false) => api.deleteVehicle(id, confirmed),

  retire: (id, reason, withdrawalDate) =>
    api.retireVehicle(id, { reason, withdrawalDate }),

  reactivate: (id) => api.reactivateVehicle(id),

  changePadron: (vehicleId, payload) => api.changePadron(vehicleId, payload),

  swapPadron: (payload) => api.swapPadron(payload),

  history: (vehicleId) => api.getPadronHistory(vehicleId),

  padronRequests: () => api.getPadronRequests(),
};

// ============================================
// PERSONAS
// ============================================

const personRepository: PersonRepository = {
  list: (query) => api.getPersons(query),

  get: (id) => api.getPerson(id),

  create: async (input) => {
    try {
      return await api.createPerson(input);
    } catch (error) {
      if (await encolarSiEsRed('persons', null, MutationOperation.CREATE, { ...input }, error)) {
        throw new RepositoryError(
          RepositoryErrorCode.OFFLINE,
          'Sin conexión: la persona quedó en cola y se enviará automáticamente al reconectar.'
        );
      }
      throw error;
    }
  },

  update: async (id, input) => {
    try {
      return await api.updatePerson(id, input);
    } catch (error) {
      if (await encolarSiEsRed('persons', id, MutationOperation.UPDATE, { ...input }, error)) {
        throw new RepositoryError(
          RepositoryErrorCode.OFFLINE,
          'Sin conexión: los cambios de la persona quedaron en cola y se enviarán al reconectar.'
        );
      }
      throw error;
    }
  },
};

// ============================================
// DOCUMENTOS / VENCIMIENTOS
// ============================================

const documentRepository: DocumentRepository = {
  expirations: (query) => api.getExpirations(query),

  urgent: async (limit) => {
    const all = await api.getExpirations();
    return all
      .filter((item) => item.isUrgent)
      .sort((a, b) => (a.daysRemaining ?? 0) - (b.daysRemaining ?? 0))
      .slice(0, limit);
  },
};

// ============================================
// CURSO VIAL
// ============================================

const driverCourseRepository: DriverCourseRepository = {
  list: (query) => api.getDriversWithCourses(query),

  update: async (driverId, data) => {
    try {
      return await api.updateDriverCourse(driverId, data);
    } catch (error) {
      if (
        await encolarSiEsRed('courses', driverId, MutationOperation.UPDATE, { ...data }, error)
      ) {
        throw new RepositoryError(
          RepositoryErrorCode.OFFLINE,
          'Sin conexión: los datos del curso vial quedaron en cola y se enviarán al reconectar.'
        );
      }
      throw error;
    }
  },
};

// ============================================
// USUARIOS Y ROLES
// ============================================

const userRepository: UserRepository = {
  list: async () => {
    const users = await api.getUsers();
    return users as UserAccount[];
  },

  get: async (id) => api.getUser(id),

  create: async (input) => api.createUser(input),

  update: async (id, input) =>
    api.updateUser(id, {
      name: input.name,
      email: input.email,
      role: input.role,
      password: input.password,
      assignedPadron: input.assignedPadron ?? null,
      isActive: input.isActive,
    }),

  remove: async (id) => api.deleteUser(id),
};

const roleRepository: RoleRepository = {
  list: () => api.getRoles(),

  create: (input) => api.createRole(input),

  update: (id, input) => api.updateRole(id, input),

  remove: (id) => api.deleteRole(id),
};

// ============================================
// AUDITORÍA Y PANEL
// ============================================

const auditRepository: AuditRepository = {
  list: (query) => api.getAuditLogs(query),
};

const dashboardRepository: DashboardRepository = {
  stats: () => api.getDashboardStats(),
};

// ============================================
// PORTAL
// ============================================

const portalRepository: PortalRepository = {
  posts: (query) => api.getPortalPosts(query),
  createPost: (input) => api.createPortalPost(input),
  updatePost: (id, input) => api.updatePortalPost(id, input),
  removePost: (id) => api.deletePortalPost(id),
  events: (query) => api.getPortalEvents(query),
  createEvent: (input) => api.createPortalEvent(input),
  updateEvent: (id, input) => api.updatePortalEvent(id, input),
  removeEvent: (id) => api.deletePortalEvent(id),
};

// ============================================
// IMPORTACIÓN / EXPORTACIÓN
// ============================================

const importExportRepository: ImportExportRepository = {
  previewExcel: (fileBase64, fileName) => api.previewExcel(fileBase64, fileName),
  confirmImport: (rows) => api.confirmImport(rows),
};

// ============================================
// SINCRONIZACIÓN (no aplica en modo web)
// ============================================

/**
 * En modo conectado no hay cola local: los cambios se escriben directamente
 * contra PostgreSQL. Se mantiene el objeto para que la UI pueda consultar
 * `capabilities.sync === false` y ocultar el indicador de pendientes.
 */
const syncRepository: SyncRepository = {
  enqueue: async () => {
    throw new RepositoryError(
      RepositoryErrorCode.NOT_IMPLEMENTED,
      'El modo web no usa cola de sincronización.'
    );
  },
  pending: async () => [],
  summary: async () => EMPTY_SUMMARY,
  flush: async () => EMPTY_SUMMARY,
  prune: async () => 0,
};

// ============================================
// REPOSITORIO
// ============================================

export class WebRepository implements Repository {
  readonly mode = 'web' as const;

  readonly capabilities = {
    offline: false,
    sync: false,
    attachments: true,
  } as const;

  readonly vehicles = vehicleRepository;
  readonly persons = personRepository;
  readonly documents = documentRepository;
  readonly drivers = driverCourseRepository;
  readonly users = userRepository;
  readonly roles = roleRepository;
  readonly audit = auditRepository;
  readonly dashboard = dashboardRepository;
  readonly portal = portalRepository;
  readonly importExport = importExportRepository;
  readonly sync = syncRepository;

  isReady(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine;
  }
}

export const webRepository = new WebRepository();
