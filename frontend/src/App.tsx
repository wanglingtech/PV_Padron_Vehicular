/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useCallback } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { ToastProvider, useToast } from './components/common/Toast.tsx';
import { UpdateProvider } from './context/UpdateContext.tsx';
import { ConnectionNotice } from './components/ConnectionNotice.tsx';
import { UpdateBanner } from './components/updates/UpdateBanner.tsx';
import { UpdateDialog } from './components/updates/UpdateDialog.tsx';
import { Navbar } from './components/layout/Navbar.tsx';
import { Sidebar, NavigationTab } from './components/layout/Sidebar.tsx';
import { BottomNav } from './components/layout/BottomNav.tsx';
// El modal de reportes arrastra jsPDF: se carga sólo al abrirlo.
const GlobalPdfExporterModal = React.lazy(() =>
  import('./components/common/GlobalPdfExporterModal.tsx').then((m) => ({
    default: m.GlobalPdfExporterModal,
  }))
);
import { DashboardView } from './views/DashboardView.tsx';
import { LoginView } from './views/LoginView.tsx';
import { PasswordResetView } from './views/PasswordResetView.tsx';
import { PortalHomeView } from './views/PortalHomeView.tsx';
import { api } from './api/client.ts';

// Vistas que arrastran librerías pesadas (ExcelJS, generación de archivos):
// se cargan cuando el usuario abre el módulo, no en el arranque.
const RoadSafetyCoursesView = React.lazy(() =>
  import('./views/RoadSafetyCoursesView.tsx').then((m) => ({ default: m.RoadSafetyCoursesView }))
);
const ImportExportView = React.lazy(() =>
  import('./views/ImportExportView.tsx').then((m) => ({ default: m.ImportExportView }))
);
const PadronView = React.lazy(() =>
  import('./views/PadronView.tsx').then((m) => ({ default: m.PadronView }))
);
const PersonsView = React.lazy(() =>
  import('./views/PersonsView.tsx').then((m) => ({ default: m.PersonsView }))
);
const ExpirationsView = React.lazy(() =>
  import('./views/ExpirationsView.tsx').then((m) => ({ default: m.ExpirationsView }))
);
const AuditHistoryView = React.lazy(() =>
  import('./views/AuditHistoryView.tsx').then((m) => ({ default: m.AuditHistoryView }))
);
const SettingsView = React.lazy(() =>
  import('./views/SettingsView.tsx').then((m) => ({ default: m.SettingsView }))
);

// El mapa (Leaflet), los formularios y los módulos administrativos tampoco
// forman parte del arranque: se descargan al abrir su pestaña.
const VehicleDetailView = React.lazy(() =>
  import('./views/VehicleDetailView.tsx').then((m) => ({ default: m.VehicleDetailView }))
);
const VehicleFormView = React.lazy(() =>
  import('./views/VehicleFormView.tsx').then((m) => ({ default: m.VehicleFormView }))
);
const OperatorPortalView = React.lazy(() =>
  import('./views/OperatorPortalView.tsx').then((m) => ({ default: m.OperatorPortalView }))
);
const UsersView = React.lazy(() =>
  import('./views/UsersView.tsx').then((m) => ({ default: m.UsersView }))
);
const PortalManagementView = React.lazy(() =>
  import('./views/PortalManagementView.tsx').then((m) => ({ default: m.PortalManagementView }))
);
const BackupMigrationView = React.lazy(() =>
  import('./views/BackupMigrationView.tsx').then((m) => ({ default: m.BackupMigrationView }))
);
const ContactsDirectoryView = React.lazy(() =>
  import('./views/ContactsDirectoryView.tsx').then((m) => ({ default: m.ContactsDirectoryView }))
);
const RoutesView = React.lazy(() =>
  import('./views/RoutesView.tsx').then((m) => ({ default: m.RoutesView }))
);

