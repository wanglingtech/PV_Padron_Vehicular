/**
 * Regenera `database/schema.sql` a partir de `backend/db/schema.ts` usando
 * `drizzle-kit export --sql`.
 *
 * `database/schema.sql` es una referencia completa del esquema para crear una
 * base vacía o revisar el modelo en un solo archivo. La fuente de verdad sigue
 * siendo `backend/db/schema.ts`; los cambios incrementales viven en `drizzle/`.
 *
 * Uso:
 *   npm run db:schema-sql
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const drizzleKitBin = resolve(root, 'node_modules', 'drizzle-kit', 'bin.cjs');

const result = spawnSync(
  process.execPath,
  [drizzleKitBin, 'export', '--config=backend/db/drizzle.config.ts', '--sql'],
  { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
);

if (result.error) {
  console.error('No se pudo ejecutar drizzle-kit export:', result.error.message);
  process.exit(1);
}
if (result.status !== 0) {
  console.error('drizzle-kit export falló:');
  console.error(result.stderr || result.stdout || '(sin salida)');
  process.exit(result.status ?? 1);
}

// Algunas versiones de dotenv/drizzle-kit escriben avisos antes del SQL.
const lines = (result.stdout || '').replace(/\r\n/g, '\n').split('\n');
const firstSqlLine = lines.findIndex((line) => line.startsWith('CREATE TABLE '));
if (firstSqlLine === -1) {
  console.error('drizzle-kit export no devolvió sentencias CREATE TABLE. Revisa la conexión y el .env.');
  process.exit(1);
}

const sql = lines
  .slice(firstSqlLine)
  .filter((line) => !line.includes('--> statement-breakpoint'))
  .join('\n')
  .trim();

if (!sql.includes('CREATE TABLE "vehicles"')) {
  console.error('El SQL exportado no contiene la tabla vehicles; no se sobrescribe database/schema.sql.');
  process.exit(1);
}

const header = `-- =============================================================================
-- ESQUEMA COMPLETO DE BASE DE DATOS POSTGRESQL - GESTIÓN DE PADRÓN VEHICULAR
-- =============================================================================
-- ARCHIVO GENERADO AUTOMÁTICAMENTE desde backend/db/schema.ts
-- No editar a mano: regenerar con \`npm run db:schema-sql\`
-- (equivale a \`drizzle-kit export --config=backend/db/drizzle.config.ts --sql\`)
-- Aplicar el esquema a una base: \`npm run db:push\`
-- =============================================================================
`;

const outPath = resolve(root, 'database', 'schema.sql');
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${header}\n${sql}\n`, 'utf8');

const tables = (sql.match(/^CREATE TABLE /gm) || []).length;
console.log(`database/schema.sql regenerado: ${tables} tablas, ${sql.split('\n').length} líneas de SQL.`);
