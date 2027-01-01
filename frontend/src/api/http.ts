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
 *
 * Modo demo (`VITE_DEMO_MODE=true`, solo en compilaciones para portafolio como
 * Vercel): las peticiones `/api/...` se responden en el navegador contra un
 * backend sintético en memoria (`frontend/src/demo/`). El modo real nunca
 * importa ese módulo: Vite elimina la rama al compilar.
 */

import { fetchWithRecovery } from './connection.ts';

/** URL base normalizada (sin barra final). Vacía = mismo origen. */
export const API_BASE_URL: string = (
  import.meta.env?.VITE_API_BASE_URL ?? ''
)
  .trim()
  .replace(/\/+$/, '');

/** Indica si esta compilación es la demostración pública con datos ficticios. */
export function isDemoMode(): boolean {
  return String(import.meta.env.VITE_DEMO_MODE ?? '').trim().toLowerCase() === 'true';
}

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
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (import.meta.env.VITE_DEMO_MODE === 'true') {
    const { handleDemoRequest } = await import('../demo/handler.ts');
    return handleDemoRequest(path, init);
  }
  const url = buildApiUrl(path);
  if (import.meta.env.PROD && path.startsWith('/api/')) return fetchWithRecovery(path, url, init);
  return fetch(url, init);
}

/**
 * Descarga una exportación de la API (`/api/export`, plantillas, etc.).
 *
 * En la web real abre la URL en una pestaña nueva (el backend responde con el
 * archivo y `Content-Disposition`). En modo demo no existe backend: se genera
 * el archivo sintético en el navegador y se descarga.
 */
export async function openApiDownload(path: string): Promise<void> {
  if (import.meta.env.VITE_DEMO_MODE === 'true') {
    const { downloadDemoExport } = await import('../demo/handler.ts');
    await downloadDemoExport(path);
    return;
  }
  window.open(buildApiUrl(path), '_blank');
}
