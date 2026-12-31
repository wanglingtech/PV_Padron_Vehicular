/**
 * Inicio de sesión con Google: verificación del ID token y política de roles.
 *
 * Se inyecta un verificador falso (`setGoogleTokenVerifier`) para no depender
 * de Google en las pruebas; la verificación real usa `google-auth-library`.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { inArray, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  setGoogleTokenVerifier,
  type GoogleIdentity,
} from '../services/google-auth.service.ts';
import { DEMO, getApp } from './helpers.ts';

const CLIENT_ID = 'pruebas.apps.googleusercontent.com';
/** Correos creados por esta prueba (se eliminan al terminar). */
const TEST_EMAILS = [
  'nuevo.google@example.com',
  'dueno.google@example.com',
  'inactivo.google@example.com',
  'vinculado.google@example.com',
];

/** Identidades simuladas por credencial. */
const identities: Record<string, GoogleIdentity> = {
  'token-nuevo': {
    sub: 'sub-nuevo-001',
    email: 'nuevo.google@example.com',
    name: 'Nuevo Usuario Google',
    emailVerified: true,
  },
  'token-dueno': {
    sub: 'sub-dueno-001',
    email: 'dueno.google@example.com',
    name: 'Dueño del Sistema',
    emailVerified: true,
  },
  'token-admin-existente': {
    sub: 'sub-admin-001',
    email: DEMO.admin.email,
    name: 'Carlos Mendoza',
    emailVerified: true,
  },
  'token-operador-existente': {
    sub: 'sub-operador-001',
    email: DEMO.operator.email,
    name: 'Juan Quispe',
    emailVerified: true,
  },
  'token-inactivo': {
    sub: 'sub-inactivo-001',
    email: 'inactivo.google@example.com',
    name: 'Cuenta Inactiva',
    emailVerified: true,
  },
  'token-vinculado': {
    sub: 'sub-distinto-999',
    email: 'vinculado.google@example.com',
    name: 'Cuenta Ya Vinculada',
    emailVerified: true,
  },
  'token-no-verificado': {
    sub: 'sub-noverificado-001',
    email: 'noverificado.google@example.com',
    name: 'Correo Sin Verificar',
    emailVerified: false,
  },
};

describe('Autenticación con Google', () => {
  let app: Express;
  const originalEnv = {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_OWNER_EMAILS: process.env.GOOGLE_OWNER_EMAILS,
    GOOGLE_DEFAULT_ROLE: process.env.GOOGLE_DEFAULT_ROLE,
  };

  beforeAll(async () => {
    app = await getApp();

    await db.delete(users).where(inArray(users.email, TEST_EMAILS));

    // Cuenta desactivada y cuenta ya vinculada a otra identidad de Google.
    await db.insert(users).values([
      {
        uid: 'google-inactivo-test',
        email: 'inactivo.google@example.com',
        name: 'Cuenta Inactiva',
        password: null,
        role: 'operator',
        isActive: false,
        googleSub: 'sub-inactivo-001',
      },
      {
        uid: 'google-vinculado-test',
        email: 'vinculado.google@example.com',
        name: 'Cuenta Ya Vinculada',
        password: null,
        role: 'operator',
        isActive: true,
        googleSub: 'sub-original-000',
      },
    ]);

    setGoogleTokenVerifier(async (credential) => identities[credential] ?? null);
  });

  afterAll(async () => {
    setGoogleTokenVerifier(null);
    await db.delete(users).where(inArray(users.email, TEST_EMAILS));
    // Deshacer el enlace de las cuentas demo usadas en la prueba.
    await db
      .update(users)
      .set({ googleSub: null })
      .where(inArray(users.email, [DEMO.admin.email, DEMO.operator.email]));
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('expone el proveedor solo cuando hay Client ID configurado', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    const off = await request(app).get('/api/auth/providers');
    expect(off.status).toBe(200);
    expect(off.body.google).toEqual({ enabled: false, clientId: null });

    const sinConfigurar = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-nuevo' });
    expect(sinConfigurar.status).toBe(503);

    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    const on = await request(app).get('/api/auth/providers');
    expect(on.body.google).toEqual({ enabled: true, clientId: CLIENT_ID });
  });

  it('rechaza credenciales inválidas, correos sin verificar y tokens demasiado cortos', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;

    const corto = await request(app).post('/api/auth/google').send({ credential: 'abc' });
    expect(corto.status).toBe(400);

    const invalido = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-que-no-existe-en-el-mapa' });
    expect(invalido.status).toBe(401);

    const sinVerificar = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-no-verificado' });
    expect(sinVerificar.status).toBe(403);
    expect(sinVerificar.body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('crea una cuenta nueva con el rol por defecto (nunca administrador)', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    process.env.GOOGLE_OWNER_EMAILS = 'dueno.google@example.com';
    // Aunque se intente configurar un rol privilegiado, se degrada a operator.
    process.env.GOOGLE_DEFAULT_ROLE = 'admin';

    const response = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-nuevo' });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe('nuevo.google@example.com');
    expect(response.body.user.role).toBe('operator');
    expect(response.body.user.password).toBeUndefined();
    expect(response.body.user.googleSub).toBeUndefined();
    expect(typeof response.body.token).toBe('string');
    expect(String(response.headers['set-cookie'])).toContain('padron_session=');

    // El token sirve para la sesión normal.
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${response.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('operator');
    expect(me.body.user.pendingAssignment).toBe(true);
    await request(app).get('/api/persons')
      .set('Authorization', `Bearer ${response.body.token}`).expect(403);

    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.email, 'nuevo.google@example.com'));
    expect(row.googleSub).toBe('sub-nuevo-001');
    expect(row.password).toBeNull();
  });

  it('otorga developer al correo propietario de GOOGLE_OWNER_EMAILS', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    process.env.GOOGLE_OWNER_EMAILS = 'dueno.google@example.com';
    delete process.env.GOOGLE_DEFAULT_ROLE;

    const response = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-dueno' });
    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe('developer');

    // Al volver a entrar, conserva su rol y no duplica la cuenta.
    const again = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-dueno' });
    expect(again.status).toBe(200);
    expect(again.body.user.role).toBe('developer');
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, 'dueno.google@example.com'));
    expect(rows).toHaveLength(1);
  });

  it('enlaza por correo una cuenta existente y respeta su rol', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    process.env.GOOGLE_OWNER_EMAILS = 'dueno.google@example.com';

    const adminRes = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-admin-existente' });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.user.role).toBe('admin');

    const opRes = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-operador-existente' });
    expect(opRes.status).toBe(200);
    expect(opRes.body.user.role).toBe('operator');
    expect(opRes.body.user.assignedPadron).toBe('PAD-004');

    const [adminRow] = await db
      .select()
      .from(users)
      .where(eq(users.email, DEMO.admin.email));
    expect(adminRow.googleSub).toBe('sub-admin-001');
  });

  it('bloquea cuentas desactivadas y correos vinculados a otra cuenta de Google', async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;

    const inactivo = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-inactivo' });
    expect(inactivo.status).toBe(403);
    expect(inactivo.body.code).toBe('ACCOUNT_DISABLED');

    const vinculado = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'token-vinculado' });
    expect(vinculado.status).toBe(409);
    expect(vinculado.body.code).toBe('ACCOUNT_ALREADY_LINKED');
  });
});
