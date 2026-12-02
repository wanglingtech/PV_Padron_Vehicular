/**
 * Rutas de la asociación, grupos de conductores y rotación semanal.
 *
 * Toda la escritura exige el módulo `rutas` en modo `write`: los roles
 * privilegiados (admin, developer, gerente) pasan siempre y el resto depende de
 * la matriz de permisos. El rol `operator` no tiene acceso.
 */

import type { Express } from 'express';
import { requireAuth, requireModule, type AuthRequest } from '../middleware/auth.ts';
import { validateBody, validateParam } from '../middleware/validate.ts';
import { writeLimiter } from '../middleware/rate-limit.ts';
import {
  RouteGroupInputSchema,
  RouteGroupMembersSchema,
  RouteInputSchema,
  RouteRotationSchema,
  RouteWeekSchema,
  VehicleRouteSchema,
} from '../utils/validation.ts';
import {
  createRoute,
  createRouteGroup,
  deleteRoute,
  deleteRouteGroup,
  deleteRouteRotation,
  getWeekStart,
  listRouteGroups,
  listRouteRotations,
  listRoutes,
  rotateNextWeek,
  saveRouteRotation,
  setRouteGroupMembers,
  setVehicleRoute,
  updateRoute,
  updateRouteGroup,
} from '../db/routes.ts';

function actorOf(req: AuthRequest) {
  return {
    email: req.user?.email || 'admin@transporte.pe',
    name: req.user?.name || 'Administrador',
  };
}

