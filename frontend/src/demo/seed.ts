/**
 * Datos sintéticos del MODO DEMO.
 *
 * Todo lo que hay aquí es ficticio: nombres, DNIs, placas, teléfonos y fechas
 * se generaron para el portafolio y no provienen de ninguna asociación real.
 * Las fechas de vencimientos se calculan respecto al día de hoy para que la
 * demostración siempre muestre documentos vigentes, próximos y vencidos.
 */

import type {
  OperatorAttachmentType,
  PortalEvent,
  PortalPost,
} from '../types/index.ts';
import { OFFICIAL_ROUTES } from '../utils/vehicle-routes.ts';
import {
  DEFAULT_USER_ACCOUNTS,
  ROLE_DEFINITIONS,
  SYSTEM_MODULES_CONFIG,
} from '../../../shared/roles.ts';

// ---------------------------------------------------------------------------
// Utilidades de fechas
// ---------------------------------------------------------------------------

/** Fecha `YYYY-MM-DD` desplazada `days` días respecto a hoy (UTC). */
export function demoTodate(days = 0): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Instante ISO desplazado `minutes` minutos respecto a ahora. */
export function demoIso(minutesAgo = 0): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

/** Lunes (YYYY-MM-DD) de la semana que contiene la fecha indicada. */
export function getWeekStart(date = new Date()): string {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setUTCDate(copy.getUTCDate() + diff);
  return copy.toISOString().slice(0, 10);
}

