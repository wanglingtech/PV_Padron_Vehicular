/**
 * Captura las pantallas de todos los módulos del sistema con datos simulados.
 *
 * Usa Playwright (Chromium) y guarda PNG temporales en `docs/screenshots/`;
 * al terminar los convierte a WebP con `scripts/convert-images-webp.mts`,
 * que elimina los PNG. Las imágenes quedan listas para el README y el
 * portafolio.
 *
 * Requisitos:
 *   1. PostgreSQL con la base de prototipos sembrada:
 *        npm run prototipos:db:crear
 *        npm run prototipos:db:semear
 *   2. Servidor apuntando a esa base (puerto 3200):
 *        NODE_ENV=development SQL_DB_NAME=padron_vehicular_proto PORT=3200 \
 *          SEED_DEMO_DATA=true AUTH_DEV_MODE=true DISABLE_HMR=true npm run dev
 *   3. Ejecutar:
 *        npm run imagenes:capturar
 *
 * Variables opcionales:
 *   SCREENSHOT_BASE_URL, SCREENSHOT_EMAIL, SCREENSHOT_PASSWORD, SCREENSHOT_OUT
 */
import { chromium, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.SCREENSHOT_BASE_URL ?? 'http://localhost:3200';
const EMAIL = process.env.SCREENSHOT_EMAIL ?? 'admin@transporte.pe';
const PASSWORD = process.env.SCREENSHOT_PASSWORD ?? 'ProtoAdmin2026!';
const OUT = process.env.SCREENSHOT_OUT ?? 'docs/screenshots';
const VIEWPORT = { width: 1440, height: 900 };

type Modulo = {
  archivo: string;
  nav: string;
  /** Acciones adicionales antes de disparar la captura. */
  preparar?: (page: Page) => Promise<void>;
};

/**
 * Orden y nombres acordados en `docs/screenshots/README.md`.
 * El módulo de login se captura aparte porque no requiere sesión.
 */
const MODULOS: Modulo[] = [
  { archivo: '02-portal-inicio', nav: 'Inicio & Cartelera' },
  { archivo: '03-dashboard', nav: 'Dashboard Estadístico' },
  { archivo: '04-padron', nav: 'Padrón Vehicular' },
  { archivo: '05-personas', nav: 'Directorio de Personas' },
  { archivo: '06-curso-vial', nav: 'Conductores & Curso Vial' },
  { archivo: '07-vencimientos', nav: 'Alertas de Vencimiento' },
  { archivo: '08-importar-exportar', nav: 'Importar (PDF/Excel) & Exportar' },
  {
    archivo: '09-operario-portal',
    nav: 'Mi Unidad & Fotos en Vivo',
    // La ficha de muestra del portal usa PAD-004 (Juan Quispe). Se selecciona
    // para que los documentos precargados coincidan con la unidad visible.
    preparar: async (page) => {
      const selector = page.locator('main select').first();
      const option = selector.locator('option', { hasText: 'PAD-004' });
      const value = await option.getAttribute('value');
      if (value) {
        await selector.selectOption(value);
        await page.waitForTimeout(2500);
      }
    },
  },
  { archivo: '10-historial', nav: 'Historial de Auditoría' },
  { archivo: '11-usuarios', nav: 'Cuentas y Accesos' },
  { archivo: '12-configuracion', nav: 'Configuración & Empresa' },
  { archivo: '13-gestion-portal', nav: 'Gestión de Cartelera & Portal' },
  { archivo: '14-backup-migracion', nav: 'Backup & Migración BD' },
  { archivo: '15-directorio-whatsapp', nav: 'Directorio WhatsApp' },
];

/** Espera a que la página termine de cargar datos, fuentes e imágenes. */
async function esperarRender(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.catch(() => undefined));
  await page.evaluate(async () => {
    const imagenes = Array.from(document.images).filter((img) => !img.complete);
    await Promise.all(
      imagenes.map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
            setTimeout(resolve, 8_000);
          })
      )
    );
  });
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();

  try {
    // --- 1. Login (sin sesión) ---
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await page.getByLabel('Correo Electrónico').waitFor({ timeout: 20_000 });
    await esperarRender(page);
    await page.screenshot({ path: path.join(OUT, '01-login.png') });
    console.log('OK  01-login');

    // --- 2. Iniciar sesión ---
    await page.getByLabel('Correo Electrónico').fill(EMAIL);
    await page.getByLabel('Contraseña').fill(PASSWORD);
    await page.getByRole('button', { name: 'Ingresar al sistema' }).click();
    await page.locator('main').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(2_500);

    // --- 3. Capturar cada módulo ---
    for (const modulo of MODULOS) {
      try {
        const boton = page.locator('aside button', { hasText: modulo.nav }).first();
        await boton.click();
        await page.locator('main h1, main h2').first().waitFor({ timeout: 20_000 });
        await page.waitForTimeout(2_200);
        await esperarRender(page);
        if (modulo.preparar) await modulo.preparar(page);
        await page.waitForTimeout(800);
        await page.screenshot({ path: path.join(OUT, `${modulo.archivo}.png`) });
        console.log(`OK  ${modulo.archivo}`);
      } catch (error) {
        console.error(`ERR ${modulo.archivo}:`, error);
      }
    }
  } finally {
    await context.close();
    await browser.close();
  }

  // --- 4. Convertir a WebP y eliminar los PNG ---
  console.log('\nConvirtiendo capturas a WebP...');
  execFileSync('npx', ['tsx', 'scripts/convert-images-webp.mts'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  console.log(`\nCapturas listas en ${OUT}`);
}

main().catch((error) => {
  console.error('FALLO:', error);
  process.exit(1);
});
