/**
 * Genera `dist/sw.js` (service worker de la PWA) tras `vite build`.
 *
 * - Precarga el shell de la aplicación (index.html, JS/CSS de entrada, iconos
 *   y manifiesto) con una caché versionada por `buildId` de `dist/version.json`.
 * - No intercepta `/api/` ni `version.json` (siempre van a la red).
 * - Las navegaciones usan red primero con respaldo en caché (offline).
 * - El worker nuevo queda en espera (`waiting`) hasta que la persona acepta
 *   «Recargar para actualizar»; nunca toma el control a la fuerza.
 *
 * Uso (lo invoca `npm run build`):
 *   node scripts/generate-pwa.mjs
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, process.argv.includes('--demo') ? 'dist-demo' : 'dist');

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

for (const required of ['index.html', 'version.json', 'manifest.webmanifest', 'favicon.svg']) {
  if (!existsSync(join(dist, required))) {
    fail(
      `Falta dist/${required}. Ejecuta \`vite build\` antes que este script (o usa \`npm run build\`).`
    );
  }
}

let versionMeta;
try {
  versionMeta = JSON.parse(readFileSync(join(dist, 'version.json'), 'utf8'));
} catch (error) {
  fail(`dist/version.json no es JSON válido: ${error instanceof Error ? error.message : error}`);
}
if (!versionMeta.buildId || !versionMeta.version) {
  fail('dist/version.json no contiene `version` y `buildId`.');
}

const indexHtml = readFileSync(join(dist, 'index.html'), 'utf8');
const precacheUrls = new Set([
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
]);

// Activos referenciados por index.html (entry JS/CSS, iconos, etc.).
for (const match of indexHtml.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)) {
  const pathname = match[1];
  if (pathname.startsWith('//')) continue;
  const filePath = join(dist, pathname.replace(/^\/+/, ''));
  if (existsSync(filePath) && statSync(filePath).isFile()) {
    precacheUrls.add(pathname);
  } else {
    console.warn(`• Aviso: ${pathname} está referenciado en index.html pero no existe en dist/.`);
  }
}

// Iconos PWA (y cualquier otro archivo estático de public/icons).
const iconsDir = join(dist, 'icons');
if (existsSync(iconsDir)) {
  for (const name of readdirSync(iconsDir).sort()) {
    if (statSync(join(iconsDir, name)).isFile()) precacheUrls.add(`/icons/${name}`);
  }
}

if (![...precacheUrls].some((url) => url.startsWith('/assets/') && url.endsWith('.js'))) {
  fail('No se encontró el bundle JS principal en dist/index.html; no se genera dist/sw.js.');
}

const precache = [...precacheUrls].sort((a, b) => {
  if (a === '/') return -1;
  if (b === '/') return 1;
  return a.localeCompare(b);
});

const cachePrefix = process.argv.includes('--demo') ? 'padron-demo-shell-' : 'padron-shell-';
const cacheName = `${cachePrefix}${String(versionMeta.buildId).replace(/[^a-zA-Z0-9._-]/g, '-')}`;

const swSource = `/*
 * Service worker del Padrón Vehicular (PWA).
 * Archivo GENERADO por scripts/generate-pwa.mjs a partir del build de Vite.
 * No editar a mano: se regenera en cada \`npm run build\`.
 */
const CACHE_NAME = '${cacheName}';
const APP_SHELL = '/index.html';
const PRECACHE_URLS = ${JSON.stringify(precache, null, 2)};

self.addEventListener('install', (event) => {
  // Sin skipWaiting(): la versión nueva espera a que la persona acepte recargar.
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(
        PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' }))
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('${cachePrefix}') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/version.json' || url.pathname === '/sw.js') return;

  // Navegaciones: red primero (para recibir el index.html más reciente) y
  // respaldo en caché si no hay conexión.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(APP_SHELL, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await caches.match(APP_SHELL)) || (await caches.match('/')) || (await caches.match(request));
          return cached || Response.error();
        })
    );
    return;
  }

  // Resto de activos del mismo origen: caché primero con revalidación en red.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached || Response.error());
      return cached || network;
    })
  );
});
`;

writeFileSync(join(dist, 'sw.js'), swSource, 'utf8');
console.log(
  `dist/sw.js generado: caché ${cacheName}, ${precache.length} recursos precargados (v${versionMeta.version}).`
);
