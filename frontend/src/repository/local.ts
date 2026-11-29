/**
 * `LocalRepository` — implementación offline-first.
 *
 * Se activa automáticamente cuando la app corre empaquetada (Tauri) y también
 * puede usarse en el navegador con `?offline=1` para pruebas.
 *
 * Estado actual (Fase 2):
 *  - **Lecturas**: red primero, caché como respaldo. Si no hay conexión, la
 *    última respuesta conocida sigue disponible.
 *  - **Escrituras**: requieren conexión. La cola (`outbox`) ya está
 *    implementada y expuesta en `sync`, pero todavía **no** se encola
 *    automáticamente: falta cerrar la política de conflictos (ver
 *    `docs/markdown/FASE-2-OFFLINE.md`).
 *
 * Cuando se decida la política, basta con cambiar los métodos de escritura
 * para que llamen a `enqueueOperation` en lugar de lanzar `RepositoryError`.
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
import { readWithFallback } from './offline/cache.ts';
import {
  enqueueOperation,
  flushOutbox,
  listPendingOperations,
  pruneSyncedOperations,
  summarizeOperations,
} from './offline/outbox.ts';

/** `true` si el navegador/WebView informa que no hay red. */
function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** Error homogéneo para escrituras intentadas sin conexión. */
function requireConnection(action: string): never {
  throw new RepositoryError(
    RepositoryErrorCode.OFFLINE,
    `Sin conexión: no se puede ${action}. Los cambios se podrán guardar cuando vuelva la red.`
  );
}

// ============================================
// VEHÍCULOS
// ============================================

const vehicleRepository: VehicleRepository = {
  list: async (query) => {
    const key = `vehicles:${JSON.stringify(query)}`;
    const { data } = await readWithFallback(key, () =>
      api.getVehicles({
        search: query.search,
        status: query.status,
        lifeStatus: query.lifeStatus,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        page: query.page,
        limit: query.limit,
      })
    );
    return data;
  },

  get: async (id) => {
    const key = `vehicle:${id}`;
    const { data } = await readWithFallback(key, () => api.getVehicleById(id));
    return data;
  },

  create: async (input) => {
    if (isOffline()) requireConnection('registrar un vehículo');
    return api.createVehicle(input);
  },

  update: async (id, input) => {
    if (isOffline()) requireConnection('actualizar el vehículo');
    return api.updateVehicle(id, input);
  },

  remove: async (id, confirmed = false) => {
    if (isOffline()) requireConnection('eliminar el vehículo');
    return api.deleteVehicle(id, confirmed);
  },

  retire: async (id, reason, withdrawalDate) => {
    if (isOffline()) requireConnection('retirar el vehículo');
    return api.retireVehicle(id, { reason, withdrawalDate });
  },

  reactivate: async (id) => {
    if (isOffline()) requireConnection('reactivar el vehículo');
    return api.reactivateVehicle(id);
  },

  changePadron: async (vehicleId, payload) => {
    if (isOffline()) requireConnection('cambiar el padrón');
    return api.changePadron(vehicleId, payload);
  },

  swapPadron: async (payload) => {
    if (isOffline()) requireConnection('intercambiar padrones');
    return api.swapPadron(payload);
  },

  history: async (vehicleId) => {
    const key = `vehicle-history:${vehicleId}`;
    const { data } = await readWithFallback(key, () =>
      api.getPadronHistory(vehicleId)
    );
    return data;
  },

  padronRequests: async () => {
    const { data } = await readWithFallback('padron-requests', () =>
      api.getPadronRequests()
    );
    return data;
  },
};

// ============================================
// PERSONAS
// ============================================

const personRepository: PersonRepository = {
  list: async (query) => {
    const key = `persons:${JSON.stringify(query ?? {})}`;
    const { data } = await readWithFallback(key, () => api.getPersons(query));
    return data;
  },

  get: async (id) => {
    const { data } = await readWithFallback(`person:${id}`, () => api.getPerson(id));
    return data;
  },

  create: async (input) => {
    if (isOffline()) requireConnection('registrar una persona');
    return api.createPerson(input);
  },

  update: async (id, input) => {
    if (isOffline()) requireConnection('actualizar la persona');
    return api.updatePerson(id, input);
  },
};

// ============================================
// DOCUMENTOS / VENCIMIENTOS
// ============================================

const documentRepository: DocumentRepository = {
  expirations: async (query) => {
    const key = `expirations:${JSON.stringify(query ?? {})}`;
    const { data } = await readWithFallback(key, () => api.getExpirations(query));
    return data;
  },

  urgent: async (limit) => {
    const key = 'expirations:urgent';
    const { data } = await readWithFallback(key, () => api.getExpirations());
    return data
      .filter((item) => item.isUrgent)
      .sort((a, b) => (a.daysRemaining ?? 0) - (b.daysRemaining ?? 0))
      .slice(0, limit);
  },
};

// ============================================
// CURSO VIAL
// ============================================

