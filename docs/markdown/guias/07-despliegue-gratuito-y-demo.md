# 07 · Despliegue gratuito y entorno demo

Guía para publicar el sistema completo (frontend + API + base de datos) **sin
pagar infraestructura**, y para separar el **demo del portafolio** de una
instalación **real** sin mezclar datos.

> Si solo quieres entender cada clave del `.env`, empieza por
> [`README.md`](README.md) de esta carpeta.

---

Para los dos proyectos publicados, consulta [Vercel, Neon Free y Google paso a paso](08-vercel-neon-google.md).

## Demo pública para Vercel

Importa el repositorio desde la raíz. `vercel.json` ejecuta `npm run build:demo`
y publica exclusivamente `dist-demo/`. No agregues credenciales, `DATABASE_URL`,
SMTP ni variables de la API a Vercel. Usa un dominio independiente del servidor
institucional. Los usuarios, adjuntos y cambios del padrón son de prueba y se
reinician al recargar o cerrar sesión. Cada pestaña tiene su propia copia en
memoria. La caché de la PWA solo guarda la interfaz en cada navegador.
Google es simulado. Las importaciones usan ejemplos;
el respaldo JSON es parcial y la restauración está deshabilitada.

En desarrollo, `npm run dev` en el puerto 3000 sirve también la demo en
`http://127.0.0.1:5174`. Para ejecutar solo la demo usa `npm run dev:demo`.
En la aplicación real configura `VITE_DEMO_URL` con la URL HTTPS publicada
antes de compilar. El enlace abre el sitio separado.

## Google en la aplicación web real

