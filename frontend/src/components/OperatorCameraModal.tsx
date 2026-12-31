import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Image as ImageIcon, RefreshCw, SwitchCamera, X } from 'lucide-react';
import { canvasToJpegBlob, describeCameraError } from '../utils/image-compression.ts';
import {
  getOppositeFacing,
  pickNextCamera,
  resolveCurrentFacing,
  type CameraDeviceInfo,
  type CameraFacing,
} from '../utils/camera.ts';

interface OperatorCameraModalProps {
  /** Nombre del documento que se va a capturar (p. ej. "DNI Frontal"). */
  label: string;
  /** Recibe la captura en JPEG de alta calidad para comprimir y previsualizar. */
  onCapture: (blob: Blob, fileName: string) => void | Promise<void>;
  /** Cierra la cámara y abre el selector de archivos como alternativa. */
  onChooseFile: () => void;
  onClose: () => void;
}

interface CameraRequest {
  /** Si se conoce, fuerza una cámara concreta (cambio frontal ↔ trasera real). */
  deviceId?: string;
  facingMode: CameraFacing;
  /** Contador para reintentar/iniciar de nuevo aunque las restricciones no cambien. */
  nonce: number;
}

function isConstraintFallbackError(error: unknown): boolean {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : '';
  return (
    name === 'OverconstrainedError' ||
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError'
  );
}

