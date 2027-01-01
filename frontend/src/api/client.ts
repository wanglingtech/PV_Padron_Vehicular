import { apiFetch } from './http.ts';
import {
  AuditLogItem,
  CurrentUser,
  DashboardStats,
  ExpirationItem,
  ImportPreviewResult,
  PadronChangeRequestItem,
  Person,
  Vehicle,
  VehiclePadronHistoryItem,
  PortalPost,
  PortalEvent,
  BackupRestoreResult,
  ContactItem,
  ContactsResponse,
  OperatorAttachmentContent,
  OperatorAttachmentMeta,
  OperatorAttachmentUploadPayload,
  OperatorAttachmentUploadResponse,
  OperatorUnitResponse,
  OperatorUnitUpdatePayload,
  OperatorUnitUpdateResponse,
  AuthProvidersResponse,
} from '../types/index.ts';
import type {
  AssignedRoute,
  ManagedRoute,
  RouteGroup,
  RouteRotation,
} from '../utils/vehicle-routes.ts';

class ApiService {
  /**
   * Token Bearer en memoria para clientes de API.
   * La web usa además la cookie HttpOnly que el navegador envía sola.
   */
  private authToken: string | null = null;

  public setAuthToken(token: string | null): void {
    this.authToken = token;
  }

  private getHeaders(): HeadersInit {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.authToken) {
      headers.Authorization = `Bearer ${this.authToken}`;
    }
    return headers;
  }

  /**
   * Lee la respuesta como JSON y falla con un mensaje entendible si el
   * servidor devolvió HTML (por ejemplo, un servidor de desarrollo antiguo
   * que todavía no conoce los endpoints nuevos).
   */
  private async parseJson<T>(res: Response): Promise<T> {
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(
        'El servidor no reconoce esta solicitud (devolvió una página HTML). ' +
          'Detén y vuelve a iniciar la aplicación para cargar la API actualizada.'
      );
    }
    return (await res.json()) as T;
  }

  // Autenticación real
  async login(
    email: string,
    password: string
  ): Promise<{ user: CurrentUser; token: string }> {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo iniciar sesión' }));
      if (res.status === 429) {
        throw Object.assign(new Error(err.error || 'Demasiados intentos.'), {
          retryAfter: Number(res.headers.get('Retry-After')),
        });
      }
      throw new Error(err.error);
    }
    return res.json();
  }

  /** Proveedores de inicio de sesión disponibles (Google y, en demo, acceso rápido). */
  async getAuthProviders(): Promise<AuthProvidersResponse> {
    const res = await apiFetch('/api/auth/providers', {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudieron consultar los proveedores de acceso' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  /** Inicia sesión con el ID token emitido por Google Identity Services. */
  async loginWithGoogle(credential: string): Promise<{ user: CurrentUser; token: string }> {
    const res = await apiFetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ credential }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo iniciar sesión con Google' }));
      throw new Error(err.error || 'No se pudo iniciar sesión con Google');
    }
    return res.json();
  }

  async logout(): Promise<void> {
    await apiFetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
    this.authToken = null;
  }

  async me(): Promise<{ user: CurrentUser }> {
    const res = await apiFetch('/api/auth/me', {
      headers: this.getHeaders(),
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Sesión no válida' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean }> {
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: this.getHeaders(),
      credentials: 'include',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo cambiar la contraseña' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  /**
   * Solicita el enlace de restablecimiento por correo.
   *
   * El backend responde igual exista o no la cuenta, para no revelar qué
   * correos están registrados.
   */
  async requestPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: this.getHeaders(),
      credentials: 'include',
      body: JSON.stringify({ email }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo enviar el enlace' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  /** Cambia la contraseña usando el token recibido por correo. */
  async resetPassword(token: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      headers: this.getHeaders(),
      credentials: 'include',
      body: JSON.stringify({ token, newPassword }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo restablecer la contraseña' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Padrón
  async getVehicles(params?: {
    search?: string;
    status?: string;
    lifeStatus?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }): Promise<{ vehicles: Vehicle[]; total: number; page: number; limit: number; totalPages: number }> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.status) query.set('status', params.status);
    if (params?.lifeStatus) query.set('lifeStatus', params.lifeStatus);
    if (params?.sortBy) query.set('sortBy', params.sortBy);
    if (params?.sortOrder) query.set('sortOrder', params.sortOrder);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));

    const res = await apiFetch(`/api/vehicles?${query.toString()}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener vehículos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async getVehicleById(id: number): Promise<Vehicle> {
    const res = await apiFetch(`/api/vehicles/${id}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al consultar vehículo' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Portal del Operario: ficha real y adjuntos privados
  async getOperatorUnit(padronNumber?: string): Promise<OperatorUnitResponse> {
    const query = padronNumber ? `?padronNumber=${encodeURIComponent(padronNumber)}` : '';
    const res = await apiFetch(`/api/operator/unit${query}`, {
      headers: this.getHeaders(),
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo cargar la ficha de la unidad' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async updateOperatorUnit(data: OperatorUnitUpdatePayload): Promise<OperatorUnitUpdateResponse> {
    const res = await apiFetch('/api/operator/unit', {
      method: 'PUT',
      headers: this.getHeaders(),
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo guardar la ficha de la unidad' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async uploadOperatorAttachment(
    data: OperatorAttachmentUploadPayload
  ): Promise<OperatorAttachmentUploadResponse> {
    const res = await apiFetch('/api/operator/attachments', {
      method: 'POST',
      headers: this.getHeaders(),
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo guardar el adjunto' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async getOperatorAttachment(id: number): Promise<OperatorAttachmentContent> {
    const res = await apiFetch(`/api/operator/attachments/${id}`, {
      headers: this.getHeaders(),
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo cargar el adjunto' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async deleteOperatorAttachment(id: number): Promise<{ success: boolean; id: number }> {
    const res = await apiFetch(`/api/operator/attachments/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'No se pudo eliminar el adjunto' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async createVehicle(data: any): Promise<Vehicle> {
    const res = await apiFetch('/api/vehicles', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al registrar vehículo' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async updateVehicle(id: number, data: any): Promise<Vehicle> {
    const res = await apiFetch(`/api/vehicles/${id}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al actualizar vehículo' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Baja lógica / Retiro
  async retireVehicle(id: number, data: { reason: string; withdrawalDate?: string }): Promise<Vehicle> {
    const res = await apiFetch(`/api/vehicles/${id}/retire`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al retirar vehículo' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Reactivación
  async reactivateVehicle(id: number): Promise<Vehicle> {
    const res = await apiFetch(`/api/vehicles/${id}/reactivate`, {
      method: 'POST',
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al reactivar vehículo' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Cambio a Padrón Libre
  async changePadron(
    vehicleId: number,
    data: {
      newPadron: string;
      reason: string;
      authorizationReference?: string;
      authorizedBy?: string;
      effectiveDate?: string;
    }
  ): Promise<{ success: boolean; vehicleId: number; oldPadron: string; newPadron: string }> {
    const res = await apiFetch(`/api/vehicles/${vehicleId}/padron/change`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al cambiar de padrón' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Intercambio de Padrón entre dos Unidades
  async swapPadron(data: {
    vehicleAId: number;
    vehicleBId: number;
    reason: string;
    authorizationReference: string;
    authorizedBy: string;
    effectiveDate?: string;
  }): Promise<{
    success: boolean;
    vehicleA: { id: number; oldPadron: string; newPadron: string; plate: string };
    vehicleB: { id: number; oldPadron: string; newPadron: string; plate: string };
  }> {
    const res = await apiFetch('/api/vehicles/padron/swap', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al intercambiar padrón' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Historial de Padrón
  async getVehiclePadronHistory(vehicleId: number): Promise<VehiclePadronHistoryItem[]> {
    const res = await apiFetch(`/api/vehicles/${vehicleId}/padron-history`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener historial de padrón' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Alias para compatibilidad con Repository
  async getPadronHistory(vehicleId: number): Promise<VehiclePadronHistoryItem[]> {
    return this.getVehiclePadronHistory(vehicleId);
  }

  // Solicitudes de cambio de padrón
  async getPadronRequests(): Promise<PadronChangeRequestItem[]> {
    const res = await apiFetch('/api/padron-requests', {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener solicitudes' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async createPadronRequest(data: {
    sourceVehicleId: number;
    targetVehicleId?: number | null;
    requestedPadron: string;
    requestType: 'CHANGE' | 'SWAP';
    reason: string;
  }): Promise<PadronChangeRequestItem> {
    const res = await apiFetch('/api/padron-requests', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al enviar solicitud' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async reviewPadronRequest(
    requestId: number,
    data: { approved: boolean; rejectionReason?: string }
  ): Promise<any> {
    const res = await apiFetch(`/api/padron-requests/${requestId}/review`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al resolver solicitud' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Eliminación física (solo si se confirma)
  async deleteVehicle(id: number, confirmed: boolean = false): Promise<{ success: boolean; padronNumber: string }> {
    const res = await apiFetch(`/api/vehicles/${id}?confirmed=${confirmed}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al eliminar vehículo' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Personas
  async getPersons(params?: { search?: string; status?: string }): Promise<Person[]> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.status) query.set('status', params.status);

    const res = await apiFetch(`/api/persons?${query.toString()}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al listar personas' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async getPerson(id: number): Promise<Person> {
    const res = await apiFetch(`/api/persons/${id}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al consultar persona' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async createPerson(data: any): Promise<Person> {
    const res = await apiFetch('/api/persons', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al crear persona' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async updatePerson(id: number, data: Partial<Person>): Promise<Person> {
    const res = await apiFetch(`/api/persons/${id}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al actualizar persona' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Dashboard
  async getDashboardStats(): Promise<DashboardStats> {
    const res = await apiFetch('/api/dashboard/stats', {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener estadísticas' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Vencimientos
  async getExpirations(params?: {
    timeframe?: string;
    docType?: string;
    search?: string;
  }): Promise<ExpirationItem[]> {
    const query = new URLSearchParams();
    if (params?.timeframe) query.set('timeframe', params.timeframe);
    if (params?.docType) query.set('docType', params.docType);
    if (params?.search) query.set('search', params.search);

    const res = await apiFetch(`/api/expirations?${query.toString()}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener vencimientos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Notificaciones de vencimiento por correo
  async sendExpirationsDigest(days = 30): Promise<{
    enviado: boolean;
    simulado: boolean;
    destinatarios: string[];
    vencimientos: number;
    error?: string;
  }> {
    const res = await apiFetch('/api/notifications/digest', {
      method: 'POST',
      headers: { ...this.getHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ days }),
    });
    const data = await res.json().catch(() => ({ error: 'Error al enviar el resumen de vencimientos' }));
    if (!res.ok) throw new Error(data.error || 'No se pudo enviar el resumen de vencimientos');
    return data;
  }

  async sendScheduledReport(): Promise<{
    enviado: boolean;
    simulado: boolean;
    destinatarios: string[];
    error?: string;
  }> {
    const res = await apiFetch('/api/notifications/report', {
      method: 'POST',
      headers: this.getHeaders(),
    });
    const data = await res.json().catch(() => ({ error: 'Error al enviar el reporte programado' }));
    if (!res.ok) throw new Error(data.error || 'No se pudo enviar el reporte programado');
    return data;
  }

  // Auditoría
  async getAuditLogs(params?: {
    padron?: string;
    entity?: string;
    limit?: number;
    offset?: number;
  }): Promise<AuditLogItem[]> {
    const query = new URLSearchParams();
    if (params?.padron) query.set('padron', params.padron);
    if (params?.entity) query.set('entity', params.entity);
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.offset) query.set('offset', String(params.offset));

    const res = await apiFetch(`/api/audit-logs?${query.toString()}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener bitácora de auditoría' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Importar
  async previewExcel(fileBase64: string, fileName?: string): Promise<ImportPreviewResult> {
    const res = await apiFetch('/api/import/preview', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ fileBase64, fileName }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al previsualizar archivo' }));
      throw new Error(err.error);
    }
    return res.json();
  }


  async confirmImport(rows: any[]): Promise<{
    success: boolean;
    importedCount: number;
    updatedCount: number;
    reviewCount: number;
    skippedCount: number;
  }> {
    const res = await apiFetch('/api/import/confirm', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ rows }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al confirmar importación' }));
      throw new Error(err.error);
    }
    return res.json();
  }


  // Conductores y Curso de Educación Vial Anual
  async getDriversWithCourses(params?: {
    search?: string;
    courseStatus?: string;
  }): Promise<any[]> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.courseStatus) query.set('courseStatus', params.courseStatus);

    const res = await apiFetch(`/api/drivers/courses?${query.toString()}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener lista de curso vial' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async updateDriverCourse(
    driverId: number,
    data: {
      vehicleId?: number;
      certificateNumber?: string;
      issueDate?: string;
      expirationDate?: string;
    }
  ): Promise<any> {
    const res = await apiFetch(`/api/drivers/${driverId}/course`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al actualizar curso vial' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async syncCoursesBulk(
    dataOrIdentifiers:
      | string[]
      | {
          approvedIdentifiers?: string[];
          evaluations?: Array<{ driverId: number; vehicleId?: number; dni?: string; passed: boolean }>;
          year?: number;
        },
    yearParam?: number
  ): Promise<{
    totalEvaluated: number;
    passedCount: number;
    failedCount?: number;
    missingCount: number;
    updatedDrivers: any[];
    missingDrivers: any[];
  }> {
    let body: any = {};
    if (Array.isArray(dataOrIdentifiers)) {
      body = { approvedIdentifiers: dataOrIdentifiers, year: yearParam };
    } else {
      body = dataOrIdentifiers;
    }

    const res = await apiFetch('/api/drivers/courses/bulk-sync', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error en sincronización masiva de curso vial' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async processCourseDocumentAI(
    fileBase64: string,
    mimeType: string,
    courseYear?: number,
    fileName?: string
  ): Promise<{
    success: boolean;
    extractedDrivers: Array<{
      fullName: string;
      dni?: string;
      passed: boolean | null;
      notes?: string;
    }>;
    count: number;
    courseYear: number;
  }> {
    const res = await apiFetch('/api/drivers/courses/process-ai-document', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ fileBase64, mimeType, courseYear, fileName }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al procesar documento con IA' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // 7. Roles del Sistema y Matriz de Permisos (RBAC) en Base de Datos
  async getRoles(): Promise<any[]> {
    const res = await apiFetch('/api/roles', {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener roles' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async createRole(data: {
    id: string;
    name: string;
    description?: string;
    badgeColor?: string;
    permissions: Record<string, string>;
  }): Promise<any> {
    const res = await apiFetch('/api/roles', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al crear rol en base de datos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async updateRole(
    id: string,
    data: {
      name?: string;
      description?: string;
      badgeColor?: string;
      permissions?: Record<string, string>;
    }
  ): Promise<any> {
    const res = await apiFetch(`/api/roles/${id}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al actualizar rol en base de datos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async deleteRole(id: string): Promise<any> {
    const res = await apiFetch(`/api/roles/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al eliminar rol en base de datos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // 8. Cuentas de Usuarios en Base de Datos
  async getUsers(): Promise<any[]> {
    const res = await apiFetch('/api/users', {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al listar usuarios' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async getUser(id: number): Promise<any> {
    const res = await apiFetch(`/api/users/${id}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al consultar usuario' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async createUser(data: {
    name: string;
    email: string;
    role: string;
    password?: string;
    assignedPadron?: string;
    isActive?: boolean;
  }): Promise<any> {
    const res = await apiFetch('/api/users', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al registrar usuario en base de datos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async updateUser(
    id: number | string,
    data: {
      name?: string;
      email?: string;
      role?: string;
      password?: string;
      assignedPadron?: string | null;
      isActive?: boolean;
    }
  ): Promise<any> {
    const res = await apiFetch(`/api/users/${id}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al actualizar usuario en base de datos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async deleteUser(id: number | string): Promise<any> {
    const res = await apiFetch(`/api/users/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al eliminar usuario en base de datos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // --- PORTAL DE INICIO & CARTELERA DIGITAL ---
  async getPortalPosts(params?: { all?: boolean }): Promise<PortalPost[]> {
    const query = params?.all ? '?all=true' : '';
    const res = await apiFetch(`/api/portal/posts${query}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      throw new Error('Error al cargar publicaciones del portal');
    }
    return res.json();
  }

  async createPortalPost(data: Partial<PortalPost>): Promise<PortalPost> {
    const res = await apiFetch('/api/portal/posts', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al crear publicación' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async updatePortalPost(id: number, data: Partial<PortalPost>): Promise<PortalPost> {
    const res = await apiFetch(`/api/portal/posts/${id}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al actualizar publicación' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async deletePortalPost(id: number): Promise<{ success: boolean; id: number }> {
    const res = await apiFetch(`/api/portal/posts/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al eliminar publicación' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async reorderPortalPosts(orderedIds: number[]): Promise<any> {
    const res = await apiFetch('/api/portal/posts/reorder', {
      method: 'PATCH',
      headers: this.getHeaders(),
      body: JSON.stringify({ orderedIds }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al reordenar publicaciones' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Agenda y Fechas Importantes
  async getPortalEvents(params?: { all?: boolean }): Promise<PortalEvent[]> {
    const query = params?.all ? '?all=true' : '';
    const res = await apiFetch(`/api/portal/events${query}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      throw new Error('Error al cargar agenda y eventos');
    }
    return res.json();
  }

  async createPortalEvent(data: Partial<PortalEvent>): Promise<PortalEvent> {
    const res = await apiFetch('/api/portal/events', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al registrar evento' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async updatePortalEvent(id: number, data: Partial<PortalEvent>): Promise<PortalEvent> {
    const res = await apiFetch(`/api/portal/events/${id}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al actualizar evento' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  async deletePortalEvent(id: number): Promise<{ success: boolean; id: number }> {
    const res = await apiFetch(`/api/portal/events/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al eliminar evento' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Previsualización y diagnóstico de importación por PDF
  async previewPdf(fileBase64: string, fileName?: string): Promise<ImportPreviewResult> {
    const res = await apiFetch('/api/import/preview-pdf', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ fileBase64, fileName }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al procesar y diagnosticar archivo PDF' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Métricas y estado del sistema de Backup
  async getBackupStats(): Promise<{
    databaseStatus: string;
    databaseEngine: string;
    tablesCount: number;
    totalRecords: number;
    estimatedSizeKb: number;
    lastBackup: {
      timestamp: string;
      user: string;
      action: string;
      details: string;
    } | null;
    summary: Record<string, number>;
  }> {
    const res = await apiFetch('/api/backup/stats', {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al consultar métricas de la base de datos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Descarga de respaldo en formato JSON o script SQL universal
  async downloadBackupFile(format: 'json' | 'sql'): Promise<void> {
    const res = await apiFetch(`/api/backup/export?format=${format}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al exportar archivo de respaldo' }));
      throw new Error(err.error);
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    const dateStr = new Date().toISOString().slice(0, 10);
    a.download = format === 'sql'
      ? `backup_migracion_padron_${dateStr}.sql`
      : `backup_padron_completo_${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  }

  // Restauración o migración de base de datos
  async restoreBackup(backupData: any, mode: 'merge' | 'overwrite'): Promise<BackupRestoreResult> {
    const res = await apiFetch('/api/backup/restore', {
      method: 'POST',
      headers: this.getHeaders(),
      // `confirm` es obligatorio en el backend: una restauración puede vaciar
      // la base de datos y no debe dispararse por un clic accidental.
      body: JSON.stringify({ backupData, mode, confirm: 'RESTAURAR' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al restaurar respaldo en base de datos' }));
      throw new Error(err.error);
    }
    return res.json();
  }

  // Directorio de Contactos y WhatsApp por Roles
  async getContacts(params?: {
    search?: string;
    role?: string;
    page?: number;
    limit?: number;
  }): Promise<ContactsResponse> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.role) query.set('role', params.role);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));

    const res = await apiFetch(`/api/contacts?${query.toString()}`, {
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener contactos' }));
      throw new Error(err.error);
    }
    return this.parseJson<ContactsResponse>(res);
  }

  // Agregar, corregir o limpiar el número de WhatsApp de un contacto
  async updateContactPhone(
    sourceType: 'user' | 'person',
    sourceId: number,
    phone: string
  ): Promise<{ phone: string; hasPhone: boolean }> {
    const res = await apiFetch(`/api/contacts/${sourceType}/${sourceId}/phone`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify({ phone }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al guardar el teléfono' }));
      throw new Error(err.error);
    }
    return this.parseJson<{ phone: string; hasPhone: boolean }>(res);
  }

  /* ---------------------- Rutas y rotación de conductores ------------------ */

  async getRoutes(): Promise<ManagedRoute[]> {
    const res = await apiFetch('/api/routes', { headers: this.getHeaders() });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener rutas' }));
      throw new Error(err.error);
    }
    return this.parseJson<ManagedRoute[]>(res);
  }

  async createRoute(data: Partial<AssignedRoute>): Promise<AssignedRoute> {
    const res = await apiFetch('/api/routes', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al crear la ruta' }));
      throw new Error(err.error);
    }
    return this.parseJson<AssignedRoute>(res);
  }

  async updateRoute(id: string, data: Partial<AssignedRoute>): Promise<AssignedRoute> {
    const res = await apiFetch(`/api/routes/${id}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al actualizar la ruta' }));
      throw new Error(err.error);
    }
    return this.parseJson<AssignedRoute>(res);
  }

  async deleteRoute(id: string): Promise<{ ok: boolean }> {
    const res = await apiFetch(`/api/routes/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al eliminar la ruta' }));
      throw new Error(err.error);
    }
    return this.parseJson<{ ok: boolean }>(res);
  }

  async setVehicleRoute(vehicleId: number, routeId: number | null): Promise<{ vehicleId: number; routeId: number | null }> {
    const res = await apiFetch(`/api/vehicles/${vehicleId}/route`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify({ routeId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al asignar la ruta' }));
      throw new Error(err.error);
    }
    return this.parseJson<{ vehicleId: number; routeId: number | null }>(res);
  }

  async getRouteGroups(): Promise<RouteGroup[]> {
    const res = await apiFetch('/api/route-groups', { headers: this.getHeaders() });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener grupos' }));
      throw new Error(err.error);
    }
    return this.parseJson<RouteGroup[]>(res);
  }

  async createRouteGroup(data: { name: string; color?: string; notes?: string | null; isActive?: boolean }): Promise<RouteGroup> {
    const res = await apiFetch('/api/route-groups', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al crear el grupo' }));
      throw new Error(err.error);
    }
    return this.parseJson<RouteGroup>(res);
  }

  async updateRouteGroup(id: number, data: { name: string; color?: string; notes?: string | null; isActive?: boolean }): Promise<RouteGroup> {
    const res = await apiFetch(`/api/route-groups/${id}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al actualizar el grupo' }));
      throw new Error(err.error);
    }
    return this.parseJson<RouteGroup>(res);
  }

  async deleteRouteGroup(id: number): Promise<{ ok: boolean }> {
    const res = await apiFetch(`/api/route-groups/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al eliminar el grupo' }));
      throw new Error(err.error);
    }
    return this.parseJson<{ ok: boolean }>(res);
  }

  async setRouteGroupMembers(
    id: number,
    members: Array<{ personId: number; isLeader?: boolean }>
  ): Promise<{ groupId: number; members: number }> {
    const res = await apiFetch(`/api/route-groups/${id}/members`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify({ members }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al guardar los integrantes' }));
      throw new Error(err.error);
    }
    return this.parseJson<{ groupId: number; members: number }>(res);
  }

  async getRouteRotations(weekStart?: string): Promise<RouteRotation[]> {
    const query = weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : '';
    const res = await apiFetch(`/api/route-rotations${query}`, { headers: this.getHeaders() });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al obtener la rotación' }));
      throw new Error(err.error);
    }
    return this.parseJson<RouteRotation[]>(res);
  }

  async saveRouteRotation(data: {
    routeId: number;
    groupId: number;
    weekStart: string;
    weekdays?: number[];
    startTime?: string;
    endTime?: string;
    requiredConductors?: number;
    notes?: string | null;
  }): Promise<RouteRotation> {
    const res = await apiFetch('/api/route-rotations', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al guardar la rotación' }));
      throw new Error(err.error);
    }
    return this.parseJson<RouteRotation>(res);
  }

  async deleteRouteRotation(id: number): Promise<{ ok: boolean }> {
    const res = await apiFetch(`/api/route-rotations/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al eliminar la rotación' }));
      throw new Error(err.error);
    }
    return this.parseJson<{ ok: boolean }>(res);
  }

  async rotateNextWeek(weekStart?: string): Promise<{ weekStart: string; created: number }> {
    const res = await apiFetch('/api/route-rotations/rotate', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ weekStart }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error al rotar la semana' }));
      throw new Error(err.error);
    }
    return this.parseJson<{ weekStart: string; created: number }>(res);
  }
}

export const api = new ApiService();
