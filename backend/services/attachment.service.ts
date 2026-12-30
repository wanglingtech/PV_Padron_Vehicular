/**
 * Validación de imágenes adjuntas del Portal del Operario.
 *
 * Las imágenes llegan en base64 (data URL) dentro de JSON. Se valida:
 *  1. Tamaño máximo (3 MB) y base64 bien formado.
 *  2. MIME permitido: solo JPEG, PNG o WebP (nunca SVG/HTML: evita XSS).
 *  3. Firma binaria (magic number) coherente con el MIME declarado.
 *
 * El contenido se guarda en la base de datos y solo se entrega por endpoints
 * autenticados y autorizados; nunca como archivo estático público.
 */

import {
  MAX_ATTACHMENT_BASE64_LENGTH,
  MAX_ATTACHMENT_BYTES,
} from '../utils/validation.ts';

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export class AttachmentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AttachmentValidationError';
  }
}

export interface ValidatedAttachmentImage {
  /** Base64 puro (sin prefijo `data:...;base64,`). */
  base64: string;
  mimeType: AllowedImageMime;
  sizeBytes: number;
}

const MAGIC: Record<AllowedImageMime, number[][]> = {
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  // WebP: "RIFF" .... "WEBP" (se comprueba aparte por el offset 8).
  'image/webp': [],
};

function matchesMagic(buffer: Buffer, mimeType: AllowedImageMime): boolean {
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return MAGIC[mimeType].some((sig) => sig.every((byte, i) => buffer[i] === byte));
}

/**
 * Valida una imagen en base64 y devuelve el base64 limpio y su tamaño real.
 * @throws AttachmentValidationError con mensaje apto para el usuario.
 */
export function validateAttachmentImage(
  dataUrl: string,
  mimeType: string
): ValidatedAttachmentImage {
  if (typeof dataUrl !== 'string' || dataUrl.length === 0) {
    throw new AttachmentValidationError('No se recibió la imagen.');
  }
  if (dataUrl.length > MAX_ATTACHMENT_BASE64_LENGTH) {
    throw new AttachmentValidationError(
      `La imagen supera el tamaño máximo permitido (${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB).`
    );
  }
  if (!(mimeType in MAGIC)) {
    throw new AttachmentValidationError(
      'Formato de imagen no permitido. Usa JPG, PNG o WebP.'
    );
  }

  let base64 = dataUrl;
  if (dataUrl.startsWith('data:')) {
    const match = /^data:([a-z0-9.+/-]+);base64,(.+)$/i.exec(dataUrl);
    if (!match) {
      throw new AttachmentValidationError('La imagen no está codificada en base64 válido.');
    }
    if (match[1].toLowerCase() !== mimeType) {
      throw new AttachmentValidationError('El tipo declarado no coincide con el contenido de la imagen.');
    }
    base64 = match[2];
  }

  // Base64 estricto: solo caracteres del alfabeto y longitud múltiplo de 4.
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
    throw new AttachmentValidationError('La imagen no está codificada en base64 válido.');
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64, 'base64');
  } catch {
    throw new AttachmentValidationError('La imagen no está codificada en base64 válido.');
  }

  if (buffer.length === 0) {
    throw new AttachmentValidationError('La imagen está vacía.');
  }
  if (buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new AttachmentValidationError(
      `La imagen supera el tamaño máximo permitido (${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB).`
    );
  }
  if (!matchesMagic(buffer, mimeType as AllowedImageMime)) {
    throw new AttachmentValidationError(
      'El contenido de la imagen no corresponde al formato declarado (JPG, PNG o WebP).'
    );
  }

  return {
    base64,
    mimeType: mimeType as AllowedImageMime,
    sizeBytes: buffer.length,
  };
}
