/**
 * Pruebas E2E de los flujos críticos del sistema.
 *
 * Cubren lo que un fallo dejaría inservible: entrar, dar de alta una unidad,
 * intercambiar un padrón e importar un Excel. Cada flujo se ejecuta contra la
 * aplicación real (no contra mocks).
 */

import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import ExcelJS from 'exceljs';

/** Credenciales de demostración sembradas por el seed. */
const ADMIN = { email: 'admin@transporte.pe', password: 'admin123' };
const OPERADOR = { email: 'operador@transporte.pe', password: 'operador123' };

/** Inicia sesión en la aplicación real. */
async function iniciarSesion(page: Page, cuenta = ADMIN) {
  await page.goto('/');
  await page.getByLabel('Correo Electrónico').fill(cuenta.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(cuenta.password);
  await page.getByRole('button', { name: 'Ingresar al sistema' }).click();
  await expect(page.locator('main:not(.pv-login)')).toBeVisible({ timeout: 20_000 });
}

/** Espera a que el sidebar haya cargado los módulos. */
async function esperarSidebar(page: Page) {
  await expect(page.getByRole('button', { name: 'Padrón Vehicular' })).toBeVisible({
    timeout: 20_000,
  });
}

/**
 * Crea una unidad usando el `fetch` del navegador (misma sesión y cookies que
 * la interfaz). Evita reutilizar conexiones keep-alive del cliente HTTP de
 * Playwright, que pueden quedar cerradas por el servidor y devolver ECONNRESET.
 */
async function crearUnidad(page: Page, padronNumber: string, plate: string) {
  const resultado = await page.evaluate(
    async (payload) => {
      const res = await fetch('/api/vehicles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include',
      });
      return { status: res.status, body: await res.text() };
    },
    { padronNumber, plate, brand: 'Honda', modelYear: 2024 }
  );

  expect(resultado.status, `Alta de ${padronNumber}/${plate}: ${resultado.body}`).toBe(201);
  return JSON.parse(resultado.body) as { id: number; padronNumber: string; plate: string };
}


