# 06 · Escritorio, móvil y otros ajustes

Esta guía cubre las variables que solo importan al compilar la app de
escritorio/móvil o al cambiar cómo se sirve la web.

## 1. `VITE_API_BASE_URL` (solo escritorio y móvil)

En la web, el frontend y la API viven en el mismo servidor: las peticiones a
`/api/...` funcionan solas. En la app de escritorio la página se sirve desde
`tauri://localhost`, así que `/api` no existe y hay que indicar la URL completa.

```dotenv
# Solo para escritorio/móvil
VITE_API_BASE_URL="http://localhost:3000"
```

En producción usa tu dominio real:

```dotenv
VITE_API_BASE_URL="https://padron.mi-asociacion.pe"
```

Notas:

- El prefijo `VITE_` es obligatorio: Vite solo expone al frontend las variables
  que empiezan así.
- Se aplica al **compilar/arrancar**, no en caliente: reinicia `npm run dev` o
  vuelve a compilar la app.
- Deja la variable vacía (o comentada) para la web normal.
- Esta URL es pública por naturaleza; no pongas secretos aquí.

## 2. `PORT` y `NODE_ENV`

```dotenv
PORT="3000"
NODE_ENV="development"   # "production" para el build
```

| Variable | Efecto |
| :--- | :--- |
| `PORT` | Puerto del servidor. Por defecto 3000. Si lo cambias, usa el mismo valor en `VITE_API_BASE_URL`. |
| `NODE_ENV` | `production` sirve los archivos compilados de `dist/`, activa cookies `Secure` y desactiva los tokens de desarrollo. |

Con `NODE_ENV="production"` primero se compila y luego se arranca:

```powershell
npm run build
npm start
```

## 3. App de escritorio (Tauri)

Requisitos: Rust instalado (`rustc --version`) y los prerequisitos de Tauri
para Windows (WebView2 y Build Tools de Visual Studio).

```powershell
npm run desktop:dev      # ventana de escritorio en desarrollo
npm run desktop:build    # instalador .exe / .msi
npm run desktop:android  # .apk (requiere Android Studio)
```

Para el escritorio, el `.env` del servidor no se empaqueta: la app se conecta a
la API mediante `VITE_API_BASE_URL`.

### 3.1 Espejo SQLite (ya integrado)

El espejo local ya está instalado y registrado:

- Dependencias: `@tauri-apps/plugin-sql` (npm) y `tauri-plugin-sql` (crate, con
  `features = ["sqlite"]`).
- Registro: `src-tauri/src/lib.rs` y permiso `sql:default` en
  `src-tauri/capabilities/default.json`.
- Esquema: `frontend/src/repository/offline/sqlite-schema.ts`.
- Apertura: `frontend/src/repository/offline/sqlite.ts`, invocado desde
  `frontend/src/main.tsx` solo dentro de Tauri.

En la web el módulo no se descarga. El detalle técnico está en
[`../FASE-3-ESCRITORIO.md`](../FASE-3-ESCRITORIO.md) y en
[`../FASE-2-OFFLINE.md`](../FASE-2-OFFLINE.md), sección 10.

## 4. Resumen de variables opcionales

| Variable | Dónde se usa | Valor sugerido |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Escritorio/móvil | URL completa de la API. |
| `PORT` | Servidor | `3000`. |
| `NODE_ENV` | Servidor | `production` al publicar. |
| `APP_PUBLIC_URL` | Correos | Dominio público del frontend. |

## Errores frecuentes

| Síntoma | Causa | Solución |
| :--- | :--- | :--- |
| La app de escritorio muestra “Failed to fetch” | `VITE_API_BASE_URL` vacía o incorrecta | Define la URL y recompila. |
| La web deja de cargar la API | `VITE_API_BASE_URL` apunta a otro sitio | Déjala vacía para la web. |
| Cambié `VITE_API_BASE_URL` y no pasa nada | Vite la fija al arrancar | Reinicia `npm run dev` o recompila. |
| El build arranca pero no sirve archivos | Falta `npm run build` | Compila antes de `npm start`. |
| `cargo` no se reconoce | Rust no está en el PATH | Instala Rust y abre una terminal nueva. |

> Las variables `VITE_*` se **incrustan** en el bundle del frontend: cualquiera
> puede leerlas. Nunca pongas contraseñas, claves SMTP ni la API key de Gemini
> con prefijo `VITE_`.