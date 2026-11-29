# Despliegue

Guía para publicar el sistema con presupuesto bajo, priorizando **Vercel** para el frontend y opciones gratuitas para API y base de datos.

---

## Arquitectura actual

Hoy es un **monolito**: `server.ts` arranca Express (`backend/app.ts`) y, en producción, sirve los archivos estáticos de `dist/`.

```bash
npm run build   # genera dist/ (SPA) y dist/server.cjs (API)
npm start       # ejecuta dist/server.cjs en el puerto 3000
```

Variables requeridas en el servidor:

```env
NODE_ENV=production
SQL_HOST=...
SQL_PORT=5432
SQL_USER=...
SQL_PASSWORD=...
SQL_DB_NAME=...
SQL_SSL=true
AUTH_DEV_MODE=false
SEED_DEMO_DATA=false
ALLOW_DEMO_ACCOUNTS=false
JWT_SECRET=<64 caracteres aleatorios>
GEMINI_API_KEY=...
APP_URL=https://tu-dominio.com
```

> `SEED_DEMO_DATA=false` evita que se creen las cuentas de demostración (sus
> contraseñas son públicas). El servidor además **se niega a arrancar** si
> detecta cuentas demo activas en producción.

### Primer arranque en una instalación real

```bash
# 1. Aplicar el esquema
npm run db:push

# 2. Crear tu administrador real (interactivo)
npm run admin:create

# 3. Arrancar
npm run build && npm start
```

Si la base ya tenía cuentas demo, elimínalas antes:

```bash
npm run db:remove-demo-users
```

---

## Opción A — Vercel (frontend) + Railway/Render (API) + Supabase/Neon (BD)

Recomendada para empezar gratis.

### 1. Base de datos en Supabase o Neon

1. Crea un proyecto y una base PostgreSQL.
2. Copia host, puerto, usuario, contraseña y nombre de la base.
3. Activa SSL (`SQL_SSL=true`).
4. Aplica el esquema desde tu máquina apuntando a la base remota:

   ```bash
   # .env apuntando a la BD remota
   npm run db:push
   ```

   > Los free tiers pueden pausar la base por inactividad. Para producción, considera un plan mínimo.

### 2. API en Railway o Render

1. Conecta el repositorio de GitHub.
2. Build: `npm install && npm run build`
3. Start: `npm start`
4. Configura las variables de entorno del servidor.
5. Verifica `GET https://<api>/api/health` → `database: up`.

### 3. Frontend en Vercel

1. Importa el repositorio en Vercel.
2. Framework: **Vite**.
3. Build: `npm run build`
4. Output: `dist`
5. Define `VITE_API_URL=https://<api>`.

**Cambio de código necesario:** hoy el cliente llama a `/api/*` en el mismo origen. Para separar dominios hay que:

```ts
// frontend/src/api/client.ts
const API_BASE = import.meta.env.VITE_API_URL ?? '';
fetch(`${API_BASE}/api/vehicles`, ...)
```

Y en el servidor habilitar CORS para el dominio de Vercel.

---

## Opción B — Todo en Railway

1. Crea un proyecto y añade PostgreSQL.
2. Despliega el repositorio como servicio Node.
3. Build: `npm run build` · Start: `npm start`.
4. Usa `DATABASE_URL` o las variables `SQL_*` del addon.
5. Railway inyecta `PORT`; el servidor ya lo respeta (`Number(process.env.PORT) || 3000`).

---

## Opción C — Vercel serverless

Vercel no ejecuta un servidor Express persistente tal cual. Requiere:

- Separar la API en funciones (`api/*.ts`) o adaptar Express con un handler serverless.
- Reutilizar `backend/app.ts` como handler serverless (la lógica ya está fuera de `server.ts`).
- Configurar `CORS_ORIGIN` y cookies `SameSite=None; Secure` si frontend y API quedan en dominios distintos.
- Usar una base gestionada con pool compatible con serverless (Neon/Supabase con pooler).

Es la opción más limpia a largo plazo, pero implica refactor. Está en el roadmap.

---

## Opción D — Demo público gratuito (Neon + Render)

> Guía detallada: [`guias/07-despliegue-gratuito-y-demo.md`](guias/07-despliegue-gratuito-y-demo.md).

Para presentar el sistema completo sin pagar infraestructura. **No requiere
cambiar código**: es el mismo build, con los entornos separados por variables.

### ¿Supabase, Neon o Firebase?

