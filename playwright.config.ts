import { defineConfig, devices } from '@playwright/test';

/**
 * Configuración de las pruebas E2E (Playwright).
 *
 * - `webServer` arranca la app real contra la base de pruebas en un puerto
 *   propio (3100) para no reutilizar el servidor de desarrollo, que trabaja
 *   sobre la base real.
 * - `baseURL` apunta a esa misma instancia.
 * - Los navegadores se reutilizan en local para no reiniciar Chrome en cada
 *   test; en CI se usa un solo hilo por trabajar sobre la misma base.
 */

/** Puerto dedicado al E2E; distinto del 3000 de desarrollo. */
const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);
const E2E_BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${E2E_PORT}`;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],

  use: {
    baseURL: E2E_BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    locale: 'es-PE',
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        // Cámara simulada y permiso automático: permite probar de verdad el
        // flujo getUserMedia → captura → compresión → subida en CI sin hardware.
        launchOptions: {
          executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
          args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
        },
      },
    },
  ],

  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'tsx server.ts',
        url: E2E_BASE_URL,
        // Nunca se reutiliza un servidor ajeno: podría apuntar a la base real.
        reuseExistingServer: false,
        timeout: 240_000,
        env: {
          NODE_ENV: 'development',
          SQL_DB_NAME: process.env.E2E_DB_NAME ?? 'padron_vehicular_test',
          PORT: String(E2E_PORT),
          SEED_DEMO_DATA: 'true',
          AUTH_DEV_MODE: 'true',
          JWT_SECRET: 'e2e-only-secret-at-least-32-characters-long',
          // Los E2E nunca deben enviar correos reales ni usar el SMTP local.
          SMTP_HOST: '',
          SCHEDULER_ENABLED: 'false',
          GOOGLE_CLIENT_ID: '',
          SMTP_PORT: '',
          SMTP_USER: '',
          SMTP_PASSWORD: '',
          SMTP_FROM: '',
          NOTIFICATION_RECIPIENTS: '',
          // Evita chocar con el WebSocket de HMR del `npm run dev` del puerto 3000.
          DISABLE_HMR: 'true',
        },
      },
});
