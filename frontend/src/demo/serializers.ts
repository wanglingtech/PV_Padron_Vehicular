/**
 * Serializadores del MODO DEMO: convierten los registros en memoria a las
 * mismas formas que devuelve el backend real (`frontend/src/types`).
 */

import {
  evaluateDocumentDate,
  evaluateVehicleOverallStatus,
} from '../../../shared/date-utils.ts';
import type {
  ContactItem,
  ContactsResponse,
  DashboardStats,
  DocumentEvaluation,
  ExcelImportRow,
  ExpirationItem,
  ImportPreviewResult,
  OperatorAttachmentMeta,
  Person,
  Vehicle,
  VehiclePadronHistoryItem,
} from '../types/index.ts';
import {
  demoIso,
  demoTodate,
  type DemoAttachmentRecord,
  type DemoDriverRecord,
  type DemoOwnerRecord,
  type DemoPadronHistoryRecord,
  type DemoPersonRecord,
  type DemoState,
  type DemoVehicleRecord,
} from './seed.ts';
import { isValidWhatsAppPhone } from './state.ts';

// ---------------------------------------------------------------------------
// Personas
// ---------------------------------------------------------------------------

export function findPerson(s: DemoState, id: number): DemoPersonRecord | undefined {
  return s.persons.find((p) => p.id === id);
}