| Servicio | ¿Sirve para el backend? | Nota |
| :--- | :--- | :--- |
| **Neon** | Sí: PostgreSQL gratuito. | Se suspende por inactividad y **despierta solo** al recibir una conexión. Es la mejor opción para un portafolio. |
| **Supabase** | Sí: PostgreSQL gratuito. | Muy completo (Auth, Storage), pero el plan gratuito **pausa** el proyecto tras varios días sin uso y hay que reactivarlo desde el panel. |
| **Firebase** | No, no es un reemplazo directo. | Es NoSQL (Firestore); este sistema es relacional (Drizzle + joins + reportes SQL). Migrarlo sería reescribir la capa de datos. Sus Cloud Functions además requieren plan Blaze (con tarjeta). |

**Recomendación:** Neon para la base y Render para la API + frontend. Ambos
tienen plan gratuito y se escalan cambiando de plan, sin tocar el código.

### 1. Base de datos en Neon

1. Crea un proyecto en <https://neon.tech> (plan gratuito).
2. Copia del panel: host, base, usuario y contraseña.
3. Crea un archivo **`.env.prod`** en la raíz (está ignorado por Git):

   ```env
   SQL_HOST="ep-xxxx.region.aws.neon.tech"
   SQL_PORT="5432"
   SQL_USER="neondb_owner"
   SQL_PASSWORD="..."
   SQL_DB_NAME="neondb"
   SQL_SSL="true"
   SQL_ADMIN_USER="neondb_owner"
   SQL_ADMIN_PASSWORD="..."
   JWT_SECRET="<64 caracteres aleatorios>"
   AUTH_DEV_MODE="false"
   SEED_DEMO_DATA="true"        # demo público
   ALLOW_DEMO_ACCOUNTS="true"   # demo público
   APP_PUBLIC_URL="https://tu-servicio.onrender.com"
   ```

4. Aplica el esquema a esa base sin tocar tu `.env` local:

   ```powershell
   $env:DOTENV_CONFIG_PATH=".env.prod"
   npm run db:push
   Remove-Item Env:\DOTENV_CONFIG_PATH
   ```

### 2. API + frontend en Render

El repositorio incluye `render.yaml`.

1. En Render: **New → Blueprint** y selecciona el repositorio.
2. Render crea el servicio `padron-vehicular` con:
   - Build: `npm install && npm run build`
   - Start: `npm start`
   - Health check: `/api/health`
3. En el panel, completa las variables marcadas como `sync: false` con los
   mismos valores de `.env.prod`. Para el demo, `SEED_DEMO_DATA=true` y
   `ALLOW_DEMO_ACCOUNTS=true` ya vienen definidos en el blueprint.
4. El servicio sirve frontend y API en la misma URL, así que no hay CORS.

### 3. Cuentas: demo para el portafolio, admin para el entorno real

Los comandos actúan sobre la base que indique `DOTENV_CONFIG_PATH`.

```powershell
# Crear el administrador en la base remota
$env:DOTENV_CONFIG_PATH=".env.prod"
npm run admin:create
Remove-Item Env:\DOTENV_CONFIG_PATH

# Eliminar las cuentas demo (solo en un entorno real)
$env:DOTENV_CONFIG_PATH=".env.prod"
npm run db:remove-demo-users
Remove-Item Env:\DOTENV_CONFIG_PATH
```

- **Demo público:** no ejecutes `db:remove-demo-users`; deja las cuentas de
  ejemplo y `ALLOW_DEMO_ACCOUNTS=true`.
- **Entorno real:** `SEED_DEMO_DATA=false`, `ALLOW_DEMO_ACCOUNTS=false`, crea
  el administrador y elimina las cuentas demo.

### 4. Separación de entornos

| Entorno | Archivo / panel | Base | Flags |
| :--- | :--- | :--- | :--- |
| Local | `.env` | PostgreSQL local | `SEED_DEMO_DATA=false` (o `true` si quieres demo) |
| Demo público | `.env.prod` + variables de Render | Neon (proyecto demo) | `SEED_DEMO_DATA=true`, `ALLOW_DEMO_ACCOUNTS=true`, `AUTH_DEV_MODE=false` |
| Real | Variables de Render (u otro servicio) | Neon (proyecto real) | todo `false` + admin real |

Nunca apuntes el demo público a la base real: si alguien borra o edita datos,
solo afecta al proyecto demo.

### 5. Límites del plan gratuito

- Render **duerme** el servicio por inactividad: el primer acceso tarda unos
  segundos y el programador de notificaciones no corre mientras duerme.
- Neon **suspende** la base por inactividad y la despierta al conectar; puede
  tardar un momento en el primer acceso.
- Para un portafolio es suficiente. Al crecer: cambiar de plan en Render/Neon
  o mover el servicio a Railway, sin cambios de código.

---

## Correo saliente (SMTP) — recuperación de contraseña

