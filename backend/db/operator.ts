/**
 * Persistencia del Portal del Operario:
 * - Actualización de la ficha de la unidad (con auditoría y notificación).
 * - Adjuntos privados (fotos/documentos) con idempotencia.
 */

import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  persons,
  vehicleAttachments,
  vehicleDrivers,
  vehicles,
} from './schema.ts';
import { esEscrituraObsoleta } from '../utils/conflict.ts';
import { getVehicleById } from './vehicles.ts';
import {
  getNotificationRecipients,
} from '../services/notifications.service.ts';
import { sendEmail } from '../services/email.service.ts';
import { OPERATOR_ATTACHMENT_LABELS, type OperatorAttachmentType } from '../utils/validation.ts';

export interface OperatorActor {
  uid: string;
  email: string;
  name: string;
  role: string;
}

export interface OperatorUnitUpdateInput {
  plate?: string;
  brand?: string;
  modelYear?: number;
  driverFullName?: string;
  driverDni?: string;
  clientUpdatedAt?: string | null;
}

export interface OperatorNotificationResult {
  registrada: boolean;
  correo: {
    enviado: boolean;
    simulado: boolean;
    destinatarios: number;
    error?: string;
  };
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Actualiza la ficha de la unidad desde el Portal del Operario. */
export async function updateOperatorUnit(
  vehicleId: number,
  input: OperatorUnitUpdateInput,
  actor: OperatorActor,
  ipAddress?: string
): Promise<{
  changed: boolean;
  vehicle: NonNullable<Awaited<ReturnType<typeof getVehicleById>>>;
  notification: OperatorNotificationResult | null;
}> {
  const [current] = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.id, vehicleId))
    .limit(1);

  if (!current) {
    throw new HttpError(404, 'La unidad no existe.');
  }

  if (esEscrituraObsoleta(input.clientUpdatedAt, current.updatedAt?.toISOString())) {
    throw new HttpError(
      409,
      `Conflicto de versión: otra sesión modificó esta unidad el ${new Date(
        current.updatedAt!
      ).toLocaleString('es-PE')}. Recarga los datos antes de guardar.`
    );
  }

  const updates: Partial<typeof vehicles.$inferInsert> = {};
  const auditEntries: Array<{ fieldName: string; oldValue: string | null; newValue: string | null }> = [];

  if (input.plate !== undefined) {
    const plate = input.plate.trim().toUpperCase();
    if (plate !== current.plate) {
      const [duplicate] = await db
        .select({ id: vehicles.id })
        .from(vehicles)
        .where(and(eq(vehicles.plate, plate), ne(vehicles.id, vehicleId)))
        .limit(1);
      if (duplicate) {
        throw new HttpError(409, `La placa "${plate}" ya está registrada en otra unidad.`);
      }
      updates.plate = plate;
      auditEntries.push({ fieldName: 'Placa', oldValue: current.plate, newValue: plate });
    }
  }

  if (input.brand !== undefined) {
    const brand = input.brand.trim().toUpperCase();
    if (brand !== current.brand) {
      updates.brand = brand;
      auditEntries.push({ fieldName: 'Marca', oldValue: current.brand, newValue: brand });
    }
  }

  if (input.modelYear !== undefined && input.modelYear !== current.modelYear) {
    updates.modelYear = input.modelYear;
    auditEntries.push({
      fieldName: 'Año de fabricación',
      oldValue: String(current.modelYear),
      newValue: String(input.modelYear),
    });
  }

  // Conductor: se identifica por DNI. Si cambia, se conserva el historial.
  if (input.driverFullName !== undefined || input.driverDni !== undefined) {
    let currentDriver: { id: number; dni: string; fullName: string } | null = null;
    if (current.driverId) {
      const [person] = await db
        .select({ id: persons.id, dni: persons.dni, fullName: persons.fullName })
        .from(persons)
        .where(eq(persons.id, current.driverId))
        .limit(1);
      currentDriver = person ?? null;
    }

    const dni = (input.driverDni ?? currentDriver?.dni ?? '').trim();
    const fullName = (input.driverFullName ?? currentDriver?.fullName ?? '').trim();
    if (!dni || !fullName) {
      throw new HttpError(
        400,
        'Para actualizar el conductor debes enviar nombre completo y DNI.'
      );
    }

    let [person] = await db.select().from(persons).where(eq(persons.dni, dni)).limit(1);
    if (!person) {
      const inserted = await db
        .insert(persons)
        .values({ dni, fullName, status: 'ACTIVO' })
        .returning();
      person = inserted[0];
    } else if (person.fullName !== fullName) {
      await db
        .update(persons)
        .set({ fullName, updatedAt: new Date() })
        .where(eq(persons.id, person.id));
    }

    if (current.driverId !== person.id) {
      await db
        .update(vehicleDrivers)
        .set({ isCurrent: false })
        .where(
          and(eq(vehicleDrivers.vehicleId, vehicleId), eq(vehicleDrivers.isCurrent, true))
        );
      await db.insert(vehicleDrivers).values({
        vehicleId,
        personId: person.id,
        isCurrent: true,
        validFrom: new Date().toISOString().slice(0, 10),
        notes: 'Actualizado desde el Portal del Operario',
      });
      updates.driverId = person.id;

      auditEntries.push({
        fieldName: 'Conductor',
        oldValue: currentDriver
          ? `${currentDriver.fullName} (DNI ${currentDriver.dni})`
          : null,
        newValue: `${fullName} (DNI ${dni})`,
      });
    } else if (
      currentDriver &&
      (currentDriver.fullName !== fullName || currentDriver.dni !== dni)
    ) {
      auditEntries.push({
        fieldName: 'Datos del conductor',
        oldValue: `${currentDriver.fullName} (DNI ${currentDriver.dni})`,
        newValue: `${fullName} (DNI ${dni})`,
      });
    }
  }

  const changed = Object.keys(updates).length > 0 || auditEntries.length > 0;
  if (!changed) {
    const vehicle = await getVehicleById(vehicleId);
    return { changed: false, vehicle: vehicle!, notification: null };
  }

  if (Object.keys(updates).length > 0) {
    await db
      .update(vehicles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(vehicles.id, vehicleId));
  }

  const summary =
    auditEntries.map((e) => `${e.fieldName}: ${e.newValue ?? '(vacío)'}`).join('; ') ||
    'Sin cambios de campos';

  for (const entry of auditEntries) {
    await db.insert(auditLogs).values({
      vehicleId,
      padronNumber: current.padronNumber,
      entity: 'VEHICLE',
      entityId: String(vehicleId),
      action: 'UPDATE',
      fieldName: entry.fieldName,
      oldValue: entry.oldValue,
      newValue: entry.newValue,
      reason: 'Actualización desde el Portal del Operario',
      ipAddress: ipAddress || null,
      userEmail: actor.email,
      userName: actor.name,
    });
  }

  // Notificación a la administración: constancia en auditoría + correo si está configurado.
  await db.insert(auditLogs).values({
    vehicleId,
    padronNumber: current.padronNumber,
    entity: 'NOTIFICATION',
    entityId: String(vehicleId),
    action: 'OPERATOR_NOTIFICATION',
    fieldName: 'Cambios informados por el operario',
    oldValue: null,
    newValue: summary,
    reason: `Padrón ${current.padronNumber} · ${actor.name} <${actor.email}>`,
    ipAddress: ipAddress || null,
    userEmail: actor.email,
    userName: actor.name,
  });

  const destinatarios = getNotificationRecipients();
  let correo: OperatorNotificationResult['correo'];
  if (destinatarios.length === 0) {
    correo = {
      enviado: false,
      simulado: false,
      destinatarios: 0,
      error: 'No hay destinatarios configurados (NOTIFICATION_RECIPIENTS).',
    };
  } else {
    const result = await sendEmail({
      to: destinatarios,
      subject: `Portal del Operario · cambios en unidad ${current.padronNumber} (${current.plate})`,
      text: [
        `${actor.name} (${actor.email}) actualizó la ficha de la unidad ${current.padronNumber} / ${current.plate}.`,
        '',
        'Cambios:',
        ...auditEntries.map((e) => `- ${e.fieldName}: ${e.oldValue ?? '(vacío)'} → ${e.newValue ?? '(vacío)'}`),
        '',
        'Revisa el padrón vehicular para verificar la información.',
      ].join('\n'),
    });
    correo = {
      enviado: result.enviado,
      simulado: result.simulado,
      destinatarios: destinatarios.length,
      ...(result.error ? { error: result.error } : {}),
    };
  }

  const vehicle = await getVehicleById(vehicleId);
  return {
    changed: true,
    vehicle: vehicle!,
    notification: { registrada: true, correo },
  };
}

