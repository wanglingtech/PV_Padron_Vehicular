/**
 * Pruebas del módulo de rutas, grupos de conductores y rotación semanal.
 *
 * Cubre el control de acceso (operario solo lectura), el CRUD de rutas y el
 * flujo grupo → integrantes → asignación semanal.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { eq } from 'drizzle-orm';
import { getApp, login, DEMO, type Session } from './helpers.ts';
import { db } from '../db/index.ts';
import { persons, routeGroups, routes } from '../db/schema.ts';
import { getWeekStart } from '../db/routes.ts';

describe('rutas y rotación de conductores', () => {
  let app: Express;
  let admin: Session;
  let operator: Session;

  const createdRouteIds: number[] = [];
  const createdGroupIds: number[] = [];

  beforeAll(async () => {
    app = await getApp();
    admin = await login(app, DEMO.admin);
    operator = await login(app, DEMO.operator);
  });

  afterAll(async () => {
    for (const id of createdGroupIds) {
      await db.delete(routeGroups).where(eq(routeGroups.id, id));
    }
    for (const id of createdRouteIds) {
      await db.delete(routes).where(eq(routes.id, id));
    }
  });

  it('rechaza la consulta sin sesión', async () => {
    const response = await request(app).get('/api/routes');
    expect(response.status).toBe(401);
  });

  it('permite al operario leer las rutas', async () => {
    const response = await request(app)
      .get('/api/routes')
      .set('Authorization', operator.authorization);
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
  });

  it('impide al operario crear rutas', async () => {
    const response = await request(app)
      .post('/api/routes')
      .set('Authorization', operator.authorization)
      .send({
        code: 'NO-OP',
        name: 'Ruta no permitida para operarios',
        shortName: 'No permitida',
        coordinates: [
          [-12.05, -77.04],
          [-12.06, -77.03],
        ],
      });
    expect(response.status).toBe(403);
  });

  it('crea, actualiza y elimina una ruta como administrador', async () => {
    const code = `T-${Date.now().toString().slice(-6)}`;

    const created = await request(app)
      .post('/api/routes')
      .set('Authorization', admin.authorization)
      .send({
        code,
        name: 'Circuito de prueba automatizada',
        shortName: 'Circuito de prueba',
        sector: 'Sector de pruebas',
        color: '#123456',
        coordinates: [
          [-12.05, -77.04],
          [-12.06, -77.03],
        ],
        stops: [
          {
            id: 'stop-test-1',
            name: 'Paradero de prueba',
            type: 'paradero',
            coordinates: [-12.05, -77.04],
          },
        ],
      });

    expect(created.status).toBe(201);
    expect(created.body.code).toBe(code);
    const routeId = Number(created.body.id);
    createdRouteIds.push(routeId);

    const updated = await request(app)
      .put(`/api/routes/${routeId}`)
      .set('Authorization', admin.authorization)
      .send({
        code,
        name: 'Circuito de prueba actualizado',
        shortName: 'Circuito actualizado',
        sector: 'Sector de pruebas',
        color: '#654321',
        coordinates: [
          [-12.05, -77.04],
          [-12.06, -77.03],
          [-12.07, -77.02],
        ],
      });

    expect(updated.status).toBe(200);
    expect(updated.body.name).toBe('Circuito de prueba actualizado');
    expect(updated.body.coordinates).toHaveLength(3);

    const deleted = await request(app)
      .delete(`/api/routes/${routeId}`)
      .set('Authorization', admin.authorization);
    expect(deleted.status).toBe(200);

    const afterDelete = await request(app)
      .get('/api/routes')
      .set('Authorization', admin.authorization);
    expect(afterDelete.body.some((r: { id: string }) => Number(r.id) === routeId)).toBe(false);
  });

  it('crea un grupo, asigna integrantes y guarda la rotación', async () => {
    const [person] = await db.select({ id: persons.id }).from(persons).limit(1);
    expect(person).toBeDefined();

    const groupResponse = await request(app)
      .post('/api/route-groups')
      .set('Authorization', admin.authorization)
      .send({ name: `Grupo de prueba ${Date.now()}` });
    expect(groupResponse.status).toBe(201);
    const groupId = groupResponse.body.id as number;
    createdGroupIds.push(groupId);

    const membersResponse = await request(app)
      .put(`/api/route-groups/${groupId}/members`)
      .set('Authorization', admin.authorization)
      .send({ members: [{ personId: person.id, isLeader: true }] });
    expect(membersResponse.status).toBe(200);
    expect(membersResponse.body.members).toBe(1);

    const routeList = await request(app)
      .get('/api/routes')
      .set('Authorization', admin.authorization);
    const routeId = Number(routeList.body[0].id);

    const rotationResponse = await request(app)
      .post('/api/route-rotations')
      .set('Authorization', admin.authorization)
      .send({
        routeId,
        groupId,
        weekStart: getWeekStart(),
        weekdays: [1, 2, 3, 4, 5],
        startTime: '06:00',
        endTime: '14:00',
      });
    expect(rotationResponse.status).toBe(201);
    expect(rotationResponse.body.groupId).toBe(groupId);

    const rotations = await request(app)
      .get(`/api/route-rotations?weekStart=${getWeekStart()}`)
      .set('Authorization', admin.authorization);
    expect(
      rotations.body.some(
        (r: { groupId: number; routeId: number }) => r.groupId === groupId && r.routeId === routeId
      )
    ).toBe(true);
  });
});
