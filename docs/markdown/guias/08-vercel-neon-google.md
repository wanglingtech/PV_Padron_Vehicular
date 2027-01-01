# Padrón Vehicular: despliegue desde cero

Repositorio: [wanglingtech/PV_Padron_Vehicular](https://github.com/wanglingtech/PV_Padron_Vehicular). Usé las conexiones de Composio a Vercel y Neon. Estos pasos permiten repetir la operación desde las consolas. Si usas los proyectos existentes, **salta la creación y la importación del esquema**.

## 1. Demo pública

Desde el celular escribe exactamente `https://pv-padron-demo.vercel.app` (sin `www`). Para Google usa `https://pv-padron-vehicular.vercel.app` en Chrome o Safari. Evita los enlaces temporales de despliegue.

### Desarrollo en Windows

En PowerShell como administrador ejecuta `Start-Service postgresql-x64-17` y comprueba `Get-Service postgresql-x64-17`. Cuando indique `Running`, abre una terminal normal en el proyecto, ejecuta `npm run dev` y entra a `http://localhost:3000`. Para terminar, pulsa Ctrl+C y ejecuta `Stop-Service postgresql-x64-17` como administrador. Esto afecta a todas las bases de esa instancia local. Neon funciona independientemente.

`VITE_DEMO_URL` admite una sola URL, la de la demo. El sitio normal usa la API de su propio origen. Deja `VITE_API_BASE_URL` sin definir en la web y en desarrollo local para evitar enviar datos de pruebas a producción.

1. En Vercel, selecciona **Add New → Project → Import** y autoriza el repositorio de GitHub. Rama de producción: `main`.
2. Nombre: `pv-padron-demo`. Directorio raíz: `./`. Framework: Other. El `vercel.json` de la raíz ejecuta `npm run build:demo` y publica `dist-demo`.
3. Deja vacías las variables. Pulsa **Deploy**. Abre https://pv-padron-demo.vercel.app y entra como administrador de prueba.
4. Crea una unidad, abre otra pestaña y comprueba que no aparece. Cierra sesión y vuelve a entrar: el cambio se pierde. La caché del navegador conserva recursos de interfaz; los registros viven en memoria por pestaña. Google es simulado. No introduzcas documentos reales.

## 2. Neon Free

1. En [Neon](https://console.neon.tech), selecciona la organización Free y **New Project**. Usé `pv-padron-vehicular`, PostgreSQL 17, AWS US East (N. Virginia), base `padron` y propietario `pv_owner`. Si el asistente crea otra base, crea el rol y la base desde **Roles & Databases** y selecciona `padron` en el editor.
2. En el compute de la rama principal fija mínimo y máximo en **0,25 CU**. Deja la suspensión automática predeterminada (5 minutos). No configures comprobaciones periódicas de `/api/health`: consultan PostgreSQL y pueden mantenerlo despierto. Vigila **Usage** y almacenamiento, especialmente los adjuntos. El límite de cómputo no limita el total de horas.
3. En **SQL Editor**, conectado como propietario a la base vacía, ejecuta [database/schema.sql](../../../database/schema.sql) una vez. Apliqué sus 47 sentencias en lote mediante el endpoint SQL HTTPS de Neon. Comprueba las 21 tablas de esta versión con `SELECT count(*) FROM information_schema.tables WHERE table_schema='public';`. No importé datos locales.
4. Crea un usuario de aplicación distinto del propietario. Sustituye el marcador por una contraseña aleatoria única generada en tu gestor y guárdala allí. Ejecuta como propietario:

```sql
CREATE ROLE pv_app LOGIN PASSWORD 'REEMPLAZAR_ANTES_DE_EJECUTAR';
GRANT USAGE ON SCHEMA public TO pv_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pv_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pv_app;
```

5. Para futuras migraciones usa el propietario con conexión directa, revisa el SQL y concede al rol de aplicación los permisos necesarios sobre las tablas y secuencias nuevas. No vuelvas a ejecutar el esquema completo. No ejecutes pruebas ni semillas de demostración contra Neon.

## 3. Aplicación real

1. Importa el mismo repositorio en otro proyecto Vercel, `pv-padron-vehicular`. Elige **Root Directory → production**, **Other** y permite incluir archivos externos al directorio raíz. Usa `main`. El archivo [production/vercel.json](../../../production/vercel.json) instala desde la raíz, compila el cliente, empaqueta Express y dirige `/api/*` a una función. El resto se sirve desde `dist`. La función reutiliza hasta dos conexiones por instancia.
2. En Neon → **Connect**, selecciona `padron`, activa **Connection pooling** y copia solo el host que incluye `-pooler`. En Vercel → **Settings → Environment Variables** configura únicamente **Production**. Sustituye los tres marcadores sin comillas. Marca `SQL_PASSWORD` y `JWT_SECRET` como sensibles. Generé una contraseña de 32 bytes y un secreto independiente de 48 bytes, ambos en hexadecimal.

```dotenv
SQL_HOST=<host agrupado de Neon, sin protocolo ni puerto>
SQL_PORT=5432
SQL_USER=pv_app
SQL_PASSWORD=<contraseña del rol pv_app>
SQL_DB_NAME=padron
SQL_SSL=true
JWT_SECRET=<96 caracteres hexadecimales aleatorios>
AUTH_DEV_MODE=false
SEED_DEMO_DATA=false
ALLOW_DEMO_ACCOUNTS=false
SCHEDULER_ENABLED=false
GOOGLE_DEFAULT_ROLE=operator
VITE_DEMO_URL=https://pv-padron-demo.vercel.app
```

3. Pulsa **Deploy**. En la web deja `VITE_API_BASE_URL` sin definir: la API usa el mismo dominio. Nunca pongas contraseñas en variables `VITE_`. No copies `.env` local a Vercel. Las vistas previas carecen de acceso a la base real.
4. Abre https://pv-padron-vehicular.vercel.app/api/health y comprueba `status: ok`, `database: up`. En una ventana privada `/api/persons` debe rechazar la consulta. Sin Google ni usuarios creados no hay acceso administrativo. El servidor no ejecuta tareas programadas en esta función.

### Esperas y límites de acceso

Estos ajustes son opcionales. Los valores predeterminados funcionan aunque no se definan en Vercel:

| Variable | Valor | Efecto |
|---|---:|---|
| `VITE_READ_RETRIES` | 1 | Entre 0 y 2 reintentos en lecturas seleccionadas de producción ante fallo de red o HTTP 502/503/504. Requiere recompilar. |
| `LOGIN_FAILURE_LIMIT` | 3 | Fallos consecutivos de contraseña por correo y red. El contador caduca tras cinco minutos sin fallos y se borra al acertar. |
| `LOGIN_COOLDOWN_SECONDS` | 30 | Pausa tras alcanzar el límite. El servidor responde 429 con `Retry-After`. |
| `LOGIN_IP_LIMIT` | 10 | Límite general de fallos en 15 minutos por IP o red IPv6, compartido por Google y contraseña. |

El aviso aparece si una solicitud tarda más de 900 ms o necesita reintentarse. No se consulta `/api/health` periódicamente. El mensaje de conexión confirma una respuesta JSON satisfactoria, no que se haya guardado un cambio. No se repiten automáticamente inicios de sesión, cargas ni envíos desde esta capa. La demo usa memoria y el servidor local de desarrollo no activa los reintentos.

Los límites residen en memoria por instancia y se reinician con ella. Para garantizar una cuota global entre réplicas, configura un almacén compartido con expiración y contadores atómicos o un control equivalente en la entrada del servicio. Antes de aumentar la concurrencia, mide latencia, conexiones activas y consumo de Neon. El máximo por instancia no equivale al total de la aplicación.

## 4. Google: habilitar el primer acceso

1. En [Google Cloud Console](https://console.cloud.google.com/) crea o elige un proyecto y abre **Google Auth Platform → Branding**. Nombre: `Padrón Vehicular`. Elige tu correo de soporte y contacto. Guarda.
2. En **Audience** elige **External** para Gmail personal. Mientras esté en pruebas, agrega en **Test users** tu cuenta y la cuenta de prueba. Para una organización cerrada de Workspace puedes elegir Internal. Usa únicamente identidad básica: `openid`, `email`, `profile`.
3. En **Clients → Create client → Web application**, nombre `Padrón Vehicular Web`. En **Authorized JavaScript origins** añade cada origen por separado, sin ruta ni barra final:

```text
https://pv-padron-vehicular.vercel.app
http://localhost:3000
```

4. Si usas `http://127.0.0.1:3000`, agrégalo también. Omite la demo y las URLs temporales. Deja vacíos los URI de redirección: el botón usa un callback JavaScript. Si Google exige verificar el dominio, usa un dominio propio verificado y actualiza los orígenes.
5. Copia el **Client ID** completo, terminado en `.apps.googleusercontent.com`. En Vercel, proyecto real → **Settings → Environment Variables → Production**, añade los dos valores siguientes. Para probar localmente, edita las mismas claves en `.env`. Reemplaza ambos ejemplos:

```dotenv
GOOGLE_CLIENT_ID=123456789012-ejemplo.apps.googleusercontent.com
GOOGLE_OWNER_EMAILS=tu.correo@gmail.com
```

6. Usa únicamente direcciones verificadas de propietarios de confianza, separadas por comas. No se necesita Client Secret. En **Deployments → ⋯ → Redeploy** vuelve a desplegar producción; en local reinicia `npm run dev`. Comprueba `/api/auth/providers`, luego inicia sesión. Tu cuenta nueva debe obtener `developer`; una cuenta nueva ordinaria obtiene `operator` y queda pendiente de asignación. Para revocar privilegios también revisa el rol guardado en Usuarios.
7. Antes de abrir el acceso a terceros, revisa la audiencia, los requisitos de publicación de Google y las políticas de privacidad. No compartas credenciales ni tokens en capturas.

## 5. Registro de la puesta en marcha

- Demo: creé el proyecto asociado a GitHub, lancé el despliegue de `main` y comprobé la entrada y salida en Chromium. Registré cero peticiones a `/api/`.
- Neon: proyecto `dawn-salad-33350511` independiente. Tras inicializar el servicio comprobé ocho roles. La aplicación usa `pv_app`. Mantén las credenciales de propietario fuera de Vercel.
- Producción: creé el segundo proyecto con las variables anteriores. La función falló al arrancar. Revisé los registros, diferí la carga de PDF e incluí Canvas. Después resolví la incompatibilidad entre ExcelJS y Archiver usando ExcelJS precompilado. Con `0133f2a` comprobé `/api/health` (200), `/api/auth/providers` (200, Google desactivado), `/api/persons` sin sesión (401), login vacío (400) y el enlace a la demo. La extracción PDF en producción sigue sin probarse.
- GitHub → **Settings → Secrets and variables → Actions → Variables**: creé `VITE_API_BASE_URL=https://pv-padron-vehicular.vercel.app` para las compilaciones nativas. No incluyas `/api` al final. La variable no activa una publicación. Antes de distribuir instaladores hay que comprobar CORS y autenticación en cada dispositivo.
- Para actualizar, sube los cambios revisados a `main` y comprueba ambos proyectos en **Deployments**. Si falla una actualización, selecciona el último despliegue válido y usa **Rollback**. Esto no revierte migraciones de Neon.
