/**
 * Contrato de la capa de repositorio.
 *
 * Es el "puerto" que deben implementar las dos variantes:
 *
 *  - `WebRepository`   → habla con Express/PostgreSQL vía `api/client.ts`.
 *  - `LocalRepository` → habla con SQLite en el dispositivo (Tauri) y encola
 *                        los cambios en `outbox` para sincronizarlos después.
 *
 * La UI nunca importa `api/client.ts` ni `invoke` directamente: pide el
 * repositorio con `getRepository()`. Así el mismo componente funciona
 * conectado y desconectado.
 *
 * Importante: los tipos de dominio vienen de `frontend/src/types/index.ts`.
 * No se redefinen aquí para evitar que el contrato se desincronice del modelo
 * real que ya usan las vistas.
 */

import type {
  AuditLogItem,
  DashboardStats,
  DocumentEvaluation,
  Driver,
  DriverLicense,
  ExpirationItem,
  ImportPreviewResult,
  Insurance,
  Owner,
  PadronChangeRequestItem,
  Person,
  PortalEvent,
  PortalPost,
  RoadSafetyCourse,
  TechnicalInspection,
  UserAccount,
  Vehicle,
  VehicleLifeStatus,
  VehiclePadronHistoryItem,
} from '../types/index.ts';
import type {
  EnqueueOperationInput,
  PaginatedResult,
  PaginationParams,
  RepositoryCapabilities,
  SyncOperation,
  SyncSummary,
} from './types.ts';

// ============================================
// VEHÍCULOS
// ============================================

/** Filtro documental de la tabla de padrón. */
export type VehicleDocumentFilter =
  | 'all'
  | 'vigente'
  | 'proximo'
  | 'vencido'
  | 'revision';

/** Filtro por situación de la unidad; `ALL` desactiva el filtro. */
export type VehicleLifeFilter = 'ALL' | VehicleLifeStatus;

export interface VehicleQuery extends PaginationParams {
  search?: string;
  /** Estado documental (vigente, próximo, vencido, revisión). */
  status?: VehicleDocumentFilter;
  /** Situación de la unidad: ACTIVO, INACTIVO, RETIRADO o ALL. */
  lifeStatus?: VehicleLifeFilter;
}

/**
 * Página de vehículos.
 *
 * Se mantiene la forma `{ vehicles, total, ... }` porque es la que devuelve
 * `GET /api/vehicles` y la que ya consumen las vistas. Cambiarla obligaría a
 * tocar `PadronView`, `DashboardView`, exportadores, etc.
 */
