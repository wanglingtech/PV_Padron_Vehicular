import { createApp } from '../app.cjs';

let ready;
export default async function handler(req, res) {
  if (process.env.VERCEL_ENV !== 'production') {
    return res.status(503).end();
  }
  try {
    ready ??= createApp();
    const app = await ready;
    return app(req, res);
  } catch {
    ready = undefined;
    return res.status(503).json({ error: 'Servicio temporalmente no disponible.' });
  }
}
