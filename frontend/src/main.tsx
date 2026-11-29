import './lib/patch-fetch.ts';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import 'leaflet/dist/leaflet.css';
import './index.css';
import { flushOutbox, listPendingOperations } from './repository/offline/outbox.ts';

// Al recuperar la conexión se reenvían las escrituras que quedaron en cola.
if (typeof window !== 'undefined') {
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
