/**
 * Portal del Operario: ficha real de la unidad asignada, actualización de datos
 * y adjuntos privados (fotos/documentos).
 *
 * Reglas de autorización:
 * - Requiere sesión y permiso sobre el módulo `operario-portal`.
 * - Un operario (u otra cuenta con `assignedPadron`) solo puede operar sobre
 *   su unidad asignada; cualquier `padronNumber` enviado por el cliente se
 *   ignora para cuentas no privilegiadas.
 * - Los roles privilegiados (admin, developer, gerente) deben indicar
 *   `padronNumber` para elegir la unidad.
 * - Los adjuntos se guardan en la base y solo se entregan por estos endpoints
 *   autenticados (nunca como archivos estáticos públicos).
 */

import type { Express, Response } from 'express';
import { requireAuth, requireModule, normalizePadron, type AuthRequest } from '../middleware/auth.ts';
import { canAccessPadron, getVehicleScope } from '../middleware/vehicle-scope.ts';
import { validateBody, validateParam } from '../middleware/validate.ts';
import { writeLimiter } from '../middleware/rate-limit.ts';
import {
  OperatorAttachmentUploadSchema,
  OperatorUnitUpdateSchema,
} from '../utils/validation.ts';
import {
  createOperatorAttachment,
  deleteOperatorAttachment,
  getOperatorAttachmentFull,
  listOperatorAttachments,
  updateOperatorUnit,
  type OperatorActor,
} from '../db/operator.ts';
import { getVehicleById, getVehicles } from '../db/vehicles.ts';
import { validateAttachmentImage, AttachmentValidationError } from '../services/attachment.service.ts';

class OperatorHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function actorFrom(req: AuthRequest): OperatorActor {
  const user = req.user!;
  return { uid: user.uid, email: user.email, name: user.name, role: user.role };
}

/**
 * Resuelve la unidad sobre la que puede operar la cuenta.
 * Lanza OperatorHttpError (400/403/404) si no hay unidad o está fuera de alcance.
 */
async function resolveOperatorVehicle(req: AuthRequest, requestedPadron?: string) {
  const scope = getVehicleScope(req.user);
  const padron = scope.unrestricted ? normalizePadron(requestedPadron) : scope.padron;

  if (!padron) {
    if (scope.unrestricted) {
      throw new OperatorHttpError(
        400,
        'Indica el número de padrón (padronNumber) de la unidad que deseas consultar.'
      );
    }
    throw new OperatorHttpError(
      403,
      'Tu cuenta de operario no tiene una unidad (padrón) asignada. Pide al administrador que asigne tu padrón.'
    );
  }

  const list = await getVehicles({ padronNumber: padron, limit: 200 });
  const found = list.vehicles.find(
    (vehicle) => normalizePadron(vehicle.padronNumber) === padron
  );
  if (!found) {
    throw new OperatorHttpError(
      404,
      `No se encontró una unidad registrada con el padrón ${padron}.`
    );
  }

  return { vehicleId: found.id, padronNumber: found.padronNumber };
}

function sendError(res: Response, error: any, fallback: string) {
  const status =
    typeof error?.status === 'number'
      ? error.status
      : error instanceof AttachmentValidationError
      ? 400
      : 500;
  if (status >= 500) {
    console.error(fallback, error);
  }
  return res.status(status).json({ error: error?.message || fallback });
}

