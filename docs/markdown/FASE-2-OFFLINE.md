# Fase 2 — Offline y SQLite

Estado: **base completada e instaladores generados**. La caché, la cola automática,
los conflictos, el esquema SQLite y la PWA instalable (`manifest.webmanifest` +
`dist/sw.js` generado en el build) están implementados; los instaladores NSIS y
MSI se crearon correctamente; el actualizador firmado está en el repositorio
(ver `FASE-3-ESCRITORIO.md` §5). Falta probar en equipo destino, validar el
offline de adjuntos y la firma de código.

---

### Adjuntos del Portal del Operario

Si se pierde la red después de abrir una ficha, se puede capturar una imagen
y pulsar **Guardar adjunto**. La vista conserva una foto pendiente en memoria
y vuelve a enviarla al recuperar conexión. Mantén abierta la previsualización:
al descartarla, cambiar de unidad, cerrar sesión o recargar se pierde esa foto.
El reintento conserva `clientOperationId`; el servidor rechaza con 409 el envío
si `expectedVehicleId` ya no coincide con la unidad autorizada. No se guardan
copias de DNI ni licencias en la caché pública de la PWA.

## 1. Para qué sirve esta fase

El sistema actual es una aplicación web: sin internet no hay forma de consultar
el padrón ni de registrar una unidad. En una oficina de transporte eso es un
problema real (cortes de red, inspecciones en campo, sedes sin enlace).

La Fase 2 busca lo siguiente:

1. **Leer sin conexión**: los datos consultados quedan guardados en el
   dispositivo.
2. **Escribir sin conexión**: los cambios de vehículos, personas y curso vial se
   guardan en una cola local y se envían al servidor cuando vuelve la red.
3. **Empaquetar** la misma interfaz como aplicación instalable de escritorio
   (`.exe`) y de móvil (`.apk`).

La regla que ordena todo: **PostgreSQL sigue siendo la fuente de verdad**. Lo
local es una copia de trabajo con una cola de cambios, nunca un segundo cerebro.

---

## 2. Arquitectura

```mermaid
flowchart TD
    UI["Vistas React<br/>(PadronView, PersonsView, ...)"]

    subgraph Repo["Capa Repository (frontend/src/repository)"]
        R["getRepository()"]
        W["WebRepository"]
        L["LocalRepository"]
        C["Caché<br/>(IndexedDB)"]
        O["Outbox<br/>(IndexedDB)"]
    end

    API["API REST<br/>Express"]
    PG[("PostgreSQL")]
    LS[("Almacenamiento local")]

    UI --> R
    R -->|navegador| W
    R -->|"app empaquetada<br/>o ?offline=1"| L
    W --> API
    API --> PG
    L --> C
    L --> O
    C --> LS
    O --> LS
    L -.->|lecturas con red| API
    O -.->|reenvío al reconectar| API
```

La interfaz **no sabe** si está conectada. Solo pide el repositorio y llama a
métodos de dominio (`vehicles.list`, `persons.create`, ...).

---

## 3. Qué se construyó

### 3.1 Contrato (`frontend/src/repository/contracts.ts`)

Define las operaciones por dominio: `vehicles`, `persons`, `documents`,
`drivers`, `users`, `roles`, `audit`, `dashboard`, `portal`, `importExport` y
`sync`.

Los tipos de dominio **no se redefinen**: se importan de
`frontend/src/types/index.ts`. Esto es intencional — un contrato paralelo se
desincroniza del modelo real en cuestión de semanas.

`VehiclePage` conserva la forma `{ vehicles, total, page, limit, totalPages }`
porque es la que ya devuelve `GET /api/vehicles` y la que consumen las vistas.

### 3.2 `WebRepository` (`frontend/src/repository/web.ts`)

Envoltura fina sobre `api/client.ts`. No reimplementa lógica: adapta firmas y
poco más. Sirve como especificación viva de lo que debe cumplir la variante
local.

### 3.3 `LocalRepository` (`frontend/src/repository/local.ts`)

Offline-first:

- **Lecturas**: red primero, caché como respaldo (`readWithFallback`). Si el
  servidor no responde, devuelve la última copia conocida.
- **Escrituras**: vehículos, personas y curso vial se delegan a
  `WebRepository`, que encola la operación si falla la red (last-write-wins con
  auditoría, ver §10). El resto de operaciones exige conexión y lanza
  `RepositoryError(OFFLINE)` con un mensaje claro.
