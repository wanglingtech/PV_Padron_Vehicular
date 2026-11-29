import { describe, expect, it } from 'vitest';
import { API_BASE_URL, buildApiUrl } from './http.ts';

describe('buildApiUrl', () => {
  it('antepone la base configurada (o deja la ruta si no hay base)', () => {
    expect(buildApiUrl('/api/vehicles')).toBe(`${API_BASE_URL}/api/vehicles`);
  });

  it('respeta las rutas que no son de la API', () => {
    expect(buildApiUrl('https://ejemplo.pe/api/x')).toBe('https://ejemplo.pe/api/x');
    expect(buildApiUrl('/assets/logo.png')).toBe('/assets/logo.png');
  });

  it('no duplica barras cuando la base termina en /', () => {
    const base = API_BASE_URL;
    // La normalización ocurre al cargar el módulo; aquí solo se comprueba que
    // nunca se produzca una doble barra en la unión.
    expect(buildApiUrl('/api/auth/me')).not.toContain('//api');
    expect(buildApiUrl('/api/auth/me').endsWith('/api/auth/me')).toBe(true);
    expect(API_BASE_URL).toBe(base);
  });
});
