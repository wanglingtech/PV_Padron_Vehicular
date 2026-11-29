/**
 * Política de conflictos last-write-wins (sin base de datos, prueba unitaria).
 */

import { describe, expect, it } from 'vitest';
import { esEscrituraObsoleta } from '../utils/conflict.ts';

describe('esEscrituraObsoleta (last-write-wins)', () => {
  it('acepta la escritura si es posterior a la versión del servidor', () => {
    expect(esEscrituraObsoleta('2026-01-02T10:00:00.000Z', '2026-01-01T10:00:00.000Z')).toBe(false);
  });

  it('descarta la escritura si el servidor ya tiene una versión más nueva', () => {
    expect(esEscrituraObsoleta('2026-01-01T10:00:00.000Z', '2026-01-02T10:00:00.000Z')).toBe(true);
  });

  it('acepta la escritura cuando el cliente no envía versión (API antigua)', () => {
    expect(esEscrituraObsoleta(undefined, '2026-01-02T10:00:00.000Z')).toBe(false);
    expect(esEscrituraObsoleta(null, new Date())).toBe(false);
  });

  it('ignora fechas inválidas en lugar de bloquear el guardado', () => {
    expect(esEscrituraObsoleta('no-es-fecha', '2026-01-02T10:00:00.000Z')).toBe(false);
  });
});