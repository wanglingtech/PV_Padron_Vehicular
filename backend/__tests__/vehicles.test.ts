/**
 * Padrón vehicular: lectura, validaciones Zod y permisos de escritura.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import type { Express } from 'express';
import { db } from '../db/index.ts';
import { users, vehicles } from '../db/schema.ts';
import { DEMO, getApp, login, type Session } from './helpers.ts';

/** Número de padrón de la unidad de prueba. */
const TEST_PADRON = 'TEST-01';
/** Unidad ajena usada para comprobar el bloqueo por ID. */
const OTHER_PADRON = 'TEST-AJENA';
/** Unidad asignada a la cuenta demo de operario (ver shared/roles.ts). */
const OPERATOR_PADRON = 'PAD-004';

describe('Padrón vehicular', () => {
  let app: Express;
  let admin: Session;
  let operator: Session;
  let vehicleId: number | null = null;
  let operatorVehicleId: number | null = null;

  beforeAll(async () => {
    app = await getApp();
    admin = await login(app, DEMO.admin);
    operator = await login(app, DEMO.operator);

    // Asegura que exista la unidad asignada al operario demo.
    const existing = await request(app)
      .get(`/api/vehicles?search=${OPERATOR_PADRON}`)
      .set('Authorization', admin.authorization);
    const found = (existing.body.vehicles || []).find(
      (v: any) => v.padronNumber === OPERATOR_PADRON
    );
    if (found) {
      operatorVehicleId = found.id;
    } else {
      const created = await request(app)
        .post('/api/vehicles')
        .set('Authorization', admin.authorization)
        .send({
          padronNumber: OPERATOR_PADRON,
          plate: 'TST-004',
          brand: 'OPERARIO',
          modelYear: 2024,
        });
      operatorVehicleId = created.body.id ?? null;
    }
  });

  afterAll(async () => {
    if (vehicleId) {
      await db.delete(vehicles).where(eq(vehicles.padronNumber, TEST_PADRON));
    }
    if (operatorVehicleId) {
      await db.delete(vehicles).where(eq(vehicles.padronNumber, OPERATOR_PADRON));
    }
    await db.delete(vehicles).where(eq(vehicles.padronNumber, OTHER_PADRON));
    await db
      .update(users)
      .set({ assignedPadron: OPERATOR_PADRON })
      .where(eq(users.email, DEMO.operator.email));
  });

  describe('GET /api/vehicles', () => {
    it('responde 401 sin sesión', async () => {
      const response = await request(app).get('/api/vehicles');

      expect(response.status).toBe(401);
      expect(response.body.vehicles).toBeUndefined();
    });

    it('devuelve el listado paginado al administrador', async () => {
      const response = await request(app)
        .get('/api/vehicles')
        .set('Authorization', admin.authorization);

      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.vehicles)).toBe(true);
      expect(response.body.total).toBeGreaterThanOrEqual(0);
    });

    it('acepta filtros de búsqueda y paginación', async () => {
      const response = await request(app)
        .get('/api/vehicles?search=ZZZ&page=1&limit=5')
        .set('Authorization', admin.authorization);

      expect(response.status).toBe(200);
      expect(response.body.vehicles.length).toBeLessThanOrEqual(5);
    });

    it('devuelve 404 para un vehículo inexistente', async () => {
      const response = await request(app)
        .get('/api/vehicles/999999')
        .set('Authorization', admin.authorization);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Vehículo no encontrado');
    });

    it('devuelve 400 para un identificador no numérico', async () => {
      const response = await request(app)
        .get('/api/vehicles/abc')
        .set('Authorization', admin.authorization);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('ID de vehículo inválido');
    });

    it('un rol de lectura no privilegiado (tesorero) puede listar el padrón', async () => {
      const tesorero = await login(app, DEMO.tesorero);
      const response = await request(app)
        .get('/api/vehicles')
        .set('Authorization', tesorero.authorization);

      expect(response.status).toBe(200);
    });
  });

  describe('Alcance por unidad (operario)', () => {
    it('el operario solo ve su unidad asignada aunque busque otra', async () => {
      const all = await request(app)
        .get('/api/vehicles?limit=200')
        .set('Authorization', operator.authorization);

      expect(all.status).toBe(200);
      expect(all.body.vehicles.length).toBeGreaterThan(0);
      for (const vehicle of all.body.vehicles) {
        expect(vehicle.padronNumber).toBe(OPERATOR_PADRON);
      }

      // Aunque intente buscar la unidad ajena, el resultado no la revela.
      const other = await request(app)
        .get(`/api/vehicles?search=${OTHER_PADRON}`)
        .set('Authorization', operator.authorization);

      expect(other.status).toBe(200);
      expect(other.body.total).toBe(0);
      expect(other.body.vehicles.some((v: any) => v.padronNumber === OTHER_PADRON)).toBe(false);
    });

    it('el operario puede consultar su propia unidad por ID', async () => {
      expect(operatorVehicleId).toBeTruthy();
      const response = await request(app)
        .get(`/api/vehicles/${operatorVehicleId}`)
        .set('Authorization', operator.authorization);

      expect(response.status).toBe(200);
      expect(response.body.padronNumber).toBe(OPERATOR_PADRON);
    });

    it('el operario recibe 403 al consultar por ID una unidad ajena', async () => {
      // Crea una unidad ajena para garantizar que el ID exista.
      const created = await request(app)
        .post('/api/vehicles')
        .set('Authorization', admin.authorization)
        .send({ padronNumber: OTHER_PADRON, plate: 'TST-999', brand: 'TEST', modelYear: 2024 });
      expect(created.status).toBe(201);

      const targetId = created.body.id;
      expect(targetId).toBeTruthy();

      const response = await request(app)
        .get(`/api/vehicles/${targetId}`)
        .set('Authorization', operator.authorization);

      expect(response.status).toBe(403);
      expect(response.body.error).toContain('No tienes permiso');

      const history = await request(app)
        .get(`/api/vehicles/${targetId}/padron-history`)
        .set('Authorization', operator.authorization);
      expect(history.status).toBe(403);
    });

    it('el operario sin padrón asignado recibe 403 en el listado', async () => {
      await db
        .update(users)
        .set({ assignedPadron: null })
        .where(eq(users.email, DEMO.operator.email));
      try {
        const response = await request(app)
          .get('/api/vehicles')
          .set('Authorization', operator.authorization);

        expect(response.status).toBe(403);
        expect(response.body.error).toContain('no tiene una unidad');
      } finally {
        await db
          .update(users)
          .set({ assignedPadron: OPERATOR_PADRON })
          .where(eq(users.email, DEMO.operator.email));
      }
    });
  });

  describe('POST /api/vehicles', () => {
    it('rechaza el registro sin sesión con 401', async () => {
      const response = await request(app)
        .post('/api/vehicles')
        .send({ padronNumber: TEST_PADRON, plate: 'TST-123', brand: 'TEST', modelYear: 2024 });

      expect(response.status).toBe(401);
    });

    it('el operario NO puede registrar unidades', async () => {
      const session = await login(app, DEMO.operator);

      const response = await request(app)
        .post('/api/vehicles')
        .set('Authorization', session.authorization)
        .send({ padronNumber: TEST_PADRON, plate: 'TST-123', brand: 'TEST', modelYear: 2024 });

      expect(response.status).toBe(403);
      expect(response.body.error).toContain('Permiso denegado');
    });

    it('el administrador recibe 400 si los datos no pasan el esquema Zod', async () => {
      const session = await login(app, DEMO.admin);

      const response = await request(app)
        .post('/api/vehicles')
        .set('Authorization', session.authorization)
        .send({ padronNumber: '', plate: 'AB', brand: '', modelYear: 1950 });

      expect(response.status).toBe(400);
      expect(response.body.error).toBeTruthy();
    });

    it('el administrador registra una unidad válida', async () => {
      const session = await login(app, DEMO.admin);

      const response = await request(app)
        .post('/api/vehicles')
        .set('Authorization', session.authorization)
        .send({
          padronNumber: TEST_PADRON,
          plate: 'TST-123',
          brand: 'TEST',
          modelYear: 2024,
          owners: [{ fullName: 'Propietario de Prueba', dni: '12345678' }],
        });

      expect(response.status).toBe(201);
      expect(response.body.padronNumber).toBe(TEST_PADRON);
      vehicleId = response.body.id;

      // La unidad recién creada aparece en el listado del administrador.
      const listed = await request(app)
        .get(`/api/vehicles?search=${TEST_PADRON}`)
        .set('Authorization', admin.authorization);
      expect(listed.body.vehicles.length).toBeGreaterThan(0);
    });
  });

  describe('DELETE /api/vehicles/:id', () => {
    it('el operario NO puede eliminar unidades', async () => {
      const session = await login(app, DEMO.operator);

      const response = await request(app)
        .delete('/api/vehicles/1')
        .set('Authorization', session.authorization);

      expect(response.status).toBe(403);
    });
  });

  describe('POST /api/vehicles/:id/retire', () => {
    it('rechaza un motivo de retiro inválido con 400', async () => {
      const session = await login(app, DEMO.admin);

      const response = await request(app)
        .post(`/api/vehicles/${vehicleId ?? 1}/retire`)
        .set('Authorization', session.authorization)
        .send({ reason: '' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBeTruthy();
    });
  });
});