// ---------------------------------------------------------------------------
// Adjuntos
// ---------------------------------------------------------------------------

export type AttachmentMeta = {
  id: number;
  vehicleId: number;
  type: OperatorAttachmentType;
  label: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByName: string;
  createdAt: string;
};

type AttachmentRow = typeof vehicleAttachments.$inferSelect;
/** Columnas mínimas para serializar los metadatos (sin el contenido base64). */
type AttachmentMetaRow = Pick<
  AttachmentRow,
  | 'id'
  | 'vehicleId'
  | 'type'
  | 'label'
  | 'fileName'
  | 'mimeType'
  | 'sizeBytes'
  | 'uploadedByName'
  | 'createdAt'
>;

function toMeta(row: AttachmentMetaRow): AttachmentMeta {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    type: row.type as OperatorAttachmentType,
    label: row.label,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    uploadedByName: row.uploadedByName,
    createdAt: row.createdAt ? row.createdAt.toISOString() : new Date().toISOString(),
  };
}

const META_COLUMNS = {
  id: vehicleAttachments.id,
  vehicleId: vehicleAttachments.vehicleId,
  type: vehicleAttachments.type,
  label: vehicleAttachments.label,
  fileName: vehicleAttachments.fileName,
  mimeType: vehicleAttachments.mimeType,
  sizeBytes: vehicleAttachments.sizeBytes,
  uploadedByName: vehicleAttachments.uploadedByName,
  createdAt: vehicleAttachments.createdAt,
};

