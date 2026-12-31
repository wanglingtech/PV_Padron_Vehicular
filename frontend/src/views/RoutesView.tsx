import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LayerGroup, LeafletMouseEvent, Map as LeafletMap } from 'leaflet';
import {
  Compass,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  Users,
  CalendarDays,
  Route as RouteIcon,
  ChevronLeft,
  ChevronRight,
  Save,
  X,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  Navigation,
  ArrowRightLeft,
  Search,
  Star,
} from 'lucide-react';
import { api } from '../api/client.ts';
import type { Person } from '../types/index.ts';
import type {
  ManagedRoute,
  RouteGroup,
  RouteRotation,
  RouteStop,
} from '../utils/vehicle-routes.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../components/common/Toast.tsx';

/* ------------------------------ Utilidades -------------------------------- */

function getWeekStart(date = new Date()): string {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setUTCDate(copy.getUTCDate() + diff);
  return copy.toISOString().slice(0, 10);
}

function addWeeks(weekStart: string, weeks: number): string {
  const date = new Date(`${weekStart}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + weeks * 7);
  return date.toISOString().slice(0, 10);
}

function formatWeekRange(weekStart: string): string {
  const start = new Date(`${weekStart}T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  const fmt = (d: Date) =>
    d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `${fmt(start)} — ${fmt(end)}`;
}

const WEEKDAY_LABELS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

const STOP_TYPES: Array<{ value: RouteStop['type']; label: string }> = [
  { value: 'terminal_origen', label: 'Terminal de origen' },
  { value: 'checkpoint', label: 'Punto de control' },
  { value: 'paradero', label: 'Paradero' },
  { value: 'terminal_destino', label: 'Terminal de destino' },
];

interface RouteFormState {
  code: string;
  name: string;
  shortName: string;
  sector: string;
  color: string;
  badgeBg: string;
  resolution: string;
  description: string;
  distanceKm: number;
  avgDurationMinutes: number;
  frequencyMinutes: string;
  schedule: string;
  quotaUnits: number;
  isActive: boolean;
  coordinates: [number, number][];
  geofence: [number, number][];
  stops: RouteStop[];
}

function emptyRouteForm(): RouteFormState {
  return {
    code: '',
    name: '',
    shortName: '',
    sector: '',
    color: '#2563eb',
    badgeBg: '',
    resolution: '',
    description: '',
    distanceKm: 0,
    avgDurationMinutes: 0,
    frequencyMinutes: '',
    schedule: '',
    quotaUnits: 0,
    isActive: true,
    coordinates: [],
    geofence: [],
    stops: [],
  };
}

function routeToForm(route: ManagedRoute): RouteFormState {
  return {
    code: route.code,
    name: route.name,
    shortName: route.shortName,
    sector: route.sector,
    color: route.color,
    badgeBg: route.badgeBg,
    resolution: route.resolution,
    description: route.description,
    distanceKm: route.distanceKm,
    avgDurationMinutes: route.avgDurationMinutes,
    frequencyMinutes: route.frequencyMinutes,
    schedule: route.schedule,
    quotaUnits: route.quotaUnits,
    isActive: route.isActive,
    coordinates: route.coordinates || [],
    geofence: route.geofence || [],
    stops: route.stops || [],
  };
}

/* --------------------------- Selector en el mapa --------------------------- */

interface RouteMapPickerProps {
  coordinates: [number, number][];
  geofence: [number, number][];
  stops: RouteStop[];
  color: string;
  mode: 'route' | 'stop';
  onMapClick: (coordinate: [number, number]) => void;
}

type LeafletApi = typeof import('leaflet');

const RouteMapPicker: React.FC<RouteMapPickerProps> = ({
  coordinates,
  geofence,
  stops,
  color,
  mode,
  onMapClick,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const leafletRef = useRef<LeafletApi | null>(null);
  const clickRef = useRef(onMapClick);
  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [mapReadyTick, setMapReadyTick] = useState(0);

  clickRef.current = onMapClick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let cancelled = false;
    let map: LeafletMap | null = null;
    let sizeTimer: number | undefined;

    void (async () => {
      try {
        // Leaflet y su CSS (≈150 KB) solo se descargan al abrir el editor de rutas.
        const [leafletMod] = await Promise.all([
          import('leaflet'),
          import('leaflet/dist/leaflet.css'),
        ]);
        if (cancelled || !containerRef.current) return;

        const L = leafletMod.default as unknown as LeafletApi;
        leafletRef.current = L;
        map = L.map(containerRef.current, { center: [-12.0465, -77.0425], zoom: 14 });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap',
          maxZoom: 19,
        }).addTo(map);
        const layer = L.layerGroup().addTo(map);

        map.on('click', (event: LeafletMouseEvent) => {
          clickRef.current([event.latlng.lat, event.latlng.lng]);
        });

        mapRef.current = map;
        layerRef.current = layer;
        setMapStatus('ready');
        setMapReadyTick((tick) => tick + 1);

        // Ajusta el tamaño cuando el contenedor se hace visible.
        sizeTimer = window.setTimeout(() => map?.invalidateSize(), 60);
      } catch (error) {
        if (cancelled) return;
        console.error('No se pudo cargar el mapa de rutas:', error);
        setMapStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      if (sizeTimer !== undefined) window.clearTimeout(sizeTimer);
      map?.remove();
      mapRef.current = null;
      layerRef.current = null;
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    const L = leafletRef.current;
    if (!map || !layer || !L || mapReadyTick === 0) return;

    layer.clearLayers();

    if (geofence.length > 2) {
      L.polygon(geofence, {
        color,
        fillColor: color,
        fillOpacity: 0.1,
        weight: 2,
        dashArray: '6, 6',
      }).addTo(layer);
    }

    if (coordinates.length > 0) {
      L.polyline(coordinates, { color, weight: 5, opacity: 0.9 }).addTo(layer);
      coordinates.forEach((point, index) => {
        L.circleMarker(point, {
          radius: 5,
          color,
          fillColor: '#ffffff',
          fillOpacity: 1,
          weight: 2,
        })
          .bindTooltip(`Punto ${index + 1}`, { direction: 'top' })
          .addTo(layer);
      });
    }

    stops.forEach((stop) => {
      L.circleMarker(stop.coordinates, {
        radius: 6,
        color: '#0f172a',
        fillColor: '#f59e0b',
        fillOpacity: 1,
        weight: 2,
      })
        .bindTooltip(stop.name, { direction: 'top' })
        .addTo(layer);
    });

    const allPoints = [...coordinates, ...geofence, ...stops.map((s) => s.coordinates)];
    if (allPoints.length > 0) {
      map.fitBounds(L.latLngBounds(allPoints).pad(0.2), { animate: false });
    }
  }, [mapReadyTick, coordinates, geofence, stops, color]);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-bold ${
            mode === 'route'
              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
          }`}
        >
          {mode === 'route' ? <Navigation size={12} /> : <MapPin size={12} />}
          {mode === 'route' ? 'Clic para añadir al trazado' : 'Clic para añadir un paradero'}
        </span>
      </div>
      <div className="relative">
        <div
          ref={containerRef}
          className="h-64 w-full rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden z-0"
        />
        {mapStatus !== 'ready' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-slate-50/80 px-4 text-center text-xs font-semibold text-slate-500 dark:bg-slate-900/80 dark:text-slate-300">
            {mapStatus === 'loading'
              ? 'Cargando mapa…'
              : 'No se pudo cargar el mapa. Revisa tu conexión.'}
          </div>
        )}
      </div>
    </div>
  );
};

/* ------------------------------- Modal base -------------------------------- */

interface ModalProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}

const Modal: React.FC<ModalProps> = ({ title, subtitle, icon, onClose, children, footer, wide }) => (
  <div
    onClick={onClose}
    className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className={`my-6 w-full ${wide ? 'max-w-4xl' : 'max-w-2xl'} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 p-5">
        <div className="flex items-start gap-3">
          {icon && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300">
              {icon}
            </div>
          )}
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X size={18} />
        </button>
      </div>
      <div className="max-h-[70vh] overflow-y-auto p-5">{children}</div>
      {footer && (
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 p-4">
          {footer}
        </div>
      )}
    </div>
  </div>
);

