/// <reference types="vite/client" />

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
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
