/**
 * Comportamiento de las escrituras web ante un corte de red.
 *
 * Si la API no responde, la operación queda en la cola local (outbox) y se
 * informa al usuario; al reconectar, la misma operación se envía normalmente.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { updateVehicleApi, updatePersonApi, updateCourseApi, enqueue } = vi.hoisted(() => ({
  updateVehicleApi: vi.fn(),
  updatePersonApi: vi.fn(),
  updateCourseApi: vi.fn(),
  enqueue: vi.fn(),
}));

vi.mock('../api/client.ts', () => ({
  api: {
    updateVehicle: updateVehicleApi,
    createVehicle: vi.fn(),
    updatePerson: updatePersonApi,
    createPerson: vi.fn(),
    updateDriverCourse: updateCourseApi,
  },
}));

vi.mock('./offline/outbox.ts', () => ({
  enqueueOperation: enqueue,
}));

import { webRepository } from './web.ts';
import { RepositoryErrorCode } from './types.ts';

describe('escrituras encoladas al perder la red', () => {
  beforeEach(() => {
    updateVehicleApi.mockReset();
    updatePersonApi.mockReset();
    updateCourseApi.mockReset();
    enqueue.mockReset();
    enqueue.mockResolvedValue(undefined);
  });

  it('encola la actualización y avisa cuando no hay conexión', async () => {
    updateVehicleApi.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(webRepository.vehicles.update(7, { plate: 'ABC-123' })).rejects.toMatchObject({
      code: RepositoryErrorCode.OFFLINE,
    });

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'vehicles', entityId: 7, operation: 'UPDATE' })
    );
  });

  it('al reconectar envía normalmente y no deja nada en cola', async () => {
    updateVehicleApi.mockResolvedValue({ id: 7 });

    await expect(webRepository.vehicles.update(7, { plate: 'ABC-123' })).resolves.toEqual({ id: 7 });

    expect(enqueue).not.toHaveBeenCalled();
  });

  it('no encola errores de validación del servidor', async () => {
    updateVehicleApi.mockRejectedValue(new Error('La placa ya está registrada'));

    await expect(webRepository.vehicles.update(7, {})).rejects.toThrow('La placa ya está registrada');

    expect(enqueue).not.toHaveBeenCalled();
  });

  it('también encola la edición de personas y del curso vial', async () => {
    updatePersonApi.mockRejectedValue(new TypeError('Failed to fetch'));
    updateCourseApi.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(webRepository.persons.update(3, { fullName: 'X' })).rejects.toMatchObject({
      code: RepositoryErrorCode.OFFLINE,
    });
    await expect(
      webRepository.drivers.update(9, { certificateNumber: 'CV-2026-009' })
    ).rejects.toMatchObject({
      code: RepositoryErrorCode.OFFLINE,
    });

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'persons', entityId: 3, operation: 'UPDATE' })
    );
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ entity: 'courses', entityId: 9, operation: 'UPDATE' })
    );
  });
});