import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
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
          manualChunks: {
            react: ['react', 'react-dom'],
            pdf: ['jspdf', 'jspdf-autotable'],
            excel: ['exceljs'],
          },
        },
      },
    },
  };
});
