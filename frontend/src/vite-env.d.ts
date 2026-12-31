/// <reference types="vite/client" />

/** Versión de `package.json` inyectada por Vite en tiempo de build. */
declare const __APP_VERSION__: string;
/** Identificador único de la compilación actual (cambia en cada build). */
declare const __APP_BUILD_ID__: string;
/** Fecha ISO de la compilación actual. */
declare const __APP_BUILD_TIME__: string;

/**
 * Variables de entorno expuestas al frontend por Vite.
 * Solo las que empiezan por `VITE_` llegan al navegador; nunca pongas aquí
 * secretos (claves de API, contraseñas, etc.).
 */
interface ImportMetaEnv {
  /**
   * URL base de la API cuando el frontend no se sirve desde el mismo origen
   * que el backend. Es obligatoria en el escritorio (Tauri) y en el móvil,
   * porque `tauri://localhost` no resuelve rutas relativas como `/api`.
   *
   * Ejemplo: `VITE_API_BASE_URL="http://localhost:3000"`.
   * Vacía o ausente = mismo origen (comportamiento web actual).
   */
  readonly VITE_API_BASE_URL?: string;
  /**
   * `"true"` solo en la compilación de demostración (`npm run build:demo`).
   * Activa el backend sintético en memoria y el aviso de «MODO DEMO».
   * Nunca debe activarse en la compilación real (`npm run build`).
   */
  readonly VITE_DEMO_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