const driverCourseRepository: DriverCourseRepository = {
  list: async (query) => {
    const key = `drivers:${JSON.stringify(query ?? {})}`;
    const { data } = await readWithFallback(key, () =>
      api.getDriversWithCourses(query)
    );
    return data;
  },

  update: async (driverId, payload) => {
    if (isOffline()) requireConnection('actualizar el curso vial');
    return api.updateDriverCourse(driverId, payload);
  },
};

// ============================================
// USUARIOS Y ROLES
// ============================================

/**
 * Usuarios y roles no se cachean: son datos sensibles y cambian poco.
 * Sin conexión, la administración de cuentas queda deshabilitada.
 */
const userRepository: UserRepository = {
  list: async () => {
    if (isOffline()) requireConnection('listar usuarios');
    const users = await api.getUsers();
    return users as UserAccount[];
  },
  get: async (id) => {
    if (isOffline()) requireConnection('consultar el usuario');
    return api.getUser(id);
  },
  create: async (input) => {
    if (isOffline()) requireConnection('crear el usuario');
    return api.createUser(input);
  },
  update: async (id, input) => {
    if (isOffline()) requireConnection('actualizar el usuario');
    return api.updateUser(id, {
      name: input.name,
      email: input.email,
      role: input.role,
      password: input.password,
      assignedPadron: input.assignedPadron ?? null,
      isActive: input.isActive,
    });
  },
  remove: async (id) => {
    if (isOffline()) requireConnection('eliminar el usuario');
    return api.deleteUser(id);
  },
};

const roleRepository: RoleRepository = {
  list: async () => {
    if (isOffline()) requireConnection('listar roles');
    return api.getRoles();
  },
  create: async (input) => {
    if (isOffline()) requireConnection('crear el rol');
    return api.createRole(input);
  },
  update: async (id, input) => {
    if (isOffline()) requireConnection('actualizar el rol');
    return api.updateRole(id, input);
  },
  remove: async (id) => {
    if (isOffline()) requireConnection('eliminar el rol');
    return api.deleteRole(id);
  },
};

// ============================================
// AUDITORÍA Y PANEL
// ============================================

const auditRepository: AuditRepository = {
  list: async (query) => {
    const key = `audit:${JSON.stringify(query ?? {})}`;
    const { data } = await readWithFallback(key, () => api.getAuditLogs(query));
    return data;
  },
};

const dashboardRepository: DashboardRepository = {
  stats: async () => {
    const { data } = await readWithFallback('dashboard:stats', () =>
      api.getDashboardStats()
    );
    return data;
  },
};

// ============================================
// PORTAL
// ============================================

const portalRepository: PortalRepository = {
  posts: async (query) => {
    const key = `portal:posts:${JSON.stringify(query ?? {})}`;
    const { data } = await readWithFallback(key, () => api.getPortalPosts(query));
    return data;
  },
  createPost: async (input) => {
    if (isOffline()) requireConnection('publicar en el portal');
    return api.createPortalPost(input);
  },
  updatePost: async (id, input) => {
    if (isOffline()) requireConnection('editar la publicación');
    return api.updatePortalPost(id, input);
  },
  removePost: async (id) => {
    if (isOffline()) requireConnection('eliminar la publicación');
    return api.deletePortalPost(id);
  },
  events: async (query) => {
    const key = `portal:events:${JSON.stringify(query ?? {})}`;
    const { data } = await readWithFallback(key, () => api.getPortalEvents(query));
    return data;
  },
  createEvent: async (input) => {
    if (isOffline()) requireConnection('crear el evento');
    return api.createPortalEvent(input);
  },
  updateEvent: async (id, input) => {
    if (isOffline()) requireConnection('editar el evento');
    return api.updatePortalEvent(id, input);
  },
  removeEvent: async (id) => {
    if (isOffline()) requireConnection('eliminar el evento');
    return api.deletePortalEvent(id);
  },
};

// ============================================
// IMPORTACIÓN / EXPORTACIÓN
// ============================================

/**
 * Importar y exportar requiere el servidor: el parseo de Excel/PDF y el
 * respaldo se ejecutan en el backend para no duplicar reglas de negocio.
 */
const importExportRepository: ImportExportRepository = {
  previewExcel: async (fileBase64, fileName) => {
    if (isOffline()) requireConnection('analizar el archivo Excel');
    return api.previewExcel(fileBase64, fileName);
  },
  confirmImport: async (rows) => {
    if (isOffline()) requireConnection('confirmar la importación');
    return api.confirmImport(rows);
  },
};

// ============================================
// SINCRONIZACIÓN
// ============================================

const syncRepository: SyncRepository = {
  enqueue: (input) => enqueueOperation(input),
  pending: (limit) => listPendingOperations(limit),
  summary: () => summarizeOperations(),
  flush: () => flushOutbox(),
  prune: (days) => pruneSyncedOperations(days),
};

// ============================================
// REPOSITORIO
// ============================================

export class LocalRepository implements Repository {
  readonly mode = 'local' as const;

  readonly capabilities = {
    offline: true,
    sync: true,
    attachments: false,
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
    return typeof window !== 'undefined';
  }
}

export const localRepository = new LocalRepository();