- **Usuarios y roles no se cachean**: son datos sensibles y cambian poco. Sin
  conexión, la administración de cuentas queda deshabilitada a propósito.

### 3.4 Caché (`frontend/src/repository/offline/cache.ts`)

IndexedDB, dos motivos: guarda objetos (no solo texto), tiene cuota mucho mayor
que `localStorage` y no bloquea la interfaz. Cada entrada lleva `updatedAt` para
que la UI pueda avisar "datos de hace 2 horas" si se quiere.

### 3.5 Cola de sincronización (`frontend/src/repository/offline/outbox.ts`)

Garantías implementadas:

| Garantía | Cómo |
| :--- | :--- |
| Idempotencia | `clientOperationId` (UUID **v7**, ordenable por tiempo) por operación. |
| Orden | Se procesan por `createdAt` ascendente. |
| Aislamiento de fallos | Un error marca esa operación como `FAILED` o `CONFLICT` y sigue con la siguiente. |
| Trazabilidad | `attempts`, `lastError` y `serverResponse` en cada fila. |
| Limpieza | `prune(días)` borra las sincronizadas antiguas. |

Se usa UUID v7 y no v4 porque los 48 bits iniciales son la marca de tiempo: dos
operaciones creadas en el mismo equipo quedan ordenadas sin contador extra.

Estados: `PENDING → SYNCING → SYNCED | CONFLICT | FAILED`.

### 3.6 URL de la API (`frontend/src/api/http.ts`)

`apiFetch()` es el único punto de salida HTTP del cliente:

- Sin `VITE_API_BASE_URL` → rutas relativas (web, mismo origen).
- Con `VITE_API_BASE_URL` → prefijo absoluto para escritorio y móvil.

Los 55 `fetch` de `api/client.ts` pasan por ahí. El tipado está en
`frontend/src/vite-env.d.ts`.

### 3.7 Indicador de conexión (`SyncStatusBadge`)

`frontend/src/components/layout/SyncStatusBadge.tsx` se muestra en la barra
superior cuando hace falta:

| Situación | Aspecto | Acción |
| :--- | :--- | :--- |
| Sin red | Rojo, «Sin conexión» | Ninguna (los datos salen de la caché) |
| Con red y pendientes | Ámbar, «N pendientes» | Al pulsar, intenta vaciar la cola |
| Con red y cola vacía | No se muestra | — |

Se oculta en la web conectada para no añadir ruido. Se refresca cada 15 s y al
recibir los eventos `online`/`offline`.

---

## 4. Cómo se usa

```ts
import { getRepository } from '@/repository';

const repo = getRepository();

// Lectura: funciona con o sin red
const { vehicles, total } = await repo.vehicles.list({ page: 1, limit: 20 });

// Escritura: si la red falla, la operación queda en cola y se reenvía al reconectar
await repo.vehicles.create(datosDelFormulario);

// Estado de la cola (solo en modo local)
if (repo.capabilities.sync) {
  const resumen = await repo.sync.summary();
  console.log(`${resumen.pending} cambios pendientes`);
}
```

`repo.capabilities` indica qué puede hacer el repositorio activo:

| Capacidad | Web | Local |
| :--- | :---: | :---: |
| `offline` | ✗ | ✓ |
| `sync` | ✗ | ✓ |
| `attachments` | ✓ | ✗ |

Para probar el modo offline en el navegador: abrir la app con `?offline=1`, o
usar las DevTools → *Network* → *Offline*.

### Migrar una vista

1. Reemplazar `import { api } from '../api/client'` por
   `import { getRepository } from '../repository'`.
2. Cambiar `api.getVehicles(...)` por `getRepository().vehicles.list(...)`.
3. Nada más: la forma de los datos es la misma.

No hace falta migrar todo de golpe. Ya lo hacen `PadronView`, `PersonsView`,
`ExpirationsView` y `DashboardView`; las escrituras de vehículos, personas y
curso vial pasan por el repositorio y se encolan si falla la red. El resto de
operaciones (importación, backups, usuarios) sigue usando `api` porque exige
conexión por diseño.

---

## 5. Empaquetado: `.exe` y `.apk`

El contenedor es **Tauri v2** (`src-tauri/`): reutiliza el frontend React y
produce binarios pequeños.