export function serializePerson(s: DemoState, p: DemoPersonRecord): Person {
  const ownedVehicles = s.vehicles
    .filter((v) => v.owners.some((o) => o.isCurrent && o.personId === p.id))
    .map((v) => ({ vehicleId: v.id, padronNumber: v.padronNumber, plate: v.plate }));
  const drivenVehicles = s.vehicles
    .filter((v) => v.status === 'ACTIVO' && v.drivers.some((d) => d.isCurrent && d.personId === p.id))
    .map((v) => ({ vehicleId: v.id, padronNumber: v.padronNumber, plate: v.plate }));

  return {
    id: p.id,
    dni: p.dni,
    fullName: p.fullName,
    address: p.address,
    phone: p.phone,
    status: p.status,
    withdrawalDate: p.withdrawalDate,
    withdrawalReason: p.withdrawalReason,
    ownedCount: ownedVehicles.length,
    drivenCount: drivenVehicles.length,
    ownedVehicles,
    drivenVehicles,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

/** Crea una persona si no existe un DNI igual; si existe, devuelve la actual. */
export function upsertPerson(
  s: DemoState,
  input: { fullName: string; dni: string; phone?: string | null; address?: string | null }
): DemoPersonRecord {
  const dni = input.dni.trim();
  const existing = s.persons.find((p) => p.dni === dni);
  const fullName = input.fullName.trim().toUpperCase();
  if (existing) {
    if (input.fullName.trim()) existing.fullName = fullName;
    if (input.phone !== undefined) existing.phone = input.phone?.trim() || null;
    if (input.address !== undefined) existing.address = input.address?.trim() || null;
    existing.updatedAt = demoIso(0);
    return existing;
  }
  const created: DemoPersonRecord = {
    id: s.persons.reduce((max, p) => Math.max(max, p.id), 0) + 1,
    dni,
    fullName,
    address: input.address?.trim() || null,
    phone: input.phone?.trim() || null,
    status: 'ACTIVO',
    withdrawalDate: null,
    withdrawalReason: null,
    createdAt: demoIso(0),
    updatedAt: demoIso(0),
  };
  s.persons.push(created);
  return created;
}

// ---------------------------------------------------------------------------
// Vehículos
// ---------------------------------------------------------------------------

export function serializePadronHistory(
  s: DemoState,
  h: DemoPadronHistoryRecord
): VehiclePadronHistoryItem {
  const related = h.relatedVehicleId
    ? s.vehicles.find((v) => v.id === h.relatedVehicleId)
    : undefined;
  return {
    id: h.id,
    vehicleId: h.vehicleId,
    previousPadron: h.previousPadron,
    newPadron: h.newPadron,
    changeType: h.changeType,
    relatedVehicleId: h.relatedVehicleId,
    relatedVehiclePlate: related?.plate ?? null,
    relatedVehiclePadron: related?.padronNumber ?? null,
    reason: h.reason,
    authorizationReference: h.authorizationReference,
    authorizedBy: h.authorizedBy,
    changedByUserId: h.changedByUserId,
    changedByUserName: h.changedByUserName,
    effectiveDate: h.effectiveDate,
    createdAt: h.createdAt,
  };
}

function serializeOwner(s: DemoState, record: DemoOwnerRecord) {
  const person = findPerson(s, record.personId);
  if (!person) return null;
  return {
    id: person.id,
    fullName: person.fullName,
    dni: person.dni,
    address: person.address,
    phone: person.phone,
    isPrimary: record.isPrimary,
    isCurrent: record.isCurrent,
    validFrom: record.validFrom,
    validUntil: record.validUntil,
    notes: record.notes,
  };
}

function serializeDriver(s: DemoState, record: DemoDriverRecord) {
  const person = findPerson(s, record.personId);
  if (!person) return null;
  return {
    id: person.id,
    fullName: person.fullName,
    dni: person.dni,
    address: person.address,
    phone: person.phone,
    isCurrent: record.isCurrent,
    validFrom: record.validFrom,
    validUntil: record.validUntil,
    notes: record.notes,
  };
}

/** Datos del vehículo listos para `Vehicle` (incluye evaluaciones calculadas). */
export function serializeVehicle(s: DemoState, v: DemoVehicleRecord, full = false): Vehicle {
  const currentOwners = v.owners
    .filter((o) => o.isCurrent)
    .map((o) => serializeOwner(s, o))
    .filter((o): o is NonNullable<typeof o> => Boolean(o));
  const primaryOwner = currentOwners.find((o) => o.isPrimary) || currentOwners[0] || null;

  const currentDriverRecord = v.drivers.find((d) => d.isCurrent);
  const driver = currentDriverRecord ? serializeDriver(s, currentDriverRecord) : null;

  const insurance = v.insurances.find((i) => i.isCurrent) ?? null;
  const technicalInspection = v.inspections.find((i) => i.isCurrent) ?? null;
  const roadSafetyCourse = v.courses.find((c) => c.isCurrent) ?? null;
  const driverLicense = v.licenses.find((l) => l.isCurrent) ?? null;

  const overallStatus = evaluateVehicleOverallStatus({
    insuranceExp: insurance?.expirationDate,
    inspectionExp: technicalInspection?.expirationDate,
    courseExp: roadSafetyCourse?.expirationDate,
    licenseExp: driverLicense?.expirationDate,
    requiresReview: v.requiresReview,
  });

  const base: Vehicle = {
    id: v.id,
    padronNumber: v.padronNumber,
    plate: v.plate,
    brand: v.brand,
    modelYear: v.modelYear,
    engineNumber: v.engineNumber,
    routeId: v.routeId,
    status: v.status,
    withdrawalDate: v.withdrawalDate,
    withdrawalReason: v.withdrawalReason,
    withdrawalUserName: v.withdrawalUserName,
    requiresReview: v.requiresReview,
    reviewNotes: v.reviewNotes,
    importSource: v.importSource,
    importBatchId: v.importBatchId,
    importNotes: v.importNotes,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
    primaryOwner,
    owners: currentOwners,
    driver,
    insurance,
    insuranceEvaluation: evaluateDocumentDate(insurance?.expirationDate),
    technicalInspection,
    technicalInspectionEvaluation: evaluateDocumentDate(technicalInspection?.expirationDate),
    roadSafetyCourse,
    roadSafetyCourseEvaluation: evaluateDocumentDate(roadSafetyCourse?.expirationDate),
    driverLicense,
    driverLicenseEvaluation: evaluateDocumentDate(driverLicense?.expirationDate),
    overallStatus,
  };

  if (!full) return base;

  const padronHistory = s.padronHistory
    .filter((h) => h.vehicleId === v.id)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map((h) => serializePadronHistory(s, h));

  return {
    ...base,
    padronHistory,
    ownerHistory: v.owners
      .map((o) => serializeOwner(s, o))
      .filter((o): o is NonNullable<typeof o> => Boolean(o)),
    driverHistory: v.drivers
      .map((d) => serializeDriver(s, d))
      .filter((d): d is NonNullable<typeof d> => Boolean(d)),
  };
}

// ---------------------------------------------------------------------------
// Dashboard y vencimientos
// ---------------------------------------------------------------------------

export function buildDashboardStats(s: DemoState): DashboardStats {
  const list = s.vehicles.map((v) => serializeVehicle(s, v));
  let activeVehiclesCount = 0;
  let retiredVehiclesCount = 0;
  let completeCount = 0;
  let upcomingCount = 0;
  let expiredCount = 0;
  let incompleteCount = 0;
  let expiredDocsTotal = 0;
  let upcomingDocsTotal = 0;
  let validDocsTotal = 0;
  let reviewCount = 0;

  const documentAlerts: DashboardStats['documentAlerts'] = [];
  const ownerDniSet = new Set<string>();
  const driverDniSet = new Set<string>();

  for (const v of list) {
    if (v.status === 'RETIRADO' || v.status === 'INACTIVO') retiredVehiclesCount++;
    else activeVehiclesCount++;

    if (v.requiresReview) reviewCount++;

    v.owners.forEach((o) => {
      if (o.dni) ownerDniSet.add(o.dni);
    });
    if (v.driver?.dni) driverDniSet.add(v.driver.dni);

    const docs = [
      {
        type: 'AFOCAT / SOAT',
        name: v.insurance?.entityName || 'SOAT',
        eval: v.insuranceEvaluation,
        exp: v.insurance?.expirationDate,
      },
      {
        type: 'Revisión Técnica',
        name: v.technicalInspection?.centerName || 'CITV',
        eval: v.technicalInspectionEvaluation,
        exp: v.technicalInspection?.expirationDate,
      },
      {
        type: 'Curso Vial',
        name: 'Curso Educación Vial',
        eval: v.roadSafetyCourseEvaluation,
        exp: v.roadSafetyCourse?.expirationDate,
      },
      {
        type: 'Licencia B-II-C',
        name: v.driverLicense?.licenseNumber
          ? `Lic. ${v.driverLicense.licenseNumber}`
          : 'Licencia B-II-C',
        eval: v.driverLicenseEvaluation,
        exp: v.driverLicense?.expirationDate,
      },
    ];

    let hasExpired = false;
    let hasUpcoming = false;
    let hasMissing = false;

    for (const d of docs) {
      if (d.eval.status === 'vencido') {
        hasExpired = true;
        expiredDocsTotal++;
        if (d.exp) {
          documentAlerts.push({
            id: `${v.id}-${d.type}`,
            vehicleId: v.id,
            padronNumber: v.padronNumber,
            plate: v.plate,
            docType: d.type,
            docName: d.name,
            expirationDate: d.exp,
            daysRemaining: d.eval.daysRemaining || 0,
            status: 'vencido',
            badgeClass: d.eval.badgeClass,
          });
        }
      } else if (d.eval.status === 'proximo') {
        hasUpcoming = true;
        upcomingDocsTotal++;
        if (d.exp) {
          documentAlerts.push({
            id: `${v.id}-${d.type}`,
            vehicleId: v.id,
            padronNumber: v.padronNumber,
            plate: v.plate,
            docType: d.type,
            docName: d.name,
            expirationDate: d.exp,
            daysRemaining: d.eval.daysRemaining || 0,
            status: 'proximo',
            badgeClass: d.eval.badgeClass,
          });
        }
      } else if (d.eval.status === 'vigente') {
        validDocsTotal++;
      } else {
        hasMissing = true;
      }
    }

    if (!hasExpired && !hasUpcoming && !hasMissing) completeCount++;
    else if (hasExpired) expiredCount++;
    else if (hasUpcoming) upcomingCount++;
    else incompleteCount++;
  }

  const totalVehicles = list.length;
  const completePercent = totalVehicles > 0 ? Math.round((completeCount / totalVehicles) * 100) : 0;
  const upcomingPercent = totalVehicles > 0 ? Math.round((upcomingCount / totalVehicles) * 100) : 0;
  const expiredPercent = totalVehicles > 0 ? Math.round((expiredCount / totalVehicles) * 100) : 0;
  const incompletePercent = totalVehicles > 0 ? Math.round((incompleteCount / totalVehicles) * 100) : 0;

  const recentPadronChanges = s.padronHistory
    .slice()
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 6)
    .map((h) => serializePadronHistory(s, h));

  documentAlerts.sort((a, b) => a.daysRemaining - b.daysRemaining);

  const recentVehicles = list
    .slice()
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 6);

  return {
    totalVehicles,
    activeVehiclesCount,
    retiredVehiclesCount,
    totalPersons: s.persons.length,
    totalOwners: ownerDniSet.size,
    totalDrivers: driverDniSet.size,
    validDocumentsCount: validDocsTotal,
    expiredDocuments: expiredDocsTotal,
    upcomingDocuments: upcomingDocsTotal,
    requiresReviewCount: reviewCount,
    fleetHealth: {
      completeCount,
      completePercent,
      upcomingCount,
      upcomingPercent,
      expiredCount,
      expiredPercent,
      incompleteCount,
      incompletePercent,
    },
    recentPadronChanges,
    documentAlerts: documentAlerts.slice(0, 15),
    recentVehicles,
  };
}

