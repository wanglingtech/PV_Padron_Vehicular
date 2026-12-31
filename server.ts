import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './backend/app.ts';
import { startScheduler } from './backend/services/scheduler.service.ts';

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const app = await createApp();
  const server = http.createServer(app);

  // Integración Vite / Servidor de Archivos Estáticos
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      // En middlewareMode Vite abre un WebSocket propio en el puerto 24678.
      // Al entregarle nuestro servidor HTTP reutiliza el puerto de la API y
      // dos instancias de `npm run dev` dejan de chocar por ese puerto.
      server: { middlewareMode: true, hmr: { server } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    // Origen independiente para no compartir cookies de sesión, caché ni IndexedDB.
    if (PORT === 3000 && !process.env.VITE_DEMO_URL) {
      const demo = await createViteServer({
        mode: 'demo',
        cacheDir: 'node_modules/.vite-demo',
        server: { host: '127.0.0.1', port: 5174, strictPort: true, hmr: false },
      });
      try {
        await demo.listen();
        server.on('close', () => void demo.close());
      } catch {
        await demo.close();
        console.warn('Demo local no disponible: revisa el puerto 5174.');
      }
    }
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // El service worker, el index, el manifiesto y version.json deben
    // revalidarse siempre para que las actualizaciones no queden atrapadas en
    // la caché HTTP del navegador. Los assets con hash sí pueden cachearse.
    const noCacheFiles = new Set(['sw.js', 'index.html', 'version.json', 'manifest.webmanifest']);
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (noCacheFiles.has(path.basename(filePath))) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sistema de Padrón Vehicular ejecutándose en http://0.0.0.0:${PORT}`);
    startScheduler();
  });
}

startServer().catch((err) => {
  console.error('Fallo al iniciar el servidor:', err);
  process.exit(1);
});
