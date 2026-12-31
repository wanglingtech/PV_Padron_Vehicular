import { describe, expect, it, vi } from 'vitest';
import {
  checkWebVersion,
  computeProgressPercent,
  describeUpdateError,
  formatBytes,
  isWebUpdateAvailable,
  parseWebVersionInfo,
} from './app-update.ts';

function jsonResponse(payload: unknown, ok = true, status = ok ? 200 : 503): Response {
  return {
    ok,
    status,
    json: async () => payload,
  } as unknown as Response;
}

describe('app-update (actualizaciones web y mensajes)', () => {
  describe('parseWebVersionInfo', () => {
    it('acepta un version.json válido', () => {
      expect(
        parseWebVersionInfo({ version: '0.2.0', buildId: 'abc-123', builtAt: '2026-01-01T10:00:00.000Z' })
      ).toEqual({ version: '0.2.0', buildId: 'abc-123', builtAt: '2026-01-01T10:00:00.000Z' });
    });

    it('rechaza objetos sin version o buildId', () => {
      expect(parseWebVersionInfo(null)).toBeNull();
      expect(parseWebVersionInfo('texto')).toBeNull();
      expect(parseWebVersionInfo({ version: '1.0.0' })).toBeNull();
      expect(parseWebVersionInfo({ buildId: 'abc' })).toBeNull();
      expect(parseWebVersionInfo({ version: '   ', buildId: 'abc' })).toBeNull();
    });
  });

  describe('isWebUpdateAvailable', () => {
    it('detecta un despliegue nuevo cuando cambia el buildId', () => {
      expect(
        isWebUpdateAvailable(
          { version: '0.1.0', buildId: 'build-viejo' },
          { version: '0.1.0', buildId: 'build-nuevo' }
        )
      ).toBe(true);
    });

    it('no marca actualización si el buildId es el mismo', () => {
      expect(
        isWebUpdateAvailable(
          { version: '0.1.0', buildId: 'build-1' },
          { version: '0.1.0', buildId: 'build-1' }
        )
      ).toBe(false);
    });
  });

  describe('checkWebVersion', () => {
    it('en desarrollo no consulta la red', async () => {
      const fetchImpl = vi.fn();
      const result = await checkWebVersion({ isDevelopment: true, fetchImpl });
      expect(result).toEqual({ status: 'unavailable', reason: 'development' });
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('informa actualización disponible si el servidor tiene otro buildId', async () => {
      const fetchImpl = vi.fn(async () => jsonResponse({ version: '0.2.0', buildId: 'nuevo' }));
      const result = await checkWebVersion({
        isDevelopment: false,
        baseUrl: 'https://padron.example.org/app/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
        current: { version: '0.1.0', buildId: 'actual' },
      });
      expect(result).toEqual({
        status: 'update-available',
        info: { version: '0.2.0', buildId: 'nuevo' },
      });
      expect(fetchImpl).toHaveBeenCalledWith(
        'https://padron.example.org/app/version.json',
        expect.objectContaining({ cache: 'no-store' })
      );
    });

    it('informa al día si el buildId coincide', async () => {
      const fetchImpl = vi.fn(async () => jsonResponse({ version: '0.1.0', buildId: 'actual' }));
      const result = await checkWebVersion({
        isDevelopment: false,
        baseUrl: 'https://padron.example.org/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
        current: { version: '0.1.0', buildId: 'actual' },
      });
      expect(result).toEqual({
        status: 'up-to-date',
        info: { version: '0.1.0', buildId: 'actual' },
      });
    });

    it('distingue errores de red, respuesta no válida y HTTP fallido', async () => {
      const offline = vi.fn(async () => {
        throw new Error('Failed to fetch');
      });
      expect(
        await checkWebVersion({
          isDevelopment: false,
          fetchImpl: offline as unknown as typeof fetch,
          baseUrl: 'https://padron.example.org/',
          current: { version: '0.1.0', buildId: 'actual' },
        })
      ).toEqual({ status: 'unavailable', reason: 'network' });

      const serverError = vi.fn(async () => jsonResponse({}, false, 500));
      expect(
        await checkWebVersion({
          isDevelopment: false,
          fetchImpl: serverError as unknown as typeof fetch,
          baseUrl: 'https://padron.example.org/',
          current: { version: '0.1.0', buildId: 'actual' },
        })
      ).toEqual({ status: 'unavailable', reason: 'network' });

      const invalidJson = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('JSON inválido');
        },
      }));
      expect(
        await checkWebVersion({
          isDevelopment: false,
          fetchImpl: invalidJson as unknown as typeof fetch,
          baseUrl: 'https://padron.example.org/',
          current: { version: '0.1.0', buildId: 'actual' },
        })
      ).toEqual({ status: 'unavailable', reason: 'invalid' });

      const invalidShape = vi.fn(async () => jsonResponse({ hola: 'mundo' }));
      expect(
        await checkWebVersion({
          isDevelopment: false,
          fetchImpl: invalidShape as unknown as typeof fetch,
          baseUrl: 'https://padron.example.org/',
          current: { version: '0.1.0', buildId: 'actual' },
        })
      ).toEqual({ status: 'unavailable', reason: 'invalid' });
    });
  });

  describe('describeUpdateError', () => {
    it('explica firma inválida', () => {
      expect(describeUpdateError(new Error('signature verification failed'), 'desktop')).toContain(
        'firma de la actualización no es válida'
      );
    });

    it('explica falta de conexión según la plataforma', () => {
      expect(describeUpdateError(new Error('network timeout'), 'desktop')).toContain(
        'servidor de actualizaciones'
      );
      expect(describeUpdateError(new Error('Failed to fetch'), 'web')).toContain(
        'comprobar actualizaciones'
      );
    });

    it('explica permiso denegado y plataforma no soportada', () => {
      expect(describeUpdateError(new Error('Permission denied'), 'desktop')).toContain(
        'no permitió instalar'
      );
      expect(describeUpdateError(new Error('unsupported platform'), 'desktop')).toContain(
        'no admite la actualización automática'
      );
    });

    it('explica un canal todavía sin publicar', () => {
      expect(
        describeUpdateError(new Error('Failed to fetch latest.json: 404 Not Found'), 'desktop')
      ).toContain('canal de actualizaciones publicado');
    });

    it('usa un mensaje genérico para errores desconocidos', () => {
      expect(describeUpdateError(new Error('algo raro'), 'desktop')).toContain('No se pudo actualizar');
      expect(describeUpdateError('texto suelto', 'web')).toContain('No se pudo comprobar');
    });
  });

  describe('formatBytes y progreso', () => {
    it('formatea bytes legibles', () => {
      expect(formatBytes(0)).toBe('0 B');
      expect(formatBytes(512)).toBe('512 B');
      expect(formatBytes(1536)).toBe('1.50 KB');
      expect(formatBytes(15 * 1024 * 1024)).toBe('15.0 MB');
      expect(formatBytes(null)).toBe('');
      expect(formatBytes(-1)).toBe('');
    });

    it('calcula porcentaje de descarga con límites 0–100', () => {
      expect(computeProgressPercent(50, null)).toBeNull();
      expect(computeProgressPercent(50, 0)).toBeNull();
      expect(computeProgressPercent(50, 100)).toBe(50);
      expect(computeProgressPercent(150, 100)).toBe(100);
      expect(computeProgressPercent(-10, 100)).toBe(0);
    });
  });
});