/* ---------------------------------- Vista --------------------------------- */

export const RoutesView: React.FC = () => {
  const { canWrite, currentUser } = useAuth();
  const { showToast } = useToast();
  const canManage = canWrite('rutas');

  const [activeTab, setActiveTab] = useState<'routes' | 'groups' | 'rotation'>('routes');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [routes, setRoutes] = useState<ManagedRoute[]>([]);
  const [groups, setGroups] = useState<RouteGroup[]>([]);
  const [rotations, setRotations] = useState<RouteRotation[]>([]);
  const [persons, setPersons] = useState<Person[]>([]);

  const [weekStart, setWeekStart] = useState<string>(getWeekStart());

  // Editor de ruta
  const [routeForm, setRouteForm] = useState<RouteFormState | null>(null);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [pickerMode, setPickerMode] = useState<'route' | 'stop'>('route');

  // Editor de grupo
  const [groupForm, setGroupForm] = useState<{ name: string; color: string; notes: string; isActive: boolean } | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [membersGroup, setMembersGroup] = useState<RouteGroup | null>(null);
  const [memberIds, setMemberIds] = useState<number[]>([]);
  const [memberLeaderId, setMemberLeaderId] = useState<number | null>(null);
  const [memberSearch, setMemberSearch] = useState('');

  // Editor de rotación
  const [rotationForm, setRotationForm] = useState<{
    routeId: number | '';
    groupId: number | '';
    weekdays: number[];
    startTime: string;
    endTime: string;
    requiredConductors: number;
    notes: string;
  } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [routeList, groupList, personList] = await Promise.all([
        api.getRoutes(),
        api.getRouteGroups(),
        api.getPersons(),
      ]);
      setRoutes(routeList);
      setGroups(groupList);
      setPersons(personList);
    } catch (error: any) {
      showToast(error.message || 'No se pudieron cargar las rutas.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadRotations = useCallback(async () => {
    try {
      const list = await api.getRouteRotations(weekStart);
      setRotations(list);
    } catch (error: any) {
      showToast(error.message || 'No se pudo cargar la rotación.', 'error');
    }
  }, [weekStart, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadRotations();
  }, [loadRotations]);

  /* ------------------------------- Rutas ---------------------------------- */

  const openNewRoute = () => {
    setEditingRouteId(null);
    setRouteForm(emptyRouteForm());
    setPickerMode('route');
  };

  const openEditRoute = (route: ManagedRoute) => {
    setEditingRouteId(route.id);
    setRouteForm(routeToForm(route));
    setPickerMode('route');
  };

  const handleSaveRoute = async () => {
    if (!routeForm) return;
    if (!routeForm.code.trim() || !routeForm.name.trim() || !routeForm.shortName.trim()) {
      showToast('Completa el código, el nombre y el nombre corto de la ruta.', 'error');
      return;
    }
    if (routeForm.coordinates.length < 2) {
      showToast('Marca al menos dos puntos en el mapa para definir el trazado.', 'error');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        ...routeForm,
        code: routeForm.code.trim().toUpperCase(),
      };

      if (editingRouteId) {
        await api.updateRoute(editingRouteId, payload);
        showToast('Ruta actualizada correctamente.', 'success');
      } else {
        await api.createRoute(payload);
        showToast('Ruta creada correctamente.', 'success');
      }

      setRouteForm(null);
      setEditingRouteId(null);
      await loadAll();
      await loadRotations();
    } catch (error: any) {
      showToast(error.message || 'No se pudo guardar la ruta.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoute = async (route: ManagedRoute) => {
    if (!window.confirm(`¿Eliminar la ruta ${route.code} — ${route.shortName}? Las unidades asignadas quedarán sin ruta.`)) {
      return;
    }
    try {
      await api.deleteRoute(route.id);
      showToast('Ruta eliminada.', 'success');
      await loadAll();
      await loadRotations();
    } catch (error: any) {
      showToast(error.message || 'No se pudo eliminar la ruta.', 'error');
    }
  };

  const handleMapClick = (coordinate: [number, number]) => {
    setRouteForm((prev) => {
      if (!prev) return prev;
      if (pickerMode === 'stop') {
        const stop: RouteStop = {
          id: `stop-${Date.now()}`,
          name: 'Nuevo paradero',
          type: 'paradero',
          coordinates: coordinate,
          description: '',
          address: '',
        };
        return { ...prev, stops: [...prev.stops, stop] };
      }
      return { ...prev, coordinates: [...prev.coordinates, coordinate] };
    });
  };

  const updateStop = (index: number, patch: Partial<RouteStop>) => {
    setRouteForm((prev) => {
      if (!prev) return prev;
      const stops = prev.stops.map((s, i) => (i === index ? { ...s, ...patch } : s));
      return { ...prev, stops };
    });
  };

  const removeStop = (index: number) => {
    setRouteForm((prev) => {
      if (!prev) return prev;
      return { ...prev, stops: prev.stops.filter((_, i) => i !== index) };
    });
  };

  /* ------------------------------- Grupos --------------------------------- */

  const openNewGroup = () => {
    setEditingGroupId(null);
    setGroupForm({ name: '', color: '#0ea5e9', notes: '', isActive: true });
  };

  const openEditGroup = (group: RouteGroup) => {
    setEditingGroupId(group.id);
    setGroupForm({
      name: group.name,
      color: group.color,
      notes: group.notes || '',
      isActive: group.isActive,
    });
  };

  const handleSaveGroup = async () => {
    if (!groupForm) return;
    if (!groupForm.name.trim()) {
      showToast('Escribe un nombre para el grupo.', 'error');
      return;
    }
    try {
      setSaving(true);
      if (editingGroupId) {
        await api.updateRouteGroup(editingGroupId, {
          name: groupForm.name.trim(),
          color: groupForm.color,
          notes: groupForm.notes || null,
          isActive: groupForm.isActive,
        });
        showToast('Grupo actualizado.', 'success');
      } else {
        await api.createRouteGroup({
          name: groupForm.name.trim(),
          color: groupForm.color,
          notes: groupForm.notes || null,
          isActive: groupForm.isActive,
        });
        showToast('Grupo creado.', 'success');
      }
      setGroupForm(null);
      setEditingGroupId(null);
      await loadAll();
    } catch (error: any) {
      showToast(error.message || 'No se pudo guardar el grupo.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGroup = async (group: RouteGroup) => {
    if (!window.confirm(`¿Eliminar el grupo «${group.name}»? También se quitarán sus asignaciones de rotación.`)) {
      return;
    }
    try {
      await api.deleteRouteGroup(group.id);
      showToast('Grupo eliminado.', 'success');
      await loadAll();
      await loadRotations();
    } catch (error: any) {
      showToast(error.message || 'No se pudo eliminar el grupo.', 'error');
    }
  };

  const openMembers = (group: RouteGroup) => {
    setMembersGroup(group);
    setMemberIds(group.members.map((m) => m.personId));
    setMemberLeaderId(group.members.find((m) => m.isLeader)?.personId || null);
    setMemberSearch('');
  };

  const handleSaveMembers = async () => {
    if (!membersGroup) return;
    try {
      setSaving(true);
      await api.setRouteGroupMembers(
        membersGroup.id,
        memberIds.map((personId) => ({
          personId,
          isLeader: personId === memberLeaderId,
        }))
      );
      showToast('Integrantes guardados.', 'success');
      setMembersGroup(null);
      await loadAll();
      await loadRotations();
    } catch (error: any) {
      showToast(error.message || 'No se pudieron guardar los integrantes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ------------------------------ Rotación -------------------------------- */

  const openRotationForm = (routeId?: number, groupId?: number) => {
    setRotationForm({
      routeId: routeId ?? '',
      groupId: groupId ?? '',
      weekdays: [1, 2, 3, 4, 5, 6],
      startTime: '06:00',
      endTime: '22:00',
      requiredConductors: 0,
      notes: '',
    });
  };

  const handleSaveRotation = async () => {
    if (!rotationForm) return;
    if (!rotationForm.routeId || !rotationForm.groupId) {
      showToast('Selecciona una ruta y un grupo.', 'error');
      return;
    }
    if (rotationForm.weekdays.length === 0) {
      showToast('Selecciona al menos un día de la semana.', 'error');
      return;
    }
    try {
      setSaving(true);
      await api.saveRouteRotation({
        routeId: Number(rotationForm.routeId),
        groupId: Number(rotationForm.groupId),
        weekStart,
        weekdays: rotationForm.weekdays,
        startTime: rotationForm.startTime,
        endTime: rotationForm.endTime,
        requiredConductors: Number(rotationForm.requiredConductors) || 0,
        notes: rotationForm.notes || null,
      });
      showToast('Rotación guardada.', 'success');
      setRotationForm(null);
      await loadRotations();
      await loadAll();
    } catch (error: any) {
      showToast(error.message || 'No se pudo guardar la rotación.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRotation = async (rotation: RouteRotation) => {
    if (!window.confirm(`¿Quitar a «${rotation.groupName}» de la ruta ${rotation.routeCode} en esta semana?`)) {
      return;
    }
    try {
      await api.deleteRouteRotation(rotation.id);
      showToast('Asignación eliminada.', 'success');
      await loadRotations();
      await loadAll();
    } catch (error: any) {
      showToast(error.message || 'No se pudo eliminar la asignación.', 'error');
    }
  };

  const handleRotateNextWeek = async () => {
    if (!window.confirm('Se copiará la rotación de esta semana a la siguiente, moviendo cada grupo a la ruta contigua. ¿Continuar?')) {
      return;
    }
    try {
      setSaving(true);
      const result = await api.rotateNextWeek(weekStart);
      showToast(`Rotación generada para la semana del ${result.weekStart} (${result.created} asignaciones).`, 'success');
      setWeekStart(result.weekStart);
    } catch (error: any) {
      showToast(error.message || 'No se pudo rotar la semana.', 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ------------------------------ Derivados ------------------------------- */

  const rotationsByRoute = useMemo(() => {
    const map = new Map<number, RouteRotation[]>();
    for (const rotation of rotations) {
      const list = map.get(rotation.routeId) || [];
      list.push(rotation);
      map.set(rotation.routeId, list);
    }
    return map;
  }, [rotations]);

  const uncoveredRoutes = routes.filter(
    (route) => route.isActive && !(rotationsByRoute.get(Number(route.id)) || []).length
  );

  // Grupos a los que pertenece el usuario conectado (consulta personal).
  const myGroups = useMemo(() => {
    if (!currentUser) return [];
    const name = currentUser.name.trim().toLowerCase();
    return groups.filter((group) =>
      group.members.some((member) => member.fullName.trim().toLowerCase() === name)
    );
  }, [groups, currentUser]);

  const myAssignments = useMemo(() => {
    const ids = new Set(myGroups.map((group) => group.id));
    return rotations.filter((rotation) => ids.has(rotation.groupId));
  }, [myGroups, rotations]);

  const filteredPersons = useMemo(() => {
    const query = memberSearch.trim().toLowerCase();
    if (!query) return persons;
    return persons.filter(
      (p) =>
        p.fullName.toLowerCase().includes(query) ||
        p.dni.toLowerCase().includes(query)
    );
  }, [persons, memberSearch]);

  /* -------------------------------- Render -------------------------------- */

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12">
        <Loader2 size={30} className="animate-spin text-blue-600 mb-2" />
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Cargando rutas y grupos de conductores...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-700 text-white shadow-md shadow-blue-600/20">
            <Compass size={26} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Rutas & Rotación de Conductores
              </h1>
              <span className="rounded-full bg-blue-100 dark:bg-blue-950/70 px-2.5 py-0.5 text-xs font-bold text-blue-800 dark:text-blue-300">
                {routes.length} rutas • {groups.length} grupos
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Trazados reales, paraderos autorizados y grupos que cubren cada línea por semana
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              loadAll();
              loadRotations();
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <RefreshCw size={14} />
            <span>Actualizar</span>
          </button>
          {canManage && activeTab === 'routes' && (
            <button
              onClick={openNewRoute}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 px-3.5 py-2 text-xs font-bold text-white shadow-md"
            >
              <Plus size={15} />
              <span>Nueva ruta</span>
            </button>
          )}
          {canManage && activeTab === 'groups' && (
            <button
              onClick={openNewGroup}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 px-3.5 py-2 text-xs font-bold text-white shadow-md"
            >
              <Plus size={15} />
              <span>Nuevo grupo</span>
            </button>
          )}
          {canManage && activeTab === 'rotation' && (
            <button
              onClick={() => openRotationForm()}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 px-3.5 py-2 text-xs font-bold text-white shadow-md"
            >
              <Plus size={15} />
              <span>Asignar grupo</span>
            </button>
          )}
        </div>
      </div>

      {/* Pestañas */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'routes' as const, label: 'Rutas y paraderos', icon: RouteIcon },
          { id: 'groups' as const, label: 'Grupos de conductores', icon: Users },
          { id: 'rotation' as const, label: 'Rotación semanal', icon: CalendarDays },
        ].map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                selected
                  ? 'bg-blue-700 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {myAssignments.length > 0 && (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-900 dark:text-blue-200">
            <CheckCircle2 size={15} />
            <span>Tu asignación en la semana del {formatWeekRange(weekStart)}</span>
          </div>
          {myAssignments.map((assignment) => (
            <div
              key={assignment.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-blue-800 dark:text-blue-300"
            >
              <span className="inline-flex items-center gap-1 font-bold">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: assignment.groupColor }}
                />
                {assignment.groupName}
              </span>
              <span>
                Ruta <strong>{assignment.routeCode}</strong> — {assignment.routeName}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock size={11} />
                {assignment.weekdays.map((d) => WEEKDAY_LABELS[d]).join(' · ')} ·{' '}
                {assignment.startTime}–{assignment.endTime}
              </span>
            </div>
          ))}
        </div>
      )}

      {!canManage && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <p>
            Tu rol puede consultar rutas y rotaciones, pero no crear, editar ni asignar.
            Solicita el permiso de escritura del módulo a un administrador.
          </p>
        </div>
      )}

      {/* ------------------------------ RUTAS ------------------------------ */}
      {activeTab === 'routes' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {routes.length === 0 ? (
            <div className="lg:col-span-2 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-slate-500">
              No hay rutas registradas. {canManage && 'Crea la primera con «Nueva ruta».'}
            </div>
          ) : (
            routes.map((route) => {
              const routeGroups = rotationsByRoute.get(Number(route.id)) || [];
              return (
                <div
                  key={route.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                        style={{ backgroundColor: route.color }}
                      >
                        <Compass size={22} />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-md px-2 py-0.5 text-[10px] font-black text-white"
                            style={{ backgroundColor: route.color }}
                          >
                            {route.code}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {route.shortName}
                          </h3>
                          {!route.isActive && (
                            <span className="rounded-full bg-slate-200 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                              INACTIVA
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{route.name}</p>
                      </div>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEditRoute(route)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700"
                          title="Editar ruta"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => handleDeleteRoute(route)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600"
                          title="Eliminar ruta"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{route.sector}</p>

                  <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                      <span className="block text-slate-500 dark:text-slate-400">Distancia</span>
                      <strong className="text-slate-800 dark:text-slate-100">{route.distanceKm} km</strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                      <span className="block text-slate-500 dark:text-slate-400">Ciclo</span>
                      <strong className="text-slate-800 dark:text-slate-100">{route.avgDurationMinutes} min</strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                      <span className="block text-slate-500 dark:text-slate-400">Unidades</span>
                      <strong className="text-slate-800 dark:text-slate-100">{route.assignedVehicles}</strong>
                    </div>
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2">
                      <span className="block text-slate-500 dark:text-slate-400">Paraderos</span>
                      <strong className="text-slate-800 dark:text-slate-100">{route.stops.length}</strong>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Grupos asignados esta semana
                    </span>
                    {routeGroups.length === 0 ? (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold">
                        Sin grupo asignado.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {routeGroups.map((rotation) => (
                          <span
                            key={rotation.id}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-white"
                            style={{ backgroundColor: rotation.groupColor }}
                          >
                            <Users size={11} />
                            {rotation.groupName} · {rotation.memberCount}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ------------------------------ GRUPOS ----------------------------- */}
      {activeTab === 'groups' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-slate-500">
              No hay grupos. Crea grupos para repartir a los conductores entre las rutas.
            </div>
          ) : (
            groups.map((group) => (
              <div
                key={group.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-9 w-9 rounded-xl flex items-center justify-center text-white"
                      style={{ backgroundColor: group.color }}
                    >
                      <Users size={18} />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{group.name}</h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {group.members.length} integrante(s)
                      </p>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openMembers(group)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700"
                        title="Gestionar integrantes"
                      >
                        <Users size={15} />
                      </button>
                      <button
                        onClick={() => openEditGroup(group)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700"
                        title="Editar grupo"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        onClick={() => handleDeleteGroup(group)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600"
                        title="Eliminar grupo"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>

                {group.notes && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">{group.notes}</p>
                )}

                <div className="space-y-1">
                  {group.members.length === 0 ? (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      Sin integrantes. {canManage && 'Agrégalos con el botón de integrantes.'}
                    </p>
                  ) : (
                    group.members.slice(0, 6).map((member) => (
                      <div
                        key={member.personId}
                        className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2 py-1 text-[11px]"
                      >
                        <span className="flex items-center gap-1 text-slate-700 dark:text-slate-200">
                          {member.isLeader && <Star size={11} className="text-amber-500" />}
                          {member.fullName}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">{member.dni}</span>
                      </div>
                    ))
                  )}
                  {group.members.length > 6 && (
                    <p className="text-[10px] text-slate-500">y {group.members.length - 6} más...</p>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ----------------------------- ROTACIÓN ---------------------------- */}
      {activeTab === 'rotation' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setWeekStart((w) => addWeeks(w, -1))}
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Semana anterior"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="text-center">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Semana del lunes
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{formatWeekRange(weekStart)}</p>
              </div>
              <button
                onClick={() => setWeekStart((w) => addWeeks(w, 1))}
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Semana siguiente"
              >
                <ChevronRight size={16} />
              </button>
              <button
                onClick={() => setWeekStart(getWeekStart())}
                className="ml-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Hoy
              </button>
            </div>

            {canManage && (
              <button
                onClick={handleRotateNextWeek}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-3.5 py-2 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 disabled:opacity-60"
              >
                <ArrowRightLeft size={15} />
                Rotar a la semana siguiente
              </button>
            )}
          </div>

          {uncoveredRoutes.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <p>
                Rutas sin grupo esta semana: <strong>{uncoveredRoutes.map((r) => r.code).join(', ')}</strong>.
              </p>
            </div>
          )}

          <div className="space-y-3">
            {routes.filter((r) => r.isActive).map((route) => {
              const list = rotationsByRoute.get(Number(route.id)) || [];
              return (
                <div
                  key={route.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-md px-2 py-0.5 text-[10px] font-black text-white"
                        style={{ backgroundColor: route.color }}
                      >
                        {route.code}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{route.shortName}</h3>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {list.reduce((acc, r) => acc + r.memberCount, 0)} conductores
                      </span>
                    </div>
                    {canManage && (
                      <button
                        onClick={() => openRotationForm(Number(route.id))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Plus size={13} />
                        Asignar grupo
                      </button>
                    )}
                  </div>

                  {list.length === 0 ? (
                    <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                      Ningún grupo cubre esta ruta en la semana seleccionada.
                    </p>
                  ) : (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                            <th className="py-2 pr-3">Grupo</th>
                            <th className="py-2 pr-3">Días</th>
                            <th className="py-2 pr-3">Horario</th>
                            <th className="py-2 pr-3">Conductores</th>
                            <th className="py-2 pr-3">Notas</th>
                            {canManage && <th className="py-2 text-right">Acción</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {list.map((rotation) => (
                            <tr key={rotation.id}>
                              <td className="py-2 pr-3">
                                <span className="inline-flex items-center gap-1 font-bold text-slate-800 dark:text-slate-100">
                                  <span
                                    className="h-2.5 w-2.5 rounded-full"
                                    style={{ backgroundColor: rotation.groupColor }}
                                  />
                                  {rotation.groupName}
                                </span>
                              </td>
                              <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                                {rotation.weekdays.map((d) => WEEKDAY_LABELS[d]).join(' · ')}
                              </td>
                              <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-300">
                                {rotation.startTime} – {rotation.endTime}
                              </td>
                              <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                                {rotation.memberCount}
                                {rotation.requiredConductors > 0 && ` / ${rotation.requiredConductors}`}
                              </td>
                              <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">
                                {rotation.notes || '—'}
                              </td>
                              {canManage && (
                                <td className="py-2 text-right">
                                  <button
                                    onClick={() => handleDeleteRotation(rotation)}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600"
                                    title="Quitar asignación"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* --------------------------- MODAL: RUTA --------------------------- */}
      {routeForm && (
        <Modal
          wide
          title={editingRouteId ? 'Editar ruta' : 'Nueva ruta'}
          subtitle="Define el trazado real haciendo clic en el mapa y completa los datos operativos."
          icon={<RouteIcon size={20} />}
          onClose={() => !saving && setRouteForm(null)}
          footer={
            <>
              <button
                onClick={() => setRouteForm(null)}
                disabled={saving}
                className="rounded-xl px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveRoute}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 px-4 py-2 text-xs font-bold text-white shadow-md"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Guardar ruta
              </button>
            </>
          }
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Código">
                <input
                  value={routeForm.code}
                  onChange={(e) => setRouteForm({ ...routeForm, code: e.target.value })}
                  placeholder="R-05"
                  className={inputClass}
                />
              </Field>
              <Field label="Nombre corto" className="sm:col-span-2">
                <input
                  value={routeForm.shortName}
                  onChange={(e) => setRouteForm({ ...routeForm, shortName: e.target.value })}
                  placeholder="Ruta Hospital / Universitaria"
                  className={inputClass}
                />
              </Field>
              <Field label="Nombre completo" className="sm:col-span-3">
                <input
                  value={routeForm.name}
                  onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })}
                  placeholder="Circuito Norte: Terminal El Roble - Hospital Regional - Campus Universitario"
                  className={inputClass}
                />
              </Field>
              <Field label="Sector jurisdiccional" className="sm:col-span-2">
                <input
                  value={routeForm.sector}
                  onChange={(e) => setRouteForm({ ...routeForm, sector: e.target.value })}
                  placeholder="Sector 2 - Eje Asistencial y Educativo Norte"
                  className={inputClass}
                />
              </Field>
              <Field label="Color">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={routeForm.color}
                    onChange={(e) => setRouteForm({ ...routeForm, color: e.target.value })}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300 dark:border-slate-700 bg-white"
                  />
                  <input
                    value={routeForm.color}
                    onChange={(e) => setRouteForm({ ...routeForm, color: e.target.value })}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </Field>
              <Field label="Resolución autorizatoria" className="sm:col-span-2">
                <input
                  value={routeForm.resolution}
                  onChange={(e) => setRouteForm({ ...routeForm, resolution: e.target.value })}
                  placeholder="R.D. N° 045-2024-MTC/GTT"
                  className={inputClass}
                />
              </Field>
              <Field label="Horario oficial">
                <input
                  value={routeForm.schedule}
                  onChange={(e) => setRouteForm({ ...routeForm, schedule: e.target.value })}
                  placeholder="06:00 a 22:00 hrs"
                  className={inputClass}
                />
              </Field>
              <Field label="Distancia (km)">
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={routeForm.distanceKm}
                  onChange={(e) => setRouteForm({ ...routeForm, distanceKm: Number(e.target.value) })}
                  className={inputClass}
                />
              </Field>
              <Field label="Duración del ciclo (min)">
                <input
                  type="number"
                  min={0}
                  value={routeForm.avgDurationMinutes}
                  onChange={(e) =>
                    setRouteForm({ ...routeForm, avgDurationMinutes: Number(e.target.value) })
                  }
                  className={inputClass}
                />
              </Field>
              <Field label="Frecuencia">
                <input
                  value={routeForm.frequencyMinutes}
                  onChange={(e) => setRouteForm({ ...routeForm, frequencyMinutes: e.target.value })}
                  placeholder="4 - 6 min"
                  className={inputClass}
                />
              </Field>
              <Field label="Cupo de unidades">
                <input
                  type="number"
                  min={0}
                  value={routeForm.quotaUnits}
                  onChange={(e) => setRouteForm({ ...routeForm, quotaUnits: Number(e.target.value) })}
                  className={inputClass}
                />
              </Field>
              <Field label="Estado">
                <select
                  value={routeForm.isActive ? '1' : '0'}
                  onChange={(e) => setRouteForm({ ...routeForm, isActive: e.target.value === '1' })}
                  className={inputClass}
                >
                  <option value="1">Activa</option>
                  <option value="0">Inactiva</option>
                </select>
              </Field>
              <Field label="Descripción" className="sm:col-span-3">
                <textarea
                  rows={2}
                  value={routeForm.description}
                  onChange={(e) => setRouteForm({ ...routeForm, description: e.target.value })}
                  className={inputClass}
                />
              </Field>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Modo del mapa:</span>
              <button
                type="button"
                onClick={() => setPickerMode('route')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                  pickerMode === 'route'
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Navigation size={12} /> Trazado
              </button>
              <button
                type="button"
                onClick={() => setPickerMode('stop')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                  pickerMode === 'stop'
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <MapPin size={12} /> Paradero
              </button>
              <button
                type="button"
                onClick={() => setRouteForm({ ...routeForm, coordinates: [], geofence: [], stops: [] })}
                className="ml-auto text-[11px] font-semibold text-rose-600 hover:underline"
              >
                Limpiar mapa
              </button>
            </div>

            <RouteMapPicker
              coordinates={routeForm.coordinates}
              geofence={routeForm.geofence}
              stops={routeForm.stops}
              color={routeForm.color}
              mode={pickerMode}
              onMapClick={handleMapClick}
            />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Trazado ({routeForm.coordinates.length} puntos)
                  </h4>
                  {routeForm.coordinates.length > 0 && (
                    <button
                      onClick={() => setRouteForm({ ...routeForm, coordinates: [] })}
                      className="text-[10px] font-semibold text-rose-600 hover:underline"
                    >
                      Quitar último
                    </button>
                  )}
                </div>
                <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 p-2 space-y-1">
                  {routeForm.coordinates.length === 0 ? (
                    <p className="text-[11px] text-slate-500">Haz clic en el mapa para marcar el recorrido.</p>
                  ) : (
                    routeForm.coordinates.map((point, index) => (
                      <div key={index} className="flex items-center justify-between text-[10px] font-mono">
                        <span>
                          {index + 1}. {point[0].toFixed(5)}, {point[1].toFixed(5)}
                        </span>
                        <button
                          onClick={() =>
                            setRouteForm({
                              ...routeForm,
                              coordinates: routeForm.coordinates.filter((_, i) => i !== index),
                            })
                          }
                          className="text-rose-600"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">Geocerca (opcional)</h4>
                <textarea
                  rows={4}
                  value={routeForm.geofence.map((p) => `${p[0]}, ${p[1]}`).join('\n')}
                  onChange={(e) => {
                    const geofence = e.target.value
                      .split('\n')
                      .map((line) => line.trim())
                      .filter(Boolean)
                      .map((line) => line.split(',').map((n) => Number(n.trim())))
                      .filter((pair) => pair.length === 2 && pair.every((n) => Number.isFinite(n)))
                      .map((pair) => [pair[0], pair[1]] as [number, number]);
                    setRouteForm({ ...routeForm, geofence });
                  }}
                  placeholder={'Una coordenada por línea:\n-12.0430, -77.0460\n-12.0450, -77.0370'}
                  className={`${inputClass} font-mono text-[11px]`}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Paraderos y puntos de control ({routeForm.stops.length})
                </h4>
                <button
                  onClick={() =>
                    setRouteForm({
                      ...routeForm,
                      stops: [
                        ...routeForm.stops,
                        {
                          id: `stop-${Date.now()}`,
                          name: 'Nuevo paradero',
                          type: 'paradero',
                          coordinates: routeForm.coordinates[0] || [-12.0465, -77.0425],
                          description: '',
                          address: '',
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300"
                >
                  <Plus size={12} /> Agregar
                </button>
              </div>

              {routeForm.stops.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Sin paraderos. Usa el modo «Paradero» y haz clic en el mapa.
                </p>
              ) : (
                <div className="space-y-2">
                  {routeForm.stops.map((stop, index) => (
                    <div
                      key={stop.id || index}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 space-y-2"
                    >
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                        <input
                          value={stop.name}
                          onChange={(e) => updateStop(index, { name: e.target.value })}
                          placeholder="Nombre del paradero"
                          className={`${inputClass} sm:col-span-2`}
                        />
                        <select
                          value={stop.type}
                          onChange={(e) => updateStop(index, { type: e.target.value as RouteStop['type'] })}
                          className={inputClass}
                        >
                          {STOP_TYPES.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.00001"
                            value={stop.coordinates[0]}
                            onChange={(e) =>
                              updateStop(index, {
                                coordinates: [Number(e.target.value), stop.coordinates[1]],
                              })
                            }
                            className={`${inputClass} font-mono text-[10px]`}
                            title="Latitud"
                          />
                          <input
                            type="number"
                            step="0.00001"
                            value={stop.coordinates[1]}
                            onChange={(e) =>
                              updateStop(index, {
                                coordinates: [stop.coordinates[0], Number(e.target.value)],
                              })
                            }
                            className={`${inputClass} font-mono text-[10px]`}
                            title="Longitud"
                          />
                          <button
                            onClick={() => removeStop(index)}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          value={stop.address}
                          onChange={(e) => updateStop(index, { address: e.target.value })}
                          placeholder="Dirección de embarque"
                          className={inputClass}
                        />
                        <input
                          value={stop.description}
                          onChange={(e) => updateStop(index, { description: e.target.value })}
                          placeholder="Observación operativa"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* --------------------------- MODAL: GRUPO -------------------------- */}
      {groupForm && (
        <Modal
          title={editingGroupId ? 'Editar grupo' : 'Nuevo grupo'}
          subtitle="Los grupos rotan entre las rutas para repartir a los conductores."
          icon={<Users size={20} />}
          onClose={() => !saving && setGroupForm(null)}
          footer={
            <>
              <button
                onClick={() => setGroupForm(null)}
                disabled={saving}
                className="rounded-xl px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveGroup}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 px-4 py-2 text-xs font-bold text-white shadow-md"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Guardar grupo
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Nombre del grupo">
              <input
                value={groupForm.name}
                onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                placeholder="Grupo A - Turno mañana"
                className={inputClass}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Color">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={groupForm.color}
                    onChange={(e) => setGroupForm({ ...groupForm, color: e.target.value })}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300 dark:border-slate-700 bg-white"
                  />
                  <input
                    value={groupForm.color}
                    onChange={(e) => setGroupForm({ ...groupForm, color: e.target.value })}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </Field>
              <Field label="Estado">
                <select
                  value={groupForm.isActive ? '1' : '0'}
                  onChange={(e) => setGroupForm({ ...groupForm, isActive: e.target.value === '1' })}
                  className={inputClass}
                >
                  <option value="1">Activo</option>
                  <option value="0">Inactivo</option>
                </select>
              </Field>
            </div>
            <Field label="Notas">
              <textarea
                rows={2}
                value={groupForm.notes}
                onChange={(e) => setGroupForm({ ...groupForm, notes: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
        </Modal>
      )}

      {/* ------------------------ MODAL: INTEGRANTES ----------------------- */}
      {membersGroup && (
        <Modal
          title={`Integrantes de ${membersGroup.name}`}
          subtitle="Marca a los conductores que pertenecen al grupo. Puedes designar un líder."
          icon={<Users size={20} />}
          onClose={() => !saving && setMembersGroup(null)}
          footer={
            <>
              <span className="mr-auto text-[11px] text-slate-500 dark:text-slate-400">
                {memberIds.length} seleccionado(s)
              </span>
              <button
                onClick={() => setMembersGroup(null)}
                disabled={saving}
                className="rounded-xl px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveMembers}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 px-4 py-2 text-xs font-bold text-white shadow-md"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Guardar integrantes
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Buscar por nombre o DNI..."
                className={`${inputClass} pl-9`}
              />
            </div>

            <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPersons.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">No se encontraron personas.</p>
              ) : (
                filteredPersons.map((person) => {
                  const selected = memberIds.includes(person.id);
                  const isLeader = memberLeaderId === person.id;
                  return (
                    <div
                      key={person.id}
                      className={`flex items-center gap-3 px-3 py-2 ${
                        selected ? 'bg-blue-50 dark:bg-blue-950/40' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(e) => {
                          setMemberIds((prev) =>
                            e.target.checked ? [...prev, person.id] : prev.filter((id) => id !== person.id)
                          );
                          if (!e.target.checked && isLeader) setMemberLeaderId(null);
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {person.fullName}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          DNI {person.dni}
                          {person.drivenCount > 0 ? ' • Conductor' : ''}
                        </p>
                      </div>
                      {selected && (
                        <button
                          type="button"
                          onClick={() => setMemberLeaderId(isLeader ? null : person.id)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
                            isLeader
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                          title="Designar como líder del grupo"
                        >
                          <Star size={11} />
                          {isLeader ? 'Líder' : 'Líder'}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* ------------------------- MODAL: ROTACIÓN ------------------------- */}
      {rotationForm && (
        <Modal
          title="Asignar grupo a una ruta"
          subtitle={`Semana del ${formatWeekRange(weekStart)}`}
          icon={<CalendarDays size={20} />}
          onClose={() => !saving && setRotationForm(null)}
          footer={
            <>
              <button
                onClick={() => setRotationForm(null)}
                disabled={saving}
                className="rounded-xl px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveRotation}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 px-4 py-2 text-xs font-bold text-white shadow-md"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Guardar asignación
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Ruta">
                <select
                  value={rotationForm.routeId}
                  onChange={(e) =>
                    setRotationForm({ ...rotationForm, routeId: e.target.value ? Number(e.target.value) : '' })
                  }
                  className={inputClass}
                >
                  <option value="">Selecciona una ruta</option>
                  {routes
                    .filter((r) => r.isActive)
                    .map((route) => (
                      <option key={route.id} value={route.id}>
                        {route.code} — {route.shortName}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Grupo">
                <select
                  value={rotationForm.groupId}
                  onChange={(e) =>
                    setRotationForm({ ...rotationForm, groupId: e.target.value ? Number(e.target.value) : '' })
                  }
                  className={inputClass}
                >
                  <option value="">Selecciona un grupo</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name} ({group.members.length})
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Hora de inicio">
                <input
                  type="time"
                  value={rotationForm.startTime}
                  onChange={(e) => setRotationForm({ ...rotationForm, startTime: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Hora de fin">
                <input
                  type="time"
                  value={rotationForm.endTime}
                  onChange={(e) => setRotationForm({ ...rotationForm, endTime: e.target.value })}
                  className={inputClass}
                />
              </Field>
            </div>

            <Field label="Días de cobertura">
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((label, day) => {
                  const selected = rotationForm.weekdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() =>
                        setRotationForm({
                          ...rotationForm,
                          weekdays: selected
                            ? rotationForm.weekdays.filter((d) => d !== day)
                            : [...rotationForm.weekdays, day],
                        })
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                        selected
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label="Conductores requeridos (opcional)">
              <input
                type="number"
                min={0}
                value={rotationForm.requiredConductors}
                onChange={(e) =>
                  setRotationForm({ ...rotationForm, requiredConductors: Number(e.target.value) })
                }
                className={inputClass}
              />
            </Field>

            <Field label="Notas">
              <textarea
                rows={2}
                value={rotationForm.notes}
                onChange={(e) => setRotationForm({ ...rotationForm, notes: e.target.value })}
                className={inputClass}
              />
            </Field>

            {groups.length === 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                Aún no hay grupos. Crea uno en la pestaña «Grupos de conductores».
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

/* ---------------------------- Campos y estilos ----------------------------- */

const inputClass =
  'w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none';

const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({
  label,
  children,
  className,
}) => (
  <div className={className}>
    <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300">{label}</label>
    {children}
  </div>
);

export default RoutesView;
