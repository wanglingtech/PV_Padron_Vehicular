import { describe, expect, it } from 'vitest';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_SOURCE_IMAGE_BYTES,
  createOperationId,
  describeCameraError,
  estimateBase64Bytes,
  estimateDataUrlBytes,
  formatFileSize,
  getImageValidationError,
  isAllowedImageMime,
} from './image-compression.ts';

describe('image-compression (utilidades del Portal del Operario)', () => {
  describe('getImageValidationError', () => {
    it('acepta JPG, PNG y WebP dentro del límite', () => {
      expect(getImageValidationError({ type: 'image/jpeg', size: 1024 })).toBeNull();
      expect(getImageValidationError({ type: 'image/png', size: 1024 })).toBeNull();
      expect(getImageValidationError({ type: 'image/webp', size: 1024 })).toBeNull();
    });

    it('rechaza formatos no permitidos (p. ej. SVG o GIF)', () => {
      expect(getImageValidationError({ type: 'image/svg+xml', size: 1024 })).toContain('Formato no permitido');
      expect(getImageValidationError({ type: 'image/gif', size: 1024 })).toContain('Formato no permitido');
      expect(isAllowedImageMime('image/svg+xml')).toBe(false);
    });

    it('rechaza archivos vacíos, ausentes o demasiado grandes', () => {
      expect(getImageValidationError(null)).toContain('No se seleccionó');
      expect(getImageValidationError({ type: 'image/png', size: 0 })).toContain('vacío');
      expect(
        getImageValidationError({ type: 'image/png', size: MAX_SOURCE_IMAGE_BYTES + 1 })
      ).toContain('supera el máximo');
    });
  });

  describe('estimación de tamaño', () => {
    it('calcula los bytes reales de un base64', () => {
      expect(estimateBase64Bytes('')).toBe(0);
      expect(estimateBase64Bytes('aGVsbG8=')).toBe(5); // "hello"
      expect(estimateBase64Bytes('aGVsbG8')).toBe(5); // sin padding
    });

    it('calcula los bytes binarios de una data URL', () => {
      expect(estimateDataUrlBytes('data:image/png;base64,aGVsbG8=')).toBe(5);
      expect(estimateDataUrlBytes('sin-coma')).toBe(0);
    });

    it('formatea tamaños para el usuario', () => {
      expect(formatFileSize(0)).toBe('0 KB');
      expect(formatFileSize(512)).toBe('512 B');
      expect(formatFileSize(2048)).toBe('2 KB');
      expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1.5 MB');
    });

    it('el límite del cliente coincide con el del servidor (3 MB)', () => {
      expect(MAX_ATTACHMENT_BYTES).toBe(3 * 1024 * 1024);
    });
  });

  describe('createOperationId', () => {
    it('genera identificadores únicos y no vacíos para reintentos idempotentes', () => {
      const first = createOperationId();
      const second = createOperationId();
      expect(first.length).toBeGreaterThanOrEqual(8);
      expect(second.length).toBeGreaterThanOrEqual(8);
      expect(first).not.toBe(second);
    });
  });

  describe('describeCameraError', () => {
    it('explica el permiso denegado', () => {
      expect(describeCameraError({ name: 'NotAllowedError' })).toContain('Permiso de cámara denegado');
      expect(describeCameraError({ name: 'SecurityError' })).toContain('Permiso de cámara denegado');
    });

    it('explica la ausencia de cámara o de soporte', () => {
      expect(describeCameraError({ name: 'NotFoundError' })).toContain('No se encontró una cámara');
      expect(describeCameraError({ name: 'OverconstrainedError' })).toContain('No se encontró una cámara');
      expect(describeCameraError(new TypeError('getUserMedia no disponible'))).toContain('HTTPS');
    });

    it('explica cuando la cámara está ocupada o falla', () => {
      expect(describeCameraError({ name: 'NotReadableError' })).toContain('otra aplicación');
      expect(describeCameraError({ name: 'AbortError' })).toContain('interrumpió');
      expect(describeCameraError(new Error('desconocido'))).toContain('No se pudo acceder a la cámara');
      expect(describeCameraError(null)).toContain('No se pudo acceder a la cámara');
    });
  });
});
