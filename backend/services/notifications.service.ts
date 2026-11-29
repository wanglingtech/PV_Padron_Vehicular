/**
 * Recordatorios de vencimientos y reportes programados por correo.
 *
 * El envío usa el servicio SMTP existente; sin SMTP configurado entra en modo
 * simulación (se registra en consola) y la app sigue funcionando.
 */

import { getVehicles, getExpirationsList } from '../db/vehicles.ts';
import { generateExcelExport } from '../utils/excel-handler.ts';
import { generarPadronPdfImportable } from '../utils/padron-pdf-format.ts';
import { getSmtpConfig, isSmtpConfigured, sendEmail } from './email.service.ts';

export interface DigestResult {
  enviado: boolean;
  simulado: boolean;
  destinatarios: string[];
  vencimientos: number;
  error?: string;
}

interface Vencimiento {
  padronNumber: string;
  plate: string;
  primaryOwnerName: string;
  driverName: string;
  docTypeName: string;
  docIdentifier: string;
  expirationDate: string;
  daysRemaining: number | null;
  status: string;
}

/** Destinatarios configurados en NOTIFICATION_RECIPIENTS (coma o punto y coma). */
export function getNotificationRecipients(): string[] {
  return (process.env.NOTIFICATION_RECIPIENTS || '')
    .split(/[;,\s]+/)
    .map((correo) => correo.trim())
    .filter((correo) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo));
}

export function notificationsStatus() {
  return {
    smtpConfigurado: isSmtpConfigured(getSmtpConfig()),
    destinatarios: getNotificationRecipients().length,
    diasAviso: Number(process.env.NOTIFICATIONS_DAYS || 30),
    recordatoriosActivos: process.env.NOTIFICATIONS_ENABLED !== 'false',
    reportesActivos: process.env.REPORTS_ENABLED === 'true',
  };
}

/** Documentos vencidos o por vencer dentro del plazo indicado. */
export async function getUpcomingExpirations(dias = 30): Promise<Vencimiento[]> {
  const timeframe = (dias <= 7 ? '7' : dias <= 15 ? '15' : dias <= 30 ? '30' : '60') as
    | '7'
    | '15'
    | '30'
    | '60';

  const items = await getExpirationsList({ timeframe });
  return items.filter((item) => item.status === 'proximo' || item.status === 'vencido');
}

function textosVencimiento(items: Vencimiento[]): string {
  return items
    .map(
      (item) =>
        `- ${item.plate} (padrón ${item.padronNumber}) · ${item.docTypeName}: ${item.expirationDate}` +
        `${item.daysRemaining !== null ? ` (${item.daysRemaining} días)` : ''}`
    )
    .join('\n');
}

function htmlVencimiento(items: Vencimiento[], dias: number): string {
  const filas = items
    .map((item) => {
      const estado = item.status === 'vencido' ? 'VENCIDO' : `${item.daysRemaining} días`;
      const color = item.status === 'vencido' ? '#dc2626' : '#b45309';
      return `<tr>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace">${item.plate}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${item.padronNumber}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${item.docTypeName}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${item.expirationDate}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;color:${color};font-weight:700">${estado}</td>
      </tr>`;
    })
    .join('');

  return `<div style="font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:760px;margin:0 auto;color:#0f172a">
    <div style="background:#0f172a;color:#fff;padding:20px 24px;border-radius:12px 12px 0 0">
      <div style="font-size:16px;font-weight:700">Vencimientos del padrón vehicular</div>
      <div style="font-size:12px;color:#94a3b8;margin-top:2px">Documentos vencidos o por vencer en ${dias} días</div>
    </div>
    <div style="background:#fff;padding:20px 24px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 12px 12px">
      <p style="margin:0 0 14px;font-size:14px">Se encontraron <b>${items.length}</b> documentos que requieren atención.</p>
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr style="background:#f1f5f9;text-align:left">
          <th style="padding:6px 8px">Placa</th>
          <th style="padding:6px 8px">Padrón</th>
          <th style="padding:6px 8px">Documento</th>
          <th style="padding:6px 8px">Vence</th>
          <th style="padding:6px 8px">Estado</th>
        </tr></thead>
        <tbody>${filas}</tbody>
      </table>
      <p style="margin:16px 0 0;font-size:12px;color:#64748b">Generado automáticamente por el Sistema de Padrón Vehicular.</p>
    </div>
  </div>`;
}

/** Envía el resumen de vencimientos a los destinatarios configurados. */
export async function sendExpirationsDigest(dias = 30): Promise<DigestResult> {
  const destinatarios = getNotificationRecipients();
  if (destinatarios.length === 0) {
    return {
      enviado: false,
      simulado: false,
      destinatarios,
      vencimientos: 0,
      error: 'No hay destinatarios configurados (NOTIFICATION_RECIPIENTS).',
    };
  }

  const items = await getUpcomingExpirations(dias);
  const resultado = await sendEmail({
    to: destinatarios,
    subject: `Vencimientos del padrón: ${items.length} documento(s) por atender`,
    text: items.length > 0 ? textosVencimiento(items) : 'No hay documentos vencidos ni por vencer en el plazo configurado.',
    html: htmlVencimiento(items, dias),
  });

  return {
    enviado: resultado.enviado,
    simulado: resultado.simulado,
    destinatarios,
    vencimientos: items.length,
    error: resultado.error,
  };
}

/** Reporte programado: padrón completo en Excel y PDF reimportable por correo. */
export async function sendScheduledReport(): Promise<DigestResult> {
  const destinatarios = getNotificationRecipients();
  if (destinatarios.length === 0) {
    return {
      enviado: false,
      simulado: false,
      destinatarios,
      vencimientos: 0,
      error: 'No hay destinatarios configurados (NOTIFICATION_RECIPIENTS).',
    };
  }

  const data = await getVehicles({ limit: 5000 });
  const fecha = new Date().toISOString().slice(0, 10);
  const excel = await generateExcelExport(data.vehicles);
  const pdf = generarPadronPdfImportable(data.vehicles);

  const resultado = await sendEmail({
    to: destinatarios,
    subject: `Reporte programado del padrón (${fecha})`,
    text: `Adjunto el padrón vehicular con ${data.vehicles.length} unidades registradas al ${fecha}.`,
    html: `<p style="font-family:Segoe UI,Arial,sans-serif;font-size:14px">
      Adjunto el padrón vehicular con <b>${data.vehicles.length}</b> unidades registradas al ${fecha}.
      Incluye el Excel oficial y el PDF con formato reimportable.</p>`,
    attachments: [
      {
        filename: `padron_vehicular_${fecha}.xlsx`,
        content: excel,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
      { filename: `padron_vehicular_${fecha}.pdf`, content: pdf, contentType: 'application/pdf' },
    ],
  });

  return {
    enviado: resultado.enviado,
    simulado: resultado.simulado,
    destinatarios,
    vencimientos: 0,
    error: resultado.error,
  };
}