| Archivo | Qué es |
| :--- | :--- |
| `src-tauri/tauri.conf.json` | Ventana, CSP, comandos de build y bundle (NSIS/MSI/APK). |
| `src-tauri/Cargo.toml` | Dependencias Rust (hoy mínimas). |
| `src-tauri/src/lib.rs` | Arranque del contenedor. |
| `src-tauri/capabilities/default.json` | Permisos del WebView. |

Configuración relevante:

- `frontendDist: ../dist` → usa el build de Vite.
- `devUrl: http://localhost:3000` → en desarrollo reutiliza `npm run dev`.
- `targets: ["nsis", "msi"]` → instalador `.exe` (NSIS) y `.msi`, instalación
  por usuario (sin pedir administrador). El `.apk` se genera aparte con
  `npm run desktop:android` (Fase 4).

### Estado del entorno

| Pieza | Estado | Detalle |
| :--- | :---: | :--- |
| `rustup` + `cargo` | ✅ | Rust **1.100.0**, toolchain `stable-x86_64-pc-windows-msvc`. |
| MSVC (Build Tools) | ✅ | MSVC **14.44** (`...\BuildTools\VC\Tools\MSVC\14.44.35207`), con `cl.exe` y `link.exe`. |
| `tauri-plugin-sql` | ✅ | Dependencia npm y crate Rust añadidos; permiso `sql:default` concedido. |
| Android SDK + NDK | ❌ | Solo para el `.apk`; previsto en la Fase 4. |

> Ojo: `D:\Visual Studio 2022` es **SQL Server Management Studio**, no las
> herramientas de C++. No sirve para compilar Tauri.

El contenedor ya incluye el arranque mínimo y el espejo SQLite:
`src-tauri/src/lib.rs` registra `tauri-plugin-log` y `tauri-plugin-sql`, y
`frontend/src/main.tsx` abre la base local solo dentro de Tauri. Lo que falta es
**generar el instalador y probarlo en un equipo**.

Para habilitar el escritorio:

```bash
# 1. Toolchain de Rust (si falta)
winget install Rustlang.Rustup
rustup default stable

# 2. Build Tools de Visual Studio con el workload de C++
winget install Microsoft.VisualStudio.2022.BuildTools \
  --override "--quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"

# 3. Verificar
rustc --version && cargo --version
cargo check --manifest-path src-tauri/Cargo.toml

# 4. Ejecutar la app de escritorio en modo desarrollo
npm run desktop:dev

# 5. Generar el instalador
npm run desktop:build
# → src-tauri/target/release/bundle/nsis/*.exe
# → src-tauri/target/release/bundle/msi/*.msi
```

Para el `.apk` hacen falta además el Android SDK, el NDK y un emulador o
dispositivo; se abordará en la Fase 4 (ver `ROADMAP.md`).

### La app de escritorio necesita saber dónde está la API

En la web, frontend y backend comparten origen y `/api/...` funciona. En el
contenedor Tauri la página se sirve desde `tauri://localhost` (en Windows,
`http://tauri.localhost`), así que una ruta relativa apunta al propio WebView,
no al servidor.

La solución es `VITE_API_BASE_URL`, centralizada en `frontend/src/api/http.ts`:

```env
# .env (solo para el build de escritorio/móvil)
VITE_API_BASE_URL="http://localhost:3000"
```

- Vacía o ausente → mismo origen (comportamiento web actual, sin cambios).
- Con valor → `apiFetch()` antepone la base a toda ruta que empiece por `/api`.

El servidor debe permitir el origen del contenedor. Añadir a `CORS_ORIGIN`:

```env
CORS_ORIGIN="http://tauri.localhost,https://tauri.localhost,tauri://localhost"
```

Las cookies `HttpOnly` no viajan de forma fiable entre orígenes distintos; el
cliente ya envía el token por `Authorization: Bearer`, que es el mecanismo
previsto para escritorio y móvil.

### ¿El `.exe` se actualiza solo cuando cambio el código?

**No.** Un instalador es un artefacto compilado: es una foto del código en el
momento del build. Cambiar un archivo `.tsx` no modifica un `.exe` ya generado.

Hay tres escenarios distintos:

