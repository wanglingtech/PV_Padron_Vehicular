/**
 * Espejo local en SQLite para la app de escritorio (Tauri).
 *
 * El plugin `@tauri-apps/plugin-sql` se importa de forma dinámica: la build web
 * lo separa en un chunk y solo se descarga si la app corre dentro de Tauri.
 *
 * Registro en `src-tauri/src/lib.rs` y permiso `sql:default` en
 * `src-tauri/capabilities/default.json` (ver docs/markdown/FASE-2-OFFLINE.md).
 */

import { SQLITE_MIRROR_DDL, SQLITE_MIRROR_VERSION } from './sqlite-schema.ts';

/** `true` cuando la app corre dentro de Tauri. */
export function isSqliteAvailable(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

let conexion: any = null;

/** Abre (o reutiliza) la base local y aplica el esquema espejo. */
export async function openSqliteMirror(): Promise<any | null> {
  if (!isSqliteAvailable()) return null;
  if (conexion) return conexion;

  const { default: Database } = await import('@tauri-apps/plugin-sql');

  conexion = await Database.load('sqlite:padron-vehicular.db');
  await applySqliteSchema();
  return conexion;
}

/** Crea las tablas espejo y registra la versión del esquema. */
export async function applySqliteSchema(): Promise<void> {
  if (!conexion) return;

  for (const sentencia of SQLITE_MIRROR_DDL) {
    await conexion.execute(sentencia);
  }

  await conexion.execute(
    `INSERT INTO mirror_meta (clave, valor) VALUES ('version', $1)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`,
    [String(SQLITE_MIRROR_VERSION)]
  );
}

/** Versión del esquema aplicada en la base local, o `null` si no está abierta. */
export async function getMirrorVersion(): Promise<number | null> {
  if (!conexion) return null;
  const filas: Array<{ valor: string }> = await conexion.select(
    `SELECT valor FROM mirror_meta WHERE clave = 'version'`
  );
  return filas[0] ? Number(filas[0].valor) : null;
}

/** Para pruebas o para cerrar sesión: libera la conexión en memoria. */
export function resetSqliteMirror(): void {
  conexion = null;
}