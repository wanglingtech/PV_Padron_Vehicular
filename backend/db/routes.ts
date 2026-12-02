/**
 * Rutas de la asociación, grupos de conductores y rotación semanal.
 *
 * La configuración vive en PostgreSQL para que todos los usuarios del sistema
 * vean los mismos trazados, paraderos y asignaciones. El catálogo inicial se
 * copia una sola vez desde `frontend/src/utils/vehicle-routes.ts` para no dejar
 * la sección vacía en instalaciones nuevas.
 */

import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  persons,
  routeGroupMembers,
  routeGroups,
  routeRotations,
  routes,
  vehicles,
} from './schema.ts';
import { OFFICIAL_ROUTES, type AssignedRoute } from '../../frontend/src/utils/vehicle-routes.ts';

export interface Actor {
  email: string;
  name: string;
}

export interface RouteInput {
  code: string;
  name: string;
  shortName: string;
  sector?: string;
  color?: string;
  badgeBg?: string;
  resolution?: string;
  description?: string;
  distanceKm?: number;
  avgDurationMinutes?: number;
  frequencyMinutes?: string;
  schedule?: string;
  quotaUnits?: number;
  coordinates?: [number, number][];
  geofence?: [number, number][];
  stops?: Record<string, unknown>[];
  isActive?: boolean;
}

export interface RouteGroupInput {
  name: string;
  color?: string;
  notes?: string | null;
  isActive?: boolean;
}

export interface RouteRotationInput {
  routeId: number;
  groupId: number;
  weekStart: string;
  weekdays?: number[];
  startTime?: string;
  endTime?: string;
  requiredConductors?: number;
  notes?: string | null;
}

/** Lunes (YYYY-MM-DD) de la semana que contiene la fecha indicada. */
export function getWeekStart(date = new Date()): string {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay(); // 0 = domingo
  const diff = day === 0 ? -6 : 1 - day;
  copy.setUTCDate(copy.getUTCDate() + diff);
  return copy.toISOString().slice(0, 10);
}

