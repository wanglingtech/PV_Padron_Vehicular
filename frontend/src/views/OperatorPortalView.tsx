import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { isPrivilegedRole, useAuth } from '../context/AuthContext.tsx';
import { api } from '../api/client.ts';
import { Alert } from '../utils/sweetalert.ts';
import { evaluateDocumentDate } from '../../../shared/date-utils.ts';
import type {
  OperatorAttachmentMeta,
  OperatorAttachmentType,
  OperatorUnitUpdatePayload,
  Vehicle,
} from '../types/index.ts';
import {
  compressImageToJpeg,
  createOperationId,
  formatFileSize,
  getImageValidationError,
} from '../utils/image-compression.ts';
import { OperatorCameraModal } from '../components/OperatorCameraModal.tsx';

interface CaptureDocType {
  type: OperatorAttachmentType;
  label: string;
  hint: string;
}

/** Tipos de foto/documento que ofrece el Portal del Operario. */
const CAPTURE_TYPES: CaptureDocType[] = [
  { type: 'dni_front', label: 'DNI Frontal', hint: 'Lado frontal del DNI del conductor' },
  { type: 'dni_back', label: 'DNI Posterior', hint: 'Lado posterior del DNI' },
  { type: 'license', label: 'Licencia de Conducir', hint: 'Licencia vigente del conductor' },
  { type: 'afocat', label: 'AFOCAT / SOAT', hint: 'Certificado vigente de la unidad' },
  { type: 'citv', label: 'Revisión Técnica (CITV)', hint: 'Certificado de inspección técnica' },
  { type: 'moto_photo', label: 'Foto de la Moto / Unidad', hint: 'Foto general de la unidad' },
  { type: 'other', label: 'Otro documento', hint: 'Documento adicional (opcional)' },
];

const ACCEPTED_IMAGE_TYPES = 'image/jpeg,image/png,image/webp';

function labelForType(type: OperatorAttachmentType): string {
  return CAPTURE_TYPES.find((item) => item.type === type)?.label || 'Documento';
}

interface UnitFormState {
  plate: string;
  brand: string;
  modelYear: string;
  driverFullName: string;
  driverDni: string;
}

function formFromVehicle(vehicle: Vehicle | null): UnitFormState {
  return {
    plate: vehicle?.plate ?? '',
    brand: vehicle?.brand ?? '',
    modelYear: vehicle ? String(vehicle.modelYear ?? '') : '',
    driverFullName: vehicle?.driver?.fullName ?? '',
    driverDni: vehicle?.driver?.dni ?? '',
  };
}

interface SaveFeedback {
  kind: 'success' | 'error' | 'info';
  message: string;
  needsReload?: boolean;
}

interface CaptureNotice {
  kind: 'success' | 'error';
  message: string;
}

interface PendingAttachment {
  vehicleId: number;
  waitingForNetwork?: boolean;
  type: OperatorAttachmentType;
  label: string;
  fileName: string;
  mimeType: 'image/jpeg';
  dataUrl: string;
  sizeBytes: number;
  clientOperationId: string;
  uploading: boolean;
  error: string | null;
}

interface PreviewAttachment {
  meta: OperatorAttachmentMeta;
  dataUrl: string;
}