/**
 * Cámara en vivo con `getUserMedia` para el Portal del Operario (PC, tablet y
 * celular).
 *
 * - Pide permiso al navegador y muestra errores entendibles si se deniega, no
 *   hay cámara o está ocupada; permite reintentar en cualquier momento.
 * - En celulares/tablets alterna de verdad entre cámara trasera y frontal:
 *   tras obtener permiso enumera los dispositivos `videoinput` y cambia por
 *   `deviceId` (prefiriendo la orientación opuesta). Si no puede enumerarlos,
 *   recurre a `facingMode: { ideal }`.
 * - Si la cámara se interrumpe (otra app, bloqueo de pantalla, pestaña en
 *   segundo plano) muestra el aviso y se reinicia al volver o con «Reintentar».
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
  const [request, setRequest] = useState<CameraRequest>({ facingMode: 'environment', nonce: 0 });
  const [devices, setDevices] = useState<CameraDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [activeFacing, setActiveFacing] = useState<CameraFacing>('environment');
  const [facingDetected, setFacingDetected] = useState(false);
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
    let currentTrack: MediaStreamTrack | null = null;
    let onTrackEnded: (() => void) | null = null;

    setStarting(true);
    setReady(false);
    setError(null);

    const start = async () => {
      const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
      if (
        !mediaDevices ||
        typeof mediaDevices.getUserMedia !== 'function' ||
        typeof mediaDevices.enumerateDevices !== 'function'
      ) {
        setError(describeCameraError(new TypeError('getUserMedia no disponible')));
        setStarting(false);
        return;
      }

      try {
        // 1. Intenta la cámara pedida (por deviceId si venimos de "Cambiar cámara").
        //    Si la restricción no se puede cumplir, prueba facingMode y luego cualquiera.
        const attempts: MediaStreamConstraints[] = [];
        if (request.deviceId) {
          attempts.push({ video: { deviceId: { exact: request.deviceId } }, audio: false });
          attempts.push({ video: { facingMode: { ideal: request.facingMode } }, audio: false });
        } else {
          attempts.push({ video: { facingMode: { ideal: request.facingMode } }, audio: false });
        }
        attempts.push({ video: true, audio: false });

        let lastError: unknown = null;
        for (const constraints of attempts) {
          try {
            stream = await mediaDevices.getUserMedia(constraints);
            break;
          } catch (attemptError) {
            lastError = attemptError;
            if (!isConstraintFallbackError(attemptError)) throw attemptError;
          }
        }
        if (!stream) throw lastError ?? new Error('No se obtuvo ningún flujo de cámara.');

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        currentTrack = stream.getVideoTracks()[0] ?? null;

        // 2. Con permiso concedido las etiquetas ya son legibles: enumeramos para
        //    poder alternar entre cámara trasera y frontal por `deviceId`.
        let listed: MediaDeviceInfo[] = [];
        try {
          const allDevices = await mediaDevices.enumerateDevices();
          listed = allDevices.filter((device) => device.kind === 'videoinput');
        } catch {
          // Si el navegador no permite enumerar, el cambio usará facingMode.
        }
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const normalized: CameraDeviceInfo[] = listed.map((device) => ({
          deviceId: device.deviceId || '',
          label: device.label || '',
        }));
        setDevices(normalized);

        const settings = (currentTrack?.getSettings?.() ?? {}) as MediaTrackSettings & {
          facingMode?: string;
        };
        const currentId = settings.deviceId || request.deviceId || null;
        const currentLabel =
          normalized.find((device) => device.deviceId === currentId)?.label ||
          currentTrack?.label ||
          '';
        const detected = resolveCurrentFacing({
          settingsFacing: settings.facingMode ?? null,
          deviceLabel: currentLabel,
        });
        const resolvedFacing = detected ?? request.facingMode;

        setActiveDeviceId(currentId);
        setActiveFacing(resolvedFacing);
        setFacingDetected(detected !== null);

        // 3. Si el sistema interrumpe la pista (llamada, otra app, suspensión),
        //    avisamos y dejamos que el usuario reintente.
        onTrackEnded = () => {
          if (cancelled) return;
          setReady(false);
          setError(
            'La cámara se interrumpió (puede estar en uso por otra aplicación o el sistema la suspendió). Pulsa «Reintentar» para actualizarla.'
          );
        };
        currentTrack?.addEventListener('ended', onTrackEnded);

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
      if (currentTrack && onTrackEnded) {
        currentTrack.removeEventListener('ended', onTrackEnded);
      }
      stream?.getTracks().forEach((track) => track.stop());
      if (streamRef.current === stream) streamRef.current = null;
      const video = videoRef.current;
      if (video && video.srcObject === stream) video.srcObject = null;
    };
  }, [request]);

  // Al volver a la pestaña/app en móvil, los navegadores suelen pausar la
  // cámara: si la pista murió o quedó silenciada, la reiniciamos.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const stream = streamRef.current;
      if (!stream) return;
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState === 'ended' || track.muted) {
        setRequest((prev) => ({ ...prev, nonce: prev.nonce + 1 }));
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const usableDevices = devices.filter(
    (device) =>
      Boolean(device.deviceId) && device.deviceId !== 'default' && device.deviceId !== 'communication'
  );
  // Con una sola cámara detectada no tiene sentido "Cambiar cámara". Si aún no
  // se pudo enumerar (`usableDevices.length === 0`), se permite intentar el
  // cambio por facingMode.
  const canSwitchCamera = usableDevices.length !== 1;
  const nextFacing = getOppositeFacing(activeFacing ?? request.facingMode);

  const retryCamera = useCallback(() => {
    setRequest((prev) => ({ ...prev, nonce: prev.nonce + 1 }));
  }, []);

  const switchCamera = () => {
    if (starting || capturing || !canSwitchCamera) return;
    const next = pickNextCamera(devices, activeDeviceId, activeFacing);
    setRequest((prev) =>
      next
        ? { deviceId: next.deviceId, facingMode: next.facing, nonce: prev.nonce + 1 }
        : { deviceId: undefined, facingMode: getOppositeFacing(activeFacing), nonce: prev.nonce + 1 }
    );
  };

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

  const switchDisabled = starting || capturing || !canSwitchCamera;
  const switchTitle = !canSwitchCamera
    ? 'Solo se detectó una cámara en este dispositivo'
    : `Cambiar a cámara ${nextFacing === 'user' ? 'frontal' : 'trasera'}`;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-2 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Cámara para ${label}`}
    >
      <div className="flex max-h-[96dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-700 px-4 py-3">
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

        <div className="relative flex aspect-4/3 max-h-[60dvh] w-full shrink-0 items-center justify-center overflow-hidden bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-contain ${error || starting ? 'opacity-30' : 'opacity-100'}`}
          />

          {ready && !error && facingDetected && usableDevices.length > 1 && (
            <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
              <SwitchCamera size={12} className="text-amber-400" />
              {activeFacing === 'user' ? 'Cámara frontal' : 'Cámara trasera'}
            </span>
          )}

          {starting && !error && (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center"
              role="status"
            >
              <RefreshCw size={26} className="animate-spin text-amber-400" />
              <p className="text-xs font-medium text-slate-200">Iniciando cámara…</p>
              <p className="max-w-xs text-[11px] text-slate-400">
                Si el navegador solicita permiso, elige «Permitir».
              </p>
            </div>
          )}

          {error && (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-4 text-center sm:p-6"
              role="alert"
            >
              <AlertTriangle size={30} className="text-amber-400" />
              <p className="max-w-md text-xs leading-relaxed text-slate-200">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={retryCamera}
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

        <div className="flex shrink-0 flex-col gap-2 border-t border-slate-700 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <button
            type="button"
            onClick={onChooseFile}
            className="order-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 sm:order-1"
          >
            <ImageIcon size={14} />
            Elegir archivo en su lugar
          </button>

          <div className="order-1 flex flex-wrap items-center justify-center gap-2 sm:order-2">
            <button
              type="button"
              onClick={switchCamera}
              disabled={switchDisabled}
              title={switchTitle}
              aria-label={switchTitle}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <SwitchCamera size={14} />
              Cambiar cámara
            </button>
            <button
              type="button"
              onClick={retryCamera}
              disabled={starting || capturing}
              title="Reiniciar cámara"
              aria-label="Reiniciar cámara"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw size={14} className={starting ? 'animate-spin' : ''} />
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