export function buildExpirationItems(
  s: DemoState,
  filter: { timeframe?: string; docType?: string; search?: string }
): ExpirationItem[] {
  const list = s.vehicles.map((v) => serializeVehicle(s, v));
  const items: ExpirationItem[] = [];

  for (const v of list) {
    const docsToCheck: Array<{
      docType: ExpirationItem['docType'];
      docTypeName: string;
      docIdentifier: string;
      exp: string | null | undefined;
      issue: string | null;
      eval: DocumentEvaluation;
    }> = [
      {
        docType: 'insurance',
        docTypeName: 'AFOCAT / SOAT',
        docIdentifier: v.insurance?.entityName
          ? `${v.insurance.entityName} (${v.insurance.policyNumber || 'S/N'})`
          : 'Sin seguro',
        exp: v.insurance?.expirationDate,
        issue: v.insurance?.issueDate || null,
        eval: v.insuranceEvaluation,
      },
      {
        docType: 'technicalInspection',
        docTypeName: 'Revisión Técnica',
        docIdentifier: v.technicalInspection?.certificateNumber
          ? `Cert. ${v.technicalInspection.certificateNumber}`
          : 'CITV',
        exp: v.technicalInspection?.expirationDate,
        issue: v.technicalInspection?.issueDate || null,
        eval: v.technicalInspectionEvaluation,
      },
      {
        docType: 'roadSafetyCourse',
        docTypeName: 'Curso Educación Vial',
        docIdentifier: v.roadSafetyCourse?.certificateNumber
          ? `Cert. ${v.roadSafetyCourse.certificateNumber}`
          : 'Curso Vial',
        exp: v.roadSafetyCourse?.expirationDate,
        issue: v.roadSafetyCourse?.issueDate || null,
        eval: v.roadSafetyCourseEvaluation,
      },
      {
        docType: 'driverLicense',
        docTypeName: 'Licencia B-II-C',
        docIdentifier: v.driverLicense?.licenseNumber
          ? `Lic. ${v.driverLicense.licenseNumber}`
          : 'Licencia B-II-C',
        exp: v.driverLicense?.expirationDate,
        issue: v.driverLicense?.issueDate || null,
        eval: v.driverLicenseEvaluation,
      },
    ];

    for (const d of docsToCheck) {
      items.push({
        id: `${v.id}-${d.docType}`,
        vehicleId: v.id,
        padronNumber: v.padronNumber,
        plate: v.plate,
        brand: v.brand,
        primaryOwnerName: v.primaryOwner?.fullName || 'No asignado',
        driverName: v.driver?.fullName || 'No asignado',
        docType: d.docType,
        docTypeName: d.docTypeName,
        docIdentifier: d.docIdentifier,
        expirationDate: d.exp || 'Sin fecha',
        issueDate: d.issue,
        daysRemaining: d.eval.daysRemaining,
        status: d.eval.status,
        statusLabel: d.eval.label,
        badgeClass: d.eval.badgeClass,
        isUrgent: d.eval.isUrgent,
      });
    }
  }

  let filtered = items;

  if (filter.timeframe && filter.timeframe !== 'all') {
    if (filter.timeframe === 'vencidos') {
      filtered = filtered.filter((i) => i.status === 'vencido');
    } else {
      const maxDays = Number(filter.timeframe);
      filtered = filtered.filter(
        (i) => i.daysRemaining !== null && i.daysRemaining >= 0 && i.daysRemaining <= maxDays
      );
    }
  }

  if (filter.docType && filter.docType !== 'all') {
    filtered = filtered.filter((i) => i.docType === filter.docType);
  }

  if (filter.search && filter.search.trim()) {
    const q = filter.search.toLowerCase().trim();
    filtered = filtered.filter(
      (i) =>
        i.padronNumber.toLowerCase().includes(q) ||
        i.plate.toLowerCase().includes(q) ||
        i.primaryOwnerName.toLowerCase().includes(q) ||
        i.driverName.toLowerCase().includes(q) ||
        i.docIdentifier.toLowerCase().includes(q)
    );
  }

  // Primero los vencidos más urgentes, luego los próximos a vencer.
  filtered.sort((a, b) => {
    const aDays = a.daysRemaining ?? 99999;
    const bDays = b.daysRemaining ?? 99999;
    return aDays - bDays;
  });

  return filtered;
}