| Escenario | ¿Se ve el cambio? | Cómo |
| :--- | :--- | :--- |
| Desarrollo (`npm run desktop:dev`) | Sí, al guardar | Tauri abre el frontend desde Vite; el HMR recarga la ventana. |
| Web (`npm run dev` / despliegue) | Sí, al recargar | Es el mismo servidor; en producción hay que redesplegar. |
| Instalador ya instalado en un equipo | **No** | Hay que reconstruir (`npm run desktop:build`) y volver a instalar la nueva versión. |

Es decir: el `.exe` **no** se regenera solo. El flujo real de publicación es:

```bash
# 1. Subir la versión (sincroniza los 6 archivos) y crear commit + tag
npm run release -- 0.2.0          # añade --push para publicar main y el tag

# 2. El workflow de escritorio compila, firma y publica el release con latest.json
#    (o en local: npm run desktop:build para un instalador sin firma de updater)

# 3. Las instalaciones existentes detectan la nueva versión al iniciar y
#    muestran el aviso con versión, notas y confirmación antes de descargar.
```

El *updater* de Tauri (`tauri-plugin-updater`) descarga la nueva versión desde
el `latest.json` del release, verifica la firma con la clave pública incluida en
`tauri.conf.json` y solo instala tras la confirmación de la persona. Los pasos
para claves, workflow y verificación están en
[`FASE-3-ESCRITORIO.md`](FASE-3-ESCRITORIO.md) §5, §6 y §7.

---

## 6. Decisiones

### Tomadas

| Decisión | Motivo |
| :--- | :--- |
| Tauri v2 como contenedor | Único que da `.exe`, `.apk` y `.ipa` reutilizando el frontend, con binarios pequeños. |
| IndexedDB para caché y cola | Sin dependencias nuevas, cuota amplia, asíncrono. |
| UUID v7 para idempotencia | Ordenable por tiempo; evita duplicados al reintentar. |
| Usuarios/roles sin caché | Datos sensibles y de baja rotación. |
| Importación/exportación solo en línea | El parseo vive en el backend; duplicarlo generaría dos reglas de negocio. |
| **Last-write-wins con auditoría** | Simple, predecible y suficiente para una oficina; el conflicto se avisa con HTTP 409 en lugar de sobrescribir. |
| **Cola automática** para vehículos, personas y curso vial | Son las escrituras de campo; el resto (usuarios, backups, importación) exige conexión. |

### Pendientes

| Decisión | Opciones | Impacto |
| :--- | :--- | :--- |
| **Cifrado local** | SQLCipher | El padrón contiene datos personales (DNI, teléfono, dirección). |
| **Multi-asociación** | Esquema `tenant_id` / bases separadas | Solo si se atiende a más de una asociación. |

> **Aviso:** los instaladores se generaron en el equipo de desarrollo, pero
> **todavía no se han probado en un equipo destino**. El contenedor incluye el
> espejo SQLite, el actualizador firmado y la PWA; antes de distribuirlos hay que
> instalar en un equipo real y verificar la sincronización con la API, la
> impresión y una actualización completa.

---

## 7. Siguientes pasos

1. ~~Añadir `VITE_API_BASE_URL` al cliente HTTP~~ ✅ (`frontend/src/api/http.ts`).
2. ~~Conectar las vistas de solo lectura a la capa `Repository`~~
   ✅ (`PadronView`, `PersonsView`, `ExpirationsView`, `DashboardView`).
3. ~~Instalar MSVC (Build Tools) y validar `cargo check` en `src-tauri/`~~ ✅.
4. ~~Indicador de conexión y de cola pendiente en la barra superior~~ ✅.
5. ~~Decidir la política de conflictos y habilitar escrituras en cola~~ ✅.
6. ~~Portar el almacén a SQLite con `tauri-plugin-sql`~~ ✅ (esquema y apertura;
   falta probarlo en un equipo).
7. ~~Pruebas de corte y reconexión~~ ✅ (unitarias del `outbox` y de
   `WebRepository`).
8. ~~Generar el primer instalador y añadir el empaquetado en CI
   (`desktop.yml`)~~ ✅ (NSIS/MSI/AppImage/DEB/DMG y publicación con `latest.json`).
9. ~~PWA instalable con aviso de nueva versión~~ ✅ (`manifest.webmanifest`,
   `scripts/generate-pwa.mjs`, aviso «Recargar para actualizar»).
