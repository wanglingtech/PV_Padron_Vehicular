import { describe, expect, it } from 'vitest';
import {
  getOppositeFacing,
  inferCameraFacing,
  pickNextCamera,
  resolveCurrentFacing,
} from './camera.ts';

describe('camera (selección de cámara frontal/trasera)', () => {
  describe('inferCameraFacing', () => {
    it('reconoce etiquetas traseras en inglés y español', () => {
      expect(inferCameraFacing('Back Camera')).toBe('environment');
      expect(inferCameraFacing('camera2 0, facing back')).toBe('environment');
      expect(inferCameraFacing('Cámara trasera')).toBe('environment');
      expect(inferCameraFacing('Cámara posterior')).toBe('environment');
    });

    it('reconoce etiquetas frontales en inglés y español', () => {
      expect(inferCameraFacing('Front Camera')).toBe('user');
      expect(inferCameraFacing('camera2 1, facing front')).toBe('user');
      expect(inferCameraFacing('Cámara frontal')).toBe('user');
      expect(inferCameraFacing('Selfie camera')).toBe('user');
    });

    it('devuelve null si la etiqueta no permite clasificar la cámara', () => {
      expect(inferCameraFacing('USB Camera')).toBeNull();
      expect(inferCameraFacing('')).toBeNull();
      expect(inferCameraFacing(null)).toBeNull();
      expect(inferCameraFacing(undefined)).toBeNull();
    });
  });

  describe('getOppositeFacing', () => {
    it('alterna entre trasera y frontal', () => {
      expect(getOppositeFacing('environment')).toBe('user');
      expect(getOppositeFacing('user')).toBe('environment');
    });
  });

  describe('resolveCurrentFacing', () => {
    it('prioriza la orientación real de la pista sobre la etiqueta', () => {
      expect(
        resolveCurrentFacing({
          settingsFacing: 'user',
          deviceLabel: 'Back Camera',
          fallback: 'environment',
        })
      ).toBe('user');
    });

    it('usa la etiqueta cuando la pista no informa facingMode', () => {
      expect(
        resolveCurrentFacing({ settingsFacing: '', deviceLabel: 'Back Camera', fallback: 'user' })
      ).toBe('environment');
    });

    it('usa el respaldo cuando no hay pista ni etiqueta clasificable', () => {
      expect(resolveCurrentFacing({ deviceLabel: 'USB Camera', fallback: 'user' })).toBe('user');
      expect(resolveCurrentFacing({ deviceLabel: 'USB Camera' })).toBeNull();
    });
  });

  describe('pickNextCamera', () => {
    const phoneCameras = [
      { deviceId: 'cam-back', label: 'camera2 0, facing back' },
      { deviceId: 'cam-front', label: 'camera2 1, facing front' },
    ];

    it('cambia de trasera a frontal en un celular/tablet', () => {
      expect(pickNextCamera(phoneCameras, 'cam-back', 'environment')).toEqual({
        deviceId: 'cam-front',
        facing: 'user',
      });
    });

    it('cambia de frontal a trasera en un celular/tablet', () => {
      expect(pickNextCamera(phoneCameras, 'cam-front', 'user')).toEqual({
        deviceId: 'cam-back',
        facing: 'environment',
      });
    });

    it('rota entre cámaras cuando las etiquetas no indican orientación', () => {
      const devices = [
        { deviceId: 'a', label: 'USB Camera 1' },
        { deviceId: 'b', label: 'USB Camera 2' },
        { deviceId: 'c', label: 'USB Camera 3' },
      ];
      expect(pickNextCamera(devices, 'a', 'environment')).toEqual({
        deviceId: 'b',
        facing: 'user',
      });
      expect(pickNextCamera(devices, 'b', 'user')).toEqual({ deviceId: 'c', facing: 'environment' });
      expect(pickNextCamera(devices, 'c', 'environment')).toEqual({ deviceId: 'a', facing: 'user' });
    });

    it('ignora entradas virtuales y vacías', () => {
      const devices = [
        { deviceId: 'default', label: 'Cámara trasera' },
        { deviceId: 'communication', label: 'Cámara frontal' },
        { deviceId: '', label: 'Sin id' },
      ];
      expect(pickNextCamera(devices, null, 'environment')).toBeNull();
    });

    it('devuelve null si solo hay una cámara (no finge cambiarla)', () => {
      expect(
        pickNextCamera([{ deviceId: 'cam-back', label: 'Back Camera' }], 'cam-back', 'environment')
      ).toBeNull();
    });

    it('no elige la misma cámara cuando la orientación opuesta es la actual', () => {
      // La pista abierta es la frontal pero se pidió "environment": no hay otra.
      const frontOnly = [{ deviceId: 'cam-front', label: 'Front Camera' }];
      expect(pickNextCamera(frontOnly, 'cam-front', 'environment')).toBeNull();
    });

    it('si no conoce el dispositivo activo elige la cámara con orientación opuesta', () => {
      expect(pickNextCamera(phoneCameras, null, 'environment')).toEqual({
        deviceId: 'cam-front',
        facing: 'user',
      });
    });
  });
});