/** Suma semanas a un lunes `YYYY-MM-DD`. */
export function addWeeks(weekStart: string, weeks: number): string {
  const date = new Date(`${weekStart}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + weeks * 7);
  return date.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Tipos internos del almacén en memoria
// ---------------------------------------------------------------------------

export interface DemoUserRecord {
  id: number;
  uid: string;
  email: string;
  name: string;
  password: string | null;
  role: string;
  assignedPadron: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  /** `password` para cuentas locales; `google` para cuentas creadas vía Google. */
  authProvider: 'password' | 'google';
  googleSub?: string | null;
}

export interface DemoPersonRecord {
  id: number;
  dni: string;
  fullName: string;
  address: string | null;
  phone: string | null;
  status: 'ACTIVO' | 'INACTIVO';
  withdrawalDate: string | null;
  withdrawalReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DemoOwnerRecord {
  personId: number;
  isPrimary: boolean;
  isCurrent: boolean;
  validFrom: string | null;
  validUntil: string | null;
  notes: string | null;
}

export interface DemoDriverRecord {
  personId: number;
  isCurrent: boolean;
  validFrom: string | null;
  validUntil: string | null;
  notes: string | null;
}

export interface DemoInsuranceRecord {
  id: number;
  entityName: string;
  policyNumber: string | null;
  issueDate: string | null;
  expirationDate: string | null;
  isCurrent: boolean;
}

export interface DemoInspectionRecord {
  id: number;
  centerName: string | null;
  certificateNumber: string | null;
  issueDate: string | null;
  expirationDate: string | null;
  isCurrent: boolean;
}

export interface DemoCourseRecord {
  id: number;
  certificateNumber: string | null;
  issueDate: string | null;
  expirationDate: string | null;
  isCurrent: boolean;
}

export interface DemoLicenseRecord {
  id: number;
  licenseNumber: string | null;
  originAuthority: string | null;
  category: string | null;
  issueDate: string | null;
  expirationDate: string | null;
  isCurrent: boolean;
}

export interface DemoVehicleRecord {
  id: number;
  padronNumber: string;
  plate: string;
  brand: string;
  modelYear: number;
  engineNumber: string | null;
  routeId: number | null;
  status: 'ACTIVO' | 'INACTIVO' | 'RETIRADO';
  withdrawalDate: string | null;
  withdrawalReason: string | null;
  withdrawalUserName: string | null;
  requiresReview: boolean;
  reviewNotes: string | null;
  importSource: string | null;
  importBatchId: string | null;
  importNotes: string | null;
  createdAt: string;
  updatedAt: string;
  owners: DemoOwnerRecord[];
  drivers: DemoDriverRecord[];
  insurances: DemoInsuranceRecord[];
  inspections: DemoInspectionRecord[];
  courses: DemoCourseRecord[];
  licenses: DemoLicenseRecord[];
}

export interface DemoPadronHistoryRecord {
  id: number;
  vehicleId: number;
  previousPadron: string;
  newPadron: string;
  changeType: 'INITIAL_ASSIGNMENT' | 'CHANGE' | 'SWAP' | 'RELEASE' | 'REASSIGNMENT';
  relatedVehicleId: number | null;
  reason: string | null;
  authorizationReference: string | null;
  authorizedBy: string | null;
  changedByUserId: string | null;
  changedByUserName: string | null;
  effectiveDate: string | null;
  createdAt: string;
}

export interface DemoPadronRequestRecord {
  id: number;
  sourceVehicleId: number;
  sourceVehiclePadron: string;
  sourceVehiclePlate: string;
  targetVehicleId: number | null;
  targetVehiclePadron: string | null;
  targetVehiclePlate: string | null;
  requestedPadron: string;
  requestType: 'CHANGE' | 'SWAP';
  status: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' | 'EJECUTADA';
  reason: string;
  requestedByName: string;
  requestedByEmail: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface DemoAuditRecord {
  id: number;
  vehicleId: number | null;
  padronNumber: string | null;
  entity: string;
  entityId: string | null;
  action: string;
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
  reason: string | null;
  ipAddress: string | null;
  userEmail: string;
  userName: string | null;
  createdAt: string;
}

export interface DemoAttachmentRecord {
  id: number;
  vehicleId: number;
  type: OperatorAttachmentType;
  label: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  uploadedByName: string;
  uploadedByUid: string;
  createdAt: string;
  clientOperationId: string | null;
}

export interface DemoRouteRecord {
  id: number;
  code: string;
  name: string;
  shortName: string;
  sector: string;
  color: string;
  badgeBg: string;
  resolution: string;
  description: string;
  distanceKm: number;
  avgDurationMinutes: number;
  frequencyMinutes: string;
  schedule: string;
  quotaUnits: number;
  coordinates: [number, number][];
  geofence: [number, number][];
  stops: (typeof OFFICIAL_ROUTES)[number]['stops'];
  isActive: boolean;
}

export interface DemoRouteGroupRecord {
  id: number;
  name: string;
  color: string;
  notes: string | null;
  isActive: boolean;
}

export interface DemoRouteMemberRecord {
  groupId: number;
  personId: number;
  isLeader: boolean;
}

export interface DemoRouteRotationRecord {
  id: number;
  routeId: number;
  groupId: number;
  weekStart: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  requiredConductors: number;
  notes: string | null;
}

export interface DemoRoleRecord {
  id: string;
  name: string;
  description: string;
  badgeColor: string;
  isSystem: boolean;
  permissions: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface DemoBackupMeta {
  timestamp: string;
  user: string;
  action: string;
  details: string;
}

/** Estado completo del backend sintético. Vive solo en memoria. */
export interface DemoState {
  currentUid: string | null;
  users: DemoUserRecord[];
  persons: DemoPersonRecord[];
  vehicles: DemoVehicleRecord[];
  padronHistory: DemoPadronHistoryRecord[];
  padronRequests: DemoPadronRequestRecord[];
  auditLogs: DemoAuditRecord[];
  attachments: DemoAttachmentRecord[];
  roles: DemoRoleRecord[];
  routes: DemoRouteRecord[];
  routeGroups: DemoRouteGroupRecord[];
  routeMembers: DemoRouteMemberRecord[];
  routeRotations: DemoRouteRotationRecord[];
  portalPosts: PortalPost[];
  portalEvents: PortalEvent[];
  backupLast: DemoBackupMeta | null;
}

// ---------------------------------------------------------------------------
// Secuencias
// ---------------------------------------------------------------------------

interface Sequences {
  userId: number;
  personId: number;
  vehicleId: number;
  insuranceId: number;
  inspectionId: number;
  courseId: number;
  licenseId: number;
  historyId: number;
  requestId: number;
  auditId: number;
  attachmentId: number;
  routeId: number;
  groupId: number;
  rotationId: number;
  postId: number;
  eventId: number;
}

// ---------------------------------------------------------------------------
// Personas sintéticas
// ---------------------------------------------------------------------------

const PEOPLE: Array<[string, string, string | null, string]> = [
  ['40112233', 'ROJAS QUISPE MARÍA ELENA', '987654301', 'Av. Los Álamos 120, Lima'],
  ['41223344', 'CONDORI MAMANI LUIS ALBERTO', '987654302', 'Jr. Progreso 245, Lima'],
  ['42334455', 'VARGAS SALAZAR ROSA ISABEL', '987654303', 'Av. Central 338, Lima'],
  ['43445566', 'HUAMÁN CASTILLO JORGE LUIS', '987654304', 'Calle Nueva 156, Lima'],
  ['44556677', 'TORRES MEZA CARLOS ANDRÉS', '987654305', 'Av. Industrial 412, Lima'],
  ['45667788', 'SÁNCHEZ PAREDES JULIA PATRICIA', '987654306', 'Jr. Unión 219, Lima'],
  ['46778899', 'FLORES QUISPE MIGUEL ÁNGEL', '987654307', 'Av. Perú 507, Lima'],
  ['47889900', 'MENDOZA RÍOS DANIELA SOFÍA', null, 'Calle Las Flores 88, Lima'],
  ['48990011', 'GARCÍA VILCHEZ PEDRO PABLO', '987654309', 'Av. Grau 640, Lima'],
  ['49001122', 'CHÁVEZ LOZANO ANDREA CAROLINA', '987654310', 'Jr. Ayacucho 131, Lima'],
  ['40112345', 'RAMÍREZ ZEA VÍCTOR HUGO', '987654311', 'Av. España 720, Lima'],
  ['41223456', 'CASTILLO NÚÑEZ ELENA MARISOL', '987654312', 'Calle Comercio 47, Lima'],
  ['42334567', 'APAZA CUTIPA RONALD', '987654313', 'Av. Túpac Amaru 980, Lima'],
  ['43445678', 'DÍAZ BENITES GLORIA ESTHER', '987654314', 'Jr. Cusco 264, Lima'],
  ['44556789', 'SOTO AGUILAR FRANCISCO JAVIER', '987654315', 'Av. Brasil 1130, Lima'],
  ['45667890', 'PAREDES VEGA LILIANA KARINA', '987654316', 'Calle San Martín 305, Lima'],
];

function createPersons(seq: Sequences): DemoPersonRecord[] {
  return PEOPLE.map(([dni, fullName, phone, address], index) => {
    const id = ++seq.personId;
    return {
      id,
      dni,
      fullName,
      address,
      // El índice 8 no tiene teléfono para mostrar el estado «sin teléfono»
      // en el directorio de contactos.
      phone: phone || null,
      status: 'ACTIVO' as const,
      withdrawalDate: null,
      withdrawalReason: null,
      createdAt: demoIso((400 - index) * 24 * 60),
      updatedAt: demoIso((120 - index) * 24 * 60),
    };
  });
}

// ---------------------------------------------------------------------------
// Vehículos sintéticos
// ---------------------------------------------------------------------------

interface VehicleSeedInput {
  padron: string;
  plate: string;
  brand: string;
  modelYear: number;
  engine: string;
  ownerIds: number[];
  driverId: number;
  /** Días respecto a hoy para la expiración; 0 = sin documento. */
  insuranceExp: number;
  inspectionExp: number;
  courseExp: number;
  licenseExp: number;
  routeId: number | null;
  status?: 'ACTIVO' | 'INACTIVO' | 'RETIRADO';
  requiresReview?: boolean;
}

const VEHICLE_SEEDS: VehicleSeedInput[] = [
  { padron: 'PAD-001', plate: 'B1K-201', brand: 'BAJAJ RE', modelYear: 2022, engine: 'BZ2201001', ownerIds: [1], driverId: 4, insuranceExp: 210, inspectionExp: 160, courseExp: 320, licenseExp: 240, routeId: 1 },
  { padron: 'PAD-002', plate: 'B1K-202', brand: 'TVS KING', modelYear: 2023, engine: 'TV3302002', ownerIds: [2], driverId: 5, insuranceExp: 45, inspectionExp: 90, courseExp: 200, licenseExp: 180, routeId: 1 },
  { padron: 'PAD-003', plate: 'B1K-203', brand: 'PIAGGIO APE', modelYear: 2021, engine: 'PG4403003', ownerIds: [3], driverId: 7, insuranceExp: -18, inspectionExp: 120, courseExp: 150, licenseExp: 110, routeId: 1 },
  { padron: 'PAD-004', plate: 'B1K-204', brand: 'BAJAJ RE', modelYear: 2024, engine: 'BZ2204004', ownerIds: [4], driverId: 4, insuranceExp: 300, inspectionExp: 280, courseExp: 12, licenseExp: 260, routeId: 2 },
  { padron: 'PAD-005', plate: 'B1K-205', brand: 'TVS KING', modelYear: 2022, engine: 'TV3305005', ownerIds: [5, 6], driverId: 8, insuranceExp: 25, inspectionExp: 30, courseExp: 26, licenseExp: 15, routeId: 2 },
  { padron: 'PAD-006', plate: 'B1K-206', brand: 'TERYT 800', modelYear: 2020, engine: 'TR5506006', ownerIds: [6], driverId: 9, insuranceExp: 140, inspectionExp: -9, courseExp: -25, licenseExp: 75, routeId: 2 },
  { padron: 'PAD-007', plate: 'B1K-207', brand: 'BAJAJ RE', modelYear: 2023, engine: 'BZ2207007', ownerIds: [8], driverId: 10, insuranceExp: 190, inspectionExp: 175, courseExp: 240, licenseExp: 210, routeId: 3 },
  { padron: 'PAD-008', plate: 'B1K-208', brand: 'TVS KING', modelYear: 2021, engine: 'TV3308008', ownerIds: [8, 10], driverId: 11, insuranceExp: 0, inspectionExp: 60, courseExp: 95, licenseExp: 130, routeId: 3 },
  { padron: 'PAD-009', plate: 'B1K-209', brand: 'PIAGGIO APE', modelYear: 2020, engine: 'PG4409009', ownerIds: [12], driverId: 13, insuranceExp: 85, inspectionExp: 40, courseExp: -40, licenseExp: 55, routeId: 3 },
  { padron: 'PAD-010', plate: 'B1K-210', brand: 'BAJAJ RE', modelYear: 2024, engine: 'BZ2210010', ownerIds: [14], driverId: 15, insuranceExp: 330, inspectionExp: 300, courseExp: 290, licenseExp: 310, routeId: 1, requiresReview: true },
  { padron: 'PAD-011', plate: 'B1K-211', brand: 'TVS KING', modelYear: 2022, engine: 'TV3311011', ownerIds: [15], driverId: 16, insuranceExp: 18, inspectionExp: 250, courseExp: 220, licenseExp: 195, routeId: 2 },
  { padron: 'PAD-012', plate: 'B1K-212', brand: 'TERYT 800', modelYear: 2021, engine: 'TR5512012', ownerIds: [1], driverId: 5, insuranceExp: 60, inspectionExp: 5, courseExp: 35, licenseExp: 20, routeId: 3 },
  { padron: 'PAD-013', plate: 'B1K-213', brand: 'BAJAJ RE', modelYear: 2023, engine: 'BZ2213013', ownerIds: [2], driverId: 7, insuranceExp: 220, inspectionExp: 190, courseExp: 170, licenseExp: 160, routeId: 1 },
  { padron: 'PAD-014', plate: 'B1K-214', brand: 'PIAGGIO APE', modelYear: 2022, engine: 'PG4414014', ownerIds: [3], driverId: 9, insuranceExp: -35, inspectionExp: -12, courseExp: 60, licenseExp: -5, routeId: 2 },
  { padron: 'PAD-015', plate: 'B1K-215', brand: 'TVS KING', modelYear: 2024, engine: 'TV3315015', ownerIds: [6], driverId: 10, insuranceExp: 280, inspectionExp: 260, courseExp: 28, licenseExp: 230, routeId: 3 },
  { padron: 'PAD-016', plate: 'B1K-216', brand: 'BAJAJ RE', modelYear: 2019, engine: 'BZ2216016', ownerIds: [12], driverId: 13, insuranceExp: 90, inspectionExp: 80, courseExp: 70, licenseExp: 100, routeId: 4, status: 'RETIRADO' },
  { padron: 'PAD-017', plate: 'B1K-217', brand: 'TERYT 800', modelYear: 2018, engine: 'TR5517017', ownerIds: [14], driverId: 11, insuranceExp: 50, inspectionExp: 45, courseExp: 40, licenseExp: 35, routeId: 5, status: 'RETIRADO' },
  { padron: 'PAD-018', plate: 'B1K-218', brand: 'TVS KING', modelYear: 2023, engine: 'TV3318018', ownerIds: [15], driverId: 16, insuranceExp: 150, inspectionExp: 130, courseExp: 110, licenseExp: 120, routeId: null, status: 'INACTIVO' },
];

function createVehicles(seq: Sequences): DemoVehicleRecord[] {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  return VEHICLE_SEEDS.map((seed, index) => {
    const id = ++seq.vehicleId;
    const createdAt = demoIso((260 - index * 6) * 24 * 60);
    const validFrom = demoTodate(-250 + index * 4);
    const retired = seed.status === 'RETIRADO';
    const inactive = seed.status === 'INACTIVO';

    const makeDates = (offsetDays: number) => {
      if (offsetDays === 0) return { issue: null, expiration: null };
      const exp = new Date(today);
      exp.setUTCDate(exp.getUTCDate() + offsetDays);
      const issue = new Date(exp);
      issue.setUTCDate(issue.getUTCDate() - 365);
      return { issue: issue.toISOString().slice(0, 10), expiration: exp.toISOString().slice(0, 10) };
    };

    const insuranceDates = makeDates(seed.insuranceExp);
    const inspectionDates = makeDates(seed.inspectionExp);
    const courseDates = makeDates(seed.courseExp);
    const licenseDates = makeDates(seed.licenseExp);

    return {
      id,
      padronNumber: seed.padron,
      plate: seed.plate,
      brand: seed.brand,
      modelYear: seed.modelYear,
      engineNumber: seed.engine,
      routeId: seed.routeId,
      status: seed.status ?? 'ACTIVO',
      withdrawalDate: retired || inactive ? demoTodate(-30 - index) : null,
      withdrawalReason: retired
        ? 'Baja por acuerdo de asamblea (unidad fuera de servicio)'
        : inactive
        ? 'Unidad inactiva temporalmente por mantenimiento mayor'
        : null,
      withdrawalUserName: retired || inactive ? 'Carlos Mendoza (Administrador)' : null,
      requiresReview: Boolean(seed.requiresReview),
      reviewNotes: seed.requiresReview
        ? 'Pendiente verificar número de motor con la tarjeta de identificación vehicular.'
        : null,
      importSource: index % 5 === 0 ? 'Importación Excel (demostración)' : null,
      importBatchId: index % 5 === 0 ? 'BATCH-DEMO-001' : null,
      importNotes: index % 5 === 0 ? 'Registro incorporado en lote de prueba.' : null,
      createdAt,
      updatedAt: demoIso((40 - index) * 60),
      owners: seed.ownerIds.map((personId, ownerIndex) => ({
        personId,
        isPrimary: ownerIndex === 0,
        isCurrent: true,
        validFrom,
        validUntil: null,
        notes: null,
      })),
      drivers: [
        {
          personId: seed.driverId,
          isCurrent: true,
          validFrom,
          validUntil: null,
          notes: null,
        },
      ],
      insurances: seed.insuranceExp === 0
        ? []
        : [
            {
              id: ++seq.insuranceId,
              entityName: 'AFOCAT REGIONAL DEMO',
              policyNumber: `POL-${String(id).padStart(4, '0')}`,
              issueDate: insuranceDates.issue,
              expirationDate: insuranceDates.expiration,
              isCurrent: true,
            },
          ],
      inspections: seed.inspectionExp === 0
        ? []
        : [
            {
              id: ++seq.inspectionId,
              centerName: 'CITV SAN MARTÍN (DEMO)',
              certificateNumber: `CRT-${String(id).padStart(4, '0')}`,
              issueDate: inspectionDates.issue,
              expirationDate: inspectionDates.expiration,
              isCurrent: true,
            },
          ],
      courses: seed.courseExp === 0
        ? []
        : [
            {
              id: ++seq.courseId,
              certificateNumber: `CV-${new Date().getUTCFullYear()}-${String(id).padStart(3, '0')}`,
              issueDate: courseDates.issue,
              expirationDate: courseDates.expiration,
              isCurrent: true,
            },
          ],
      licenses: seed.licenseExp === 0
        ? []
        : [
            {
              id: ++seq.licenseId,
              licenseNumber: `L${String(id).padStart(6, '0')}`,
              originAuthority: 'GGTT Lima (demo)',
              category: 'B-II-C',
              issueDate: licenseDates.issue,
              expirationDate: licenseDates.expiration,
              isCurrent: true,
            },
          ],
    };
  });
}

// ---------------------------------------------------------------------------
// Historial de padrón, solicitudes y auditoría
// ---------------------------------------------------------------------------

function createPadronHistory(seq: Sequences): DemoPadronHistoryRecord[] {
  const records: DemoPadronHistoryRecord[] = [];
  VEHICLE_SEEDS.forEach((vehicle, vehicleIndex) => {
    const record: DemoPadronHistoryRecord = {
      id: ++seq.historyId,
      vehicleId: vehicleIndex + 1,
      previousPadron: 'SIN PADRÓN',
      newPadron: vehicle.padron,
      changeType: 'INITIAL_ASSIGNMENT',
      relatedVehicleId: null,
      reason: 'Asignación inicial del padrón',
      authorizationReference: 'R.D. 045-2024-MTC (demo)',
      authorizedBy: 'Asamblea General (demo)',
      changedByUserId: 'admin-dev-01',
      changedByUserName: 'Carlos Mendoza (Administrador)',
      effectiveDate: demoTodate(-240),
      createdAt: demoIso(240 * 24 * 60),
    };
    records.push(record);
  });

  // Reasignación reciente para mostrar el historial en el dashboard.
  records.push({
    id: ++seq.historyId,
    vehicleId: 9,
    previousPadron: 'PAD-024',
    newPadron: 'PAD-009',
    changeType: 'REASSIGNMENT',
    relatedVehicleId: null,
    reason: 'Reasignación de padrón por acuerdo de asamblea (demo)',
    authorizationReference: 'Acta 015-2026 (demo)',
    authorizedBy: 'Consejo Directivo (demo)',
    changedByUserId: 'admin-dev-01',
    changedByUserName: 'Carlos Mendoza (Administrador)',
    effectiveDate: demoTodate(-9),
    createdAt: demoIso(9 * 24 * 60),
  });

  // Intercambio reciente entre dos unidades.
  records.push({
    id: ++seq.historyId,
    vehicleId: 12,
    previousPadron: 'PAD-019',
    newPadron: 'PAD-012',
    changeType: 'SWAP',
    relatedVehicleId: 13,
    reason: 'Intercambio voluntario entre asociados (demo)',
    authorizationReference: 'Acta 016-2026 (demo)',
    authorizedBy: 'Consejo Directivo (demo)',
    changedByUserId: 'admin-dev-01',
    changedByUserName: 'Carlos Mendoza (Administrador)',
    effectiveDate: demoTodate(-3),
    createdAt: demoIso(3 * 24 * 60),
  });
  records.push({
    id: ++seq.historyId,
    vehicleId: 13,
    previousPadron: 'PAD-012',
    newPadron: 'PAD-019',
    changeType: 'SWAP',
    relatedVehicleId: 12,
    reason: 'Intercambio voluntario entre asociados (demo)',
    authorizationReference: 'Acta 016-2026 (demo)',
    authorizedBy: 'Consejo Directivo (demo)',
    changedByUserId: 'admin-dev-01',
    changedByUserName: 'Carlos Mendoza (Administrador)',
    effectiveDate: demoTodate(-3),
    createdAt: demoIso(3 * 24 * 60 - 1),
  });

  return records;
}

function createAuditLogs(seq: Sequences): DemoAuditRecord[] {
  const logs: Array<Omit<DemoAuditRecord, 'id'>> = [
    {
      vehicleId: 9,
      padronNumber: 'PAD-009',
      entity: 'PADRON',
      entityId: '9',
      action: 'CHANGE',
      fieldName: 'Número de padrón',
      oldValue: 'PAD-024',
      newValue: 'PAD-009',
      reason: 'Reasignación de padrón por acuerdo de asamblea (demo)',
      ipAddress: '127.0.0.1',
      userEmail: 'admin@transporte.pe',
      userName: 'Carlos Mendoza (Administrador)',
      createdAt: demoIso(9 * 24 * 60),
    },
    {
      vehicleId: 12,
      padronNumber: 'PAD-012',
      entity: 'PADRON',
      entityId: '12',
      action: 'SWAP',
      fieldName: 'Número de padrón',
      oldValue: 'PAD-019',
      newValue: 'PAD-012',
      reason: 'Intercambio voluntario entre asociados (demo)',
      ipAddress: '127.0.0.1',
      userEmail: 'admin@transporte.pe',
      userName: 'Carlos Mendoza (Administrador)',
      createdAt: demoIso(3 * 24 * 60),
    },
    {
      vehicleId: 13,
      padronNumber: 'PAD-019',
      entity: 'PADRON',
      entityId: '13',
      action: 'SWAP',
      fieldName: 'Número de padrón',
      oldValue: 'PAD-012',
      newValue: 'PAD-019',
      reason: 'Intercambio voluntario entre asociados (demo)',
      ipAddress: '127.0.0.1',
      userEmail: 'admin@transporte.pe',
      userName: 'Carlos Mendoza (Administrador)',
      createdAt: demoIso(3 * 24 * 60 - 1),
    },
    {
      vehicleId: 16,
      padronNumber: 'PAD-016',
      entity: 'VEHICLE',
      entityId: '16',
      action: 'RETIRE',
      fieldName: 'Estado de la unidad',
      oldValue: 'ACTIVO',
      newValue: 'RETIRADO',
      reason: 'Baja por acuerdo de asamblea (unidad fuera de servicio)',
      ipAddress: '127.0.0.1',
      userEmail: 'gerencia@transporte.pe',
      userName: 'Lucía Torres (Gerente General)',
      createdAt: demoIso(30 * 24 * 60),
    },
    {
      vehicleId: 4,
      padronNumber: 'PAD-004',
      entity: 'DOCUMENT',
      entityId: '4',
      action: 'UPDATE',
      fieldName: 'CURSO_VIAL',
      oldValue: 'Certificado anterior',
      newValue: 'Certificado CV-DEMO-004 | vence en 12 días',
      reason: 'Actualización de curso de educación vial',
      ipAddress: '127.0.0.1',
      userEmail: 'secretaria@transporte.pe',
      userName: 'María Fernández (Secretaria)',
      createdAt: demoIso(80 * 24 * 60),
    },
    {
      vehicleId: null,
      padronNumber: null,
      entity: 'SYSTEM_BACKUP',
      entityId: null,
      action: 'EXPORT',
      fieldName: 'Respaldo de base de datos',
      oldValue: null,
      newValue: 'Formato JSON (demo)',
      reason: 'Copia de seguridad manual',
      ipAddress: '127.0.0.1',
      userEmail: 'soporte@transporte.pe',
      userName: 'Diego Ramírez (Programador)',
      createdAt: demoIso(48 * 60),
    },
    {
      vehicleId: null,
      padronNumber: null,
      entity: 'ROLE',
      entityId: 'operator',
      action: 'UPDATE',
      fieldName: 'Permisos del rol',
      oldValue: 'Matriz anterior',
      newValue: 'Matriz actualizada (demo)',
      reason: 'Ajuste de permisos solicitado por gerencia',
      ipAddress: '127.0.0.1',
      userEmail: 'admin@transporte.pe',
      userName: 'Carlos Mendoza (Administrador)',
      createdAt: demoIso(26 * 60),
    },
  ];

  return logs.map((log) => ({ id: ++seq.auditId, ...log }));
}

// ---------------------------------------------------------------------------
// Portada (cartelera y agenda)
// ---------------------------------------------------------------------------

function createPortalPosts(seq: Sequences): PortalPost[] {
  const base = { createdAt: demoIso(48 * 60), updatedAt: demoIso(48 * 60) };
  const posts: Array<Omit<PortalPost, 'id'>> = [
    {
      title: 'Gran Aniversario Institucional de Nuestra Asociación',
      subtitle: 'Celebramos un año más brindando transporte seguro, digno y ordenado (contenido de ejemplo)',
      content:
        'Con profunda alegría celebramos un nuevo aniversario de nuestra asociación. Invitamos a todos los socios, conductores y familias transportistas a participar de las actividades programadas. Esta cartelera es parte del modo demostración: todos los nombres, fechas e imágenes son ficticios.',
      type: 'notice',
      mediaUrl: null,
      videoUrl: null,
      pdfUrl: null,
      pdfFileName: null,
      pdfFileSize: null,
      category: 'Festividades',
      badgeText: 'ANIVERSARIO',
      badgeColor: 'amber',
      startDate: demoTodate(-15),
      endDate: demoTodate(45),
      isActive: true,
      isHeroCarousel: true,
      orderIndex: 0,
      authorName: 'Consejo Directivo (demo)',
      ...base,
    },
    {
      title: 'Convocatoria Oficial a Asamblea General Ordinaria',
      subtitle: 'Participa en la toma de decisiones de nuestra institución',
      content:
        'Se convoca a todos los socios hábiles a la Asamblea General Ordinaria que se realizará en el local institucional. Se tratarán temas de gestión, aprobación de estados financieros y renovación parcial del consejo directivo. La agenda completa está disponible en la sección de eventos.',
      type: 'notice',
      mediaUrl: null,
      videoUrl: null,
      pdfUrl: null,
      pdfFileName: null,
      pdfFileSize: null,
      category: 'Asambleas',
      badgeText: 'ASAMBLEA',
      badgeColor: 'blue',
      startDate: demoTodate(-10),
      endDate: demoTodate(30),
      isActive: true,
      isHeroCarousel: true,
      orderIndex: 1,
      authorName: 'Secretaría General (demo)',
      ...base,
    },
    {
      title: 'Campaña de Mantenimiento Preventivo de Flota',
      subtitle: 'Revisa luces, frenos y documentos antes de circular',
      content:
        'La seguridad vial es responsabilidad de todos. Del 1 al 15 del próximo mes se realizarán jornadas gratuitas de revisión de frenos, luces y señalización en el taller autorizado. Recuerda portar tu SOAT/AFOCAT, revisión técnica y curso vial vigentes.',
      type: 'notice',
      mediaUrl: null,
      videoUrl: null,
      pdfUrl: null,
      pdfFileName: null,
      pdfFileSize: null,
      category: 'Operaciones',
      badgeText: 'SEGURIDAD VIAL',
      badgeColor: 'emerald',
      startDate: demoTodate(-5),
      endDate: demoTodate(25),
      isActive: true,
      isHeroCarousel: false,
      orderIndex: 2,
      authorName: 'Comité de Seguridad Vial (demo)',
      ...base,
    },
    {
      title: 'Curso de Educación Vial Anual: Inscripciones Abiertas',
      subtitle: 'Capacitación obligatoria para conductores titulares y de relevo',
      content:
        'Ya están abiertas las inscripciones para el Curso de Educación Vial Anual. Los conductores puede revisar su estado de aprobación en el módulo «Conductores & Curso Vial» del sistema. Las sesiones se realizan en modalidad presencial y virtual.',
      type: 'notice',
      mediaUrl: null,
      videoUrl: null,
      pdfUrl: null,
      pdfFileName: null,
      pdfFileSize: null,
      category: 'Capacitación',
      badgeText: 'CAPACITACIÓN',
      badgeColor: 'indigo',
      startDate: demoTodate(-8),
      endDate: demoTodate(50),
      isActive: true,
      isHeroCarousel: false,
      orderIndex: 3,
      authorName: 'Secretaría General (demo)',
      ...base,
    },
    {
      title: 'Nuevo Reglamento de Rutas y Horarios',
      subtitle: 'Actualización de trazados, paraderos y frecuencias',
      content:
        'El consejo directivo aprobó la actualización del reglamento de rutas y horarios con el objetivo de mejorar la frecuencia y la atención a los usuarios. Revisa el módulo «Rutas & Rotación de Conductores» para consultar los trazados vigentes.',
      type: 'notice',
      mediaUrl: null,
      videoUrl: null,
      pdfUrl: null,
      pdfFileName: null,
      pdfFileSize: null,
      category: 'Normativa',
      badgeText: 'NORMATIVA',
      badgeColor: 'rose',
      startDate: demoTodate(-20),
      endDate: demoTodate(60),
      isActive: true,
      isHeroCarousel: false,
      orderIndex: 4,
      authorName: 'Consejo Directivo (demo)',
      ...base,
    },
    {
      title: 'Taller de Primeros Auxilios para Conductores',
      subtitle: 'Aprende a actuar ante emergencias en ruta',
      content:
        'Invitamos a todos los conductores a participar del taller práctico de primeros auxilios. Se entregarán certificados de participación. El aforo es limitado; confirma tu asistencia con la secretaría.',
      type: 'notice',
      mediaUrl: null,
      videoUrl: null,
      pdfUrl: null,
      pdfFileName: null,
      pdfFileSize: null,
      category: 'Capacitación',
      badgeText: 'TALLER',
      badgeColor: 'cyan',
      startDate: demoTodate(-2),
      endDate: demoTodate(40),
      isActive: true,
      isHeroCarousel: false,
      orderIndex: 5,
      authorName: 'Secretaría General (demo)',
      ...base,
    },
  ];

  return posts.map((post) => ({ id: ++seq.postId, ...post }));
}

function createPortalEvents(seq: Sequences): PortalEvent[] {
  const events: Array<Omit<PortalEvent, 'id'>> = [
    {
      title: 'Asamblea General Ordinaria de Socios',
      type: 'asamblea',
      eventDate: demoTodate(12),
      eventTime: '19:00',
      location: 'Local Institucional - Av. Principal 450 (demo)',
      description: 'Sesión ordinaria para aprobar la memoria anual y estados financieros.',
      agenda: '1. Verificación de quórum\n2. Lectura del acta anterior\n3. Informe de gestión\n4. Aprobación de estados financieros\n5. Renovación parcial del consejo directivo',
      status: 'upcoming',
      isActive: true,
      orderIndex: 0,
      createdAt: demoIso(6 * 24 * 60),
    },
    {
      title: 'Jornada de Inspección Técnica Preventiva de Flota',
      type: 'operativo',
      eventDate: demoTodate(5),
      eventTime: '08:00',
      location: 'Patio de Maniobras - Sede Central (demo)',
      description: 'Revisión de frenos, luces, llantas y documentación de todas las unidades activas.',
      agenda: '08:00 a 13:00 - Revisión por orden de padrón\n13:00 a 14:00 - Almuerzo\n14:00 a 17:00 - Entrega de observaciones',
      status: 'upcoming',
      isActive: true,
      orderIndex: 1,
      createdAt: demoIso(4 * 24 * 60),
    },
    {
      title: 'Reunión de Directorio y Delegados de Ruta',
      type: 'reunion',
      eventDate: demoTodate(20),
      eventTime: '18:30',
      location: 'Sala de Sesiones - Sede Central (demo)',
      description: 'Coordinación de operativos y revisión de la rotación semanal de grupos.',
      agenda: '1. Revisión de frecuencias\n2. Rotación de grupos\n3. Temas varios',
      status: 'upcoming',
      isActive: true,
      orderIndex: 2,
      createdAt: demoIso(2 * 24 * 60),
    },
    {
      title: 'Taller Presencial de Primeros Auxilios y Seguridad Vial',
      type: 'capacitacion',
      eventDate: demoTodate(28),
      eventTime: '09:00',
      location: 'Auditorio Comunal - Zona Norte (demo)',
      description: 'Taller teórico-práctico dictado por instructores certificados.',
      agenda: '1. Manejo de emergencias\n2. RCP básico\n3. Casos prácticos en ruta',
      status: 'upcoming',
      isActive: true,
      orderIndex: 3,
      createdAt: demoIso(1 * 24 * 60),
    },
    {
      title: 'Celebración por el Aniversario Institucional',
      type: 'festividad',
      eventDate: demoTodate(-4),
      eventTime: '17:00',
      location: 'Local Institucional - Av. Principal 450 (demo)',
      description: 'Actividad de confraternidad con reconocimientos a los asociados destacados.',
      agenda: null,
      status: 'completed',
      isActive: true,
      orderIndex: 4,
      createdAt: demoIso(20 * 24 * 60),
    },
  ];

  return events.map((event) => ({ id: ++seq.eventId, ...event }));
}

// ---------------------------------------------------------------------------
// Roles y usuarios
// ---------------------------------------------------------------------------

function createRoles(): DemoRoleRecord[] {
  const now = demoIso(200 * 24 * 60);
  return ROLE_DEFINITIONS.map((role) => ({
    id: role.id,
    name: role.name,
    description: role.description,
    badgeColor: role.badgeColor,
    isSystem: Boolean(role.isSystem),
    permissions: { ...role.permissions },
    createdAt: now,
    updatedAt: now,
  }));
}

function createUsers(seq: Sequences): DemoUserRecord[] {
  const phones = ['900111001', '900111002', '900111003', '900111004', '900111005', '900111006', '900111007', '900111008'];
  return DEFAULT_USER_ACCOUNTS.map((account, index) => {
    const id = ++seq.userId;
    return {
      id,
      uid: account.uid,
      email: account.email.toLowerCase(),
      name: account.name,
      password: account.password ?? 'demo1234',
      role: account.role,
      assignedPadron: account.assignedPadron ?? null,
      phone: phones[index] ?? null,
      isActive: account.isActive !== false,
      createdAt: account.createdAt || demoIso(300 * 24 * 60),
      authProvider: 'password' as const,
      googleSub: null,
    };
  });
}

// ---------------------------------------------------------------------------
// Fábrica principal
// ---------------------------------------------------------------------------

/** Crea un estado sintético completo; se reinicia en cada carga de página. */
export function createDemoState(): DemoState {
  const seq: Sequences = {
    userId: 0,
    personId: 0,
    vehicleId: 0,
    insuranceId: 0,
    inspectionId: 0,
    courseId: 0,
    licenseId: 0,
    historyId: 0,
    requestId: 0,
    auditId: 0,
    attachmentId: 0,
    routeId: 0,
    groupId: 0,
    rotationId: 0,
    postId: 0,
    eventId: 0,
  };

  const users = createUsers(seq);
  const persons = createPersons(seq);
  const vehicles = createVehicles(seq);
  const padronHistory = createPadronHistory(seq);
  const auditLogs = createAuditLogs(seq);
  const portalPosts = createPortalPosts(seq);
  const portalEvents = createPortalEvents(seq);
  const roles = createRoles();

  const routes: DemoRouteRecord[] = OFFICIAL_ROUTES.map((route) => ({
    ...route,
    id: ++seq.routeId,
    isActive: true,
  }));

  const routeGroups: DemoRouteGroupRecord[] = [
    { id: ++seq.groupId, name: 'Grupo Halcones', color: '#2563eb', notes: 'Turno mañana y tarde', isActive: true },
    { id: ++seq.groupId, name: 'Grupo Cóndores', color: '#059669', notes: 'Cobertura de horas punta', isActive: true },
    { id: ++seq.groupId, name: 'Grupo Águilas', color: '#d97706', notes: 'Turno rotativo', isActive: true },
  ];

  const routeMembers: DemoRouteMemberRecord[] = [
    { groupId: 1, personId: 4, isLeader: true },
    { groupId: 1, personId: 5, isLeader: false },
    { groupId: 1, personId: 7, isLeader: false },
    { groupId: 1, personId: 8, isLeader: false },
    { groupId: 2, personId: 9, isLeader: true },
    { groupId: 2, personId: 10, isLeader: false },
    { groupId: 2, personId: 11, isLeader: false },
    { groupId: 2, personId: 13, isLeader: false },
    { groupId: 3, personId: 15, isLeader: true },
    { groupId: 3, personId: 16, isLeader: false },
    { groupId: 3, personId: 5, isLeader: false },
  ];

  const weekStart = getWeekStart();
  const routeRotations: DemoRouteRotationRecord[] = [1, 2, 3].map((routeId, index) => ({
    id: ++seq.rotationId,
    routeId,
    groupId: index + 1,
    weekStart,
    weekdays: [1, 2, 3, 4, 5, 6, 0],
    startTime: '06:00',
    endTime: '22:00',
    requiredConductors: 3,
    notes: index === 0 ? 'Semana de inicio de rotación (demo)' : null,
  }));

  const padronRequests: DemoPadronRequestRecord[] = [
    {
      id: ++seq.requestId,
      sourceVehicleId: 4,
      sourceVehiclePadron: 'PAD-004',
      sourceVehiclePlate: 'B1K-204',
      targetVehicleId: 9,
      targetVehiclePadron: 'PAD-009',
      targetVehiclePlate: 'B1K-209',
      requestedPadron: 'PAD-009',
      requestType: 'SWAP',
      status: 'PENDIENTE',
      reason: 'Intercambio voluntario de puestos entre los asociados titulares (demo).',
      requestedByName: 'Juan Quispe (Operario Padrón 04)',
      requestedByEmail: 'operador@transporte.pe',
      reviewedByName: null,
      reviewedAt: null,
      rejectionReason: null,
      createdAt: demoIso(150),
    },
  ];

  return {
    currentUid: null,
    users,
    persons,
    vehicles,
    padronHistory,
    padronRequests,
    auditLogs,
    attachments: [],
    roles,
    routes,
    routeGroups,
    routeMembers,
    routeRotations,
    portalPosts,
    portalEvents,
    backupLast: null,
  };
}

/** Catálogo de módulos expuesto para la matriz de permisos en modo demo. */
export const DEMO_MODULE_IDS = SYSTEM_MODULES_CONFIG.map((module) => module.id);