test.describe('Acceso y sesión', () => {
  test('el administrador inicia sesión y ve el panel', async ({ page }) => {
    await iniciarSesion(page);
    await esperarSidebar(page);
    await expect(page.getByText('ASOCIACIÓN CENTRAL DE TRANSPORTES EN MOTOTAXIS')).toBeVisible();
  });

  test('una contraseña incorrecta muestra un error y no entra', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Correo Electrónico').fill(ADMIN.email);
    await page.getByLabel('Contraseña', { exact: true }).fill('contraseña-incorrecta');
    await page.getByRole('button', { name: 'Ingresar al sistema' }).click();

    await expect(page.getByRole('alert')).toContainText('Correo o contraseña incorrectos', { timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Ingresar al sistema' })).toBeVisible();
  });

  test('el login no tiene errores de accesibilidad graves', async ({ page }) => {
    await page.goto('/');

    const resultados = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    const graves = resultados.violations.filter((v) =>
      ['critical', 'serious'].includes(v.impact ?? '')
    );
    expect(
      graves.map((v) => `${v.id}: ${v.help}`).join('\n')
    ).toBe('');
  });
});

test.describe('Padrón vehicular', () => {
  test('el registrador da de alta una unidad y aparece en el listado', async ({ page }) => {
    test.setTimeout(180_000);
    await iniciarSesion(page, { email: 'registro@transporte.pe', password: 'registro123' });
    await esperarSidebar(page);

    const padron = `E2E-${Date.now().toString().slice(-6)}`;
    const placa = `E2${Date.now().toString().slice(-5)}`;

    await page.getByRole('button', { name: 'Registrar Unidad' }).click();
    await expect(
      page.getByRole('heading', { name: 'Registrar Nuevo Vehículo en el Padrón' })
    ).toBeVisible({ timeout: 25_000 });

    // Datos obligatorios de la unidad.
    await page.getByPlaceholder('Ej. PAD-001').fill(padron);
    await page.getByPlaceholder('Ej. 1234-5B o ABC-123').fill(placa);
    await page.getByPlaceholder('Ej. BAJAJ, TVS, HONDA, WANXIN').fill('Honda');
    await page.locator('input[type="number"]').first().fill('2024');

    // El alta exige al menos un propietario.
    await page.getByRole('button', { name: '2. Propietarios (1)' }).click();
    await page.getByPlaceholder('Ej. PÉREZ GARCÍA JUAN CARLOS').fill('PEREZ GOMEZ JUAN');
    await page.getByPlaceholder('8 dígitos').fill('12345678');

    const saved = page.waitForResponse(r => r.url().endsWith('/api/vehicles') && r.request().method() === 'POST');
    await page.locator('form').getByRole('button', { name: 'Guardar en Padrón' }).click();
    expect((await saved).status()).toBe(201);

    // El alta abre el detalle. Volver al listado y buscar la nueva unidad.
    await page.getByRole('button', { name: 'Padrón Vehicular', exact:true }).click();
    await expect(
      page.getByRole('heading', { name: 'Gestión del Padrón Vehicular' })
    ).toBeVisible({ timeout: 25_000 });
    await page.getByPlaceholder(/Buscar por padrón, placa/).fill(padron);
    await expect(page.getByRole('row', {name:new RegExp(padron)})).toBeVisible({ timeout: 20_000 });
  });

  test('el padrón no tiene errores de accesibilidad graves', async ({ page }) => {
    await iniciarSesion(page);
    await esperarSidebar(page);
    await page.getByRole('button', { name: 'Padrón Vehicular' }).click();
    await page.waitForTimeout(2500);

    const resultados = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    const graves = resultados.violations.filter((v) =>
      ['critical', 'serious'].includes(v.impact ?? '')
    );
    expect(
      graves.map((v) => `${v.id}: ${v.help}`).join('\n')
    ).toBe('');
  });
});

test.describe('Intercambio de padrón', () => {
  test('el administrador intercambia el padrón entre dos unidades', async ({ page }) => {
    const sello = Date.now().toString().slice(-6);
    const padronA = `SWA-${sello}`;
    const plateA = `SA${sello.slice(-4)}`;
    const padronB = `SWB-${sello}`;
    const plateB = `SB${sello.slice(-4)}`;

    await iniciarSesion(page);
    await crearUnidad(page, padronA, plateA);
    await crearUnidad(page, padronB, plateB);
    await esperarSidebar(page);

    await page.getByRole('button', { name: 'Padrón Vehicular' }).click();
    await page
      .getByPlaceholder('Buscar por padrón, placa, DNI, propietario, conductor o n.° de licencia...')
      .fill(padronA);

    // Espera a que el filtro deje solo la fila de la unidad A antes de actuar.
    const filaA = page.getByRole('row', { name: new RegExp(padronA) });
    await expect(filaA).toBeVisible({ timeout: 15_000 });
    await filaA.getByTitle('Reasignar o intercambiar padrón').click();

    // Modo intercambio cruzado.
    await page.getByRole('button', { name: 'Intercambiar entre Unidades' }).click();
    await page.getByText(`[${plateB}]`).click();
    await page
      .getByPlaceholder('Ej. Permuta de turno acordada y respaldada por asamblea extraordinaria...')
      .fill('Permuta de unidades acordada en asamblea (prueba E2E).');
    await page
      .getByPlaceholder('Ej. Acta de Directorio N° 08-2024')
      .fill('Acta E2E N° 01-2026');
    await page
      .getByPlaceholder('Ej. Junta Directiva de la Asociación')
      .fill('Junta Directiva');

    await page.getByRole('button', { name: 'Revisar y Confirmar' }).click();
    await page.getByRole('button', { name: 'Confirmar y Ejecutar Cambio' }).click();

    // El intercambio se confirma en pantalla y deja rastro en el historial.
    await expect(page.getByText(/Intercambio completado/)).toBeVisible({ timeout: 20_000 });
  });
});

test.describe('Importación de Excel', () => {
  test('importa un archivo Excel desde la interfaz', async ({ page }) => {
    test.setTimeout(180_000);
    const sello = Date.now().toString().slice(-6);
    const padron = `IMP-${sello}`;
    const plate = `IM${sello[0]}-${sello.slice(-3)}`;

    await iniciarSesion(page);
    await esperarSidebar(page);

    await page.getByRole('button', { name: 'Importar (PDF/Excel) & Exportar' }).click();

    // Libro en memoria con las cabeceras que reconoce el importador.
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Padrón');
    hoja.addRows([
      ['N° Padrón', 'Placa', 'Marca', 'Año', 'Propietario', 'DNI Propietario'],
      [padron, plate, 'Bajaj', '', 'PEREZ GOMEZ JUAN', '12345678'],
    ]);
    const buffer = Buffer.from(await libro.xlsx.writeBuffer());

    await page.locator('input[type="file"]').setInputFiles({
      name: 'padron-e2e.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
    });

    // La previsualización se abre sola al terminar el análisis.
    await expect(page.getByText('Previsualización y Verificación de Importación')).toBeVisible({
      timeout: 25_000,
    });
    for (const [width, height] of [[360, 740], [740, 360], [768, 1024], [1024, 768]]) {
      await page.setViewportSize({width, height});
      const actions = page.locator('.import-actions button');
      await expect(actions).toHaveCount(2);
      for (const button of await actions.all()) await expect(button).toBeInViewport({ratio: 1});
    }
    const confirmation = page.waitForResponse(r => r.url().endsWith('/api/import/confirm'));
    await page
      .getByRole('button', { name: /Confirmar e Incorporar a Módulos/ })
      .click();

    expect(await (await confirmation).json()).toMatchObject({success:true,importedCount:1});
    await page.setViewportSize({width:1440, height:900});
    await page.getByPlaceholder(/Buscar por padrón, placa/).fill(padron);
    await expect(page.getByRole('row', {name:new RegExp(padron)})).toBeVisible({timeout:25_000});
  });
});

test.describe('Portal del Operario', () => {
  // El primer módulo lazy puede tardar en compilarse en frío (Vite dev).
  test.setTimeout(120_000);

  /** PNG 1x1 válido para subir como archivo en las pruebas reales. */
  const PNG_1X1 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  test('el operario sube una foto, guarda su ficha y todo persiste tras recargar', async ({
    page,
  }) => {
    const sello = Date.now().toString().slice(-6);
    const placa = `E2${sello.slice(-5)}`;
    const marca = `HONDA ${sello}`;
    const conductor = `CONDUCTOR E2E ${sello}`;
    const dni = `9${sello}01`;

    // 1. El administrador asegura que exista la unidad asignada al operario demo (PAD-004).
    await iniciarSesion(page);
    await esperarSidebar(page);
    const alta = await page.evaluate(
      async (payload) => {
        const res = await fetch('/api/vehicles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload),
        });
        return { status: res.status, body: await res.text() };
      },
      { padronNumber: 'PAD-004', plate: placa, brand: 'HONDA', modelYear: 2022 }
    );
    // 201 = creada; 400/409 = ya existía de una ejecución anterior.
    expect([201, 400, 409], `Alta PAD-004: ${alta.body}`).toContain(alta.status);

    // 2. Cierra la sesión del administrador e ingresa como operario.
    await page.evaluate(() =>
      fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
    );
    await page.reload();
    await iniciarSesion(page, OPERADOR);
    await esperarSidebar(page);

    // 3. Abre el Portal del Operario: ve su unidad asignada y no puede elegir otras.
    await page.getByRole('button', { name: 'Mi Unidad & Fotos en Vivo' }).click();
    await expect(page.getByRole('heading', { name: /Portal del Operario/ })).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.getByText('Unidad asignada: PAD-004')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByRole('combobox', { name: 'Seleccionar unidad' })).toHaveCount(0);

    // 4. Las fechas se muestran solo a partir de lo que devuelve el backend.
    await expect(page.getByTestId('procedure-afocat')).toBeVisible({ timeout: 45_000 });

    // 5. Sube una imagen real: se comprime, se previsualiza y se guarda en el servidor.
    const nombreArchivo = `dni-e2e-${sello}.png`;
    const [selectorArchivo] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Elegir archivo' }).first().click(),
    ]);
    await selectorArchivo.setFiles({
      name: nombreArchivo,
      mimeType: 'image/png',
      buffer: Buffer.from(PNG_1X1, 'base64'),
    });
    const dialogoPrevia = page.getByRole('dialog', {
      name: 'Previsualizar adjunto antes de guardar',
    });
    await expect(dialogoPrevia).toBeVisible({ timeout: 15_000 });
    await expect(dialogoPrevia.getByText(/JPG comprimido/)).toBeVisible();
    await dialogoPrevia.getByRole('button', { name: 'Guardar adjunto' }).click();

    await expect(page.getByText('Adjunto guardado correctamente.')).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByRole('button', { name: 'Eliminar DNI Frontal' }).first()
    ).toBeVisible();

    // 6. Edita la ficha, confirma y comprueba que el backend confirmó el guardado.
    await page.getByLabel('Marca y Modelo').fill(marca);
    await page.getByLabel('Conductor Asignado').fill(conductor);
    await page.getByLabel('DNI del Conductor').fill(dni);
    await page.getByRole('button', { name: /Guardar y Notificar a la Administración/ }).click();

    await expect(page.getByText('¿Guardar cambios de la unidad?')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Sí, guardar cambios' }).click();
    await expect(page.getByText(/Ficha actualizada/).first()).toBeVisible({ timeout: 15_000 });

    // 7. Recarga completa: los datos y el adjunto vienen del servidor, no de estado React.
    await page.reload();
    await esperarSidebar(page);
    await page.getByRole('button', { name: 'Mi Unidad & Fotos en Vivo' }).click();
    await expect(page.getByLabel('Marca y Modelo')).toHaveValue(marca, { timeout: 20_000 });
    await expect(page.getByLabel('Conductor Asignado')).toHaveValue(conductor);
    await expect(page.getByLabel('DNI del Conductor')).toHaveValue(dni);
    await expect(
      page.getByRole('button', { name: 'Eliminar DNI Frontal' }).first()
    ).toBeVisible();

    // 8. Elimina el adjunto recién subido para no dejar basura entre ejecuciones.
    await page.getByRole('button', { name: 'Eliminar DNI Frontal' }).first().click();
    await expect(page.getByText('¿Eliminar adjunto?')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Sí, eliminar adjunto' }).click();
    await expect(page.getByText('Adjunto eliminado correctamente.')).toBeVisible({
      timeout: 15_000,
    });
  });

  test('captura una foto con la cámara en vivo (getUserMedia), la previsualiza y la guarda', async ({
    page,
  }) => {
    await iniciarSesion(page, OPERADOR);
    await esperarSidebar(page);
    await page.getByRole('button', { name: 'Mi Unidad & Fotos en Vivo' }).click();
    await expect(page.getByText('Unidad asignada: PAD-004')).toBeVisible({ timeout: 45_000 });

    await page.getByRole('button', { name: 'Tomar foto' }).first().click();
    const dialogoCamara = page.getByRole('dialog', { name: /Cámara para DNI Frontal/ });
    await expect(dialogoCamara).toBeVisible();

    // Chromium con dispositivo simulado: el video real de getUserMedia queda listo.
    const botonCapturar = dialogoCamara.getByRole('button', { name: 'Capturar foto' });
    await expect(botonCapturar).toBeEnabled({ timeout: 20_000 });
    await botonCapturar.click();

    const previa = page.getByRole('dialog', {
      name: 'Previsualizar adjunto antes de guardar',
    });
    await expect(previa).toBeVisible({ timeout: 20_000 });
    await expect(previa.getByText(/JPG comprimido/)).toBeVisible();
    await expect(
      previa.getByRole('img', { name: 'DNI Frontal' })
    ).toBeVisible();
    await previa.getByRole('button', { name: 'Guardar adjunto' }).click();

    await expect(page.getByText('Adjunto guardado correctamente.')).toBeVisible({
      timeout: 15_000,
    });

    // Limpia el adjunto recién creado (es el primero de la galería).
    await page.getByRole('button', { name: 'Eliminar DNI Frontal' }).first().click();
    await expect(page.getByText('¿Eliminar adjunto?')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Sí, eliminar adjunto' }).click();
    await expect(page.getByText('Adjunto eliminado correctamente.')).toBeVisible({
      timeout: 15_000,
    });
  });

  test('si la cámara es rechazada, muestra el motivo real y permite elegir archivo', async ({
    page,
  }) => {
    // Simula que el navegador deniega el permiso de cámara (NotAllowedError).
    await page.addInitScript(() => {
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = () =>
          Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      }
    });

    await iniciarSesion(page, OPERADOR);
    await esperarSidebar(page);
    await page.getByRole('button', { name: 'Mi Unidad & Fotos en Vivo' }).click();
    await expect(page.getByText('Unidad asignada: PAD-004')).toBeVisible({ timeout: 45_000 });

    await page.getByRole('button', { name: 'Tomar foto' }).first().click();
    const dialogoCamara = page.getByRole('dialog', { name: /Cámara para DNI Frontal/ });
    await expect(dialogoCamara).toBeVisible();

    await expect(dialogoCamara.getByRole('alert')).toContainText(
      'Permiso de cámara denegado',
      { timeout: 10_000 }
    );

    // El respaldo "Elegir archivo" cierra la cámara y abre el selector real.
    const [selectorArchivo] = await Promise.all([
      page.waitForEvent('filechooser'),
      dialogoCamara.getByRole('button', { name: 'Elegir archivo' }).first().click(),
    ]);
    await expect(dialogoCamara).toHaveCount(0);
    await selectorArchivo.setFiles([]);
  });

  test('en celular/tablet cambia entre cámara trasera y frontal y permite reiniciar la cámara', async ({
    page,
  }) => {
    // Simula un móvil/tablet con dos cámaras (trasera y frontal) y registra
    // las restricciones reales que pide la aplicación a getUserMedia.
    await page.addInitScript(() => {
      const calls: unknown[] = [];
      (window as unknown as { __gumCalls: unknown[] }).__gumCalls = calls;

      const makeStream = (facing: 'user' | 'environment') => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = facing === 'user' ? '#2563eb' : '#16a34a';
          ctx.fillRect(0, 0, 640, 480);
        }
        const stream =
          typeof canvas.captureStream === 'function' ? canvas.captureStream(10) : new MediaStream();
        const track = stream.getVideoTracks()[0];
        if (track) {
          const baseGetSettings = track.getSettings.bind(track);
          try {
            (track as { getSettings: () => MediaTrackSettings }).getSettings = () => ({
              ...baseGetSettings(),
              deviceId: facing === 'user' ? 'cam-front' : 'cam-back',
              facingMode: facing,
              width: 640,
              height: 480,
            });
          } catch {
            // Si no se puede sobrescribir, la etiqueta del dispositivo decide la orientación.
          }
        }
        return stream;
      };

      const mediaDevices = navigator.mediaDevices;
      mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
        calls.push(JSON.parse(JSON.stringify(constraints ?? {})));
        const video = constraints?.video;
        let facing: 'user' | 'environment' = 'environment';
        if (video && typeof video === 'object') {
          const v = video as MediaTrackConstraints;
          if (v.deviceId) {
            const raw = v.deviceId;
            const id =
              typeof raw === 'object' ? (raw as ConstrainDOMStringParameters).exact ?? (raw as ConstrainDOMStringParameters).ideal : raw;
            facing = String(id).includes('front') ? 'user' : 'environment';
          } else if (v.facingMode) {
            const raw = v.facingMode;
            const fm =
              typeof raw === 'object' ? (raw as ConstrainDOMStringParameters).exact ?? (raw as ConstrainDOMStringParameters).ideal : raw;
            facing = fm === 'user' ? 'user' : 'environment';
          }
        }
        return makeStream(facing);
      };
      mediaDevices.enumerateDevices = async () =>
        [
          { kind: 'videoinput', deviceId: 'cam-back', label: 'Back Camera', groupId: 'g1' },
          { kind: 'videoinput', deviceId: 'cam-front', label: 'Front Camera', groupId: 'g2' },
        ].map((device) => ({ ...device, toJSON: () => device })) as unknown as MediaDeviceInfo[];
    });

    await iniciarSesion(page, OPERADOR);
    await esperarSidebar(page);
    await page.getByRole('button', { name: 'Mi Unidad & Fotos en Vivo' }).click();
    await expect(page.getByText('Unidad asignada: PAD-004')).toBeVisible({ timeout: 45_000 });

    await page.getByRole('button', { name: 'Tomar foto' }).first().click();
    const dialogoCamara = page.getByRole('dialog', { name: /Cámara para DNI Frontal/ });
    await expect(dialogoCamara).toBeVisible();
    const botonCapturar = dialogoCamara.getByRole('button', { name: 'Capturar foto' });
    await expect(botonCapturar).toBeEnabled({ timeout: 20_000 });

    // 1. Abre primero prefiriendo la cámara trasera (ideal: environment).
    type LlamadaCamara = {
      video?: { deviceId?: { exact?: string }; facingMode?: { ideal?: string } };
    };
    const leerLlamadas = () =>
      page.evaluate(
        () => (window as unknown as { __gumCalls: LlamadaCamara[] }).__gumCalls
      );
    const leerUltimaLlamada = async (): Promise<LlamadaCamara | undefined> => {
      const llamadas = await leerLlamadas();
      return llamadas[llamadas.length - 1];
    };
    const llamadasIniciales = await leerLlamadas();
    // En desarrollo React StrictMode puede montar el efecto dos veces; todas
    // las llamadas iniciales deben pedir la cámara trasera.
    expect(llamadasIniciales.length).toBeGreaterThan(0);
    expect(llamadasIniciales.every((c) => c.video?.facingMode?.ideal === 'environment')).toBe(true);
    await expect(dialogoCamara.getByText('Cámara trasera')).toBeVisible();

    // 2. En pantalla de celular el modal sigue siendo usable y permite cambiar de cámara.
    await page.setViewportSize({ width: 390, height: 844 });
    await dialogoCamara.getByRole('button', { name: 'Cambiar a cámara frontal' }).click();
    await expect(dialogoCamara.getByText('Cámara frontal')).toBeVisible({ timeout: 15_000 });
    await expect(botonCapturar).toBeEnabled({ timeout: 15_000 });
    await expect
      .poll(async () => (await leerUltimaLlamada())?.video?.deviceId?.exact, { timeout: 15_000 })
      .toBe('cam-front');

    // 3. Vuelve a la cámara trasera (segundo toque) sin recargar la página.
    await dialogoCamara.getByRole('button', { name: 'Cambiar a cámara trasera' }).click();
    await expect(dialogoCamara.getByText('Cámara trasera')).toBeVisible({ timeout: 15_000 });
    await expect(botonCapturar).toBeEnabled({ timeout: 15_000 });
    await expect
      .poll(async () => (await leerUltimaLlamada())?.video?.deviceId?.exact, { timeout: 15_000 })
      .toBe('cam-back');

    // 4. «Reiniciar cámara» vuelve a pedir el flujo cuando se necesite.
    const antesDeReiniciar = (await leerLlamadas()).length;
    await dialogoCamara.getByRole('button', { name: 'Reiniciar cámara' }).click();
    await expect
      .poll(async () => (await leerLlamadas()).length, { timeout: 15_000 })
      .toBe(antesDeReiniciar + 1);
    await expect(botonCapturar).toBeEnabled({ timeout: 15_000 });

    // 5. Captura desde la cámara activa y descarta la vista previa.
    await botonCapturar.click();
    const previa = page.getByRole('dialog', {
      name: 'Previsualizar adjunto antes de guardar',
    });
    await expect(previa).toBeVisible({ timeout: 20_000 });
    await previa.getByRole('button', { name: 'Descartar' }).click();
    await expect(previa).toHaveCount(0);
  });
});

test.describe('Control de acceso por rol', () => {
  test('el operario no puede gestionar los usuarios', async ({ page }) => {
    await iniciarSesion(page, OPERADOR);
    await esperarSidebar(page);

    // El módulo de usuarios no debe estar disponible para el operario.
    const moduloUsuarios = page.getByRole('button', { name: 'Cuentas y Accesos' });
    if (await moduloUsuarios.count()) {
      await expect(moduloUsuarios).toHaveCount(0);
    }
  });

  test('la API rechaza una escritura sin sesión', async ({ request }) => {
    const res = await request.post('/api/portal/posts', {
      data: { title: 'Sin sesión', content: 'No debe entrar' },
    });
    expect(res.status()).toBe(401);
  });

  test('la API rechaza un cuerpo inválido', async ({ request }) => {
    const res = await request.post('/api/auth/login', {
      data: { email: 'no-es-correo', password: '' },
    });
    expect(res.status()).toBe(400);
  });
});
