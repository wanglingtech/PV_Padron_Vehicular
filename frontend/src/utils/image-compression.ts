/**
 * Utilidades del ciclo real de fotos del Portal del Operario:
 * - Validación previa de archivos (tipo y tamaño).
 * - Compresión en el navegador (redimensionar + JPEG) antes de subir.
 * - Mensajes entendibles para errores de cámara (`getUserMedia`).
 *
 * El servidor vuelve a validar MIME, firma binaria y tamaño: estas comprobaciones
 * del cliente son para dar buena experiencia, no sustituyen la seguridad.
 */

/** Tamaño máximo del adjunto ya comprimido (coincide con el backend). */
export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
/** Tamaño máximo del archivo original elegido (antes de comprimir). */
export const MAX_SOURCE_IMAGE_BYTES = 20 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

/** Opciones de compresión por pasos: se prueban en orden hasta cumplir el límite. */
const COMPRESSION_STEPS = [
  { maxDimension: 1600, quality: 0.82 },
  { maxDimension: 1280, quality: 0.72 },
  { maxDimension: 1024, quality: 0.62 },
] as const;

export interface CompressedImage {
  /** Imagen final como data URL JPEG. */
  dataUrl: string;
  mimeType: 'image/jpeg';
  /** Tamaño real aproximado del binario (bytes). */
  sizeBytes: number;
  width: number;
  height: number;
}

export function isAllowedImageMime(mimeType: string): mimeType is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
}

/**
 * Valida tipo y tamaño del archivo elegido/capturado antes de leerlo.
 * Devuelve `null` si es válido o un mensaje entendible para el usuario.
 */
export function getImageValidationError(file: { type?: string; size?: number } | null | undefined): string | null {
  if (!file) return 'No se seleccionó ninguna imagen.';
  const type = (file.type || '').toLowerCase();
  if (!isAllowedImageMime(type)) {
    return 'Formato no permitido. Usa una imagen JPG, PNG o WebP.';
  }
  const size = Number(file.size || 0);
  if (size <= 0) return 'El archivo está vacío.';
  if (size > MAX_SOURCE_IMAGE_BYTES) {
    return `La imagen original pesa ${formatFileSize(size)} y supera el máximo de ${formatFileSize(
      MAX_SOURCE_IMAGE_BYTES
    )}.`;
  }
  return null;
}

/** Cuenta los bytes que representa un base64 (sin el prefijo data URL). */
export function estimateBase64Bytes(base64: string): number {
  const clean = base64.replace(/\s+/g, '');
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

/** Estima los bytes binarios de una data URL `data:<mime>;base64,<datos>`. */
export function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  return estimateBase64Bytes(dataUrl.slice(comma + 1));
}

/** Formatea un tamaño en bytes para mostrar al usuario. */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Identificador único de operación para reintentos idempotentes. */
export function createOperationId(): string {
  const c = typeof globalThis !== 'undefined' ? (globalThis.crypto as Crypto | undefined) : undefined;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Traduce errores de `getUserMedia` a mensajes claros en español. */
export function describeCameraError(error: unknown): string {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : '';

  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'Permiso de cámara denegado. Habilita la cámara para este sitio en el candado de la barra de direcciones (o en los permisos de la app de escritorio) y vuelve a intentarlo. También puedes elegir un archivo.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'No se encontró una cámara disponible en este dispositivo. Puedes elegir un archivo de imagen.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'La cámara está siendo usada por otra aplicación o no se pudo iniciar. Ciérrala e inténtalo de nuevo.';
    case 'AbortError':
      return 'La cámara se interrumpió antes de iniciar. Inténtalo de nuevo.';
    case 'TypeError':
      return 'Este navegador o contexto no permite usar la cámara (se requiere HTTPS o localhost). Usa la opción de elegir archivo.';
    default:
      return 'No se pudo acceder a la cámara. Verifica que exista, esté conectada y tengas permiso; o elige un archivo de imagen.';
  }
}

/** Carga un Blob de imagen en un elemento listo para dibujar en canvas. */
async function loadImageSource(
  blob: Blob
): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Algunos navegadores no decodifican ciertos formatos con createImageBitmap.
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      img.src = url;
    });
    return {
      source: image,
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
      release: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

/**
 * Redimensiona y comprime una imagen a JPEG hasta que pese como máximo 3 MB.
 * Rellena el fondo en blanco para que las PNG con transparencia no queden negras.
 */
export async function compressImageToJpeg(
  blob: Blob,
  options?: { maxDimension?: number; quality?: number }
): Promise<CompressedImage> {
  let loaded: Awaited<ReturnType<typeof loadImageSource>>;
  try {
    loaded = await loadImageSource(blob);
  } catch {
    throw new Error('No se pudo leer la imagen. Verifica que sea un archivo JPG, PNG o WebP válido.');
  }

  try {
    if (!loaded.width || !loaded.height) {
      throw new Error('La imagen no tiene dimensiones válidas.');
    }

    const steps = options
      ? [{ maxDimension: options.maxDimension ?? 1600, quality: options.quality ?? 0.82 }]
      : COMPRESSION_STEPS;

    let lastDataUrl = '';
    let lastSize = 0;
    let lastWidth = 0;
    let lastHeight = 0;

    for (const step of steps) {
      const scale = Math.min(1, step.maxDimension / Math.max(loaded.width, loaded.height));
      const width = Math.max(1, Math.round(loaded.width * scale));
      const height = Math.max(1, Math.round(loaded.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Tu navegador no permite procesar imágenes (canvas no disponible).');
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(loaded.source, 0, 0, width, height);

      const dataUrl = canvas.toDataURL('image/jpeg', step.quality);
      const sizeBytes = estimateDataUrlBytes(dataUrl);
      lastDataUrl = dataUrl;
      lastSize = sizeBytes;
      lastWidth = width;
      lastHeight = height;

      if (dataUrl.startsWith('data:image/jpeg;base64,') && sizeBytes > 0 && sizeBytes <= MAX_ATTACHMENT_BYTES) {
        return { dataUrl, mimeType: 'image/jpeg', sizeBytes, width, height };
      }
    }

    if (lastSize <= MAX_ATTACHMENT_BYTES && lastDataUrl.startsWith('data:image/jpeg;base64,')) {
      return {
        dataUrl: lastDataUrl,
        mimeType: 'image/jpeg',
        sizeBytes: lastSize,
        width: lastWidth,
        height: lastHeight,
      };
    }

    throw new Error(
      `La imagen sigue pesando ${formatFileSize(lastSize)} tras comprimirla y supera el máximo de ${formatFileSize(
        MAX_ATTACHMENT_BYTES
      )}. Toma una foto con menos detalle o usa otra imagen.`
    );
  } finally {
    loaded.release();
  }
}

/** Convierte un canvas de captura de cámara en Blob JPEG (calidad alta para luego comprimir). */
export function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo generar la imagen desde la cámara.'));
      },
      'image/jpeg',
      quality
    );
  });
}