function CargandoVista() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
      <div className="h-9 w-9 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600 dark:border-slate-700" />
      <span className="sr-only">Cargando módulo…</span>
    </div>
  );
}

function AppContent() {
  const { currentUser, isLoggedIn, isAuthLoading, isOperator, hasModuleAccess } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavigationTab>('portal-inicio');
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [editingVehicleId, setEditingVehicleId] = useState<number | null>(null);
  const [isSidebarOpenMobile, setIsSidebarOpenMobile] = useState(false);
  const [urgentAlertsCount, setUrgentAlertsCount] = useState<number>(0);
  const [isGlobalPdfModalOpen, setIsGlobalPdfModalOpen] = useState(false);
  // Ruta actual del navegador: permite navegar entre login y restablecimiento
  // sin recargar la página.
  const [route, setRoute] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Redirigir a módulo permitido si el rol actual no tiene acceso al tab activo
  useEffect(() => {
    if (!hasModuleAccess(currentTab)) {
      const fallbackOrder: NavigationTab[] = [
        'portal-inicio',
        'dashboard',
        'padron',
        'operario-portal',
        'vencimientos',
        'personas',
        'curso-vial',
        'importar-exportar',
        'directorio-contacto',
        'historial',
        'gestion-portal',
        'backup-migracion',
        'usuarios',
        'configuracion',
        'nuevo',
      ];
      const nextTab = fallbackOrder.find((tab) => hasModuleAccess(tab));
      if (nextTab) setCurrentTab(nextTab);
    }
  }, [currentTab, hasModuleAccess]);

  // En producción, una pestaña inactiva no debe mantener Neon despierto.
  const canLoadAlerts = isLoggedIn && hasModuleAccess('dashboard');
  const loadAlertsCount = useCallback(async () => {
    if (!canLoadAlerts) return;
    try {
      const stats = await api.getDashboardStats();
      const count = (stats.expiredDocuments || 0) + (stats.upcomingDocuments || 0);
      setUrgentAlertsCount(count);
    } catch {
      // Ignorar errores silenciosos en background
    }
  }, [canLoadAlerts, currentUser?.uid]);

  useEffect(() => {
    if (!canLoadAlerts) {
      setUrgentAlertsCount(0);
      return;
    }
    loadAlertsCount();
    if (import.meta.env.PROD && import.meta.env.VITE_DEMO_MODE !== 'true') {
      let lastRefresh = Date.now();
      const onFocus = () => {
        if (Date.now() - lastRefresh < 60000 || !navigator.onLine) return;
        lastRefresh = Date.now();
        void loadAlertsCount();
      };
      window.addEventListener('focus', onFocus);
      return () => window.removeEventListener('focus', onFocus);
    }
    const interval = setInterval(loadAlertsCount, 45000);
    return () => clearInterval(interval);
  }, [canLoadAlerts, loadAlertsCount]);

  // Manejadores de navegación fluida
  const handleSelectTab = (tab: NavigationTab) => {
    setSelectedVehicleId(null);
    setEditingVehicleId(null);
    setCurrentTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewVehicleDetail = (id: number) => {
    setEditingVehicleId(null);
    setSelectedVehicleId(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditVehicle = (id: number) => {
    setSelectedVehicleId(null);
    setEditingVehicleId(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNewVehicle = () => {
    setSelectedVehicleId(null);
    setEditingVehicleId(null);
    setCurrentTab('nuevo');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleVehicleSaved = (savedId: number) => {
    loadAlertsCount();
    setEditingVehicleId(null);
    setSelectedVehicleId(savedId);
  };

  const handleVehicleDeleted = () => {
    loadAlertsCount();
    setSelectedVehicleId(null);
    setEditingVehicleId(null);
    setCurrentTab('padron');
  };

  // Mientras se restaura la cookie de sesión, evitar parpadeo del login.
  if (isAuthLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 text-slate-300">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-blue-500" />
          <p className="mt-4 text-xs font-medium">Verificando sesión...</p>
        </div>
      </div>
    );
  }

  // Si la URL trae un token de restablecimiento, se muestra esa pantalla
  // en lugar del login normal.
  const enRutaReset = route.startsWith('/restablecer-contrasena');

  if (enRutaReset) {
    return (
      <PasswordResetView
        onBack={() => {
          window.history.pushState({}, '', '/');
          setRoute('/');
        }}
      />
    );
  }

  // Si no ha iniciado sesión, mostrar la pantalla de Login institucional
  if (!isLoggedIn) {
    return (
      <LoginView
        onForgotPassword={() => {
          window.history.pushState({}, '', '/restablecer-contrasena');
          setRoute('/restablecer-contrasena');
        }}
      />
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased transition-colors duration-200">
      {/* Barra lateral de navegación (escritorio y drawer móvil) */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        isOpenMobile={isSidebarOpenMobile}
        onCloseMobile={() => setIsSidebarOpenMobile(false)}
        urgentCount={urgentAlertsCount}
      />

      {/* Contenedor principal con Navbar fijo y área de trabajo con scroll independiente */}
      <div className="flex min-w-0 flex-1 flex-col h-full overflow-hidden">
        {/* Barra superior de navegación */}
        {import.meta.env.VITE_DEMO_MODE === 'true' && <div className="bg-amber-200 text-center text-xs font-bold text-amber-950 p-2">MODO DEMO · DATOS FICTICIOS · Los cambios se reinician al recargar o cerrar sesión</div>}
        {currentUser?.pendingAssignment && <p role="status" className="bg-blue-50 text-blue-950 text-center text-sm p-3">
          Tu cuenta está pendiente de asignación. Solicita tu número de padrón a la administración.
        </p>}
        <Navbar
          onToggleSidebar={() => setIsSidebarOpenMobile(prev => !prev)}
          urgentAlertsCount={urgentAlertsCount}
          onNavigateToExpirations={() => handleSelectTab('vencimientos')}
          onOpenPdfModal={() => setIsGlobalPdfModalOpen(true)}
        />

        {/* Modal Global de Generación de Reportes PDF Oficiales */}
        {isGlobalPdfModalOpen && (
          <React.Suspense fallback={null}>
            <GlobalPdfExporterModal
              isOpen={isGlobalPdfModalOpen}
              onClose={() => setIsGlobalPdfModalOpen(false)}
              defaultModule={
                currentTab === 'padron'
                  ? 'padron'
                  : currentTab === 'personas'
                  ? 'personas'
                  : currentTab === 'vencimientos'
                  ? 'vencimientos'
                  : currentTab === 'curso-vial'
                  ? 'curso-vial'
                  : 'padron'
              }
            />
          </React.Suspense>
        )}

        {/* Área de trabajo de la vista activa (Único contenedor con scroll vertical de cada módulo) */}
        <main className="flex-1 overflow-y-auto px-3.5 pt-3.5 pb-28 sm:px-6 sm:pt-6 sm:pb-32 lg:px-8 lg:pt-8 lg:pb-8 max-w-full">
          <div className="mx-auto max-w-7xl w-full min-w-0">
            {/* Si se está editando un vehículo existente */}
            {editingVehicleId !== null ? (
              <React.Suspense fallback={<CargandoVista />}>
                <VehicleFormView
                  vehicleId={editingVehicleId}
                  onSaved={handleVehicleSaved}
                  onCancel={() => {
                    setEditingVehicleId(null);
                    if (selectedVehicleId) {
                      // Volver a la ficha que se estaba viendo
                    } else {
                      setCurrentTab('padron');
                    }
                  }}
                />
              </React.Suspense>
            ) : selectedVehicleId !== null ? (
              /* Si se está viendo la ficha detallada de un vehículo */
              <React.Suspense fallback={<CargandoVista />}>
                <VehicleDetailView
                  vehicleId={selectedVehicleId}
                  onBack={() => {
                    setSelectedVehicleId(null);
                    setCurrentTab('padron');
                  }}
                  onEdit={id => handleEditVehicle(id)}
                  onDeleted={handleVehicleDeleted}
                />
              </React.Suspense>
            ) : (
              /* Vistas por pestañas */
              <React.Suspense fallback={<CargandoVista />}>
              <>
                {currentTab === 'portal-inicio' && (
                  <PortalHomeView onNavigateToTab={handleSelectTab} />
                )}

                {currentTab === 'dashboard' && (
                  <DashboardView
                    onNavigateToPadron={() => handleSelectTab('padron')}
                    onNavigateToNewVehicle={handleNewVehicle}
                    onNavigateToExpirations={() => handleSelectTab('vencimientos')}
                    onNavigateToImport={() => handleSelectTab('importar-exportar')}
                    onViewVehicle={handleViewVehicleDetail}
                  />
                )}

                {currentTab === 'padron' && (
                  <PadronView
                    onViewDetail={handleViewVehicleDetail}
                    onEditVehicle={handleEditVehicle}
                    onNewVehicle={handleNewVehicle}
                    onGoToImport={() => handleSelectTab('importar-exportar')}
                  />
                )}

                {currentTab === 'personas' && (
                  <PersonsView onSelectVehicle={handleViewVehicleDetail} />
                )}

                {currentTab === 'curso-vial' && (
                  <RoadSafetyCoursesView />
                )}

                {currentTab === 'operario-portal' && (
                  <OperatorPortalView />
                )}

                {currentTab === 'nuevo' && (
                  <VehicleFormView
                    vehicleId={null}
                    onSaved={handleVehicleSaved}
                    onCancel={() => handleSelectTab('padron')}
                  />
                )}

                {currentTab === 'vencimientos' && (
                  <ExpirationsView
                    onViewVehicle={handleViewVehicleDetail}
                  />
                )}

                {currentTab === 'importar-exportar' && (
                  <ImportExportView
                    onImportCompleted={() => {
                      loadAlertsCount();
                      handleSelectTab('padron');
                    }}
                  />
                )}

                {currentTab === 'historial' && (
                  <AuditHistoryView />
                )}

                {currentTab === 'usuarios' && (
                  <UsersView />
                )}

                {currentTab === 'configuracion' && (
                  <SettingsView />
                )}

                {currentTab === 'gestion-portal' && (
                  <PortalManagementView
                    onPreviewPortal={() => handleSelectTab('portal-inicio')}
                  />
                )}

                {currentTab === 'backup-migracion' && (
                  <BackupMigrationView />
                )}

                {currentTab === 'directorio-contacto' && (
                  <ContactsDirectoryView />
                )}

                {currentTab === 'rutas' && (
                  <RoutesView />
                )}
              </>
              </React.Suspense>
            )}

            {/* Espaciador inferior para garantizar que en móviles/tablets ningún contenido o paginación quede obstruido por la barra inferior */}
            <div className="h-20 lg:hidden w-full shrink-0 pointer-events-none" aria-hidden="true" />
          </div>
        </main>

        {/* Barra de Navegación Inferior para Dispositivos Móviles */}
        <BottomNav
          currentTab={currentTab}
          onSelectTab={handleSelectTab}
          onToggleSidebar={() => setIsSidebarOpenMobile(prev => !prev)}
          urgentAlertsCount={urgentAlertsCount}
          isOperator={isOperator}
        />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          {/* Actualizaciones de escritorio (Tauri) y web/PWA: aviso discreto y
              confirmación explícita antes de descargar, instalar o recargar. */}
          <UpdateProvider>
            {import.meta.env.PROD && import.meta.env.VITE_DEMO_MODE !== 'true' && <ConnectionNotice />}
            <AppContent />
            <UpdateBanner />
            <UpdateDialog />
          </UpdateProvider>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
