# 01 · PostgreSQL: base de datos y contraseña

Es donde viven los vehículos, personas, documentos y usuarios. Sin ella el
servidor no arranca.

## Variables implicadas

```dotenv
SQL_HOST="localhost"
SQL_PORT="5432"
SQL_USER="padron_app"
SQL_PASSWORD="TU_CONTRASENA"
SQL_DB_NAME="padron_vehicular"
SQL_SSL="false"

# Solo para drizzle-kit (npm run db:push / db:studio)
SQL_ADMIN_USER="postgres"
SQL_ADMIN_PASSWORD="TU_CONTRASENA_ADMIN"
```

- `SQL_*` es lo que usa la API para trabajar todos los días.
- `SQL_ADMIN_*` se usa solo al aplicar el esquema desde la terminal. Suele ser
  el usuario `postgres` que creaste al instalar.

## Paso 1 · Instalar PostgreSQL

1. Descarga el instalador desde <https://www.postgresql.org/download/windows/>.
2. Durante la instalación te pedirá una **contraseña para el usuario
   `postgres`**. Anótala: esa es `SQL_ADMIN_PASSWORD`.
3. Deja el puerto **5432** (si eliges otro, actualiza `SQL_PORT`).
4. Verifica que el servicio esté corriendo:

```powershell
Get-Service postgresql*
```

## Paso 2 · Crear la base y un usuario para la aplicación

Abre *SQL Shell (psql)* (viene con el instalador) o usa psql en la terminal:

```powershell
psql -U postgres
```

Dentro de psql, ejecuta (cambia la contraseña por una propia):

```sql
CREATE DATABASE padron_vehicular;

CREATE USER padron_app WITH PASSWORD 'CAMBIA_ESTA_CLAVE';

GRANT ALL PRIVILEGES ON DATABASE padron_vehicular TO padron_app;

\c padron_vehicular
GRANT ALL ON SCHEMA public TO padron_app;
\q
```

> Si prefieres ir rápido en desarrollo puedes usar directamente el usuario
> `postgres` en `SQL_USER`. Para producción se recomienda un usuario propio.

## Paso 3 · Rellenar el `.env`

```dotenv
SQL_HOST="localhost"
SQL_PORT="5432"
SQL_USER="padron_app"
SQL_PASSWORD="CAMBIA_ESTA_CLAVE"
SQL_DB_NAME="padron_vehicular"
SQL_SSL="false"

SQL_ADMIN_USER="postgres"
SQL_ADMIN_PASSWORD="LaClaveQuePusisteAlInstalarPostgres"
```

- `SQL_SSL="true"` solo para bases administradas en la nube (Neon, Supabase,
  Cloud SQL). En local debe quedar `false`.
- Guarda el archivo y **reinicia** el servidor.

## Paso 4 · Aplicar el esquema

Con las tablas creadas en código (`backend/db/schema.ts`), aplícalas a la base:

```powershell
npm run db:push        # crea/actualiza las tablas
npm run db:generate    # solo si cambiaste schema.ts y quieres una migración
npm run db:studio      # opcional: explorar los datos
```

Si `db:push` falla, revisa `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` y que el
usuario tenga permisos sobre la base.

## Paso 5 · Verificar

1. Arranca el servidor:

```powershell
npm run dev
```

Debe aparecer:

```text
Conexión a PostgreSQL verificada (localhost:5432/padron_vehicular)
```

2. O prueba directamente con psql:

```powershell
psql -U padron_app -d padron_vehicular -c "SELECT 1;"
```

## Errores frecuentes

| Mensaje | Causa | Solución |
| :--- | :--- | :--- |
| `password authentication failed for user` | Contraseña incorrecta en `.env` | Revisa `SQL_PASSWORD`; si olvidaste la del `postgres`, cámbiala con `psql -U postgres -c "ALTER USER postgres WITH PASSWORD 'nueva';"`. |
| `database "padron_vehicular" does not exist` | No creaste la base | Ejecuta el `CREATE DATABASE` del paso 2. |
| `ECONNREFUSED 127.0.0.1:5432` | El servicio está detenido o el puerto es otro | `Get-Service postgresql*` y revisa `SQL_PORT`. |
| `Configuración de base de datos incompleta` | Faltan variables | Completa `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD` y `SQL_DB_NAME`. |
| `permission denied for schema public` | Usuario sin permisos | Ejecuta los `GRANT` del paso 2. |

## Notas

- La prueba automática (`npm test`) usa otra base: `padron_vehicular_test`
  (o `TEST_SQL_DB_NAME`). No borres tu base de trabajo.
- No borres la base ni el usuario para “arreglar” un error: casi siempre el
  problema está en un valor del `.env` o en el servicio detenido.