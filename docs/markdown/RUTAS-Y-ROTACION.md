# Rutas, grupos y rotación de conductores

Módulo **Rutas & Rotación** (`rutas`): permite administrar los circuitos de la
asociación con su trazado real, repartir a los conductores en grupos y asignar
cada grupo a una ruta por semana.

## 1. Modelo de datos

| Tabla | Propósito |
| :--- | :--- |
| `routes` | Circuitos: código, nombre, sector, color, resolución, horario, cupo, coordenadas del trazado, geocerca y paraderos (JSONB). |
| `vehicles.route_id` | Ruta asignada a cada unidad (`ON DELETE SET NULL`). |
| `route_groups` | Grupos de conductores que rotan entre rutas. |
| `route_group_members` | Integrantes del grupo (`person_id`), con un líder opcional. |
| `route_rotations` | Asignación semanal: grupo → ruta, días, horario y conductores requeridos. |

El catálogo inicial (R-01 a R-04) se copia **una sola vez** al inicializar el
sistema desde `frontend/src/utils/vehicle-routes.ts`. Después de esa siembra,
la base de datos es la fuente de verdad: lo que se cree, edite o elimine en la
interfaz prevalece.

## 2. Rotación semanal

- Cada asignación pertenece a la **semana del lunes** (`week_start`, `YYYY-MM-DD`).
- Un grupo puede cubrir una ruta varios días (`weekdays`: 0 = domingo … 6 = sábado).
- El botón **«Rotar a la semana siguiente»** copia la semana actual y mueve cada
  grupo a la ruta contigua (round-robin), sin duplicar asignaciones existentes.
- La vista muestra qué rutas quedan **sin grupo** en la semana seleccionada.

## 3. Permisos

El módulo `rutas` usa la matriz RBAC habitual:

| Rol | Acceso |
| :--- | :--- |
| Admin, Gerente, Developer | Lectura y escritura (permisos completos). |
| Secretaría General | Lectura y escritura. |
| Registrador de Unidades | Lectura y escritura. |
| Tesorero, Fiscalizador | Solo lectura. |
| Operario de turno | Solo lectura: consulta su asignación semanal, pero no puede crear, editar ni asignar rutas. |

Todas las escrituras pasan por `requireModule('rutas', 'write')` en el servidor.

## 4. API

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| GET | `/api/routes` | Lista rutas con unidades y grupos de la semana actual. |
| POST | `/api/routes` | Crea una ruta. |
| PUT | `/api/routes/:id` | Actualiza una ruta. |
| DELETE | `/api/routes/:id` | Elimina una ruta (las unidades quedan sin ruta). |
| PUT | `/api/vehicles/:id/route` | Asigna o quita (`routeId: null`) la ruta de una unidad. |
| GET | `/api/route-groups` | Lista grupos con sus integrantes. |
| POST/PUT/DELETE | `/api/route-groups[/:id]` | CRUD de grupos. |
| PUT | `/api/route-groups/:id/members` | Reemplaza los integrantes del grupo. |
| GET | `/api/route-rotations?weekStart=YYYY-MM-DD` | Rotación de una semana. |
| POST | `/api/route-rotations` | Crea o actualiza una asignación semanal. |
| DELETE | `/api/route-rotations/:id` | Quita una asignación. |
| POST | `/api/route-rotations/rotate` | Genera la rotación de la semana siguiente. |

## 5. Interfaz

- **Rutas y paraderos**: tarjetas con datos operativos y editor con mapa
  Leaflet. Se hace clic en el mapa para añadir puntos al trazado o paraderos;
  la geocerca se pega como una coordenada `lat, lng` por línea.
- **Grupos de conductores**: alta/edición, selección de integrantes con buscador
  y designación de líder.
- **Rotación semanal**: navegación por semanas, tabla por ruta, alerta de rutas
  sin cobertura y rotación automática.
- En la ficha de la unidad, la pestaña de ruta usa las rutas persistidas y
  permite **«Asignar a la unidad»** cuando el rol tiene escritura.

## 6. PDF «Hoja de Ruta»

El nombre largo de la ruta se dibuja con `autoTable`, anchos de columna fijos y
`overflow: linebreak`. Los caracteres fuera de Latin-1 (`↔`, `→`, etc.) se
normalizan antes de imprimir para que no se corrompan ni desborden la celda.
Las observaciones legales usan `splitTextToSize` y las firmas se posicionan
debajo del texto, no en una coordenada fija.

## 7. Directorio WhatsApp

- Ya **no se inventan números**: sin teléfono real el contacto queda con
  `hasPhone: false` y las acciones de WhatsApp se deshabilitan.
- Los roles con escritura en `directorio-contacto` ven **«Agregar número»** (o
  el lápiz para corregir) y pueden dejar el campo vacío para inhabilitar el
  contacto.
- `PUT /api/contacts/:sourceType/:sourceId/phone` guarda el cambio en `users`
  o `persons` según corresponda, con registro de auditoría.
