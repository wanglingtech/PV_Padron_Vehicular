/**
 * Esquema SQLite espejo del modelo principal (Fase 2 offline).
 *
 * La app de escritorio (Tauri) mantiene una copia local en SQLite con la misma
 * información que PostgreSQL, para poder operar sin red. Estas sentencias se
 * aplican al abrir la base la primera vez; la versión permite migrar después.
 */

export const SQLITE_MIRROR_VERSION = 1;

export const SQLITE_MIRROR_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS mirror_meta (
     clave TEXT PRIMARY KEY,
     valor TEXT NOT NULL
   )`,

  `CREATE TABLE IF NOT EXISTS persons (
     id INTEGER PRIMARY KEY,
     dni TEXT NOT NULL UNIQUE,
     full_name TEXT NOT NULL,
     phone TEXT,
     address TEXT,
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   )`,

  `CREATE TABLE IF NOT EXISTS vehicles (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     server_id INTEGER UNIQUE,
     padron_number TEXT NOT NULL,
     plate TEXT NOT NULL,
     brand TEXT NOT NULL DEFAULT '',
     model_year INTEGER NOT NULL DEFAULT 0,
     engine_number TEXT,
     status TEXT NOT NULL DEFAULT 'ACTIVO',
     requires_review INTEGER NOT NULL DEFAULT 0,
     review_notes TEXT,
     updated_at TEXT NOT NULL DEFAULT (datetime('now')),
     synced_at TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS idx_vehicles_padron ON vehicles (padron_number)`,
  `CREATE INDEX IF NOT EXISTS idx_vehicles_plate ON vehicles (plate)`,

  `CREATE TABLE IF NOT EXISTS vehicle_owners (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     vehicle_server_id INTEGER NOT NULL,
     person_dni TEXT NOT NULL,
     full_name TEXT NOT NULL,
     phone TEXT,
     address TEXT,
     is_primary INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS idx_owners_vehicle ON vehicle_owners (vehicle_server_id)`,

  `CREATE TABLE IF NOT EXISTS vehicle_drivers (
     vehicle_server_id INTEGER PRIMARY KEY,
     person_dni TEXT NOT NULL,
     full_name TEXT NOT NULL,
     phone TEXT,
     address TEXT
   )`,

  `CREATE TABLE IF NOT EXISTS documents (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     vehicle_server_id INTEGER NOT NULL,
     tipo TEXT NOT NULL,
     entidad TEXT,
     numero TEXT,
     emision TEXT,
     vencimiento TEXT,
     UNIQUE (vehicle_server_id, tipo)
   )`,
  `CREATE INDEX IF NOT EXISTS idx_documents_vehicle ON documents (vehicle_server_id)`,

  `CREATE TABLE IF NOT EXISTS sync_outbox (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     client_operation_id TEXT NOT NULL UNIQUE,
     entity TEXT NOT NULL,
     entity_id INTEGER,
     operation TEXT NOT NULL,
     payload TEXT NOT NULL,
     state TEXT NOT NULL DEFAULT 'PENDING',
     attempts INTEGER NOT NULL DEFAULT 0,
     last_error TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   )`,
];