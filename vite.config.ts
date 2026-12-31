import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

// Versión visible de la app y compilación concreta. `buildId` cambia en cada
// build y permite que la web detecte un despliegue nuevo (ver `version.json` y
// `frontend/src/utils/app-update.ts`).
const packageJson = JSON.parse(
  readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')
) as { version: string };
const buildId = `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
const builtAt = new Date().toISOString();

/** Emite `dist/version.json` para que los clientes web detecten despliegues nuevos. */
function versionFilePlugin(): Plugin {
  return {
    name: 'pv-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify({ version: packageJson.version, buildId, builtAt }, null, 2)}\n`,
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // `npm run build:demo` compila con `--mode demo`: activa el backend sintético
  // en memoria y el aviso de MODO DEMO. La compilación real lo fija en "false"
  // y Rollup elimina por completo el módulo de demostración.
  const demoMode = mode === 'demo';

  return {
    plugins: [react(), tailwindcss(), versionFilePlugin()],
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version),
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_BUILD_TIME__: JSON.stringify(builtAt),
      'import.meta.env.VITE_DEMO_MODE': JSON.stringify(demoMode ? 'true' : 'false'),
    },
    publicDir: path.resolve(__dirname, 'frontend/public'),
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'frontend/src'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Sólo se vigila el frontend: el backend se reinicia con `npm run dev`.
      // Vigilar scripts, documentos o datos provoca caídas del watcher en
      // Windows (EBUSY) cuando un archivo se crea o se borra mientras está en
      // uso, y reinicios inútiles del navegador.
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: [
                '**/node_modules/**',
                '**/dist/**',
                '**/coverage/**',
                '**/.git/**',
                '**/backend/**',
                '**/scripts/**',
                '**/docs/**',
                '**/drizzle/**',
                '**/e2e/**',
                '**/api-tests/**',
                '**/src-tauri/**',
                '**/*.log',
              ],
            },
    },
    build: {
      // ExcelJS (≈940 kB) solo se descarga al abrir Importar/Exportar y viaja en
      // su propio chunk; el aviso de tamaño por defecto (500 kB) daría un falso
      // positivo sobre código que no forma parte de la carga inicial.
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          // Librerías pesadas en chunks propios: mejor caché entre despliegues
          // y menos peso en la carga inicial.
          manualChunks(id) {
            const normalized = id.replace(/\\/g, '/');
            // El helper de precarga de Vite lo importa la entrada: si Rollup lo
            // fusiona con jsPDF, el navegador descarga el PDF al arrancar aunque
            // nadie exporte. Se aísla en su propio chunk mínimo.
            if (normalized.endsWith('vite/preload-helper.js')) return 'preload-helper';
            if (normalized.includes('/node_modules/react/') ||
                normalized.includes('/node_modules/react-dom/') ||
                normalized.includes('/node_modules/scheduler/')) return 'react';
            if (normalized.includes('/node_modules/jspdf/') ||
                normalized.includes('/node_modules/jspdf-autotable/')) return 'pdf';
            if (normalized.includes('/node_modules/exceljs/')) return 'excel';
            return undefined;
          },
        },
      },
    },
  };
});
