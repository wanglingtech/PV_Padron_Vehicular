/**
 * Pruebas del directorio de contactos.
 *
 * - `isValidWhatsAppPhone` decide si un número puede abrirse en WhatsApp.
 * - Las rutas `/api` desconocidas deben responder JSON (nunca el HTML de Vite).
 */

import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { getApp } from './helpers.ts';
import { isValidWhatsAppPhone } from '../services/contacts.service.ts';

describe('isValidWhatsAppPhone', () => {
  it('acepta un celular peruano de 9 dígitos', () => {
    expect(isValidWhatsAppPhone('987654321')).toBe(true);
    expect(isValidWhatsAppPhone('987 654 321')).toBe(true);
  });

  it('acepta el formato con código de país 51', () => {
    expect(isValidWhatsAppPhone('51987654321')).toBe(true);
    expect(isValidWhatsAppPhone('+51 987 654 321')).toBe(true);
  });

  it('rechaza números incompletos o marcadores de posición', () => {
    expect(isValidWhatsAppPhone('')).toBe(false);
    expect(isValidWhatsAppPhone(null)).toBe(false);
    expect(isValidWhatsAppPhone('12345')).toBe(false);
    expect(isValidWhatsAppPhone('XXXXXXXXXXX')).toBe(false);
    expect(isValidWhatsAppPhone('xxxxxxxxxxxxxxxxxx')).toBe(false);
  });
});

describe('API desconocida', () => {
  let app: Express;

  beforeAll(async () => {
    app = await getApp();
  });

  it('responde JSON 404 en lugar de HTML para rutas /api inexistentes', async () => {
    const response = await request(app).get('/api/ruta-que-no-existe');
    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(typeof response.body.error).toBe('string');
  });
});
