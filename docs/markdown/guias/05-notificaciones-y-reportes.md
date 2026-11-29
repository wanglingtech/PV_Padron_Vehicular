# 05 · Notificaciones de vencimiento y reportes programados

El servidor revisa los documentos (AFOCAT/SOAT, CITV, curso vial y licencia) y
envía un correo con los que están vencidos o por vencer. También puede enviar
un reporte periódico del padrón.

> Requiere el correo configurado (guía [03](03-correo-smtp.md)). Sin SMTP, el
> envío queda en **modo simulación** y solo aparece en la consola.

## Variables implicadas

```dotenv
# A quién se envía el resumen (coma o punto y coma)
NOTIFICATION_RECIPIENTS="presidente@asociacion.pe,secretaria@asociacion.pe"

# Hora local del envío (0-23) y días de anticipación
NOTIFICATIONS_HOUR="8"
NOTIFICATIONS_DAYS="30"

# Interruptores
NOTIFICATIONS_ENABLED="true"
SCHEDULER_ENABLED="true"

# Reporte semanal del padrón (Excel + PDF reimportable)
REPORTS_ENABLED="false"
REPORTS_DAY="1"      # 0 = domingo, 1 = lunes, ...
```

| Variable | Efecto |
| :--- | :--- |
| `NOTIFICATION_RECIPIENTS` | Destinatarios. Si está vacío, el envío devuelve “No hay destinatarios configurados”. |
| `NOTIFICATIONS_HOUR` | A partir de esa hora se envía el resumen del día (una sola vez). |
| `NOTIFICATIONS_DAYS` | Ventana de aviso: documentos que vencen dentro de esos días o ya vencidos. |
| `NOTIFICATIONS_ENABLED` | `false` desactiva los recordatorios. |
| `SCHEDULER_ENABLED` | `false` apaga el programador completo (recordatorios y reportes). |
| `REPORTS_ENABLED` | `true` activa el reporte periódico por correo. |
| `REPORTS_DAY` | Día de la semana del reporte. |

## Cómo funciona el programador

1. Al arrancar el servidor se inicia una revisión automática.
2. Cada **15 minutos** comprueba si toca enviar.
3. El resumen de vencimientos se envía **una vez al día**, desde
   `NOTIFICATIONS_HOUR` en adelante.
4. El reporte se envía **una vez por semana**, en `REPORTS_DAY`, también desde
   la hora configurada.
5. Si reinicias el servidor después de la hora de envío, el resumen del día se
   envía igual (no se pierde).

En consola verás:

```text
[scheduler] Activo: recordatorios a las 8:00 (reportes programados desactivados).
[scheduler] Resumen de vencimientos: 2 documentos, enviado.
```

## Activar paso a paso

1. Configura el correo (guía 03) y reinicia.
2. Define `NOTIFICATION_RECIPIENTS` con correos reales.
3. Ajusta `NOTIFICATIONS_HOUR` y `NOTIFICATIONS_DAYS`.
4. Si quieres el reporte semanal: `REPORTS_ENABLED="true"` y `REPORTS_DAY`.
5. Reinicia y revisa la línea `[scheduler]` en consola.

## Probar sin esperar la hora

- En la app: **Vencimientos → “Enviar por correo”**. Muestra si se envió, si fue
  simulación o el error.
- El correo lista placa, padrón, tipo de documento, fecha y días restantes, con
  los vencidos en rojo.

## WhatsApp

El envío automático por WhatsApp no está activado (requiere WhatsApp Business
API). Por ahora se usa el **Directorio**: cada persona tiene un enlace `wa.me`
que abre el chat con el mensaje listo para enviar. Es manual y no consume cuota.

## Errores frecuentes

| Síntoma | Causa | Solución |
| :--- | :--- | :--- |
| “No hay destinatarios configurados” | `NOTIFICATION_RECIPIENTS` vacío | Agrega correos separados por coma. |
| “Modo simulación” al enviar | Falta SMTP | Configura la guía 03 y reinicia. |
| No llega el correo diario | Hora aún no alcanzada o `SCHEDULER_ENABLED=false` | Revisa hora del sistema y variables. |
| Llega dos veces | Se reinició el servidor en otra sesión | Es un aviso por proceso; configura una sola instancia en producción. |
| El reporte no llega | `REPORTS_ENABLED` en `false` o el día no coincide | Revisa `REPORTS_DAY`. |

## Qué incluye cada correo

- **Resumen de vencimientos**: tabla con placa, padrón, documento, fecha de
  vencimiento y estado (días restantes o VENCIDO).
- **Reporte del padrón**: adjuntos `padron_vehicular_FECHA.xlsx` (Excel oficial)
  y `padron_vehicular_FECHA.pdf` (formato interno reimportable).