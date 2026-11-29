# 02 · Sesiones, seguridad y cuentas de demostración

Aquí se explica cómo se firman las sesiones, cómo se guardan las cookies, qué
hacen las variables de desarrollo y cómo quedar listo para producción.

## Variables implicadas

```dotenv
JWT_SECRET="un-secreto-largo-y-aleatorio"
JWT_EXPIRES_IN="8h"
AUTH_COOKIE_NAME="padron_session"
AUTH_COOKIE_SECURE="false"
AUTH_COOKIE_SAME_SITE="lax"
CORS_ORIGIN=""

AUTH_DEV_MODE="true"
SEED_DEMO_DATA="true"
ALLOW_DEMO_ACCOUNTS="false"
```

## Paso 1 · `JWT_SECRET`

Es la clave con la que el servidor firma la sesión. **No es una contraseña de
usuario**: es un secreto interno.

Genera uno nuevo (48 bytes aleatorios):

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copia el resultado en el `.env`:

```dotenv
JWT_SECRET="3f9c...el-valor-completo..."
```

Reglas:

- Al menos 32 caracteres; siempre aleatorio, nunca inventado a mano.
- Si falta en desarrollo, el servidor usa un secreto temporal y avisa en consola.
- Si lo cambias, **todas las sesiones abiertas se cierran** (es normal).
- En producción es obligatorio. Nunca lo compartas.

## Paso 2 · Duración y cookies

| Variable | Valor por defecto | Qué controla |
| :--- | :--- | :--- |
| `JWT_EXPIRES_IN` | `8h` | Cuánto dura la sesión. Formatos: `30m`, `8h`, `7d`. |
| `AUTH_COOKIE_NAME` | `padron_session` | Nombre de la cookie de sesión. |
| `AUTH_COOKIE_SECURE` | automático | `true` exige HTTPS. En producción se activa solo. |
| `AUTH_COOKIE_SAME_SITE` | `lax` | `lax` funciona en el mismo dominio; `none` solo si frontend y API están en dominios distintos (exige HTTPS). |
| `CORS_ORIGIN` | vacío | Orígenes permitidos separados por coma. Vacío = solo el mismo origen. |

Ejemplo si el frontend vive en otro dominio:

```dotenv
AUTH_COOKIE_SECURE="true"
AUTH_COOKIE_SAME_SITE="none"
CORS_ORIGIN="https://padron.mi-asociacion.pe"
```

## Paso 3 · Variables de desarrollo y demo

| Variable | Qué hace | Producción |
| :--- | :--- | :--- |
| `AUTH_DEV_MODE` | Acepta tokens de desarrollo (`dev-admin-token`, `dev-operator-token`) para probar la API sin iniciar sesión. | **`false`** |
| `SEED_DEMO_DATA` | Crea cuentas demo y contenido de ejemplo al arrancar. En desarrollo se activa solo. | **`false`** |
| `ALLOW_DEMO_ACCOUNTS` | Permite arrancar en producción aunque existan cuentas demo. | **`false`** |

Con `SEED_DEMO_DATA=false` el arranque muestra:

```text
Seed de demostración omitido (SEED_DEMO_DATA=false): no se crean cuentas ni contenido de ejemplo.
```

## Paso 4 · Crear el administrador real

Las cuentas demo no sirven en producción. Crea la tuya (te pregunta correo,
nombre y contraseña):

```powershell
npm run admin:create
```

Para eliminar las cuentas demo de una base ya usada:

```powershell
npm run db:remove-demo-users
```

> Las contraseñas de los usuarios **no** van en el `.env`. Se guardan cifradas
> (argon2id) en PostgreSQL y se cambian desde la interfaz o con el enlace de
> “¿Olvidaste tu contraseña?” (requiere correo configurado, ver guía 03).

## Paso 5 · Checklist antes de publicar

- [ ] `JWT_SECRET` aleatorio de al menos 32 caracteres.
- [ ] `AUTH_DEV_MODE="false"`.
- [ ] `SEED_DEMO_DATA="false"` y cuentas demo eliminadas.
- [ ] `AUTH_COOKIE_SECURE="true"` (HTTPS).
- [ ] `CORS_ORIGIN` con el dominio real (si aplica).
- [ ] `SQL_PASSWORD` distinta a la de desarrollo.
- [ ] `.env` fuera de Git y sin capturas compartidas.

## Errores frecuentes

| Síntoma | Causa | Solución |
| :--- | :--- | :--- |
| Vuelve al login tras reiniciar | Cambiaste `JWT_SECRET` | Es esperado: vuelve a iniciar sesión. |
| La cookie no se guarda en otro dominio | `SameSite=lax` o falta `Secure` | Usa `none` + `true` y HTTPS. |
| 401 con `dev-admin-token` en producción | `AUTH_DEV_MODE` desactivado | Inicia sesión normal; los tokens dev no deben usarse en producción. |
| El servidor no arranca por cuentas demo | Hay cuentas demo en producción | Ejecuta `npm run db:remove-demo-users` (no actives `ALLOW_DEMO_ACCOUNTS`). |