// ---------------------------------------------------------------------------
// Conductores y Curso Vial
// ---------------------------------------------------------------------------

export function buildDriversWithCourses(
  s: DemoState,
  filter: { search?: string; courseStatus?: string }
) {
  const driversMap = new Map<number, Record<string, unknown>>();

  for (const v of s.vehicles) {
    if (v.status !== 'ACTIVO') continue;
    const currentDriver = v.drivers.find((d) => d.isCurrent);
    if (!currentDriver) continue;
    const person = findPerson(s, currentDriver.personId);
    if (!person) continue;

    const activeLicense = v.licenses.find((l) => l.isCurrent) ?? null;
    const activeCourse = v.courses.find((c) => c.isCurrent) ?? null;
    const evalCourse = evaluateDocumentDate(activeCourse?.expirationDate);
    const passed =
      evalCourse.status === 'vigente' ||
      evalCourse.status === 'proximo' ||
      Boolean(activeCourse?.certificateNumber && evalCourse.status !== 'vencido');

    let courseStatus: 'APROBADO' | 'PENDIENTE' | 'VENCIDO' = 'PENDIENTE';
    if (evalCourse.status === 'vencido') courseStatus = 'VENCIDO';
    else if (passed) courseStatus = 'APROBADO';

    driversMap.set(person.id, {
      id: person.id,
      driverId: person.id,
      dni: person.dni,
      fullName: person.fullName,
      phone: person.phone || null,
      address: person.address || null,
      personStatus: person.status || 'ACTIVO',
      vehicleId: v.id,
      padronNumber: v.padronNumber,
      plate: v.plate,
      brand: v.brand,
      licenseNumber: activeLicense?.licenseNumber || null,
      licenseExpirationDate: activeLicense?.expirationDate || null,
      courseId: activeCourse?.id || null,
      certificateNumber: activeCourse?.certificateNumber || null,
      courseIssueDate: activeCourse?.issueDate || null,
      courseExpirationDate: activeCourse?.expirationDate || null,
      passedCourse: passed,
      courseStatus,
      daysRemaining: evalCourse.daysRemaining,
      badgeClass: evalCourse.badgeClass,
    });
  }

  let list = Array.from(driversMap.values());

  if (filter.search && filter.search.trim()) {
    const q = filter.search.toLowerCase().trim();
    list = list.filter((item) => {
      const text = [
        item.fullName,
        item.dni,
        item.padronNumber,
        item.plate,
        item.certificateNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    });
  }

  if (filter.courseStatus && filter.courseStatus !== 'all') {
    list = list.filter((item) => item.courseStatus === filter.courseStatus);
  }

  return list;
}

// ---------------------------------------------------------------------------
// Directorio de contactos
// ---------------------------------------------------------------------------

function describeUserRole(role: string): { roleLabel: string; badgeColor: string } {
  const rLower = (role || '').toLowerCase();
  if (rLower === 'admin') return { roleLabel: 'Administrador', badgeColor: 'blue' };
  if (rLower === 'developer') return { roleLabel: 'Programador / Soporte', badgeColor: 'purple' };
  if (rLower === 'gerente') return { roleLabel: 'Gerente General', badgeColor: 'blue' };
  if (rLower === 'tesorero') return { roleLabel: 'Tesorero / Finanzas', badgeColor: 'emerald' };
  if (rLower === 'fiscalizador') return { roleLabel: 'Fiscalizador de Ruta', badgeColor: 'purple' };
  if (rLower === 'operator') return { roleLabel: 'Operario de Turno', badgeColor: 'amber' };
  return { roleLabel: 'Personal Administrativo', badgeColor: 'indigo' };
}

function describePersonRole(person: { drivenCount?: number; ownedCount?: number }) {
  const hasDriven = (person.drivenCount || 0) > 0;
  const hasOwned = (person.ownedCount || 0) > 0;
  if (hasDriven && hasOwned) return { role: 'socio_conductor', roleLabel: 'Socio Conductor', badgeColor: 'teal' };
  if (hasDriven) return { role: 'conductor', roleLabel: 'Conductor Titular', badgeColor: 'emerald' };
  if (hasOwned) return { role: 'propietario', roleLabel: 'Socio Propietario', badgeColor: 'blue' };
  return { role: 'asociado', roleLabel: 'Asociado', badgeColor: 'slate' };
}

export function buildContacts(
  s: DemoState,
  options: { search?: string; roleFilter?: string; page: number; limit: number }
): ContactsResponse {
  const search = (options.search || '').toLowerCase().trim();
  const roleFilter = (options.roleFilter || 'ALL').trim();
  const page = Math.max(1, options.page);
  const limit = Math.max(1, Math.min(100, options.limit));

  const contactsMap = new Map<string, ContactItem>();

  for (const u of s.users) {
    if (!u.isActive) continue;
    const { roleLabel, badgeColor } = describeUserRole(u.role);
    const phone = (u.phone && u.phone.trim()) || '';
    contactsMap.set(`user-${u.id}`, {
      id: `user-${u.id}`,
      sourceType: 'user',
      sourceId: u.id,
      fullName: u.name,
      phone,
      hasPhone: isValidWhatsAppPhone(phone),
      role: u.role,
      roleLabel,
      badgeColor,
      photoIdentifier: u.email || u.name,
      status: 'ACTIVO',
      assignedPadron: u.assignedPadron,
    });
  }

  for (const p of s.persons) {
    if (p.status !== 'ACTIVO') continue;
    const serialized = serializePerson(s, p);
    const { role, roleLabel, badgeColor } = describePersonRole(serialized);
    const phone = p.phone && p.phone.trim().length >= 6 ? p.phone.trim() : '';

    const existingKey = Array.from(contactsMap.keys()).find(
      (k) => contactsMap.get(k)?.fullName.toLowerCase() === p.fullName.toLowerCase()
    );

    if (existingKey) {
      const prev = contactsMap.get(existingKey)!;
      const mergedPhone = (p.phone && p.phone.trim()) || prev.phone;
      prev.phone = mergedPhone;
      prev.hasPhone = isValidWhatsAppPhone(mergedPhone);
      prev.photoIdentifier = p.dni || prev.photoIdentifier;
    } else {
      contactsMap.set(`person-${p.id}`, {
        id: `person-${p.id}`,
        sourceType: 'person',
        sourceId: p.id,
        fullName: p.fullName,
        phone,
        hasPhone: isValidWhatsAppPhone(phone),
        role,
        roleLabel,
        badgeColor,
        photoIdentifier: p.dni || p.fullName,
        status: 'ACTIVO',
        assignedPadron:
          serialized.drivenVehicles[0]?.padronNumber ||
          serialized.ownedVehicles[0]?.padronNumber ||
          null,
      });
    }
  }

  const allContacts = Array.from(contactsMap.values());
  const rolesSummary: Record<string, number> = { ALL: allContacts.length };
  for (const c of allContacts) {
    const r = c.role.toLowerCase();
    rolesSummary[r] = (rolesSummary[r] || 0) + 1;
  }

  let filtered = allContacts;
  if (search) {
    filtered = filtered.filter(
      (c) =>
        c.fullName.toLowerCase().includes(search) ||
        c.phone.replace(/\D/g, '').includes(search.replace(/\D/g, ''))
    );
  }

  if (roleFilter !== 'ALL') {
    const rfLower = roleFilter.toLowerCase();
    filtered = filtered.filter((c) => {
      const cRole = c.role.toLowerCase();
      if (rfLower === 'conductor') return cRole === 'conductor' || cRole === 'socio_conductor';
      if (rfLower === 'propietario') return cRole === 'propietario' || cRole === 'socio_conductor';
      if (rfLower === 'admin' || rfLower === 'administrador') return cRole === 'admin';
      return cRole === rfLower;
    });
  }

  filtered.sort((a, b) => a.fullName.localeCompare(b.fullName));
  const total = filtered.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const startIndex = (page - 1) * limit;

  return {
    contacts: filtered.slice(startIndex, startIndex + limit),
    total,
    page,
    limit,
    totalPages,
    rolesSummary,
  };
}

// ---------------------------------------------------------------------------
// Adjuntos del Portal del Operario
// ---------------------------------------------------------------------------

export function serializeAttachment(a: DemoAttachmentRecord): OperatorAttachmentMeta {
  return {
    id: a.id,
    vehicleId: a.vehicleId,
    type: a.type,
    label: a.label,
    fileName: a.fileName,
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
    uploadedByName: a.uploadedByName,
    createdAt: a.createdAt,
  };
}

// ---------------------------------------------------------------------------
// Importación sintética (Excel / PDF)
// ---------------------------------------------------------------------------

/** Filas de ejemplo para que la vista de importación funcione en la demo. */
export function buildImportPreview(s: DemoState): ImportPreviewResult {
  const existing = s.vehicles.find((v) => v.padronNumber === 'PAD-001');
  const owner = existing ? findPerson(s, existing.owners[0]?.personId ?? 0) : undefined;
  const driver = existing ? findPerson(s, existing.drivers[0]?.personId ?? 0) : undefined;

  const createRow = (rowIndex: number, padron: string, plate: string, ownerName: string, ownerDni: string, driverName: string, driverDni: string): ExcelImportRow => ({
    rowIndex,
    padronNumber: padron,
    plate,
    brand: 'BAJAJ RE',
    modelYear: 2025,
    engineNumber: `BZ22DEMO${rowIndex}`,
    ownerFullName: ownerName,
    ownerDni,
    hasOwnerData: true,
    ownerPhone: `90055510${rowIndex}`,
    ownerAddress: 'Av. DEMO 100, Lima',
    driverFullName: driverName,
    driverDni,
    driverPhone: `90055520${rowIndex}`,
    driverAddress: 'Jr. DEMO 200, Lima',
    insuranceEntity: 'AFOCAT REGIONAL DEMO',
    insurancePolicy: `POL-DEMO-${rowIndex}`,
    insuranceIssueDate: demoTodate(-30),
    insuranceExpirationDate: demoTodate(300),
    inspectionCenter: 'CITV SAN MARTÍN (DEMO)',
    inspectionCertificate: `CRT-DEMO-${rowIndex}`,
    inspectionIssueDate: demoTodate(-20),
    inspectionExpirationDate: demoTodate(340),
    courseCertificate: `CV-DEMO-${rowIndex}`,
    courseIssueDate: demoTodate(-10),
    courseExpirationDate: demoTodate(355),
    licenseNumber: `LDEMO${rowIndex}`,
    licenseOrigin: 'GGTT Lima (demo)',
    licenseCategory: 'B-II-C',
    licenseIssueDate: demoTodate(-60),
    licenseExpirationDate: demoTodate(300),
    classification: 'VALIDO',
    action: 'CREATE',
    issues: [],
    rawData: { fila: rowIndex, padronNumber: padron },
  });

  const rows: ExcelImportRow[] = [
    createRow(2, 'PAD-101', 'B2K-301', 'MAMANI CONDORI ELSA', '45550101', 'QUISPE LAURA IVÁN', '45550102'),
    createRow(3, 'PAD-102', 'B2K-302', 'SALAZAR PONCE ROCÍO', '45550103', 'HUAMÁN RIVERA SAÚL', '45550104'),
    {
      rowIndex: 4,
      padronNumber: 'PAD-001',
      plate: 'B1K-201',
      brand: 'BAJAJ RE',
      modelYear: 2022,
      engineNumber: 'BZ2201001',
      ownerFullName: owner?.fullName || 'ROJAS QUISPE MARÍA ELENA',
      ownerDni: owner?.dni || '40112233',
      hasOwnerData: true,
      ownerPhone: owner?.phone || undefined,
      ownerAddress: owner?.address || undefined,
      driverFullName: driver?.fullName || 'HUAMÁN CASTILLO JORGE LUIS',
      driverDni: driver?.dni || '43445566',
      driverPhone: driver?.phone || undefined,
      driverAddress: driver?.address || undefined,
      insuranceEntity: 'AFOCAT REGIONAL DEMO',
      insurancePolicy: 'POL-DEMO-004',
      insuranceIssueDate: demoTodate(-30),
      insuranceExpirationDate: demoTodate(240),
      inspectionCenter: 'CITV SAN MARTÍN (DEMO)',
      inspectionCertificate: 'CRT-DEMO-004',
      inspectionIssueDate: demoTodate(-30),
      inspectionExpirationDate: demoTodate(220),
      courseCertificate: 'CV-DEMO-004',
      courseIssueDate: demoTodate(-20),
      courseExpirationDate: demoTodate(350),
      licenseNumber: 'LDEMO004',
      licenseOrigin: 'GGTT Lima (demo)',
      licenseCategory: 'B-II-C',
      licenseIssueDate: demoTodate(-60),
      licenseExpirationDate: demoTodate(260),
      classification: 'VALIDO',
      action: 'UPDATE',
      issues: [],
      rawData: { fila: 4, padronNumber: 'PAD-001' },
      existingMatch: { vehicleId: existing?.id ?? 1, matchedBy: 'both' },
    },
    {
      rowIndex: 5,
      padronNumber: 'PAD-103',
      plate: 'B2K-303',
      brand: '',
      modelYear: 2020,
      engineNumber: '',
      ownerFullName: 'APAZA MAMANI TEODORA',
      ownerDni: '45550105',
      hasOwnerData: true,
      driverFullName: 'CÓNDOR VEGA MARCO',
      driverDni: '45550106',
      insuranceEntity: 'AFOCAT REGIONAL DEMO',
      insurancePolicy: 'POL-DEMO-005',
      insuranceExpirationDate: demoTodate(90),
      classification: 'REQUIERE_REVISION',
      action: 'REVIEW',
      issues: [
        { field: 'brand', message: 'Marca vacía o poco legible; requiere revisión manual.', severity: 'warning' },
        { field: 'engineNumber', message: 'Falta número de motor.', severity: 'warning' },
      ],
      rawData: { fila: 5, padronNumber: 'PAD-103' },
    },
    {
      ...createRow(6, 'PAD-104', 'B2K-301', 'DUPLICADO EN ARCHIVO', '45550107', 'CONDUCTOR DUPLICADO', '45550108'),
      classification: 'DUPLICADO',
      action: 'SKIP',
      issues: [
        { field: 'plate', message: 'La placa B2K-301 ya aparece en la fila 2 de este archivo.', severity: 'info' },
      ],
    },
  ];

  return {
    totalRows: rows.length,
    validCount: rows.filter((r) => r.classification === 'VALIDO').length,
    requiresReviewCount: rows.filter((r) => r.classification === 'REQUIERE_REVISION').length,
    duplicateCount: rows.filter((r) => r.classification === 'DUPLICADO').length,
    conflictCount: rows.filter((r) => r.classification === 'CONFLICTO').length,
    formatErrorCount: rows.filter((r) => r.classification === 'ERROR_FORMATO').length,
    toCreateCount: rows.filter((r) => r.action === 'CREATE').length,
    toUpdateCount: rows.filter((r) => r.action === 'UPDATE').length,
    rows,
  };
}