export function registerRouteRoutes(app: Express): void {
  /* --------------------------------- Rutas --------------------------------- */

  app.get(
    '/api/routes',
    requireAuth,
    requireModule('rutas', 'read'),
    async (_req: AuthRequest, res) => {
      try {
        res.json(await listRoutes());
      } catch (error: any) {
        console.error('Error in GET /api/routes:', error);
        res.status(500).json({ error: error.message || 'Error al listar rutas' });
      }
    }
  );

  app.post(
    '/api/routes',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateBody(RouteInputSchema),
    async (req: AuthRequest, res) => {
      try {
        res.status(201).json(await createRoute(req.body, actorOf(req)));
      } catch (error: any) {
        console.error('Error in POST /api/routes:', error);
        res.status(400).json({ error: error.message || 'Error al crear la ruta' });
      }
    }
  );

  app.put(
    '/api/routes/:id',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateParam('id'),
    validateBody(RouteInputSchema),
    async (req: AuthRequest, res) => {
      try {
        res.json(await updateRoute(Number(req.params.id), req.body, actorOf(req)));
      } catch (error: any) {
        console.error('Error in PUT /api/routes/:id:', error);
        res.status(400).json({ error: error.message || 'Error al actualizar la ruta' });
      }
    }
  );

  app.delete(
    '/api/routes/:id',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateParam('id'),
    async (req: AuthRequest, res) => {
      try {
        await deleteRoute(Number(req.params.id), actorOf(req));
        res.json({ ok: true });
      } catch (error: any) {
        console.error('Error in DELETE /api/routes/:id:', error);
        res.status(400).json({ error: error.message || 'Error al eliminar la ruta' });
      }
    }
  );

  /* ----------------------- Ruta asignada a una unidad ---------------------- */

  app.put(
    '/api/vehicles/:id/route',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateParam('id'),
    validateBody(VehicleRouteSchema),
    async (req: AuthRequest, res) => {
      try {
        res.json(await setVehicleRoute(Number(req.params.id), req.body.routeId, actorOf(req)));
      } catch (error: any) {
        console.error('Error in PUT /api/vehicles/:id/route:', error);
        res.status(400).json({ error: error.message || 'Error al asignar la ruta' });
      }
    }
  );

  /* --------------------------- Grupos de conductores ----------------------- */

  app.get(
    '/api/route-groups',
    requireAuth,
    requireModule('rutas', 'read'),
    async (_req: AuthRequest, res) => {
      try {
        res.json(await listRouteGroups());
      } catch (error: any) {
        console.error('Error in GET /api/route-groups:', error);
        res.status(500).json({ error: error.message || 'Error al listar grupos' });
      }
    }
  );

  app.post(
    '/api/route-groups',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateBody(RouteGroupInputSchema),
    async (req: AuthRequest, res) => {
      try {
        res.status(201).json(await createRouteGroup(req.body, actorOf(req)));
      } catch (error: any) {
        console.error('Error in POST /api/route-groups:', error);
        res.status(400).json({ error: error.message || 'Error al crear el grupo' });
      }
    }
  );

  app.put(
    '/api/route-groups/:id',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateParam('id'),
    validateBody(RouteGroupInputSchema),
    async (req: AuthRequest, res) => {
      try {
        res.json(await updateRouteGroup(Number(req.params.id), req.body, actorOf(req)));
      } catch (error: any) {
        console.error('Error in PUT /api/route-groups/:id:', error);
        res.status(400).json({ error: error.message || 'Error al actualizar el grupo' });
      }
    }
  );

  app.delete(
    '/api/route-groups/:id',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateParam('id'),
    async (req: AuthRequest, res) => {
      try {
        await deleteRouteGroup(Number(req.params.id), actorOf(req));
        res.json({ ok: true });
      } catch (error: any) {
        console.error('Error in DELETE /api/route-groups/:id:', error);
        res.status(400).json({ error: error.message || 'Error al eliminar el grupo' });
      }
    }
  );

  app.put(
    '/api/route-groups/:id/members',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateParam('id'),
    validateBody(RouteGroupMembersSchema),
    async (req: AuthRequest, res) => {
      try {
        res.json(
          await setRouteGroupMembers(Number(req.params.id), req.body.members, actorOf(req))
        );
      } catch (error: any) {
        console.error('Error in PUT /api/route-groups/:id/members:', error);
        res.status(400).json({ error: error.message || 'Error al guardar los integrantes' });
      }
    }
  );

  /* ---------------------------- Rotación semanal --------------------------- */

  app.get(
    '/api/route-rotations',
    requireAuth,
    requireModule('rutas', 'read'),
    async (req: AuthRequest, res) => {
      try {
        const weekStart = typeof req.query.weekStart === 'string' ? req.query.weekStart : undefined;
        res.json(await listRouteRotations(weekStart));
      } catch (error: any) {
        console.error('Error in GET /api/route-rotations:', error);
        res.status(500).json({ error: error.message || 'Error al listar la rotación' });
      }
    }
  );

  app.post(
    '/api/route-rotations',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateBody(RouteRotationSchema),
    async (req: AuthRequest, res) => {
      try {
        res.status(201).json(await saveRouteRotation(req.body, actorOf(req)));
      } catch (error: any) {
        console.error('Error in POST /api/route-rotations:', error);
        res.status(400).json({ error: error.message || 'Error al guardar la rotación' });
      }
    }
  );

  app.post(
    '/api/route-rotations/rotate',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateBody(RouteWeekSchema),
    async (req: AuthRequest, res) => {
      try {
        const weekStart = req.body.weekStart || getWeekStart();
        res.json(await rotateNextWeek(weekStart, actorOf(req)));
      } catch (error: any) {
        console.error('Error in POST /api/route-rotations/rotate:', error);
        res.status(400).json({ error: error.message || 'Error al rotar la semana' });
      }
    }
  );

  app.delete(
    '/api/route-rotations/:id',
    requireAuth,
    requireModule('rutas', 'write'),
    writeLimiter,
    validateParam('id'),
    async (req: AuthRequest, res) => {
      try {
        await deleteRouteRotation(Number(req.params.id), actorOf(req));
        res.json({ ok: true });
      } catch (error: any) {
        console.error('Error in DELETE /api/route-rotations/:id:', error);
        res.status(400).json({ error: error.message || 'Error al eliminar la rotación' });
      }
    }
  );
}
