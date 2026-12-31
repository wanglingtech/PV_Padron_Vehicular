/**
 * Inicio de sesión con Google (Google Identity Services).
 *
 * El frontend obtiene un ID token (JWT firmado por Google) y lo envía a
 * `POST /api/auth/google`. Aquí se verifica la firma y la audiencia contra
 * `GOOGLE_CLIENT_ID` con `google-auth-library`; nunca se confía en el correo
 * que envíe el navegador.
 *
 * Política de roles (RBAC):
 * - Los correos de `GOOGLE_OWNER_EMAILS` reciben/consolidan el rol
 *   `developer` (nunca se rebaja a un `admin` existente).
 * - Las cuentas ya existentes conservan el rol que les asignó la
 *   administración; solo se enlazan con su `google_sub`.
 * - Las cuentas nuevas reciben `GOOGLE_DEFAULT_ROLE` (por defecto `operator`),
 *   que nunca puede ser un rol privilegiado.
 * - Las cuentas desactivadas no pueden entrar.
 */

import { OAuth2Client } from 'google-auth-library';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  getGoogleClientId,
  getGoogleDefaultRole,
  getGoogleOwnerEmails,
} from '../config/env.ts';
import { isPrivilegedRole } from '../../shared/roles.ts';
import type { UserRow } from './auth.service.ts';

/** Identidad mínima extraída de un ID token de Google ya verificado. */
export interface GoogleIdentity {
  sub: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

/** Función que verifica un ID token; sustituible en pruebas. */
export type GoogleTokenVerifier = (
  credential: string,
  clientId: string
) => Promise<GoogleIdentity | null>;

/** Error con código HTTP para traducir a respuestas de la API. */
export class GoogleAuthError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'GoogleAuthError';
    this.status = status;
    this.code = code;
  }
}

const defaultVerifier: GoogleTokenVerifier = async (credential, clientId) => {
  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) return null;
  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: payload.name?.trim() || payload.email,
    emailVerified: payload.email_verified === true && (payload.email.toLowerCase().endsWith('@gmail.com') || !!payload.hd),
  };
};

let verifier: GoogleTokenVerifier = defaultVerifier;

/** Permite inyectar un verificador falso en las pruebas (pasar `null` restaura el real). */
export function setGoogleTokenVerifier(next: GoogleTokenVerifier | null): void {
  verifier = next ?? defaultVerifier;
}

/** Configuración pública que el frontend necesita para pintar el botón de Google. */
export function getGoogleProviderConfig(): { enabled: boolean; clientId: string | null } {
  const clientId = getGoogleClientId();
  return { enabled: Boolean(clientId), clientId: clientId || null };
}

/**
 * Verifica el ID token y devuelve (o crea) el usuario en la base de datos.
 *
 * Lanza `GoogleAuthError` con el estado HTTP adecuado si el token no es
 * válido o la cuenta no puede iniciar sesión.
 */
export async function authenticateWithGoogle(credential: string): Promise<UserRow> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new GoogleAuthError(
      'El inicio de sesión con Google no está configurado en este servidor.',
      503,
      'NOT_CONFIGURED'
    );
  }

  let identity: GoogleIdentity | null = null;
  try {
    identity = await verifier(credential, clientId);
  } catch {
    // Los errores del verificador pueden incluir el token completo.
    console.warn('[google-auth] Credencial rechazada.');
    identity = null;
  }

  if (!identity || !identity.sub || !identity.email) {
    throw new GoogleAuthError(
      'No se pudo verificar la cuenta de Google. Inténtalo de nuevo.',
      401,
      'INVALID_TOKEN'
    );
  }

  if (!identity.emailVerified) {
    throw new GoogleAuthError(
      'Tu correo de Google no está verificado; no se puede iniciar sesión.',
      403,
      'EMAIL_NOT_VERIFIED'
    );
  }

  const email = identity.email.trim().toLowerCase();
  const ownerEmails = getGoogleOwnerEmails();
  const isOwner = ownerEmails.includes(email);

  const findById = async () => {
    const [row] = await db.select().from(users).where(eq(users.googleSub, identity!.sub)).limit(1);
    return row ?? null;
  };

  const findByEmail = async () => {
    const [row] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);
    return row ?? null;
  };

  // 1. Cuenta ya enlazada por `google_sub`.
  let user = await findById();

  if (user) {
    if (!user.isActive) {
      throw new GoogleAuthError(
        'Tu cuenta está desactivada. Contacta al administrador del sistema.',
        403,
        'ACCOUNT_DISABLED'
      );
    }
    if (isOwner && !isPrivilegedRole(user.role)) {
      const [updated] = await db
        .update(users)
        .set({ role: 'developer' })
        .where(eq(users.id, user.id))
        .returning();
      user = updated;
    }
    return user;
  }

  // 2. Cuenta existente creada por la administración (enlace por correo).
  const existing = await findByEmail();
  if (existing) {
    if (!existing.isActive) {
      throw new GoogleAuthError(
        'Tu cuenta está desactivada. Contacta al administrador del sistema.',
        403,
        'ACCOUNT_DISABLED'
      );
    }
    if (existing.googleSub && existing.googleSub !== identity.sub) {
      throw new GoogleAuthError(
        'Esta cuenta ya está vinculada a otra cuenta de Google.',
        409,
        'ACCOUNT_ALREADY_LINKED'
      );
    }

    const nextRole =
      isOwner && !isPrivilegedRole(existing.role) ? 'developer' : existing.role;

    const [linked] = await db
      .update(users)
      .set({ googleSub: identity.sub, role: nextRole })
      .where(and(eq(users.id, existing.id), eq(users.isActive,true), eq(users.role,existing.role),
        sql`lower(${users.email}) = ${email} and (${users.googleSub} is null or ${users.googleSub} = ${identity.sub})`))
      .returning();
    if (!linked) throw new GoogleAuthError('Cuenta modificada. Vuelve a iniciar sesión.',409,'ACCOUNT_ALREADY_LINKED');
    return linked;
  }

  // 3. Cuenta nueva: rol por defecto de bajo privilegio (nunca admin/gerente).
  const role = isOwner ? 'developer' : getGoogleDefaultRole();
  const newUid = `google-${identity.sub}`;

  try {
    const [created] = await db
      .insert(users)
      .values({
        uid: newUid,
        email,
        name: identity.name,
        // Las cuentas de Google no tienen contraseña local: el acceso es solo
        // mediante Google. `authenticateUser` rechaza valores nulos.
        password: null,
        role,
        isActive: true,
        googleSub: identity.sub,
      })
      .returning();
    return created;
  } catch (error) {
    // Posible condición de carrera: otra petición creó la cuenta a la vez.
    const raced = await findById();
    if (raced?.isActive) return raced;
    throw error;
  }
}
