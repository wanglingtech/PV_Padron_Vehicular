/**
 * Directorio de contactos telefónicos (usuarios del sistema y personas del padrón).
 *
 * Consolida usuarios activos y conductores/propietarios en una lista única con
 * filtros por rol, búsqueda y paginación.
 */

import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, persons, users } from '../db/schema.ts';
import { getPersonsList } from '../db/vehicles.ts';

export interface ContactSummary {
  id: string;
  sourceType: 'user' | 'person';
  sourceId: number;
  fullName: string;
  phone: string;
  /** `false` cuando no hay un celular válido para WhatsApp. */
  hasPhone: boolean;
  role: string;
  roleLabel: string;
  badgeColor: string;
  photoIdentifier: string;
  status: string;
  assignedPadron: string | null;
}

export interface ContactsResult {
  contacts: ContactSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  rolesSummary: Record<string, number>;
}

/** Etiqueta y color del badge según el rol del usuario del sistema. */
function describeUserRole(role: string): { roleLabel: string; badgeColor: string } {
  const rLower = (role || '').toLowerCase();

  if (rLower === 'admin') return { roleLabel: 'Administrador', badgeColor: 'blue' };
  if (rLower === 'tesorero') return { roleLabel: 'Tesorero / Finanzas', badgeColor: 'emerald' };
  if (rLower === 'fiscalizador') return { roleLabel: 'Fiscalizador de Ruta', badgeColor: 'purple' };
  if (rLower === 'operator') return { roleLabel: 'Operario de Turno', badgeColor: 'amber' };
  return { roleLabel: 'Personal Administrativo', badgeColor: 'indigo' };
}

/** Clasifica a una persona según su relación con el padrón. */
function describePersonRole(person: {
  drivenCount?: number;
  ownedCount?: number;
}): { role: string; roleLabel: string; badgeColor: string } {
  const hasDriven = (person.drivenCount || 0) > 0;
  const hasOwned = (person.ownedCount || 0) > 0;

  if (hasDriven && hasOwned) {
    return { role: 'socio_conductor', roleLabel: 'Socio Conductor', badgeColor: 'teal' };
  }
  if (hasDriven) {
    return { role: 'conductor', roleLabel: 'Conductor Titular', badgeColor: 'emerald' };
  }
  if (hasOwned) {
    return { role: 'propietario', roleLabel: 'Socio Propietario', badgeColor: 'blue' };
  }
  return { role: 'asociado', roleLabel: 'Asociado', badgeColor: 'slate' };
}

/**
 * Un número es contactable por WhatsApp cuando tiene 9 dígitos (celular Perú)
 * o 11 empezando por 51. No se inventan números: sin dato, el contacto queda
 * marcado como `hasPhone: false` y la interfaz deshabilita el envío.
 */
export function isValidWhatsAppPhone(phone?: string | null): boolean {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length === 9 || (digits.length === 11 && digits.startsWith('51'));
}

/** Normaliza el teléfono que se guarda: vacío se convierte en `null`. */
function cleanPhone(phone?: string | null): string | null {
  const value = String(phone || '').trim();
  return value === '' ? null : value;
}

/**
 * Lista el directorio de contactos con filtros y paginación.
 *
 * @param search Texto libre sobre nombre o teléfono.
 * @param roleFilter Rol a filtrar (`ALL` para todos).
 * @param page Página actual (1-based).
 * @param limit Cantidad por página (tope 100).
 */
