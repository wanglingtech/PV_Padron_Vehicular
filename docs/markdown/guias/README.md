# Guías de configuración del `.env`

Esta carpeta reúne una guía por cada grupo de datos sensibles del proyecto:
contraseñas, claves y ajustes que viven en el archivo `.env`.

| Guía | Qué cubre |
| :--- | :--- |
| [01 · PostgreSQL](01-postgresql.md) | Crear la base, el usuario y su contraseña; conectar la API. |
| [02 · Sesiones, seguridad y demo](02-sesiones-seguridad-y-demo.md) | `JWT_SECRET`, cookies, CORS, cuentas demo y administrador real. |
| [03 · Correo SMTP](03-correo-smtp.md) | Obtener la clave de correo en Gmail, Brevo o Resend. |
| [04 · Gemini (IA)](04-gemini.md) | Obtener la API key y entender cuándo se usa. |
| [05 · Notificaciones y reportes](05-notificaciones-y-reportes.md) | Destinatarios, horarios y reportes programados. |
| [06 · Escritorio y móvil](06-escritorio-y-movil.md) | `VITE_API_BASE_URL`, `PORT` y el espejo SQLite. |
| [07 · Despliegue gratuito y demo](07-despliegue-gratuito-y-demo.md) | Neon + Render sin costo, entornos separados y demo público seguro. |

---

## 1. Cómo funciona el archivo `.env`

El servidor carga el `.env` **una sola vez, al arrancar** (`server.ts` importa
`dotenv/config`). Por eso, cada vez que cambies un valor debes **detener y
volver a arrancar** `npm run dev`. Los cambios no se aplican en caliente.

- `.env` es tu archivo real y **no se versiona** (está en `.gitignore`).
- `.env.example` es la plantilla pública, sin contraseñas, que sí se versiona.
- En producción (Vercel, Railway, etc.) no se sube `.env`: las mismas claves se
  cargan en el panel de variables de entorno del proveedor.

## 2. Crear tu `.env`

```powershell
# Desde la raíz del proyecto
Copy-Item .env.example .env
```

Luego abre `.env` y reemplaza los valores de ejemplo. Reglas de formato:

| Regla | Correcto | Incorrecto |
| :--- | :--- | :--- |
| Una variable por línea | `SQL_HOST="localhost"` | `SQL_HOST=localhost SQL_PORT=5432` |
| Sin espacios alrededor del `=` | `JWT_SECRET="abc123"` | `JWT_SECRET = "abc123"` |
| Valores con comillas | `SMTP_PASSWORD="clave con espacios"` | `SMTP_PASSWORD=clave con espacios` |
| Comentarios con `#` | `# esto es un comentario` | — |
| Sin comillas tipográficas | `"clave"` | `“clave”` |

Las variables que no definas usan su valor por defecto (indicado en cada guía).

## 3. Orden recomendado de configuración

1. **PostgreSQL** → sin base de datos el servidor no arranca.
2. **`JWT_SECRET`** → sesiones seguras.
3. **Correo SMTP** → recuperación de contraseña y notificaciones.
4. **Notificaciones** → destinatarios y horarios.
5. **Gemini** → solo si vas a importar PDF escaneados.
6. **Escritorio/móvil** → solo si compilas la app de escritorio.

## 4. Resumen de variables

| Variable | Guía | ¿Obligatoria? | Si falta… |
| :--- | :--- | :--- | :--- |
| `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` | [01](01-postgresql.md) | Sí | El servidor no arranca. |
| `SQL_PORT` | [01](01-postgresql.md) | No (`5432`) | Usa 5432. |
| `SQL_SSL` | [01](01-postgresql.md) | No (`false`) | Sin SSL. |
| `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` | [01](01-postgresql.md) | Solo para `db:push` | `db:push` falla. |
| `JWT_SECRET` | [02](02-sesiones-seguridad-y-demo.md) | Sí en producción | Se usa un secreto de desarrollo y avisa en consola. |
| `JWT_EXPIRES_IN` | [02](02-sesiones-seguridad-y-demo.md) | No (`8h`) | Sesión de 8 horas. |
| `AUTH_COOKIE_NAME`, `AUTH_COOKIE_SECURE`, `AUTH_COOKIE_SAME_SITE` | [02](02-sesiones-seguridad-y-demo.md) | No | Valores seguros por defecto. |
| `CORS_ORIGIN` | [02](02-sesiones-seguridad-y-demo.md) | No | Mismo origen únicamente. |
| `AUTH_DEV_MODE`, `SEED_DEMO_DATA`, `ALLOW_DEMO_ACCOUNTS` | [02](02-sesiones-seguridad-y-demo.md) | No | Solo desarrollo. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | [03](03-correo-smtp.md) | No | Modo simulación (no envía correos). |
| `SMTP_SECURE`, `SMTP_FROM_NAME`, `APP_PUBLIC_URL` | [03](03-correo-smtp.md) | No | Valores por defecto. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | [04](04-gemini.md) | No | Sin fallback de IA para PDF escaneado. |
| `NOTIFICATION_RECIPIENTS`, `NOTIFICATIONS_*`, `SCHEDULER_ENABLED` | [05](05-notificaciones-y-reportes.md) | No | No se envían resúmenes. |
| `REPORTS_ENABLED`, `REPORTS_DAY` | [05](05-notificaciones-y-reportes.md) | No | Sin reporte semanal. |
| `VITE_API_BASE_URL` | [06](06-escritorio-y-movil.md) | Solo escritorio/móvil | La web usa el mismo origen. |
| `PORT`, `NODE_ENV` | [06](06-escritorio-y-movil.md) | No | Puerto 3000 y modo desarrollo. |

## 5. Verificación rápida

Al arrancar `npm run dev` deberías ver:

```text
Conexión a PostgreSQL verificada (localhost:5432/padron_vehicular)
Sistema de Padrón Vehicular ejecutándose en http://0.0.0.0:3000
[scheduler] Activo: recordatorios a las 8:00 (reportes programados desactivados).
```

- Si falta **PostgreSQL**, verás “No se pudo conectar a PostgreSQL…”.
- Si falta **SMTP**, en consola aparece “MODO SIMULACIÓN” cuando se intenta enviar.
- Si falta **Gemini**, los PDF digitales se siguen importando igual (la IA es
  solo el respaldo para documentos escaneados).

## 6. Seguridad

- Nunca subas `.env` a Git ni lo compartas por chat/capturas.
- Rota una clave si crees que se filtró (cambia el valor y reinicia).
- Usa **contraseñas de aplicación**, no la contraseña principal de tu correo.
- Cada máquina y cada entorno (desarrollo, pruebas, producción) tiene su `.env`.

## 7. Despliegue gratuito (portafolio)

Para publicar el demo sin pagar: **Neon** (base de datos) + **Render** (API y
frontend). El repositorio incluye `render.yaml`. El paso a paso, los comandos,
los límites del plan gratuito y la separación entre demo y real están en
[07 · Despliegue gratuito y demo](07-despliegue-gratuito-y-demo.md).

Regla de oro: el demo público usa una base propia; nunca la de la asociación.