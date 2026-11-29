/**
 * Pruebas del identificador de operaciones offline.
 *
 * El `clientOperationId` es la pieza que hace idempotente el reenvío: si el
 * servidor recibe dos veces el mismo identificador, descarta el duplicado.
 * Por eso conviene fijar su formato y su orden en pruebas.
 */

import { describe, expect, it } from 'vitest';
import { generateUuidV7 } from './outbox.ts';

describe('generateUuidV7', () => {
  it('genera un UUID con formato RFC 4122', () => {
    const id = generateUuidV7();

    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });

  it('marca la versión 7 y la variante correcta', () => {
    const id = generateUuidV7();
    const [, , third] = id.split('-');

    expect(third[0]).toBe('7');

    const variantNibble = Number.parseInt(id.split('-')[3][0], 16);
    expect(variantNibble).toBeGreaterThanOrEqual(0x8);
    expect(variantNibble).toBeLessThanOrEqual(0xb);
  });

  it('no repite identificadores', () => {
    const ids = new Set(Array.from({ length: 500 }, () => generateUuidV7()));
    expect(ids.size).toBe(500);
  });

  it('ordena lexicográficamente igual que por tiempo de creación', async () => {
    const first = generateUuidV7();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = generateUuidV7();

    expect(first < second).toBe(true);
  });
});