/** Suma semanas a un lunes en formato YYYY-MM-DD. */
export function addWeeks(weekStart: string, weeks: number): string {
  const date = new Date(`${weekStart}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + weeks * 7);
  return date.toISOString().slice(0, 10);
}

/**
 * Copia el catálogo por defecto la primera vez que se inicializa el sistema.
 * Es idempotente: el código es único y se ignoran los conflictos.
 */
export async function seedDefaultRoutes(): Promise<void> {
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(routes);
  if ((row?.count || 0) > 0) return;

  await db
    .insert(routes)
    .values(
      OFFICIAL_ROUTES.map((route) => ({
        code: route.code,
        name: route.name,
        shortName: route.shortName,
        sector: route.sector,
        color: route.color,
        badgeBg: route.badgeBg,
        resolution: route.resolution,
        description: route.description,
        distanceKm: route.distanceKm,
        avgDurationMinutes: route.avgDurationMinutes,
        frequencyMinutes: route.frequencyMinutes,
        schedule: route.schedule,
        quotaUnits: route.quotaUnits,
        coordinates: route.coordinates,
        geofence: route.geofence,
        stops: route.stops as unknown as Record<string, unknown>[],
      }))
    )
    .onConflictDoNothing({ target: routes.code });
}

/** Convierte una fila de la base al formato que consume el mapa. */
export function toAssignedRoute(row: typeof routes.$inferSelect): AssignedRoute {
  return {
    id: String(row.id),
    code: row.code,
    name: row.name,
    shortName: row.shortName,
    sector: row.sector,
    color: row.color,
    badgeBg: row.badgeBg,
    resolution: row.resolution,
    description: row.description,
    distanceKm: row.distanceKm,
    avgDurationMinutes: row.avgDurationMinutes,
    frequencyMinutes: row.frequencyMinutes,
    schedule: row.schedule,
    quotaUnits: row.quotaUnits,
    coordinates: row.coordinates || [],
    geofence: row.geofence || [],
    stops: (row.stops || []) as unknown as AssignedRoute['stops'],
  };
}

/** Lista las rutas con el número de unidades y grupos asignados. */
export async function listRoutes() {
  const rows = await db.select().from(routes).orderBy(asc(routes.code));

  const vehicleCounts = await db
    .select({ routeId: vehicles.routeId, count: sql<number>`count(*)::int` })
    .from(vehicles)
    .where(sql`${vehicles.routeId} is not null`)
    .groupBy(vehicles.routeId);

  const weekStart = getWeekStart();
  const rotationRows = await db
    .select({
      routeId: routeRotations.routeId,
      groupId: routeRotations.groupId,
      groupName: routeGroups.name,
      color: routeGroups.color,
      startTime: routeRotations.startTime,
      endTime: routeRotations.endTime,
      weekdays: routeRotations.weekdays,
      requiredConductors: routeRotations.requiredConductors,
    })
    .from(routeRotations)
    .innerJoin(routeGroups, eq(routeRotations.groupId, routeGroups.id))
    .where(eq(routeRotations.weekStart, weekStart));

  return rows.map((row) => ({
    ...toAssignedRoute(row),
    isActive: row.isActive,
    assignedVehicles: vehicleCounts.find((v) => v.routeId === row.id)?.count || 0,
    currentGroups: rotationRows.filter((r) => r.routeId === row.id),
  }));
}

function cleanRoute(input: RouteInput) {
  return {
    code: input.code.trim().toUpperCase(),
    name: input.name.trim(),
    shortName: input.shortName.trim(),
    sector: input.sector?.trim() || '',
    color: input.color?.trim() || '#2563eb',
    badgeBg: input.badgeBg?.trim() || '',
    resolution: input.resolution?.trim() || '',
    description: input.description?.trim() || '',
    distanceKm: Number.isFinite(input.distanceKm) ? Number(input.distanceKm) : 0,
    avgDurationMinutes: Number.isFinite(input.avgDurationMinutes)
      ? Math.max(0, Math.trunc(Number(input.avgDurationMinutes)))
      : 0,
    frequencyMinutes: input.frequencyMinutes?.trim() || '',
    schedule: input.schedule?.trim() || '',
    quotaUnits: Number.isFinite(input.quotaUnits) ? Math.max(0, Math.trunc(Number(input.quotaUnits))) : 0,
    coordinates: input.coordinates || [],
    geofence: input.geofence || [],
    stops: input.stops || [],
  };
}

/** Crea una ruta nueva. */
export async function createRoute(input: RouteInput, user: Actor) {
  const [created] = await db
    .insert(routes)
    .values({ ...cleanRoute(input), isActive: input.isActive ?? true })
    .returning();

  await db.insert(auditLogs).values({
    entity: 'ROUTE',
    entityId: String(created.id),
    action: 'CREATE',
    fieldName: 'Ruta',
    newValue: `${created.code} — ${created.name}`,
    userEmail: user.email,
    userName: user.name,
  });

  return toAssignedRoute(created);
}

/** Actualiza una ruta existente. */
export async function updateRoute(id: number, input: RouteInput, user: Actor) {
  const current = await db.query.routes.findFirst({ where: eq(routes.id, id) });
  if (!current) throw new Error(`La ruta #${id} no existe.`);

  const [updated] = await db
    .update(routes)
    .set({
      ...cleanRoute(input),
      isActive: input.isActive ?? current.isActive,
      updatedAt: new Date(),
    })
    .where(eq(routes.id, id))
    .returning();

  await db.insert(auditLogs).values({
    entity: 'ROUTE',
    entityId: String(id),
    action: 'UPDATE',
    fieldName: 'Ruta',
    oldValue: `${current.code} — ${current.name}`,
    newValue: `${updated.code} — ${updated.name}`,
    userEmail: user.email,
    userName: user.name,
  });

  return toAssignedRoute(updated);
}

/** Elimina una ruta; las unidades quedan sin ruta asignada. */
export async function deleteRoute(id: number, user: Actor) {
  const current = await db.query.routes.findFirst({ where: eq(routes.id, id) });
  if (!current) throw new Error(`La ruta #${id} no existe.`);

  await db.delete(routes).where(eq(routes.id, id));

  await db.insert(auditLogs).values({
    entity: 'ROUTE',
    entityId: String(id),
    action: 'DELETE',
    fieldName: 'Ruta',
    oldValue: `${current.code} — ${current.name}`,
    userEmail: user.email,
    userName: user.name,
  });
}

/** Asigna (o quita, con `null`) la ruta de una unidad. */
export async function setVehicleRoute(vehicleId: number, routeId: number | null, user: Actor) {
  const vehicle = await db.query.vehicles.findFirst({ where: eq(vehicles.id, vehicleId) });
  if (!vehicle) throw new Error(`La unidad #${vehicleId} no existe.`);

  if (routeId !== null) {
    const route = await db.query.routes.findFirst({ where: eq(routes.id, routeId) });
    if (!route) throw new Error(`La ruta #${routeId} no existe.`);
  }

  await db
    .update(vehicles)
    .set({ routeId, updatedAt: new Date() })
    .where(eq(vehicles.id, vehicleId));

  await db.insert(auditLogs).values({
    entity: 'VEHICLE',
    entityId: String(vehicleId),
    action: 'UPDATE',
    fieldName: 'Ruta asignada',
    oldValue: vehicle.routeId ? String(vehicle.routeId) : 'Sin ruta',
    newValue: routeId ? String(routeId) : 'Sin ruta',
    userEmail: user.email,
    userName: user.name,
  });

  return { vehicleId, routeId };
}

/** Lista los grupos con sus integrantes. */
export async function listRouteGroups() {
  const groups = await db.select().from(routeGroups).orderBy(asc(routeGroups.name));

  const members = await db
    .select({
      groupId: routeGroupMembers.groupId,
      personId: routeGroupMembers.personId,
      isLeader: routeGroupMembers.isLeader,
      fullName: persons.fullName,
      dni: persons.dni,
      phone: persons.phone,
    })
    .from(routeGroupMembers)
    .innerJoin(persons, eq(routeGroupMembers.personId, persons.id))
    .orderBy(asc(persons.fullName));

  return groups.map((group) => ({
    ...group,
    members: members.filter((m) => m.groupId === group.id),
  }));
}

/** Crea un grupo de conductores. */
export async function createRouteGroup(input: RouteGroupInput, user: Actor) {
  const [created] = await db
    .insert(routeGroups)
    .values({
      name: input.name.trim(),
      color: input.color?.trim() || '#0ea5e9',
      notes: input.notes?.trim() || null,
      isActive: input.isActive ?? true,
    })
    .returning();

  await db.insert(auditLogs).values({
    entity: 'ROUTE_GROUP',
    entityId: String(created.id),
    action: 'CREATE',
    fieldName: 'Grupo de conductores',
    newValue: created.name,
    userEmail: user.email,
    userName: user.name,
  });

  return created;
}

/** Actualiza un grupo de conductores. */
export async function updateRouteGroup(id: number, input: RouteGroupInput, user: Actor) {
  const current = await db.query.routeGroups.findFirst({ where: eq(routeGroups.id, id) });
  if (!current) throw new Error(`El grupo #${id} no existe.`);

  const [updated] = await db
    .update(routeGroups)
    .set({
      name: input.name.trim(),
      color: input.color?.trim() || current.color,
      notes: input.notes?.trim() || null,
      isActive: input.isActive ?? current.isActive,
      updatedAt: new Date(),
    })
    .where(eq(routeGroups.id, id))
    .returning();

  await db.insert(auditLogs).values({
    entity: 'ROUTE_GROUP',
    entityId: String(id),
    action: 'UPDATE',
    fieldName: 'Grupo de conductores',
    oldValue: current.name,
    newValue: updated.name,
    userEmail: user.email,
    userName: user.name,
  });

  return updated;
}

/** Elimina un grupo y sus integrantes (la rotación cae en cascada). */
export async function deleteRouteGroup(id: number, user: Actor) {
  const current = await db.query.routeGroups.findFirst({ where: eq(routeGroups.id, id) });
  if (!current) throw new Error(`El grupo #${id} no existe.`);

  await db.delete(routeGroups).where(eq(routeGroups.id, id));

  await db.insert(auditLogs).values({
    entity: 'ROUTE_GROUP',
    entityId: String(id),
    action: 'DELETE',
    fieldName: 'Grupo de conductores',
    oldValue: current.name,
    userEmail: user.email,
    userName: user.name,
  });
}

/** Reemplaza los integrantes de un grupo. */
export async function setRouteGroupMembers(
  groupId: number,
  members: Array<{ personId: number; isLeader?: boolean }>,
  user: Actor
) {
  const group = await db.query.routeGroups.findFirst({ where: eq(routeGroups.id, groupId) });
  if (!group) throw new Error(`El grupo #${groupId} no existe.`);

  const uniquePersonIds = Array.from(new Set(members.map((m) => m.personId)));
  if (uniquePersonIds.length > 0) {
    const found = await db
      .select({ id: persons.id })
      .from(persons)
      .where(inArray(persons.id, uniquePersonIds));
    if (found.length !== uniquePersonIds.length) {
      throw new Error('Uno de los conductores seleccionados no existe.');
    }
  }

  await db.delete(routeGroupMembers).where(eq(routeGroupMembers.groupId, groupId));
  if (uniquePersonIds.length > 0) {
    await db.insert(routeGroupMembers).values(
      uniquePersonIds.map((personId) => ({
        groupId,
        personId,
        isLeader: Boolean(members.find((m) => m.personId === personId)?.isLeader),
      }))
    );
  }

  await db.insert(auditLogs).values({
    entity: 'ROUTE_GROUP',
    entityId: String(groupId),
    action: 'UPDATE',
    fieldName: 'Integrantes del grupo',
    newValue: `${uniquePersonIds.length} conductor(es)`,
    userEmail: user.email,
    userName: user.name,
  });

  return { groupId, members: uniquePersonIds.length };
}

/** Lista la rotación de una semana (por defecto, la actual). */
export async function listRouteRotations(weekStart?: string) {
  const week = weekStart || getWeekStart();

  return db
    .select({
      id: routeRotations.id,
      routeId: routeRotations.routeId,
      groupId: routeRotations.groupId,
      weekStart: routeRotations.weekStart,
      weekdays: routeRotations.weekdays,
      startTime: routeRotations.startTime,
      endTime: routeRotations.endTime,
      requiredConductors: routeRotations.requiredConductors,
      notes: routeRotations.notes,
      routeCode: routes.code,
      routeName: routes.shortName,
      groupName: routeGroups.name,
      groupColor: routeGroups.color,
      memberCount: sql<number>`(
        select count(*)::int from route_group_members m where m.group_id = ${routeRotations.groupId}
      )`,
    })
    .from(routeRotations)
    .innerJoin(routes, eq(routeRotations.routeId, routes.id))
    .innerJoin(routeGroups, eq(routeRotations.groupId, routeGroups.id))
    .where(eq(routeRotations.weekStart, week))
    .orderBy(asc(routes.code), asc(routeGroups.name));
}

/** Crea o actualiza la asignación de un grupo a una ruta en una semana. */
export async function saveRouteRotation(input: RouteRotationInput, user: Actor) {
  const parsedWeek = new Date(`${input.weekStart}T00:00:00.000Z`);
  if (Number.isNaN(parsedWeek.getTime()) || parsedWeek.getUTCDay() !== 1) {
    throw new Error('La semana debe comenzar en lunes (YYYY-MM-DD).');
  }
  const weekStart = input.weekStart;

  const route = await db.query.routes.findFirst({ where: eq(routes.id, input.routeId) });
  if (!route) throw new Error(`La ruta #${input.routeId} no existe.`);
  const group = await db.query.routeGroups.findFirst({ where: eq(routeGroups.id, input.groupId) });
  if (!group) throw new Error(`El grupo #${input.groupId} no existe.`);

  const values = {
    routeId: input.routeId,
    groupId: input.groupId,
    weekStart,
    weekdays: input.weekdays && input.weekdays.length > 0 ? input.weekdays : [1, 2, 3, 4, 5, 6, 0],
    startTime: input.startTime || '06:00',
    endTime: input.endTime || '22:00',
    requiredConductors: Math.max(0, Math.trunc(input.requiredConductors || 0)),
    notes: input.notes?.trim() || null,
  };

  const [saved] = await db
    .insert(routeRotations)
    .values(values)
    .onConflictDoUpdate({
      target: [routeRotations.routeId, routeRotations.groupId, routeRotations.weekStart],
      set: { ...values, updatedAt: new Date() },
    })
    .returning();

  await db.insert(auditLogs).values({
    entity: 'ROUTE_ROTATION',
    entityId: String(saved.id),
    action: 'UPSERT',
    fieldName: 'Rotación semanal',
    newValue: `${group.name} → ${route.code} (semana ${weekStart})`,
    userEmail: user.email,
    userName: user.name,
  });

  return saved;
}

export async function deleteRouteRotation(id: number, user: Actor) {
  const current = await db.query.routeRotations.findFirst({ where: eq(routeRotations.id, id) });
  if (!current) throw new Error(`La rotación #${id} no existe.`);

  await db.delete(routeRotations).where(eq(routeRotations.id, id));

  await db.insert(auditLogs).values({
    entity: 'ROUTE_ROTATION',
    entityId: String(id),
    action: 'DELETE',
    fieldName: 'Rotación semanal',
    oldValue: `Semana ${current.weekStart}`,
    userEmail: user.email,
    userName: user.name,
  });
}

/**
 * Genera la rotación de la semana siguiente desplazando cada grupo a la ruta
 * siguiente (round-robin). Si la semana destino ya tiene asignaciones, no las
 * duplica.
 */
export async function rotateNextWeek(fromWeekStart: string, user: Actor) {
  const fromWeek = getWeekStart(new Date(`${fromWeekStart}T00:00:00.000Z`));
  const toWeek = addWeeks(fromWeek, 1);

  const current = await db
    .select()
    .from(routeRotations)
    .where(eq(routeRotations.weekStart, fromWeek));
  if (current.length === 0) {
    throw new Error('La semana indicada no tiene rotaciones para copiar.');
  }

  const allRoutes = await db
    .select({ id: routes.id })
    .from(routes)
    .where(eq(routes.isActive, true))
    .orderBy(asc(routes.code));
  if (allRoutes.length === 0) throw new Error('No hay rutas activas.');

  const routeOrder = new Map(allRoutes.map((r, index) => [r.id, index]));
  const existing = await db
    .select({ routeId: routeRotations.routeId, groupId: routeRotations.groupId })
    .from(routeRotations)
    .where(eq(routeRotations.weekStart, toWeek));

  let created = 0;
  for (const rotation of current) {
    const index = routeOrder.get(rotation.routeId);
    if (index === undefined) continue;
    const nextRoute = allRoutes[(index + 1) % allRoutes.length];
    const alreadyThere = existing.some(
      (e) => e.routeId === nextRoute.id && e.groupId === rotation.groupId
    );
    if (alreadyThere) continue;

    await db.insert(routeRotations).values({
      routeId: nextRoute.id,
      groupId: rotation.groupId,
      weekStart: toWeek,
      weekdays: rotation.weekdays,
      startTime: rotation.startTime,
      endTime: rotation.endTime,
      requiredConductors: rotation.requiredConductors,
      notes: rotation.notes,
    });
    created++;
  }

  await db.insert(auditLogs).values({
    entity: 'ROUTE_ROTATION',
    entityId: toWeek,
    action: 'CREATE',
    fieldName: 'Rotación automática',
    newValue: `${created} asignación(es) para la semana ${toWeek}`,
    userEmail: user.email,
    userName: user.name,
  });

  return { weekStart: toWeek, created };
}