El envío de correos reales (recuperación de contraseña vía `POST /api/auth/forgot-password`) requiere un servidor SMTP configurado. Si `SMTP_HOST` está vacío, el sistema entra en **modo simulación**: no envía correo, solo imprime el enlace de restablecimiento en la consola del servidor.

### Opciones gratuitas y escalables

| Proveedor | Free tier | SMTP_HOST | Notas |
| :--- | :--- | :--- | :--- |
| **Brevo** | 300 correos/día | `smtp-relay.brevo.com` | Requiere verificar el remitente; ideal para empezar sin costo. |
| **Resend** | 100 correos/día | `smtp.resend.com` | Requiere dominio verificado; `SMTP_USER` es literalmente `resend`. |
| **Gmail** | ~500/día (pruebas) | `smtp.gmail.com` | Usar **App Password** (no la contraseña de la cuenta). Solo para pruebas. |

### Variables de entorno

Añade al `.env` del servidor (valores de ejemplo con Brevo):

```env
SMTP_HOST="smtp-relay.brevo.com"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="tu-correo@tu-dominio.com"
SMTP_PASSWORD="TU_CLAVE_SMTP_DE_BREVO"
SMTP_FROM="no-reply@tu-dominio.com"
SMTP_FROM_NAME="Sistema de Padrón Vehicular"
APP_PUBLIC_URL="https://tu-dominio.com"
```

- `SMTP_PORT="587"` + `SMTP_SECURE="false"` → usa STARTTLS.
- `SMTP_PORT="465"` + `SMTP_SECURE="true"` → TLS implícito.
- `SMTP_FROM` debe coincidir con un remitente verificado en tu proveedor (Brevo/Resend exigen verificación de dominio o dirección).
- `APP_PUBLIC_URL` se usa para construir el enlace de restablecimiento que llega al correo.

### Pasos con Brevo (recomendado para inicio gratuito)

1. Crea una cuenta en [Brevo](https://www.brevo.com/).
2. Verifica tu dirección de correo como remitente (o verifica tu dominio completo).
3. En la sección **SMTP & API**, obtén tu **SMTP login** y **SMTP password** (clave de SMTP, no la de la cuenta).
4. Configura las variables de entorno arriba en tu proveedor de hosting (Railway, Render, etc.).
5. Reinicia el servicio y prueba `POST /api/auth/forgot-password` con un correo real.
6. Verifica que llegue el correo y que el enlace funcione.

### Pasos con Gmail App Password (solo pruebas locales)

1. Activa la verificación en 2 pasos en tu cuenta de Google.
2. Genera una **Contraseña de aplicación** (16 caracteres) para "Correo".
3. Configura `SMTP_USER` con tu correo Gmail y `SMTP_PASSWORD` con esa contraseña de 16 caracteres.
4. No uses la contraseña normal de tu cuenta de Gmail: fallará la autenticación.

---

## Dominio, HTTPS y seguridad

- Vercel y Railway proveen HTTPS automático.
- Configura `APP_URL` con el dominio final.
- Restringe CORS al dominio del frontend.
- Nunca subas `.env`; usa el panel de variables del proveedor.
- Activa backups automáticos de la base.
- Monitorea `/api/health` con un servicio externo (UptimeRobot, Better Stack).

---

## Checklist de despliegue

- [ ] Base creada y esquema aplicado.
- [ ] Variables de entorno cargadas en el proveedor.
- [ ] `AUTH_DEV_MODE=false` y `NODE_ENV=production`.
- [ ] `SEED_DEMO_DATA=false` y `ALLOW_DEMO_ACCOUNTS=false`.
- [ ] Administrador real creado con `npm run admin:create` (contraseña de 12+ caracteres).
- [ ] Cuentas demo eliminadas (`npm run db:remove-demo-users`).
- [ ] `JWT_SECRET` generado y único (no el de `.env.example`).
- [ ] `/api/health` responde `database: up`.
- [ ] Frontend apunta a la API correcta (`VITE_API_URL`).
- [ ] CORS configurado.
- [ ] Backup inicial descargado.
- [ ] Dominio y HTTPS verificados.
- [ ] Pruebas manuales de los módulos críticos.

---

## Costos estimados (referencia)

| Servicio | Free tier | Notas |
| :--- | :--- | :--- |
| Vercel | Sí | Suficiente para SPA. |
| Railway | Trial/crédito | Luego ~$5/mes. |
| Render | Free con suspensión | No ideal para producción. |
| Supabase | 500 MB | Pausa por inactividad. |
| Neon | 0.5 GB | Pausa por inactividad. |

> Verifica siempre los límites vigentes de cada proveedor.