export async function listOperatorAttachments(vehicleId: number): Promise<AttachmentMeta[]> {
  const rows = await db
    .select(META_COLUMNS)
    .from(vehicleAttachments)
    .where(eq(vehicleAttachments.vehicleId, vehicleId))
    .orderBy(desc(vehicleAttachments.createdAt), desc(vehicleAttachments.id));
  return rows.map((row) => toMeta(row));
}

export async function getOperatorAttachmentFull(id: number): Promise<AttachmentRow | null> {
  const [row] = await db
    .select()
    .from(vehicleAttachments)
    .where(eq(vehicleAttachments.id, id))
    .limit(1);
  return row ?? null;
}

export async function createOperatorAttachment(input: {
  vehicleId: number;
  padronNumber: string;
  type: OperatorAttachmentType;
  label?: string;
  fileName: string;
  mimeType: string;
  base64: string;
  sizeBytes: number;
  actor: OperatorActor;
  clientOperationId?: string;
  ipAddress?: string;
}): Promise<{ attachment: AttachmentMeta; created: boolean }> {
  if (input.clientOperationId) {
    const [existing] = await db
      .select(META_COLUMNS)
      .from(vehicleAttachments)
      .where(
        and(
          eq(vehicleAttachments.vehicleId, input.vehicleId),
          eq(vehicleAttachments.clientOperationId, input.clientOperationId)
        )
      )
      .limit(1);
    if (existing) {
      return { attachment: toMeta(existing), created: false };
    }
  }

  const label =
    input.label?.trim() || OPERATOR_ATTACHMENT_LABELS[input.type] || 'Documento';

  const [row] = await db
    .insert(vehicleAttachments)
    .values({
      vehicleId: input.vehicleId,
      type: input.type,
      label,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      data: input.base64,
      uploadedByUid: input.actor.uid,
      uploadedByName: input.actor.name,
      uploadedByEmail: input.actor.email,
      clientOperationId: input.clientOperationId || null,
    })
    .returning();

  await db.insert(auditLogs).values({
    vehicleId: input.vehicleId,
    padronNumber: input.padronNumber,
    entity: 'DOCUMENT',
    entityId: String(row.id),
    action: 'CREATE',
    fieldName: 'Adjunto del operario',
    oldValue: null,
    newValue: `${label} (${input.type}, ${Math.round(input.sizeBytes / 1024)} KB)`,
    reason: 'Subida desde el Portal del Operario',
    ipAddress: input.ipAddress || null,
    userEmail: input.actor.email,
    userName: input.actor.name,
  });

  return { attachment: toMeta(row), created: true };
}

export async function deleteOperatorAttachment(
  id: number,
  actor: OperatorActor,
  ipAddress?: string
): Promise<{ deleted: boolean; attachment?: AttachmentMeta }> {
  const [row] = await db
    .select({ ...META_COLUMNS, padronNumber: vehicles.padronNumber })
    .from(vehicleAttachments)
    .innerJoin(vehicles, eq(vehicleAttachments.vehicleId, vehicles.id))
    .where(eq(vehicleAttachments.id, id))
    .limit(1);

  if (!row) return { deleted: false };

  await db.delete(vehicleAttachments).where(eq(vehicleAttachments.id, id));

  await db.insert(auditLogs).values({
    vehicleId: row.vehicleId,
    padronNumber: row.padronNumber,
    entity: 'DOCUMENT',
    entityId: String(id),
    action: 'DELETE',
    fieldName: 'Adjunto del operario',
    oldValue: `${row.label} (${row.type}, ${Math.round(row.sizeBytes / 1024)} KB)`,
    newValue: null,
    reason: 'Eliminación desde el Portal del Operario',
    ipAddress: ipAddress || null,
    userEmail: actor.email,
    userName: actor.name,
  });

  return { deleted: true, attachment: toMeta(row) };
}
