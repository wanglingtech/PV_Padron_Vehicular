import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Image as ImageIcon, RefreshCw, SwitchCamera, X } from 'lucide-react';
import { canvasToJpegBlob, describeCameraError } from '../utils/image-compression.ts';

interface OperatorCameraModalProps {
  /** Nombre del documento que se va a capturar (p. ej. "DNI Frontal"). */
  label: string;
  /** Recibe la captura en JPEG de alta calidad para comprimir y previsualizar. */
  onCapture: (blob: Blob, fileName: string) => void | Promise<void>;
  /** Cierra la cámara y abre el selector de archivos como alternativa. */
  onChooseFile: () => void;
  onClose: () => void;
}

/**
 * Cámara en vivo con `getUserMedia` para el Portal del Operario (escritorio/PC).
 *
 * - Pide permiso al navegador y muestra errores entendibles si se deniega, no
 *   hay cámara o está ocupada.
 * - Permite alternar cámara trasera/frontal.
 * - Al cerrar o desmontar siempre detiene las pistas de la cámara.
 * - Ofrece "Elegir archivo" como alternativa si no hay cámara disponible.
 */
export const OperatorCameraModal: React.FC<OperatorCameraModalProps> = ({
  label,
  onCapture,
  onChooseFile,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [retryKey, setRetryKey] = useState(0);
  const [starting, setStarting] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  // Bloquea el scroll de fondo y permite cerrar con Escape.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Solicita la cámara cuando cambia la cámara elegida o se reintenta.
  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    setStarting(true);
    setReady(false);
    setError(null);

    const start = async () => {
      const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
      if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
        setError(describeCameraError(new TypeError('getUserMedia no disponible')));
        setStarting(false);
        return;
      }

      try {
        try {
          stream = await mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode } },
            audio: false,
          });
        } catch (firstError) {
          const name = (firstError as { name?: string } | null)?.name || '';
          // Si la cámara elegida no existe o no soporta la restricción, usa cualquiera.
          if (
            name === 'OverconstrainedError' ||
            name === 'NotFoundError' ||
            name === 'DevicesNotFoundError'
          ) {
            stream = await mediaDevices.getUserMedia({ video: true, audio: false });
          } else {
            throw firstError;
          }
        }

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            // Algunos navegadores exigen un gesto del usuario; el botón Capturar ya lo es.
          }
        }
        if (!cancelled) setReady(true);
      } catch (err) {
        if (!cancelled) setError(describeCameraError(err));
      } finally {
        if (!cancelled) setStarting(false);
      }
    };

    void start();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (streamRef.current === stream) streamRef.current = null;
      const video = videoRef.current;
      if (video) video.srcObject = null;
    };
  }, [facingMode, retryKey]);

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError('La cámara todavía no está lista. Espera un momento y vuelve a intentarlo.');
      return;
    }

    setCapturing(true);
    setError(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Tu navegador no permite procesar la imagen de la cámara.');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await canvasToJpegBlob(canvas, 0.92);
      await onCapture(blob, `camara-${Date.now()}.jpg`);
    } catch (err: any) {
      setError(err?.message || 'No se pudo capturar la foto. Inténtalo de nuevo o elige un archivo.');
    } finally {
      setCapturing(false);
    }
  };

  const switchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Cámara para ${label}`}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-700 px-4 py-3">
          <div className="flex items-center gap-2">
            <Camera size={18} className="text-amber-400" />
            <span className="text-sm font-bold">Tomar foto · {label}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar cámara"
            className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative flex aspect-4/3 w-full items-center justify-center overflow-hidden bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-contain ${error || starting ? 'opacity-30' : 'opacity-100'}`}
          />

          {starting && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center" role="status">
              <RefreshCw size={26} className="animate-spin text-amber-400" />
              <p className="text-xs font-medium text-slate-200">Solicitando permiso de cámara…</p>
              <p className="max-w-xs text-[11px] text-slate-400">
                Si el navegador muestra una solicitud de permiso, elige «Permitir».
              </p>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-6 text-center" role="alert">
              <AlertTriangle size={30} className="text-amber-400" />
              <p className="max-w-md text-xs leading-relaxed text-slate-200">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setRetryKey((k) => k + 1)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <RefreshCw size={13} />
                  Reintentar
                </button>
                <button
                  type="button"
                  onClick={onChooseFile}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <ImageIcon size={13} />
                  Elegir archivo
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-700 p-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onChooseFile}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
          >
            <ImageIcon size={14} />
            Elegir archivo en su lugar
          </button>

          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={switchCamera}
              disabled={starting || capturing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <SwitchCamera size={14} />
              Cambiar cámara
            </button>
            <button
              type="button"
              onClick={handleCapture}
              disabled={!ready || starting || capturing || Boolean(error)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Camera size={14} />
              {capturing ? 'Capturando…' : 'Capturar foto'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
