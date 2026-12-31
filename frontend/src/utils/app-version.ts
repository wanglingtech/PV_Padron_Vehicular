/**
 * Versión y entorno de ejecución de la aplicación.
 *
 * Vite inyecta `__APP_VERSION__`, `__APP_BUILD_ID__` y `__APP_BUILD_TIME__`
 * (ver `vite.config.ts`). En pruebas o si faltara la inyección se usan valores
 * seguros de desarrollo.
 */

export function getAppVersion(): string {
  return typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0-dev';
}

export function getAppBuildId(): string {
  return typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';
}

export function getAppBuildTime(): string {
  return typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : '';
}

/** `true` cuando la app corre dentro de Tauri (escritorio o móvil). */
export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Plataforma de ejecución para mostrar mensajes de actualización. */
export function getUpdateRuntime(): 'desktop' | 'web' {
  return isTauriRuntime() ? 'desktop' : 'web';
}
