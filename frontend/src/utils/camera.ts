/**
 * Utilidades puras para manejar la cámara del Portal del Operario en PC, tablet
 * y celular.
 *
 * En móviles, `facingMode: { ideal: 'environment' }` no siempre cambia de
 * cámara (muchos navegadores lo ignoran si ya hay una abierta). Por eso, tras
 * obtener permiso, enumeramos los dispositivos `videoinput` y elegimos el
 * siguiente por `deviceId`, prefiriendo la orientación opuesta (frontal ↔
 * trasera) según la etiqueta del dispositivo.
 */

export type CameraFacing = 'environment' | 'user';

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

/** Deduce la orientación (trasera/frontal) a partir de la etiqueta del dispositivo. */
export function inferCameraFacing(label: string | null | undefined): CameraFacing | null {
  const text = (label || '').toLowerCase();
  if (!text) return null;
  if (/(back|rear|environment|trasera|posterior|atr[aá]s)/.test(text)) return 'environment';
  if (/(front|user|frontal|delantera|selfie)/.test(text)) return 'user';
  return null;
}

/** Devuelve la orientación opuesta. */
export function getOppositeFacing(facing: CameraFacing): CameraFacing {
  return facing === 'environment' ? 'user' : 'environment';
}

/**
 * Determina la orientación actual combinando la configuración real de la pista
 * (`track.getSettings().facingMode`) con la etiqueta del dispositivo y, si no
 * hay datos, con la orientación solicitada.
 */
export function resolveCurrentFacing(params: {
  settingsFacing?: string | null;
  deviceLabel?: string | null;
  fallback?: CameraFacing | null;
}): CameraFacing | null {
  const fromSettings = (params.settingsFacing || '').toLowerCase();
  if (fromSettings === 'environment' || fromSettings === 'user') return fromSettings;
  const fromLabel = inferCameraFacing(params.deviceLabel);
  if (fromLabel) return fromLabel;
  return params.fallback ?? null;
}

/**
 * Elige la próxima cámara utilizable distinta de la actual.
 *
 * - Prefiere la cámara con la orientación opuesta (trasera ↔ frontal).
 * - Si las etiquetas no permiten clasificarlas, rota a la siguiente cámara.
 * - Ignora entradas virtuales (`default`, `communication`) y vacías.
 * - Devuelve `null` si no hay otra cámara (p. ej. PC con una sola webcam), para
 *   que la interfaz deshabilite el cambio en lugar de fingir que cambió.
 */
export function pickNextCamera(
  devices: CameraDeviceInfo[],
  activeDeviceId: string | null,
  activeFacing: CameraFacing | null
): { deviceId: string; facing: CameraFacing } | null {
  const usable = devices.filter(
    (device) =>
      Boolean(device.deviceId) && device.deviceId !== 'default' && device.deviceId !== 'communication'
  );
  const others = usable.filter((device) => device.deviceId !== activeDeviceId);
  if (others.length === 0) return null;

  const targetFacing = activeFacing ? getOppositeFacing(activeFacing) : 'environment';
  const opposite = others.find((device) => inferCameraFacing(device.label) === targetFacing);
  if (opposite) {
    return { deviceId: opposite.deviceId, facing: targetFacing };
  }

  const currentIndex = usable.findIndex((device) => device.deviceId === activeDeviceId);
  let next: CameraDeviceInfo | undefined;
  if (currentIndex >= 0) {
    for (let offset = 1; offset < usable.length; offset += 1) {
      const candidate = usable[(currentIndex + offset) % usable.length];
      if (candidate.deviceId !== activeDeviceId) {
        next = candidate;
        break;
      }
    }
  } else {
    next = others[0];
  }
  if (!next) return null;

  return {
    deviceId: next.deviceId,
    facing: inferCameraFacing(next.label) ?? targetFacing,
  };
}
