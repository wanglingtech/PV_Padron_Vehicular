/**
 * Punto único de salida HTTP hacia la API.
 *
 * En la web el frontend y el backend comparten origen, así que las rutas
 * relativas (`/api/...`) funcionan tal cual. En el escritorio (Tauri) y en el
 * móvil la página se sirve desde `tauri://localhost` (o `https://tauri.localhost`
 * en Android), donde `/api` apunta al propio contenedor y no al servidor.
 *
 * Para esos casos se define `VITE_API_BASE_URL` en el `.env` del build:
 *
 * ```env
 * VITE_API_BASE_URL="http://localhost:3000"
 * ```
 *
 * Si la variable está vacía, todo queda como antes: mismo origen.
 */

/** URL base normalizada (sin barra final). Vacía = mismo origen. */
export const API_BASE_URL: string = (
  import.meta.env?.VITE_API_BASE_URL ?? ''
)
  .trim()
  .replace(/\/+$/, '');

/**
 * Convierte una ruta de la API en una URL absoluta cuando hay base configurada.
 * Las rutas que ya son absolutas (`http://`, `https://`) y las que no apuntan a
 * `/api` se devuelven sin tocar.
 */
export function buildApiUrl(path: string): string {
  if (!API_BASE_URL || !path.startsWith('/api')) {
    return path;
  }
  return `${API_BASE_URL}${path}`;
}

/**
 * `fetch` con la base de la API resuelta.
 * Úsalo en lugar de `fetch` directo para que el escritorio y el móvil
 * encuentren el servidor.
 */
export function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(buildApiUrl(path), init);
}