export const OperatorPortalView: React.FC = () => {
  const { currentUser } = useAuth();
  const userUid = currentUser?.uid || '';
  const role = currentUser?.role || '';
  /**
   * Roles privilegiados (o cuentas sin unidad asignada distintas de operario)
   * eligen la unidad por número de padrón. El operario solo ve la suya: nunca
   * se lista el padrón completo para él.
   */
  const selectorMode =
    Boolean(currentUser) &&
    (isPrivilegedRole(role) || (role !== 'operator' && !currentUser?.assignedPadron));

  const [vehiclesList, setVehiclesList] = useState<Vehicle[]>([]);
  const [vehiclesLoading, setVehiclesLoading] = useState(false);
  const [vehiclesError, setVehiclesError] = useState<string | null>(null);
  const [vehiclesReloadKey, setVehiclesReloadKey] = useState(0);
  const [selectedPadron, setSelectedPadron] = useState('');
  const [manualPadron, setManualPadron] = useState('');

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [attachments, setAttachments] = useState<OperatorAttachmentMeta[]>([]);
  const [previews, setPreviews] = useState<Record<number, string>>({});
  const [unitLoading, setUnitLoading] = useState(true);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState<UnitFormState>(() => formFromVehicle(null));
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<SaveFeedback | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileTargetRef = useRef<OperatorAttachmentType | null>(null);
  const loadNonceRef = useRef(0);

  // Cámara en vivo / selección de archivo
  const [cameraTargetType, setCameraTargetType] = useState<OperatorAttachmentType | null>(null);
  const [pending, setPending] = useState<PendingAttachment | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [captureNotice, setCaptureNotice] = useState<CaptureNotice | null>(null);

  // Galería de adjuntos
  const [previewAttachment, setPreviewAttachment] = useState<PreviewAttachment | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  /** Lista de unidades (solo para roles que pueden elegir unidad). */
  useEffect(() => {
    if (!selectorMode || !userUid) return;
    let cancelled = false;
    setVehiclesLoading(true);
    setVehiclesError(null);
    if (!selectedPadron) {
      setUnitLoading(true);
      setUnitError(null);
    }

    api
      .getVehicles({ limit: 200, sortBy: 'padronNumber', sortOrder: 'asc' })
      .then((res) => {
        if (cancelled) return;
        const list = res.vehicles || [];
        setVehiclesList(list);
        if (list.length > 0) {
          setSelectedPadron((prev) =>
            prev && list.some((v) => v.padronNumber === prev) ? prev : list[0].padronNumber
          );
        } else {
          setUnitLoading(false);
          setUnitError(null);
          setSelectedPadron('');
          setVehicle(null);
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        const message = err?.message || 'No se pudo listar las unidades.';
        setVehiclesError(message);
        setUnitLoading(false);
        setUnitError('No se pudo obtener la lista de unidades. Escribe el número de padrón arriba y pulsa "Cargar", o reintenta.');
      })
      .finally(() => {
        if (!cancelled) setVehiclesLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // `selectedPadron` se lee solo para decidir el estado de carga inicial.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectorMode, userUid, vehiclesReloadKey]);

  /** Carga la ficha real de la unidad y los metadatos de sus adjuntos. */
  useEffect(() => {
    if (!userUid) return;
    if (selectorMode && !selectedPadron) return;

    const nonce = ++loadNonceRef.current;
    let cancelled = false;
    setUnitLoading(true);
    setUnitError(null);
    setSaveFeedback(null);
    setCaptureNotice(null);
    setVehicle(null);
    setAttachments([]);
    setPreviews({});
    setPending(null);
    setPreviewAttachment(null);

    (async () => {
      try {
        const res = await api.getOperatorUnit(selectorMode ? selectedPadron : undefined);
        if (cancelled || nonce !== loadNonceRef.current) return;

        setVehicle(res.vehicle);
        setAttachments(res.attachments || []);
        setForm(formFromVehicle(res.vehicle));

        // Miniaturas: se descargan después de pintar la ficha, sin bloquearla.
        (res.attachments || []).forEach((attachment) => {
          api
            .getOperatorAttachment(attachment.id)
            .then((content) => {
              if (cancelled || nonce !== loadNonceRef.current) return;
              setPreviews((prev) => ({ ...prev, [attachment.id]: content.dataUrl }));
            })
            .catch(() => {
              // La miniatura mostrará el aviso; al abrirla se reintenta la descarga.
            });
        });
      } catch (err: any) {
        if (cancelled || nonce !== loadNonceRef.current) return;
        setUnitError(err?.message || 'No se pudo cargar la ficha de la unidad.');
      } finally {
        if (!cancelled && nonce === loadNonceRef.current) setUnitLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userUid, selectorMode, selectedPadron, reloadKey]);

  /** Bloquea el scroll y cierra con Escape los modales de vista previa/carga. */
  const modalOpen = Boolean(pending || previewAttachment);
  useEffect(() => {
    if (!modalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (pending) {
        if (!pending.uploading) setPending(null);
      } else if (previewAttachment) {
        setPreviewAttachment(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modalOpen, pending, previewAttachment]);

  const handleRetryLoad = () => {
    if (selectorMode && vehiclesList.length === 0) {
      setVehiclesReloadKey((k) => k + 1);
    } else {
      setReloadKey((k) => k + 1);
    }
  };

  const applyManualPadron = () => {
    const value = manualPadron.trim().toUpperCase();
    if (!value) return;
    const match = vehiclesList.find((v) => v.padronNumber.toUpperCase() === value);
    const next = match ? match.padronNumber : value;
    if (next === selectedPadron) setReloadKey((k) => k + 1);
    else setSelectedPadron(next);
  };

  // -------------------------------------------------------------------------
  // Adjuntos: captura, compresión, previsualización, guardado y eliminación
  // -------------------------------------------------------------------------

  const preparePendingAttachment = async (
    type: OperatorAttachmentType,
    blob: Blob,
    originalName: string
  ) => {
    setCaptureNotice(null);
    const validationError = getImageValidationError(blob);
    if (validationError) {
      setCaptureNotice({ kind: 'error', message: validationError });
      return;
    }

    setPreparing(true);
    const nonce = loadNonceRef.current;
    try {
      const compressed = await compressImageToJpeg(blob);
      if (!vehicle || nonce !== loadNonceRef.current) return;
      const baseName =
        (originalName || 'foto').replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_').slice(0, 80) || 'foto';
      setPending({
        vehicleId: vehicle.id,
        type,
        label: labelForType(type),
        fileName: `${baseName}.jpg`,
        mimeType: 'image/jpeg',
        dataUrl: compressed.dataUrl,
        sizeBytes: compressed.sizeBytes,
        clientOperationId: createOperationId(),
        uploading: false,
        error: null,
      });
      setCameraTargetType(null);
      setPreviewAttachment(null);
    } catch (err: any) {
      setCaptureNotice({
        kind: 'error',
        message: err?.message || 'No se pudo procesar la imagen. Intenta con otra foto.',
      });
    } finally {
      setPreparing(false);
    }
  };

  const openCamera = (type: OperatorAttachmentType) => {
    setCaptureNotice(null);
    setCameraTargetType(type);
  };

  const chooseFile = (type: OperatorAttachmentType) => {
    fileTargetRef.current = type;
    fileInputRef.current?.click();
  };

  const handleCameraChooseFile = () => {
    const type = cameraTargetType;
    setCameraTargetType(null);
    if (type) {
      fileTargetRef.current = type;
      fileInputRef.current?.click();
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const targetType = fileTargetRef.current;
    event.target.value = '';
    fileTargetRef.current = null;
    if (!file || !targetType) return;
    void preparePendingAttachment(targetType, file, file.name);
  };

  const handleUploadPending = async () => {
    if (!pending || !vehicle || pending.uploading || vehicle.id !== pending.vehicleId) return;
    if (!navigator.onLine && import.meta.env.VITE_DEMO_MODE !== 'true') {
      setPending({...pending, waitingForNetwork:true, error:'Sin conexión. Mantén esta vista abierta: el adjunto se enviará al recuperar la red. Si sales o recargas, se descartará.'});
      return;
    }
    const nonce = loadNonceRef.current;
    setPending((prev) => (prev ? { ...prev, waitingForNetwork:false, uploading: true, error: null } : prev));

    try {
      const res = await api.uploadOperatorAttachment({
        ...(selectorMode ? { padronNumber: vehicle.padronNumber } : {}),
        type: pending.type,
        label: pending.label,
        fileName: pending.fileName,
        mimeType: pending.mimeType,
        dataUrl: pending.dataUrl,
        clientOperationId: pending.clientOperationId,
        expectedVehicleId: pending.vehicleId,
      });
      if (nonce !== loadNonceRef.current) return;

      setAttachments((prev) => [
        res.attachment,
        ...prev.filter((item) => item.id !== res.attachment.id),
      ]);
      setPreviews((prev) => ({ ...prev, [res.attachment.id]: pending.dataUrl }));
      setPending(null);
      setCaptureNotice({ kind: 'success', message: res.message });
    } catch (err: any) {
      if (nonce !== loadNonceRef.current) return;
      setPending((prev) =>
        prev
          ? {
              ...prev,
                uploading: false,
                waitingForNetwork: !navigator.onLine,
                error: err?.message || 'No se pudo guardar el adjunto. Verifica tu conexión e inténtalo de nuevo.',
            }
          : prev
      );
    }
  };

  // Las fotos y documentos sensibles se mantienen solo en esta vista hasta su envío.
  useEffect(() => {
    if (!pending?.waitingForNetwork || pending.uploading) return;
    const retry = () => void handleUploadPending();
    if (navigator.onLine) retry();
    else window.addEventListener('online', retry, { once: true });
    return () => window.removeEventListener('online', retry);
  }, [pending, vehicle]);

  const handlePreviewAttachment = async (attachment: OperatorAttachmentMeta) => {
    const cached = previews[attachment.id];
    if (cached) {
      setPreviewAttachment({ meta: attachment, dataUrl: cached });
      return;
    }

    setPreviewLoadingId(attachment.id);
    setCaptureNotice(null);
    try {
      const content = await api.getOperatorAttachment(attachment.id);
      setPreviews((prev) => ({ ...prev, [attachment.id]: content.dataUrl }));
      setPreviewAttachment({ meta: attachment, dataUrl: content.dataUrl });
    } catch (err: any) {
      setCaptureNotice({
        kind: 'error',
        message: err?.message || 'No se pudo cargar la imagen del adjunto.',
      });
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleDeleteAttachment = async (attachment: OperatorAttachmentMeta) => {
    if (deletingId !== null) return;
    const confirmed = await Alert.confirmDelete({
      title: '¿Eliminar adjunto?',
      text: `Se eliminará "${attachment.label}" (${attachment.fileName}) de tu unidad. Esta acción queda registrada en auditoría.`,
      confirmButtonText: 'Sí, eliminar adjunto',
    });
    if (!confirmed) return;

    setDeletingId(attachment.id);
    setCaptureNotice(null);
    try {
      await api.deleteOperatorAttachment(attachment.id);
      setAttachments((prev) => prev.filter((item) => item.id !== attachment.id));
      setPreviews((prev) => {
        const next = { ...prev };
        delete next[attachment.id];
        return next;
      });
      setPreviewAttachment((prev) => (prev?.meta.id === attachment.id ? null : prev));
      setCaptureNotice({ kind: 'success', message: 'Adjunto eliminado correctamente.' });
    } catch (err: any) {
      setCaptureNotice({
        kind: 'error',
        message: err?.message || 'No se pudo eliminar el adjunto. Inténtalo de nuevo.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  // -------------------------------------------------------------------------
  // Ficha de la unidad: guardado real en el backend
  // -------------------------------------------------------------------------

  const baselineForm = formFromVehicle(vehicle);
  const isDirty =
    Boolean(vehicle) &&
    (form.plate.trim().toUpperCase() !== baselineForm.plate.toUpperCase() ||
      form.brand.trim().toUpperCase() !== baselineForm.brand.toUpperCase() ||
      form.modelYear.trim() !== baselineForm.modelYear.trim() ||
      form.driverFullName.trim() !== baselineForm.driverFullName.trim() ||
      form.driverDni.trim() !== baselineForm.driverDni.trim());

  const handleDiscardChanges = () => {
    setForm(formFromVehicle(vehicle));
    setSaveFeedback(null);
  };

  const handleSaveVehicleInfo = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!vehicle || saving) return;
    setSaveFeedback(null);

    const plate = form.plate.trim().toUpperCase();
    const brand = form.brand.trim();
    const yearNumber = Number(form.modelYear);
    const maxYear = new Date().getFullYear() + 2;
    const driverFullName = form.driverFullName.trim();
    const driverDni = form.driverDni.trim();
    const currentDriverName = (vehicle.driver?.fullName || '').trim();
    const currentDriverDni = (vehicle.driver?.dni || '').trim();
    const driverChanged = driverFullName !== currentDriverName || driverDni !== currentDriverDni;

    if (plate.length < 3) {
      setSaveFeedback({ kind: 'error', message: 'La placa debe tener al menos 3 caracteres.' });
      return;
    }
    if (!brand) {
      setSaveFeedback({ kind: 'error', message: 'La marca de la unidad es obligatoria.' });
      return;
    }
    if (!Number.isInteger(yearNumber) || yearNumber < 1980 || yearNumber > maxYear) {
      setSaveFeedback({
        kind: 'error',
        message: `Ingresa un año de fabricación válido (entre 1980 y ${maxYear}).`,
      });
      return;
    }
    if (driverChanged) {
      if (!driverFullName || !driverDni) {
        setSaveFeedback({
          kind: 'error',
          message: 'Para actualizar al conductor completa su nombre completo y su DNI.',
        });
        return;
      }
      if (driverFullName.length < 3) {
        setSaveFeedback({
          kind: 'error',
          message: 'El nombre del conductor debe tener al menos 3 caracteres.',
        });
        return;
      }
      if (driverDni.length < 5) {
        setSaveFeedback({
          kind: 'error',
          message: 'El DNI del conductor debe tener al menos 5 caracteres.',
        });
        return;
      }
    }

    const payload: OperatorUnitUpdatePayload = {
      clientUpdatedAt: vehicle.updatedAt ?? null,
    };
    if (selectorMode) payload.padronNumber = vehicle.padronNumber;
    if (plate !== (vehicle.plate || '').trim().toUpperCase()) payload.plate = plate;
    if (brand.toUpperCase() !== (vehicle.brand || '').trim().toUpperCase()) payload.brand = brand;
    if (yearNumber !== vehicle.modelYear) payload.modelYear = yearNumber;
    if (driverChanged) {
      payload.driverFullName = driverFullName;
      payload.driverDni = driverDni;
    }

    const hasChanges =
      payload.plate !== undefined ||
      payload.brand !== undefined ||
      payload.modelYear !== undefined ||
      driverChanged;
    if (!hasChanges) {
      setSaveFeedback({ kind: 'info', message: 'No hay cambios en la ficha para guardar.' });
      return;
    }

    const confirmed = await Alert.confirm({
      title: '¿Guardar cambios de la unidad?',
      text: `Se actualizará la ficha de la unidad ${vehicle.padronNumber} (${vehicle.plate}) y se notificará a la administración.`,
      confirmButtonText: 'Sí, guardar cambios',
    });
    if (!confirmed) return;

    setSaving(true);
    try {
      const result = await api.updateOperatorUnit(payload);
      setVehicle(result.vehicle);
      setForm(formFromVehicle(result.vehicle));
      setSaveFeedback({
        kind: 'success',
        message: result.message || 'Ficha actualizada correctamente.',
      });
      Alert.toast(result.message || 'Ficha actualizada', result.changed ? 'success' : 'info');
    } catch (err: any) {
      const message = err?.message || 'No se pudo guardar la ficha de la unidad.';
      setSaveFeedback({
        kind: 'error',
        message,
        needsReload: /conflicto de versi/i.test(message),
      });
    } finally {
      setSaving(false);
    }
  };

  // -------------------------------------------------------------------------
  // Datos derivados para la vista
  // -------------------------------------------------------------------------

  const procedures = vehicle
    ? [
        {
          id: 'afocat',
          name: 'AFOCAT / SOAT',
          expirationDate: vehicle.insurance?.expirationDate ?? null,
          recurrence: 'Anual (Obligatorio)',
          authority: 'Asociación / Aseguradora',
          details: vehicle.insurance
            ? [vehicle.insurance.entityName, vehicle.insurance.policyNumber]
                .filter(Boolean)
                .join(' · ') || 'Sin número de póliza'
            : 'Sin registro en el padrón',
        },
        {
          id: 'citv',
          name: 'Revisión Técnica (CITV)',
          expirationDate: vehicle.technicalInspection?.expirationDate ?? null,
          recurrence: 'Semestral / Anual',
          authority: vehicle.technicalInspection?.centerName || 'Planta autorizada MTC',
          details: vehicle.technicalInspection
            ? [vehicle.technicalInspection.certificateNumber, vehicle.technicalInspection.centerName]
                .filter(Boolean)
                .join(' · ') || 'Sin número de certificado'
            : 'Sin registro en el padrón',
        },
        {
          id: 'license',
          name: 'Licencia de Conducir',
          expirationDate: vehicle.driverLicense?.expirationDate ?? null,
          recurrence: 'Según categoría',
          authority: vehicle.driverLicense?.originAuthority || 'Municipalidad / MTC',
          details: vehicle.driverLicense
            ? [vehicle.driverLicense.licenseNumber, vehicle.driverLicense.category]
                .filter(Boolean)
                .join(' · ') || 'Sin número de licencia'
            : 'Sin registro en el padrón',
        },
        {
          id: 'course',
          name: 'Curso de Educación Vial',
          expirationDate: vehicle.roadSafetyCourse?.expirationDate ?? null,
          recurrence: 'Anual',
          authority: 'Comisaría / División Tránsito',
          details: vehicle.roadSafetyCourse
            ? vehicle.roadSafetyCourse.certificateNumber || 'Sin número de certificado'
            : 'Sin registro en el padrón',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* 1. Encabezado del Portal del Operario */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 ring-1 ring-amber-500/20 dark:bg-amber-950/80 dark:text-amber-400">
            <Camera size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Portal del Operario · Mi Padrón Vehicular
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Hola {currentUser?.name || 'operario'}. Consulta los datos reales de tu unidad, adjunta
              fotos y mantén tu ficha actualizada.
            </p>
          </div>
        </div>

        {selectorMode ? (
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <span className="whitespace-nowrap text-xs font-semibold text-slate-600 dark:text-slate-300">
                Unidad:
              </span>
              {vehiclesList.length > 0 ? (
                <select
                  aria-label="Seleccionar unidad"
                  value={selectedPadron}
                  onChange={(event) => setSelectedPadron(event.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 shadow-2xs focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {vehiclesList.map((item) => (
                    <option key={item.id} value={item.padronNumber}>
                      Padrón {item.padronNumber} ({item.plate})
                    </option>
                  ))}
                </select>
              ) : vehiclesLoading ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <RefreshCw size={13} className="animate-spin" />
                  Cargando unidades…
                </span>
              ) : (
                <>
                  <input
                    aria-label="Número de padrón"
                    value={manualPadron}
                    onChange={(event) => setManualPadron(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        applyManualPadron();
                      }
                    }}
                    placeholder="N.º de padrón"
                    className="w-36 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 uppercase focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={applyManualPadron}
                    className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600"
                  >
                    Cargar
                  </button>
                </>
              )}
            </div>
            {vehiclesError && (
              <span className="max-w-xs text-[10px] text-amber-700 dark:text-amber-400 sm:text-right">
                No se pudo listar todas las unidades: {vehiclesError}
              </span>
            )}
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 self-start rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-1.5 dark:border-amber-900/60 dark:bg-amber-950/30 sm:self-auto">
            <Shield size={14} className="text-amber-700 dark:text-amber-400" />
            <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
              Unidad asignada: {vehicle?.padronNumber || currentUser?.assignedPadron || 'Sin asignar'}
            </span>
          </div>
        )}
      </div>

      {/* Selector de archivo (alternativa a la cámara) */}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        data-testid="operator-file-input"
      />

      {/* Estados de carga / error / sin unidad */}
      {unitLoading && !vehicle ? (
        <div
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          role="status"
        >
          <RefreshCw size={22} className="animate-spin text-amber-600" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Cargando ficha de la unidad…
          </p>
        </div>
      ) : selectorMode && !vehiclesLoading && !vehiclesError && !unitError && !vehicle && !vehiclesList.length ? (
        <section role="status" className="rounded-2xl border border-slate-300 p-5 dark:border-slate-700">
          <h2 className="font-semibold">El padrón aún está vacío</h2>
          <p className="mt-2 text-sm">Registra una unidad o confirma una importación de Excel para consultar la primera ficha.</p>
          <button type="button" className="mt-3 rounded-xl bg-blue-700 px-4 py-3 text-sm text-white" onClick={handleRetryLoad}>
            Actualizar listado
          </button>
        </section>
      ) : unitError && !vehicle ? (
        <div
          className="rounded-2xl border border-rose-200 bg-rose-50/70 p-6 dark:border-rose-900/60 dark:bg-rose-950/30"
          role="alert"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle size={20} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-rose-800 dark:text-rose-300">
                No se pudo cargar la ficha de la unidad
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-rose-700 dark:text-rose-300">{unitError}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRetryLoad}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700"
                >
                  <RefreshCw size={13} />
                  Reintentar
                </button>
                {!selectorMode && currentUser?.role === 'operator' && !currentUser?.assignedPadron && (
                  <span className="text-[11px] text-rose-700 dark:text-rose-300">
                    Pide al administrador que asigne tu padrón desde Usuarios → editar cuenta.
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : !vehicle ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 shadow-2xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          {selectorMode
            ? 'Selecciona una unidad para cargar su ficha.'
            : 'No hay datos disponibles para tu cuenta.'}
        </div>
      ) : (
        <>
          {/* 2. Control real de vencimientos */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="text-amber-700 dark:text-amber-400" size={18} />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Control de Fechas · Vencimientos registrados en el padrón
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Unidad {vehicle.padronNumber} · {vehicle.plate}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {procedures.map((proc) => {
                const evaluation = evaluateDocumentDate(proc.expirationDate);
                const isExpired = evaluation.status === 'vencido';
                const isUpcoming = evaluation.status === 'proximo';
                const hasInfo = evaluation.status !== 'sin_informacion';

                return (
                  <div
                    key={proc.id}
                    data-testid={`procedure-${proc.id}`}
                    className={`rounded-xl border p-3.5 transition-all ${
                      isExpired
                        ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30'
                        : isUpcoming
                          ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30'
                          : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase text-slate-800 dark:text-slate-200">
                        {proc.name}
                      </span>
                      {isExpired ? (
                        <AlertTriangle size={14} className="shrink-0 text-rose-700 dark:text-rose-400" />
                      ) : isUpcoming ? (
                        <Clock size={14} className="shrink-0 text-amber-700 dark:text-amber-400" />
                      ) : hasInfo ? (
                        <CheckCircle2 size={14} className="shrink-0 text-emerald-700 dark:text-emerald-400" />
                      ) : (
                        <FileText size={14} className="shrink-0 text-slate-400" />
                      )}
                    </div>

                    <div className="mt-2">
                      <p className="text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                        {proc.expirationDate
                          ? `Vence: ${proc.expirationDate}`
                          : 'Sin fecha registrada'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                        {proc.recurrence}
                      </p>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/60 pt-2 text-[10px] dark:border-slate-800">
                      <span
                        className="truncate text-slate-600 dark:text-slate-400"
                        title={proc.details}
                      >
                        {proc.authority}
                      </span>
                      <span
                        className={`shrink-0 font-bold tabular-nums ${
                          isExpired
                            ? 'text-rose-700 dark:text-rose-400'
                            : isUpcoming
                              ? 'text-amber-700 dark:text-amber-400'
                              : hasInfo
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {evaluation.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
              Estas fechas provienen de la ficha registrada de la unidad. Si falta un documento o está
              vencido, adjunta la evidencia actualizada y coordina la actualización con la administración.
            </p>
          </div>

          {/* 3. Captura real de fotos y documentos */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Camera className="text-blue-700 dark:text-blue-400" size={18} />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Fotos y Documentos de la Unidad
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Toma una foto con la cámara de tu PC o elige un archivo (JPG, PNG o WebP). La imagen se
                  comprime y se guarda en el servidor; solo tú y la administración autorizada pueden verla.
                </p>
              </div>
              <span className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
                {attachments.length} adjunto{attachments.length === 1 ? '' : 's'} guardado
                {attachments.length === 1 ? '' : 's'}
              </span>
            </div>

            {preparing && (
              <div
                className="mt-4 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300"
                role="status"
              >
                <RefreshCw size={14} className="animate-spin" />
                Procesando y comprimiendo la imagen…
              </div>
            )}

            {captureNotice && (
              <div
                role={captureNotice.kind === 'error' ? 'alert' : 'status'}
                className={`mt-4 flex items-start justify-between gap-3 rounded-xl border px-3 py-2 text-xs ${
                  captureNotice.kind === 'error'
                    ? 'border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300'
                    : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                }`}
              >
                <div className="flex items-start gap-2">
                  {captureNotice.kind === 'error' ? (
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  ) : (
                    <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
                  )}
                  <span className="leading-relaxed">{captureNotice.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCaptureNotice(null)}
                  aria-label="Cerrar aviso"
                  className="shrink-0 rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Tipos de documento: cámara en vivo o archivo */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {CAPTURE_TYPES.map((doc) => {
                const count = attachments.filter((item) => item.type === doc.type).length;
                return (
                  <div
                    key={doc.type}
                    className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 dark:border-slate-800 dark:bg-slate-900/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">{doc.label}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {doc.hint}
                        </p>
                      </div>
                      {count > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                          <CheckCircle2 size={11} />
                          {count} adjunto{count === 1 ? '' : 's'}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          Pendiente
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openCamera(doc.type)}
                        disabled={preparing || saving}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Camera size={13} />
                        Tomar foto
                      </button>
                      <button
                        type="button"
                        onClick={() => chooseFile(doc.type)}
                        disabled={preparing || saving}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Upload size={13} />
                        Elegir archivo
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Galería de adjuntos guardados */}
            <div className="mt-6">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                <ImageIcon size={16} className="text-slate-500 dark:text-slate-400" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                  Adjuntos guardados
                </h3>
              </div>

              {attachments.length === 0 ? (
                <div className="mt-4 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 p-8 text-center dark:border-slate-700">
                  <ImageIcon size={26} className="text-slate-400" />
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Aún no hay fotos ni documentos guardados para esta unidad.
                  </p>
                  <p className="max-w-md text-[11px] text-slate-500 dark:text-slate-400">
                    Usa «Tomar foto» o «Elegir archivo» en el tipo de documento correspondiente. La foto
                    solo aparecerá aquí cuando el servidor confirme que se guardó.
                  </p>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {attachments.map((attachment) => {
                    const dataUrl = previews[attachment.id];
                    const isDeleting = deletingId === attachment.id;
                    const isPreviewLoading = previewLoadingId === attachment.id;
                    return (
                      <div
                        key={attachment.id}
                        data-testid={`attachment-${attachment.id}`}
                        className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs transition-all hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                      >
                        <div className="relative flex aspect-4/3 w-full items-center justify-center overflow-hidden bg-slate-100 dark:bg-slate-800">
                          {dataUrl ? (
                            <img
                              src={dataUrl}
                              alt={attachment.label}
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-400">
                              <ImageIcon size={22} />
                              <span className="text-[10px]">Cargando vista previa…</span>
                            </div>
                          )}
                          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-slate-900/40 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => handlePreviewAttachment(attachment)}
                              disabled={isPreviewLoading}
                              title="Ver imagen completa"
                              aria-label={`Ver ${attachment.label}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/95 text-slate-800 hover:bg-white disabled:opacity-60"
                            >
                              {isPreviewLoading ? (
                                <RefreshCw size={15} className="animate-spin" />
                              ) : (
                                <Eye size={15} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAttachment(attachment)}
                              disabled={isDeleting || pending !== null}
                              title="Eliminar adjunto"
                              aria-label={`Eliminar ${attachment.label}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/95 text-rose-700 hover:bg-white disabled:opacity-60"
                            >
                              {isDeleting ? (
                                <RefreshCw size={15} className="animate-spin" />
                              ) : (
                                <Trash2 size={15} />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5">
                          <p
                            className="truncate text-xs font-bold text-slate-900 dark:text-white"
                            title={attachment.label}
                          >
                            {attachment.label}
                          </p>
                          <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                            <span className="truncate">
                              {new Date(attachment.createdAt).toLocaleString('es-PE')}
                            </span>
                            <span className="shrink-0 tabular-nums">
                              {formatFileSize(attachment.sizeBytes)}
                            </span>
                          </div>
                          <p
                            className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400"
                            title={`${attachment.fileName} · Subido por ${attachment.uploadedByName}`}
                          >
                            {attachment.fileName} · {attachment.uploadedByName}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 4. Ficha de la unidad (datos reales, guardado persistente) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Car className="text-indigo-700 dark:text-indigo-400" size={18} />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Ficha de la Unidad · Padrón {vehicle.padronNumber}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                disabled={saving || unitLoading}
                className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RefreshCw size={12} />
                Recargar del servidor
              </button>
            </div>

            <form onSubmit={handleSaveVehicleInfo} className="mt-4 space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="operator-plate"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Placa de Rodaje
                  </label>
                  <input
                    id="operator-plate"
                    value={form.plate}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, plate: event.target.value.toUpperCase().slice(0, 20) }))
                    }
                    maxLength={20}
                    autoComplete="off"
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold uppercase text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="operator-brand"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Marca y Modelo
                  </label>
                  <input
                    id="operator-brand"
                    value={form.brand}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, brand: event.target.value.slice(0, 80) }))
                    }
                    maxLength={80}
                    autoComplete="off"
                    placeholder="Ej. BAJAJ TORITO"
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs uppercase text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="operator-year"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Año de Fabricación
                  </label>
                  <input
                    id="operator-year"
                    type="number"
                    inputMode="numeric"
                    min={1980}
                    max={new Date().getFullYear() + 2}
                    value={form.modelYear}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, modelYear: event.target.value.slice(0, 4) }))
                    }
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs tabular-nums text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="operator-driver-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Conductor Asignado
                  </label>
                  <input
                    id="operator-driver-name"
                    value={form.driverFullName}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        driverFullName: event.target.value.slice(0, 150),
                      }))
                    }
                    maxLength={150}
                    autoComplete="off"
                    placeholder={vehicle.driver ? 'Nombre completo del conductor' : 'Sin conductor registrado'}
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="operator-driver-dni"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    DNI del Conductor
                  </label>
                  <input
                    id="operator-driver-dni"
                    value={form.driverDni}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, driverDni: event.target.value.slice(0, 20) }))
                    }
                    maxLength={20}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={vehicle.driver ? 'DNI del conductor' : 'Sin DNI registrado'}
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs tabular-nums text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              {saveFeedback && (
                <div
                  role={saveFeedback.kind === 'error' ? 'alert' : 'status'}
                  className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 text-xs sm:flex-row sm:items-start sm:justify-between ${
                    saveFeedback.kind === 'error'
                      ? 'border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300'
                      : saveFeedback.kind === 'success'
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {saveFeedback.kind === 'error' ? (
                      <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    ) : saveFeedback.kind === 'success' ? (
                      <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
                    ) : (
                      <FileText size={14} className="mt-0.5 shrink-0" />
                    )}
                    <span className="leading-relaxed">{saveFeedback.message}</span>
                  </div>
                  {saveFeedback.kind === 'error' && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                      >
                        <RefreshCw size={12} />
                        Reintentar
                      </button>
                      {saveFeedback.needsReload && (
                        <button
                          type="button"
                          onClick={() => setReloadKey((k) => k + 1)}
                          disabled={saving}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          Recargar datos
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Los cambios se guardan en la base de datos y quedan auditados; la administración recibe
                  una notificación.
                </p>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleDiscardChanges}
                    disabled={!isDirty || saving}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Descartar cambios
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !isDirty}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {saving ? (
                      <RefreshCw size={15} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={15} />
                    )}
                    {saving ? 'Guardando…' : 'Guardar y Notificar a la Administración'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </>
      )}

      {/* Cámara en vivo (getUserMedia) */}
      {cameraTargetType && (
        <OperatorCameraModal
          label={labelForType(cameraTargetType)}
          onCapture={(blob, fileName) => {
            if (cameraTargetType) void preparePendingAttachment(cameraTargetType, blob, fileName);
          }}
          onChooseFile={handleCameraChooseFile}
          onClose={() => setCameraTargetType(null)}
        />
      )}

      {/* Vista previa antes de guardar */}
      {pending && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Previsualizar adjunto antes de guardar"
        >
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 p-3 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Previsualizar · {pending.label}
              </span>
              <button
                type="button"
                onClick={() => setPending(null)}
                disabled={pending.uploading}
                aria-label="Cerrar vista previa"
                className="rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex items-center justify-center bg-slate-950 p-4">
              <img
                src={pending.dataUrl}
                alt={pending.label}
                className="max-h-[50vh] rounded-lg object-contain"
              />
            </div>

            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="truncate font-semibold" title={pending.fileName}>
                  {pending.fileName}
                </span>
                <span className="tabular-nums">
                  {formatFileSize(pending.sizeBytes)} · JPG comprimido
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Revisa que la imagen se vea nítida y completa. Al guardarla quedará asociada a tu unidad
                ({vehicle?.padronNumber}), a tu usuario y al registro de auditoría.
              </p>

              {pending.error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
                >
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  <span className="leading-relaxed">{pending.error}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  disabled={pending.uploading}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  onClick={() => void handleUploadPending()}
                  disabled={pending.uploading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {pending.uploading ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <Upload size={14} />
                  )}
                  {pending.uploading
                    ? 'Guardando…'
                    : pending.error
                      ? 'Reintentar guardado'
                      : 'Guardar adjunto'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Visor de adjunto guardado */}
      {previewAttachment && (
        <div
          onClick={() => setPreviewAttachment(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Vista completa de ${previewAttachment.meta.label}`}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 p-3 dark:border-slate-800">
              <div className="min-w-0">
                <span className="block truncate text-xs font-bold text-slate-900 dark:text-white">
                  {previewAttachment.meta.label}
                </span>
                <span className="block truncate text-[10px] text-slate-500 dark:text-slate-400">
                  {previewAttachment.meta.fileName} · {formatFileSize(previewAttachment.meta.sizeBytes)} ·{' '}
                  {previewAttachment.meta.uploadedByName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                aria-label="Cerrar vista completa"
                className="rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex items-center justify-center bg-slate-950 p-4">
              <img
                src={previewAttachment.dataUrl}
                alt={previewAttachment.meta.label}
                className="max-h-[70vh] rounded-lg object-contain"
              />
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 p-3 dark:border-slate-800">
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                Guardado el {new Date(previewAttachment.meta.createdAt).toLocaleString('es-PE')}
              </span>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="rounded-lg bg-slate-100 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