10. Cola offline de adjuntos del Portal del Operario (cuota, reintentos y
    limpieza): pendiente.
11. Aceptación en equipo destino (SQLite, offline, impresión, actualización):
    pendiente.

---

## 8. Archivos de esta fase

```text
frontend/src/repository/
├── index.ts          # getRepository() y selección de entorno
├── contracts.ts      # contrato Repository (puerto)
├── types.ts          # paginación, outbox, errores, capacidades
├── web.ts            # implementación conectada (API REST)
├── local.ts          # implementación offline-first
└── offline/
    ├── database.ts   # apertura de IndexedDB y transacciones
    ├── cache.ts      # lecturas con respaldo en caché
    ├── outbox.ts     # cola de operaciones y reenvío
    ├── sqlite.ts     # espejo SQLite en Tauri (plugin dinámico)
    └── sqlite-schema.ts  # DDL del espejo y versión

frontend/src/api/
├── client.ts         # métodos de la API (usa apiFetch)
└── http.ts           # base de la API (VITE_API_BASE_URL)

frontend/src/vite-env.d.ts  # tipado de VITE_API_BASE_URL

frontend/src/components/layout/SyncStatusBadge.tsx  # estado de conexión/cola

src-tauri/
├── tauri.conf.json   # ventana, CSP, bundle .exe/.msi/.apk
├── Cargo.toml        # dependencias Rust
├── build.rs          # generado por Tauri
└── src/
    ├── lib.rs        # arranque del contenedor
    └── main.rs
```

---

## 9. Verificación

```bash
npm run lint    # TypeScript estricto
npm test        # Vitest + Supertest
npm run build   # Vite + bundle del servidor
cargo check --manifest-path src-tauri/Cargo.toml   # MSVC ya está instalado
```

Los cuatro deben pasar antes de dar por cerrado cualquier avance de esta fase.

---

## 10. Conflictos, cola automática y espejo SQLite

### 10.1 Política de conflictos: last-write-wins con auditoría

Cada formulario envía `clientUpdatedAt` con la versión que cargó. Si el
servidor ya tiene una versión más reciente (`backend/utils/conflict.ts`), la
escritura se rechaza con **HTTP 409** y un mensaje que pide recargar los datos.
Así una sesión no sobrescribe silenciosamente los cambios de otra.

- Lógica: `esEscrituraObsoleta()` en `backend/utils/conflict.ts`.
- Aplicación: `updateVehicle()` en `backend/db/vehicles.ts`.
- Envío: `frontend/src/views/VehicleFormView.tsx` (`clientUpdatedAt`).
- Pruebas: `backend/__tests__/conflict.test.ts`.

### 10.2 Escrituras encoladas automáticamente

`WebRepository` (`frontend/src/repository/web.ts`) detecta fallos de red al
crear o editar un vehículo, una persona o el curso vial, guarda la operación en
el `outbox` (IndexedDB) y lanza `RepositoryError(OFFLINE)` con un mensaje claro.
Al recuperar conexión, `frontend/src/main.tsx` vacía la cola automáticamente
(`flushOutbox`).

- Pruebas: `frontend/src/repository/web.test.ts` (corte, reconexión y error de
  validación que **no** debe encolarse).

### 10.3 Esquema SQLite espejo

- Definición: `frontend/src/repository/offline/sqlite-schema.ts` (versión 1).
- Apertura y migración: `frontend/src/repository/offline/sqlite.ts`.
- Se activa solo dentro de Tauri; en el navegador devuelve `null`.

Dependencias ya instaladas:

```bash
npm install @tauri-apps/plugin-sql
cargo add tauri-plugin-sql --features sqlite --manifest-path src-tauri/Cargo.toml
```

El plugin está registrado en `src-tauri/src/lib.rs` y el permiso `sql:default`
declarado en `src-tauri/capabilities/default.json`. Al arrancar la app de
escritorio, `frontend/src/main.tsx` importa el módulo de forma dinámica y abre
`sqlite:padron-vehicular.db`; en la web ese chunk ni se descarga.

El esquema se aplica al abrir la base (`applySqliteSchema`), con la versión
guardada en `mirror_meta` para futuras migraciones.

---

[← Volver al índice de documentación](README.md) · [Roadmap](ROADMAP.md) · [Arquitectura](ARQUITECTURA_SISTEMA.md)
