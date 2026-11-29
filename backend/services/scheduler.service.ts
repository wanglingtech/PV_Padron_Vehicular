/**
 * Programador interno de tareas periódicas (sin dependencias externas).
 *
 * - Recordatorio diario de vencimientos (NOTIFICATIONS_ENABLED != 'false').
 * - Reporte semanal del padrón cuando REPORTS_ENABLED=true.
 *
 * Se ejecuta cada 15 minutos y evita repetir una tarea el mismo día.
 */

import { sendExpirationsDigest, sendScheduledReport } from './notifications.service.ts';

const HORA_ENVIO = Number(process.env.NOTIFICATIONS_HOUR || 8);
const DIA_REPORTE = Number(process.env.REPORTS_DAY || 1); // 0 = domingo

let ultimoDigest = '';
let ultimoReporte = '';

function fechaLocal(fecha: Date): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(
    fecha.getDate()
  ).padStart(2, '0')}`;
}

/** Ejecuta las tareas que correspondan a la hora indicada (exportado para pruebas). */
export async function runScheduledTasks(ahora = new Date()): Promise<{ digest: boolean; reporte: boolean }> {
  const hoy = fechaLocal(ahora);
  let digest = false;
  let reporte = false;

  if (process.env.NOTIFICATIONS_ENABLED !== 'false' && ahora.getHours() >= HORA_ENVIO && ultimoDigest !== hoy) {
    ultimoDigest = hoy;
    digest = true;
    try {
      const resultado = await sendExpirationsDigest(Number(process.env.NOTIFICATIONS_DAYS || 30));
      console.log(
        `[scheduler] Resumen de vencimientos: ${resultado.vencimientos} documentos, ` +
          (resultado.simulado ? 'simulado (sin SMTP).' : resultado.enviado ? 'enviado.' : `error: ${resultado.error}`)
      );
    } catch (error: any) {
      console.error('[scheduler] Error en el resumen de vencimientos:', error?.message);
    }
  }

  if (
    process.env.REPORTS_ENABLED === 'true' &&
    ahora.getDay() === DIA_REPORTE &&
    ahora.getHours() >= HORA_ENVIO &&
    ultimoReporte !== hoy
  ) {
    ultimoReporte = hoy;
    reporte = true;
    try {
      const resultado = await sendScheduledReport();
      console.log(
        `[scheduler] Reporte programado: ` +
          (resultado.simulado ? 'simulado (sin SMTP).' : resultado.enviado ? 'enviado.' : `error: ${resultado.error}`)
      );
    } catch (error: any) {
      console.error('[scheduler] Error en el reporte programado:', error?.message);
    }
  }

  return { digest, reporte };
}

/** Arranca el programador al iniciar el servidor. */
export function startScheduler(): void {
  if (process.env.NODE_ENV === 'test' || process.env.SCHEDULER_ENABLED === 'false') return;

  // Revisión al arrancar: si el servidor se reinició después de la hora de
  // envío, el resumen del día no se pierde.
  runScheduledTasks().catch((error) => console.error('[scheduler]', error?.message));

  const timer = setInterval(() => {
    runScheduledTasks().catch((error) => console.error('[scheduler]', error?.message));
  }, 15 * 60 * 1000);

  timer.unref?.();
  console.log(
    `[scheduler] Activo: recordatorios a las ${HORA_ENVIO}:00` +
      (process.env.REPORTS_ENABLED === 'true' ? ` y reporte semanal (día ${DIA_REPORTE}).` : ' (reportes programados desactivados).')
  );
}