import './lib/patch-fetch.ts';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { flushOutbox, listPendingOperations } from './repository/offline/outbox.ts';

// Al recuperar la conexión se reenvían las escrituras que quedaron en cola.
if (import.meta.env.VITE_DEMO_MODE === 'true') {
  // La caché de navegación puede recuperar el estado anterior al salir del sitio.
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
  });
} else if (typeof window !== 'undefined') {
  const sincronizar = () => {
    void listPendingOperations()
      .then((pendientes) => (pendientes.length > 0 ? flushOutbox() : null))
      .catch(() => {});
  };

  window.addEventListener('online', sincronizar);
  void sincronizar();
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// En escritorio se crea/actualiza el esquema espejo SQLite al arrancar. Se
// importa de forma dinámica: en la web no se descarga ni se ejecuta.
if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
  void import('./repository/offline/sqlite.ts')
    .then((modulo) => modulo.openSqliteMirror())
    .catch((error) => console.warn('[sqlite] No se pudo abrir el espejo local:', error));
}

// La pantalla de carga vive en index.html para mostrarse antes de que el
// JavaScript termine de cargar; se retira en cuanto la app pinta.
function ocultarPantallaDeCarga() {
  const splash = document.getElementById('boot-splash');
  if (!splash) return;
  splash.classList.add('boot-splash--oculto');
  window.setTimeout(() => splash.remove(), 400);
}

requestAnimationFrame(() => window.setTimeout(ocultarPantallaDeCarga, 120));
