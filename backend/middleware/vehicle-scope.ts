/**
 * Alcance de visibilidad del padrón vehicular por cuenta.
 *
 * Regla:
 * - Roles privilegiados (admin, developer, gerente): ven todas las unidades.
 * - Cuentas con `assignedPadron`: solo ven (y operan sobre) su unidad asignada.
 * - Operario sin padrón asignado: no ve ninguna unidad (403).
 * - Resto de roles no privilegiados: el acceso lo decide `requireModule`.
 *
 * Es una capa de autorización a nivel de registro: se aplica SIEMPRE en el
 * servidor, también en accesos directos por ID.
 */

import { isPrivilegedRole } from '../../shared/roles.ts';
import { normalizePadron } from './auth.ts';

export interface ScopeUser {
  uid?: string;
  role?: string;
  assignedPadron?: string | null;
}

export interface VehicleScope {
  /** `true` solo para roles con control total. */
  unrestricted: boolean;
  /** N.º de padrón al que queda limitada la cuenta (en mayúsculas). */
  padron: string | null;
}

export function getVehicleScope(user?: ScopeUser | null): VehicleScope {
  if (!user?.role) {
    return { unrestricted: false, padron: null };
  }

  if (isPrivilegedRole(user.role)) {
    return { unrestricted: true, padron: null };
  }

  const assigned = normalizePadron(user.assignedPadron);
  if (assigned) {
    return { unrestricted: false, padron: assigned };
  }

  if (user.role === 'operator') {
    // Operario sin unidad asignada: sin acceso a datos del padrón.
    return { unrestricted: false, padron: null };
  }

  return { unrestricted: true, padron: null };
}

/** ¿Puede la cuenta consultar/operar sobre una unidad con este padrón? */
export function canAccessPadron(scope: VehicleScope, padronNumber?: string | null): boolean {
  if (scope.unrestricted) return true;
  if (!scope.padron) return false;
  return normalizePadron(padronNumber) === scope.padron;
}