export async function listContacts(options: {
  search?: string;
  roleFilter?: string;
  page: number;
  limit: number;
}): Promise<ContactsResult> {
  const search = (options.search || '').toLowerCase().trim();
  const roleFilter = (options.roleFilter || 'ALL').trim();
  const page = Math.max(1, options.page);
  const limit = Math.max(1, Math.min(100, options.limit));

  // 1. Obtener usuarios del sistema (Administradores, Tesoreros, Fiscalizadores, Operadores)
  const systemUsersList = await db.select().from(users);

  // 2. Obtener personas (Conductores, Socios Propietarios)
  const personsList = await getPersonsList({});

  const contactsMap = new Map<string, ContactSummary>();

  // Mapear Usuarios
  for (const u of systemUsersList) {
    if (!u.isActive) continue;

    const { roleLabel, badgeColor } = describeUserRole(u.role);

    // Buscar si existe teléfono en persons con nombre similar
    const matchedPerson = personsList.find(
      (p) => p.fullName.toLowerCase() === u.name.toLowerCase()
    );

    const phone =
      (matchedPerson?.phone && matchedPerson.phone.trim()) ||
      (u.phone && u.phone.trim()) ||
      '';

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

  // Mapear Personas (Conductores y Socios)
  for (const p of personsList) {
    if (p.status !== 'ACTIVO') continue;

    const { role, roleLabel, badgeColor } = describePersonRole(p);

    const phone =
      p.phone && p.phone.trim().length >= 6 ? p.phone.trim() : '';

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
        assignedPadron: p.drivenVehicles?.[0]?.padronNumber || p.ownedVehicles?.[0]?.padronNumber || null,
      });
    }
  }

  const allContacts = Array.from(contactsMap.values());

  // Conteo por roles para los filtros
  const rolesSummary: Record<string, number> = {
    ALL: allContacts.length,
  };

  for (const c of allContacts) {
    const r = c.role.toLowerCase();
    rolesSummary[r] = (rolesSummary[r] || 0) + 1;
  }

  // Filtrar por término de búsqueda (nombre completo o teléfono)
  let filtered = allContacts;
  if (search) {
    filtered = filtered.filter(
      (c) =>
        c.fullName.toLowerCase().includes(search) ||
        c.phone.replace(/\D/g, '').includes(search.replace(/\D/g, ''))
    );
  }

  // Filtrar por rol
  if (roleFilter !== 'ALL') {
    const rfLower = roleFilter.toLowerCase();
    filtered = filtered.filter((c) => {
      const cRole = c.role.toLowerCase();
      if (rfLower === 'conductor') {
        return cRole === 'conductor' || cRole === 'socio_conductor';
      }
      if (rfLower === 'propietario') {
        return cRole === 'propietario' || cRole === 'socio_conductor';
      }
      if (rfLower === 'admin' || rfLower === 'administrador') {
        return cRole === 'admin';
      }
      return cRole === rfLower;
    });
  }

  // Ordenar alfabéticamente por nombre completo
  filtered.sort((a, b) => a.fullName.localeCompare(b.fullName));

  // Paginación
  const total = filtered.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const startIndex = (page - 1) * limit;
  const paginatedContacts = filtered.slice(startIndex, startIndex + limit);

  return {
    contacts: paginatedContacts,
    total,
    page,
    limit,
    totalPages,
    rolesSummary,
  };
}

/**
 * Guarda o limpia el teléfono de un contacto del directorio.
 *
 * Acepta tanto cuentas del sistema (`user`) como personas del padrón
 * (`person`). La validación del formato la hace Zod en la ruta; aquí solo se
 * persiste el valor ya limpio.
 */
export async function updateContactPhone(options: {
  sourceType: 'user' | 'person';
  sourceId: number;
  phone: string;
  user: { email: string; name: string };
}): Promise<{ phone: string; hasPhone: boolean }> {
  const phone = cleanPhone(options.phone);

  if (options.sourceType === 'user') {
    const current = await db.query.users.findFirst({ where: eq(users.id, options.sourceId) });
    if (!current) throw new Error(`La cuenta #${options.sourceId} no existe.`);

    await db
      .update(users)
      .set({ phone })
      .where(eq(users.id, options.sourceId));

    // El directorio fusiona la cuenta con la persona homónima del padrón: se
    // actualiza también esa ficha para que el cambio sea visible al instante.
    const matchedPerson = await db.query.persons.findFirst({
      where: sql`lower(${persons.fullName}) = lower(${current.name})`,
    });
    if (matchedPerson) {
      await db
        .update(persons)
        .set({ phone, updatedAt: new Date() })
        .where(eq(persons.id, matchedPerson.id));
    }

    await db.insert(auditLogs).values({
      entity: 'USER',
      entityId: String(options.sourceId),
      action: 'UPDATE',
      fieldName: 'Teléfono de contacto',
      oldValue: current.phone || 'Sin número',
      newValue: phone || 'Sin número',
      userEmail: options.user.email,
      userName: options.user.name,
    });
  } else {
    const current = await db.query.persons.findFirst({ where: eq(persons.id, options.sourceId) });
    if (!current) throw new Error(`La persona #${options.sourceId} no existe.`);

    await db
      .update(persons)
      .set({ phone, updatedAt: new Date() })
      .where(eq(persons.id, options.sourceId));

    await db.insert(auditLogs).values({
      entity: 'PERSON',
      entityId: String(options.sourceId),
      action: 'UPDATE',
      fieldName: 'Teléfono de contacto',
      oldValue: current.phone || 'Sin número',
      newValue: phone || 'Sin número',
      userEmail: options.user.email,
      userName: options.user.name,
    });
  }

  return { phone: phone || '', hasPhone: isValidWhatsAppPhone(phone) };
}
