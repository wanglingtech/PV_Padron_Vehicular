# 03 · Correo SMTP: obtener la clave y configurarlo

El correo se usa para:

1. Enviar el enlace de **restablecimiento de contraseña**.
2. Enviar el **resumen de vencimientos** (guía 05).
3. Enviar el **reporte programado** del padrón (guía 05).

Sin SMTP configurado la app sigue funcionando en **modo simulación**: no envía
nada y escribe el mensaje en la consola del servidor.

## Variables implicadas

```dotenv
SMTP_HOST="smtp-relay.brevo.com"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="tu-correo@tu-dominio.com"
SMTP_PASSWORD="TU_CLAVE_SMTP"
SMTP_FROM="no-reply@tu-dominio.com"
SMTP_FROM_NAME="Sistema de Padrón Vehicular"
APP_PUBLIC_URL="http://localhost:3000"
```

| Variable | Para qué sirve |
| :--- | :--- |
| `SMTP_HOST` | Servidor de correo. Si queda vacío → modo simulación. |
| `SMTP_PORT` | `587` (STARTTLS) o `465` (TLS directo). |
| `SMTP_SECURE` | `true` para 465; con 587 déjalo `false`. Se activa solo en 465. |
| `SMTP_USER` / `SMTP_PASSWORD` | Credenciales que entrega el proveedor. |
| `SMTP_FROM` | Remitente visible. Debe estar autorizado en el proveedor. |
| `SMTP_FROM_NAME` | Nombre que verá el destinatario. |
| `APP_PUBLIC_URL` | URL base para armar el enlace `/restablecer-contrasena?token=…`. En producción debe ser tu dominio real. |

> La contraseña SMTP **no es** la contraseña de tu correo. Es una clave
> específica de la aplicación o del proveedor. Si la pierdes, se revoca y se
> genera otra.

## Opción A · Gmail (pruebas)

1. Activa la **verificación en dos pasos** en tu cuenta de Google.
2. Entra a <https://myaccount.google.com/apppasswords>.
3. Crea una “contraseña de aplicación” (nombre: *Padrón Vehicular*).
4. Google muestra **16 caracteres**. Esa es tu `SMTP_PASSWORD`.

```dotenv
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="tu-cuenta@gmail.com"
SMTP_PASSWORD="abcd efgh ijkl mnop"
SMTP_FROM="tu-cuenta@gmail.com"
SMTP_FROM_NAME="Padrón Vehicular"
```

> Si no aparece la opción de contraseñas de aplicación, tu cuenta no tiene la
> verificación en dos pasos activada o es una cuenta corporativa administrada.

## Opción B · Brevo (recomendada para producción)

1. Crea la cuenta en <https://www.brevo.com>.
2. En **Senders & Domains**, agrega y verifica el correo remitente
   (`SMTP_FROM`). Sin verificar, el envío falla con error 550.
3. En **SMTP & API → SMTP**, copia el usuario y genera una **SMTP key**.

```dotenv
SMTP_HOST="smtp-relay.brevo.com"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="tu-correo@tu-dominio.com"
SMTP_PASSWORD="xsmtpsib-...la-clave-generada..."
SMTP_FROM="no-reply@tu-dominio.com"
SMTP_FROM_NAME="Sistema de Padrón Vehicular"
```

## Opción C · Resend

1. Crea la cuenta en <https://resend.com>.
2. En **API Keys**, crea una clave con permiso de envío.
3. Para usar tu dominio como remitente, verifícalo en **Domains**. Para pruebas
   puedes usar `onboarding@resend.dev` como `SMTP_FROM`.

```dotenv
SMTP_HOST="smtp.resend.com"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="resend"
SMTP_PASSWORD="re_...la-api-key..."
SMTP_FROM="onboarding@resend.dev"
```

## Paso final · Probar

1. Reinicia el servidor (`npm run dev`).
2. Abre la app → pantalla de login → **“¿Olvidaste tu contraseña?”**, escribe tu
   correo y envía.
3. Si el SMTP está bien, llega un correo con el botón *Restablecer mi contraseña*.
4. También puedes probar el resumen de vencimientos: **Vencimientos → Enviar
   por correo** (necesita `NOTIFICATION_RECIPIENTS`, ver guía 05).

Sin SMTP configurado, en la consola del servidor verás el enlace del correo:

```text
[email] MODO SIMULACIÓN: no hay SMTP_HOST configurado.
[email] Para: admin@asociacion.pe
[email] Enlace: http://localhost:3000/restablecer-contrasena?token=...
```

## Errores frecuentes

| Error | Causa | Solución |
| :--- | :--- | :--- |
| `535 Authentication failed` | Usuario o clave SMTP incorrectos | Revisa `SMTP_USER`/`SMTP_PASSWORD`; regenera la clave. |
| `550 Sender not verified` | El remitente no está autorizado | Verifica `SMTP_FROM` en el proveedor. |
| `ETIMEDOUT` / `ECONNECTION` | Puerto bloqueado | Prueba 587 con `SECURE=false` o 465 con `SECURE=true`. |
| El correo no llega | Spam o `APP_PUBLIC_URL` mal | Revisa spam, dominio y que la URL sea la correcta. |
| Enlace del correo apunta a localhost | `APP_PUBLIC_URL` sin configurar | Define tu dominio real en producción. |

> No pegues `SMTP_PASSWORD` en capturas ni en repositorios. Si se filtra,
> revócala en el proveedor y genera otra.