export interface VehiclePage {
  vehicles: Vehicle[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface VehicleCreatePayload {
  padronNumber: string;
  plate: string;
  brand: string;
  modelYear: number;
  engineNumber?: string | null;
  owners: Owner[];
  driver?: Driver | null;
  insurance?: Insurance | null;
  technicalInspection?: TechnicalInspection | null;
  roadSafetyCourse?: RoadSafetyCourse | null;
  driverLicense?: DriverLicense | null;
}

export type VehicleUpdatePayload = Partial<VehicleCreatePayload>;

export interface PadronChangePayload {
  newPadron: string;
  reason: string;
  authorizationReference?: string;
  authorizedBy?: string;
  effectiveDate?: string;
}

export interface PadronSwapPayload {
  vehicleAId: number;
  vehicleBId: number;
  reason: string;
  authorizationReference: string;
  authorizedBy: string;
  effectiveDate?: string;
}

export interface PadronChangeResult {
  success: boolean;
  vehicleId: number;
  oldPadron: string;
  newPadron: string;
}

export interface PadronSwapResult {
  success: boolean;
  vehicleA: { id: number; oldPadron: string; newPadron: string; plate: string };
  vehicleB: { id: number; oldPadron: string; newPadron: string; plate: string };
}

export interface VehicleRepository {
  list(query: VehicleQuery): Promise<VehiclePage>;
  get(id: number): Promise<Vehicle>;
  create(input: VehicleCreatePayload): Promise<Vehicle>;
  update(id: number, input: VehicleUpdatePayload): Promise<Vehicle>;
  remove(id: number, confirmed?: boolean): Promise<{ success: boolean; padronNumber: string }>;
  retire(id: number, reason: string, withdrawalDate?: string): Promise<Vehicle>;
  reactivate(id: number): Promise<Vehicle>;
  changePadron(vehicleId: number, payload: PadronChangePayload): Promise<PadronChangeResult>;
  swapPadron(payload: PadronSwapPayload): Promise<PadronSwapResult>;
  history(vehicleId: number): Promise<VehiclePadronHistoryItem[]>;
  padronRequests(): Promise<PadronChangeRequestItem[]>;
}

// ============================================
// PERSONAS
// ============================================

export interface PersonQuery {
  search?: string;
  status?: 'ACTIVO' | 'INACTIVO';
}

export interface PersonRepository {
  list(query?: PersonQuery): Promise<Person[]>;
  get(id: number): Promise<Person>;
  create(input: Partial<Person>): Promise<Person>;
  update(id: number, input: Partial<Person>): Promise<Person>;
}

// ============================================
// DOCUMENTOS / VENCIMIENTOS
// ============================================

export interface ExpirationQuery {
  timeframe?: string;
  docType?: string;
  search?: string;
}

export interface DocumentRepository {
  /** Vencimientos con su evaluación (vigente / próximo / vencido). */
  expirations(query?: ExpirationQuery): Promise<ExpirationItem[]>;
  /** Documentos ordenados por urgencia; usado por el panel de alertas. */
  urgent(limit: number): Promise<ExpirationItem[]>;
}

export interface DocumentEvaluationLookup {
  insurance: DocumentEvaluation;
  technicalInspection: DocumentEvaluation;
  roadSafetyCourse: DocumentEvaluation;
  driverLicense: DocumentEvaluation;
}

// ============================================
// CURSO VIAL
// ============================================

export interface DriverCourseQuery {
  search?: string;
  courseStatus?: string;
}

export interface DriverCourseRepository {
  list(query?: DriverCourseQuery): Promise<any[]>;
  update(
    driverId: number,
    data: {
      vehicleId?: number;
      certificateNumber?: string;
      issueDate?: string;
      expirationDate?: string;
    }
  ): Promise<any>;
}

// ============================================
// USUARIOS Y ROLES
// ============================================

export interface UserRepository {
  list(): Promise<UserAccount[]>;
  get(id: number): Promise<UserAccount>;
  create(input: {
    name: string;
    email: string;
    role: string;
    password?: string;
    assignedPadron?: string;
    isActive?: boolean;
  }): Promise<UserAccount>;
  update(id: number, input: Partial<UserAccount> & { password?: string }): Promise<UserAccount>;
  remove(id: number): Promise<{ success: boolean }>;
}

export interface RoleRepository {
  list(): Promise<any[]>;
  create(input: {
    id: string;
    name: string;
    description: string;
    badgeColor: string;
    permissions: Record<string, string>;
  }): Promise<any>;
  update(
    id: string,
    input: {
      name?: string;
      description?: string;
      badgeColor?: string;
      permissions?: Record<string, string>;
    }
  ): Promise<any>;
  remove(id: string): Promise<any>;
}

// ============================================
// AUDITORÍA Y PANEL
// ============================================

export interface AuditQuery {
  padron?: string;
  entity?: string;
  limit?: number;
  offset?: number;
}

export interface AuditRepository {
  list(query?: AuditQuery): Promise<AuditLogItem[]>;
}

export interface DashboardRepository {
  stats(): Promise<DashboardStats>;
}

// ============================================
// PORTAL
// ============================================

export interface PortalRepository {
  posts(query?: { all?: boolean }): Promise<PortalPost[]>;
  createPost(input: Partial<PortalPost>): Promise<PortalPost>;
  updatePost(id: number, input: Partial<PortalPost>): Promise<PortalPost>;
  removePost(id: number): Promise<{ success: boolean; id: number }>;
  events(query?: { all?: boolean }): Promise<PortalEvent[]>;
  createEvent(input: Partial<PortalEvent>): Promise<PortalEvent>;
  updateEvent(id: number, input: Partial<PortalEvent>): Promise<PortalEvent>;
  removeEvent(id: number): Promise<{ success: boolean; id: number }>;
}

// ============================================
// IMPORTACIÓN / EXPORTACIÓN
// ============================================

export interface ImportConfirmationResult {
  success: boolean;
  importedCount: number;
  updatedCount: number;
  reviewCount: number;
  skippedCount: number;
}

export interface ImportExportRepository {
  previewExcel(fileBase64: string, fileName?: string): Promise<ImportPreviewResult>;
  confirmImport(rows: unknown[]): Promise<ImportConfirmationResult>;
}

// ============================================
// SINCRONIZACIÓN
// ============================================

export interface SyncRepository {
  /** Encola una operación local para enviarla al servidor. */
  enqueue(input: EnqueueOperationInput): Promise<SyncOperation>;
  /** Operaciones pendientes o fallidas, en orden de creación. */
  pending(limit?: number): Promise<SyncOperation[]>;
  summary(): Promise<SyncSummary>;
  /** Intenta vaciar la cola ahora mismo. Devuelve el resumen posterior. */
  flush(): Promise<SyncSummary>;
  /** Descarta las operaciones ya sincronizadas más antiguas que N días. */
  prune(syncedOlderThanDays: number): Promise<number>;
}

// ============================================
// REPOSITORIO AGREGADO
// ============================================

export interface Repository {
  readonly mode: 'web' | 'local';
  readonly capabilities: RepositoryCapabilities;

  vehicles: VehicleRepository;
  persons: PersonRepository;
  documents: DocumentRepository;
  drivers: DriverCourseRepository;
  users: UserRepository;
  roles: RoleRepository;
  audit: AuditRepository;
  dashboard: DashboardRepository;
  portal: PortalRepository;
  importExport: ImportExportRepository;
  sync: SyncRepository;

  /** Comprueba que el repositorio puede atender peticiones. */
  isReady(): boolean;
}

export type { PaginatedResult, PaginationParams, SyncOperation, SyncSummary };
