/**
 * Portal del Operario: ficha real de la unidad, actualización persistente con
 * auditoría/notificación y adjuntos privados con validación de imagen.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { and, eq, inArray } from 'drizzle-orm';
import type { Express } from 'express';
import { db } from '../db/index.ts';
import {
  auditLogs,
  persons,
  users,
  vehicleAttachments,
  vehicles,
} from '../db/schema.ts';
import { DEMO, getApp, login, type Session } from './helpers.ts';

/** Unidad asignada temporalmente al operario demo durante esta suite. */
const OP_PADRON = 'TEST-OP-01';
/** Unidad ajena, para comprobar el bloqueo por alcance. */
const OTHER_PADRON = 'TEST-OP-02';
/** N.º de padrón sembrado para el operario demo (se restaura al final). */
const SEEDED_PADRON = 'PAD-004';
/** DNI del conductor que se crea al actualizar la ficha. */
const DRIVER_DNI = 'OP-DRV-01';

/** PNG 1x1 transparente válido (firma correcta). */
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG_DATA_URL = `data:image/png;base64,${PNG_1X1}`;

describe('Portal del Operario', () => {
  let app: Express;
  let admin: Session;
  let operator: Session;
  let fiscalizador: Session;
  let opVehicleId: number;
  let otherVehicleId: number;

  const cleanupVehicles = async () => {
    const rows = await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(inArray(vehicles.padronNumber, [OP_PADRON, OTHER_PADRON]));
    const ids = rows.map((r) => r.id);
    if (ids.length > 0) {
      await db.delete(auditLogs).where(inArray(auditLogs.vehicleId, ids));
      await db.delete(vehicleAttachments).where(inArray(vehicleAttachments.vehicleId, ids));
    }
    await db
      .delete(vehicles)
      .where(inArray(vehicles.padronNumber, [OP_PADRON, OTHER_PADRON]));
    await db.delete(persons).where(eq(persons.dni, DRIVER_DNI));
  };

  beforeAll(async () => {
    app = await getApp();
    admin = await login(app, DEMO.admin);
    operator = await login(app, DEMO.operator);
    fiscalizador = await login(app, DEMO.fiscalizador);

    await cleanupVehicles();
    await db
      .update(users)
      .set({ assignedPadron: OP_PADRON })
      .where(eq(users.email, DEMO.operator.email));

    const own = await request(app)
      .post('/api/vehicles')
      .set('Authorization', admin.authorization)
      .send({ padronNumber: OP_PADRON, plate: 'TST-701', brand: 'HONDA', modelYear: 2022 });
    expect(own.status).toBe(201);
    opVehicleId = own.body.id;

    const other = await request(app)
      .post('/api/vehicles')
      .set('Authorization', admin.authorization)
      .send({ padronNumber: OTHER_PADRON, plate: 'TST-702', brand: 'BAJAJ', modelYear: 2021 });
    expect(other.status).toBe(201);
    otherVehicleId = other.body.id;
  });

  afterAll(async () => {
    await cleanupVehicles();
    await db
      .update(users)
      .set({ assignedPadron: SEEDED_PADRON })
      .where(eq(users.email, DEMO.operator.email));
  });

  describe('GET /api/operator/unit', () => {
    it('rechaza sin sesión con 401', async () => {
      const response = await request(app).get('/api/operator/unit');
      expect(response.status).toBe(401);
    });

    it('un rol sin acceso al módulo (fiscalizador) recibe 403', async () => {
      const response = await request(app)
        .get('/api/operator/unit')
        .set('Authorization', fiscalizador.authorization);
      expect(response.status).toBe(403);
    });

    it('el operario recibe su unidad real y la lista de adjuntos', async () => {
      const response = await request(app)
        .get('/api/operator/unit')
        .set('Authorization', operator.authorization);

      expect(response.status).toBe(200);
      expect(response.body.vehicle.id).toBe(opVehicleId);
      expect(response.body.vehicle.padronNumber).toBe(OP_PADRON);
      expect(response.body.vehicle.plate).toBe('TST-701');
      expect(Array.isArray(response.body.attachments)).toBe(true);
      expect(response.headers['cache-control']).toContain('no-store');
    });

    it('ignora el padronNumber enviado por un operario (no puede cambiar de unidad)', async () => {
      const response = await request(app)
        .get(`/api/operator/unit?padronNumber=${OTHER_PADRON}`)
        .set('Authorization', operator.authorization);

      expect(response.status).toBe(200);
      expect(response.body.vehicle.id).toBe(opVehicleId);
      expect(response.body.vehicle.padronNumber).toBe(OP_PADRON);
    });

    it('el administrador debe indicar padronNumber para elegir la unidad', async () => {
      const missing = await request(app)
        .get('/api/operator/unit')
        .set('Authorization', admin.authorization);
      expect(missing.status).toBe(400);

      const found = await request(app)
        .get(`/api/operator/unit?padronNumber=${OP_PADRON}`)
        .set('Authorization', admin.authorization);
      expect(found.status).toBe(200);
      expect(found.body.vehicle.id).toBe(opVehicleId);

      const notFound = await request(app)
        .get('/api/operator/unit?padronNumber=NO-EXISTE-999')
        .set('Authorization', admin.authorization);
      expect(notFound.status).toBe(404);
    });

    it('el operario sin unidad asignada recibe 403', async () => {
      await db
        .update(users)
        .set({ assignedPadron: null })
        .where(eq(users.email, DEMO.operator.email));
      try {
        const response = await request(app)
          .get('/api/operator/unit')
          .set('Authorization', operator.authorization);
        expect(response.status).toBe(403);
        expect(response.body.error).toContain('no tiene una unidad');
      } finally {
        await db
          .update(users)
          .set({ assignedPadron: OP_PADRON })
          .where(eq(users.email, DEMO.operator.email));
      }
    });
  });

  describe('PUT /api/operator/unit', () => {
    it('rechaza un cuerpo sin campos con 400', async () => {
      const response = await request(app)
        .put('/api/operator/unit')
        .set('Authorization', operator.authorization)
        .send({});
      expect(response.status).toBe(400);
    });

    it('rechaza campos desconocidos (Zod strict) con 400', async () => {
      const response = await request(app)
        .put('/api/operator/unit')
        .set('Authorization', operator.authorization)
        .send({ brand: 'HONDA', hacker: true });
      expect(response.status).toBe(400);
    });

    it('el operario actualiza su ficha: persiste, audita y registra la notificación', async () => {
      const response = await request(app)
        .put('/api/operator/unit')
        .set('Authorization', operator.authorization)
        // Aunque envíe otro padrón, opera sobre el suyo.
        .send({
          padronNumber: OTHER_PADRON,
          brand: 'YAMAHA',
          modelYear: 2023,
          driverFullName: 'Conductor de Prueba',
          driverDni: DRIVER_DNI,
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.changed).toBe(true);
      expect(response.body.padronNumber).toBe(OP_PADRON);
      expect(response.body.vehicle.brand).toBe('YAMAHA');
      expect(response.body.vehicle.modelYear).toBe(2023);
      expect(response.body.vehicle.driver?.dni).toBe(DRIVER_DNI);
      expect(response.body.vehicle.driver?.fullName).toBe('Conductor de Prueba');
      expect(response.body.notification?.registrada).toBe(true);

      // La unidad ajena no fue tocada.
      const other = await request(app)
        .get(`/api/vehicles/${otherVehicleId}`)
        .set('Authorization', admin.authorization);
      expect(other.body.brand).toBe('BAJAJ');

      // Auditoría: cambios de campos + constancia de notificación.
      const logs = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.vehicleId, opVehicleId));
      const fields = logs.map((l) => l.fieldName);
      expect(fields).toContain('Marca');
      expect(fields).toContain('Año de fabricación');
      expect(fields).toContain('Conductor');
      expect(fields).toContain('Cambios informados por el operario');
      const notice = logs.find((l) => l.entity === 'NOTIFICATION');
      expect(notice?.action).toBe('OPERATOR_NOTIFICATION');
      expect(notice?.newValue).toContain('YAMAHA');
    });

    it('guardar sin cambios no duplica auditoría ni notificación', async () => {
      const before = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.vehicleId, opVehicleId));

      const response = await request(app)
        .put('/api/operator/unit')
        .set('Authorization', operator.authorization)
        .send({ brand: 'YAMAHA', modelYear: 2023 });

      expect(response.status).toBe(200);
      expect(response.body.changed).toBe(false);
      expect(response.body.notification).toBeNull();

      const after = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.vehicleId, opVehicleId));
      expect(after.length).toBe(before.length);
    });

    it('detecta conflictos con una versión obsoleta (409)', async () => {
      const response = await request(app)
        .put('/api/operator/unit')
        .set('Authorization', operator.authorization)
        .send({ brand: 'SUZUKI', clientUpdatedAt: '2000-01-01T00:00:00.000Z' });

      expect(response.status).toBe(409);
      expect(response.body.error).toContain('Conflicto de versión');
    });

    it('rechaza una placa duplicada de otra unidad con 409', async () => {
      const response = await request(app)
        .put('/api/operator/unit')
        .set('Authorization', operator.authorization)
        .send({ plate: 'TST-702' });

      expect(response.status).toBe(409);
      expect(response.body.error).toContain('ya está registrada');
    });

    it('rechaza un DNI de conductor demasiado corto con 400', async () => {
      const response = await request(app)
        .put('/api/operator/unit')
        .set('Authorization', operator.authorization)
        .send({ driverFullName: 'Nombre Válido', driverDni: '12' });

      expect(response.status).toBe(400);
    });
  });

  describe('Adjuntos privados', () => {
    let attachmentId: number | null = null;

    it('rechaza la subida sin sesión con 401', async () => {
      const response = await request(app).post('/api/operator/attachments').send({});
      expect(response.status).toBe(401);
    });

    it('rechaza el reintento si cambió la unidad desde la captura', async () => {
      await request(app).post('/api/operator/attachments')
        .set('Authorization', operator.authorization)
        .send({expectedVehicleId: Number(opVehicleId)+1, type:'dni_front', fileName:'dni.png',
          mimeType:'image/png', dataUrl:PNG_DATA_URL, clientOperationId:'retry-other-unit'})
        .expect(409);
    });

    it('sube una imagen PNG válida y la asocia a la unidad del operario', async () => {
      const response = await request(app)
        .post('/api/operator/attachments')
        .set('Authorization', operator.authorization)
        .send({
          padronNumber: OTHER_PADRON,
          type: 'dni_front',
          fileName: 'dni-frente.png',
          mimeType: 'image/png',
          dataUrl: PNG_DATA_URL,
          clientOperationId: 'test-op-0001',
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.duplicate).toBe(false);
      expect(response.body.attachment.vehicleId).toBe(opVehicleId);
      expect(response.body.attachment.type).toBe('dni_front');
      expect(response.body.attachment.label).toBe('DNI Frontal');
      expect(response.body.attachment.sizeBytes).toBeGreaterThan(0);
      expect(response.body.attachment).not.toHaveProperty('data');
      attachmentId = response.body.attachment.id;
    });

    it('es idempotente: el reintento con el mismo clientOperationId no duplica', async () => {
      const retry = await request(app)
        .post('/api/operator/attachments')
        .set('Authorization', operator.authorization)
        .send({
          type: 'dni_front',
          fileName: 'dni-frente.png',
          mimeType: 'image/png',
          dataUrl: PNG_DATA_URL,
          clientOperationId: 'test-op-0001',
        });

      expect(retry.status).toBe(200);
      expect(retry.body.duplicate).toBe(true);
      expect(retry.body.attachment.id).toBe(attachmentId);

      const count = await db
        .select({ id: vehicleAttachments.id })
        .from(vehicleAttachments)
        .where(
          and(
            eq(vehicleAttachments.vehicleId, opVehicleId),
            eq(vehicleAttachments.clientOperationId, 'test-op-0001')
          )
        );
      expect(count.length).toBe(1);
    });

    it('el listado de la ficha incluye metadatos sin el contenido binario', async () => {
      const unit = await request(app)
        .get('/api/operator/unit')
        .set('Authorization', operator.authorization);

      const item = unit.body.attachments.find((a: any) => a.id === attachmentId);
      expect(item).toBeTruthy();
      expect(item.type).toBe('dni_front');
      expect(item).not.toHaveProperty('data');
      expect(item).not.toHaveProperty('dataUrl');
    });

    it('devuelve el contenido solo a cuentas autorizadas', async () => {
      const own = await request(app)
        .get(`/api/operator/attachments/${attachmentId}`)
        .set('Authorization', operator.authorization);
      expect(own.status).toBe(200);
      expect(own.body.dataUrl).toBe(PNG_DATA_URL);
      expect(own.headers['cache-control']).toContain('no-store');

      const adminRead = await request(app)
        .get(`/api/operator/attachments/${attachmentId}`)
        .set('Authorization', admin.authorization);
      expect(adminRead.status).toBe(200);

      const forbidden = await request(app)
        .get(`/api/operator/attachments/${attachmentId}`)
        .set('Authorization', fiscalizador.authorization);
      expect(forbidden.status).toBe(403);

      const anonymous = await request(app).get(`/api/operator/attachments/${attachmentId}`);
      expect(anonymous.status).toBe(401);
    });

    it('rechaza contenido que no coincide con la firma del formato (400)', async () => {
      const response = await request(app)
        .post('/api/operator/attachments')
        .set('Authorization', operator.authorization)
        .send({
          type: 'license',
          fileName: 'falsa.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,aGVsbG8=',
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('no corresponde');
    });

    it('rechaza un MIME no permitido como SVG (400)', async () => {
      const response = await request(app)
        .post('/api/operator/attachments')
        .set('Authorization', operator.authorization)
        .send({
          type: 'license',
          fileName: 'vector.svg',
          mimeType: 'image/svg+xml',
          dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBeTruthy();
    });

    it('rechaza un data URL cuyo MIME declarado no coincide (400)', async () => {
      const response = await request(app)
        .post('/api/operator/attachments')
        .set('Authorization', operator.authorization)
        .send({
          type: 'license',
          fileName: 'dni.png',
          mimeType: 'image/png',
          dataUrl: `data:image/jpeg;base64,${PNG_1X1}`,
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('no coincide');
    });

    it('rechaza un tipo de adjunto desconocido (400)', async () => {
      const response = await request(app)
        .post('/api/operator/attachments')
        .set('Authorization', operator.authorization)
        .send({
          type: 'executable',
          fileName: 'x.png',
          mimeType: 'image/png',
          dataUrl: PNG_DATA_URL,
        });

      expect(response.status).toBe(400);
    });

    it('un rol sin permiso de escritura no puede eliminar (403)', async () => {
      const response = await request(app)
        .delete(`/api/operator/attachments/${attachmentId}`)
        .set('Authorization', fiscalizador.authorization);

      expect(response.status).toBe(403);
    });

    it('el operario elimina su adjunto y queda auditado', async () => {
      const response = await request(app)
        .delete(`/api/operator/attachments/${attachmentId}`)
        .set('Authorization', operator.authorization);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      const gone = await request(app)
        .get(`/api/operator/attachments/${attachmentId}`)
        .set('Authorization', operator.authorization);
      expect(gone.status).toBe(404);

      const logs = await db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.vehicleId, opVehicleId),
            eq(auditLogs.entity, 'DOCUMENT'),
            eq(auditLogs.action, 'DELETE')
          )
        );
      expect(logs.length).toBeGreaterThan(0);
      attachmentId = null;
    });
  });
});
