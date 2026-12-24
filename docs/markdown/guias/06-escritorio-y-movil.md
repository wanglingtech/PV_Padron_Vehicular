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

## 4. Inicio, pantallas de carga y recursos

`index.html` ya incluye una pantalla inicial accesible antes de cargar React y
usa [`frontend/public/favicon.svg`](../../../frontend/public/favicon.svg) como
icono y marca. Las vistas también tienen indicadores de carga y usan carga
diferida para módulos pesados. Esto es una base, no prueba que cada pantalla o
dispositivo esté optimizado.

Al mejorar el arranque:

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

El comportamiento de releases y el aviso de actualización se define en
[`../FASE-3-ESCRITORIO.md`](../FASE-3-ESCRITORIO.md). Antes de habilitar la
distribución, cada destino debe mostrar la versión instalada, consultar su
canal correspondiente y explicar las notas de versión. Una versión nueva ofrece
**Actualizar ahora** o **Más tarde**, informa el progreso real y permite seguir
usando el sistema si no se actualiza de inmediato, salvo una política crítica
aprobada explícitamente.

La web normal requiere desplegar la nueva versión. Si se agrega PWA, debe
detectar el service worker nuevo y pedir confirmación antes de recargar; la
aplicación empaquetada no debe confundirse con un auto-update web.

## 6. Resumen de variables opcionales

| Variable | Dónde se usa | Valor sugerido |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Escritorio/móvil | URL completa de la API. |
| `PORT` | Servidor | `3000`. |
| `NODE_ENV` | Servidor | `production` al publicar. |
| `APP_PUBLIC_URL` | Correos | Dominio público del frontend. |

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