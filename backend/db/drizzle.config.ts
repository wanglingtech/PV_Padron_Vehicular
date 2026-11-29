import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

// Permite apuntar a otra base sin editar el .env local:
//   $env:DOTENV_CONFIG_PATH=".env.prod"; npm run db:push
dotenv.config(process.env.DOTENV_CONFIG_PATH ? { path: process.env.DOTENV_CONFIG_PATH } : undefined);

const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER ?? process.env.SQL_USER;
const password = process.env.SQL_ADMIN_PASSWORD ?? process.env.SQL_PASSWORD;

if (!sqlHost) {
  throw new Error('SQL_HOST must be set in environment variables.');
}
if (!sqlDbName) {
  throw new Error('SQL_DB_NAME must be set in environment variables.');
}
if (!user) {
  throw new Error('SQL_ADMIN_USER (or SQL_USER) must be set in environment variables.');
}
if (!password) {
  throw new Error('SQL_ADMIN_PASSWORD (or SQL_PASSWORD) must be set in environment variables.');
}

export default defineConfig({
  // Rutas relativas a la raíz del proyecto (los scripts npm se ejecutan desde allí)
  schema: './backend/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
    user,
    password,
    database: sqlDbName,
    ssl: process.env.SQL_SSL === 'true',
  },
  verbose: true,
});
