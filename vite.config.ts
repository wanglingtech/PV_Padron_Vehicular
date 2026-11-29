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
  };
});
