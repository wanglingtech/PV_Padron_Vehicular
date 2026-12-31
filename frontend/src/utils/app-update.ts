/**
 * Lógica pura (fácil de probar) de la comprobación de actualizaciones web.
 *
 * En escritorio, Tauri consulta `latest.json` del release y verifica la firma
 * del paquete. En la web no hay instalador: cada despliegue publica
 * `version.json` con un `buildId` distinto, y la app compara ese valor con el
 * de la compilación que está ejecutando. Si difieren, ofrece «Recargar para
 * actualizar» sin reemplazar nada a espaldas del usuario.
 */

import { getAppBuildId, getAppVersion } from './app-version.ts';

export interface WebVersionInfo {
  version: string;
  buildId: string;
  builtAt?: string;
}

export type WebVersionCheck =
  | { status: 'update-available'; info: WebVersionInfo }
  | { status: 'up-to-date'; info: WebVersionInfo }
  | { status: 'unavailable'; reason: 'development' | 'network' | 'invalid' };

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Valida la forma mínima de `version.json` antes de confiar en él. */
export function parseWebVersionInfo(payload: unknown): WebVersionInfo | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as Record<string, unknown>;
  if (!isNonEmptyString(data.version) || !isNonEmptyString(data.buildId)) return null;
  const info: WebVersionInfo = { version: data.version.trim(), buildId: data.buildId.trim() };
  if (isNonEmptyString(data.builtAt)) info.builtAt = data.builtAt.trim();
  return info;
}

/**
 * Hay actualización si cambió el `buildId`. La versión SemVer puede repetirse
 * entre despliegues correctivos; el `buildId` siempre es distinto por build.
 */
export function isWebUpdateAvailable(
  current: { version: string; buildId: string },
  remote: WebVersionInfo
): boolean {
  if (remote.buildId === current.buildId) return false;
  return true;
}

export interface CheckWebVersionOptions {
  /** Inyectable en pruebas. */
  fetchImpl?: typeof fetch;
  /** URL base contra la que resolver `version.json`. */
  baseUrl?: string;
  /** `true` en desarrollo: no hay `version.json` servido por Vite. */
  isDevelopment?: boolean;
  /** Valores actuales inyectables en pruebas. */
  current?: { version: string; buildId: string };
}

export async function checkWebVersion(
  options: CheckWebVersionOptions = {}
): Promise<WebVersionCheck> {
  const isDevelopment =
    options.isDevelopment ??
    (typeof import.meta !== 'undefined' && Boolean(import.meta.env?.DEV));
  if (isDevelopment) return { status: 'unavailable', reason: 'development' };

  const fetcher = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!fetcher) return { status: 'unavailable', reason: 'network' };

  const base =
    options.baseUrl ??
    (typeof document !== 'undefined' ? document.baseURI : 'http://localhost/');
  let url: string;
  try {
    url = new URL('version.json', base).toString();
  } catch {
    return { status: 'unavailable', reason: 'invalid' };
  }

  let response: Response;
  try {
    response = await fetcher(url, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
  } catch {
    return { status: 'unavailable', reason: 'network' };
  }
  if (!response.ok) return { status: 'unavailable', reason: 'network' };

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { status: 'unavailable', reason: 'invalid' };
  }
  const info = parseWebVersionInfo(payload);
  if (!info) return { status: 'unavailable', reason: 'invalid' };

  const current = options.current ?? { version: getAppVersion(), buildId: getAppBuildId() };
  if (isWebUpdateAvailable(current, info)) {
    return { status: 'update-available', info };
  }
  return { status: 'up-to-date', info };
}

/**
 * Traduce errores técnicos del actualizador a mensajes claros para la persona,
 * sin exponer rutas internas ni detalles que no pueda accionar.
 */
export function describeUpdateError(error: unknown, runtime: 'desktop' | 'web'): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  const text = raw.toLowerCase();

  if (/\b404\b|not found|no such file|manifest/i.test(text) && /update|latest\.json|manifest|release/i.test(text)) {
    return 'Todavía no hay un canal de actualizaciones publicado para este equipo. Descarga el instalador desde la página de versiones.';
  }
  if (/signature|minisign|signature verification|public key|pubkey/i.test(text)) {
    return 'La firma de la actualización no es válida. No se instaló nada; avisa al administrador.';
  }
  if (/network|fetch|connect|timeout|timed out|dns|econn|offline|failed to lookup|request failed|socket/i.test(text)) {
    return runtime === 'desktop'
      ? 'No se pudo conectar con el servidor de actualizaciones. Revisa tu conexión e inténtalo de nuevo.'
      : 'No se pudo conectar con el servidor para comprobar actualizaciones. Revisa tu conexión e inténtalo de nuevo.';
  }
  if (/permission|denied|access is denied|not allowed/i.test(text)) {
    return 'El sistema no permitió instalar la actualización. Cierra la aplicación e inténtalo de nuevo o instala el paquete manualmente.';
  }
  if (/unsupported|not supported/i.test(text)) {
    return 'Este equipo o plataforma no admite la actualización automática. Descarga el instalador desde la página de versiones.';
  }
  return runtime === 'desktop'
    ? 'No se pudo actualizar la aplicación. Inténtalo de nuevo más tarde.'
    : 'No se pudo comprobar la actualización. Inténtalo de nuevo.';
}

/** Porcentaje entero (0–100) de descarga, o `null` si aún no se conoce el total. */
export function computeProgressPercent(downloaded: number, total: number | null): number | null {
  if (!total || total <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((downloaded / total) * 100)));
}

/** Formatea bytes para mostrar el tamaño/progreso de una descarga. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const decimals = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[unit]}`;
}