export function registerOperatorRoutes(app: Express): void {
  // Ficha completa de la unidad + metadatos de adjuntos (sin el contenido binario).
  app.get(
    '/api/operator/unit',
    requireAuth,
    requireModule('operario-portal', 'read'),
    async (req: AuthRequest, res) => {
      try {
        const requested = typeof req.query.padronNumber === 'string' ? req.query.padronNumber : undefined;
        const { vehicleId } = await resolveOperatorVehicle(req, requested);
        const vehicle = await getVehicleById(vehicleId);
        if (!vehicle) {
          throw new OperatorHttpError(404, 'La unidad no existe.');
        }
        const attachments = await listOperatorAttachments(vehicleId);
        res.setHeader('Cache-Control', 'private, no-store');
        res.json({ vehicle, attachments });
      } catch (error: any) {
        sendError(res, error, 'Error al obtener la ficha de la unidad');
      }
    }
  );

  // Guardar cambios de la ficha (persistente, auditado y notificado).
  app.put(
    '/api/operator/unit',
    requireAuth,
    requireModule('operario-portal', 'write'),
    writeLimiter,
    validateBody(OperatorUnitUpdateSchema),
    async (req: AuthRequest, res) => {
      try {
        const actor = actorFrom(req);
        const { padronNumber, ...input } = req.body;
        // validateBody reemplaza req.body por el resultado del parseo.
        const { vehicleId, padronNumber: effectivePadron } = await resolveOperatorVehicle(
          req,
          padronNumber
        );
        const result = await updateOperatorUnit(vehicleId, input, actor, req.ip);
        res.setHeader('Cache-Control', 'private, no-store');

        let message = 'No había cambios que guardar.';
        if (result.changed) {
          const correo = result.notification?.correo;
          if (correo?.enviado) {
            message = 'Ficha actualizada. Se notificó a la administración por correo.';
          } else if (correo?.simulado) {
            message =
              'Ficha actualizada. La notificación quedó registrada (correo en modo simulación).';
          } else if (correo?.destinatarios === 0) {
            message =
              'Ficha actualizada. Quedó constancia en auditoría; no hay destinatarios de correo configurados.';
          } else {
            message =
              'Ficha actualizada. Quedó constancia en auditoría, pero el correo no pudo enviarse.';
          }
        }

        res.json({
          success: true,
          changed: result.changed,
          padronNumber: effectivePadron,
          vehicle: result.vehicle,
          notification: result.notification,
          message,
        });
      } catch (error: any) {
        sendError(res, error, 'Error al guardar la ficha de la unidad');
      }
    }
  );

  // Subir (o reintentar) una foto/documento de la unidad.
  app.post(
    '/api/operator/attachments',
    requireAuth,
    requireModule('operario-portal', 'write'),
    writeLimiter,
    validateBody(OperatorAttachmentUploadSchema),
    async (req: AuthRequest, res) => {
      try {
        const actor = actorFrom(req);
        const { padronNumber, dataUrl, mimeType, ...rest } = req.body;
        const { vehicleId, padronNumber: effectivePadron } = await resolveOperatorVehicle(
          req,
          padronNumber
        );

        if (rest.expectedVehicleId !== undefined && rest.expectedVehicleId !== vehicleId) {
          throw new OperatorHttpError(409, 'La unidad asignada cambió. Revisa el adjunto antes de volver a capturarlo.');
        }
        // createOperatorAttachment es idempotente por clientOperationId:
        // si el cliente reintenta la misma captura, devuelve el adjunto existente.
        const image = validateAttachmentImage(dataUrl, mimeType);
        const result = await createOperatorAttachment({
          vehicleId,
          padronNumber: effectivePadron,
          type: rest.type,
          label: rest.label,
          fileName: rest.fileName,
          mimeType: image.mimeType,
          base64: image.base64,
          sizeBytes: image.sizeBytes,
          actor,
          clientOperationId: rest.clientOperationId,
          ipAddress: req.ip,
        });

        res.status(result.created ? 201 : 200).json({
          success: true,
          duplicate: !result.created,
          attachment: result.attachment,
          message: result.created
            ? 'Adjunto guardado correctamente.'
            : 'El adjunto ya estaba guardado (reintento idempotente).',
        });
      } catch (error: any) {
        sendError(res, error, 'Error al guardar el adjunto');
      }
    }
  );

  // Descargar el contenido de un adjunto (solo con autorización sobre la unidad).
  app.get(
    '/api/operator/attachments/:id',
    requireAuth,
    requireModule('operario-portal', 'read'),
    validateParam('id'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const row = await getOperatorAttachmentFull(id);
        if (!row) {
          throw new OperatorHttpError(404, 'El adjunto no existe.');
        }

        const vehicle = await getVehicleById(row.vehicleId);
        const scope = getVehicleScope(req.user);
        if (!vehicle || !canAccessPadron(scope, vehicle.padronNumber)) {
          throw new OperatorHttpError(403, 'No tienes permiso para ver este adjunto.');
        }

        res.setHeader('Cache-Control', 'private, no-store');
        res.json({
          id: row.id,
          vehicleId: row.vehicleId,
          type: row.type,
          label: row.label,
          fileName: row.fileName,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
          uploadedByName: row.uploadedByName,
          createdAt: row.createdAt ? row.createdAt.toISOString() : new Date().toISOString(),
          dataUrl: `data:${row.mimeType};base64,${row.data}`,
        });
      } catch (error: any) {
        sendError(res, error, 'Error al obtener el adjunto');
      }
    }
  );

  // Eliminar un adjunto (solo con permiso de escritura y alcance sobre la unidad).
  app.delete(
    '/api/operator/attachments/:id',
    requireAuth,
    requireModule('operario-portal', 'write'),
    writeLimiter,
    validateParam('id'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const row = await getOperatorAttachmentFull(id);
        if (!row) {
          throw new OperatorHttpError(404, 'El adjunto no existe.');
        }

        const vehicle = await getVehicleById(row.vehicleId);
        const scope = getVehicleScope(req.user);
        if (!vehicle || !canAccessPadron(scope, vehicle.padronNumber)) {
          throw new OperatorHttpError(403, 'No tienes permiso para eliminar este adjunto.');
        }

        const result = await deleteOperatorAttachment(id, actorFrom(req), req.ip);
        if (!result.deleted) {
          throw new OperatorHttpError(404, 'El adjunto no existe.');
        }
        res.json({ success: true, id });
      } catch (error: any) {
        sendError(res, error, 'Error al eliminar el adjunto');
      }
    }
  );
}
