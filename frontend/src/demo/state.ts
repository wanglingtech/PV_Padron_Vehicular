/**
 * Estado compartido del backend sintético del MODO DEMO.
 *
 * Todo vive en memoria del navegador: al recargar la página se vuelve a crear
 * el estado inicial con los datos ficticios de `seed.ts`.
 */

import { isPrivilegedRole } from '../../../shared/roles.ts';
import type { CurrentUser, SystemModuleId } from '../types/index.ts';
import { createDemoState, demoIso, type DemoState, type DemoUserRecord } from './seed.ts';

let state: DemoState = createDemoState();

/** Estado actual del backend sintético. */
export function getState(): DemoState {
  return state;
}

/** Reinicia los datos sintéticos y cierra la sesión simulada. */
export function resetDemoState(): void {
  state = createDemoState();
}

/** Error HTTP que el enrutador transforma en `{ error: mensaje }`. */
export class DemoHttpError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'DemoHttpError';
    this.status = status;
    this.code = code;
  }
}

/** Respuesta JSON con el mismo contrato que el backend Express. */
export function json(
  data: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

/** Siguiente id numérico de una colección. */
export function nextId(items: Array<{ id: number }>): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

/** Usuario autenticado o `null` (sin lanzar error). */
export function tryCurrentUser(): DemoUserRecord | null {
  const s = getState();
  if (!s.currentUid) return null;
  const user = s.users.find((u) => u.uid === s.currentUid);
  return user && user.isActive ? user : null;
}

/** Exige sesión activa. */
export function requireUser(): DemoUserRecord {
  const user = tryCurrentUser();
  if (!user) {
    throw new DemoHttpError(401, 'No autenticado. Inicia sesión para continuar.');
  }
  return user;
}

/** Indica si el rol tiene privilegios totales (admin, developer, gerente). */
export function isPrivileged(user: Pick<DemoUserRecord, 'role'>): boolean {
  return isPrivilegedRole(user.role);
}

/** Exige rol privilegiado (Administrador, Programador o Gerente). */
export function requirePrivileged(): DemoUserRecord {
  const user = requireUser();
  if (!isPrivileged(user)) {
    throw new DemoHttpError(
      403,
      'Permiso denegado: esta acción requiere rol de Administrador, Programador o Gerente.'
    );
  }
  return user;
}

/** Réplica de `requireModule` del backend: privilegiados pasan siempre. */
export function assertModule(
  user: DemoUserRecord,
  moduleId: SystemModuleId,
  mode: 'read' | 'write' = 'read'
): void {
  if (isPrivileged(user)) return;

  const role = getState().roles.find((r) => r.id === user.role);
  if (!role) {
    throw new DemoHttpError(
      403,
      `El rol "${user.role}" no está registrado o no tiene permisos asignados.`
    );
  }

  const granted = role.permissions[moduleId];
  const allowed = mode === 'write' ? granted === 'write' : granted === 'read' || granted === 'write';
  if (!allowed) {
    throw new DemoHttpError(
      403,
      `Permiso denegado: el rol "${role.name}" no tiene acceso de ${
        mode === 'write' ? 'escritura' : 'lectura'
      } al módulo "${moduleId}".`
    );
  }
}

/** Forma pública del usuario autenticado (`CurrentUser`). */
export function toCurrentUser(user: DemoUserRecord): CurrentUser {
  return {
    uid: user.uid,
    email: user.email,
    name: user.name,
    role: user.role,
    ...(user.assignedPadron ? { assignedPadron: user.assignedPadron } : {}),
  };
}

/** Usuario para listados administrativos (nunca incluye contraseña). */
export function toPublicUser(user: DemoUserRecord) {
  return {
    id: user.id,
    uid: user.uid,
    email: user.email,
    name: user.name,
    role: user.role,
    assignedPadron: user.assignedPadron,
    isActive: user.isActive,
    createdAt: user.createdAt,
  };
}

/** Registra una entrada en la bitácora de auditoría sintética. */
export function addAuditLog(
  entry: {
    vehicleId?: number | null;
    padronNumber?: string | null;
    entity: string;
    entityId?: string | null;
    action: string;
    fieldName: string;
    oldValue?: string | null;
    newValue?: string | null;
    reason?: string | null;
  },
  user?: DemoUserRecord
): void {
  const s = getState();
  const actor = user ?? tryCurrentUser();
  s.auditLogs.unshift({
    id: nextId(s.auditLogs),
    vehicleId: entry.vehicleId ?? null,
    padronNumber: entry.padronNumber ?? null,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    action: entry.action,
    fieldName: entry.fieldName,
    oldValue: entry.oldValue ?? null,
    newValue: entry.newValue ?? null,
    reason: entry.reason ?? null,
    ipAddress: '127.0.0.1',
    userEmail: actor?.email ?? 'sistema@demo.local',
    userName: actor?.name ?? 'Sistema (demo)',
    createdAt: demoIso(0),
  });
}

/** Teléfono válido para WhatsApp (9 dígitos o 11 empezando por 51). */
export function isValidWhatsAppPhone(phone?: string | null): boolean {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length === 9 || (digits.length === 11 && digits.startsWith('51'));
}
