/**
 * Vencimientos y notificaciones por correo.
 */

import type { Express } from 'express';
import { requireAuth, requireModule } from '../middleware/auth.ts';
import {
  getUpcomingExpirations,
  notificationsStatus,
  sendExpirationsDigest,
  sendScheduledReport,
} from '../services/notifications.service.ts';

const diasValidos = (valor: unknown): number => Math.min(Math.max(Number(valor) || 30, 1), 60);

export function registerNotificationRoutes(app: Express): void {
  app.get(
    '/api/notifications',
    requireAuth,
    requireModule('vencimientos', 'read'),
    async (req, res) => {
      try {
        const dias = diasValidos(req.query.days);
        const items = await getUpcomingExpirations(dias);
        res.json({ ...notificationsStatus(), days: dias, total: items.length, items });
      } catch (error: any) {
        res.status(500).json({ error: error.message || 'No se pudieron obtener los vencimientos.' });
      }
    }
  );

  app.post(
    '/api/notifications/digest',
    requireAuth,
    requireModule('vencimientos', 'write'),
    async (req, res) => {
      try {
        const resultado = await sendExpirationsDigest(diasValidos(req.body?.days));
        if (resultado.error && !resultado.simulado) return res.status(400).json(resultado);
        res.json(resultado);
      } catch (error: any) {
        res.status(500).json({ error: error.message || 'No se pudo enviar el resumen de vencimientos.' });
      }
    }
  );

  app.post(
    '/api/notifications/report',
    requireAuth,
    requireModule('vencimientos', 'write'),
    async (_req, res) => {
      try {
        const resultado = await sendScheduledReport();
        if (resultado.error && !resultado.simulado) return res.status(400).json(resultado);
        res.json(resultado);
      } catch (error: any) {
        res.status(500).json({ error: error.message || 'No se pudo enviar el reporte programado.' });
      }
    }
  );
}