En [Google Cloud](https://console.cloud.google.com/auth/clients) crea un cliente
OAuth de **Aplicación web**, configura la pantalla de consentimiento y registra
los orígenes JavaScript exactos, por ejemplo `http://localhost:3000` y el
dominio HTTPS de producción, sin rutas. En el `.env` del servidor:

```dotenv
GOOGLE_CLIENT_ID=REEMPLAZAR.apps.googleusercontent.com
GOOGLE_OWNER_EMAILS=
GOOGLE_DEFAULT_ROLE=operator
VITE_DEMO_URL=
```

Escribe en `GOOGLE_OWNER_EMAILS` únicamente correos de propietarios de confianza
separados por comas y reinicia el servidor. Nunca incluyas un secreto de cliente.
Se aceptan correos verificados de Gmail y Google Workspace. Se comprueba el token
en el servidor, se vincula la identidad y se conserva el rol existente; los
propietarios pueden obtener acceso de desarrollador. El resto recibe el rol
predeterminado al registrarse. El operario de Google sin unidad solo accede
a la portada pública y a su sesión hasta que le asignen un padrón o cambien
su rol. Revisa los permisos de lectura de ese rol antes
de habilitar Google y restringe el público en la consola si el sistema es interno.
Para dejar solo el acceso local, vacía `GOOGLE_CLIENT_ID`.

## Instaladores en GitHub Actions

En **Settings → Secrets and variables → Actions → Variables** configura
`VITE_API_BASE_URL` con la API real HTTPS sin `/api` ni barra final, y opcionalmente
`VITE_DEMO_URL`. En **Actions → Escritorio y Android → Run workflow** selecciona
`main`. Descarga los artefactos de Windows, Linux, macOS y Android ARM64 desde la
ejecución. Las etiquetas `vX.Y.Z` correspondientes a la versión del proyecto
publican el release y las firmas del actualizador. Android usa un almacén
PKCS12 con alias `padron` para el APK y AAB. Conserva una copia privada del
almacén y su contraseña, así como de las claves del actualizador.
La firma de actualizaciones no acredita al editor ante Windows ni sustituye
la notarización de Apple. Nunca publiques llaves privadas ni contraseñas.

## 1. Alternativa con servidor y PostgreSQL

El resto de esta guía describe instalaciones con API y base de datos, incluida
la alternativa de mantener una instancia de pruebas persistente.

El sistema es un **monolito**: un servidor Node que sirve la interfaz y la API,
más una base PostgreSQL. Se despliega igual en todos lados; lo único que cambia
son las variables de entorno y la base de datos.

| Entorno | Para qué | Base de datos | Cuentas |
| :--- | :--- | :--- | :--- |
| **Local** | desarrollo y pruebas en tu PC | PostgreSQL local exclusiva de desarrollo; tests usan `padron_vehicular_test` | admin local y datos sintéticos, nunca una copia de producción |
| **Demo público** | portafolio, cualquiera puede entrar | Neon (proyecto demo) | cuentas demo |
| **Real** | uso de la asociación | Neon (proyecto real) | admin real, sin demo |

Regla de oro: **el demo nunca apunta a la base real**. Si alguien borra algo en
el demo, solo se rompe el demo. La separación incluye base de datos, variables
de entorno, API, cuentas, medios y canal de actualización; no basta con cambiar
el nombre que se muestra en pantalla.

---

## 2. Qué servicios usar

| Servicio | Papel | Plan gratuito | A tener en cuenta |
| :--- | :--- | :--- | :--- |
| **Neon** | Base PostgreSQL | Sí | Se suspende por inactividad y **despierta sola** al conectar. |
| **Supabase** | Base PostgreSQL | Sí | Muy completo, pero **pausa** el proyecto tras días sin uso y hay que reactivarlo en el panel. |
| **Render** | API + frontend | Sí | El servicio **duerme** por inactividad; el primer acceso tarda en despertar. |
| **Firebase** | — | — | No sirve como reemplazo: es NoSQL y el sistema es relacional (Drizzle, joins, reportes SQL). |

La combinación recomendada es **Neon + Render**. Cuando el proyecto crezca,
puedes cambiar de plan o mover el servicio a Railway **sin tocar código**.

---

## 3. Base de datos en Neon

### 3.1 Crear el proyecto

1. Entra a <https://neon.tech>, crea una cuenta y un proyecto.
2. Copia los datos de conexión: host, puerto (5432), base, usuario y contraseña.
3. Neon exige SSL: en el `.env` correspondiente debe ir `SQL_SSL="true"`.

### 3.2 Crear `.env.prod`

En la raíz del proyecto, junto a `.env` (que sigue siendo tu entorno local):

```env
SQL_HOST="ep-xxxxxx.region.aws.neon.tech"
SQL_PORT="5432"
SQL_USER="neondb_owner"
SQL_PASSWORD="TU_CLAVE_DE_NEON"
SQL_DB_NAME="neondb"
SQL_SSL="true"

# drizzle-kit los usa al aplicar el esquema
SQL_ADMIN_USER="neondb_owner"
SQL_ADMIN_PASSWORD="TU_CLAVE_DE_NEON"

JWT_SECRET="GENERA_UNO_CON_EL_COMANDO_DE_ABAJO"
AUTH_DEV_MODE="false"
SEED_DEMO_DATA="true"        # demo público: sí
ALLOW_DEMO_ACCOUNTS="true"   # demo público: sí
APP_PUBLIC_URL="https://tu-servicio.onrender.com"
```

Genera el secreto con:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

`.env.prod` **está ignorado por Git** (la regla `.env.*` de `.gitignore`), así
que nunca se sube.

### 3.3 Aplicar el esquema a la base remota

Los scripts leen `.env` por defecto. `DOTENV_CONFIG_PATH` permite apuntar a
otro archivo **sin editar tu `.env` local**:

```powershell
$env:DOTENV_CONFIG_PATH=".env.prod"
npm run db:push
Remove-Item Env:\DOTENV_CONFIG_PATH
```

`db:push` crea o actualiza las tablas en Neon (si algún cambio es destructivo,
drizzle pide confirmación antes de aplicarlo).

### 3.4 Crear el administrador (solo entorno real)

```powershell
$env:DOTENV_CONFIG_PATH=".env.prod"
npm run admin:create
Remove-Item Env:\DOTENV_CONFIG_PATH
```

Te pregunta correo, nombre y contraseña (oculta al escribir). La contraseña se
guarda cifrada; no se escribe en el código ni en los logs.

### 3.5 Eliminar las cuentas demo (solo entorno real)

```powershell
$env:DOTENV_CONFIG_PATH=".env.prod"
npm run db:remove-demo-users
Remove-Item Env:\DOTENV_CONFIG_PATH
```

En el **demo** no ejecutes este comando: ahí las cuentas demo son el acceso.

> El seed es idempotente: si `SEED_DEMO_DATA="true"`, al reiniciar se crean las
> cuentas demo **que falten**. Por eso en el entorno real debe quedar
> `SEED_DEMO_DATA="false"`, o los demo volverían a aparecer.

---

## 4. Desplegar en Render

El repositorio incluye `render.yaml`, que describe el servicio.

1. En Render: **New → Blueprint** y conecta el repositorio de GitHub.
2. Render lee `render.yaml` y crea el servicio `padron-vehicular`:
   - Build: `npm install && npm run build`
   - Start: `npm start`
   - Health check: `/api/health`
   - Plan: free
3. Completa en el panel las variables marcadas `sync: false` (las mismas de
   `.env.prod`): `SQL_*`, `SQL_ADMIN_*`, `JWT_SECRET`, `APP_PUBLIC_URL`.
4. Opcionales: `SMTP_*`, `NOTIFICATION_RECIPIENTS`, `GEMINI_API_KEY`.
5. Espera el deploy y abre la URL `https://<servicio>.onrender.com`.

El servicio sirve **frontend y API en la misma URL**: no hay que configurar
CORS ni cookies entre dominios.

### Variables que definen el tipo de entorno

| Variable | Demo público | Real |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | `production` |
| `AUTH_DEV_MODE` | **`false`** | **`false`** |
| `SEED_DEMO_DATA` | `true` | `false` |
| `ALLOW_DEMO_ACCOUNTS` | `true` | `false` |
| `SQL_SSL` | `true` (Neon) | `true` (Neon) |
| `SMTP_*` | vacío (modo simulación) | el correo real |
| `GEMINI_API_KEY` | vacío o restringida | la clave real |

Con `AUTH_DEV_MODE="true"` cualquiera podría usar los tokens `dev-admin-token`
para entrar sin contraseña. Nunca lo actives en un despliegue público.

---

## 5. Reglas obligatorias para la demo del portafolio y la app real

La demo pública usa únicamente datos sintéticos, escritos para demostración.
No se deben copiar registros, backups, capturas, fotos, DNI, teléfonos,
direcciones, pólizas ni credenciales de la asociación real a la demo, pruebas,
releases públicos o capturas del portafolio.
Identificar la demo como «DEMO — DATOS FICTICIOS» en la interfaz y las capturas;
no generar datos de muestra que correspondan a una persona o empresa real.

| Configuración | Demo del portafolio | Sistema real de la asociación |
| :--- | :--- | :--- |
| API y base de datos | Servicio y proyecto PostgreSQL exclusivos de demo | Servicio y proyecto PostgreSQL exclusivos de producción |
| Datos de ejemplo | Sintéticos; se pueden reiniciar según la política del demo | `SEED_DEMO_DATA=false`; cuentas demo desactivadas/eliminadas |
| Cuentas | Accesos publicados solo para el demo y con permisos limitados | Cuentas individuales reales y contraseñas privadas |
| Variables y secretos | Secretos propios del proyecto demo | Secretos de producción; nunca reutilizar `.env` del demo |
| API empaquetada | URL de la API demo, si se publica un instalador demostrativo | URL de la API real autorizada |
| Releases/updater | Canal, endpoint y claves separados si se distribuye una app demo | Canal de producción controlado; no debe aceptar releases demo |

Si demo y producción deben poder instalarse al mismo tiempo, definir desde antes
del primer release identificadores nativos distintos (Tauri `identifier` /
Android `applicationId`), directorios de datos separados y endpoints/llaves de
actualización distintos. En Android se conserva el identificador y certificado
de cada canal entre sus propias versiones y se incrementa su `versionCode`.
No cambiar la identidad de una app ya distribuida para “separarla” después:
puede impedir la actualización de instalaciones existentes. Si solo se ofrece
demo en navegador, no hace falta generar un instalador demo.

Los valores `VITE_API_BASE_URL` se incrustan en el frontend y no son secretos,
pero determinan a qué sistema se conecta la app publicada. Validar la URL y el
canal en el proceso de release; no crear un build público con la URL de
producción real ni publicar las variables/artefactos secretos del servidor.
Un updater no debe cruzar canales ni cambiar una instalación real por una demo.

---

## 6. Demo público con seguridad

Si el enlace está en tu portafolio, cualquiera puede probarlo. Opciones, de
menos a más riesgo:

### Opción 1 · Solo lectura (recomendada)

Crea un usuario con rol de consulta y úsalo para el demo. Los visitantes ven
padrón, vencimientos, reportes y dashboard, pero no pueden editar ni borrar.
No hay que resetear nada.

### Opción 2 · Escritura con reinicio

Si quieres que prueben la edición o la importación, usa una cuenta demo y
**reinicia la base periódicamente**. Procedimiento manual en el proyecto demo:

```sql
-- En el SQL Editor de Neon (SOLO en el proyecto demo)
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
```

Luego vuelve a aplicar el esquema y reinicia el servicio:

```powershell
$env:DOTENV_CONFIG_PATH=".env.prod"
npm run db:push
Remove-Item Env:\DOTENV_CONFIG_PATH
```

Al arrancar con `SEED_DEMO_DATA="true"` se recrean las cuentas y el contenido
de ejemplo. **Nunca ejecutes esto en el proyecto real.**

Las cuentas demo están definidas en `shared/roles.ts` (correos `@transporte.pe`;
sus contraseñas son públicas y documentadas en `README.md`). No las repitas en
otros documentos ni las reutilices en el entorno real.

---

## 7. Límites del plan gratuito

- **Render duerme** el servicio tras unos minutos sin tráfico. El primer acceso
  tarda en despertar; el programador de notificaciones **no corre dormido**.
- **Neon suspende** la base por inactividad y la despierta al conectar.
- Las notificaciones y reportes programados solo se envían mientras el servicio
  está despierto. Para el portafolio no es un problema; si lo necesitas, se
  puede mantener despierto con un ping periódico externo.
- Si el demo permite escritura y nadie lo reinicia, los datos se van modificando.

---

## 8. Comandos, uno por uno

| Comando | Qué hace |
| :--- | :--- |
| `npm run dev` | Arranca en desarrollo con la base de tu `.env`. |
| `npm run build` | Compila la interfaz y el servidor en `dist/`. |
| `npm start` | Ejecuta el build (`dist/server.cjs`). |
| `npm run db:push` | Crea/actualiza las tablas en la base indicada. |
| `npm run db:generate` | Genera una migración cuando cambias `schema.ts`. |
| `npm run admin:create` | Crea un administrador real (interactivo). |
| `npm run db:remove-demo-users` | Elimina las cuentas demo de la base indicada. |
| `$env:DOTENV_CONFIG_PATH=".env.prod"` | Hace que el siguiente comando use `.env.prod` en vez de `.env`. |
| `Remove-Item Env:\DOTENV_CONFIG_PATH` | Vuelve al `.env` normal. |

---

## 9. Verificación después de desplegar

- [ ] `https://<servicio>.onrender.com/api/health` responde `ok`.
- [ ] Puedes iniciar sesión con el usuario del entorno (admin real o demo).
- [ ] El padrón, vencimientos y dashboard cargan.
- [ ] La importación de Excel y del PDF reimportable funciona.
- [ ] Los reportes PDF/Excel se descargan.
- [ ] En el demo, el envío de correo dice “modo simulación” (no envía).
- [ ] En la consola de Render no aparece “cuentas de demostración activas”
      (en el entorno real).
- [ ] Demo y real usan APIs, bases, cuentas y variables separadas; la demo solo contiene datos sintéticos.

---

## 10. Problemas comunes

| Síntoma | Causa | Solución |
| :--- | :--- | :--- |
| El deploy falla en build | Falta `package-lock` o dependencia | Revisa el log de Render; ejecuta `npm install` en local para validar. |
| `SQL_SSL` error de conexión | SSL no activado | `SQL_SSL="true"` en Render y en `.env.prod`. |
| El servidor no arranca en real | Hay cuentas demo activas | `npm run db:remove-demo-users` y `SEED_DEMO_DATA="false"`. |
| 502 al abrir la URL | Servicio dormido o crasheó | Espera el arranque y revisa los logs de Render. |
| No llegan los correos | SMTP vacío o servicio dormido | Configura `SMTP_*`; recuerda que dormido no envía. |
| La sesión no se mantiene | `JWT_SECRET` cambió | Vuelve a iniciar sesión. |
| Cambié una variable y no pasa nada | Render requiere redeploy | Guarda y espera el nuevo deploy. |

---

## 11. Escalar más adelante

- **Más tráfico:** cambia el plan de Render/Neon. El código no cambia.
- **Separar frontend y API:** Vercel para la interfaz, Render para la API,
  `VITE_API_BASE_URL` y `CORS_ORIGIN`. Requiere cookies `SameSite=None; Secure`.
- **Migrar todo a Railway:** mismo build y start; solo cambian las variables.
- **Entorno real y demo en paralelo:** dos proyectos Neon y dos servicios
  Render, cada uno con sus variables. Los datos nunca se cruzan.

---

[← Guías de configuración](README.md) · [Despliegue](../DESPLIEGUE.md) · [Roadmap](../ROADMAP.md)
