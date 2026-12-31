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

### 3.2 Actualizador firmado y releases

El escritorio incluye `tauri-plugin-updater` y `tauri-plugin-process`. La clave
pública y el endpoint (`releases/latest/download/latest.json`) viven en
`src-tauri/tauri.conf.json`; la clave privada se genera fuera del repositorio
(`~/.tauri/padron-vehicular.key`) y en CI se inyecta solo como secretos
`TAURI_SIGNING_PRIVATE_KEY` y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

```powershell
npm run firmar:verificar          # comprueba las claves locales
npm run release -- 0.2.0          # sincroniza versiones, commit y tag (--push publica)
```

Al empujar el tag `v0.2.0`, `.github/workflows/desktop.yml` compila con
`--config src-tauri/tauri.release.conf.json` (que activa
`createUpdaterArtifacts`), firma los paquetes, crea el release en borrador con
`latest.json` y lo publica. En Configuración → Actualizaciones se muestra la
versión actual y el botón «Buscar actualizaciones». El canal solo acepta
paquetes firmados con la clave correspondiente a la pública incluida en la app.

### 3.3 PWA instalable

`npm run build` genera además `dist/manifest.webmanifest`, `dist/icons/*`,
`dist/version.json` y `dist/sw.js` (vía `scripts/generate-pwa.mjs`). La PWA usa
el logo del sistema (`frontend/public/logo.svg` y `logo-maskable.svg`) y el
service worker nunca cachea `/api/` ni `version.json`; cuando detecta una
compilación nueva muestra «Recargar para actualizar». El registro del service
worker solo ocurre en compilaciones de producción (`import.meta.env.PROD`).

## 4. Inicio, pantallas de carga y recursos

`index.html` incluye la pantalla inicial accesible antes de cargar React, el
`favicon.svg` y los enlaces al manifiesto e iconos PWA; los iconos nativos
(PNG/ICO/ICNS, Android e iOS) se regeneraron con `npx tauri icon` a partir de
`frontend/public/logo.svg`. Las vistas pesadas se cargan con `React.lazy`.

El rendimiento y las mediciones vigentes están documentados en
[`../CALIDAD.md`](../CALIDAD.md) y en la guía de despliegue. Al tocar el
arranque:

- Reutiliza el `favicon.svg` como fuente visual de la pantalla inicial. Para
  instaladores nativos, genera los tamaños/formats necesarios (PNG, ICO, ICNS y
  recursos Android) desde una imagen cuadrada derivada de ese SVG y verifica
  visualmente cada icono; no sustituyas la configuración nativa por un favicon
  web.
- Mantén la pantalla de inicio hasta que React haya montado; no la retires solo
  porque terminó un temporizador. Si el JavaScript falla o tarda, explica el
  problema y ofrece reintentar/recargar.
- Muestra estados específicos por vista o recurso: esqueleto mientras carga,
  datos al terminar, mensaje vacío cuando no hay datos y error con reintento.
  Conserva datos cacheados cuando la red falla y comunica su antigüedad.
- Indica progreso numérico solo cuando se conoce el progreso real (por ejemplo,
  bytes descargados). Para operaciones sin porcentaje medible usa un estado
  indeterminado; no simules un porcentaje.
- Divide y carga bajo demanda módulos pesados; evita volver a descargar
  catálogos y recursos estáticos inmutables. Comprime imágenes al subirlas y
  limita tamaño/resolución según el uso. No almacenes secretos en el bundle
  `VITE_*`.
- Mide arranque en frío y caliente, tiempos de vistas/API y tamaño de los chunks
  antes y después; no agregues dependencias de optimización sin medir la mejora.

Comprobar al menos 360 px, 768 px y 1440 px, Android/WebView y escritorio, con
red rápida, lenta y desconectada. Cubrir también primer inicio sin caché, caché
disponible, error de API, carga de importación grande y acceso a una vista
después de una actualización.

## 5. Actualizaciones y versión visible

- **Escritorio:** `UpdateContext` consulta `latest.json` al iniciar (3 s) y al recuperar conexión; en Configuración → Actualizaciones se ve la versión instalada y «Buscar actualizaciones». Si hay una versión nueva se muestra versión actual → nueva, notas y fecha, con «Actualizar ahora» / «Más tarde»; la descarga solo empieza tras confirmar, muestra bytes progresados, permite cancelar antes de instalar y verifica la firma. Al terminar reinicia (o avisa si no pudo). Nunca instala ni reinicia sin confirmación.
- **Web / PWA:** `version.json` y el service worker permiten detectar un despliegue nuevo; el banner ofrece «Recargar para actualizar» y no reemplaza nada sin aviso.
- **Variables que importan:** `VITE_API_BASE_URL` (solo escritorio/móvil), `TAURI_SIGNING_PRIVATE_KEY` y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (solo CI de release, nunca en el repo). El detalle del pipeline está en [`../FASE-3-ESCRITORIO.md`](../FASE-3-ESCRITORIO.md) §5–§7.

## 6. Resumen de variables opcionales

| Variable | Dónde se usa | Valor sugerido |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Escritorio/móvil | URL completa de la API. |
| `PORT` | Servidor | `3000`. |
| `NODE_ENV` | Servidor | `production` al publicar. |
| `APP_PUBLIC_URL` | Correos | Dominio público del frontend. |
| `TAURI_SIGNING_PRIVATE_KEY` / `_PASSWORD` | CI de release | Secretos de GitHub; nunca en el repo. |

## 7. Errores frecuentes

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